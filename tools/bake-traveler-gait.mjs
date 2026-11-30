import { readFile, writeFile } from 'node:fs/promises';
import {
    AnimationClip,
    AnimationMixer,
    Euler,
    MathUtils,
    Object3D,
    Quaternion,
    QuaternionKeyframeTrack,
    Vector3,
    VectorKeyframeTrack,
} from 'three';

const samples = 48;
const clipTiming = {
    walk: { contacts: [.790, .355], support: .60, liftScale: .65, maxPitch: .30 },
    run: { contacts: [.815, .334], support: .41, liftScale: .49, maxPitch: .56 },
};

function readSkeleton(file) {
    const length = file.readUInt32LE(12);
    const model = JSON.parse(file.toString('utf8', 20, 20 + length));
    const dimensions = { SCALAR: 1, VEC3: 3, VEC4: 4 };
    function attribute(index) {
        const accessor = model.accessors[index];
        const view = model.bufferViews[accessor.bufferView];
        const size = accessor.count * dimensions[accessor.type];
        const offset = file.byteOffset + 28 + length + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
        return new Float32Array(file.buffer, offset, size);
    }

    const bones = model.nodes.map((node) => {
        const bone = new Object3D();
        bone.name = node.name.replace('mixamorig:', '');
        bone.position.fromArray(node.translation ?? [0, 0, 0]);
        bone.quaternion.fromArray(node.rotation ?? [0, 0, 0, 1]);
        bone.scale.fromArray(node.scale ?? [1, 1, 1]);
        return bone;
    });
    const root = new Object3D();
    for (const [index, node] of model.nodes.entries()) {
        for (const child of node.children ?? []) {
            bones[index].add(bones[child]);
        }
    }
    root.add(...model.scenes[model.scene ?? 0].nodes.map((node) => bones[node]));

    const clips = {};
    for (const source of model.animations) {
        if (!(source.name in clipTiming)) {
            continue;
        }
        const tracks = source.channels.map(({ sampler, target }) => {
            const kind = { rotation: 'quaternion', translation: 'position', scale: 'scale' }[target.path];
            const Track = kind === 'quaternion' ? QuaternionKeyframeTrack : VectorKeyframeTrack;
            const channel = source.samplers[sampler];
            return new Track(
                bones[target.node].name + '.' + kind,
                attribute(channel.input),
                attribute(channel.output),
            );
        });
        clips[source.name] = new AnimationClip(source.name, -1, tracks);
    }
    return { root, clips };
}

function sampleFrame(root) {
    root.updateMatrixWorld(true);
    const position = (name) => root.getObjectByName(name).getWorldPosition(new Vector3());
    const rotation = (name) => root.getObjectByName(name).getWorldQuaternion(new Quaternion());
    const hp = position('Hips');
    const hips = rotation('Hips');
    const chest = rotation('Spine2');
    const chestInverse = chest.clone().invert();
    const hipsAngles = new Euler().setFromQuaternion(hips, 'YXZ');
    const chestAngles = new Euler().setFromQuaternion(hips.clone().invert().multiply(chest), 'YXZ');
    const arms = ['Right', 'Left'].map((side) => {
        const shoulder = position(side + 'Arm');
        const elbow = position(side + 'ForeArm');
        const wrist = position(side + 'Hand');
        return [
            ...elbow.clone().sub(shoulder).applyQuaternion(chestInverse).normalize().toArray(),
            ...wrist.sub(elbow).applyQuaternion(chestInverse).normalize().toArray(),
        ];
    });
    const feet = ['Right', 'Left'].map((side) => {
        const ankle = position(side + 'Foot');
        const turn = rotation(side + 'Foot');
        const heel = new Vector3(0, -.088, -.065).applyQuaternion(turn).add(ankle);
        const toe = new Vector3(0, -.093, .188).applyQuaternion(turn).add(ankle);
        const sole = new Vector3(0, -.088, .054).applyQuaternion(turn).add(ankle);
        const forward = new Vector3(0, 0, 1).applyQuaternion(turn);
        return { x: ankle.x, z: sole.z, floor: Math.min(heel.y, toe.y), pitch: Math.atan2(-forward.y, forward.z) };
    });
    return {
        pelvis: [hp.x, hp.y, hipsAngles.x, hipsAngles.y, hipsAngles.z, chestAngles.x, chestAngles.y, chestAngles.z],
        arms,
        feet,
    };
}

