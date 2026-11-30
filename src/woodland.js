import * as THREE from 'three';
import { trailSection } from './alpine-route.js';
import { createShrubGeometry } from './shrub.js';
import { createBrush } from './brush.js';
import { createCrownGeometry, createFirGeometry } from './woodland-geometry.js';
import { makeWoodlandMaterial } from './woodland-material.js';

const tau = Math.PI * 2;
const bark = '#776047';
const leafPalettes = [
    ['#497864', '#578a63', '#68945d', '#7ca558'],
    ['#4f7852', '#5d8e51', '#76a151', '#8dab55'],
    ['#3c7568', '#4d876b', '#61986e', '#76a767'],
];
const firColors = ['#3e685c', '#477064', '#4f7965', '#598269', '#65896c', '#708f68'];
const bankAccent = ['#437963', '#588e70', '#7da561', '#9eac52'];

const specimenTrees = [
    [-29, -43, 4.2], [-26, -46, 3.0], [-43, -58, 4.8], [-17, -77, 5.8],
    [-12, -91, 4.7], [14, -81, 4.7], [16, -83, 3.0], [26, -62, 3.6],
    [43, -54, 4.9], [46, -56, 3.5], [51, -59, 2.7], [66, -75, 4.3],
    [76, -85, 5.7], [-83, -100, 4.7], [-81, -128, 5.5], [-26, -129, 4.1],
];

const groves = [
    [-51, -64, 9, 5, 6, 1.7, 4.3], [-71, -79, 10, 6, 10, 2.8, 5.3],
    [-95, -116, 15, 10, 16, 2.8, 6.1], [-84, -133, 9, 5, 9, 3.0, 5.8],
    [-6, -114, 10, 7, 7, 2.7, 4.6], [-20, -137, 15, 6, 12, 2.4, 5.3],
    [6, -151, 14, 7, 10, 3.3, 5.6], [49, -132, 15, 8, 10, 2.8, 5.9],
    [85, -77, 14, 8, 14, 2.8, 5.9], [97, -119, 17, 11, 19, 2.8, 6.5],
];

const hedgeRuns = [
    [-12, -22, 11, 6, -0.19, 0.75], [13, -24, 11, 7, 0.37, 0.72],
    [-30, -40, 15, 7, -0.26, 0.76], [-50, -66, 15, 7, 0.43, 0.85],
    [-20, -88, 16, 8, -0.47, 0.79], [-79, -85, 16, 7, -0.20, 0.74],
    [-4, -103, 14, 7, 0.45, 0.85], [-11, -126, 18, 9, 0.32, 0.91],
    [41, -74, 15, 7, -0.46, 0.92], [62, -79, 13, 7, -0.55, 0.77],
    [82, -104, 17, 7, 0.23, 0.76], [93, -133, 19, 9, -0.55, 0.87],
];

const foregroundShrubs = [
    [-8.5, -12.8, 1.14], [-9.8, -13.4, 0.69], [-7.3, -14.6, 0.49],
    [9.9, -15.7, 1.02], [11.3, -17.0, 0.64], [8.6, -17.7, 0.51],
];

const fieldHedges = [
    [-24, -64, -13, -66, 1], [-9, -67, 2, -68, 2],
    [-22, -78, -10, -81, 0], [-6, -82, 5, -85, 1],
    [-13, -102, 3, -100, 2], [53, -73, 65, -71, 0],
    [77, -110, 89, -114, 1],
];

const riverBends = [
    [-62, -1, 3], [-72, 1, 6], [-84, 1, 3], [-94, -1, 6], [-101, -1, 4],
    [-111, -1, 5], [-121, 1, 5], [-134, 1, 6], [-144, -1, 4], [-160, 1, 6],
    [-171, 1, 3], [-188, -1, 6], [-204, -1, 4], [-217, 1, 5],
];

function makeRandom(seed) {
    let state = seed;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

function pick(values, random) {
    return values[Math.floor(random() * values.length)];
}

function canPlant(layout, x, z, margin) {
    const { pond } = layout;
    const shore = Math.hypot((x - pond.x) / (pond.rx + margin), (z - pond.z) / (pond.rz + margin));
    const hamlet = x + margin > -80 && x - margin < -23 && z + margin > -126 && z - margin < -92;
    const mill = Math.abs(x - 60) < 12 + margin && Math.abs(z + 100) < 10 + margin;
    if (shore < 1 || hamlet || mill || layout.isWater(x, z)) {
        return false;
    }
    const stream = layout.riverAt(z);
    if (stream && Math.abs(x - stream.x) < stream.halfWidth + margin) {
        return false;
    }
    return layout.pathAmount(x, z) < 0.18
        && layout.pathAmount(x - margin, z) < 0.25
        && layout.pathAmount(x + margin, z) < 0.25;
}

function foliagePlacement(batch, x, y, z, sx, sy, sz, color, yaw) {
    batch.push({ x, y, z, sx, sy, sz, color, yaw });
}

function barkSegment(batch, from, to, radius) {
    const delta = new THREE.Vector3().subVectors(to, from);
    const center = new THREE.Vector3().copy(from).lerp(to, 0.5);
    const length = delta.length();
    const rotation = new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, delta.divideScalar(length));
    batch.push({
        x: center.x,
        y: center.y,
        z: center.z,
        sx: radius,
        sy: length,
        sz: radius,
        color: bark,
        rotation,
    });
}

