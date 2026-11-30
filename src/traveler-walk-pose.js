import { MathUtils, Quaternion, Vector3 } from 'three';
import { aimLimb } from './traveler-limb-ik.js';
import { gaitSupport, sampleTravelerGait } from './traveler-gait.js';

const TAU = Math.PI * 2;
const ankle = new Vector3();
const sole = new Vector3();
const pole = new Vector3();
const thigh = new Vector3();
const sagittal = new Vector3(1, 0, 0);
const guide = new Quaternion();
const turn = new Quaternion();
const rootRotation = new Quaternion();

export function walkingFootCycle(phase, side, running = 0, sample = sampleTravelerGait(phase, running)) {
    const cycle = MathUtils.euclideanModulo(phase / TAU + side * .5, 1);
    const support = gaitSupport(running);
    const [travel, lift, pitch, width] = sample[side + 1];
    if (cycle < support) {
        return { forward: 1 - 2 * cycle / support, lift: 0, pitch, width, planted: true };
    }
    const progress = (cycle - support) / (1 - support);
    const ease = MathUtils.smootherstep(progress, 0, 1);
    const tangent = -2 * (1 - support) / support;
    const overshoot = tangent * progress * (1 - progress) * (1 - 2 * progress);
    const edge = MathUtils.smoothstep(progress, 0, .27) * (1 - MathUtils.smoothstep(progress, .73, 1));
    return {
        forward: MathUtils.lerp(2 * ease - 1 + overshoot, travel, edge),
        lift: lift * MathUtils.smoothstep(progress, 0, .16) * (1 - MathUtils.smoothstep(progress, .83, 1)),
        pitch,
        width,
        planted: false,
    };
}

function footTarget(root, limb, path, stride, groundAt) {
    guide.setFromAxisAngle(sagittal, path.pitch * stride);
    sole.set(path.x, .007, path.z);
    root.localToWorld(sole);
    if (groundAt) {
        sole.y = groundAt(sole.x, sole.z) + .007 * root.scale.x;
    }
    const roll = Math.sin(path.pitch * stride);
    const contactOffset = Math.abs(roll) * (roll > 0 ? .046 : .029);
    sole.y += (path.lift + contactOffset) * root.scale.x;
    root.getWorldQuaternion(rootRotation);
    turn.copy(rootRotation).multiply(guide);
    ankle.copy(limb.sole.position).applyQuaternion(turn).multiplyScalar(-root.scale.x).add(sole);
    path.ankle.copy(ankle);
    path.rotation.copy(turn);
}

function requiredHipDrop(rig, limb, target) {
    ankle.copy(target);
    rig.root.worldToLocal(ankle);
    limb.thigh.bone.getWorldPosition(thigh);
    rig.root.worldToLocal(thigh);
    const reach = limb.knee.bone.position.length() + limb.foot.bone.position.length() - .004;
    const planar = (ankle.x - thigh.x) ** 2 + (ankle.z - thigh.z) ** 2;
    const verticalReach = Math.sqrt(Math.max(.080, reach ** 2 - planar));
    return thigh.y - ankle.y - verticalReach;
}

function placeFoot(rig, limb, path) {
    pole.set(path.x, .38, .47);
    rig.root.localToWorld(pole);
    aimLimb(limb.thigh.bone, limb.knee.bone, limb.foot.bone.position, path.ankle, pole, rig.root.scale.x);
    limb.foot.bone.parent.getWorldQuaternion(guide).invert();
    limb.foot.bone.quaternion.copy(guide.multiply(path.rotation));
}

export function poseWalkingTraveler(rig, phase, stride, stepLength, groundAt, running, sample) {
    if (stride <= .005) {
        return;
    }
    const reach = MathUtils.lerp(.52, .41, running) * stepLength / rig.root.scale.x;
    let drop = 0;
    const paths = rig.sides.map((limb, index) => {
        const cycle = walkingFootCycle(phase, index, running, sample);
        const side = index === 0 ? -1 : 1;
        const path = {
            x: side * (rig.shape.legX - .021 * stride) + cycle.width * .14 * stride,
            z: rig.shape.soleZ + cycle.forward * reach * stride,
            lift: cycle.lift * stride,
            pitch: cycle.pitch,
            ankle: new Vector3(),
            rotation: new Quaternion(),
        };
        footTarget(rig.root, limb, path, stride, groundAt);
        // Both legs contribute continuously even while their support roles change.
        drop = Math.max(drop, requiredHipDrop(rig, limb, path.ankle));
        return path;
    });

    rig.hips.bone.position.y -= Math.min(drop, .066 * stride);
    for (const [index, limb] of rig.sides.entries()) {
        placeFoot(rig, limb, paths[index]);
    }
}
