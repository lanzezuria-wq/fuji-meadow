import * as THREE from 'three';
import { archedInset, framedWindow, gableRoof, gableWalls, plankedDoor, step } from './props-architecture.js';
import { attach, beam, box } from './props-mesh.js';
import { bellTower, chapelYard, hamletBuildings, workshopYard } from './props-plan.js';

const jar = new THREE.LatheGeometry([
    [0, 0], [0.17, 0], [0.21, 0.07], [0.29, 0.24],
    [0.28, 0.38], [0.17, 0.49], [0.17, 0.54], [0.20, 0.55],
    [0.20, 0.61], [0.15, 0.61], [0.13, 0.50], [0.11, 0.16],
].map(([x, y]) => new THREE.Vector2(x, y)), 14);

const bell = new THREE.LatheGeometry([
    [0, 0], [0.33, 0], [0.44, -0.10], [0.32, -0.20],
    [0.24, -0.55], [0.13, -0.69], [0, -0.72],
].map(([x, y]) => new THREE.Vector2(x, -y)), 12);

const yardStone = new THREE.DodecahedronGeometry(1, 0);

function porchRoof(home, materials, doorX, front, width, tile) {
    const y = 2.14;
    for (const side of [-1, 1]) {
        const x = doorX + side * width * 0.42;
        box(home, materials.eave, x, 1.05, front + 0.94, 0.13, 2.18, 0.13);
        beam(home, materials.eave, [x, 1.72, front + 0.94], [x, 2.28, front + 0.33], 0.09);
    }
    const canopy = box(home, materials.ridge[tile], doorX, y + 0.26, front + 0.55, width, 0.14, 1.34);
    canopy.rotation.x = 0.22;
    box(home, materials.eave, doorX, y + 0.047, front + 1.11, width + 0.02, 0.13, 0.20);
    box(home, materials.fascia, doorX, y + 0.144, front + 1.17, width + 0.04, 0.082, 0.18);
    for (const offset of [-0.37, 0.0, 0.37]) {
        const rafter = box(home, materials.eave, doorX + offset * width, y + 0.11, front + 0.57, 0.073, 0.09, 1.16);
        rafter.rotation.x = 0.22;
    }
}

function addDormer(home, materials, plan) {
    const dormer = new THREE.Group();
    dormer.position.set(plan.width * 0.23, plan.height + plan.rise * 0.25, plan.depth * 0.29);
    home.add(dormer);

    const wall = materials.walls[plan.wall];
    box(dormer, wall, 0, 0.39, -0.10, 1.21, 1.18, 1.46);
    framedWindow(dormer, materials, 0, 0.62, 0.64, 0.46, 0.57, materials.shutters[plan.shutters]);

    const gable = new THREE.Group();
    gable.rotation.y = Math.PI / 2;
    dormer.add(gable);
    gableWalls(gable, wall, 1.25, 1.21, 0.98, 0.53);
    gableRoof(gable, materials, 1.56, 1.43, 1.01, 0.55, 'slate');
}

function chimney(home, materials, plan) {
    const x = plan.width * -0.28;
    const z = plan.depth * -0.22;
    const base = plan.height + plan.rise * 0.48;
    const height = plan.rise * 0.54 + 0.76;
    box(home, materials.stone, x, base + height / 2, z, 0.52, height, 0.63);
    box(home, materials.ridge[plan.tile], x, base + height + 0.06, z, 0.74, 0.19, 0.81);
    box(home, materials.shade, x, base + height + 0.156, z, 0.36, 0.014, 0.46);
}

