import * as THREE from 'three';
import { attach, beam, box, surfaceGeometry } from './props-mesh.js';

const ridgeTube = new THREE.CylinderGeometry(1, 1, 1, 9);
const tileLip = new THREE.CylinderGeometry(0.83, 1, 1, 6);

function eaveTiles(group, material, width, edge, height, pitch) {
    const count = Math.ceil(width / 0.29);
    const spacing = width / count;
    const angle = Math.sign(edge) * (pitch - Math.PI / 2);
    for (let index = 0; index < count; index += 1) {
        const u = -width / 2 + spacing * (index + 0.5);
        const overhang = 0.037 * Math.sin(index * 2.4);
        const lip = attach(group, tileLip, material, u, height + 0.021, edge + overhang, 0.085, 0.17, 0.074);
        lip.rotation.x = angle;
    }
}

export function gableWalls(group, material, width, depth, height, rise) {
    const x = width / 2;
    const z = depth / 2;
    const faces = [
        { points: [[-x, 0, -z], [-x, 0, z], [-x, rise, 0]], uv: [[0, 0], [depth, 0], [z, rise]] },
        { points: [[x, 0, z], [x, 0, -z], [x, rise, 0]], uv: [[0, 0], [depth, 0], [z, rise]] },
    ];
    attach(group, surfaceGeometry(faces), material, 0, height, 0);
}

export function gableRoof(group, materials, width, depth, eaveHeight, rise, tile) {
    const x = width / 2;
    const z = depth / 2;
    const span = Math.hypot(rise, z);
    const front = [[-x, 0, z], [x, 0, z], [x, rise, 0], [-x, rise, 0]];
    const back = [[x, 0, -z], [-x, 0, -z], [-x, rise, 0], [x, rise, 0]];
    const uv = [[0, 0], [width, 0], [width, span], [0, span]];
    const faces = [{ points: front, uv }, { points: back, uv }];
    attach(group, surfaceGeometry(faces), materials.roofs[tile], 0, eaveHeight, 0);

    for (const side of [-1, 1]) {
        box(group, materials.eave, 0, eaveHeight - 0.09, side * z, width + 0.025, 0.16, 0.17);
        beam(group, materials.eave, [side * x, eaveHeight, -z], [side * x, eaveHeight + rise, 0], 0.15);
        beam(group, materials.eave, [side * x, eaveHeight, z], [side * x, eaveHeight + rise, 0], 0.15);
        const pitch = Math.atan2(rise, z);
        const drip = box(group, materials.ridge[tile], 0, eaveHeight + 0.017, side * (z - 0.055), width, 0.09, 0.16);
        drip.rotation.x = side * pitch;
        eaveTiles(group, materials.ridge[tile], width, side * (z + 0.036), eaveHeight, pitch);
    }

    const ridge = attach(group, ridgeTube, materials.ridge[tile], 0, eaveHeight + rise, 0, 0.115, width + 0.21, 0.115);
    ridge.rotation.z = Math.PI / 2;
}

export function framedWindow(group, materials, x, y, z, width, height, shutters = null) {
    box(group, materials.trim, x, y, z, width + 0.14, height + 0.12, 0.09);
    box(group, materials.shade, x, y, z + 0.059, width, height, 0.044);
    box(group, materials.window, x, y, z + 0.078, width - 0.13, height - 0.12, 0.026);
    box(group, materials.glass, x, y + height * 0.26, z + 0.095, width - 0.18, height * 0.14, 0.012);
    box(group, materials.trim, x, y, z + 0.11, 0.042, height - 0.08, 0.032);
    box(group, materials.trim, x, y + height * 0.07, z + 0.11, width - 0.13, 0.038, 0.029);
    box(group, materials.trim, x, y - height / 2 - 0.043, z + 0.087, width + 0.24, 0.10, 0.22);
    if (shutters === null) {
        return;
    }
    for (const side of [-1, 1]) {
        const shutterX = x + side * width * 0.71;
        const shutter = box(group, shutters, shutterX, y, z + 0.045, width * 0.32, height - 0.01, 0.055);
        shutter.rotation.y = side * 0.19;
        for (const offset of [-0.25, 0.24]) {
            box(group, materials.eave, shutterX, y + offset * height, z + 0.075, width * 0.25, 0.044, 0.019);
        }
    }
}

export function plankedDoor(group, materials, x, z, width, height) {
    box(group, materials.trim, x, height / 2, z, width + 0.23, height + 0.19, 0.11);
    box(group, materials.shade, x, height / 2, z + 0.052, width + 0.035, height, 0.065);
    const strip = width / 5;
    for (let index = 0; index < 5; index += 1) {
        const boardX = x + (index - 2) * strip;
        box(group, materials.door, boardX, height / 2, z + 0.091, strip * 0.94, height - 0.13, 0.052);
    }
    for (const y of [height * 0.28, height * 0.74]) {
        box(group, materials.eave, x, y, z + 0.123, width + 0.02, 0.10, 0.041);
    }
    box(group, materials.iron, x + width * 0.27, height * 0.51, z + 0.151, 0.07, 0.10, 0.08);
}

function archGeometry(width, height, base) {
    const radius = width / 2;
    const spring = height - radius;
    const shape = new THREE.Shape();
    shape.moveTo(-radius, base);
    shape.lineTo(radius, base);
    shape.lineTo(radius, base + spring);
    shape.absarc(0, base + spring, radius, 0, Math.PI, false);
    shape.lineTo(-radius, base);
    return new THREE.ShapeGeometry(shape, 8);
}

export function archedInset(group, trim, panel, x, y, z, width, height) {
    attach(group, archGeometry(width + 0.28, height + 0.18, -0.08), trim, x, y, z);
    attach(group, archGeometry(width, height, 0), panel, x, y, z + 0.015);
}

export function step(group, materials, x, z, width) {
    box(group, materials.steps, x, -0.075, z, width, 0.31, 0.70);
    box(group, materials.trim, x, 0.086, z - 0.035, width + 0.08, 0.12, 0.60);
    box(group, materials.steps, x, -0.16, z + 0.48, width + 0.26, 0.27, 0.37);
}