function retime(phase, [right, left]) {
    const middle = right < left ? left : left + 1;
    const time = phase < .5
        ? MathUtils.lerp(right, middle, 2 * phase)
        : MathUtils.lerp(middle, right + 1, 2 * phase - 1);
    return time % 1;
}

function bakeClip(root, clip, settings) {
    const mixer = new AnimationMixer(root);
    mixer.clipAction(clip).play();
    const frameAt = (phase) => {
        mixer.setTime(retime(phase, settings.contacts) * clip.duration);
        return sampleFrame(root);
    };
    const frames = Array.from({ length: samples }, (_, index) => frameAt(index / samples));
    const pivotX = frames.reduce((sum, frame) => sum + frame.pelvis[0], 0) / samples;
    const pivotY = frames.reduce((sum, frame) => sum + frame.pelvis[1], 0) / samples;
    const floor = Math.min(...frames.flatMap((frame) => frame.feet.map((foot) => foot.floor)));
    const feet = [0, 1].map((side) => {
        const touchdown = side * .5;
        const takeoff = (touchdown + settings.support) % 1;
        const back = frameAt(takeoff).feet[side].z;
        const front = frameAt(touchdown).feet[side].z;
        return frames.map((frame, index) => {
            const foot = frame.feet[side];
            const phase = MathUtils.euclideanModulo(index / samples - touchdown, 1);
            const swing = MathUtils.smoothstep(phase, settings.support, settings.support + .10)
                * (1 - MathUtils.smoothstep(phase, .86, 1));
            const height = Math.max(0, foot.floor - floor - .009);
            const travel = MathUtils.clamp(2 * (foot.z - back) / Math.max(.12, front - back) - 1, -1.3, 1.3);
            return [
                travel,
                Math.min(clip.name === 'run' ? .120 : .055, height * settings.liftScale) * swing,
                MathUtils.clamp(foot.pitch, -settings.maxPitch, settings.maxPitch),
                foot.x - pivotX,
            ];
        });
    });
    mixer.stopAllAction();
    return {
        support: settings.support,
        frames: frames.map(({ pelvis, arms }, index) => [
            pelvis[0] - pivotX, pelvis[1] - pivotY, ...pelvis.slice(2),
            ...feet[0][index], ...arms[0], ...feet[1][index], ...arms[1],
        ]),
    };
}

const [input, destination] = process.argv.slice(2);
if (!input || !destination) {
    throw new Error('Usage: node tools/bake-traveler-gait.mjs Xbot.glb src/traveler-gait-data.js');
}
const { root, clips } = readSkeleton(await readFile(input));
const baked = Object.entries(clipTiming).map(([name, settings]) => {
    const { support, frames } = bakeClip(root, clips[name], settings);
    const values = (tuple) => '[' + tuple.map((value) => Number(value.toFixed(4))).join(', ') + ']';
    const rows = frames.map((row) => (
        '        [' + [values(row.slice(0, 8)), values(row.slice(8, 18)), values(row.slice(18))].join(', ') + '],'
    ));
    return `export const ${name} = {\n    support: ${support},\n    frames: [\n${rows.join('\n')}\n    ],\n};`;
});
const header = [
    '// Baked from Three.js r183 Xbot.glb. Regenerate with tools/bake-traveler-gait.mjs.',
    '// Each frame contains the pelvis and chest, the right side, and the left side.',
    '// Each side is foot travel/clearance/pitch/width, then upper-arm and forearm directions.',
].join('\n');
await writeFile(destination, header + '\n\n' + baked.join('\n\n') + '\n');
