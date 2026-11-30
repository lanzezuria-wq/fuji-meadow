import { Vector3, Vector4 } from 'three';
import { smoothstep } from './layout.js';

export const GRASS_WAKE_SEGMENTS = 10;
const SAMPLE_INTERVAL = .095;
const MAX_SWEEP_SPEED = 80;

function createSample() {
    return { x: 0, z: 0, time: 0, power: 0, radius: 0 };
}

function strength(sample, time, lifetime) {
    return sample.power * (1 - smoothstep(0, lifetime, time - sample.time));
}

export function createGrassContact(layout) {
    const boots = [new Vector3(), new Vector3()];
    const emitter = new Vector3();
    const current = createSample();
    const history = Array.from({ length: GRASS_WAKE_SEGMENTS }, createSample);
    const uniforms = {
        grassStride: { value: new Vector4() },
        grassBody: { value: new Vector4() },
        grassWakeArea: { value: new Vector4() },
        grassWakeCount: { value: 0 },
        grassWakeSegments: { value: Array.from({ length: GRASS_WAKE_SEGMENTS }, () => new Vector4()) },
        grassWakeForce: { value: Array.from({ length: GRASS_WAKE_SEGMENTS }, () => new Vector4()) },
    };
    let next = 0;
    let length = 0;
    let time = 0;
    let lastX;
    let lastZ;
    let wasFlying = false;

    function remember() {
        Object.assign(history[next], current);
        next = (next + 1) % GRASS_WAKE_SEGMENTS;
        length = Math.min(length + 1, GRASS_WAKE_SEGMENTS);
    }

    function updateWake(lifetime) {
        const area = uniforms.grassWakeArea.value;
        area.set(Infinity, Infinity, -Infinity, -Infinity);
        const latest = history[(next - 1 + GRASS_WAKE_SEGMENTS) % GRASS_WAKE_SEGMENTS];
        let cursor = current.power > .015 ? current : latest;
        let count = 0;
        for (let index = 1; index <= length; index += 1) {
            const sample = history[(next - index + GRASS_WAKE_SEGMENTS) % GRASS_WAKE_SEGMENTS];
            const start = strength(sample, time, lifetime);
            const end = strength(cursor, time, lifetime);
            if (Math.max(start, end) < .015) {
                break;
            }
            const radius = Math.max(sample.radius, cursor.radius);
            uniforms.grassWakeSegments.value[count].set(sample.x, sample.z, cursor.x, cursor.z);
            uniforms.grassWakeForce.value[count].set(start, end, sample.radius, cursor.radius);
            area.x = Math.min(area.x, sample.x - radius, cursor.x - radius);
            area.y = Math.min(area.y, sample.z - radius, cursor.z - radius);
            area.z = Math.max(area.z, sample.x + radius, cursor.x + radius);
            area.w = Math.max(area.w, sample.z + radius, cursor.z + radius);
            cursor = sample;
            count += 1;
        }
        uniforms.grassWakeCount.value = count;
        if (count === 0) {
            area.set(0, 0, 0, 0);
        }
    }

    function update(dt, position, flying, hiker, broom, reducedMotion = false) {
        time += dt;
        let movement = lastX === undefined ? 0 : Math.hypot(position.x - lastX, position.z - lastZ);
        if (flying !== wasFlying || movement > .68 + MAX_SWEEP_SPEED * dt) {
            // A mode change or a return to the trail should never brush an intervening strip.
            length = 0;
            movement = 0;
        }
        lastX = position.x;
        lastZ = position.z;
        wasFlying = flying;

        const body = uniforms.grassBody.value;
        body.set(position.x, position.z, flying ? 0 : 1, position.y);
        if (flying) {
            broom.group.getWorldPosition(emitter);
        } else {
            hiker.readBootPositions(boots[0], boots[1]);
            uniforms.grassStride.value.set(boots[0].x, boots[0].z, boots[1].x, boots[1].z);
            emitter.copy(position);
        }
        const speed = Math.min(MAX_SWEEP_SPEED, movement / Math.max(dt, .001));
        const height = flying ? emitter.y - layout.heightAt(emitter.x, emitter.z) : 0;
        const power = flying
            ? (.45 + .55 * smoothstep(0, 30, speed)) * (1 - smoothstep(2.65, 7.8, height))
            : .62 * smoothstep(.38, 2.6, speed);
        const radius = flying ? 2.65 + smoothstep(0, 44, speed) * 1.25 : .77;
        current.x = emitter.x;
        current.z = emitter.z;
        current.time = time;
        current.power = power * (reducedMotion ? .62 : 1);
        current.radius = radius;
        if (layout.limits && (emitter.x < layout.limits.minX || emitter.x > layout.limits.maxX
            || emitter.z < layout.limits.minZ || emitter.z > layout.limits.maxZ)) {
            current.power = 0;
        }
        const lifetime = flying ? .88 : .36;
        const latest = history[(next - 1 + GRASS_WAKE_SEGMENTS) % GRASS_WAKE_SEGMENTS];
        if (length && time - latest.time > lifetime) {
            length = 0;
        }
        if (current.power > .015 && (!length || time - latest.time >= SAMPLE_INTERVAL)) {
            remember();
        }
        updateWake(lifetime);
    }

    return { uniforms, update };
}
