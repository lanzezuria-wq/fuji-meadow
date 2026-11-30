import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Group, MeshBasicMaterial, Vector3 } from 'three';
import { createPreviewRig, posePreviewRig } from '../src/traveler-preview-rig.js';
import { poseRidingTraveler } from '../src/traveler-riding-pose.js';
import { createBroom } from '../src/broom.js';
import { walkingFootCycle } from '../src/traveler-walk-pose.js';

const coordinates = [
    0, 1.17, 0,
    .19, .74, .01,
    0, .56, .09,
    -.061, .36, .009,
    .061, .012, .026,
];

async function readPreviewPositions(look) {
    const path = new URL(`../public/travelers/${look}-preview.glb`, import.meta.url);
    const file = await readFile(path);
    const jsonSize = file.readUInt32LE(12);
    const model = JSON.parse(file.toString('utf8', 20, 20 + jsonSize));
    const primitive = model.meshes[0].primitives[0];
    const accessor = model.accessors[primitive.attributes.POSITION];
    const view = model.bufferViews[accessor.bufferView];
    const start = 28 + jsonSize + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    return new Float32Array(file.buffer, file.byteOffset + start, accessor.count * 3);
}

const forearmSlices = {
    gingham: { lower: .764, upper: .780, innerArm: .126, torso: .083 },
    cardigan: { lower: .689, upper: .705, innerArm: .134, torso: .110 },
};

test('upper-arm adjustment stays inside the sleeve and adds only a small amount of width', () => {
    const points = [.140, .847, 0, .054, .847, 0, .191, .716, 0];
    for (const look of ['gingham', 'cardigan']) {
        const geometry = new BufferGeometry();
        const position = new Float32BufferAttribute(points, 3);
        geometry.setAttribute('position', position);
        createPreviewRig(look, [{ geometry, material: new MeshBasicMaterial() }], 1.17);
        const increase = position.getX(0) - points[0];
        assert.ok(increase > .0003 && increase < .002);
        assert.ok(Math.abs(position.getX(1) - points[3]) < .000001);
        assert.ok(Math.abs(position.getX(2) - points[6]) < .000001);
    }
});

test('riding volume rounds out the forearm without inflating the hand or torso', () => {
    const geometry = new BufferGeometry();
    const points = [.172, .780, .021, .243, .592, .038, .047, .780, .066];
    geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
    const rig = createPreviewRig('gingham', [{ geometry, material: new MeshBasicMaterial() }], 1.177);
    const player = new Group();
    player.add(rig.root);
    const delta = geometry.morphAttributes.position[0];
    const arm = new Vector3().fromBufferAttribute(delta, 0);
    assert.ok(arm.length() > .002);
    assert.equal(new Vector3().fromBufferAttribute(delta, 1).length(), 0);
    assert.equal(new Vector3().fromBufferAttribute(delta, 2).length(), 0);

    const { riderContacts } = createBroom({});
    posePreviewRig(rig, 0, 0, 0);
    poseRidingTraveler(rig, riderContacts, 1, 1);
    assert.equal(rig.meshes[0].morphTargetInfluences[0], 1);
    posePreviewRig(rig, 0, 0, 0);
    assert.equal(rig.meshes[0].morphTargetInfluences[0], 0);
});

test('skirt fabric and covered leg vertices use separate bones and only mask during gait', () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([.070, .437, .043, .070, .437, .043], 3));
    geometry.setAttribute('skirtSurface', new Float32BufferAttribute([-1, 1], 1));
    const rig = createPreviewRig('gingham', [{ geometry, material: new MeshBasicMaterial() }], 1.17);
    new Group().add(rig.root);
    const indices = geometry.getAttribute('skinIndex');
    const weights = geometry.getAttribute('skinWeight');
    assert.equal(indices.getY(0), rig.frontHem.index);
    assert.ok(weights.getY(0) > .80);
    assert.equal(indices.getW(1), rig.sides[1].thigh.index);
    assert.equal(weights.getW(1), 1);

    posePreviewRig(rig, 0, 0, 1);
    assert.equal(rig.coverage.skirtCoverage.value, 1);
    const { riderContacts } = createBroom({});
    poseRidingTraveler(rig, riderContacts, 1, 0);
    assert.equal(rig.coverage.skirtCoverage.value, 0);
});

