import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Mesh, Raycaster, Scene, Texture } from 'three';
import { trailSection } from '../src/alpine-route.js';
import { createGrass } from '../src/grass.js';
import { makeLakeSurface } from '../src/lake-water.js';
import { createLayout, pathCenter } from '../src/layout.js';

test('the visible terrain triangles determine both feet and planting height', () => {
    const layout = createLayout();
    const xi = 149;
    const zi = 237;
    const i = zi * layout.columns + xi;
    const { minX, minZ, cell } = layout.limits;
    const a = layout.heights[i];
    const b = layout.heights[i + 1];
    const c = layout.heights[i + layout.columns];
    const d = layout.heights[i + layout.columns + 1];
    assert.ok(Math.abs(layout.heightAt(minX + (xi + .2) * cell, minZ + (zi + .3) * cell)
        - (a * .5 + b * .2 + c * .3)) < 1e-6);
    assert.ok(Math.abs(layout.heightAt(minX + (xi + .8) * cell, minZ + (zi + .7) * cell)
        - (d * .5 + c * .2 + b * .3)) < 1e-6);
    assert.ok(layout.heightAt(0, 0) > layout.waterLevel);
    assert.ok(layout.heightAt(layout.pond.x, layout.pond.z) < layout.waterLevel);
    for (let z = -140; z <= 25; z += 5) {
        assert.equal(layout.pathAmount(pathCenter(z), z), 1);
        const outside = pathCenter(z) + 2;
        const trail = trailSection(z);
        if (z > -33 || Math.abs(outside - trail.x) * trail.across > 2.5) {
            assert.equal(layout.pathAmount(outside, z), 0);
        }
    }
});

test('camera motion keeps the four grass rings deterministic and clears the trail and water', () => {
    const scene = new Scene();
    const layout = createLayout();
    const grass = createGrass(scene, layout, new Texture(), {});
    grass.update(0, 4.48);
    assert.equal(scene.children.length, 6);
    const original = scene.children.map(({ geometry }) => {
        assert.ok(geometry.instanceCount > 0);
        const roots = geometry.getAttribute('instanceRoot');
        const limit = Math.min(geometry.instanceCount, 100);
        for (let i = 0; i < limit; i += 1) {
            const x = roots.getX(i);
            const z = roots.getZ(i);
            assert.ok(layout.pathAmount(x, z) < .961);
            assert.ok(roots.getY(i) >= layout.waterLevel - .0001);
        }
        return roots.array.slice(0, geometry.instanceCount * 3);
    });

    grass.update(25, -49);
    grass.update(-80, -100);
    grass.update(0, 4.48);
    for (const [index, { geometry }] of scene.children.entries()) {
        assert.deepEqual(geometry.getAttribute('instanceRoot').array.slice(0, geometry.instanceCount * 3), original[index]);
    }

    const front = { x: 0, z: -1, halfAngle: .60 };
    const far = scene.children[3].geometry;
    grass.update(0, 4.48, front);
    assert.ok(far.instanceCount < original[3].length / 6);
    const visible = far.getAttribute('instanceRoot').array.slice(0, far.instanceCount * 3);
    grass.update(0, 4.48, { ...front, z: 1 });
    grass.update(0, 4.48, front);
    assert.deepEqual(far.getAttribute('instanceRoot').array.slice(0, far.instanceCount * 3), visible);
});

test('six baked cloud faces can be loaded with identical dimensions', async () => {
    for (const face of ['px', 'nx', 'py', 'ny', 'pz', 'nz']) {
        const picture = await readFile(new URL(`../public/sky/${face}.png`, import.meta.url));
        assert.equal(picture.toString('ascii', 1, 4), 'PNG');
        assert.equal(picture.readInt32BE(16), 768);
        assert.equal(picture.readInt32BE(20), 768);
    }
});

test('the river connects to the pond and leaves dry banks along the valley', () => {
    const layout = createLayout();
    const mouth = layout.riverAt(-44);
    assert.ok(Math.abs(mouth.x - layout.pond.x) < layout.pond.rx);
    assert.ok(Math.abs(mouth.level - layout.pond.level) < .02);
    assert.equal(layout.riverAt(0), null);
    for (let z = -60; z >= -246; z -= 6) {
        const river = layout.riverAt(z);
        assert.ok(layout.heightAt(river.x, z) < river.level);
        assert.equal(layout.isWater(river.x, z), true);
        assert.equal(layout.isWater(river.x + river.halfWidth * 1.82, z), false);
    }
});

test('a ray hits one continuous water surface from the river through the mouth into the pond', () => {
    const layout = createLayout();
    const { pond } = layout;
    const water = new Mesh(makeLakeSurface(layout));
    water.rotation.x = -Math.PI / 2;
    water.position.set(pond.x, pond.level, pond.z);
    water.updateMatrixWorld();
    const ray = new Raycaster();
    ray.ray.direction.set(0, -1, 0);
    for (let z = -72.2; z < -36; z += .43) {
        const section = layout.riverAt(z);
        const x = (section?.x ?? pond.x) + .211;
        ray.ray.origin.set(x, 12, z);
        const hits = ray.intersectObject(water);
        assert.equal(hits.length, 1, `water coverage at ${x}, ${z}`);
        const depth = hits[0].point.y - layout.heightAt(x, z);
        assert.ok(depth > 0);
        assert.ok(Math.abs(hits[0].point.y - (section?.level ?? pond.level)) < .014);
        const meshDepth = water.geometry.getAttribute('bedDepth');
        const face = hits[0].face;
        const weights = hits[0].barycoord;
        const interpolated = meshDepth.getX(face.a) * weights.x
            + meshDepth.getX(face.b) * weights.y + meshDepth.getX(face.c) * weights.z;
        assert.ok(Math.abs(interpolated - depth) < .001);
    }
});