function plantBroadleaf(state, x, z, height, random) {
    const { layout, broadleaf, trunks, treeSites } = state;
    const clearance = 0.52 + height * 0.19;
    const spacing = 1.15 + height * 0.14;
    if (!canPlant(layout, x, z, clearance) || treeSites.some(([px, pz]) => Math.hypot(x - px, z - pz) < spacing)) {
        return;
    }
    treeSites.push([x, z]);
    const y = layout.heightAt(x, z);
    const palette = pick(leafPalettes, random);
    const yaw = random() * tau;
    const leanX = Math.cos(yaw) * height * (0.05 + 0.12 * random());
    const leanZ = Math.sin(yaw) * height * 0.11;
    const base = new THREE.Vector3(x, y - 0.14, z);
    const fork = new THREE.Vector3(x + leanX * 0.44, y + height * 0.39, z + leanZ * 0.44);
    const leader = new THREE.Vector3(x + leanX, y + height * 0.72, z + leanZ);
    const trunkRadius = height * (0.024 + 0.011 * random());
    barkSegment(trunks, base, fork, trunkRadius);
    barkSegment(trunks, fork, leader, trunkRadius * 0.73);

    const width = height * (0.23 + random() * 0.10);
    foliagePlacement(broadleaf, leader.x, leader.y + height * 0.074, leader.z,
        width * 1.19, height * 0.235, width * 0.84, palette[2], yaw);
    const branches = height < 3.5 ? 3 : 4;
    for (let index = 0; index < branches; index += 1) {
        const angle = yaw + index * 2.399963 + random() * 0.56;
        const reach = width * (0.65 + random() * 0.74);
        const level = height * (0.54 + 0.23 * random());
        const tip = new THREE.Vector3(fork.x + Math.cos(angle) * reach, y + level, fork.z + Math.sin(angle) * reach);
        const size = width * (0.56 + random() * 0.48);
        barkSegment(trunks, fork, tip, trunkRadius * (0.44 + random() * 0.13));
        foliagePlacement(broadleaf, tip.x, tip.y, tip.z,
            size * 1.07, size * (0.70 + random() * 0.37), size * 0.82, palette[index % 3], angle);
        foliagePlacement(broadleaf, tip.x + Math.cos(angle) * size * 0.65, tip.y + size * (0.20 + 0.38 * random()),
            tip.z + Math.sin(angle) * size * 0.65, size * 0.54, size * 0.54, size * 0.47, palette[2 + index % 2], angle + 1.0);
    }
}

function plantGroves(state, random) {
    for (const [x, z, height] of specimenTrees) {
        plantBroadleaf(state, x, z, height, random);
    }
    for (const [cx, cz, width, depth, count, shortest, tallest] of groves) {
        for (let index = 0; index < count; index += 1) {
            const angle = index * 2.399963 + random() * 0.85;
            const reach = Math.sqrt(random());
            const x = cx + Math.cos(angle) * reach * width;
            const z = cz + Math.sin(angle) * reach * depth;
            plantBroadleaf(state, x, z, shortest + (tallest - shortest) * random(), random);
        }
    }
}

function plantFirBelt(state, random) {
    const { layout, firs, trunks } = state;
    const interval = 6.2;
    for (let row = -282; row < -137; row += interval) {
        for (let column = -205; column < 212; column += interval) {
            const x = column + (random() - 0.2) * interval;
            const z = row + (random() - 0.3) * interval;
            const distanceFromValley = (x + 4) / 47;
            const centerGap = Math.exp(-distanceFromValley * distanceFromValley);
            const cluster = 0.5 + 0.34 * Math.sin((x + z * 0.26) * 0.071)
                + 0.16 * Math.sin((z - x * 0.28) * 0.13);
            const edge = -154 + 15 * Math.sin((x + 29) * 0.047) - 39 * centerGap + (cluster - 0.5) * 19;
            const bandBreak = -215 + 12 * Math.sin((x - 34) * 0.035);
            const behindFront = z < edge - random() * 7;
            const clearing = Math.abs(z - bandBreak) < 4 + 9 * centerGap + (1 - cluster) * 7;
            const density = (clearing ? 0.09 : 0.23) + cluster * 0.67 - centerGap * 0.07;
            if (!behindFront || random() > density || !canPlant(layout, x, z, 1.2)) {
                continue;
            }
            const y = layout.flightHeightAt(x, z);
            const age = random();
            const height = 3.9 + 9.0 * (0.31 * cluster + 0.69 * Math.pow(age, 1.5)) + 2.6 * cluster * age;
            const width = height * (0.163 + 0.113 * random() + 0.027 * (1 - age));
            const mantle = Math.floor((1 - cluster) * 3.5 + random() * 2.5);
            foliagePlacement(firs, x, y - 0.1, z, width, height, width * (0.80 + 0.38 * random()), firColors[mantle], random() * tau);
            foliagePlacement(trunks, x, y + height * 0.108 - 0.10, z, height * 0.028, height * 0.22 + 0.1, height * 0.028, bark, 0);
        }
    }
}

