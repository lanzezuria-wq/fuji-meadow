import * as THREE from 'three';
import { hash } from './layout.js';

const stoneColors = ['#a7a18c', '#a58b69', '#888779', '#7b837d', '#bbb09a', '#82766c'];

const shoreVertex = /* glsl */ `
    varying vec3 pigment;
    varying vec3 point;
    varying vec3 slope;

    void main() {
        vec4 local = vec4(position, 1.0);
        #ifdef USE_INSTANCING
            point = (modelMatrix * instanceMatrix * local).xyz;
            mat3 transform = mat3(modelMatrix * instanceMatrix);
            slope = normalize(transpose(inverse(transform)) * normal);
            pigment = instanceColor;
        #else
            point = (modelMatrix * local).xyz;
            slope = normalize(mat3(modelMatrix) * normal);
            pigment = color;
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
    }
`;

const shoreFragment = /* glsl */ `
    uniform sampler2D brush;
    uniform vec3 sunColor;
    uniform vec3 sunDir;
    uniform vec3 fogColor;
    uniform float fogDensity;
    uniform float pondLevel;
    varying vec3 pigment;
    varying vec3 point;
    varying vec3 slope;

    void main() {
        float light = max(0.0, dot(normalize(slope), sunDir));
        float wet = 1.0 - smoothstep(pondLevel - .03, pondLevel + .09, point.y);
        float grain = texture2D(brush, point.xz * 4.1 + point.y * .75).r;
        vec3 color = pigment * (.78 + .27 * light + .31 * (grain - .50));
        color *= mix(vec3(1.0), sunColor, .51) * (1.0 - wet * .16);
        float d = distance(point, cameraPosition);
        float fog = 1.0 - exp(-d * d * fogDensity * fogDensity);
        gl_FragColor = vec4(mix(color, fogColor, fog), 1.0);
    }
`;

function shorelinePoint(layout, angle, requestedDepth) {
    const directionX = Math.cos(angle) * layout.pond.rx;
    const directionZ = Math.sin(angle) * layout.pond.rz;
    let inner = .38;
    let outer = 1.58;
    for (let step = 0; step < 13; step += 1) {
        const radius = (inner + outer) * .5;
        const ground = layout.heightAt(layout.pond.x + directionX * radius, layout.pond.z + directionZ * radius);
        if (layout.waterLevel - ground > requestedDepth) {
            inner = radius;
        } else {
            outer = radius;
        }
    }
    const radius = (inner + outer) * .5;
    const x = layout.pond.x + directionX * radius;
    const z = layout.pond.z + directionZ * radius;
    return new THREE.Vector3(x, layout.heightAt(x, z), z);
}

function addShingle(scene, layout, material) {
    const groups = [[], [], []];
    const transform = new THREE.Object3D();
    for (let fan = 0; fan < 107; fan += 1) {
        const angle = fan < 65 ? 1.92 + hash(fan, 9) * 1.42 : hash(fan, 13) * Math.PI * 2;
        const targetDepth = -.29 + hash(fan, 15) * .97;
        const center = shorelinePoint(layout, angle, targetDepth);
        const count = 4 + Math.floor(hash(fan, 19) * 21);
        for (let i = 0; i < count; i += 1) {
            const seed = fan * 29 + i;
            const scatter = .23 + hash(seed, 4) * 1.24;
            const x = center.x + (hash(seed, 2) - .5) * scatter;
            const z = center.z + (hash(seed, 3) - .5) * scatter;
            const y = layout.heightAt(x, z);
            const flat = hash(seed, 21);
            const kind = flat > .88 ? 2 : flat > .51 ? 1 : 0;
            let radius = .026 + .142 * Math.pow(hash(seed, 5), 2);
            if (i === 0 && fan % 4 === 0) {
                radius = .21 + .26 * hash(seed, 18);
            }
            transform.position.set(x, y + radius * .035, z);
            transform.rotation.set((hash(seed, 7) - .5) * .26, hash(seed, 8) * Math.PI * 2, (flat - .5) * .16);
            transform.scale.set(radius * (1.11 + flat * .76), radius * (.25 + hash(seed, 6) * .40), radius);
            transform.updateMatrix();
            groups[kind].push({
                matrix: transform.matrix.clone(),
                color: new THREE.Color(stoneColors[Math.floor(hash(seed, 11) * stoneColors.length)]),
            });
        }
    }
    const shapes = [new THREE.IcosahedronGeometry(1, 0), new THREE.IcosahedronGeometry(1, 1), new THREE.DodecahedronGeometry(1, 0)];
    for (const [index, stones] of groups.entries()) {
        const batch = new THREE.InstancedMesh(shapes[index], material, stones.length);
        batch.name = ['Shore shingle', 'Rounded lake cobbles', 'Flat slate on the shoal'][index];
        for (const [i, stone] of stones.entries()) {
            batch.setMatrixAt(i, stone.matrix);
            batch.setColorAt(i, stone.color);
        }
        batch.computeBoundingSphere();
        scene.add(batch);
    }
}

