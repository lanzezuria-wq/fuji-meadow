import * as THREE from 'three';

const vertexShader = /* glsl */ `
    varying vec3 vWorld;
    varying vec3 vNormal;
    varying vec2 vUv;

    void main() {
        vec4 point = vec4(position, 1.0);
        vec3 direction = normal;
        vUv = uv;
        #ifdef USE_INSTANCING
            point = instanceMatrix * point;
            mat3 transform = mat3(instanceMatrix);
            direction /= vec3(
                dot(transform[0], transform[0]),
                dot(transform[1], transform[1]),
                dot(transform[2], transform[2])
            );
            direction = transform * direction;
        #endif
        vec4 world = modelMatrix * point;
        vWorld = world.xyz;
        vNormal = normalize(mat3(modelMatrix) * direction);
        gl_Position = projectionMatrix * viewMatrix * world;
    }
`;

const fragmentShader = /* glsl */ `
    varying vec3 vWorld;
    varying vec3 vNormal;
    varying vec2 vUv;
    uniform vec3 baseColor;
    uniform vec3 sunDir;
    uniform vec3 sunColor;
    uniform vec3 fogColor;
    uniform float fogDensity;

    float hash(vec3 p) {
        p = fract(p * 0.3183099 + vec3(0.47, 0.19, 0.73));
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    float grain(vec3 p) {
        vec3 cell = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
            mix(mix(hash(cell), hash(cell + vec3(1,0,0)), f.x),
                    mix(hash(cell + vec3(0,1,0)), hash(cell + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(cell + vec3(0,0,1)), hash(cell + vec3(1,0,1)), f.x),
                    mix(hash(cell + vec3(0,1,1)), hash(cell + vec3(1,1,1)), f.x), f.y), f.z
        );
    }

    float joint(float value, float width) {
        float edge = abs(fract(value + 0.5) - 0.5);
        float spread = min(fwidth(value), 0.5);
        return (1.0 - smoothstep(width, width + spread, edge))
            * (1.0 - smoothstep(0.22, 0.50, spread));
    }

    void main() {
        vec3 normal = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float light = dot(normal, normalize(sunDir));
        float distanceToEye = distance(cameraPosition, vWorld);
        float detail = 1.0 - smoothstep(22.0, 89.0, distanceToEye);
        vec3 pigment = baseColor;
        float lightLevel = 0.57 + 0.20 * smoothstep(-0.12, 0.22, light)
                                      + 0.24 * smoothstep(0.37, 0.65, light);
        #if SURFACE == 0
            float freckles = grain(vWorld * vec3(2.4, 3.1, 2.4));
            float limewash = grain(vWorld * vec3(0.72, 0.92, 0.72));
            float rub = grain(vWorld * vec3(5.9, 8.4, 5.9));
            pigment *= 0.91 + freckles * 0.10 + limewash * 0.10 + detail * (rub - 0.5) * 0.15;
        #elif SURFACE == 1
            float fibres = grain(vec3(vUv.x * 28.0, vUv.y * 1.9, 3.5 + vWorld.z * 0.013));
            float aged = grain(vWorld * vec3(3.3, 0.72, 3.3));
            pigment *= 0.86 + 0.22 * aged + detail * 0.16 * (fibres - 0.5);
        #elif SURFACE == 2
            float row = vUv.y * 3.94;
            float column = vUv.x * 3.76 + mod(floor(row), 2.0) * 0.5;
            float tile = hash(vec3(floor(column), floor(row), vUv.x > 0.0 ? 2.6 : 1.3));
            float overlap = joint(row, 0.065);
            float side = joint(column, 0.045);
            float roll = 0.94 + 0.12 * sin(fract(column) * 3.14159);
            float washes = grain(vec3(vUv * vec2(0.83, 1.35), vWorld.z * 0.12));
            float edgeShade = 1.0 - smoothstep(0.04, 0.56, vUv.y);
            float kiln = mix(0.80, 1.25, smoothstep(0.19, 0.86, washes));
            vec3 weathered = vec3(1.15, 1.05, 0.86);
            pigment *= mix(vec3(1.0), weathered, smoothstep(0.52, 0.81, washes) * 0.81);
            pigment *= kiln * (1.0 - edgeShade * 0.18);
            pigment *= mix(1.0, roll + (tile - 0.50) * 0.30, detail);
            pigment *= 1.0 - (overlap * 0.38 + side * 0.21) * mix(0.45, 1.0, detail);
        #elif SURFACE == 3
            float weft = joint(vUv.x * 17.0, 0.055) + joint(vUv.y * 25.0, 0.055);
            float linen = grain(vec3(vUv * vec2(11.0, 15.0), 1.4));
            float tension = cos(vUv.y * 9.5 + 0.52 * sin(vUv.x * 4.5));
            float hem = 1.0 - smoothstep(0.014, 0.060, min(vUv.x, 1.0 - vUv.x));
            pigment *= 0.93 + linen * 0.10 + tension * 0.028 - (weft * 0.065 + hem * 0.11) * detail;
            lightLevel = 0.83 + 0.20 * smoothstep(-0.46, 0.68, light);
        #elif SURFACE == 4
            float height = vWorld.y * 3.65;
            vec2 stone = vec2(vWorld.x + sign(normal.x * normal.z) * vWorld.z, height);
            if (abs(normal.z) > 0.80) {
                stone.x = vWorld.x;
            } else if (abs(normal.x) > 0.80) {
                stone.x = vWorld.z;
            }
            float course = stone.x * 2.35 + mod(floor(height), 2.0) * 0.5;
            float stagger = grain(vWorld * 6.5) * 0.19;
            float mortar = max(joint(course + stagger, 0.046), joint(height + stagger * 0.40, 0.055));
            float stoneColor = hash(vec3(floor(course), floor(height), 0.56));
            float brush = grain(vWorld * vec3(2.6, 2.7, 2.6));
            pigment *= 0.86 + 0.16 * brush + detail * (stoneColor * 0.14 - mortar * 0.16);
        #else
            lightLevel = 0.78 + 0.23 * max(0.0, light);
        #endif
        vec3 finalColor = pigment * lightLevel * mix(vec3(1.0), sunColor, 0.49);
        float fog = 1.0 - exp(-max(0.0, fogDensity) * distanceToEye * 0.69);
        gl_FragColor = vec4(mix(finalColor, fogColor, fog), 0.44);
    }
`;

