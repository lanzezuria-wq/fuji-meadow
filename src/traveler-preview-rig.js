import {
    Bone,
    Group,
    MathUtils,
    Object3D,
    Skeleton,
    SkinnedMesh,
    Vector3,
    Uint16BufferAttribute,
    Float32BufferAttribute,
} from 'three';
import { poseWalkingTraveler } from './traveler-walk-pose.js';
import { poseGaitUpperBody, sampleTravelerGait } from './traveler-gait.js';
import { createSkirtCoverage, updateSkirtCoverage } from './traveler-skirt.js';

const profile = {
    gingham: {
        hip: .548, knee: .372, ankle: .086, legX: .058, legZ: -.014, soleZ: .024,
        armRest: .24,
        elbow: [.142, .776, .012],
        palm: [.247, .594, .039],
        thighDepth: .002,
        armBoundary: [
            [.52, .160, .206],
            [.62, .150, .191],
            [.67, .128, .165],
            [.71, .121, .146],
            [.736, .107, .128],
            [.769, .091, .111],
            [.802, .074, .096],
            [.833, .073, .086],
            [.861, .075, .078],
            [.878, .074, .084],
            [.909, .084, .119],
            [.960, .100, .135],
        ],
    },
    cardigan: {
        hip: .555, knee: .358, ankle: .086, legX: .058, legZ: .005, soleZ: .043,
        armRest: .20,
        elbow: [.135, .774, .013],
        palm: [.240, .578, .027],
        thighDepth: .021,
        armBoundary: [
            [.52, .164, .204],
            [.62, .141, .174],
            [.650, .128, .151],
            [.675, .127, .140],
            [.695, .117, .127],
            [.715, .108, .118],
            [.735, .098, .108],
            [.755, .089, .099],
            [.775, .085, .092],
            [.795, .081, .085],
            [.814, .076, .083],
            [.848, .073, .123],
            [.960, .097, .134],
        ],
    },
};

function addJoint(joints, name, point, parent) {
    const bone = new Bone();
    bone.name = name;
    bone.position.set(...point);
    const rest = bone.position.clone();
    if (parent) {
        bone.position.sub(parent.point);
        parent.bone.add(bone);
    }
    const joint = { bone, point: rest, index: joints.length };
    joints.push(joint);
    return joint;
}

function rigOutfit(look) {
    const shape = profile[look];
    const joints = [];
    const hips = addJoint(joints, 'Hips', [0, shape.hip, shape.legZ], null);
    const skirt = addJoint(joints, 'Skirt', hips.point.toArray(), hips);
    const frontHem = addJoint(joints, 'FrontHem', hips.point.toArray(), skirt);
    const backHem = addJoint(joints, 'BackHem', hips.point.toArray(), skirt);
    const chest = addJoint(joints, 'Chest', [0, .78, 0], hips);
    const head = addJoint(joints, 'Head', [0, .997, 0], chest);
    const sides = [-1, 1].map((side) => {
        const shoulder = addJoint(joints, 'Shoulder', [side * .109, .923, .001], chest);
        const elbow = addJoint(joints, 'Elbow', [side * shape.elbow[0], shape.elbow[1], shape.elbow[2]], shoulder);
        const palm = new Object3D();
        palm.position.set(side * shape.palm[0], shape.palm[1], shape.palm[2]).sub(elbow.point);
        elbow.bone.add(palm);
        const thigh = addJoint(joints, 'Thigh', [side * shape.legX, shape.hip - .016, shape.legZ], hips);
        const knee = addJoint(joints, 'Knee', [side * shape.legX, shape.knee, shape.legZ], thigh);
        const foot = addJoint(joints, 'Foot', [side * shape.legX, shape.ankle, shape.legZ], knee);
        const sole = new Object3D();
        sole.position.set(0, -shape.ankle + .007, shape.soleZ - shape.legZ);
        foot.bone.add(sole);
        return { shoulder, elbow, palm, thigh, knee, foot, sole };
    });
    return { hips, skirt, frontHem, backHem, chest, head, sides, joints, shape };
}

function armWeight(x, y, boundary) {
    if (y <= boundary[0][0] || y >= boundary.at(-1)[0]) {
        return 0;
    }
    // Each row is a rest-pose slice through the gap between the torso and the arms.
    const upper = boundary.findIndex(([height]) => height >= y);
    const [lowHeight, lowTorso, lowArm] = boundary[upper - 1];
    const [highHeight, highTorso, highArm] = boundary[upper];
    const fraction = (y - lowHeight) / (highHeight - lowHeight);
    const inner = MathUtils.lerp(lowTorso, highTorso, fraction);
    const outer = MathUtils.lerp(lowArm, highArm, fraction);
    return MathUtils.smoothstep(Math.abs(x), inner, outer)
        * (1 - MathUtils.smoothstep(y, .914, .960));
}

