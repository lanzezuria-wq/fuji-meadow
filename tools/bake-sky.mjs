import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const output = new URL('../public/sky/', import.meta.url);
const faceSize = 768;
const tau = Math.PI * 2;
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const mix = (a, b, weight) => a + (b - a) * weight;

function smooth(low, high, value) {
  const progress = clamp((value - low) / (high - low));
  return progress * progress * (3 - 2 * progress);
}

function hash(x, y, z) {
  let value = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1597334677);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function noise(x, y, z) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const u = smooth(0, 1, x - i);
  const v = smooth(0, 1, y - j);
  const w = smooth(0, 1, z - k);
  const front = mix(mix(hash(i, j, k), hash(i + 1, j, k), u), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v);
  const back = mix(mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v);
  return mix(front, back, w);
}

function turbulence(x, y, z) {
  const broad = noise(x * 19, y * 19, z * 19) - 0.5;
  const small = noise(x * 53, y * 53, z * 53) - 0.5;
  const fine = noise(x * 119, y * 119, z * 119) - 0.5;
  return 0.38 * broad + 0.15 * small + 0.065 * fine;
}

function randomGenerator(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function cloudLobe(x, y, z, width, height, depth, shade) {
  return {
    x,
    y,
    z,
    shade,
    centerDistance: Math.hypot(x, y, z),
    width,
    height,
    depth,
    invWidth: 1 / width,
    invHeight: 1 / height,
    invDepth: 1 / depth,
    surround: Math.max(width, height, depth) ** 2 * 1.65,
  };
}

// The two main towers frame Fuji. Thinner banks cross the distant horizon.
const cloudAnchors = [
  [-0.92, 0.47, -1.41, 0.33, 0.22, 0.25, -0.03, 6],
  [-0.70, 0.53, -1.46, 0.32, 0.24, 0.24, 0.01, 7],
  [-0.54, 0.46, -1.37, 0.17, 0.12, 0.15, 0.06, 4],
  [-0.59, 0.69, -1.31, 0.22, 0.23, 0.20, 0.01, 5],
  [-1.10, 0.34, -1.50, 0.22, 0.12, 0.18, -0.05, 4],
  [-1.09, 0.76, -1.40, 0.34, 0.29, 0.22, 0.06, 5],
  [-0.83, 0.92, -1.63, 0.39, 0.29, 0.28, 0.12, 5],
  [0.72, 0.58, -1.56, 0.44, 0.26, 0.32, -0.03, 8],
  [0.40, 0.64, -1.59, 0.29, 0.31, 0.25, 0.02, 7],
  [0.46, 0.48, -1.43, 0.18, 0.14, 0.16, 0.09, 4],
  [0.73, 0.36, -1.56, 0.22, 0.11, 0.14, 0.01, 4],
  [0.62, 0.97, -1.66, 0.38, 0.32, 0.30, 0.05, 7],
  [1.12, 0.67, -1.46, 0.38, 0.25, 0.26, 0.02, 5],
  [1.43, 0.92, -1.46, 0.38, 0.34, 0.27, 0.12, 6],
  [0.85, 1.12, -0.92, 0.34, 0.25, 0.23, 0.03, 5],
  [-0.98, 1.37, -0.77, 0.39, 0.30, 0.23, 0.04, 6],
  [-1.87, 0.47, -0.40, 0.47, 0.23, 0.43, -0.07, 6],
  [-1.66, 0.71, 0.86, 0.51, 0.34, 0.46, 0.00, 7],
  [0.86, 0.45, 1.61, 0.62, 0.23, 0.35, -0.05, 7],
  [0.56, 0.73, 1.55, 0.46, 0.29, 0.35, 0.01, 6],
  [1.71, 0.49, 0.62, 0.31, 0.23, 0.41, -0.02, 5],
  [1.62, 0.29, -0.26, 0.25, 0.13, 0.36, 0.00, 4],
  [-0.55, 0.23, -2.09, 0.42, 0.055, 0.13, 0.16, 7],
  [0.81, 0.25, -2.11, 0.60, 0.064, 0.13, 0.12, 7],
  [1.63, 0.31, -2.04, 0.54, 0.071, 0.14, 0.18, 5],
  [-1.75, 0.26, -1.89, 0.48, 0.083, 0.17, 0.11, 5],
  [-1.57, 0.46, 1.83, 0.52, 0.093, 0.22, 0.09, 5],
];

function buildClouds() {
  const random = randomGenerator(956264);
  const lobes = [];

  for (const [x, y, z, width, height, depth, shade, count] of cloudAnchors) {
    lobes.push(cloudLobe(x, y, z, width, height, depth, shade));

    for (let index = 0; index < count; index++) {
      const angle = random() * tau;
      const size = mix(0.22, 0.58, random());
      const edge = mix(0.63, 1.00, random());
      const offsetX = Math.cos(angle) * width * edge;
      const offsetY = Math.sin(angle) * height * edge;
      const offsetZ = (random() - 0.50) * depth;
      const puffShade = shade + offsetY / height * 0.075;
      lobes.push(cloudLobe(x + offsetX, y + offsetY, z + offsetZ, width * size, height * size, depth * size, puffShade));
    }
  }

  return lobes.sort((a, b) => a.centerDistance - b.centerDistance);
}

function surfaceOnLobe(lobe, x, y, z, outputSample) {
  const rayCenter = lobe.x * x + lobe.y * y + lobe.z * z;
  const miss = lobe.centerDistance ** 2 - rayCenter ** 2;

  if (rayCenter < 0 || miss > lobe.surround) {
    return;
  }

  const dx = x * lobe.invWidth;
  const dy = y * lobe.invHeight;
  const dz = z * lobe.invDepth;
  const cx = lobe.x * lobe.invWidth;
  const cy = lobe.y * lobe.invHeight;
  const cz = lobe.z * lobe.invDepth;
  const norm = dx * dx + dy * dy + dz * dz;
  const middle = (dx * cx + dy * cy + dz * cz) / norm;
  const nearX = dx * middle - cx;
  const nearY = dy * middle - cy;
  const nearZ = dz * middle - cz;
  const distance = nearX * nearX + nearY * nearY + nearZ * nearZ;

  if (distance > 1.48 || middle < 0) {
    return;
  }

  const perturbation = turbulence(x * middle, y * middle, z * middle);
  const volume = 1 + perturbation - distance;

  if (volume < -0.025) {
    return;
  }

  const entry = middle - Math.sqrt(Math.max(0, volume) / norm);
  const coverage = smooth(-0.025, 0.025, volume);
  const normalX = dx * entry - cx;
  const normalY = dy * entry - cy;
  const normalZ = dz * entry - cz;
  const texture = turbulence(x * entry + 2.4, y * entry, z * entry);
  const rim = smooth(0.40, 0.95, -normalX) * smooth(-0.41, 0.42, normalY);
  const tone = 0.62 + normalY * 0.32 - normalX * 0.09 + normalZ * 0.035 + lobe.shade + texture * 0.38 + 0.13 * rim;
  const light = clamp(0.50 - normalX * 0.30 + normalY * 0.15);

  if (entry < outputSample.depth - 0.035) {
    const previousCoverage = outputSample.coverage;
    outputSample.depth = entry;
    outputSample.coverage = Math.max(previousCoverage, coverage);
    outputSample.tone = mix(outputSample.tone, tone, Math.max(coverage, 1 - previousCoverage));
    outputSample.light = mix(outputSample.light, light, Math.max(coverage, 1 - previousCoverage));
  } else if (entry < outputSample.depth + 0.075) {
    const blend = (1 - smooth(0, 0.075, entry - outputSample.depth)) * coverage * 0.35;
    outputSample.coverage = Math.max(outputSample.coverage, coverage);
    outputSample.tone = mix(outputSample.tone, tone, blend);
    outputSample.light = mix(outputSample.light, light, blend);
  }
}

const faces = {
  px: (u, v) => [1, -v, -u],
  nx: (u, v) => [-1, -v, u],
  py: (u, v) => [u, 1, v],
  ny: (u, v) => [u, -1, -v],
  pz: (u, v) => [u, -v, 1],
  nz: (u, v) => [-u, -v, -1],
};

function cloudBand(tone) {
  if (tone < 0.31) {
    return 0;
  }

  if (tone < 0.45) {
    return 85;
  }

  if (tone < 0.61) {
    return 170;
  }

  return 255;
}

function paintFace(project, lobes) {
  const pixels = Buffer.alloc(faceSize * faceSize * 3);
  const sample = { depth: 0, tone: 0, light: 0, coverage: 0 };

  for (let row = 0; row < faceSize; row++) {
    const v = 2 * (row + 0.5) / faceSize - 1;

    for (let column = 0; column < faceSize; column++) {
      const u = 2 * (column + 0.5) / faceSize - 1;
      const [sx, sy, sz] = project(u, v);
      const rayLength = Math.hypot(sx, sy, sz);
      sample.depth = Infinity;
      sample.coverage = 0;
      sample.tone = 0;
      sample.light = 0;

      for (const lobe of lobes) {
        surfaceOnLobe(lobe, sx / rayLength, sy / rayLength, sz / rayLength, sample);
      }

      const index = (row * faceSize + column) * 3;
      pixels[index] = Math.round(sample.coverage * 255);
      pixels[index + 1] = cloudBand(sample.tone);
      pixels[index + 2] = Math.round(sample.light * 255 * sample.coverage);
    }
  }

  return pixels;
}

function crc32(bytes) {
  let crc = 0xffffffff;

  for (const byte of bytes) {
    crc ^= byte;

    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(name, content) {
  const kind = Buffer.from(name, 'ascii');
  const chunk = Buffer.alloc(content.length + 12);
  chunk.writeUInt32BE(content.length);
  kind.copy(chunk, 4);
  content.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}

function writePng(name, pixels, width, height, channels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = channels === 4 ? 6 : 2;
  const lineSize = width * channels;
  const scanlines = Buffer.alloc((lineSize + 1) * height);

  for (let row = 0; row < height; row++) {
    const start = row * lineSize;
    pixels.copy(scanlines, row * (lineSize + 1) + 1, start, start + lineSize);
  }

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const chunks = [
    signature,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(scanlines, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ];
  writeFileSync(new URL(name, output), Buffer.concat(chunks));
}

const fujiSilhouette = [
  [-699, 15], [-583, 41], [-475, 63], [-384, 83], [-295, 105],
  [-227, 134], [-169, 163], [-129, 191], [-89, 217], [-49, 237],
  [-26, 242], [-3, 238], [13, 243], [35, 236], [56, 221],
  [91, 202], [130, 174], [188, 147], [277, 115], [372, 85],
  [479, 66], [583, 53], [693, 28],
];

function profileHeight(points, x) {
  for (let index = 1; index < points.length; index++) {
    const [previousX, previousY] = points[index - 1];
    const [nextX, nextY] = points[index];

    if (x <= nextX) {
      return mix(previousY, nextY, (x - previousX) / (nextX - previousX));
    }
  }

  return points[points.length - 1][1];
}

function bakeFujiRidge() {
  const ridge = [];
  const pointCount = 154;
  const profileLength = fujiSilhouette.at(-1)[0] - fujiSilhouette[0][0];

  for (let index = 0; index <= pointCount; index++) {
    const x = fujiSilhouette[0][0] + index / pointCount * profileLength;
    const y = profileHeight(fujiSilhouette, x);
    const jagged = (noise(x * 0.11, 9.4, 0) - 0.5) * 8;
    const summit = smooth(150, 230, y);
    const z = -930 + 42 * (1 - summit) + Math.sin(x * 0.023) * 9;
    const bend = 78 + Math.sin(x * 0.025) * 39;
    ridge.push([Math.round(x - 205), Math.round(y * 1.13 + jagged), Math.round(z), Math.round(bend)]);
  }

  return ridge;
}

function hill(angle, center, width, height) {
  const offset = Math.atan2(Math.sin(angle - center), Math.cos(angle - center));
  return height * Math.exp(-((offset / width) ** 2));
}

function bakeAlpineRidge(radius, seed, pointCount, height, peaks) {
  const ridge = [];

  for (let index = 0; index <= pointCount; index++) {
    const angle = index / pointCount * tau;
    const s = Math.sin(angle);
    const c = Math.cos(angle);
    const base = noise(5 * s, 5 * c, seed);
    const rubble = noise(36 * s, 36 * c, seed);
    const wave = Math.sin(angle * 7 + seed);
    let elevation = height * (0.35 + 0.36 * base + 0.035 * wave + 0.11 * rubble);

    for (const [center, width, rise] of peaks) {
      elevation += hill(angle, center, width, rise);
    }

    const distance = radius * (1 + (base - 0.5) * 0.16 + wave * 0.032);
    const bend = Math.round(radius * (0.07 + 0.13 * rubble));
    ridge.push([Math.round(s * distance), Math.round(elevation), Math.round(-c * distance), bend]);
  }

  return ridge;
}

const mountainRows = [0, 0.09, 0.22, 0.36, 0.46, 0.53, 0.59, 0.65, 0.71, 0.77, 0.83, 0.90, 0.96, 1];
const mountainBase = -16;

function encodeMask(light, exposure, mist, snow) {
  const digits = [light, exposure, mist, snow].map((value) => Math.round(clamp(value) * 255));
  return (((digits[0] * 256 + digits[1]) * 256 + digits[2]) * 256 + digits[3]) >>> 0;
}

function fujiSnow(x, y, ravine, shape, brush) {
  // Meltwater channels fan out under the summit and carry snow below the main edge.
  const turn = noise(ravine * 5.4, y * 0.024, 17) - 0.5;
  const channels = smooth(0.37, 0.94, Math.cos(ravine * 18.0 + turn * 1.7));
  const branches = smooth(0.31, 0.88, Math.cos(ravine * 38.0 + shape * 1.6 + y * 0.039));
  const windEdge = noise(x * 0.033, y * 0.068, 27) - 0.5;
  const channelDepth = mix(27, 47, noise(ravine * 3.7, 15.4, 44));
  const snowLine = 174 + 33 * (shape - 0.5) + 22 * windEdge - channelDepth * channels - 17 * branches;
  const cover = smooth(snowLine - 6, snowLine + 4, y);
  const flecks = smooth(0.62, 0.88, branches * 0.47 + brush * 0.53);
  const fringe = flecks * smooth(snowLine - 18, snowLine - 3, y) * 0.31;
  const rockSpines = smooth(0.41, 0.74, brush * 0.69 + (1 - channels) * 0.31);
  const crest = smooth(177, 247, y);
  return clamp(cover + fringe) * (1 - rockSpines * (1 - crest) * 0.34);
}

function sampleMountain(x, y, z, rock, baseMist, seed) {
  const shape = noise(x * 0.021, y * 0.040, z * 0.013 + seed);
  const brush = noise(x * 0.090 + y * 0.046, y * 0.132 + x * 0.03, seed);
  const ravine = Math.atan2(x + 208, 332 - y);
  const forestGully = Math.sin(x * 0.058 + z * 0.017 + shape * 2.2);
  const stoneGully = Math.sin(21 * ravine + shape * 1.5);
  const gully = mix(forestGully, stoneGully, rock);
  const branch = Math.cos(x * 0.040 - y * 0.050 + shape * 1.75);
  const faceOfFuji = rock * smooth(-211, -148, x + 0.14 * (y - 240));
  const light = 0.22 + 0.45 * shape + 0.23 * brush + 0.11 * gully + 0.06 * branch - 0.12 * faceOfFuji;
  const exposure = 0.46 + 0.24 * gully + 0.15 * branch + 0.22 * (shape - 0.5) + 0.09 * faceOfFuji;
  const mist = baseMist + 0.23 * (1 - smooth(0, 105, y)) + 0.07 * (0.5 - shape);
  const snow = rock ? fujiSnow(x, y, ravine, shape, brush) : 0;
  return [light, exposure, mist, snow];
}

function sampleRidge(column, neighbor, across, height, rock, mist, seed) {
  const x = mix(column[0], neighbor[0], across);
  const elevation = mix(column[1], neighbor[1], across);
  const y = mix(mountainBase, elevation, height);
  const z = mix(column[2], neighbor[2], across);
  return sampleMountain(x, y, z, rock, mist, seed);
}

function writeMountainSurface(name, ridge, rock, mist, seed) {
  const width = 1024;
  const height = rock ? 512 : 256;
  const channels = 3;
  const pixels = Buffer.alloc(width * height * channels);

  for (let column = 0; column < width; column++) {
    const position = (column + 0.5) / width * (ridge.length - 1);
    const left = Math.floor(position);
    const across = position - left;

    for (let row = 0; row < height; row++) {
      const altitude = 1 - (row + 0.5) / height;
      const [light, exposure, , snow] = sampleRidge(ridge[left], ridge[left + 1], across, altitude, rock, mist, seed);
      const index = (row * width + column) * channels;
      pixels[index] = Math.round(clamp(light) * 255);
      pixels[index + 1] = Math.round(clamp(exposure) * 255);
      pixels[index + 2] = Math.round(clamp(snow) * 255);
    }
  }

  writePng(name, pixels, width, height, channels);
}

function bakeMountain(name, surface, ridge, rock, vegetation, mist, seed) {
  const masks = [];

  for (let column = 0; column < ridge.length - 1; column++) {
    for (let row = 0; row < mountainRows.length - 1; row++) {
      const lower = mix(mountainRows[row], mountainRows[row + 1], 0.29);
      const upper = mix(mountainRows[row], mountainRows[row + 1], 0.72);
      masks.push(encodeMask(...sampleRidge(ridge[column], ridge[column + 1], 0.29, lower, rock, mist, seed)));
      masks.push(encodeMask(...sampleRidge(ridge[column], ridge[column + 1], 0.72, upper, rock, mist, seed)));
    }
  }

  writeMountainSurface(surface, ridge, rock, mist, seed);
  return { name, surface, ridge, rock, vegetation, masks };
}

function bakeMountains() {
  const rearPeaks = [
    [-0.95, 0.22, 50], [-0.50, 0.24, 59], [-0.24, 0.11, 22], [0.14, 0.37, 21],
    [0.60, 0.37, 49], [1.14, 0.24, 45], [2.02, 0.39, 44], [3.16, 0.21, 22], [-2.12, 0.46, 34],
  ];
  const frontPeaks = [
    [-0.72, 0.39, 18], [-0.32, 0.16, 22], [0.26, 0.38, 13],
    [0.85, 0.22, 21], [1.34, 0.17, 13], [2.13, 0.57, 27], [-1.79, 0.35, 26], [-2.93, 0.34, 17],
  ];
  const rearRidge = bakeAlpineRidge(560, 19, 260, 47, rearPeaks);
  const frontRidge = bakeAlpineRidge(330, 36, 226, 21, frontPeaks);
  const layers = [
    bakeMountain('Fuji snowcap', 'fuji-surface.png', bakeFujiRidge(), 1, 0, 0.20, 14),
    bakeMountain('Rear alpine ridge', 'rear-ridge-surface.png', rearRidge, 0, 0.46, 0.39, 19),
    bakeMountain('Meadow foothills', 'front-ridge-surface.png', frontRidge, 0, 0.73, 0.30, 36),
  ];
  const data = { baseHeight: mountainBase, mountainRows, layers };
  writeFileSync(new URL('mountains.json', output), JSON.stringify(data) + '\n');
}

mkdirSync(output, { recursive: true });
const clouds = buildClouds();

for (const [name, project] of Object.entries(faces)) {
  writePng(name + '.png', paintFace(project, clouds), faceSize, faceSize, 3);
  console.log('Wrote cube face', name);
}

bakeMountains();
console.log('Wrote mountain elevations and face masks');
