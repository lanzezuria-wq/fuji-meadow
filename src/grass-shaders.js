import { GRASS_WAKE_SEGMENTS } from './grass-contact.js';
import { farmlandShader } from './farmland.js';

export const grassVertex = /* glsl */ `
    attribute vec3 instanceRoot;
    attribute vec4 instanceStyle;
    attribute float surfaceMark;

    uniform float time;
    uniform vec2 grassCenter;
    uniform vec4 lodBand;
    uniform vec3 sunDir;
    const int WAKE_SEGMENTS = ${GRASS_WAKE_SEGMENTS};
    uniform vec4 grassStride;
    uniform vec4 grassBody;
    uniform vec4 grassWakeArea;
    uniform int grassWakeCount;
    uniform vec4 grassWakeSegments[WAKE_SEGMENTS];
    uniform vec4 grassWakeForce[WAKE_SEGMENTS];

    varying vec3 vWorld;
    varying float vHeight;
    varying float vSeed;
    varying float vMark;
    varying float vSunlight;
    varying float vWind;

    float alongSegment(vec2 point, vec2 start, vec2 span) {
        return clamp(dot(point - start, span) / max(dot(span, span), .0001), 0.0, 1.0);
    }

    vec2 bootOffset(vec2 point) {
        vec2 span = grassStride.zw - grassStride.xy;
        return point - grassStride.xy - span * alongSegment(point, grassStride.xy, span);
    }

    vec2 directionOrZero(vec2 span) {
        return span / max(length(span), .001);
    }

    vec3 trailingWind(vec2 root) {
        if (grassWakeCount == 0 || any(lessThan(root, grassWakeArea.xy)) || any(greaterThan(root, grassWakeArea.zw))) {
            return vec3(0.0);
        }
        vec3 strongest = vec3(0.0);
        for (int index = 0; index < WAKE_SEGMENTS; ++index) {
            if (index >= grassWakeCount) {
                break;
            }
            vec4 segment = grassWakeSegments[index];
            vec4 force = grassWakeForce[index];
            vec2 span = segment.zw - segment.xy;
            float along = alongSegment(root, segment.xy, span);
            vec2 offset = root - segment.xy - span * along;
            float radius = mix(force.z, force.w, along);
            float spread = 1.0 - smoothstep(radius * .16, radius, length(offset));
            float pressure = spread * mix(force.x, force.y, along);
            if (pressure > strongest.z) {
                vec2 push = directionOrZero(offset) + directionOrZero(span) * .23;
                strongest = vec3(push * pressure, pressure);
            }
        }
        return strongest;
    }

    void touchBoots(inout vec3 blade, vec2 root, float height, float grow) {
        vec2 bodyOffset = root - grassBody.xy;
        if (grassBody.z < .5 || dot(bodyOffset, bodyOffset) > 1.62 || abs(instanceRoot.y - grassBody.w) > .98) {
            return;
        }
        vec2 boots = bootOffset(root);
        float distanceToBoot = length(boots);
        float footPress = 1.0 - smoothstep(.16, .42, distanceToBoot);
        float bodyPress = 1.0 - smoothstep(.14, .36, length(bodyOffset));
        float bow = 1.0 - smoothstep(.23, .78, distanceToBoot);
        vec2 shove = directionOrZero(boots + bodyOffset * .35);
        blade.xz += shove * bow * height * height * .40;
        blade.y *= 1.0 - .987 * max(footPress, bodyPress);
        // Catch a tip that started outside the footprint and bends into a boot.
        vec2 tip = root + blade.xz * grow;
        float tipClear = smoothstep(.12, .25, length(bootOffset(tip)));
        blade.y *= mix(.035, 1.0, tipClear);
    }

    void main() {
        vec2 root = instanceRoot.xz;
        float distanceToCenter = distance(root, grassCenter);
        float inner = smoothstep(lodBand.x, lodBand.y, distanceToCenter);
        float outer = 1.0 - smoothstep(lodBand.z, lodBand.w, distanceToCenter);
        float seed = fract(sin(dot(root, vec2(12.9898, 78.233))) * 43758.5453);
        float grow = smoothstep(seed - 0.14, seed + 0.14, inner * outer * 1.28 - 0.14);

        float height = max(position.y, 0.0);
        float cosine = cos(instanceStyle.x);
        float sine = sin(instanceStyle.x);
        vec2 shape = mat2(cosine, sine, -sine, cosine) * position.xz * instanceStyle.z;

        vec2 windDir = vec2(0.91, 0.4146);
        float phase = dot(root, windDir) * 0.52 - time * 2.2;
        float front = 0.5 + 0.5 * sin(phase + 0.66 * sin(root.y * 0.19 + time * 0.53));
        float rollingGust = front * front * (1.21 + 0.27 * sin(root.x * 0.23 - root.y * 0.29 - time * 1.16));
        float flutter = 0.04 * sin(time * 5.3 + dot(root, vec2(2.1, -1.4)) + seed * 2.3);
        float bend = (0.058 + 0.145 * rollingGust + flutter) * height * height;
        vec2 wind = windDir * bend * (0.6 + instanceStyle.y);

        vec3 displaced = vec3(shape.x + wind.x, height * instanceStyle.y - 0.26 * bend, shape.y + wind.y);
        vec3 wake = trailingWind(root);
        displaced.xz += wake.xy * height * height * mix(.30, .84, grassBody.z);
        displaced.y *= 1.0 - wake.z * .57 * grassBody.z;
        touchBoots(displaced, root, height, grow);
        vWorld = instanceRoot + displaced * grow;
        vHeight = height;
        vSeed = instanceStyle.w;
        vMark = surfaceMark;
        vSunlight = abs(dot(vec2(-sine, cosine), sunDir.xz));
        vWind = rollingGust;

        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }
`;