function addRibbon(buffers, path, width, sideX, sideZ, tint) {
    // Each side catches a different amount of light along the folded centre vein.
    const first = buffers.positions.length / 3;
    for (const [i, p] of path.entries()) {
        const thickness = width[i];
        buffers.positions.push(
            p.x - sideX * thickness, p.y, p.z - sideZ * thickness,
            p.x + sideZ * thickness * .33, p.y + thickness * .14, p.z - sideX * thickness * .33,
            p.x + sideX * thickness, p.y, p.z + sideZ * thickness,
        );
        for (const shade of [.74, 1.06, .92]) {
            buffers.colors.push(tint.r * shade, tint.g * shade, tint.b * shade);
        }
        if (i > 0) {
            const j = first + i * 3;
            buffers.indices.push(j - 3, j, j - 2, j - 2, j, j + 1);
            buffers.indices.push(j - 2, j + 1, j - 1, j - 1, j + 1, j + 2);
        }
    }
}

function addSedge(buffers, root, seed) {
    const count = 9 + Math.floor(hash(seed, 27) * 11);
    for (let i = 0; i < count; i += 1) {
        const id = seed * 29 + i;
        const angle = hash(id, 31) * Math.PI * 2;
        const dx = Math.cos(angle);
        const dz = Math.sin(angle);
        const stretch = .19 + hash(id, 33) * .44;
        const height = .30 + hash(id, 35) * .55;
        const base = root.clone().add(new THREE.Vector3(dx * .063, -.02, dz * .063));
        const mid = base.clone().add(new THREE.Vector3(dx * stretch * .26, height * .68, dz * stretch * .26));
        const tip = base.clone().add(new THREE.Vector3(dx * stretch, height, dz * stretch));
        const width = .015 + hash(id, 37) * .021;
        const color = new THREE.Color().setHSL(.175 + hash(id, 41) * .045, .39, .26 + hash(id, 43) * .15, THREE.SRGBColorSpace);
        addRibbon(buffers, [base, mid, tip], [width * .41, width, .0005], -dz, dx, color);
        if (i < 3 && hash(id, 51) > .32) {
            const stalk = base.clone().add(new THREE.Vector3(dx * .19, height + .36, dz * .19));
            const top = stalk.clone().add(new THREE.Vector3(dx * .14, .17, dz * .14));
            const plume = stalk.clone().lerp(top, .50);
            addRibbon(buffers, [base, stalk], [.009, .006], -dz, dx, new THREE.Color('#bca762'));
            addRibbon(buffers, [stalk, plume, top], [.006, .021, .001], -dz, dx, new THREE.Color('#d4b578'));
        }
    }
}

function addReeds(scene, layout, material) {
    const buffers = { positions: [], colors: [], indices: [] };
    for (let cluster = 0; cluster < 34; cluster += 1) {
        const angle = cluster < 16 ? 2.16 + hash(cluster, 57) * 1.38 : hash(cluster, 59) * Math.PI * 2;
        const anchor = shorelinePoint(layout, angle, -.25 + hash(cluster, 61) * .33);
        const count = 2 + Math.floor(hash(cluster, 67) * 7);
        for (let i = 0; i < count; i += 1) {
            const seed = cluster * 11 + i;
            const x = anchor.x + (hash(seed, 69) - .5) * 1.46;
            const z = anchor.z + (hash(seed, 71) - .5) * 1.26;
            addSedge(buffers, new THREE.Vector3(x, layout.heightAt(x, z), z), seed);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(buffers.colors, 3));
    geometry.setIndex(buffers.indices);
    geometry.computeVertexNormals();
    const reeds = new THREE.Mesh(geometry, material);
    reeds.name = 'Lakeshore sedges and ochre reed plumes';
    scene.add(reeds);
}

export function createLakeShore(scene, layout, uniforms) {
    const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: shoreVertex,
        fragmentShader: shoreFragment,
        side: THREE.DoubleSide,
    });
    addShingle(scene, layout, material);
    const foliageMaterial = material.clone();
    foliageMaterial.uniforms = uniforms;
    foliageMaterial.vertexColors = true;
    addReeds(scene, layout, foliageMaterial);
}
