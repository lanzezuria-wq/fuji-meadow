import * as THREE from 'three';
import { archedInset, framedWindow, step } from './props-architecture.js';
import { buildHouse } from './props-hamlet.js';
import { attach, beam, box, surfaceGeometry } from './props-mesh.js';
import { millShed, windmill } from './props-plan.js';

const drum = new THREE.CylinderGeometry(1, 1, 1, 12);
const sack = new THREE.IcosahedronGeometry(1, 1);
const sailStations = [
    { y: 2.04, left: -0.51, right: 0.14, z: 0.08 },
    { y: 2.83, left: -0.84, right: 0.08, z: 0.24 },
    { y: 3.75, left: -1.08, right: -0.04, z: 0.32 },
    { y: 4.70, left: -1.29, right: -0.16, z: 0.32 },
    { y: 5.66, left: -1.40, right: -0.27, z: 0.22 },
    { y: 6.64, left: -1.40, right: -0.36, z: 0.06 },
];

function millCapGeometry() {
    const angles = 12;
    const rings = [
        [1.76, 0.0],
        [1.78, 0.14],
        [1.54, 0.61],
        [1.06, 1.23],
        [0.53, 1.80],
        [0.10, 2.05],
    ];
    const faces = [];
    for (let side = 0; side < angles; side += 1) {
        const start = side * Math.PI * 2 / angles;
        const end = (side + 1) * Math.PI * 2 / angles;
        for (let level = 1; level < rings.length; level += 1) {
            const [outer, base] = rings[level - 1];
            const [inner, top] = rings[level];
            const points = [
                [Math.sin(start) * outer, base, Math.cos(start) * outer],
                [Math.sin(end) * outer, base, Math.cos(end) * outer],
                [Math.sin(end) * inner, top, Math.cos(end) * inner],
                [Math.sin(start) * inner, top, Math.cos(start) * inner],
            ];
            const spread = (start + end) * 0.69;
            const width = (end - start) * 1.46;
            const uv = [[spread, base], [spread + width, base], [spread + width, top], [spread, top]];
            faces.push({ points, uv });
        }
    }
    return surfaceGeometry(faces);
}

function sailPoint(station, across, offset = 0) {
    const x = THREE.MathUtils.lerp(station.left, station.right, across);
    const z = station.z - across * 0.17 + Math.sin(across * Math.PI) * 0.115;
    return [x, station.y, z + offset];
}

const sailColumns = 4;

function sailFabric() {
    const faces = [];
    const last = sailStations.length - 1;
    for (let row = 0; row < last; row += 1) {
        const lower = sailStations[row];
        const upper = sailStations[row + 1];
        for (let column = 0; column < sailColumns; column += 1) {
            const left = column / sailColumns;
            const right = (column + 1) / sailColumns;
            const points = [sailPoint(lower, left), sailPoint(lower, right), sailPoint(upper, right), sailPoint(upper, left)];
            const uv = [[left, row / last], [right, row / last], [right, (row + 1) / last], [left, (row + 1) / last]];
            faces.push({ points, uv });
        }
    }
    return surfaceGeometry(faces);
}

function stitchSailStation(sail, materials, station, end) {
    const offset = 0.016;
    const width = end ? 0.043 : 0.028;
    for (let column = 0; column < sailColumns; column += 1) {
        const from = sailPoint(station, column / sailColumns, offset);
        const to = sailPoint(station, (column + 1) / sailColumns, offset);
        beam(sail, materials.seam, from, to, width, 0.023);
    }
    const { left, right, y, z } = station;
    box(sail, materials.seam, left - 0.023, y, z - 0.020, 0.10, 0.062, 0.094);
    box(sail, materials.seam, right + 0.024, y, z - 0.16, 0.095, 0.062, 0.094);
}

function addSail(rotor, materials, fabric, angle) {
    const sail = new THREE.Group();
    sail.rotation.z = angle;
    rotor.add(sail);
    beam(sail, materials.eave, [0.09, 0.32, -0.14], [-0.38, 6.81, -0.14], 0.17, 0.18);
    beam(sail, materials.eave, [-0.02, 0.90, -0.13], [-0.93, 3.13, 0.04], 0.083);
    attach(sail, fabric, materials.linen, 0, 0, 0);
    for (const [index, station] of sailStations.entries()) {
        const { y, left, right, z } = station;
        beam(sail, materials.eave, [left - 0.04, y, z - 0.065], [right + 0.043, y, z - 0.205], 0.077, 0.075);
        const next = sailStations[index + 1];
        stitchSailStation(sail, materials, station, index === 0 || next === undefined);
        if (!next) {
            continue;
        }
        beam(sail, materials.eave, [left - 0.023, y, z - 0.026], [next.left - 0.023, next.y, next.z - 0.026], 0.059);
        beam(sail, materials.seam, [right + 0.014, y, z - 0.15], [next.right + 0.014, next.y, next.z - 0.15], 0.046);
    }
}