export function makeBuildingMaterials(uniforms) {
    function material(color, surface) {
        return new THREE.ShaderMaterial({
            uniforms: {
                ...uniforms,
                baseColor: { value: new THREE.Color(color) },
            },
            defines: { SURFACE: surface },
            vertexShader,
            fragmentShader,
            side: THREE.DoubleSide,
        });
    }

    return {
        walls: {
            lime: material('#faead5', 0),
            cream: material('#f1dab0', 0),
            blush: material('#f4cfba', 0),
        },
        roofs: {
            red: material('#d46b47', 2),
            ochre: material('#e09b47', 2),
            russet: material('#ae5945', 2),
            slate: material('#687f82', 2),
        },
        ridge: {
            red: material('#bc5b43', 0),
            ochre: material('#c57d3f', 0),
            russet: material('#804c43', 0),
            slate: material('#4f676e', 0),
        },
        shutters: {
            sage: material('#637d70', 1),
            blue: material('#678397', 1),
        },
        stone: material('#b5afa0', 4),
        steps: material('#b9ab93', 4),
        trim: material('#f5deb6', 0),
        eave: material('#855944', 1),
        fascia: material('#bf9266', 1),
        door: material('#8b5940', 1),
        shade: material('#4e433b', 5),
        window: material('#435765', 5),
        glass: material('#8f9d9e', 5),
        terracotta: material('#be704f', 0),
        ceramic: material('#688a82', 0),
        linen: material('#fff0cc', 3),
        seam: material('#debb8c', 3),
        iron: material('#665348', 5),
    };
}
