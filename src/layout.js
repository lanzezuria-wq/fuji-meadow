import { riverAt, riverSurfaceAt, RIVER_TO, LAKE_LEVEL } from './river-layout.js';
import { villageGroundAmount } from './props-plan.js';
import { trailSection, trailWidth } from './alpine-route.js';

const LIMITS = {
    minX: -270,
    maxX: 225,
    minZ: -845.5,
    maxZ: 65,
    cell: 1.5,
};

export const WALK_BOUNDS = { minX: -145, maxX: 145, minZ: -216, maxZ: 49 };
export const VALLEY_BOUNDS = { minX: -850, maxX: 850, minZ: -1050, maxZ: 500, cell: 28 };

const POND = {
    x: 23,
    z: -43,
    rx: 19,
    rz: 13,
    level: LAKE_LEVEL,
};

export function smoothstep(low, high, value) {
    const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
}

export function hash(x, z) {
    let seed = Math.imul(x, 0x1f123bb5) ^ Math.imul(z, 0x5f356495);
    seed = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
    return ((seed ^ (seed >>> 16)) >>> 0) / 4294967296;
}

function noise(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const u = smoothstep(0, 1, x - ix);
    const v = smoothstep(0, 1, z - iz);
    const left = hash(ix, iz) * (1 - u) + hash(ix + 1, iz) * u;
    const right = hash(ix, iz + 1) * (1 - u) + hash(ix + 1, iz + 1) * u;
    return left * (1 - v) + right * v;
}

function hills(x, z) {
    const broad = noise(x * 0.017, z * 0.017) * 1.40;
    const near = noise(x * 0.039 + 17, z * 0.039) * 0.59;
    const small = noise(x * 0.078, z * 0.078 + 11) * 0.19;
    return broad + near + small;
}

function mound(x, z, cx, cz, sx, sz, rise) {
    const u = (x - cx) / sx;
    const v = (z - cz) / sz;
    return rise * Math.exp(-u * u - v * v);
}

export function pathCenter(z) {
    const distance = -z;
    return -0.37 * distance + 7.2 * Math.sin(distance * 0.083) + 2.9 * Math.sin(distance * 0.031);
}

export function pathAmount(x, z) {
    const width = 0.83 + 0.20 * Math.sin(z * 0.17 + 0.5);
    const distance = Math.abs(x - pathCenter(z));
    const ends = smoothstep(-162, -141, z) * (1 - smoothstep(26, 59, z));
    const meadowPath = (1 - smoothstep(width * 0.56, width * 1.58, distance)) * ends;
    let mountainPath = 0;
    if (z <= -33 && z >= -740) {
        const trail = trailSection(z);
        const offset = Math.hypot((x - trail.x) * trail.across, z - trail.z);
        const width = trailWidth(z);
        mountainPath = 1 - smoothstep(width * 0.72, width + 0.45, offset);
    }
    return Math.max(meadowPath, mountainPath, villageGroundAmount(x, z));
}

function alpineGrade(x, z, valley, trail) {
    if (z > -42) {
        return valley;
    }
    const north = Math.max(0, -z - 220);
    const spine = -39 - 0.32 * north;
    const uphill = spine - x;
    const rise = Math.min(115, north * 0.197);
    const ridge = Math.exp(-((x - spine + 24) ** 2) / (244 * 244));
    const rock = hills(x + 52, z) - 1.04;
    const gully = Math.sin(x * 0.048 + z * 0.023 + 1.9 * Math.sin(z * 0.019));
    const shoulder = rise * ridge + 7 + Math.max(-25, Math.min(34, uphill * 0.36))
        + rock * 7.5 + gully * 4.5;
    const alpine = smoothstep(0, 125, north);
    const natural = valley + (shoulder - valley) * alpine;
    const across = (x - trail.x) * trail.across;
    const distance = Math.hypot(across, z - trail.z);
    const bench = 1 - smoothstep(2.9, 11 + 22 * alpine, distance);
    const start = smoothstep(42, 58, -z);
    const crown = Math.min(6, Math.abs(across)) * 0.024;
    const carved = trail.y - crown + Math.min(17, Math.max(-17, -across)) * 0.023;
    const overlook = mound(x, z, -182, -736, 16, 16, 2.7);
    return natural + (carved - natural) * bench * start + overlook;
}

function snowDeposit(x, z, y) {
    if (z > -485 || y < 66) {
        return 0;
    }
    const drift = 0.49 * Math.sin(x * 0.124 + z * 0.079 + 1.45 * Math.sin(z * 0.069));
    const ripples = 0.22 * Math.sin(z * 0.157 - x * 0.137);
    const grain = noise(x * 0.28, z * 0.28) * 0.25;
    const line = (y - 85) / 35 + drift + ripples + grain - 0.16;
    return smoothstep(0.20, 0.58, line);
}

