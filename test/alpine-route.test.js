import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Scene, Vector3, Object3D } from 'three';
import { ROUTE_LENGTH, ROUTE_POINTS, trailSection } from '../src/alpine-route.js';
import { canLand, MAX_WADING_DEPTH, waterDepthAt } from '../src/broom-flight.js';
import { createLayout } from '../src/layout.js';
import { moveOnGround } from '../src/walk.js';
import { createBootContact } from '../src/boot-contact.js';

test('shore-to-snowline terrain stays continuous and walkable along the whole route', () => {
    const layout = createLayout();
    assert.ok(ROUTE_LENGTH >= 780 && ROUTE_LENGTH <= 850);
    assert.equal(ROUTE_POINTS.length, 15);
    let previous = ROUTE_POINTS[0];
    let snowSeen = false;
    let rockSeen = false;
    for (let z = -34; z >= -735; z -= .5) {
        const { x } = trailSection(z);
        const y = layout.heightAt(x, z);
        const grade = Math.abs(y - previous.y) / Math.max(.5, Math.hypot(x - previous.x, z - previous.z));
        assert.ok(grade < .40, `step change at z=${z}: ${grade}`);
        assert.equal(y, layout.flightHeightAt(x, z));
        assert.ok(canLand(layout, x, z));
        if (y > 90) {
            snowSeen ||= layout.isSnow(x, z);
            rockSeen ||= !layout.isSnow(x, z);
        }
        previous = { x, y, z };
    }
    assert.ok(snowSeen && rockSeen);
    assert.ok(!canLand(layout, ROUTE_POINTS.at(-1).x + 22, -740));
});

test('the southwest shelf admits boots, blocks deeper water and permits retreat', () => {
    const layout = createLayout();
    const position = new Vector3(4, layout.heightAt(4, -30), -30);
    let maximum = 0;
    for (let step = 0; step < 150; step += 1) {
        moveOnGround(layout, position, .085, -.058);
        maximum = Math.max(maximum, waterDepthAt(layout, position.x, position.z));
    }
    assert.ok(maximum > .20 && maximum <= MAX_WADING_DEPTH);
    const edge = position.clone();
    for (let step = 0; step < 18; step += 1) {
        moveOnGround(layout, position, .05, .06);
        assert.ok(waterDepthAt(layout, position.x, position.z) <= MAX_WADING_DEPTH);
    }
    assert.ok(edge.distanceTo(position) > .4);
    for (let step = 0; step < 90; step += 1) {
        moveOnGround(layout, position, -.085, .058);
    }
    assert.equal(waterDepthAt(layout, position.x, position.z), 0);
});

test('grounded bootfalls create finite contacts which expire over time', () => {
    const layout = createLayout();
    const boots = createBootContact(new Scene(), layout, {});
    const hiker = {
        group: new Object3D(),
        readBootPositions(left, right) {
            left.copy(this.group.position);
            right.copy(this.group.position);
        },
    };
    hiker.group.position.set(7, layout.heightAt(7, -34), -34);
    boots.update(1, 0, hiker);
    boots.update(1.1, -1, hiker);
    assert.equal(boots.stats().ripples, 1);
    assert.equal(boots.stats().totalRipples, 1);
    assert.ok(boots.stats().droplets > 0);

    const x = trailSection(-690).x;
    hiker.group.position.set(x, layout.heightAt(x, -690), -690);
    boots.update(3, 1, hiker);
    assert.equal(boots.stats().ripples, 0);
    assert.equal(boots.stats().snowprints, 1);
    boots.update(28, -1, hiker);
    assert.equal(boots.stats().snowprints, 0);
    assert.equal(boots.stats().totalSnowprints, 1);
});