function skirtShare(x, y, z, shape) {
    const across = (Math.abs(x) - shape.legX) / .043;
    const depth = (z - shape.thighDepth) / .053;
    const fromLeg = MathUtils.smoothstep(across ** 2 + depth ** 2, .93, 1.40);
    const aboveKnee = MathUtils.smoothstep(y, .464, .534);
    return MathUtils.lerp(fromLeg, 1, aboveKnee);
}

function weightsAt(x, y, z, rig, bindArms, surface) {
    const amount = MathUtils.smoothstep;
    const side = rig.sides[x < 0 ? 0 : 1];
    const arm = bindArms ? armWeight(x, y, rig.shape.armBoundary) : 0;
    const upper = amount(y, .63, .78);
    if (arm > 0) {
        const bend = 1 - amount(y, rig.shape.elbow[1] - .030, rig.shape.elbow[1] + .033);
        const torso = 1 - arm;
        return [
            [side.shoulder, arm * (1 - bend)],
            [side.elbow, arm * bend],
            [rig.chest, torso * upper],
            [rig.hips, torso * (1 - upper)],
        ];
    }
    if (y > .62) {
        const neck = amount(y, .951, 1.021);
        return [[rig.head, neck], [rig.chest, upper * (1 - neck)], [rig.hips, 1 - upper]];
    }
    const skirtWidth = .016 + .057 * amount(y, .375, .432);
    const split = amount(x, -skirtWidth, skirtWidth);
    if (y > .407 || surface < 0) {
        const swing = 1 - amount(y, .449, .620);
        const measured = skirtShare(x, y, z, rig.shape);
        const shape = surface === 0 ? measured : (1 - surface) * .5;
        const skirt = MathUtils.lerp(shape, measured, amount(y, .528, .554)) * swing;
        const front = amount(z, rig.shape.thighDepth - .037, rig.shape.thighDepth + .037);
        const leg = swing - skirt;
        return [
            [rig.hips, 1 - swing],
            [rig.frontHem, skirt * front],
            [rig.backHem, skirt * (1 - front)],
            [side.thigh, leg],
        ];
    }
    const bend = 1 - amount(y, rig.shape.knee - .050, rig.shape.knee + .037);
    const ankle = 1 - amount(y, .063, .111);
    return [
        [rig.sides[0].thigh, (1 - bend) * (1 - split)],
        [rig.sides[1].thigh, (1 - bend) * split],
        [side.knee, bend * (1 - ankle)],
        [side.foot, bend * ankle],
    ];
}

function skinGeometry(geometry, rig, bindArms) {
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const surface = geometry.getAttribute('skirtSurface')
        ?? new Float32BufferAttribute(new Float32Array(positions.count), 1);
    geometry.setAttribute('skirtSurface', surface);
    const indices = new Uint16Array(positions.count * 4);
    const weights = new Float32Array(positions.count * 4);
    for (let row = 0; row < positions.count; row += 1) {
        const x = positions.getX(row);
        const y = positions.getY(row);
        const influences = weightsAt(x, y, positions.getZ(row), rig, bindArms, surface.getX(row));
        for (const [channel, [joint, weight]] of influences.entries()) {
            const index = row * 4 + channel;
            indices[index] = joint.index;
            weights[index] = weight;
        }
        if (bindArms && y > .799 && y < .916) {
            widenUpperArm(positions, normals, row, x, y, rig.shape);
        }
    }
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4));
    if (bindArms) {
        addRidingArmMorph(geometry, rig);
    }
}

function armSegments(rig) {
    return rig.sides.map(({ shoulder, elbow, palm }) => {
        const upper = elbow.point.clone().sub(shoulder.point).normalize();
        const lower = palm.position.clone().normalize();
        return { shoulder: shoulder.point, elbow: elbow.point, upper, lower };
    });
}

function radialOffset(point, origin, axis, radial) {
    radial.copy(point).sub(origin);
    radial.addScaledVector(axis, -radial.dot(axis));
}

