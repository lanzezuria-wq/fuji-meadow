import { MathUtils, Quaternion, Vector3 } from 'three';

const position = new Vector3();
const restDirection = new Vector3();
const targetDirection = new Vector3();
const start = new Vector3();
const middle = new Vector3();
const axis = new Vector3();
const bendAxis = new Vector3();
const parentRotation = new Quaternion();
const desiredRotation = new Quaternion();

function aimBone(bone, rest, target, influence) {
    bone.getWorldPosition(position);
    bone.parent.getWorldQuaternion(parentRotation).invert();
    targetDirection.copy(target).sub(position).normalize().applyQuaternion(parentRotation);
    restDirection.copy(rest).normalize();
    desiredRotation.setFromUnitVectors(restDirection, targetDirection);
    bone.quaternion.slerp(desiredRotation, influence);
}

export function aimLimb(upper, lower, tip, target, pole, scale, influence = 1) {
    const first = lower.position.length() * scale;
    const second = tip.length() * scale;
    upper.getWorldPosition(start);
    axis.copy(target).sub(start);
    const distance = axis.length();
    if (distance < .0001 || influence <= 0) {
        return;
    }
    axis.multiplyScalar(1 / distance);
    const reach = MathUtils.clamp(distance, Math.abs(first - second) + .001, first + second - .001);
    const projected = (first ** 2 + reach ** 2 - second ** 2) / (2 * reach);
    bendAxis.copy(pole).sub(start);
    bendAxis.addScaledVector(axis, -bendAxis.dot(axis)).normalize();
    const bend = Math.sqrt(Math.max(0, first ** 2 - projected ** 2));
    middle.copy(start).addScaledVector(axis, projected).addScaledVector(bendAxis, bend);
    aimBone(upper, lower.position, middle, influence);
    aimBone(lower, tip, target, influence);
}