function facadeDetails(home, materials, plan) {
    const face = plan.depth / 2;
    const shutter = materials.shutters[plan.shutters];
    if (plan.chapel) {
        archedInset(home, materials.trim, materials.door, 0, 0.1, face + 0.052, 1.35, 2.32);
        for (const x of [-2.09, 2.09]) {
            archedInset(home, materials.trim, materials.window, x, 1.48, face + 0.046, 0.72, 1.46);
            box(home, materials.trim, x, 2.06, face + 0.076, 0.67, 0.052, 0.035);
        }
        step(home, materials, 0, face + 0.41, 1.51);
        return;
    }

    const doorX = plan.barn ? 0 : plan.width * 0.12;
    const doorWidth = plan.barn ? 1.85 : 1.04;
    const doorHeight = plan.barn ? 1.93 : 1.89;
    plankedDoor(home, materials, doorX, face + 0.035, doorWidth, doorHeight);
    step(home, materials, doorX, face + 0.37, doorWidth + 0.15);
    const windowY = plan.upper ? 1.43 : 1.59;
    const windowWidth = plan.barn ? 0.54 : 0.80;
    framedWindow(home, materials, plan.width * -0.30, windowY, face + 0.018, windowWidth, 0.91, shutter);
    if (plan.width > 5.45) {
        framedWindow(home, materials, plan.width * 0.33, windowY, face + 0.018, windowWidth, 0.91, shutter);
    }
    if (plan.upper) {
        for (const x of [-plan.width * 0.28, plan.width * 0.27]) {
            framedWindow(home, materials, x, plan.height - 0.68, face + 0.018, 0.67, 0.72, shutter);
        }
    }
    if (plan.porch) {
        porchRoof(home, materials, doorX, face, 1.78, plan.tile);
    }
}

function sideWalls(home, materials, plan) {
    const trimY = plan.height + 0.06;
    for (const direction of [-1, 1]) {
        const wall = new THREE.Group();
        wall.position.x = direction * plan.width / 2;
        wall.rotation.y = direction * Math.PI / 2;
        home.add(wall);
        const across = plan.depth * 0.5;
        box(wall, materials.eave, 0, trimY, 0.024, plan.depth + 0.04, 0.14, 0.07);
        for (const x of [-across + 0.22, across - 0.22]) {
            box(wall, materials.eave, x, plan.height / 2, 0.024, 0.14, plan.height, 0.075);
        }
        if (plan.barn) {
            framedWindow(wall, materials, 0, 1.58, 0.042, 0.52, 0.52);
        } else if (plan.chapel) {
            archedInset(wall, materials.trim, materials.window, 0, 1.36, 0.041, 0.98, 1.55);
        } else {
            framedWindow(wall, materials, 0, 1.51, 0.040, 0.71, 0.92, materials.shutters[plan.shutters]);
        }
        if (plan.gableWindow) {
            framedWindow(wall, materials, 0, trimY + plan.rise * 0.30, 0.044, 0.64, 0.67);
            beam(wall, materials.eave, [-across * 0.64, trimY, 0.044], [-0.49, trimY + plan.rise * 0.40, 0.044], 0.12);
            beam(wall, materials.eave, [across * 0.64, trimY, 0.044], [0.49, trimY + plan.rise * 0.40, 0.044], 0.12);
        }
    }
    const rear = new THREE.Group();
    rear.position.z = -plan.depth / 2;
    rear.rotation.y = Math.PI;
    home.add(rear);
    for (const x of [-plan.width * 0.27, plan.width * 0.27]) {
        framedWindow(rear, materials, x, 1.55, 0.037, 0.78, 0.81, materials.shutters[plan.shutters]);
    }
}

function groupedPots(home, materials, plan) {
    const front = plan.depth / 2 + 0.52;
    const x = plan.width * -0.26;
    const pots = [
        [x, front, 0.99, materials.terracotta],
        [x - 0.52, front + 0.16, 0.75, materials.ceramic],
        [x + 0.38, front + 0.52, 0.65, materials.terracotta],
    ];
    for (const [localX, localZ, scale, material] of pots) {
        attach(home, jar, material, localX, -0.05, localZ, scale, scale, scale);
    }
}

