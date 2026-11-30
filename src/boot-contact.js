import * as THREE from 'three';
import { waterDepthAt } from './broom-flight.js';

const splashDuration = .48;
const rippleDuration = 1.35;
const snowDuration = 24;
const dropsPerStep = 5;

const vertexPrelude = /* glsl */ `
    attribute vec4 plant;
    attribute vec4 surface;
    uniform float contactTime;
    varying vec2 local;
    varying float age;
    varying float side;
`;

const groundVertex = /* glsl */ `
    void main() {
        age = contactTime - plant.w;
        side = surface.w;
        local = position.xy * 2.0;
        #ifdef SNOW
            vec2 shape = local * vec2(.104, .175);
            float c = cos(surface.x);
            float s = sin(surface.x);
            vec2 offset = vec2(c * shape.x + s * shape.y, -s * shape.x + c * shape.y);
            float height = dot(surface.yz, offset) + .012;
        #else
            vec2 offset = local * (.11 + min(age, 1.4) * .54);
            float height = .013;
        #endif
        vec3 world = plant.xyz + vec3(offset.x, height, offset.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
    }
`;

const fragmentPrelude = /* glsl */ `
    varying vec2 local;
    varying float age;
    varying float side;
    uniform vec3 cloudLight;
    uniform vec3 mountainShade;
`;

const snowFragment = /* glsl */ `
    void main() {
        if (age > 24.0) discard;
        vec2 p = local;
        p.x += side * p.y * .08;
        float toe = length((p - vec2(0.0, -.30)) / vec2(.76, .56));
        float heel = length((p - vec2(side * .05, .47)) / vec2(.63, .38));
        float shape = min(toe, heel);
        float cut = 1.0 - smoothstep(.80, 1.0, shape);
        if (cut < .01) discard;
        float groove = smoothstep(.35, .80, cos(p.y * 22.0 + abs(p.x) * 3.2));
        float lip = smoothstep(.67, .98, shape) * smoothstep(-.30, .7, p.x);
        vec3 shade = mix(mountainShade * .48, mountainShade, groove * .45);
        vec3 pigment = mix(shade, cloudLight, lip * .66);
        float opacity = .71 * cut * (1.0 - smoothstep(9.0, 24.0, age));
        gl_FragColor = vec4(pigment, opacity);
    }
`;

const rippleFragment = /* glsl */ `
    void main() {
        if (age > 1.35) discard;
        float radius = length(local);
        float width = mix(.18, .042, min(age / 1.35, 1.0));
        float line = 1.0 - smoothstep(width * .34, width, abs(radius - .83));
        if (line < .01) discard;
        float light = .78 + .22 * cos(atan(local.y, local.x) * 2.0 + side);
        float opacity = line * light * .86 * (1.0 - smoothstep(.16, 1.35, age));
        gl_FragColor = vec4(cloudLight, opacity);
    }
`;

const dropletVertex = /* glsl */ `
    attribute float drop;
    void main() {
        age = contactTime - plant.w;
        side = surface.w;
        local = position.xy * 2.0;
        float t = min(age, .48);
        float angle = drop * 2.40 + surface.x + side * .61;
        float speed = .45 + fract(drop * .618) * .46;
        vec2 offset = vec2(cos(angle), sin(angle)) * (.045 + speed * t);
        float rise = (1.28 + speed * .86) * t - 4.90 * t * t;
        vec4 view = viewMatrix * vec4(plant.xyz + vec3(offset.x, max(.004, rise), offset.y), 1.0);
        view.xy += local * vec2(.012, .024) * (.85 + speed * .45);
        gl_Position = projectionMatrix * view;
    }
`;

const dropletFragment = /* glsl */ `
    void main() {
        if (age > .48) discard;
        float cut = 1.0 - smoothstep(.55, .99, length(local));
        if (cut < .01) discard;
        float glow = .95 * cut * (1.0 - smoothstep(.26, .48, age));
        gl_FragColor = vec4(cloudLight, glow);
    }
`;

