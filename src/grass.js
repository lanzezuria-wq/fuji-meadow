import * as THREE from 'three';
import { createBladeGeometry, createFlowerGeometry, createSeedHeadGeometry } from './grass-geometry.js';
import { grassFragment, grassVertex } from './grass-shaders.js';

const TAU = Math.PI * 2;
const VIEW_ROTATION_MARGIN = 0.25;
const VIEW_REBUILD_DOT = Math.cos(0.18);
const VIEW_HALF_ANGLE_REBUILD = 0.04;
const BLADE_SWING_MARGIN = 1.35;
const GRASS_LEVELS = [
    {
        name: 'Short-range meadow',
        spacing: 0.05,
        segments: 8,
        blades: 1,
        width: 0.025,
        band: [-1, -0.5, 2.15, 2.85],
        rebuild: 0.55,
    },
    {
        name: 'Middle-range meadow',
        spacing: 0.09,
        segments: 4,
        blades: 1,
        width: 0.043,
        band: [2.15, 2.85, 6.15, 7.85],
        rebuild: 1.3,
    },
    {
        name: 'Broad meadow blades',
        spacing: 0.20,
        segments: 2,
        blades: 1,
        width: 0.098,
        band: [6.15, 7.85, 15.65, 20.35],
        rebuild: 2.8,
        cullOutsideView: true,
    },
    {
        name: 'Horizon meadow tufts',
        spacing: 0.62,
        segments: 1,
        blades: 3,
        width: 0.25,
        band: [15.65, 20.35, 114, 120],
        rebuild: 7.0,
        cullOutsideView: true,
    },
];
const FLOWER_LEVEL = {
    name: 'Meadow wildflowers',
    kind: 'flower',
    spacing: 0.40,
    band: [-1, -0.5, 21, 29],
    rebuild: 3.5,
    cullOutsideView: true,
};
const SEED_HEAD_LEVEL = {
    name: 'Pale meadow seed heads',
    kind: 'seed',
    spacing: 0.57,
    band: [-1, -0.5, 14, 20],
    rebuild: 2.75,
    cullOutsideView: true,
};

