import * as THREE from 'three';
import { buildTravelerFace } from './hiker-face.js';
import { buildTravelerOutfit } from './hiker-outfit.js';
import { createTravelerMaterials } from './hiker-pigments.js';
import { loadTravelerPreview } from './traveler-preview.js';
import { posePreviewRig } from './traveler-preview-rig.js';
import { poseRidingTraveler } from './traveler-riding-pose.js';

const LOOKS = ['gingham', 'cardigan'];
const sphere = new THREE.SphereGeometry(.5, 20, 14);
const HIP = .826;
const KNEE = .409;
const LOWER_LEG = .336;
const SHOULDER = 1.255;
const ELBOW = .237;

function oval(parent, material, position, size) {
    const part = new THREE.Mesh(sphere, material);
    part.position.set(...position);
    part.scale.set(...size);
    parent.add(part);
    return part;
}

// The profiles overlap the joint centers, so the skin stays closed as a knee or elbow bends.
function limb(parent, material, rings, depth = 1) {
    const points = rings.map(([height, radius]) => new THREE.Vector2(radius, height));
    const geometry = new THREE.LatheGeometry(points, 20);
    geometry.scale(1, 1, depth);
    const mesh = new THREE.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
}

function buildHand(forearm, pigments, side) {
    const hand = new THREE.Group();
    hand.position.set(0, -.252, -.005);
    hand.rotation.z = -side * .079;
    forearm.add(hand);
    oval(hand, pigments.skin, [0, -.018, 0], [.058, .083, .043]);
    oval(hand, pigments.skin, [0, -.049, -.004], [.050, .050, .034]);
    const thumb = oval(hand, pigments.skin, [-side * .023, -.017, -.013], [.023, .051, .025]);
    thumb.rotation.z = -side * .34;
}

function buildArm(upper, pigments, side, cardigan) {
    const arm = new THREE.Group();
    const forearm = new THREE.Group();
    arm.position.set(side * .157, SHOULDER, 0);
    forearm.position.set(0, -ELBOW, 0);
    upper.add(arm);
    arm.add(forearm);
    arm.userData.forearm = forearm;
    limb(arm, pigments.skin, [
        [-.253, .015], [-.238, .039], [-.191, .043], [-.135, .048],
        [-.058, .056], [.004, .048], [.039, .000],
    ], .93);
    limb(forearm, pigments.skin, [
        [-.248, .013], [-.229, .027], [-.186, .031], [-.115, .037],
        [-.065, .043], [-.021, .044], [.014, .033], [.029, .000],
    ], .91);
    buildHand(forearm, pigments, side);
    if (!cardigan && side < 0) {
        const strap = limb(forearm, pigments.knitTrim, [
            [-.226, .027], [-.224, .030], [-.209, .032], [-.207, .030],
        ], 1.04);
        strap.position.z = -.003;
        oval(forearm, pigments.metal, [0, -.217, -.032], [.038, .041, .011]);
        oval(forearm, pigments.boneButton, [0, -.217, -.039], [.030, .033, .007]);
    }
    return arm;
}

function dressFoot(ankle, pigments) {
    const foot = oval(ankle, pigments.shoe, [0, -.034, -.054], [.128, .079, .222]);
    foot.rotation.x = -.063;
    oval(ankle, pigments.shoe, [0, -.008, -.008], [.108, .081, .121]);
    oval(ankle, pigments.welt, [0, -.055, -.055], [.134, .029, .232]);
    oval(ankle, pigments.sole, [0, -.068, -.054], [.134, .024, .234]);
    const vamp = oval(ankle, pigments.welt, [0, -.002, -.072], [.109, .015, .040]);
    vamp.rotation.x = -.22;
    oval(ankle, pigments.shoe, [0, .005, -.073], [.049, .006, .012]);
    const plant = new THREE.Object3D();
    plant.position.set(0, -.081, -.054);
    ankle.add(plant);
    return plant;
}