// Duplicate the billboard only within a single splash. Each instance is one bootfall.
function splashPlane() {
    const positions = [];
    const indices = [];
    const drops = [];
    for (let index = 0; index < dropsPerStep; index += 1) {
        const base = index * 4;
        positions.push(-.5, -.5, 0, .5, -.5, 0, -.5, .5, 0, .5, .5, 0);
        drops.push(index, index, index, index);
        indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setIndex(indices);
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    mesh.setAttribute('drop', new THREE.Float32BufferAttribute(drops, 1));
    return mesh;
}

function contactLayer(scene, name, source, uniforms, capacity, duration, vertex, fragment, defines = {}) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = source.index;
    geometry.attributes = { ...source.attributes };
    const plant = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    const surface = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    plant.setUsage(THREE.DynamicDrawUsage);
    surface.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('plant', plant);
    geometry.setAttribute('surface', surface);
    geometry.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
        defines,
        uniforms,
        vertexShader: vertexPrelude + vertex,
        fragmentShader: fragmentPrelude + fragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        // Keep the offscreen alpha reserved for the existing material IDs.
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    scene.add(mesh);
    let next = 0;
    let total = 0;
    let latest = -Infinity;
    return {
        stamp(x, y, z, time, yaw, slopeX, slopeZ, side) {
            plant.setXYZW(next, x, y, z, time);
            surface.setXYZW(next, yaw, slopeX, slopeZ, side);
            plant.needsUpdate = true;
            surface.needsUpdate = true;
            geometry.instanceCount = Math.min(capacity, geometry.instanceCount + 1);
            next = (next + 1) % capacity;
            total += 1;
            latest = time;
            mesh.visible = true;
        },
        update(time) {
            mesh.visible = time - latest < duration;
        },
        count(time) {
            let live = 0;
            for (let index = 0; index < geometry.instanceCount; index += 1) {
                if (time - plant.getW(index) < duration) {
                    live += 1;
                }
            }
            return live;
        },
        total: () => total,
    };
}

export function createBootContact(scene, layout, light) {
    const uniforms = {
        cloudLight: light.cloudLight,
        mountainShade: light.mountainShade,
        contactTime: { value: 0 },
    };
    const soles = [new THREE.Vector3(), new THREE.Vector3()];
    const plane = new THREE.PlaneGeometry(1, 1);
    const snow = contactLayer(scene, 'Boot treads in snow', plane, uniforms, 128, snowDuration,
        groundVertex, snowFragment, { SNOW: 1 });
    const water = contactLayer(scene, 'Expanding boot ripples', plane, uniforms, 12, rippleDuration,
        groundVertex, rippleFragment);
    const spray = contactLayer(scene, 'Boot splash droplets', splashPlane(), uniforms, 8, splashDuration,
        dropletVertex, dropletFragment);

    function plantBoot(time, index, hiker) {
        hiker.readBootPositions(soles[0], soles[1]);
        const { x, z } = soles[index];
        const yaw = hiker.group.rotation.y;
        const side = index === 0 ? -1 : 1;
        if (waterDepthAt(layout, x, z) > .001) {
            const y = layout.waterSurfaceAt(x, z);
            water.stamp(x, y, z, time, yaw, 0, 0, side);
            spray.stamp(x, y, z, time, yaw, 0, 0, side);
            return;
        }
        if (!layout.isSnow(x, z)) {
            return;
        }
        // The whole sole must fit on snow even along an exposed-rock seam.
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        for (const lateral of [-.09, .09]) {
            for (const longitudinal of [-.15, .15]) {
                const sx = x + lateral * c + longitudinal * s;
                const sz = z - lateral * s + longitudinal * c;
                if (!layout.isSnow(sx, sz)) {
                    return;
                }
            }
        }
        const radius = .15;
        const slopeX = (layout.heightAt(x + radius, z) - layout.heightAt(x - radius, z)) / (2 * radius);
        const slopeZ = (layout.heightAt(x, z + radius) - layout.heightAt(x, z - radius)) / (2 * radius);
        snow.stamp(x, layout.heightAt(x, z), z, time, yaw, slopeX, slopeZ, side);
    }

    function update(time, index, hiker) {
        uniforms.contactTime.value = time;
        if (index === 0 || index === 1) {
            plantBoot(time, index, hiker);
        }
        snow.update(time);
        water.update(time);
        spray.update(time);
    }

    function stats() {
        const time = uniforms.contactTime.value;
        return {
            snowprints: snow.count(time),
            ripples: water.count(time),
            droplets: spray.count(time) * dropsPerStep,
            totalSnowprints: snow.total(),
            totalRipples: water.total(),
        };
    }

    return { update, stats };
}
