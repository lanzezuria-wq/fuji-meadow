import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector2, Vector3 } from 'three';
import { createBroomFlight, flightFloor, FLIGHT_LIMITS, SUMMIT } from '../src/broom-flight.js';
import { createLayout, WALK_BOUNDS } from '../src/layout.js';

test('the broom can approach the snow face and stays above the foothills', () => {
    const layout = createLayout();
    const flight = createBroomFlight(layout);
    const position = new Vector3(0, layout.heightAt(0, 0), 0);
    const direction = new Vector2(SUMMIT.x, -SUMMIT.z).normalize();
    const still = new Vector2();

    flight.takeOff(position);
    assert.ok(position.y >= layout.heightAt(0, 0) + 1.8);
    for (let frame = 0; frame < 960; frame += 1) {
        flight.update(position, direction, frame > 730 ? -1 : 0, true, 1 / 60);
        assert.ok(position.y >= flightFloor(layout, position.x, position.z));
    }

    assert.equal(position.z, FLIGHT_LIMITS.minZ);
    assert.ok(position.y >= 205);
    for (let frame = 0; frame < 450; frame += 1) {
        flight.update(position, still, 1, false, 1 / 60);
    }
    assert.equal(position.y, FLIGHT_LIMITS.maxY);

    flight.land(position);
    assert.deepEqual(position.toArray(), [0, layout.heightAt(0, 0), 0]);
});

test('putting the broom away uses dry walking ground or returns to the launch point', () => {
    const layout = createLayout();
    const flight = createBroomFlight(layout);
    const position = new Vector3(8, layout.heightAt(8, 0), 0);
    const launch = position.clone();

    flight.takeOff(position);
    position.set(layout.pond.x, 30, layout.pond.z);
    flight.land(position);
    assert.deepEqual(position.toArray(), launch.toArray());

    const river = layout.riverAt(-150);
    assert.ok(layout.heightAt(river.x, -150) > layout.waterLevel);
    flight.takeOff(position);
    position.set(river.x, 30, -150);
    flight.land(position);
    assert.deepEqual(position.toArray(), launch.toArray());

    flight.takeOff(position);
    position.set(WALK_BOUNDS.minX, 30, -110);
    flight.land(position);
    assert.equal(position.x, WALK_BOUNDS.minX);
    assert.equal(position.z, -110);
    assert.equal(position.y, layout.heightAt(position.x, position.z));
});
