import { ShaderMaterial, DoubleSide, FrontSide } from 'three';

const vertexShader = /* glsl */ `
    #ifdef FLEXIBLE_BRUSH
        attribute float leafTone;
        uniform vec3 walker;
        uniform float time;
    #endif
    varying vec3 vWorld;
    varying vec3 vRadial;
    varying vec3 vTint;
    varying vec3 vLocal;

    void main() {
        mat3 basis = mat3(instanceMatrix);
        vec3 direction = normalize(basis[0]) * normal.x
            + normalize(basis[1]) * normal.y
            + normalize(basis[2]) * normal.z;
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        #ifdef FLEXIBLE_BRUSH
            vec2 fromWalker = world.xz - walker.xz;
            float gap = length(fromWalker);
            float touch = (1.0 - smoothstep(.20, .94, gap))
                * (1.0 - smoothstep(.85, 1.60, abs(world.y - walker.y - .38)));
            float softness = smoothstep(-.56, .59, position.y);
            vec2 outward = fromWalker / max(.06, gap);
            world.xz += softness * (outward * touch * .53
                + vec2(.034, .016) * sin(time * 1.75 + world.x * .84 + world.z * .63));
            world.y -= softness * touch * .33;
        #endif
        vWorld = world.xyz;
        vRadial = mat3(modelMatrix) * direction;
        vTint = instanceColor;
        #ifdef FLEXIBLE_BRUSH
            vTint = mix(instanceColor * vec3(.58, .75, .77), instanceColor * vec3(1.24, 1.19, .93),
                clamp(.42 + leafTone, 0.0, 1.0));
            if (leafTone < -.30) {
                vTint = vec3(.17, .13, .054);
            }
        #endif
        vLocal = position;
        gl_Position = projectionMatrix * viewMatrix * world;
    }
`;

const fragmentShader = /* glsl */ `
    uniform sampler2D brush;
    uniform vec3 sunDir;
    uniform vec3 sunColor;
    uniform vec3 fogColor;
    uniform float fogDensity;
    uniform float foliageType;
    varying vec3 vWorld;
    varying vec3 vRadial;
    varying vec3 vTint;
    varying vec3 vLocal;

    float mark(vec3 point, vec3 direction, float scale) {
        vec2 painting = vec2(point.x + point.z * (0.48 + 0.25 * abs(direction.x)),
            point.y + point.z * (0.38 + 0.30 * abs(direction.y)));
        return texture2D(brush, painting * scale).r;
    }

    void main() {
        vec3 normal = normalize(vRadial);
        float light = dot(normal, sunDir);
        float distanceToEye = length(cameraPosition - vWorld);
        vec3 color = vTint;
        if (foliageType < 0.5) {
            float bark = texture2D(brush, vWorld.xz * 0.66 + vWorld.y * 0.036).r;
            color *= mix(vec3(0.56, 0.62, 0.69), vec3(1.19, 1.15, 0.97),
                smoothstep(-0.41, 0.80, light)) * (0.84 + bark * 0.29);
        } else {
            float fir = step(1.5, foliageType);
            float patches = mark(vWorld, normal, mix(0.33, 0.18, fir));
            float fine = mark(vWorld, normal, mix(1.08, 0.66, fir));
            float detail = 1.0 - smoothstep(23.0, 117.0, distanceToEye);
            float crown = mix(vLocal.y * 1.18, vLocal.y * 0.9 - 0.33, fir);
            float blend = light * 0.56 + normal.y * 0.22 + crown * 0.17
                + (patches - 0.50) * 1.30 + (fine - 0.50) * 0.26 * detail;
            float middle = smoothstep(-0.12, 0.02, blend);
            float bright = smoothstep(0.35, 0.48, blend);
            vec3 shade = mix(vec3(0.37, 0.50, 0.65), vec3(0.54, 0.68, 0.77), fir);
            vec3 sun = mix(vec3(1.39, 1.28, 0.84), vec3(1.26, 1.20, 0.96), fir);
            vec3 tier = mix(shade, vec3(0.84, 0.93, 0.88), middle);
            tier = mix(tier, sun, bright);
            float underside = (1.0 - fir) * (1.0 - smoothstep(-0.73, -0.20, vLocal.y));
            float leafEdge = (1.0 - fir) * detail * smoothstep(0.43, 0.79, light)
                * smoothstep(0.46, 0.63, patches);
            tier *= mix(vec3(1.0), vec3(0.77, 0.81, 0.90), underside);
            tier *= mix(vec3(1.0), vec3(1.16, 1.10, 0.92), leafEdge);
            color *= tier * (0.88 + patches * 0.24 + (fine - 0.50) * 0.18 * detail);
        }
        color *= mix(vec3(1.0), sunColor, 0.48);
        float fogDistance = fogDensity * distanceToEye;
        float canopyHaze = 0.08 * step(1.5, foliageType);
        float fog = 1.0 - exp(-fogDistance * (0.42 + canopyHaze + fogDistance * 0.40));
        gl_FragColor = vec4(mix(color, fogColor, fog), 0.44);
    }
`;

export function makeWoodlandMaterial(uniforms, brush, foliageType, twoSided = false, flexible = false) {
    return new ShaderMaterial({
        uniforms: {
            sunDir: uniforms.sunDir,
            sunColor: uniforms.sunColor,
            fogColor: uniforms.fogColor,
            fogDensity: uniforms.fogDensity,
            brush,
            walker: uniforms.walker,
            time: uniforms.time,
            foliageType: { value: foliageType },
        },
        defines: flexible ? { FLEXIBLE_BRUSH: 1 } : {},
        vertexShader,
        fragmentShader,
        side: twoSided ? DoubleSide : FrontSide,
    });
}
