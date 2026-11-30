import { MathUtils, Vector2, Vector3 } from 'three';
import { canLand, createBroomFlight, MAX_WADING_DEPTH, waterDepthAt } from './broom-flight.js';

const directions = {
    KeyW: [0, 1],
    ArrowUp: [0, 1],
    KeyS: [0, -1],
    ArrowDown: [0, -1],
    KeyA: [-1, 0],
    ArrowLeft: [-1, 0],
    KeyD: [1, 0],
    ArrowRight: [1, 0],
};

function shoreSlide(layout, position, dx, dz) {
    const distance = Math.hypot(dx, dz);
    const sample = .12;
    const nx = waterDepthAt(layout, position.x + sample, position.z) - waterDepthAt(layout, position.x - sample, position.z);
    const nz = waterDepthAt(layout, position.x, position.z + sample) - waterDepthAt(layout, position.x, position.z - sample);
    const length = Math.hypot(nx, nz);
    if (length < .0001) {
        return false;
    }
    const inlandX = -nx / length;
    const inlandZ = -nz / length;
    const tangent = dx * inlandZ - dz * inlandX;
    if (Math.abs(tangent) < .01 * distance) {
        return false;
    }
    const margin = Math.min(.004, Math.abs(tangent) * .10);
    const x = position.x + tangent * inlandZ + margin * inlandX;
    const z = position.z - tangent * inlandX + margin * inlandZ;
    if (!canLand(layout, x, z)) {
        return false;
    }
    position.set(x, layout.heightAt(x, z), z);
    return true;
}

export function moveOnGround(layout, position, dx, dz) {
    const x = position.x + dx;
    const z = position.z + dz;
    if (canLand(layout, x, z)) {
        position.set(x, layout.heightAt(x, z), z);
        return;
    }
    // Advance up to the contour even when a frame would carry the boots past it.
    let low = 0;
    let high = 1;
    for (let pass = 0; pass < 8; pass += 1) {
        const fraction = (low + high) / 2;
        if (canLand(layout, position.x + dx * fraction, position.z + dz * fraction)) {
            low = fraction;
        } else {
            high = fraction;
        }
    }
    position.x += dx * low;
    position.z += dz * low;
    const restX = dx * (1 - low);
    const restZ = dz * (1 - low);
    const deep = waterDepthAt(layout, x, z) > MAX_WADING_DEPTH;
    if (deep && shoreSlide(layout, position, restX, restZ)) {
        return;
    }
    if (Math.abs(restX) > .00001 && canLand(layout, position.x + restX, position.z)) {
        position.x += restX;
    } else if (canLand(layout, position.x, position.z + restZ)) {
        position.z += restZ;
    }
    position.y = layout.heightAt(position.x, position.z);
}

