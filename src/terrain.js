import * as THREE from 'three';
import { VALLEY_BOUNDS } from './layout.js';
import { trailSection } from './alpine-route.js';
import { alpineSurfaceShader } from './alpine-surface.js';
import { createAlpineRocks } from './alpine-rocks.js';
import { createLakeSurface, lakebedShader } from './lake-water.js';
import { createLakeShore } from './lake-shore.js';
import { farmlandShader } from './farmland.js';

const vertexShader = /* glsl */ `
    varying vec3 world;
    varying vec3 slopeNormal;
    #ifdef HIKING_TRAIL
        attribute vec3 alpine;
        varying vec3 trailData;
    #endif
    void main() {
        world = (modelMatrix * vec4(position, 1.0)).xyz;
        slopeNormal = normalize(mat3(modelMatrix) * normal);
        #ifdef HIKING_TRAIL
            trailData = alpine;
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
    }
`;

const landShader = /* glsl */ `
    ${farmlandShader}
    uniform sampler2D brush;
    uniform float time;
    uniform vec3 sunDir;
    uniform vec3 sunColor;
    uniform vec3 grassLight;
    uniform vec3 grassShade;
    uniform vec3 dirt;
    uniform vec3 fogColor;
    uniform float fogDensity;
    uniform vec2 hikerRoot;
    varying vec3 world;
    varying vec3 slopeNormal;

    ${alpineSurfaceShader}
    ${lakebedShader}

    float path(float z) {
        float d = -z;
        return -0.37 * d + 7.2 * sin(d * 0.083) + 2.9 * sin(d * 0.031);
    }

    void main() {
        vec2 p = world.xz;
        float d = length(cameraPosition - world);
        float broad = texture2D(brush, p / 34.0).r;
        float marks = texture2D(brush, p / 9.0).r;
        float speckle = texture2D(brush, p / 2.8).r;
        float zones = sin(p.x * .066 + cos(p.y * .1) * .62) * cos(p.y * .089 + p.x * .019);
        float painting = clamp(.55 + (broad - .49) * 1.60 + (marks - .52) * .83 + zones * .15, 0.0, 1.0);
        vec3 color = mix(grassShade, grassLight, painting);
        color *= 1.0 + (speckle - .5) * .37 * (1.0 - smoothstep(18.0, 95.0, d));
        vec4 crop = farmAt(p);
        color = applyFarmland(color, p, crop, grassLight, grassShade);
        float bank = step(.964, crop.b) * crop.g * (1.0 - smoothstep(.005, .18, crop.r));
        vec3 pebbles = mix(color, vec3(.30, .32, .22) * (.8 + marks * .38), .60);
        color = mix(color, pebbles, bank);

        float falloff = smoothstep(-162.0, -141.0, p.y) * (1.0 - smoothstep(26.0, 59.0, p.y));
        float width = .83 + .20 * sin(p.y * .17 + .5);
        float ruts = abs(p.x - path(p.y)) + (marks - .5) * .59;
        float road = (1.0 - smoothstep(width * .59, width * 1.43, ruts)) * falloff;
        vec3 loam = dirt * (.88 + broad * .18 + (speckle - .5) * .56);
        vec3 yard = loam * vec3(.83, .91, .94) * (.86 + marks * .27);
        color = mix(color, loam, road);
        color = alpineSurface(color, loam, p, broad, marks, speckle);
        color = mix(color, yard, crop.a);
        color = lakebed(color, world, loam, marks, speckle);

        vec2 drift = p / 89.0 + vec2(-time * .010, time * .003);
        float cover = texture2D(brush, drift).r;
        float light = max(.0, dot(normalize(slopeNormal), sunDir));
        vec3 tint = mix(vec3(.80, .90, .96), sunColor, clamp(.45 + light * .48, 0.0, 1.0));
        color *= mix(tint, mix(vec3(.81, .89, .99), tint, .42 + light * .42), trailData.y);
        color *= mix(.73, 1.06, smoothstep(.40, .58, cover));
        vec2 shadowDirection = normalize(-sunDir.xz);
        float shadowLength = .42 + (1.0 - sunDir.y) * .80;
        vec2 fromShadow = p - hikerRoot - shadowDirection * shadowLength * .42;
        vec2 localShadow = vec2(dot(fromShadow, shadowDirection) / shadowLength,
            dot(fromShadow, vec2(-shadowDirection.y, shadowDirection.x)) / .33);
        color *= 1.0 - .33 * (1.0 - smoothstep(.36, 1.0, dot(localShadow, localShadow)));
        float fog = 1.0 - exp(-d * d * fogDensity * fogDensity);
        float layerId = mix(1.0, .54, step(.50, trailData.y));
        gl_FragColor = vec4(mix(color, fogColor, fog), layerId);
    }
`;