function addMillRotor(mill, materials) {
    const rotor = new THREE.Group();
    rotor.name = 'Timber windmill rotor';
    rotor.position.set(0, 8.35, 2.01);
    rotor.rotation.z = 0.56;
    mill.add(rotor);
    const hub = attach(rotor, drum, materials.eave, 0, 0, 0.01, 0.52, 0.83, 0.52);
    hub.rotation.x = Math.PI / 2;
    const plate = attach(rotor, drum, materials.iron, 0, 0, 0.45, 0.33, 0.115, 0.33);
    plate.rotation.x = Math.PI / 2;
    const hubCap = attach(rotor, drum, materials.trim, 0, 0, 0.52, 0.135, 0.13, 0.135);
    hubCap.rotation.x = Math.PI / 2;
    for (let index = 0; index < 4; index += 1) {
        const angle = index * Math.PI / 2 + Math.PI / 4;
        const bolt = attach(rotor, drum, materials.fascia, 0.225 * Math.cos(angle), 0.225 * Math.sin(angle), 0.51, 0.034, 0.047, 0.034);
        bolt.rotation.x = Math.PI / 2;
    }
    const fabric = sailFabric();
    for (let index = 0; index < 4; index += 1) {
        addSail(rotor, materials, fabric, index * Math.PI / 2);
    }
    return rotor;
}

function millEntrances(mill, materials) {
    archedInset(mill, materials.trim, materials.door, 0, 0.06, 2.13, 1.05, 2.19);
    for (const x of [-0.31, -0.11, 0.105, 0.29]) {
        const height = 1.83 - Math.abs(x) * 0.26;
        box(mill, materials.eave, x, height / 2 + 0.07, 2.161, 0.025, height, 0.041);
    }
    box(mill, materials.iron, 0.29, 1.07, 2.192, 0.15, 0.07, 0.048);
    step(mill, materials, 0, 2.37, 1.31);
    framedWindow(mill, materials, 0, 4.56, 1.78, 0.56, 0.83);
    const rear = new THREE.Group();
    rear.rotation.y = Math.PI;
    mill.add(rear);
    framedWindow(rear, materials, 0, 4.62, 1.79, 0.56, 0.82);
    framedWindow(rear, materials, 0, 7.09, 1.43, 0.48, 0.64);
    const side = new THREE.Group();
    side.rotation.y = -Math.PI * 0.50;
    mill.add(side);
    framedWindow(side, materials, 0, 3.54, 1.90, 0.58, 0.82);
    const pile = attach(mill, sack, materials.linen, 2.28, 0.24, 1.15, 0.34, 0.38, 0.30);
    pile.rotation.z = 0.28;
    attach(mill, sack, materials.seam, 2.01, 0.18, 1.48, 0.35, 0.22, 0.33);
}

export function addWindmill(group, layout, materials) {
    buildHouse(group, layout, materials, millShed);
    const mill = new THREE.Group();
    mill.name = 'Hillside sail mill';
    mill.position.set(windmill.x, layout.heightAt(windmill.x, windmill.z) - 0.095, windmill.z);
    mill.rotation.y = -0.35;
    group.add(mill);
    const tower = new THREE.CylinderGeometry(1.32, 2.17, 8.32, 12);
    attach(mill, tower, materials.walls.lime, 0, 4.11, 0);
    attach(mill, drum, materials.stone, 0, -0.06, 0, 2.24, 1.27, 2.24);
    attach(mill, drum, materials.trim, 0, 0.56, 0, 2.17, 0.12, 2.17);
    attach(mill, drum, materials.eave, 0, 8.13, 0, 1.44, 0.23, 1.44);
    attach(mill, millCapGeometry(), materials.roofs.russet, 0, 8.25, 0);
    attach(mill, drum, materials.ridge.russet, 0, 10.30, 0, 0.14, 0.15, 0.14);
    const shaft = attach(mill, drum, materials.eave, 0, 8.35, 1.55, 0.22, 0.91, 0.22);
    shaft.rotation.x = Math.PI / 2;
    millEntrances(mill, materials);
    return addMillRotor(mill, materials);
}
