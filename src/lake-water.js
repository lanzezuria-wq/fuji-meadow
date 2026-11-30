import * as THREE from 'three';
import { RIVER_TO } from './river-layout.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

export const lakebedShader = /* glsl */ `
    uniform vec4 pondShape;
    uniform float pondLevel;

    vec3 lakebed(vec3 grass, vec3 worldPoint, vec3 sand, float wash, float grains) {
        float edge = length((worldPoint.xz - pondShape.xy) / pondShape.zw);
        float wet = 1.0 - smoothstep(.04, .34, worldPoint.y - pondLevel + (wash - .5) * .17);
        wet *= 1.0 - smoothstep(1.25, 1.48, edge);
        if (wet < .001) {
            return grass;
        }
        vec3 gravel = mix(sand * vec3(.58, .55, .53), vec3(.21, .23, .19), smoothstep(.43, .58, wash));
        gravel *= .75 + .54 * grains;
        float shoal = 1.0 - smoothstep(.32, .90, pondLevel - worldPoint.y);
        return mix(grass, gravel * mix(.63, 1.0, shoal), wet);
    }
`;

const waterVertex = /* glsl */ `
    uniform mat4 textureMatrix;
    attribute float bedDepth;
    attribute vec2 stream;
    varying vec2 flow;
    varying vec4 mirrorPoint;
    varying vec3 world;
    varying float depth;

    void main() {
        vec4 point = vec4(position, 1.0);
        mirrorPoint = textureMatrix * point;
        world = (modelMatrix * point).xyz;
        depth = bedDepth;
        flow = stream;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
    }
`;

const waterFragment = /* glsl */ `
    uniform sampler2D brush;
    uniform sampler2D tDiffuse;
    varying vec2 flow;
    uniform float time;
    uniform vec3 skyTop;
    uniform vec3 skyHorizon;
    uniform vec3 sunDir;
    uniform vec3 sunColor;
    uniform vec3 fogColor;
    uniform float fogDensity;
    varying vec4 mirrorPoint;
    varying vec3 world;
    varying float depth;

    void main() {
        if (depth <= .002) {
            discard;
        }
        vec2 p = world.xz;
        vec3 eye = normalize(cameraPosition - world);
        float glance = pow(1.0 - max(0.0, eye.y), 2.0);
        float current = flow.y;
        vec2 drift = p * vec2(.15, .20) - time * vec2(.056, .022);
        float swell = texture2D(brush, drift).r - .5;
        vec2 channel = vec2(flow.x, p.y);
        float eddy = texture2D(brush, channel * .21 - vec2(0.0, time * .060)).r - .5;
        float riffle = texture2D(brush, channel * vec2(.42, 1.34)
            + vec2(eddy * .82, eddy * 1.45 - time * .44)).r - .5;
        float breeze = texture2D(brush, p * vec2(.33, 1.15)
            + vec2(swell, -time * .15 + swell * .65)).r - .5;
        float ripple = mix(breeze, riffle, current);
        float crest = sin(p.y * 4.2 + flow.x * .42 + eddy * 8.0 - time * 1.85);
        vec2 distortion = vec2(swell * .019 + ripple * .011, ripple * .029 + crest * .0016);
        vec2 uv = mirrorPoint.xy / mirrorPoint.w + distortion;
        vec3 mirror = texture2D(tDiffuse, clamp(uv, .002, .998)).rgb;
        float border = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
        mirror = mix(skyHorizon, mirror, smoothstep(.0, .032, border));
        float deep = smoothstep(.08, .96, depth);
        vec3 blue = mix(vec3(.095, .33, .27), vec3(.018, .124, .18), deep);
        blue *= mix(vec3(.83), skyTop * .42 + sunColor * .74, .47);
        blue = mix(blue, vec3(.065, .26, .29) * (.68 + .32 * sunColor), current * .52);
        vec3 water = mix(blue, mirror, (.12 + .54 * glance) * (1.0 - current * .39));
        float lace = smoothstep(.032, .115, ripple) * smoothstep(.34, .93, crest);
        water += mix(skyHorizon, sunColor, .41) * lace * current * .105;
        float sheen = smoothstep(.053, .15, ripple + swell * .37) * smoothstep(.25, .94, crest);
        float sunward = pow(max(0.0, dot(-eye.xz, normalize(sunDir.xz))), 5.0);
        water += sunColor * sheen * (.044 + sunward * .17 + current * .08);
        float d = distance(cameraPosition, world);
        float fog = 1.0 - exp(-d * d * fogDensity * fogDensity);
        float absorption = .23 + .70 * deep + .15 * glance;
        gl_FragColor = vec4(mix(water, fogColor, fog), min(.97, absorption));
    }
`;

