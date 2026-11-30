import { Float32BufferAttribute, Matrix4, Vector4 } from 'three';

const inverseHips = new Matrix4();

export function classifySkirtSurface(geometry, texture) {
    const { image, flipY } = texture;
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const positions = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    const surface = new Float32Array(positions.count);
    for (let vertex = 0; vertex < positions.count; vertex += 1) {
        const y = positions.getY(vertex);
        if (y >= .554 || Math.abs(positions.getX(vertex)) >= .155) {
            continue;
        }
        if (y < .399) {
            surface[vertex] = 1;
            continue;
        }
        const u = uv.getX(vertex);
        const v = uv.getY(vertex);
        const column = Math.round(Math.max(0, Math.min(1, u)) * (canvas.width - 1));
        const row = Math.round(Math.max(0, Math.min(1, flipY ? 1 - v : v)) * (canvas.height - 1));
        const pixel = (row * canvas.width + column) * 4;
        const red = data[pixel];
        const green = data[pixel + 1];
        const blue = data[pixel + 2];
        // In this band the approved albedo atlases distinguish bare legs from denim and brown fabric.
        const skin = red >= 191 && red - green >= 24 && green - blue >= 21;
        surface[vertex] = skin ? 1 : -1;
    }
    geometry.setAttribute('skirtSurface', new Float32BufferAttribute(surface, 1));
}

export function createSkirtCoverage() {
    return {
        skirtPlane: { value: new Vector4(0, 1, 0, 0) },
        skirtCoverage: { value: 0 },
    };
}

export function updateSkirtCoverage(rig, active) {
    const { skirtPlane, skirtCoverage } = rig.coverage;
    skirtCoverage.value = Number(active);
    if (!active) {
        return;
    }
    rig.hips.bone.updateMatrix();
    inverseHips.copy(rig.hips.bone.matrix).invert();
    const elements = inverseHips.elements;
    skirtPlane.value.set(elements[1], elements[5], elements[9], elements[13] + rig.hips.point.y - .416);
}