function dressSock(knee, pigments, high) {
    const top = high ? -.094 : -.257;
    const height = -.314;
    const topRadius = high ? .060 : .045;
    limb(knee, pigments.sock, [
        [-.350, .037], [height, .039], [top - .014, topRadius],
        [top - .003, topRadius + .003], [top + .001, topRadius - .001],
    ], .91);
    for (const fraction of high ? [.14] : [.18, .46, .74]) {
        const y = THREE.MathUtils.lerp(top, height, fraction);
        const radius = THREE.MathUtils.lerp(topRadius + .002, .039, fraction);
        limb(knee, pigments.knitTrim, [
            [y - .006, radius - .002], [y, radius + .002], [y + .005, radius],
        ], .91);
    }
}

function buildLeg(body, pigments, side, high) {
    const thigh = new THREE.Group();
    const knee = new THREE.Group();
    const ankle = new THREE.Group();
    thigh.position.set(side * .090, HIP, .008);
    knee.position.set(0, -KNEE, -.005);
    ankle.position.set(0, -LOWER_LEG, 0);
    body.add(thigh);
    thigh.add(knee);
    knee.add(ankle);
    limb(thigh, pigments.skin, [
        [-.445, 0], [-.420, .043], [-.376, .050], [-.236, .063],
        [-.179, .070], [-.151, .072], [-.146, 0],
    ], 1.04);
    limb(knee, pigments.skin, [
        [-.347, .029], [-.311, .036], [-.237, .042], [-.137, .055],
        [-.086, .056], [-.011, .047], [.023, .041], [.043, 0],
    ], .89);
    dressSock(knee, pigments, high);
    const sole = dressFoot(ankle, pigments);
    return { thigh, knee, ankle, sole };
}

function buildTraveler(root, pigments, look) {
    const body = new THREE.Group();
    body.name = look;
    root.add(body);
    const pivot = new THREE.Group();
    const upper = new THREE.Group();
    pivot.position.y = HIP;
    upper.position.y = -HIP;
    body.add(pivot);
    pivot.add(upper);
    oval(upper, pigments.skin, [0, 1.340, -.006], [.108, .151, .105]);
    const face = buildTravelerFace(pigments);
    face.head.position.set(0, 1.366, 0);
    upper.add(face.head);
    const cardigan = look === 'cardigan';
    const outfit = buildTravelerOutfit(pigments, look);
    upper.add(outfit.group);
    const arms = [-1, 1].map((side) => buildArm(upper, pigments, side, cardigan));
    outfit.dressArms(arms);
    const legs = [-1, 1].map((side) => buildLeg(body, pigments, side, cardigan));
    return { body, pivot, face, outfit, arms, legs };
}

function poseTraveler(traveler, time, phase, motion, seat) {
    const { body, pivot, face, outfit, arms, legs } = traveler;
    const swing = Math.sin(phase) * motion * (1 - seat);
    body.position.y = .013 * motion * (1 - Math.cos(phase * 2)) * (1 - seat) - seat * .106;
    body.rotation.z = swing * .022;
    pivot.rotation.x = -.043 * motion - seat * .19;
    face.head.rotation.x = seat * .075;
    face.head.rotation.y = .074 * Math.sin(time * .58) * (1 - motion * .65);
    face.animate(time, motion, seat);
    for (const [index, leg] of legs.entries()) {
        const side = index === 0 ? -1 : 1;
        const step = -side * swing;
        leg.thigh.rotation.x = step * .49 + seat * 1.09;
        leg.thigh.rotation.z = side * seat * .19;
        leg.knee.rotation.x = -Math.max(0, step) * .52 - seat * 1.15;
        leg.ankle.rotation.x = -(leg.thigh.rotation.x + leg.knee.rotation.x) * (.69 - seat * .37);
        arms[index].rotation.x = -step * .30 + seat * .49;
        arms[index].rotation.z = side * (.11 - .10 * seat + .036 * motion);
        arms[index].userData.forearm.rotation.x = .115 + Math.max(0, -step) * .22 + seat * .89;
        arms[index].userData.forearm.rotation.y = -side * seat * .16;
    }
    outfit.animate(time, motion, seat, swing, legs);
}

