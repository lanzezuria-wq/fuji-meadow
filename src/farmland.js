import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, Vector4 } from 'three';
import { hash, smoothstep } from './layout.js';
import { villageGroundAmount } from './props-plan.js';
import { riverAt } from './river-layout.js';

const fieldBounds = [-184, -262, 380, 217];
const size = 768;
const plots = [
    [-132, -163, 36, 22, -.19, .66], [-97, -152, 27, 18, -.26, .18], [-142, -134, 40, 23, -.29, .33],
    [-117, -115, 35, 16, -.39, .49], [-104, -91, 32, 20, -.48, .76], [-127, -72, 38, 13, -.39, .28],
    [-71, -86, 25, 19, -.31, .55], [-61, -67, 19, 13, -.35, .27], [-41, -73, 21, 19, -.14, .68],
    [-34, -171, 27, 19, .22, .61], [-9, -152, 22, 17, .31, .25], [6, -135, 28, 16, -.08, .72],
    [-6, -124, 18, 13, .09, .51], [-4, -109, 19, 12, .18, .29], [-12, -88, 24, 19, -.23, .72],
    [-31, -196, 40, 20, .06, .37], [-61, -178, 25, 17, .25, .62], [-96, -179, 27, 16, .10, .45],
    [46, -156, 35, 18, .17, .65], [40, -176, 37, 20, -.06, .41], [57, -197, 24, 17, -.29, .71],
    [109, -107, 30, 20, .34, .73], [105, -82, 31, 16, .53, .57], [82, -70, 25, 13, .31, .26],
    [81, -118, 24, 20, -.19, .39], [126, -133, 31, 17, .20, .52], [121, -158, 26, 24, -.15, .73],
    [151, -182, 32, 23, -.25, .58], [132, -197, 30, 15, -.28, .22], [160, -139, 31, 18, .15, .39],
    [21, -211, 35, 18, .42, .48], [16, -182, 24, 16, .25, .32], [41, -219, 28, 17, .31, .65],
    [48, -105, 18, 10, .12, .76], [-49, -89, 17, 12, -.35, .75], [98, -65, 24, 11, .34, .80],
    [33, -182, 15, 13, .16, .76], [-111, -202, 33, 17, .10, .33], [134, -81, 35, 17, .22, .64],
];

function drawPlots(context) {
    for (const [index, plot] of plots.entries()) {
        const [x, z, width, depth, angle, hue] = plot;
        const w = width / 2;
        const h = depth / 2;
        const uneven = hash(index + 7, 41) * .34;
        context.save();
        context.translate(x, z);
        context.rotate(angle);
        context.fillStyle = `rgb(248,${Math.round(hue * 255)},${Math.round((angle + .62) / 1.24 * 255)})`;
        context.beginPath();
        context.moveTo(-w, -h * .73);
        context.quadraticCurveTo(-w * .92, -h, w * .48, -h * (1 - uneven));
        context.lineTo(w * .91, -h * .41);
        context.quadraticCurveTo(w * 1.06, h * .18, w * .73, h * .84);
        context.lineTo(-w * .57, h * .87);
        context.quadraticCurveTo(-w * 1.01, h * .59, -w, -h * .73);
        context.fill();
        context.restore();
    }
}

function blendFill(canvas) {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const [ox, oz, width, depth] = fieldBounds;
    context.fillStyle = '#000';
    context.fillRect(0, 0, size, size);
    context.setTransform(size / width, 0, 0, size / depth, -ox * size / width, -oz * size / depth);
    drawPlots(context);
    context.resetTransform();
    const image = context.getImageData(0, 0, size, size);
    for (let row = 0; row < size; row += 1) {
        const z = oz + (row + .5) * depth / size;
        const section = riverAt(z);
        for (let column = 0; column < size; column += 1) {
            const x = ox + (column + .5) * width / size;
            const world = (row * size + column) * 4;
            const yard = villageGroundAmount(x, z);
            if (section) {
                const shore = Math.abs(x - section.x) / section.halfWidth;
                if (shore < 1.87) {
                    const gravel = smoothstep(.72, .93, shore) * (1 - smoothstep(1.08, 1.55, shore));
                    image.data[world] = 0;
                    image.data[world + 1] = Math.round(gravel * 255);
                    image.data[world + 2] = 255;
                }
            }
            image.data[world + 3] = Math.round(255 * yard);
        }
    }
    return new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength);
}

export function createFarmland() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const texture = new DataTexture(blendFill(canvas), size, size, RGBAFormat);
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    texture.anisotropy = 4;
    return { texture, bounds: new Vector4(...fieldBounds) };
}

export const farmlandShader = /* glsl */ `
    uniform sampler2D farmSurface;
    uniform vec4 farmBounds;

    vec4 farmAt(vec2 world) {
        vec2 uv = (world - farmBounds.xy) / farmBounds.zw;
        if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
            return vec4(0.0);
        }
        return texture2D(farmSurface, uv);
    }

    vec3 applyFarmland(vec3 field, vec2 p, vec4 crop, vec3 sunlit, vec3 shade) {
        float rotation = crop.b * 1.24 - .62;
        float lanes = dot(p, vec2(sin(rotation), cos(rotation)));
        float phase = lanes * 3.4 + sin(p.x * .27) * .36;
        float furrows = sin(phase) * (1.0 - smoothstep(.48, 1.56, fwidth(phase)));
        float warmth = smoothstep(.39, .81, crop.g);
        vec3 pasture = mix(shade, sunlit, .49 + .23 * crop.g);
        vec3 hay = sunlit * vec3(1.57, 1.02, .58);
        vec3 soil = mix(pasture, hay, warmth);
        float rows = .15 * furrows + .055 * sin(phase * .24 + .5);
        soil *= 1.0 + rows;
        return mix(field, soil, crop.r * .88);
    }
`;
