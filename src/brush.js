import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from 'three';
import { hash } from './layout.js';

export function createBrush() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const brush = canvas.getContext('2d');
    brush.fillStyle = '#828282';
    brush.fillRect(0, 0, size, size);

    const scales = [
        { count: 35, width: 92, height: 21, alpha: 0.29 },
        { count: 112, width: 37, height: 10, alpha: 0.23 },
        { count: 210, width: 17, height: 4, alpha: 0.13 },
    ];
    for (const [layer, scale] of scales.entries()) {
        paintEllipses(brush, size, layer, scale);
    }

    const texture = new CanvasTexture(canvas);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = 4;
    return texture;
}

function paintEllipses(context, size, layer, scale) {
    for (let i = 0; i < scale.count; i += 1) {
        const index = i + 391 * layer;
        const x = hash(index, 7) * size;
        const y = hash(index, 11) * size;
        const width = scale.width * (0.43 + hash(index, 23));
        const height = scale.height * (0.55 + hash(index, 39));
        const angle = -0.56 + hash(index, 53) * 0.82;
        const ink = Math.round(50 + hash(index, 71) * 188);
        context.fillStyle = `rgba(${ink},${ink},${ink},${scale.alpha})`;
        for (const dx of [-size, 0, size]) {
            for (const dy of [-size, 0, size]) {
                context.beginPath();
                context.ellipse(x + dx, y + dy, width, height, angle, 0, Math.PI * 2);
                context.fill();
            }
        }
    }
}