for (const look of ['gingham', 'cardigan']) {
    test(`${look} rig keeps normalized weights and returns its soles to their resting positions`, () => {
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(coordinates, 3));
        const rig = createPreviewRig(look, [{ geometry, material: new MeshBasicMaterial() }], 1.17);
        const player = new Group();
        player.position.set(30, 2, -17);
        player.rotation.y = .4;
        player.add(rig.root);
        const skin = rig.root.children.find((child) => child.isSkinnedMesh);
        const weights = geometry.getAttribute('skinWeight');
        for (let row = 0; row < weights.count; row += 1) {
            const total = weights.getX(row) + weights.getY(row) + weights.getZ(row) + weights.getW(row);
            assert.ok(Math.abs(total - 1) < .00001);
        }

        const bind = new Vector3().fromBufferAttribute(geometry.getAttribute('position'), 0);
        player.updateMatrixWorld(true);
        assert.ok(skin.applyBoneTransform(0, bind.clone()).distanceTo(bind) < .00001);
        const sole = rig.sides[0].sole;
        const standing = sole.getWorldPosition(new Vector3());
        assert.ok(Math.abs(standing.y - player.position.y) < .02);

        posePreviewRig(rig, 0, Math.PI / 2, 1);
        player.updateMatrixWorld(true);
        assert.ok(sole.getWorldPosition(new Vector3()).distanceTo(standing) > .02);

        posePreviewRig(rig, 0, 0, 0);
        player.updateMatrixWorld(true);
        const settled = sole.getWorldPosition(new Vector3());
        assert.ok(settled.distanceTo(standing) < .00001);
    });

    test(`${look} lands a narrow supporting step and lifts the other foot`, () => {
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(coordinates, 3));
        const rig = createPreviewRig(look, [{ geometry, material: new MeshBasicMaterial() }], 1.17);
        const player = new Group();
        player.add(rig.root);
        const ground = () => .12;
        player.position.y = ground();
        const phase = Math.PI / 2;
        posePreviewRig(rig, 0, phase, 1, .54, ground);

        const planted = rig.sides[0].sole.getWorldPosition(new Vector3());
        const swinging = rig.sides[1].sole.getWorldPosition(new Vector3());
        assert.ok(walkingFootCycle(phase, 0).planted);
        assert.ok(!walkingFootCycle(phase, 1).planted);
        assert.ok(Math.abs(planted.y - ground()) < .018);
        assert.ok(swinging.y - planted.y > .040 && swinging.y - planted.y < .075);
        assert.ok(Math.abs(planted.x - swinging.x) < .132);

        const head = new Vector3();
        const levels = [];
        for (let sample = 0; sample < 60; sample += 1) {
            posePreviewRig(rig, 0, sample * 2 * Math.PI / 60, 1, .54, ground);
            levels.push(rig.head.bone.getWorldPosition(head).y);
        }
        assert.ok(Math.max(...levels) - Math.min(...levels) < .036);

        const nextStep = walkingFootCycle(Math.PI, 1);
        assert.ok(nextStep.planted);
        assert.equal(nextStep.forward, 1);
        assert.equal(nextStep.lift, 0);
    });

    test(`${look} walks with close elbows and a relaxed forearm swing`, () => {
        const rig = createPreviewRig(look, [], 1.17);
        const shoulder = new Vector3();
        const elbow = new Vector3();
        const palm = new Vector3();
        const upperArm = new Vector3();
        const forearm = new Vector3();
        const back = [Infinity, Infinity];
        const front = [-Infinity, -Infinity];
        for (let frame = 0; frame < 48; frame += 1) {
            const phase = frame * Math.PI / 24;
            posePreviewRig(rig, 0, phase, 1);
            const chest = rig.chest.bone;
            for (const [index, limb] of rig.sides.entries()) {
                chest.worldToLocal(limb.shoulder.bone.getWorldPosition(shoulder));
                chest.worldToLocal(limb.elbow.bone.getWorldPosition(elbow));
                chest.worldToLocal(limb.palm.getWorldPosition(palm));
                assert.ok(Math.abs(elbow.x - shoulder.x) < .030);
                assert.ok(Math.abs(palm.x) > .139);
                upperArm.subVectors(elbow, shoulder);
                forearm.subVectors(palm, elbow);
                assert.ok(upperArm.angleTo(forearm) < .42);
                back[index] = Math.min(back[index], palm.z);
                front[index] = Math.max(front[index], palm.z);
            }
        }
        assert.ok(front.every((z, index) => z - back[index] > .15));
    });

    test(`${look} changes support smoothly and briefly lifts both boots in a run`, () => {
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(coordinates, 3));
        const rig = createPreviewRig(look, [{ geometry, material: new MeshBasicMaterial() }], 1.17);
        const player = new Group();
        player.add(rig.root);
        const slope = (x, z) => .09 * x + .12 * z;
        const boot = new Vector3();
        for (const running of [0, 1]) {
            const stepLength = running ? .75 : .54;
            for (const event of [0, Math.PI, 2 * Math.PI * (running ? .41 : .60)]) {
                posePreviewRig(rig, 0, event - .0001, 1, stepLength, slope, running);
                const before = rig.sides.map(({ sole }) => sole.getWorldPosition(new Vector3()));
                const hipHeight = rig.hips.bone.position.y;
                posePreviewRig(rig, 0, event + .0001, 1, stepLength, slope, running);
                for (const [index, { sole }] of rig.sides.entries()) {
                    assert.ok(sole.getWorldPosition(boot).distanceTo(before[index]) < .001);
                }
                assert.ok(Math.abs(rig.hips.bone.position.y - hipHeight) < .001);
            }
        }

        const flight = .45 * 2 * Math.PI;
        posePreviewRig(rig, 0, flight, 1, .75, slope, 1);
        for (const [index, { sole }] of rig.sides.entries()) {
            assert.equal(walkingFootCycle(flight, index, 1).planted, false);
            sole.getWorldPosition(boot);
            assert.ok(boot.y > slope(boot.x, boot.z) + .009);
        }
        assert.ok(rig.hips.bone.rotation.x + rig.chest.bone.rotation.x > .03);
        assert.ok(Math.abs(rig.frontHem.bone.rotation.x) < .035);
        assert.ok(Math.abs(rig.backHem.bone.rotation.x) < .035);
    });

    test(`${look} keeps forearm vertices and the adjacent clothing on separate joints`, async () => {
        const points = await readPreviewPositions(look);
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
        const rig = createPreviewRig(look, [{ geometry, material: new MeshBasicMaterial() }], 1.17);
        const { lower, upper, innerArm, torso } = forearmSlices[look];
        const weights = geometry.getAttribute('skinWeight').array;
        const indices = geometry.getAttribute('skinIndex').array;
        let checkedArms = 0;
        let checkedTorso = 0;
        for (let vertex = 0; vertex < points.length / 3; vertex += 1) {
            const x = points[vertex * 3];
            const y = points[vertex * 3 + 1];
            if (y < lower || y > upper) {
                continue;
            }
            const side = rig.sides[x < 0 ? 0 : 1];
            let armWeight = 0;
            for (let channel = 0; channel < 4; channel += 1) {
                const offset = vertex * 4 + channel;
                const joint = indices[offset];
                if (joint === side.shoulder.index || joint === side.elbow.index) {
                    armWeight += weights[offset];
                }
            }
            if (Math.abs(x) >= innerArm) {
                assert.ok(armWeight > .999, `forearm at ${x}, ${y} has ${armWeight} arm weight`);
                checkedArms += 1;
            } else if (Math.abs(x) <= torso) {
                assert.ok(armWeight < .001, `torso at ${x}, ${y} has ${armWeight} arm weight`);
                checkedTorso += 1;
            }
        }
        assert.ok(checkedArms > 10 && checkedTorso > 10);
    });

    test(`${look} holds the broom through both poses even when the rider turns and banks`, () => {
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(coordinates, 3));
        const height = look === 'gingham' ? 1.177 : 1.159;
        const rig = createPreviewRig(look, [{ geometry, material: new MeshBasicMaterial() }], height);
        const { riderContacts } = createBroom({});
        const player = new Group();
        player.position.set(28, 8, -30);
        player.rotation.set(0, .68, -.19);
        player.add(rig.root);

        for (const boost of [0, .5, 1]) {
            posePreviewRig(rig, 0, 0, 0);
            poseRidingTraveler(rig, riderContacts, 1, boost);
            const frontGrip = riderContacts.cruiseGrip.clone().lerp(riderContacts.boostGrips[0], boost);
            const leadingHand = rig.sides[0].palm.getWorldPosition(new Vector3());
            assert.ok(leadingHand.distanceTo(player.localToWorld(frontGrip)) < .025);
            if (boost === 1) {
                const otherHand = rig.sides[1].palm.getWorldPosition(new Vector3());
                const otherGrip = player.localToWorld(riderContacts.boostGrips[1].clone());
                assert.ok(otherHand.distanceTo(otherGrip) < .025);
            }
        }
    });
}