// Match the land grid's vertices and diagonals so the waterline follows the walkable triangles.
export function makeLakeSurface(layout) {
    const { pond, limits } = layout;
    const cell = limits.cell;
    const positions = [];
    const depths = [];
    const flows = [];
    const triangles = [];
    const west = limits.minX + Math.floor((pond.x - pond.rx * 1.55 - limits.minX) / cell) * cell;
    const south = limits.minZ + Math.ceil((pond.z + pond.rz * 1.55 - limits.minZ) / cell) * cell;
    const north = limits.minZ + Math.ceil((RIVER_TO - limits.minZ) / cell) * cell;
    const columns = Math.ceil((150 - west) / cell) + 1;
    const rows = Math.round((south - north) / cell) + 1;
    for (let row = 0; row < rows; row += 1) {
        const z = north + row * cell;
        const section = layout.riverAt(z);
        for (let column = 0; column < columns; column += 1) {
            const x = west + column * cell;
            const across = x - (section?.x ?? pond.x);
            const radius = Math.hypot((x - pond.x) / pond.rx, (z - pond.z) / pond.rz);
            const inChannel = section && Math.abs(across) <= section.halfWidth * 1.57 + cell;
            const level = inChannel ? section.level : pond.level;
            const depth = level - layout.heightAt(x, z);
            positions.push(x - pond.x, pond.z - z, level - pond.level);
            depths.push(radius <= 1.5 || inChannel ? depth : -cell);
            const channelWeight = section
                ? 1 - THREE.MathUtils.smoothstep(Math.abs(across) / section.halfWidth, .62, 1.72)
                : 0;
            const current = THREE.MathUtils.smoothstep(pond.z - z, 0, 16) * channelWeight;
            flows.push(across, current);
            if (row === 0 || column === 0) {
                continue;
            }
            const i = row * columns + column;
            const a = i - columns - 1;
            if (Math.max(depths[a], depths[i - 1], depths[a + 1]) > 0) {
                triangles.push(a, i - 1, a + 1);
            }
            if (Math.max(depths[a + 1], depths[i - 1], depths[i]) > 0) {
                triangles.push(a + 1, i - 1, i);
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('bedDepth', new THREE.Float32BufferAttribute(depths, 1));
    geometry.setAttribute('stream', new THREE.Float32BufferAttribute(flows, 2));
    geometry.setIndex(triangles);
    return geometry;
}

export function createLakeSurface(scene, layout, uniforms) {
    const water = new Reflector(makeLakeSurface(layout), {
        textureWidth: 448,
        textureHeight: 256,
        multisample: 0,
        shader: {
            name: 'Rippling pond reflections',
            vertexShader: waterVertex,
            fragmentShader: waterFragment,
            uniforms: { textureMatrix: { value: null }, tDiffuse: { value: null }, color: { value: null } },
        },
    });
    Object.assign(water.material.uniforms, uniforms);
    water.rotation.x = -Math.PI / 2;
    water.position.set(layout.pond.x, layout.pond.level, layout.pond.z);
    water.name = 'Meadow pond';
    water.renderOrder = 1;
    water.material.transparent = true;
    water.material.blending = THREE.CustomBlending;
    water.material.blendSrc = THREE.SrcAlphaFactor;
    water.material.blendDst = THREE.OneMinusSrcAlphaFactor;
    // RGB blends through to the bed. Alpha remains a surface identifier for the paint pass.
    water.material.blendSrcAlpha = THREE.ZeroFactor;
    water.material.blendDstAlpha = THREE.ConstantAlphaFactor;
    water.material.blendAlpha = .42;
    const capture = water.onBeforeRender.bind(water);
    let nextCapture = -Infinity;
    let prepared = false;
    const capturedFrom = new THREE.Vector3(Infinity, Infinity, Infinity);
    const capturedHeading = new THREE.Quaternion();
    water.onBeforeRender = (renderer, currentScene, camera) => {
        const now = performance.now();
        if (now < nextCapture
            && capturedFrom.distanceToSquared(camera.position) < 1.1
            && capturedHeading.angleTo(camera.quaternion) < .09) {
            return;
        }
        if (!prepared) {
            // Near-camera grass is view-culled and would appear in the wrong reflected footprint.
            currentScene.traverse((node) => {
                if (node.isMesh && !node.geometry.hasAttribute('instanceRoot') && node !== water) {
                    node.layers.enable(7);
                }
            });
            water.camera.layers.set(7);
            prepared = true;
        }
        const distance = camera.position.distanceTo(water.position);
        nextCapture = now + (distance < 50 ? 100 : 460);
        capturedFrom.copy(camera.position);
        capturedHeading.copy(camera.quaternion);
        capture(renderer, currentScene, camera);
    };
    scene.add(water);
}
