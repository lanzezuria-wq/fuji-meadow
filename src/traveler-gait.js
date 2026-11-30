import { MathUtils, Quaternion, Vector3 } from 'three';
import { run, walk } from './traveler-gait-data.js';

const TAU = Math.PI * 2;
const upper = new Vector3();
const lower = new Vector3();
const walkingForearm = new Vector3();
const rest = new Vector3();
const target = new Quaternion();
const shoulderInverse = new Quaternion();

function sampleClip(clip, phase) {
    const frames = clip.frames;
    const frame = MathUtils.euclideanModulo(phase / TAU, 1) * frames.length;
    const index = Math.floor(frame);
    const next = frames[(index + 1) % frames.length];
    return frames[index].map((part, i) => (
        part.map((value, j) => MathUtils.lerp(value, next[i][j], frame - index))
    ));
}

export function sampleTravelerGait(phase, running) {
    if (running <= 0) {
        return sampleClip(walk, phase);
    }
    if (running >= 1) {
        return sampleClip(run, phase);
    }
    const walking = sampleClip(walk, phase);
    const jogging = sampleClip(run, phase);
    return walking.map((part, i) => part.map((value, j) => MathUtils.lerp(value, jogging[i][j], running)));
}

export function gaitSupport(running) {
    return MathUtils.lerp(walk.support, run.support, running);
}

export function poseGaitUpperBody(rig, sample, time, stride, running) {
    const [pelvis, ...sides] = sample;
    const [hipX, hipY, hipPitch, hipYaw, hipRoll, chestPitch, chestYaw, chestRoll] = pelvis;
    const { hips, chest, head } = rig;
    hips.bone.position.copy(hips.point);
    hips.bone.position.x += hipX * .29 * stride;
    hips.bone.position.y += (hipY * MathUtils.lerp(.16, .24, running) - MathUtils.lerp(.044, .026, running)) * stride;
    hips.bone.rotation.set(hipPitch * .36 * stride, hipYaw * .38 * stride, hipRoll * .20 * stride, 'YXZ');
    chest.bone.rotation.set(chestPitch * .65 * stride, chestYaw * .48 * stride, chestRoll * .26 * stride, 'YXZ');
    head.bone.rotation.set(
        -(hips.bone.rotation.x + chest.bone.rotation.x) * .48,
        -hips.bone.rotation.y * .32 - .073 * Math.sin(time * .58) * (1 - stride * .88),
        -hips.bone.rotation.z * .65,
    );
    for (const [index, limb] of rig.sides.entries()) {
        const side = index === 0 ? -1 : 1;
        const [, , , , upperX, upperY, upperZ, lowerX, lowerY, lowerZ] = sides[index];
        const sourceSpread = MathUtils.clamp(Math.abs(upperX) * .58, .13, .28);
        const relaxedSpread = .12 + .03 * MathUtils.smoothstep(Math.abs(upperX), .12, .53);
        const spread = MathUtils.lerp(relaxedSpread, sourceSpread, running);
        upper.set(side * spread, upperY, upperZ * MathUtils.lerp(.58, .63, running)).normalize();
        lower.set(lowerX * .49, lowerY, lowerZ * .78).normalize();

        // Let the forearm follow the upper arm with a soft bend in its direction of swing.
        const upperPitch = Math.atan2(upper.z, -upper.y);
        const sourceBend = Math.atan2(lowerZ * .62, -lowerY) - upperPitch;
        const bend = .10 + .24 * MathUtils.smoothstep(sourceBend, 0, .82);
        const forearmPitch = upperPitch + bend;
        walkingForearm.set(side * .095, -Math.cos(forearmPitch), Math.sin(forearmPitch)).normalize();
        lower.lerp(walkingForearm, 1 - running).normalize();
        limb.shoulder.bone.rotation.set(0, 0, -side * rig.shape.armRest);
        rest.copy(limb.elbow.bone.position).normalize();
        target.setFromUnitVectors(rest, upper);
        limb.shoulder.bone.quaternion.slerp(target, stride);
        shoulderInverse.copy(limb.shoulder.bone.quaternion).invert();
        lower.applyQuaternion(shoulderInverse);
        rest.copy(limb.palm.position).normalize();
        target.setFromUnitVectors(rest, lower);
        limb.elbow.bone.rotation.set(-.07, 0, 0);
        limb.elbow.bone.quaternion.slerp(target, stride);
    }
}