function addRidingArmMorph(geometry, rig) {
    const positions = geometry.getAttribute('position');
    const segments = armSegments(rig);
    const deltas = new Float32Array(positions.count * 3);
    const point = new Vector3();
    const upper = new Vector3();
    const lower = new Vector3();
    const elbowHeight = rig.shape.elbow[1];

    for (let row = 0; row < positions.count; row += 1) {
        const y = positions.getY(row);
        if (y <= .635 || y >= .927) {
            continue;
        }
        point.fromBufferAttribute(positions, row);
        const part = segments[point.x < 0 ? 0 : 1];
        const skin = armWeight(point.x, y, rig.shape.armBoundary);
        const cuff = MathUtils.smoothstep(y, .635, .704);
        const shoulder = 1 - MathUtils.smoothstep(y, .866, .927);
        const bend = 1 - MathUtils.smoothstep(Math.abs(y - elbowHeight), 0, .067);
        const expansion = skin * cuff * shoulder * (.16 + .12 * bend);
        radialOffset(point, part.shoulder, part.upper, upper);
        radialOffset(point, part.elbow, part.lower, lower);
        const upperArm = MathUtils.smoothstep(y, elbowHeight - .03, elbowHeight + .03);
        lower.lerp(upper, upperArm).multiplyScalar(expansion).toArray(deltas, row * 3);
    }

    const volume = new Float32BufferAttribute(deltas, 3);
    volume.name = 'RidingArmVolume';
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = [volume];
}

function widenUpperArm(positions, normals, row, x, y, shape) {
    const lower = MathUtils.smoothstep(y, .799, .84);
    const upper = 1 - MathUtils.smoothstep(y, .871, .916);
    const width = 1 + .04 * lower * upper * armWeight(x, y, shape.armBoundary);
    const armHeight = MathUtils.smoothstep(y, shape.elbow[1], .923);
    const center = Math.sign(x) * MathUtils.lerp(shape.elbow[0], .109, armHeight);
    positions.setX(row, center + (x - center) * width);
    if (normals && width > 1) {
        const nx = normals.getX(row) / width;
        const ny = normals.getY(row);
        const nz = normals.getZ(row);
        const length = Math.hypot(nx, ny, nz) || 1;
        normals.setXYZ(row, nx / length, ny / length, nz / length);
    }
}

export function createPreviewRig(look, geometries, height, coverage = createSkirtCoverage()) {
    const rig = rigOutfit(look);
    const root = new Group();
    root.rotation.y = Math.PI;
    root.scale.setScalar(1.58 / height);
    root.add(rig.hips.bone);
    const meshes = geometries.map(({ geometry, material, bindArms = true }) => {
        skinGeometry(geometry, rig, bindArms);
        const mesh = new SkinnedMesh(geometry, material);
        mesh.name = look;
        mesh.frustumCulled = false;
        root.add(mesh);
        return mesh;
    });
    root.updateMatrixWorld(true);
    const skeleton = new Skeleton(rig.joints.map((joint) => joint.bone));
    for (const mesh of meshes) {
        mesh.bind(skeleton);
    }
    return { ...rig, root, meshes, coverage };
}

function followSkirt(rig, phase, stride, running) {
    const { skirt, frontHem, backHem, sides } = rig;
    const left = sides[0].thigh.bone.rotation.x;
    const right = sides[1].thigh.bone.rotation.x;
    const forward = Math.max(0, -left, -right);
    const backward = Math.max(0, left, right);
    const sway = Math.sin(phase - .55) * stride;

    skirt.bone.position.set(0, 0, 0);
    skirt.bone.scale.set(1 + .012 * stride, 1, 1);
    skirt.bone.rotation.set(.006 * Math.sin(phase * 2 - .70) * stride, .009 * sway, -.010 * sway);
    // Add clearance in depth so the leading knee can pass with little lift at the hem.
    frontHem.bone.position.set(0, 0, (.018 + .019 * running) * stride + .071 * Math.min(.90, forward));
    backHem.bone.position.set(0, 0, -.010 * stride - .072 * Math.min(.57, backward));
    frontHem.bone.rotation.x = -.026 * stride;
    backHem.bone.rotation.x = .018 * stride;
}

export function posePreviewRig(rig, time, phase, stride, stepLength = .54, groundAt, running = 0) {
    for (const mesh of rig.meshes) {
        if (mesh.morphTargetInfluences) {
            mesh.morphTargetInfluences[0] = 0;
        }
    }
    const sample = sampleTravelerGait(phase, running);
    poseGaitUpperBody(rig, sample, time, stride, running);
    for (const limb of rig.sides) {
        limb.thigh.bone.rotation.set(0, 0, 0);
        limb.knee.bone.rotation.set(0, 0, 0);
        limb.foot.bone.rotation.set(0, 0, 0);
    }
    poseWalkingTraveler(rig, phase, stride, stepLength, groundAt, running, sample);
    followSkirt(rig, phase, stride, running);
    updateSkirtCoverage(rig, stride > .005);
}
