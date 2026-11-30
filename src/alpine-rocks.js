import * as THREE from 'three';
import { hash } from './layout.js';
import { nearestTrail, trailSection } from './alpine-route.js';

const colors = ['#6d7272', '#858077', '#7b7a70', '#938679', '#595f64', '#898b85'];

const vertexShader = /* glsl */ `
    varying vec3 world;
    varying vec3 slope;
    varying vec3 color;
    varying float snow;
    void main() {
        vec4 point = instanceMatrix * vec4(position, 1.0);
        world = (modelMatrix * point).xyz;
        slope = normalize(transpose(inverse(mat3(modelMatrix * instanceMatrix))) * normal);
        color = instanceColor;
        snow = snowCover;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
    }
`;

const fragmentShader = /* glsl */ `
    uniform sampler2D brush;
    uniform vec3 sunDir;
    uniform vec3 sunColor;
    uniform vec3 fogColor;
    uniform vec3 cloudLight;
    uniform vec3 cloudShade;
    uniform float fogDensity;
    varying vec3 world;
    varying vec3 slope;
    varying vec3 color;
    varying float snow;
    void main() {
        vec3 normal = normalize(slope);
        float light = max(0.0, dot(normal, sunDir));
        float pigment = texture2D(brush, world.xz * .57).r;
        float layer = sin(world.y * 12.0 + world.x * 4.1 - world.z * 1.7 + pigment * 2.2);
        float contour = smoothstep(.35, .85, layer) * .15;
        vec3 slab = color * (.66 + .46 * light + contour + (pigment - .5) * .35);
        slab *= mix(vec3(.91, .95, 1.0), sunColor, .16 + .30 * light);
        float crust = snow * smoothstep(.42, .83, normal.y + (pigment - .5) * .20);
        vec3 powder = mix(cloudShade * .69 + vec3(.21, .25, .30), cloudLight, .55 + light * .31);
        vec3 stone = mix(slab, powder, crust);
        float d = distance(cameraPosition, world);
        float fog = 1.0 - exp(-d * d * fogDensity * fogDensity);
        gl_FragColor = vec4(mix(stone, fogColor, fog), .54);
    }
`;

function chooseOutcrops(layout) {
    const sites = [];
    for (let group = 0; group < 181; group += 1) {
        const z = -322 - group * 2.30;
        const trail = trailSection(z);
        const side = group % 2 === 0 ? 1 : -1;
        const centerX = trail.x + side * (3.3 + hash(group, 11) ** 2 * 24) / trail.across;
        const fragments = 3 + Math.floor(hash(group, 21) * 5);
        for (let piece = 0; piece < fragments; piece += 1) {
            const seed = group * 11 + piece;
            const x = centerX + (hash(seed, 22) - .5) * 5.4;
            const rz = z + (hash(seed, 24) - .5) * 5.7;
            const distance = nearestTrail(x, rz).distance;
            const amount = piece === 0 ? 1.35 + hash(seed, 49) * 2.3 : .10 + hash(seed, 35) * .75;
            const width = amount * (1.30 + .72 * hash(seed, 48));
            if (distance <= 1.7 + width && (piece === 0 || distance < 1.53)) {
                continue;
            }
            const y = layout.heightAt(x, rz);
            const height = amount * (.23 + .45 * hash(seed, 9));
            const cover = layout.snowAt(x, rz);
            sites.push({ x, y, z: rz, width, height, amount, cover, seed });
        }
    }
    return sites;
}

export function createAlpineRocks(scene, layout, uniforms) {
    const sites = chooseOutcrops(layout);
    const geometry = new THREE.DodecahedronGeometry(1);
    const cover = new Float32Array(sites.length);
    geometry.setAttribute('snowCover', new THREE.InstancedBufferAttribute(cover, 1));
    const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: 'attribute float snowCover;\n' + vertexShader,
        fragmentShader,
    });
    const ledges = new THREE.InstancedMesh(geometry, material, sites.length);
    ledges.name = 'Schist ledges and loose trail scree';
    const matrix = new THREE.Object3D();
    const shade = new THREE.Color();
    for (const [index, site] of sites.entries()) {
        const { x, y, z, width, height, amount, seed } = site;
        matrix.position.set(x, y - height * .31, z);
        matrix.rotation.set(.11 + hash(seed, 64) * .22, -.46 + hash(seed, 6) * .65, -.16 - hash(seed, 3) * .15);
        matrix.scale.set(width, height, amount * (.72 + hash(seed, 71) * .55));
        matrix.updateMatrix();
        ledges.setMatrixAt(index, matrix.matrix);
        ledges.setColorAt(index, shade.set(colors[Math.floor(hash(seed, 16) * colors.length)]));
        cover[index] = site.cover;
    }
    ledges.computeBoundingSphere();
    scene.add(ledges);
}
