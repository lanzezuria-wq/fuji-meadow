import * as THREE from 'three';

const TAU = Math.PI * 2;

function makeGeometry(positions, marks, indices) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('surfaceMark', new THREE.Float32BufferAttribute(marks, 1));
    geometry.setIndex(indices);
    return geometry;
}

function appendBlade(positions, marks, indices, blade, segments, width) {
    const offset = positions.length / 3;
    const cosine = Math.cos(blade.angle);
    const sine = Math.sin(blade.angle);

    for (let step = 0; step < segments; step += 1) {
        const progress = step / segments;
        const halfWidth = width * (0.78 + 0.47 * Math.sin(Math.PI * progress)) * (1 - progress) / 2;
        const bend = blade.lean * progress * progress;
        const centerX = blade.x + sine * bend;
        const centerZ = blade.z + cosine * bend;
        const y = blade.height * progress;
        positions.push(centerX - cosine * halfWidth, y, centerZ + sine * halfWidth);
        positions.push(centerX + cosine * halfWidth, y, centerZ - sine * halfWidth);
        marks.push(0.27, 0.78);

        if (step > 0) {
            const left = offset + step * 2;
            indices.push(left - 2, left - 1, left, left - 1, left + 1, left);
        }
    }

    const tip = positions.length / 3;
    positions.push(blade.x + sine * blade.lean, blade.height, blade.z + cosine * blade.lean);
    marks.push(0.88);
    indices.push(tip - 2, tip - 1, tip);
}

export function createBladeGeometry({ segments, width, blades }) {
    const positions = [];
    const marks = [];
    const indices = [];

    for (let index = 0; index < blades; index += 1) {
        const angle = index * TAU / blades;
        const spread = blades > 1 ? 0.07 + index * 0.06 : 0;
        const blade = {
            angle,
            x: Math.cos(angle) * spread,
            z: Math.sin(angle) * spread,
            height: 1 - index * 0.15,
            lean: 0.12 + index * 0.055,
        };
        appendBlade(positions, marks, indices, blade, segments, width);
    }

    return makeGeometry(positions, marks, indices);
}

function appendFace(positions, marks, indices, corners, mark) {
    const first = positions.length / 3;

    for (const corner of corners) {
        positions.push(...corner);
        marks.push(mark);
    }

    for (let index = 1; index + 1 < corners.length; index += 1) {
        indices.push(first, first + index, first + index + 1);
    }
}

function appendFlowerHead(positions, marks, indices) {
    const center = 0.035;
    const petalCount = 7;

    for (let index = 0; index < petalCount; index += 1) {
        const angle = index * TAU / petalCount;
        const radius = 0.087 + Math.sin(index * 5.4) * 0.011;
        const tilt = Math.sin(angle) * 0.043;
        const petal = [
            [center + Math.cos(angle) * 0.009, 1.0, Math.sin(angle) * 0.009],
            [center + Math.cos(angle - 0.34) * radius * 0.79, 0.973 + tilt, Math.sin(angle - 0.34) * radius * 0.79],
            [center + Math.cos(angle) * radius, 0.987 + tilt, Math.sin(angle) * radius],
            [center + Math.cos(angle + 0.36) * radius * 0.86, 0.979 + tilt, Math.sin(angle + 0.36) * radius * 0.86],
        ];
        appendFace(positions, marks, indices, petal, 1);
    }

    const centerCorners = [];
    for (let index = 0; index < petalCount; index += 1) {
        const angle = index * TAU / petalCount;
        centerCorners.push([center + Math.cos(angle) * 0.017, 1.012, Math.sin(angle) * 0.017]);
    }
    appendFace(positions, marks, indices, centerCorners, 2);
}

export function createFlowerGeometry() {
    const positions = [];
    const marks = [];
    const indices = [];

    appendFace(positions, marks, indices, [[-0.007, 0, 0], [0.006, 0, 0], [0.022, 0.58, 0], [0.008, 0.58, 0]], 0.22);
    appendFace(positions, marks, indices, [[0.008, 0.58, 0], [0.022, 0.58, 0], [0.044, 1, 0], [0.028, 1, 0]], 0.31);
    appendFace(positions, marks, indices, [[0.014, 0.46, 0], [-0.069, 0.64, 0.025], [-0.11, 0.72, 0.03], [-0.027, 0.53, 0.012]], 0);
    appendFace(positions, marks, indices, [[0.019, 0.63, 0], [0.069, 0.73, 0.018], [0.107, 0.85, 0.027], [0.061, 0.76, 0.025]], 0);
    appendFlowerHead(positions, marks, indices);

    return makeGeometry(positions, marks, indices);
}

export function createSeedHeadGeometry() {
    const positions = [];
    const marks = [];
    const indices = [];

    appendFace(positions, marks, indices, [[-0.008, 0, 0], [0.008, 0, 0], [0.031, 0.58, 0], [0.018, 0.58, 0]], 0.18);
    appendFace(positions, marks, indices, [[0.018, 0.58, 0], [0.031, 0.58, 0], [0.061, 1, 0], [0.053, 1, 0]], 0.43);
    appendFace(positions, marks, indices, [[0.022, 0.53, 0], [-0.027, 0.69, 0.018], [-0.082, 0.78, 0.035]], 0);
    appendFace(positions, marks, indices, [[0.024, 0.57, 0], [0.064, 0.69, -0.013], [0.099, 0.83, -0.028]], 0);

    for (let index = 0; index < 5; index += 1) {
        const y = 0.76 + index * 0.042;
        const reach = 0.07 - index * 0.009;
        const x = 0.024 + (y - 0.58) * 0.074;
        const angle = index * 2.3999;
        const dx = Math.cos(angle) * reach;
        const dz = Math.sin(angle) * reach;
        const seed = [
            [x, y, 0],
            [x + dx * 0.58 - dz * 0.26, y + 0.043, dz * 0.58 + dx * 0.26],
            [x + dx, y + 0.075, dz],
            [x + dx * 0.55 + dz * 0.29, y + 0.062, dz * 0.55 - dx * 0.29],
        ];
        appendFace(positions, marks, indices, seed, 3);
    }

    return makeGeometry(positions, marks, indices);
}