function grade(x, z, section, trail) {
    let y = 1.30 + hills(x, z);
    y += mound(x, z, 0, 9, 47, 30, 3.25);
    y += mound(x, z, -38, -19, 19, 31, 2.80);
    y += mound(x, z, -69, -99, 43, 44, 7.90);
    y += mound(x, z, 56, -107, 40, 37, 8.50);
    y += mound(x, z, -22, -177, 49, 46, 6.70);
    y += mound(x, z, 110, -191, 58, 65, 14.80);
    y += mound(x, z, -138, -212, 66, 68, 23.60);
    y += mound(x, z, 32, -303, 97, 52, 26.50);
    y = alpineGrade(x, z, y, trail);
    const shore = Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);
    const bank = smoothstep(0.88, 1.30, shore);
    y = (POND.level - 1.09) * (1 - bank) + y * bank;
    const shoreX = x - 7;
    const shoreZ = z + 34;
    const across = shoreX * .69 - shoreZ * .724;
    const along = shoreX * .724 + shoreZ * .69;
    const shelf = (1 - smoothstep(4.6, 10.0, Math.abs(along)))
        * smoothstep(-6.5, -2.3, across) * (1 - smoothstep(3.1, 7.2, across));
    if (shelf > 0) {
        const gravel = .022 * Math.sin(along * 1.12 + across * .61);
        const shelfHeight = POND.level - .11 - across * .047 + along * along * .0017 + gravel;
        y += (shelfHeight - y) * shelf;
    }
    if (z < -32 && z > -62) {
        const bankEntry = smoothstep(32, 37, -z) * (1 - smoothstep(50, 62, -z));
        const offset = Math.abs(x - trail.x) * trail.across;
        const tread = trail.y - .10 - .026 * Math.min(offset, 3);
        y += (tread - y) * bankEntry * (1 - smoothstep(1.65, 3.6, offset));
    }
    if (section) {
        const distance = Math.abs(x - section.x) / section.halfWidth;
        const shoulder = (1 - smoothstep(.96, 2.85, distance)) * .65;
        y += (Math.min(y, section.level + .54) - y) * shoulder;
        const channel = 1 - smoothstep(.72, 1.52, distance);
        const depth = .86 * smoothstep(0, 12, z - RIVER_TO) + .25;
        y += (Math.min(y, section.level - depth) - y) * channel;
    }
    return y;
}

export function createLayout() {
    const { minX, maxX, minZ, maxZ, cell } = LIMITS;
    const columns = Math.round((maxX - minX) / cell) + 1;
    const rows = Math.round((maxZ - minZ) / cell) + 1;
    const heights = new Float32Array(columns * rows);
    const snow = new Float32Array(columns * rows);
    for (let zi = 0; zi < rows; zi += 1) {
        const z = minZ + zi * cell;
        const section = riverAt(z);
        const trail = trailSection(z);
        for (let xi = 0; xi < columns; xi += 1) {
            const x = minX + xi * cell;
            const index = zi * columns + xi;
            heights[index] = grade(x, z, section, trail);
            snow[index] = snowDeposit(x, z, heights[index]);
        }
    }

    function interpolate(values, x, z) {
        const px = Math.min(columns - 1, Math.max(0, (x - minX) / cell));
        const pz = Math.min(rows - 1, Math.max(0, (z - minZ) / cell));
        const xi = Math.min(columns - 2, Math.floor(px));
        const zi = Math.min(rows - 2, Math.floor(pz));
        const u = px - xi;
        const v = pz - zi;
        const i = zi * columns + xi;
        const a = values[i];
        const b = values[i + 1];
        const c = values[i + columns];
        const d = values[i + columns + 1];
        if (u + v <= 1) {
            return a + u * (b - a) + v * (c - a);
        }
        return d + (1 - u) * (c - d) + (1 - v) * (b - d);
    }

    function heightAt(x, z) {
        return interpolate(heights, x, z);
    }

    function snowAt(x, z) {
        return interpolate(snow, x, z);
    }

    function isSnow(x, z) {
        return snowAt(x, z) >= 0.55;
    }

    function flightHeightAt(x, z) {
        const edgeX = Math.max(minX, Math.min(x, maxX));
        const edgeZ = Math.max(minZ, Math.min(z, maxZ));
        const edgeHeight = heightAt(edgeX, edgeZ);
        const distance = Math.hypot(x - edgeX, z - edgeZ);
        if (distance === 0) {
            return edgeHeight;
        }
        const blend = smoothstep(0, 124, distance);
        let y = hills(x, z) * 4.8;
        y += mound(x, z, -226, -508, 131, 85, 54);
        y += mound(x, z, 230, -524, 176, 91, 47);
        y += mound(x, z, -191, -790, 235, 140, 49);
        y += mound(x, z, 575, -370, 281, 236, 57);
        y += mound(x, z, -583, -355, 254, 219, 61);
        y += mound(x, z, -210, 252, 185, 97, 61);
        y += mound(x, z, 193, 306, 157, 102, 70);
        y += mound(x, z, -39, 447, 167, 70, 58);
        return edgeHeight * (1 - blend) + blend * y;
    }

    function waterSurfaceAt(x, z) {
        return Math.max(POND.level, riverSurfaceAt(x, z));
    }

    function isWater(x, z, ground = heightAt(x, z)) {
        return ground < waterSurfaceAt(x, z) + .025;
    }

    return {
        limits: LIMITS, columns, rows, heights, heightAt, flightHeightAt, pathAmount, snowAt, isSnow,
        pond: POND, waterLevel: POND.level, riverAt, waterSurfaceAt, isWater,
    };
}
