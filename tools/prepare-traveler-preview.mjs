import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

function readGlb(file) {
    const jsonLength = file.readUInt32LE(12);
    if (file.toString('ascii', 0, 4) !== 'glTF' || file.readUInt32LE(4) !== 2 || file.readUInt32LE(8) !== file.length) {
        throw new Error('Expected a complete binary glTF 2.0 file.');
    }
    return {
        model: JSON.parse(file.toString('utf8', 20, 20 + jsonLength)),
        data: file.subarray(28 + jsonLength),
    };
}

function readView(source, index) {
    const view = source.model.bufferViews[index];
    const offset = view.byteOffset ?? 0;
    return source.data.subarray(offset, offset + view.byteLength);
}

function readAccessor(source, index, ArrayType, width) {
    const item = source.model.accessors[index];
    const view = readView(source, item.bufferView);
    return new ArrayType(view.buffer, view.byteOffset + (item.byteOffset ?? 0), item.count * width);
}

function measures(values, width) {
    const min = Array(width).fill(Infinity);
    const max = Array(width).fill(-Infinity);
    for (let i = 0; i < values.length; i += 1) {
        const axis = i % width;
        min[axis] = Math.min(min[axis], values[i]);
        max[axis] = Math.max(max[axis], values[i]);
    }
    return { min, max };
}

function createOutput() {
    const chunks = [];
    const model = {
        asset: { version: '2.0', generator: 'Fuji traveler preview' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [{ primitives: [] }],
        accessors: [],
        bufferViews: [],
        buffers: [],
        images: [],
        materials: [],
        textures: [],
    };
    let byteLength = 0;

    function append(bytes, target) {
        const index = model.bufferViews.length;
        model.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length, target });
        const alignment = (4 - bytes.length % 4) % 4;
        chunks.push(bytes, Buffer.alloc(alignment));
        byteLength += bytes.length + alignment;
        return index;
    }

    function attribute(values, type, width, componentType, target, limits) {
        const bufferView = append(Buffer.from(values.buffer, values.byteOffset, values.byteLength), target);
        const index = model.accessors.length;
        model.accessors.push({ bufferView, componentType, count: values.length / width, type, ...limits });
        return index;
    }

    function serialize() {
        model.buffers.push({ byteLength });
        const json = Buffer.from(JSON.stringify(model));
        const jsonLength = (json.length + 3) & ~3;
        const prefix = Buffer.alloc(28 + jsonLength, 0x20);
        prefix.write('glTF', 0);
        prefix.writeUInt32LE(2, 4);
        prefix.writeUInt32LE(prefix.length + byteLength, 8);
        prefix.writeUInt32LE(jsonLength, 12);
        prefix.write('JSON', 16);
        json.copy(prefix, 20);
        prefix.writeUInt32LE(byteLength, 20 + jsonLength);
        prefix.write('BIN\0', 24 + jsonLength);
        return Buffer.concat([prefix, ...chunks]);
    }

    return { model, append, attribute, serialize };
}

function resizeJpeg(bytes) {
    return execFileSync('python3', ['-c', `
import io
import sys
from PIL import Image

with Image.open(io.BytesIO(sys.stdin.buffer.read())) as source:
    image = source.convert('RGB')
    image.thumbnail((2048, 2048), Image.Resampling.LANCZOS)
    image.save(sys.stdout.buffer, 'JPEG', quality=91, optimize=True)
`], { input: bytes, maxBuffer: 8 * 1024 * 1024 });
}

function copyMaterial(source, output, index) {
    const material = source.model.materials[index];
    const color = material.pbrMetallicRoughness.baseColorTexture;
    const texture = source.model.textures[color.index];
    const image = source.model.images[texture.source];
    const pixels = resizeJpeg(readView(source, image.bufferView));
    const target = output.model.materials.length;
    output.model.images.push({ mimeType: 'image/jpeg', bufferView: output.append(pixels) });
    output.model.textures.push({ source: target });
    output.model.materials.push({
        name: material.name,
        pbrMetallicRoughness: { baseColorTexture: { index: target }, metallicFactor: 0, roughnessFactor: 1 },
    });
    return target;
}

