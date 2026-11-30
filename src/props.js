import * as THREE from 'three';
import { addHamlet, buildHouse } from './props-hamlet.js';
import { makeBuildingMaterials } from './props-materials.js';
import { batchMeshes } from './props-mesh.js';
import { addWindmill } from './props-mill.js';
import { distantFarm } from './props-plan.js';

export function createProps(scene, layout, uniforms) {
    const hamlet = new THREE.Group();
    hamlet.name = 'Hill hamlet';
    scene.add(hamlet);

    const mill = new THREE.Group();
    mill.name = 'Sail mill and store';
    scene.add(mill);

    const materials = makeBuildingMaterials(uniforms);
    addHamlet(hamlet, layout, materials);
    for (const building of distantFarm) {
        buildHouse(mill, layout, materials, building);
    }
    const rotor = addWindmill(mill, layout, materials);
    batchMeshes(hamlet);
    batchMeshes(mill, rotor);
    batchMeshes(rotor);

    let elapsed = 0;
    return {
        update(dt) {
            elapsed += dt;
            const wind = 0.31 + 0.043 * Math.sin(elapsed * 0.73) + 0.025 * Math.sin(elapsed * 1.49);
            rotor.rotation.z -= wind * dt;
        },
    };
}