export function createHiker(scene, uniforms, riderContacts, groundAt) {
    const group = new THREE.Group();
    group.name = 'Meadow travelers';
    scene.add(group);
    const pigments = createTravelerMaterials(uniforms);
    const travelers = new Map(LOOKS.map((look) => [look, buildTraveler(group, pigments, look)]));
    const previews = new Map();
    let look = LOOKS[0];
    let stride = 0;
    let stepLength = .54;
    let running = 0;
    let phase = Math.PI * .50;
    let seat = 0;
    let boostPose = 0;
    let time = 0;

    function poseSelected() {
        const preview = previews.get(look);
        if (preview) {
            posePreviewRig(preview, time, phase, stride, stepLength, groundAt, running);
            poseRidingTraveler(preview, riderContacts, seat, boostPose);
        } else {
            poseTraveler(travelers.get(look), time, phase, stride, seat);
        }
    }

    function selectLook(next) {
        if (!travelers.has(next)) {
            return false;
        }
        look = next;
        for (const [name, traveler] of travelers) {
            const preview = previews.get(name);
            traveler.body.visible = name === look && !preview;
            if (preview) {
                preview.root.visible = name === look;
            }
        }
        poseSelected();
        return true;
    }

    async function loadPreviews() {
        const loaded = await Promise.allSettled(LOOKS.map((name) => loadTravelerPreview(name, uniforms)));
        for (const [index, result] of loaded.entries()) {
            const name = LOOKS[index];
            if (result.status === 'fulfilled') {
                const preview = result.value;
                previews.set(name, preview);
                group.add(preview.root);
            } else {
                console.warn(`Using the original traveler for ${name}.`, result.reason);
            }
        }
        selectLook(look);
    }

    selectLook(look);
    return {
        group,
        selectLook,
        loadPreviews,
        hasPreview: (name) => previews.has(name),
        showingPreview: () => previews.has(look),
        ridingPose: () => ({ seat, boost: boostPose }),
        currentLook: () => look,
        resetGait() {
            phase = Math.PI * .50;
            stride = 0;
            stepLength = .54;
            running = 0;
            seat = 0;
            boostPose = 0;
        },
        readBootPositions(left, right) {
            const preview = previews.get(look);
            if (preview) {
                preview.sides[1].sole.getWorldPosition(left);
                preview.sides[0].sole.getWorldPosition(right);
                return;
            }
            const legs = travelers.get(look).legs;
            legs[0].sole.getWorldPosition(left);
            legs[1].sole.getWorldPosition(right);
        },
        update(dt, now, distance, flying = false, boosting = false) {
            time = now;
            const speed = distance / Math.max(.001, dt);
            const previousHalf = Math.floor(phase / Math.PI);
            const run = flying || !boosting ? 0 : THREE.MathUtils.smoothstep(speed, 1.58, 2.95);
            running = THREE.MathUtils.damp(running, run, 6.5, dt);
            stepLength = THREE.MathUtils.lerp(.54, .75, running);
            if (!flying) {
                phase += distance * Math.PI / stepLength;
            }
            const nextHalf = Math.floor(phase / Math.PI);
            const plantedBoot = nextHalf > previousHalf ? (nextHalf + 1) % 2 : -1;
            stride = THREE.MathUtils.damp(stride, THREE.MathUtils.smoothstep(speed, .08, 1.50), 7.2, dt);
            seat = THREE.MathUtils.damp(seat, flying ? 1 : 0, 10, dt);
            boostPose = THREE.MathUtils.damp(boostPose, flying && boosting ? 1 : 0, 6, dt);
            poseSelected();
            return plantedBoot;
        },
    };
}