export function createTerrain(scene, layout, brush, light) {
    const { pond } = layout;
    const uniforms = {
        ...light,
        brush: { value: brush },
        pondShape: { value: new THREE.Vector4(pond.x, pond.z, pond.rx, pond.rz) },
        pondLevel: { value: pond.level },
    };
    const grid = createGrid(layout);
    const land = new THREE.Mesh(grid, new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader: landShader,
        defines: { HIKING_TRAIL: 1 },
    }));
    land.name = 'Painted valley';
    scene.add(land);

    createAlpineRocks(scene, layout, uniforms);
    createLakeShore(scene, layout, uniforms);
    createLakeSurface(scene, layout, uniforms);
}

function createGrid(layout) {
    const { limits } = layout;
    const xCoordinates = terrainAxis(VALLEY_BOUNDS.minX, limits.minX, limits.maxX, VALLEY_BOUNDS.maxX, limits.cell);
    const zCoordinates = terrainAxis(VALLEY_BOUNDS.minZ, limits.minZ, limits.maxZ, VALLEY_BOUNDS.maxZ, limits.cell);
    const columns = xCoordinates.length;
    const rows = zCoordinates.length;
    const positions = new Float32Array(columns * rows * 3);
    const alpine = new Float32Array(columns * rows * 3);
    const triangles = new Uint32Array((rows - 1) * (columns - 1) * 6);
    let vertex = 0;
    let triangle = 0;
    for (let z = 0; z < rows; z += 1) {
        const section = trailSection(zCoordinates[z]);
        for (let x = 0; x < columns; x += 1) {
            const cell = z * columns + x;
            const px = xCoordinates[x];
            const pz = zCoordinates[z];
            alpine[vertex] = (px - section.x) * section.across;
            alpine[vertex + 1] = layout.snowAt(px, pz);
            positions[vertex++] = px;
            positions[vertex++] = layout.flightHeightAt(px, pz);
            positions[vertex++] = pz;
            if (z < rows - 1 && x < columns - 1) {
                const next = cell + columns;
                triangles[triangle++] = cell;
                triangles[triangle++] = next;
                triangles[triangle++] = cell + 1;
                triangles[triangle++] = cell + 1;
                triangles[triangle++] = next;
                triangles[triangle++] = next + 1;
            }
        }
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    mesh.setAttribute('alpine', new THREE.BufferAttribute(alpine, 3));
    mesh.setIndex(new THREE.BufferAttribute(triangles, 1));
    mesh.computeVertexNormals();
    return mesh;
}

function terrainAxis(worldMin, tileMin, tileMax, worldMax, step) {
    const values = [];
    const outerStep = VALLEY_BOUNDS.cell;
    for (let value = worldMin; value < tileMin - 1; value += outerStep) {
        values.push(value);
    }
    for (let value = tileMin; value <= tileMax; value += step) {
        values.push(value);
    }
    for (let value = tileMax + outerStep; value < worldMax; value += outerStep) {
        values.push(value);
    }
    values.push(worldMax);
    return values;
}