export const grassFragment = /* glsl */ `
    ${farmlandShader}
    uniform sampler2D groundBrush;
    uniform float time;
    uniform vec3 grassShade;
    uniform vec3 grassLight;
    uniform vec3 sunColor;
    uniform vec3 fogColor;
    uniform float fogDensity;

    varying vec3 vWorld;
    varying float vHeight;
    varying float vSeed;
    varying float vMark;
    varying float vSunlight;
    varying float vWind;

    vec3 bladeColor(vec2 p) {
        float stroke = texture2D(groundBrush, p / 9.0).r;
        float wash = texture2D(groundBrush, p / 34.0).r;
        float painted = smoothstep(0.24, 0.76, mix(wash, stroke, 0.67));
        float light = 0.20 + painted * 0.68 + (vSeed - 0.5) * 0.10;
        vec3 softShade = mix(grassShade, grassLight, 0.22);
        vec3 color = mix(softShade, grassLight, light);
        float vertical = mix(0.79, 1.08, smoothstep(0.0, 0.83, vHeight));
        float facing = 0.92 + vMark * 0.07 + vSunlight * 0.12;
        vec4 crop = farmAt(p);
        crop.r *= .83;
        color = applyFarmland(color, p, crop, grassLight, grassShade);
        return color * vertical * facing * (0.98 + vWind * 0.09);
    }

    #ifdef WILDFLOWERS
    vec3 flowerColor() {
        if (vMark > 2.5) {
            return mix(vec3(0.42, 0.35, 0.14), vec3(0.87, 0.75, 0.42), vHeight);
        }
        if (vMark > 1.5) {
            return vec3(0.78, 0.43, 0.075);
        }
        if (vSeed < 0.49) {
            return mix(vec3(0.88, 0.82, 0.59), vec3(1.0, 0.97, 0.88), vSeed * 2.0);
        }
        if (vSeed < 0.88) {
            return mix(vec3(0.85, 0.24, 0.36), vec3(1.0, 0.53, 0.62), (vSeed - 0.49) * 2.5);
        }
        return vec3(0.97, 0.77, 0.19);
    }
    #endif

    void main() {
        vec2 p = vWorld.xz;
        vec3 color;
        #ifdef WILDFLOWERS
            if (vMark > 0.5) {
                color = flowerColor();
            } else if (vMark > 0.2) {
                color = mix(grassShade * vec3(1.19, 1.03, 0.78), vec3(0.51, 0.46, 0.23), vMark);
            } else {
                color = bladeColor(p);
            }
        #else
            color = bladeColor(p);
        #endif
        vec2 drift = p / 89.0 + vec2(-time * 0.010, time * 0.003);
        float cover = texture2D(groundBrush, drift).r;
        float cloudLight = mix(0.86, 1.04, smoothstep(0.40, 0.58, cover));
        color *= mix(vec3(0.80, 0.90, 0.96), sunColor, 0.64) * cloudLight;
        float fogDepth = distance(vWorld, cameraPosition) * fogDensity;
        float visibility = exp(-fogDepth * fogDepth);
        gl_FragColor = vec4(mix(fogColor, color, visibility), 1.0);
    }
`;