export function createWalk(canvas, layout, hiker, camera, broom, onShortcut, onFlightMode, boots) {
    const keys = new Set();
    const analog = new Vector2();
    const velocity = new Vector2();
    const target = new Vector3();
    const ideal = new Vector3();
    const focus = new Vector3();
    const flight = createBroomFlight(layout);
    let yaw = -0.044;
    let tilt = .025;
    let pointer = null;
    let flying = false;
    let inspection = null;

    function flightMode(active) {
        flying = active;
        broom.group.visible = active;
        velocity.set(0, 0);
        hiker.resetGait();
        onFlightMode(active);
    }

    function place(x, z, heading = -.044, pitch = .025) {
        if (![x, z, heading, pitch].every(Number.isFinite) || !canLand(layout, x, z)) {
            return false;
        }
        flightMode(false);
        yaw = heading;
        tilt = MathUtils.clamp(pitch, -.18, .59);
        target.set(x, layout.heightAt(x, z), z);
        hiker.group.position.copy(target);
        hiker.group.rotation.y = yaw;
        hiker.group.rotation.z = 0;
        if (inspection) {
            inspection.heading = yaw + Math.PI + .28;
        }
        placeCamera(1);
        return true;
    }

    function reset() {
        place(0, 0);
        hiker.group.rotation.y = -.12;
    }

    function toggleFlight() {
        if (inspection) {
            return;
        }
        if (flying) {
            flight.land(target);
            tilt = MathUtils.clamp(tilt, -.18, .59);
            flightMode(false);
            placeCamera(1);
        } else {
            flight.takeOff(target);
            flightMode(true);
            placeCamera(1);
        }
    }

    function toggleInspection() {
        if (flying) {
            return false;
        }
        keys.clear();
        velocity.set(0, 0);
        pointer = null;
        inspection = inspection
            ? null
            : { heading: hiker.group.rotation.y + Math.PI + .28, distance: 1.28, pitch: .07 };
        placeCamera(1);
        return Boolean(inspection);
    }

    function inspectCamera(rate) {
        const { heading, distance, pitch } = inspection;
        const fullBody = MathUtils.smoothstep(distance, 1.15, 2.65);
        focus.set(target.x, target.y + MathUtils.lerp(1.35, .83, fullBody), target.z);
        ideal.set(
            target.x + Math.sin(heading) * distance,
            focus.y + pitch * distance,
            target.z + Math.cos(heading) * distance,
        );
        ideal.y = Math.max(ideal.y, layout.flightHeightAt(ideal.x, ideal.z) + .21);
        camera.position.lerp(ideal, rate);
        camera.lookAt(focus);
    }

    function placeCamera(rate) {
        if (inspection) {
            inspectCamera(rate);
            return;
        }
        const back = flying ? 6.72 : 4.72;
        const shoulder = flying ? 1.08 : .60;
        const side = Math.sin(yaw) * back;
        const rear = Math.cos(yaw) * back;
        ideal.set(target.x + side + shoulder, target.y + (flying ? 1.97 : 2.38), target.z + rear);
        const lift = tilt * (flying ? .90 : 1.8);
        ideal.y = Math.max(ideal.y + lift, layout.flightHeightAt(ideal.x, ideal.z) + 1.1);
        camera.position.lerp(ideal, rate);
        const line = flying ? 1.25 - tilt * 10.5 : 1.62 - tilt * 4.4;
        focus.set(target.x - Math.sin(yaw) * 6.04 + shoulder, target.y + line, target.z - Math.cos(yaw) * 6.04);
        camera.lookAt(focus);
    }

    function readMotion() {
        analog.set(0, 0);
        for (const key of keys) {
            const direction = directions[key];
            if (direction) {
                analog.x += direction[0];
                analog.y += direction[1];
            }
        }
        analog.clampLength(0, 1).rotateAround(Vector2Zero, yaw);
    }

    function walkStep(dt, boost, smoothing) {
        const pace = boost ? 2.95 : 1.50;
        const depth = waterDepthAt(layout, target.x, target.z);
        const drag = 1 - .62 * MathUtils.smoothstep(depth, 0, MAX_WADING_DEPTH);
        velocity.lerp(analog.multiplyScalar(pace * drag), smoothing);
        const previousX = target.x;
        const previousZ = target.z;
        moveOnGround(layout, target, velocity.x * dt, -velocity.y * dt);
        const dx = target.x - previousX;
        const dz = target.z - previousZ;
        const distance = Math.hypot(dx, dz);
        if (distance > .015 * dt) {
            faceDirection(Math.atan2(-dx, -dz), smoothing);
        }
        return distance;
    }

    function faceDirection(heading, smoothing) {
        const delta = heading - hiker.group.rotation.y;
        const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
        hiker.group.rotation.y += turn * smoothing;
        return turn;
    }

    function flyStep(dt, boost, smoothing) {
        const rise = Number(keys.has('Space')) - Number(keys.has('KeyQ'));
        const startX = target.x;
        const startZ = target.z;
        flight.update(target, analog, rise, boost, dt);
        const dx = target.x - startX;
        const dz = target.z - startZ;
        let bank = 0;
        if (Math.hypot(dx, dz) > .08 * dt) {
            const turn = faceDirection(Math.atan2(-dx, -dz), smoothing);
            bank = MathUtils.clamp(turn * .25, -.22, .22);
        }
        hiker.group.rotation.z = MathUtils.lerp(hiker.group.rotation.z, bank, smoothing);
    }

    function update(dt, time) {
        const smoothing = 1 - Math.exp(-dt * 10);
        if (inspection) {
            hiker.update(dt, time, 0);
            boots?.update(time, -1, hiker);
            placeCamera(smoothing);
            return;
        }
        readMotion();
        const boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
        let distance = 0;
        if (flying) {
            flyStep(dt, boost, smoothing);
            broom.update(time);
        } else {
            distance = walkStep(dt, boost, smoothing);
            hiker.group.rotation.z = 0;
        }
        hiker.group.position.copy(target);
        if (flying) {
            hiker.group.position.y += Math.sin(time * 2.5) * .09;
        }
        const step = hiker.update(dt, time, distance, flying, boost && analog.lengthSq() > .01);
        boots?.update(time, step, hiker);
        placeCamera(smoothing);
    }

    bindKeyboard(keys, (code) => {
        if (inspection && (code === 'Equal' || code === 'Minus')) {
            changeInspectionDistance(code === 'Equal' ? .83 : 1.20);
            return;
        }
        if (code === 'KeyF') {
            toggleFlight();
        } else {
            onShortcut(code);
        }
    }, () => flying);
    bindTouchControls(keys);

    canvas.addEventListener('pointerdown', (event) => {
        if (event.button > 0) {
            return;
        }
        pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
        canvas.setPointerCapture(event.pointerId);
        canvas.focus({ preventScroll: true });
    });
    canvas.addEventListener('pointermove', (event) => {
        if (pointer?.id !== event.pointerId) {
            return;
        }
        const dx = event.clientX - pointer.x;
        const dy = event.clientY - pointer.y;
        if (inspection) {
            inspection.heading -= dx * .007;
            inspection.pitch = MathUtils.clamp(inspection.pitch + dy * .003, -.24, .38);
        } else {
            yaw -= dx * .007;
            tilt = MathUtils.clamp(tilt - dy * .004, flying ? -.55 : -.18, .59);
        }
        pointer.x = event.clientX;
        pointer.y = event.clientY;
    });
    function changeInspectionDistance(factor) {
        inspection.distance = MathUtils.clamp(inspection.distance * factor, .52, 2.85);
    }
    canvas.addEventListener('wheel', (event) => {
        if (inspection) {
            event.preventDefault();
            changeInspectionDistance(Math.exp(MathUtils.clamp(event.deltaY, -250, 250) * .002));
        }
    }, { passive: false });
    for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        canvas.addEventListener(eventName, () => {
            pointer = null;
        });
    }

    reset();
    return {
        update,
        reset,
        place,
        toggleFlight,
        toggleInspection,
        position: target,
        flying: () => flying,
        inspecting: () => Boolean(inspection),
    };
}

const Vector2Zero = new Vector2();

function bindKeyboard(keys, onShortcut, isFlying) {
    window.addEventListener('keydown', (event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) {
            return;
        }
        const elevation = isFlying() && (event.code === 'Space' || event.code === 'KeyQ');
        if (directions[event.code] || event.code.startsWith('Shift') || elevation) {
            event.preventDefault();
            keys.add(event.code);
        }
        if (!event.repeat) {
            onShortcut(event.code);
        }
    });
    window.addEventListener('keyup', (event) => keys.delete(event.code));
    window.addEventListener('blur', () => keys.clear());
}

function bindTouchControls(keys) {
    for (const button of document.querySelectorAll('[data-key]')) {
        const code = button.dataset.key;
        button.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            button.setPointerCapture(event.pointerId);
            keys.add(code);
        });
        for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
            button.addEventListener(eventName, () => keys.delete(code));
        }
    }
}
