import * as THREE from 'three';

const tau = Math.PI * 2;

function crownRadius(x, y, z) {
    return 1 + 0.13 * Math.sin(5.3 * x + 3.1 * y) * Math.cos(5.7 * z - 2.0 * y)
        + 0.075 * Math.sin(12.6 * x - 8.6 * y + 7.3 * z);
}

function putVertex(vertices, normals, point, normal) {
    vertices.push(point.x, point.y, point.z);
    normals.push(normal.x, normal.y, normal.z);
}

function addLeafBrush(vertices, normals, index, count) {
    const y = 1 - (index + 0.5) * 2 / count;
    const angle = index * 2.399963;
    const radius = Math.sqrt(1 - y * y);
    const radial = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    const axis = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
    const side = new THREE.Vector3().crossVectors(radial, axis);
    axis.multiplyScalar(0.20 + 0.08 * Math.sin(index * 9.5));
    side.multiplyScalar(0.10 + 0.03 * Math.sin(index * 8.1));

    const base = radial.clone().multiplyScalar(crownRadius(radial.x, radial.y, radial.z) - 0.04);
    const ridge = base.clone().addScaledVector(radial, 0.135);
    const outline = [
        base.clone().addScaledVector(axis, -0.85),
        base.clone().addScaledVector(side, 0.85).addScaledVector(axis, -0.41),
        ridge.clone().addScaledVector(side, 0.65).addScaledVector(axis, 0.43),
        ridge.clone().addScaledVector(axis, 1.18),
        base.clone().addScaledVector(side, -0.83).addScaledVector(axis, 0.42),
    ];
    for (const [corner, vertex] of outline.entries()) {
        putVertex(vertices, normals, vertex, radial);
        putVertex(vertices, normals, outline[(corner + 1) % outline.length], radial);
        putVertex(vertices, normals, ridge, radial);
    }
}

export function createCrownGeometry(leafCount) {
    const scaffold = new THREE.IcosahedronGeometry(1, 1);
    const unit = scaffold.attributes.position;
    const vertices = [];
    const normals = [];
    const radial = new THREE.Vector3();
    const point = new THREE.Vector3();
    for (let index = 0; index < unit.count; index += 1) {
        radial.fromBufferAttribute(unit, index).normalize();
        const radius = crownRadius(radial.x, radial.y, radial.z);
        point.copy(radial).multiplyScalar(radius);
        putVertex(vertices, normals, point, radial);
    }
    scaffold.dispose();
    for (let index = 0; index < leafCount; index += 1) {
        addLeafBrush(vertices, normals, index, leafCount);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return geometry;
}

export function createFirGeometry() {
    const profile = [
        [0.11, 0.12, -0.38],
        [0.19, 1.00, 0.11],
        [0.44, 0.51, 0.82],
        [0.37, 0.84, 0.16],
        [0.64, 0.32, 0.91],
        [0.57, 0.64, 0.20],
        [0.81, 0.19, 0.80],
        [0.75, 0.34, 0.25],
        [1.00, 0.00, 0.72],
    ];
    const spokes = 8;
    const vertices = [];
    const normals = [];
    const faces = [];
    for (const [row, [height, width, lift]] of profile.entries()) {
        for (let spoke = 0; spoke < spokes; spoke += 1) {
            const angle = (spoke + row * 0.39) * tau / spokes;
            const lobe = spoke % 2 === 0 ? 1.08 : 0.73;
            const irregularity = 1 + 0.19 * Math.sin(row * 3.82 + spoke * 8.17);
            const radius = width * lobe * irregularity;
            const drift = 0.29 * height * height;
            const ripple = 0.057 * width * Math.sin(2.6 * spoke + 5.3 * row);
            vertices.push(Math.cos(angle) * radius + drift, height + ripple, Math.sin(angle) * radius);
            normals.push(Math.cos(angle), lift, Math.sin(angle));
            if (row === 0) {
                continue;
            }
            const nextSpoke = (spoke + 1) % spokes;
            const lower = (row - 1) * spokes;
            const upper = row * spokes;
            faces.push(lower + spoke, upper + spoke, lower + nextSpoke);
            faces.push(lower + nextSpoke, upper + spoke, upper + nextSpoke);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setIndex(faces);
    return geometry;
}