export function buildHouse(group, layout, materials, plan) {
    if (layout.isWater?.(plan.x, plan.z)) {
        return;
    }
    const home = new THREE.Group();
    home.name = plan.name;
    home.position.set(plan.x, layout.heightAt(plan.x, plan.z) - 0.035, plan.z);
    home.rotation.y = plan.yaw;
    group.add(home);

    const wall = plan.barn && !plan.plaster ? materials.eave : materials.walls[plan.wall];
    box(home, materials.stone, 0, -0.45, 0, plan.width + 0.10, 1.64, plan.depth + 0.10);
    box(home, wall, 0, plan.height / 2, 0, plan.width, plan.height, plan.depth);
    gableWalls(home, wall, plan.width, plan.depth, plan.height, plan.rise);
    gableRoof(home, materials, plan.width + 0.44, plan.depth + 0.62, plan.height + 0.05, plan.rise + 0.1, plan.tile);

    facadeDetails(home, materials, plan);
    sideWalls(home, materials, plan);
    if (plan.dormer) {
        addDormer(home, materials, plan);
    }
    if (plan.pots) {
        groupedPots(home, materials, plan);
    }
    if (!plan.barn && !plan.chapel) {
        chimney(home, materials, plan);
    }
}

function addBelfry(group, layout, materials) {
    const tower = new THREE.Group();
    tower.name = 'Open stone belfry';
    tower.position.set(bellTower.x, layout.heightAt(bellTower.x, bellTower.z) - 0.13, bellTower.z);
    tower.rotation.y = 0.75;
    group.add(tower);
    box(tower, materials.stone, 0, 0.05, 0, 2.96, 1.28, 2.96);
    box(tower, materials.walls.lime, 0, 3.22, 0, 2.52, 6.44, 2.52);
    box(tower, materials.trim, 0, 6.43, 0, 2.68, 0.26, 2.68);
    for (const x of [-1.06, 1.06]) {
        for (const z of [-1.06, 1.06]) {
            box(tower, materials.walls.lime, x, 7.48, z, 0.44, 1.94, 0.44);
        }
    }
    attach(tower, bell, materials.iron, 0, 6.92, 0, 1.16, 1.16, 1.16);
    beam(tower, materials.eave, [-1.22, 7.78, 0], [1.22, 7.78, 0], 0.16);
    box(tower, materials.trim, 0, 8.46, 0, 2.65, 0.18, 2.65);
    const steeple = new THREE.ConeGeometry(2.28, 3.42, 4);
    steeple.rotateY(Math.PI / 4);
    attach(tower, steeple, materials.ridge.red, 0, 10.17, 0);
    archedInset(tower, materials.trim, materials.window, 0, 4.72, 1.27, 0.54, 0.99);
    beam(tower, materials.iron, [0, 11.81, 0], [0, 12.24, 0], 0.068);
}

function addYardStones(group, layout, materials, yard, amount, spread) {
    const stones = new THREE.Group();
    stones.name = 'Weathered yard paving';
    group.add(stones);
    for (let index = 0; index < amount; index += 1) {
        const angle = index * 2.399963;
        const radius = Math.sqrt((index + 0.5) / amount) * spread;
        const x = yard.x + Math.cos(angle) * radius * yard.radiusX;
        const z = yard.z + Math.sin(angle) * radius * yard.radiusZ;
        const y = layout.heightAt(x, z);
        const size = 0.18 + 0.075 * Math.sin(index * 1.87);
        const material = index % 3 === 0 ? materials.steps : materials.stone;
        const stone = attach(stones, yardStone, material, x, y - 0.018, z, size, 0.077, size * 0.71);
        stone.rotation.y = angle;
    }
}

export function addHamlet(group, layout, materials) {
    for (const plan of hamletBuildings) {
        buildHouse(group, layout, materials, plan);
    }
    addBelfry(group, layout, materials);
    addYardStones(group, layout, materials, chapelYard, 48, 0.96);
    addYardStones(group, layout, materials, workshopYard, 29, 0.91);
}