function compact(values, remap, size, width) {
    const result = new Float32Array(size * width);
    for (let i = 0; i < remap.length; i += 1) {
        const next = remap[i];
        if (next === 0xffffffff) {
            continue;
        }
        for (let channel = 0; channel < width; channel += 1) {
            result[next * width + channel] = values[i * width + channel];
        }
    }
    return result;
}

function simplify(source, primitive, output, optimizer, target) {
    const attrs = primitive.attributes;
    const positions = readAccessor(source, attrs.POSITION, Float32Array, 3);
    const normals = readAccessor(source, attrs.NORMAL, Float32Array, 3);
    const uv = readAccessor(source, attrs.TEXCOORD_0, Float32Array, 2);
    const indices = readAccessor(source, primitive.indices, Uint32Array, 1);
    const attributes = new Float32Array(positions.length / 3 * 5);
    for (let vertex = 0; vertex < uv.length / 2; vertex += 1) {
        attributes.set(normals.subarray(vertex * 3, vertex * 3 + 3), vertex * 5);
        attributes.set(uv.subarray(vertex * 2, vertex * 2 + 2), vertex * 5 + 3);
    }
    const [reduced, error] = optimizer.simplifyWithAttributes(
        indices, positions, 3, attributes, 5, [.10, .10, .10, 1.0, 1.0],
        null, Math.min(indices.length, target * 3), .004,
    );
    const [remap, size] = optimizer.compactMesh(reduced);
    if (!size || reduced.length >= indices.length) {
        throw new Error('Simplification returned no useful preview geometry.');
    }
    const outputIndices = size <= 65535 ? new Uint16Array(reduced) : reduced;
    const position = compact(positions, remap, size, 3);
    const packed = {
        POSITION: output.attribute(position, 'VEC3', 3, 5126, 34962, measures(position, 3)),
        NORMAL: output.attribute(compact(normals, remap, size, 3), 'VEC3', 3, 5126, 34962),
        TEXCOORD_0: output.attribute(compact(uv, remap, size, 2), 'VEC2', 2, 5126, 34962),
    };
    if (attrs.COLOR_0 !== undefined) {
        const color = readAccessor(source, attrs.COLOR_0, Float32Array, 3);
        packed.COLOR_0 = output.attribute(compact(color, remap, size, 3), 'VEC3', 3, 5126, 34962);
    }
    const material = copyMaterial(source, output, primitive.material);
    output.model.meshes[0].primitives.push({
        attributes: packed,
        indices: output.attribute(outputIndices, 'SCALAR', 1, size <= 65535 ? 5123 : 5125, 34963),
        material,
        mode: 4,
    });
    console.log(`${indices.length / 3} → ${reduced.length / 3} triangles; ${size} vertices; error ${error.toFixed(5)}`);
}

const [sourcePath, destination, optimizerPath] = process.argv.slice(2);
if (!sourcePath || !destination || !optimizerPath) {
    throw new Error('Usage: node tools/prepare-traveler-preview.mjs SOURCE OUTPUT MESHOPT_SIMPLIFIER');
}
const optimizerModule = await import(pathToFileURL(resolve(optimizerPath)));
const optimizer = optimizerModule.MeshoptSimplifier ?? optimizerModule.default;
await optimizer.ready;
const source = readGlb(await readFile(sourcePath));
const output = createOutput();
const primitives = source.model.meshes[0].primitives;
const budget = primitives.length > 1 ? [44_000, 29_000] : [73_000];
for (const [index, primitive] of primitives.entries()) {
    simplify(source, primitive, output, optimizer, budget[index]);
}
await writeFile(destination, output.serialize());
