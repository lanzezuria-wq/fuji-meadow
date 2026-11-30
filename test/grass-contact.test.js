import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { createGrassContact, GRASS_WAKE_SEGMENTS } from '../src/grass-contact.js';

const ground = 5;
const layout = { heightAt: () => ground };
const position = new Vector3(2, ground, -4);
const hiker = {
    readBootPositions(left, right) {
        left.set(2.11, ground, -4.26);
        right.set(1.89, ground, -3.74);
    },
};

function makeBroom() {
    const position = new Vector3(2, ground + 2.51, -4);
    return {
        position,
        group: {
            getWorldPosition(target) {
                target.copy(position);
            },
        },
    };
}

test('walking follows the animated soles and leaves a short recovering trail', () => {
    const contact = createGrassContact(layout);
    const stride = position.clone();
    contact.update(.016, stride, false, hiker, null);
    assert.deepEqual(contact.uniforms.grassStride.value.toArray(), [2.11, -4.26, 1.89, -3.74]);
    assert.equal(contact.uniforms.grassBody.value.z, 1);
    assert.equal(contact.uniforms.grassWakeCount.value, 0);

    for (let frame = 0; frame < 12; frame += 1) {
        stride.z -= .04;
        contact.update(.016, stride, false, hiker, null);
    }
    assert.ok(contact.uniforms.grassWakeCount.value >= 2);
    const last = contact.uniforms.grassWakeForce.value[0];
    assert.ok(last.y > 0 && last.w < 1);

    contact.update(.48, stride, false, hiker, null);
    assert.equal(contact.uniforms.grassWakeCount.value, 0);
    assert.equal(contact.uniforms.grassBody.value.z, 1);
});

test('the broom disturbance follows low passes and dies in place after climbing', () => {
    const contact = createGrassContact(layout);
    const broom = makeBroom();
    const air = position.clone();
    air.y += 1.8;
    for (let frame = 0; frame < 65; frame += 1) {
        air.z -= .8;
        broom.position.z = air.z;
        contact.update(.016, air, true, hiker, broom);
    }
    assert.equal(contact.uniforms.grassBody.value.z, 0);
    const segmentCount = contact.uniforms.grassWakeCount.value;
    assert.ok(segmentCount > 3 && segmentCount <= GRASS_WAKE_SEGMENTS);
    const wake = contact.uniforms.grassWakeForce.value[0];
    assert.ok(wake.y > .9 && wake.w > 3);

    air.set(2, ground + 20, air.z - .8);
    broom.position.set(air.x, air.y + .71, air.z);
    contact.update(.016, air, true, hiker, broom);
    const lastLowPoint = contact.uniforms.grassWakeSegments.value[0];
    assert.notEqual(lastLowPoint.w, broom.position.z, 'the trail does not extend towards the high broom');
    contact.update(1.05, air, true, hiker, broom);
    assert.equal(contact.uniforms.grassWakeCount.value, 0);
});

test('returning to the trail does not draw a wake across the map', () => {
    const contact = createGrassContact(layout);
    const broom = makeBroom();
    contact.update(.016, position, true, hiker, broom);
    assert.equal(contact.uniforms.grassWakeCount.value, 1);
    contact.update(.016, new Vector3(0, ground, 0), false, hiker, null);
    assert.equal(contact.uniforms.grassWakeCount.value, 0);
});