function plantAlpineFirs(state) {
    const random = makeRandom(73429);
    const { layout, firs, trunks } = state;
    for (let row = -628; row < -225; row += 7.4) {
        const trail = trailSection(row);
        for (let offset = -104; offset < 154; offset += 7.4) {
            const x = trail.x + offset + (random() - .5) * 7.4;
            const z = row + (random() - .5) * 7.4;
            const height = layout.heightAt(x, z);
            const cluster = .50 + .30 * Math.sin(x * .073 + z * .052) + .20 * Math.sin(z * .121 - x * .067);
            const treeline = 1 - THREE.MathUtils.smoothstep(height, 40, 85);
            if (random() > treeline * cluster * .94 || Math.abs(x - trailSection(z).x) < 5
                || layout.isSnow(x, z) || !canPlant(layout, x, z, 2.4)) {
                continue;
            }
            const size = (3.1 + random() ** 1.5 * 9.7) * (.55 + treeline * .45);
            const width = size * (.18 + random() * .09);
            const color = firColors[Math.floor(random() * firColors.length)];
            foliagePlacement(firs, x, height - .09, z, width, size, width * (.83 + random() * .29), color, random() * tau);
            foliagePlacement(trunks, x, height + size * .09, z, size * .029, size * .23, size * .029, bark, 0);
        }
    }
}

function plantShrub(state, x, z, scale, random, palette) {
    const { layout, shrubs } = state;
    if (!canPlant(layout, x, z, scale * 0.52)) {
        return;
    }
    const yaw = random() * tau;
    const crowns = scale < 0.74 ? 2 : 3;
    for (let index = 0; index < crowns; index += 1) {
        const angle = yaw + index * 2.399963;
        const distance = index === 0 ? 0 : scale * (0.41 + 0.36 * random());
        const lx = x + Math.cos(angle) * distance;
        const lz = z + Math.sin(angle) * distance;
        const size = scale * (index === 0 ? 0.82 : 0.39 + random() * 0.21);
        if (!canPlant(layout, lx, lz, size * 0.56)) {
            continue;
        }
        const y = layout.heightAt(lx, lz);
        foliagePlacement(shrubs, lx, y + size * (0.38 + random() * 0.20), lz,
            size * (0.99 + 0.21 * random()), size * (0.69 + random() * 0.26), size * 0.87,
            palette[index === 0 ? 2 : (index + Math.floor(random() * 3)) % 4], angle);
    }
}

function plantHedges(state, random) {
    for (const [x, z, scale] of foregroundShrubs) {
        plantShrub(state, x, z, scale, random, leafPalettes[1]);
    }
    for (const [cx, cz, length, count, yaw, scale] of hedgeRuns) {
        const palette = pick(leafPalettes, random);
        for (let index = 0; index < count; index += 1) {
            if (random() < 0.12) {
                continue;
            }
            const distance = length * ((index + random() * 0.65) / count - 0.5);
            const bend = Math.sin(index * 0.68) * 0.65;
            const x = cx + Math.cos(yaw) * distance - Math.sin(yaw) * bend;
            const z = cz + Math.sin(yaw) * distance + Math.cos(yaw) * bend;
            plantShrub(state, x, z, scale * (0.46 + random() * 1.12), random, palette);
        }
    }
}

