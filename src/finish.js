import * as THREE from 'three';

const quadShader = /* glsl */ `
    varying vec2 screenUv;
    void main() {
        screenUv = position.xy * .5 + .5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

const paintShader = /* glsl */ `
    uniform sampler2D picture;
    uniform sampler2D depths;
    uniform vec2 pixelSize;
    uniform vec3 paper;
    uniform vec3 ink;
    uniform float nearPlane;
    uniform float farPlane;
    uniform float debugIds;
    varying vec2 screenUv;

    float distanceAt(vec2 p) {
        float z = texture2D(depths, p).r;
        return (nearPlane * farPlane) / (farPlane - z * (farPlane - nearPlane));
    }

    bool isHiker(float id) {
        return id < .23;
    }

    float luma(vec3 value) {
        return dot(value, vec3(.28, .62, .10));
    }

    vec4 sector(vec2 direction, float radius, float distance, vec4 center) {
        vec3 sum = vec3(0.0);
        float square = 0.0;
        float value = 0.0;
        float weight = 0.0;
        for (int y = 0; y < 3; ++y) {
            for (int x = 0; x < 3; ++x) {
                vec2 offset = vec2(float(x) - .35, float(y) - .35) * direction;
                vec2 p = screenUv + pixelSize * offset * radius;
                vec4 tap = texture2D(picture, p);
                float depthDelta = abs(distanceAt(p) - distance);
                float keep = step(.60, tap.a) * (1.0 - smoothstep(1.8, 4.4, depthDelta));
                vec3 color = mix(center.rgb, tap.rgb, keep);
                float brightness = luma(color);
                sum += color;
                square += brightness * brightness;
                value += brightness;
                weight += 1.0;
            }
        }
        float mean = value / weight;
        return vec4(sum / weight, max(0.0, square / weight - mean * mean));
    }

    vec3 wash(vec4 center, float distance) {
        float treatment = smoothstep(7.5, 16.0, distance) * (1.0 - smoothstep(74.0, 112.0, distance));
        if (center.a < .60 || treatment < .001) {
            return center.rgb;
        }
        float radius = mix(.67, 1.48, treatment);
        vec4 stroke = sector(vec2(1.0, 1.0), radius, distance, center);
        vec4 other = sector(vec2(-1.0, 1.0), radius, distance, center);
        stroke = other.a < stroke.a ? other : stroke;
        other = sector(vec2(1.0, -1.0), radius, distance, center);
        stroke = other.a < stroke.a ? other : stroke;
        other = sector(vec2(-1.0, -1.0), radius, distance, center);
        stroke = other.a < stroke.a ? other : stroke;
        return mix(center.rgb, stroke.rgb, treatment * .71);
    }

    float inkEdge(vec4 center, float distance) {
        float border = 0.0;
        bool onHiker = isHiker(center.a);
        for (int i = 0; i < 8; ++i) {
            float angle = float(i) * .78539816;
            vec2 direction = vec2(cos(angle), sin(angle));
            vec2 p = screenUv + direction * pixelSize * 1.16;
            vec4 tap = texture2D(picture, p);
            bool onOther = isHiker(tap.a);
            if (abs(center.a - tap.a) < .015 || (!onHiker && !onOther)) {
                continue;
            }
            float otherDistance = distanceAt(p);
            if (!onHiker && otherDistance > distance + .038) {
                continue;
            }
            if (onHiker && !onOther && otherDistance < distance - .038) {
                continue;
            }
            border = max(border, onHiker ? .87 : .56);
        }
        return border;
    }

    void main() {
        vec4 source = texture2D(picture, screenUv);
        float distance = distanceAt(screenUv);
        if (debugIds > .5) {
            gl_FragColor = vec4(isHiker(source.a) ? vec3(1.0, source.a * 3.0, .14) :
                source.a >= .60 ? vec3(.14, .80, .19) : vec3(.15, source.a * .6, .89), 1.0);
            return;
        }
        vec3 color = wash(source, distance);
        float border = distance < 8.5 ? inkEdge(source, distance) : 0.0;
        color = mix(color, max(source.rgb, .15) * vec3(.20, .14, .15), border);
        float value = luma(color);
        vec3 pigment = color * (1.06 / (1.0 + .16 * max(value - .45, 0.0)));
        pigment = mix(pigment, pigment * (.84 + paper * .16), smoothstep(.14, .83, value));
        pigment += ink * (1.0 - smoothstep(.0, .46, value)) * .028;
        gl_FragColor = vec4(max(pigment, 0.0), 1.0);
        #include <colorspace_fragment>
    }
`;

export function createFinish(renderer, light, camera, showIds) {
    const target = new THREE.WebGLRenderTarget(1, 1, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        generateMipmaps: false,
        depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    });
    const pixelSize = new THREE.Vector2();
    const screen = new THREE.Scene();
    const ortho = new THREE.Camera();
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: {
            picture: { value: target.texture },
            depths: { value: target.depthTexture },
            pixelSize: { value: pixelSize },
            paper: light.paper,
            ink: light.ink,
            nearPlane: { value: camera.near },
            farPlane: { value: camera.far },
            debugIds: { value: showIds ? 1 : 0 },
        },
        vertexShader: quadShader,
        fragmentShader: paintShader,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
    }));
    quad.frustumCulled = false;
    screen.add(quad);

    function resize(width, height) {
        const limit = Math.min(1.25, 1536 / width, 960 / height);
        const w = Math.round(width * limit);
        const h = Math.round(height * limit);
        renderer.setSize(w, h, false);
        target.setSize(w, h);
        pixelSize.set(1 / w, 1 / h);
    }

    function render(scene) {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        renderer.render(screen, ortho);
    }

    function readIds() {
        const pixels = new Uint8Array(target.width * target.height * 4);
        renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, pixels);
        const counts = new Uint32Array(256);
        for (let index = 3; index < pixels.length; index += 4) {
            counts[pixels[index]] += 1;
        }
        return Object.fromEntries(Array.from(counts.entries()).filter(([, count]) => count > 0));
    }

    return { resize, render, readIds };
}
