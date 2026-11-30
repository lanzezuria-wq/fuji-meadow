import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const beamAxis = new THREE.Vector3(0, 1, 0);

export function attach(group, geometry, material, x, y, z, width = 1, height = 1, depth = 1) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    group.add(mesh);
    return mesh;
}

export function box(group, material, x, y, z, width, height, depth) {
    return attach(group, boxGeometry, material, x, y, z, width, height, depth);
}

export function beam(group, material, start, end, width, depth = width) {
    const from = new THREE.Vector3(...start);
    const to = new THREE.Vector3(...end);
    const offset = new THREE.Vector3().subVectors(to, from);
    const center = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
    const mesh = box(group, material, center.x, center.y, center.z, width, offset.length(), depth);
    mesh.quaternion.setFromUnitVectors(beamAxis, offset.normalize());
    return mesh;
}

function collectMeshes(group, excluded, buckets) {
    for (const child of group.children) {
        if (child === excluded) {
            continue;
        }
        if (child.isMesh) {
            const meshes = buckets.get(child.material) ?? [];
            meshes.push(child);
            buckets.set(child.material, meshes);
        }
        collectMeshes(child, excluded, buckets);
    }
}

function batchMeshGeometry(group, material, meshes, toGroup) {
    const placement = new THREE.Matrix4();
    const converted = meshes.map((mesh) => {
        const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        placement.multiplyMatrices(toGroup, mesh.matrixWorld);
        geometry.applyMatrix4(placement);
        mesh.removeFromParent();
        return geometry;
    });
    group.add(new THREE.Mesh(mergeGeometries(converted), material));
}

function batchInstances(group, meshes, toGroup) {
    const first = meshes[0];
    const batch = new THREE.InstancedMesh(first.geometry, first.material, meshes.length);
    const placement = new THREE.Matrix4();
    for (const [index, mesh] of meshes.entries()) {
        placement.multiplyMatrices(toGroup, mesh.matrixWorld);
        batch.setMatrixAt(index, placement);
        mesh.removeFromParent();
    }
    batch.computeBoundingSphere();
    group.add(batch);
}

export function batchMeshes(group, excluded = null) {
    group.updateWorldMatrix(true, true);
    const toGroup = group.matrixWorld.clone().invert();
    const buckets = new Map();
    collectMeshes(group, excluded, buckets);
    for (const [material, meshes] of buckets) {
        if (meshes.length < 2) {
            continue;
        }
        const primitive = meshes[0].geometry;
        if (meshes.every((mesh) => mesh.geometry === primitive)) {
            batchInstances(group, meshes, toGroup);
        } else {
            batchMeshGeometry(group, material, meshes, toGroup);
        }
    }
}

export function surfaceGeometry(faces) {
    const positions = [];
    const uvs = [];
    for (const { points, uv } of faces) {
        for (let index = 1; index < points.length - 1; index += 1) {
            for (const vertex of [0, index, index + 1]) {
                positions.push(...points[vertex]);
                uvs.push(...uv[vertex]);
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.computeVertexNormals();
    return geometry;
}