function plantFieldHedges(state, random) {
    const { layout, shrubs } = state;
    for (const [startX, startZ, endX, endZ, paletteIndex] of fieldHedges) {
        const dx = endX - startX;
        const dz = endZ - startZ;
        const length = Math.hypot(dx, dz);
        const count = Math.ceil(length / 1.56);
        const heading = -Math.atan2(dz, dx);
        const palette = leafPalettes[paletteIndex];
        for (let index = 0; index < count; index += 1) {
            const along = (index + (random() - 0.5) * 0.36) / (count - 1);
            const stagger = 0.40 * Math.sin(index * 1.36) + (random() - 0.5) * 0.32;
            const x = startX + dx * along - dz * stagger / length;
            const z = startZ + dz * along + dx * stagger / length;
            if (!canPlant(layout, x, z, 1.18)) {
                continue;
            }
            const end = index === 0 || index === count - 1;
            const width = (end ? 0.74 : 0.94) + random() * 0.32;
            const height = (end ? 0.31 : 0.37) + random() * 0.23;
            const color = index === 2 && paletteIndex === 1 ? bankAccent[3] : pick(palette, random);
            const y = layout.heightAt(x, z) + height * 0.43;
            foliagePlacement(shrubs, x, y, z, width, height, 0.45 + random() * 0.21, color, heading + (random() - 0.5) * 0.4);
        }
    }
}

function plantPondShore(state, random) {
    const { layout } = state;
    const { pond } = layout;
    const palette = leafPalettes[2];
    for (let cluster = 0; cluster < 9; cluster += 1) {
        const center = cluster * tau / 9 + 0.35 * random();
        for (let index = 0; index < 3; index += 1) {
            const angle = center + index * 0.115 * (0.6 + 0.8 * random());
            const radius = 1.075 + random() * 0.16;
            plantShrub(state, pond.x + Math.cos(angle) * pond.rx * radius,
                pond.z + Math.sin(angle) * pond.rz * radius, 0.48 + random() * 0.81, random, palette);
        }
    }
}

function plantRiverShore(state, random) {
    const { layout } = state;
    for (const [center, bank, count] of riverBends) {
        for (let index = 0; index < count; index += 1) {
            const z = center + (index - (count - 1) * 0.5) * 1.52 + (random() - 0.5) * 0.92;
            const river = layout.riverAt(z);
            if (!river) {
                continue;
            }
            const accent = index === 1 && count >= 5;
            const scale = accent ? 1.30 + random() * 0.30 : 0.49 + random() * 0.63;
            const distance = river.halfWidth * (1.09 + random() * 0.13) + scale * 0.45;
            for (let step = 0; step < 4; step += 1) {
                const x = river.x + bank * (distance + step * 0.84);
                if (canPlant(layout, x, z, scale * 0.52)) {
                    plantShrub(state, x, z, scale, random, accent ? bankAccent : leafPalettes[2]);
                    break;
                }
            }
        }
    }
}

function addBatch(group, name, geometry, material, plants) {
    if (plants.length === 0) {
        return;
    }
    const mesh = new THREE.InstancedMesh(geometry, material, plants.length);
    const transform = new THREE.Object3D();
    const tint = new THREE.Color();
    for (const [index, plant] of plants.entries()) {
        transform.position.set(plant.x, plant.y, plant.z);
        transform.scale.set(plant.sx, plant.sy, plant.sz);
        transform.rotation.set(0, plant.yaw ?? 0, 0);
        if (plant.rotation) {
            transform.quaternion.copy(plant.rotation);
        }
        transform.updateMatrix();
        mesh.setMatrixAt(index, transform.matrix);
        mesh.setColorAt(index, tint.set(plant.color));
    }
    mesh.name = name;
    mesh.computeBoundingSphere();
    group.add(mesh);
}

export function createWoodland(scene, layout, light) {
    const uniforms = light.uniforms ?? light;
    const brush = uniforms.brush ?? { value: createBrush() };
    const random = makeRandom(162783);
    const state = {
        layout,
        broadleaf: [],
        shrubs: [],
        firs: [],
        trunks: [],
        treeSites: [],
    };
    plantGroves(state, random);
    plantFirBelt(state, makeRandom(15893));
    plantAlpineFirs(state);
    plantHedges(state, makeRandom(22745));
    plantFieldHedges(state, makeRandom(39415));
    plantPondShore(state, makeRandom(31489));
    plantRiverShore(state, makeRandom(87429));

    const group = new THREE.Group();
    group.name = 'Valley woodland';
    const foliage = makeWoodlandMaterial(uniforms, brush, 1, true);
    addBatch(group, 'Splayed orchard crowns', createCrownGeometry(19), foliage, state.broadleaf);
    addBatch(group, 'Meadow hedges and water-bank shrubs', createShrubGeometry(),
        makeWoodlandMaterial(uniforms, brush, 1, true, true), state.shrubs);
    addBatch(group, 'Fir belts on the foothills', createFirGeometry(), makeWoodlandMaterial(uniforms, brush, 2, true), state.firs);
    addBatch(group, 'Woodland stems and branch forks', new THREE.CylinderGeometry(0.54, 1, 1, 6),
        makeWoodlandMaterial(uniforms, brush, 0), state.trunks);
    scene.add(group);
    return group;
}