function hash(cellX, cellZ, salt) {
    let value = Math.imul(cellX, 0x21f0aaad) ^ Math.imul(cellZ, 0x735a2d97) ^ salt;
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

function meadowDrift(x, z) {
    const valley = Math.sin(x * 0.066 + Math.cos(z * 0.1) * 0.62) * Math.cos(z * 0.089 + x * 0.019);
    const sweep = Math.sin(x * 0.235 + z * 0.14 + Math.sin(z * 0.29) * 0.82);
    const clump = Math.cos(x * 0.83 - z * 0.46 + 0.81 * Math.sin(z * 0.33));
    return THREE.MathUtils.clamp(0.50 + valley * 0.16 + sweep * 0.30 + clump * 0.19, 0, 1);
}

function plantDensity(kind, x, z, drift) {
    if (kind === 'flower') {
        return flowerDensity(x, z);
    }
    if (kind === 'seed') {
        return 0.032 + 0.22 * drift * drift;
    }
    return 0.94 + 0.06 * drift;
}

function plantHeight(kind, drift, detail) {
    if (kind === 'flower') {
        return 0.43 + 0.52 * detail + 0.22 * drift;
    }
    if (kind === 'seed') {
        return 0.64 + 0.42 * detail + 0.19 * drift;
    }
    const swell = (drift - 0.5) * 0.19;
    return 0.26 + 0.52 * detail + swell;
}

function flowerDensity(x, z) {
    const patches = Math.sin(x * 0.37 + Math.cos(z * 0.22))
        + 0.62 * Math.sin(z * 0.48 - x * 0.10)
        + 0.35 * Math.cos(x * 0.12 - z * 0.29);
    const strength = THREE.MathUtils.clamp((patches + 0.76) / 2.3, 0, 1);
    return 0.060 + 0.53 * strength * strength;
}

function flowerTint(x, z, roll, detail) {
    const pinkPatch = Math.sin(x * 0.24 + z * 0.06) * 0.18 + Math.cos(z * 0.19 - x * 0.08) * 0.10;

    if (roll < 0.09) {
        return 0.89 + 0.1 * detail;
    }
    if (roll < 0.65 - pinkPatch) {
        return 0.06 + 0.4 * detail;
    }
    return 0.50 + 0.36 * detail;
}

function normalizedView(view) {
    if (!view || !Number.isFinite(view.halfAngle) || view.halfAngle <= 0) {
        return null;
    }
    const length = Math.hypot(view.x, view.z);
    if (!Number.isFinite(length) || length === 0) {
        return null;
    }
    return { x: view.x / length, z: view.z / length, halfAngle: view.halfAngle };
}

function viewChanged(previous, next) {
    if (!previous || !next) {
        return previous !== next;
    }
    const dot = previous.x * next.x + previous.z * next.z;
    const apertureChange = Math.abs(previous.halfAngle - next.halfAngle);
    return dot < VIEW_REBUILD_DOT || apertureChange > VIEW_HALF_ANGLE_REBUILD;
}

function paddedView(view, spatialMargin) {
    const angle = Math.min(view.halfAngle + VIEW_ROTATION_MARGIN, Math.PI);
    return {
        x: view.x,
        z: view.z,
        sine: Math.sin(angle),
        cosine: Math.cos(angle),
        spatialMargin,
    };
}

function outsideView(view, dx, dz) {
    const forward = dx * view.x + dz * view.z;
    const cross = Math.abs(dx * view.z - dz * view.x);
    // Signed distance to the nearest side of the padded wedge, in world units.
    const edgeDistance = forward * view.sine - cross * view.cosine;
    return edgeDistance < -view.spatialMargin;
}

function createPopulation(scene, geometry, level, uniforms) {
    const innerRadius = Math.max(0, level.band[0] - level.rebuild);
    const outerRadius = level.band[3] + level.rebuild;
    const cellSpan = Math.ceil(2 * outerRadius / level.spacing) + 3;
    const capacity = cellSpan * cellSpan;
    const roots = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    const styles = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    roots.setUsage(THREE.DynamicDrawUsage);
    styles.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('instanceRoot', roots);
    geometry.setAttribute('instanceStyle', styles);
    geometry.instanceCount = 0;

    const material = new THREE.ShaderMaterial({
        uniforms: {
            ...uniforms,
            lodBand: { value: new THREE.Vector4(...level.band) },
        },
        defines: level.kind ? { WILDFLOWERS: 1 } : {},
        vertexShader: grassVertex,
        fragmentShader: grassFragment,
        side: THREE.DoubleSide,
        toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = level.name;
    mesh.frustumCulled = false;
    scene.add(mesh);

    return {
        geometry,
        roots,
        styles,
        spacing: level.spacing,
        rebuildSquared: level.rebuild * level.rebuild,
        viewMargin: BLADE_SWING_MARGIN + level.rebuild,
        cullOutsideView: level.cullOutsideView,
        innerSquared: innerRadius * innerRadius,
        outerSquared: outerRadius * outerRadius,
        outerRadius,
        kind: level.kind,
        centerX: Infinity,
        centerZ: Infinity,
        view: null,
    };
}

function updateAttributes(population, count) {
    population.geometry.instanceCount = count;

    if (count > 0) {
        population.roots.clearUpdateRanges();
        population.roots.addUpdateRange(0, count * 3);
        population.roots.needsUpdate = true;
        population.styles.clearUpdateRanges();
        population.styles.addUpdateRange(0, count * 4);
        population.styles.needsUpdate = true;
    }
}

function fillPopulation(population, layout, centerX, centerZ, view) {
    const { spacing, outerRadius, outerSquared, innerSquared, kind } = population;
    const limits = layout.limits;
    const cone = view ? paddedView(view, population.viewMargin) : null;
    const minX = Math.max(
        Math.floor((centerX - outerRadius) / spacing),
        Math.ceil((limits?.minX ?? -Infinity) / spacing),
    );
    const maxX = Math.min(
        Math.ceil((centerX + outerRadius) / spacing),
        Math.floor((limits?.maxX ?? Infinity) / spacing) - 1,
    );
    const minZ = Math.max(
        Math.floor((centerZ - outerRadius) / spacing),
        Math.ceil((limits?.minZ ?? -Infinity) / spacing),
    );
    const maxZ = Math.min(
        Math.ceil((centerZ + outerRadius) / spacing),
        Math.floor((limits?.maxZ ?? Infinity) / spacing) - 1,
    );
    let count = 0;

    for (let cellZ = minZ; cellZ <= maxZ; cellZ += 1) {
        for (let cellX = minX; cellX <= maxX; cellX += 1) {
            const x = (cellX + hash(cellX, cellZ, 0x9e3779b9)) * spacing;
            const z = (cellZ + hash(cellX, cellZ, 0xae306ec1)) * spacing;
            const dx = x - centerX;
            const dz = z - centerZ;
            const distanceSquared = dx * dx + dz * dz;

            if (distanceSquared < innerSquared || distanceSquared > outerSquared) {
                continue;
            }
            if (cone && outsideView(cone, dx, dz)) {
                continue;
            }

            const y = layout.heightAt(x, z);
            if (z < -280 && y > 28) {
                const alpineLoss = THREE.MathUtils.smoothstep(y, 28, 70);
                const exposed = hash(cellX, cellZ, 0x42e1a91) < alpineLoss;
                if (exposed || y >= 70) {
                    continue;
                }
            }
            if (layout.isWater(x, z, y)) {
                continue;
            }

            const path = layout.pathAmount(x, z);
            const roll = hash(cellX, cellZ, 0xca727349);
            if (path > 0.96 || roll < path * path * 0.93) {
                continue;
            }
            const drift = meadowDrift(x, z);
            if (hash(cellX, cellZ, 0x68e31da4) > plantDensity(kind, x, z, drift)) {
                continue;
            }

            const detail = hash(cellX, cellZ, 0x16a0fe8f);
            const angle = TAU * hash(cellX, cellZ, 0xf551add1);
            const height = plantHeight(kind, drift, detail);
            const width = kind ? 0.58 + detail * 0.80 : 0.48 + 0.78 * roll + 0.25 * drift;
            const tint = kind === 'flower' ? flowerTint(x, z, roll, detail) : drift;
            population.roots.setXYZ(count, x, y - 0.025, z);
            population.styles.setXYZW(count, angle, height * (1 - 0.67 * path), width, tint);
            count += 1;
        }
    }

    updateAttributes(population, count);
    population.centerX = centerX;
    population.centerZ = centerZ;
    population.view = view;
}

export function createGrass(scene, layout, brush, uniforms) {
    const grassCenter = new THREE.Vector2();
    const grassUniforms = {
        ...uniforms,
        groundBrush: { value: brush },
        grassCenter: { value: grassCenter },
    };
    const populations = GRASS_LEVELS.map((level) => createPopulation(scene, createBladeGeometry(level), level, grassUniforms));
    populations.push(createPopulation(scene, createFlowerGeometry(), FLOWER_LEVEL, grassUniforms));
    populations.push(createPopulation(scene, createSeedHeadGeometry(), SEED_HEAD_LEVEL, grassUniforms));

    return {
        update(x, z, view) {
            grassCenter.set(x, z);
            const facing = normalizedView(view);

            for (const population of populations) {
                const dx = x - population.centerX;
                const dz = z - population.centerZ;
                const populationView = population.cullOutsideView ? facing : null;
                if (dx * dx + dz * dz > population.rebuildSquared || viewChanged(population.view, populationView)) {
                    fillPopulation(population, layout, x, z, populationView);
                }
            }
        },
    };
}
