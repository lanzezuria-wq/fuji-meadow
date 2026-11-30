import { MathUtils, Matrix3, Vector3 } from 'three';
import { aimLimb } from './traveler-limb-ik.js';
import { updateSkirtCoverage } from './traveler-skirt.js';

const position = new Vector3();
const steering = new Vector3();
const pole = new Vector3();
const elbow = new Vector3();
const playerRotation = new Matrix3();

function placeLegs(rig, seat, boost) {
    const mix = MathUtils.lerp;
    for (const [index, limb] of rig.sides.entries()) {
        const side = index === 0 ? -1 : 1;
        const thigh = mix(-1.16, -.82, boost) + .13 * Math.sin(boost * Math.PI);
        const knee = mix(1.02, 1.64, boost);
        limb.thigh.bone.rotation.x = mix(limb.thigh.bone.rotation.x, thigh, seat);
        limb.thigh.bone.rotation.z = mix(0, side * mix(-.20, .19, boost), seat);
        limb.knee.bone.rotation.x = mix(limb.knee.bone.rotation.x, knee, seat);
        limb.foot.bone.rotation.x = mix(limb.foot.bone.rotation.x, -(thigh + knee) * .62, seat);
    }
}

function holdHandle(rig, contacts, seat, boost) {
    const player = rig.root.parent;
    const scale = rig.root.scale.x;
    for (const [index, limb] of rig.sides.entries()) {
        const side = index === 0 ? -1 : 1;
        steering.copy(contacts.boostGrips[index]);
        player.localToWorld(steering);
        if (index === 0) {
            elbow.copy(contacts.cruiseGrip);
            player.localToWorld(elbow);
        } else {
            // The free hand travels from the near knee to the second point on the handle.
            limb.knee.bone.getWorldPosition(elbow);
            position.set(-.018, .083, -.025);
            position.applyMatrix3(playerRotation);
            elbow.add(position);
        }
        steering.lerpVectors(elbow, steering, boost);
        pole.set(side * .27, .78, -.12);
        rig.root.localToWorld(pole);
        aimLimb(
            limb.shoulder.bone,
            limb.elbow.bone,
            limb.palm.position,
            steering,
            pole,
            scale,
            seat,
        );
    }
}

function drapeSkirt(bone, seat, boost) {
    const mix = MathUtils.lerp;
    // Let the hem follow the front of the lap as a surface instead of following each knee.
    bone.position.y = mix(.017, .010, boost) * seat;
    bone.position.z = mix(.067, .043, boost) * seat;
    bone.rotation.x = mix(bone.rotation.x, mix(-.46, -.38, boost), seat);
    bone.rotation.z *= 1 - seat;
    bone.scale.set(1 + .05 * seat, 1 + .075 * seat, 1 + .075 * seat);
}

export function poseRidingTraveler(rig, contacts, seat, boost) {
    if (!contacts || seat <= .0001) {
        return;
    }
    const mix = MathUtils.lerp;
    const scale = rig.root.scale.x;
    const { hips, skirt, frontHem, backHem, chest, head } = rig;
    const sideways = 1 - boost;
    updateSkirtCoverage(rig, false);
    rig.root.parent.updateWorldMatrix(true, false);
    playerRotation.setFromMatrix4(rig.root.parent.matrixWorld);
    hips.bone.position.x = mix(hips.bone.position.x, -.015 * sideways, seat);
    hips.bone.position.y = mix(hips.bone.position.y, (contacts.seat.y + .050) / scale, seat);
    hips.bone.position.z = mix(hips.bone.position.z, -contacts.seat.z / scale, seat);
    hips.bone.rotation.set(mix(.05, .14, boost) * seat, 1.16 * sideways * seat, 0, 'YXZ');
    chest.bone.rotation.x = mix(chest.bone.rotation.x, mix(.38, .67, boost), seat);
    chest.bone.rotation.y = -.91 * sideways * seat;
    head.bone.rotation.x = mix(-.10, -.44, boost) * seat;
    head.bone.rotation.y += -.17 * sideways * seat;
    placeLegs(rig, seat, boost);
    drapeSkirt(skirt.bone, seat, boost);
    for (const hem of [frontHem.bone, backHem.bone]) {
        hem.position.z *= 1 - seat;
        hem.rotation.x *= 1 - seat;
    }
    holdHandle(rig, contacts, seat, boost);
    for (const mesh of rig.meshes) {
        if (mesh.morphTargetInfluences) {
            mesh.morphTargetInfluences[0] = seat;
        }
    }
}
