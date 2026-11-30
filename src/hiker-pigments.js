import { Color, DoubleSide, ShaderMaterial } from 'three';

const vertexShader = /* glsl */ `
    varying vec3 worldNormal;
    varying vec3 localPoint;
    varying vec2 clothUv;

    void main() {
        vec4 worldPoint = modelMatrix * vec4(position, 1.0);
        worldNormal = normalize((vec4(normalMatrix * normal, 0.0) * viewMatrix).xyz);
        localPoint = position;
        clothUv = uv;
        gl_Position = projectionMatrix * viewMatrix * worldPoint;
    }
`;

const fragmentShader = /* glsl */ `
    uniform vec3 pigment;
    uniform vec3 fiber;
    uniform vec3 sunColor;
    uniform vec3 sunDir;
    uniform float mask;
    uniform int fabric;
    varying vec3 worldNormal;
    varying vec3 localPoint;
    varying vec2 clothUv;

    float thread(float coordinate, float thickness) {
        float pixel = fwidth(coordinate);
        float distance = abs(fract(coordinate + .5) - .5);
        return (1.0 - smoothstep(thickness, thickness + max(.001, pixel), distance))
            * (1.0 - smoothstep(.32, .80, pixel));
    }

    float checker(float coordinate) {
        float fade = smoothstep(.24, .80, fwidth(coordinate));
        return mix(smoothstep(-.31, .31, sin(coordinate * 6.283185)), .50, fade);
    }

    vec3 clothColor(vec3 base) {
        if (fabric == 1) {
            float warp = checker(clothUv.x * 38.0);
            float weft = checker(clothUv.y * 28.0);
            float white = (warp + weft) * .15 + warp * weft * .40;
            return mix(base, fiber, white);
        }
        if (fabric == 2) {
            float wash = .5 + .5 * sin(clothUv.x * 56.55 + .52 * sin(clothUv.y * 6.1));
            wash *= smoothstep(.14, .47, clothUv.y);
            float twill = thread(clothUv.x * 89.0 + clothUv.y * 67.0, .085);
            return mix(base * (1.0 - twill * .12), fiber, wash * .31);
        }
        if (fabric == 3) {
            vec2 scale = clothUv * vec2(27.0, 22.0);
            scale.x += .5 * mod(floor(scale.y), 2.0);
            vec2 tile = fract(scale) - .5;
            float hole = length(tile * vec2(1.43, .82));
            float knit = (1.0 - smoothstep(.15, .25 + length(fwidth(scale)) * .23, hole))
                * (1.0 - smoothstep(.32, .68, length(fwidth(scale))));
            float diamond = thread((clothUv.x + clothUv.y * .74) * 11.0, .086);
            diamond = max(diamond, thread((clothUv.x - clothUv.y * .74) * 11.0, .086));
            diamond *= 1.0 - smoothstep(.20, .32, clothUv.y);
            return mix(base, fiber, knit * .40 + diamond * .17);
        }
        if (fabric == 4) {
            vec2 scale = clothUv * vec2(23.0, 15.0);
            scale.x += .5 * mod(floor(scale.y), 2.0);
            float dotDistance = length(fract(scale) - .5);
            float dotInk = (1.0 - smoothstep(.048, .131 + length(fwidth(scale)) * .23, dotDistance))
                * (1.0 - smoothstep(.36, .77, length(fwidth(scale))));
            return mix(base, fiber, dotInk * .83);
        }
        if (fabric == 5) {
            float rib = thread(clothUv.x * 35.0, .10);
            return mix(base, fiber, rib * .28);
        }
        return base;
    }

    void main() {
        vec3 normal = normalize(worldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float daylight = dot(normal, normalize(sunDir));
        float fill = smoothstep(-.50, -.06, daylight);
        float bright = smoothstep(.27, .64, daylight);
        float grain = sin(dot(localPoint, vec3(91.0, 132.0, 117.0)));
        grain *= sin(dot(localPoint, vec3(123.0, -97.0, 60.0)));
        float fibers = thread(localPoint.x * 121.0 + localPoint.y * 51.0 + localPoint.z * 89.0, .069);
        vec3 base = clothColor(pigment);
        vec3 shade = mix(vec3(.75, .70, .70), vec3(.92, .89, .82), fill);
        shade = mix(shade, vec3(1.11, 1.05, .97), bright);
        vec3 tint = mix(vec3(1.0), sunColor, .25);
        float texture = 1.0 + grain * .016;
        if (fabric > 0 && fabric < 6) {
            texture -= fibers * (1.0 - bright) * .056;
        }
        if (fabric == 6) {
            float softFill = .93 + .075 * smoothstep(-.28, .58, normal.y);
            shade *= mix(vec3(.99, .96, .96), vec3(1.04, 1.01, 1.0), fill) * softFill;
        }
        gl_FragColor = vec4(base * shade * tint * texture, mask);
    }
`;

export function createTravelerMaterials(light) {
    function paint(color, mask, fabric = 0, fiber = color) {
        return new ShaderMaterial({
            uniforms: {
                sunColor: light.sunColor,
                sunDir: light.sunDir,
                pigment: { value: new Color(color) },
                fiber: { value: new Color(fiber) },
                mask: { value: mask },
                fabric: { value: fabric },
            },
            vertexShader,
            fragmentShader,
            side: DoubleSide,
        });
    }

    return {
        skin: paint('#e9b189', .106, 6),
        skinWarm: paint('#dba080', .106, 6),
        hair: paint('#493327', .084),
        hairLight: paint('#694b35', .084),
        hairShade: paint('#3d2a24', .084),
        frame: paint('#3d2b25', .106),
        eyeWhite: paint('#ffead5', .106),
        iris: paint('#79543a', .106),
        pupil: paint('#34251e', .106),
        glint: paint('#fff8df', .106),
        lip: paint('#9e5748', .106),
        brow: paint('#5b4031', .106),
        gingham: paint('#a33d42', .162, 1, '#ebc0a5'),
        redTrim: paint('#9c4042', .162),
        denim: paint('#62737c', .182, 2, '#8b948f'),
        denimSeam: paint('#706966', .182),
        boneButton: paint('#f5dfba', .162),
        knit: paint('#f0e0bd', .162, 3, '#90775b'),
        knitTrim: paint('#f6e5c5', .162, 5, '#b5a080'),
        dotted: paint('#48452c', .182, 4, '#edcc9c'),
        oliveTrim: paint('#52472e', .182),
        bag: paint('#48382e', .203),
        mustard: paint('#d9a344', .203),
        metal: paint('#cdb588', .203),
        sock: paint('#f1e2c5', .125, 5, '#c2aa87'),
        shoe: paint('#4f382c', .145),
        welt: paint('#715342', .145),
        sole: paint('#3c2d27', .145),
    };
}
