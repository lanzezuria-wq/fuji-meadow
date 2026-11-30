// Elevations and stations from the approved shore-to-snowline profile, in metres.
export const ROUTE_POINTS = [
    [7, -34, 1.34],
    [0, -47, 3.2],
    [-27.032226586379064, -66, 5],
    [-28, -95, 6],
    [-22, -129, 7.5],
    [-29, -200, 11],
    [-38, -250, 15],
    [-75, -330, 29],
    [-94, -408, 43],
    [-135, -500, 59],
    [-135, -558, 69],
    [-84, -604, 81],
    [-131, -635, 90],
    [-164, -690, 101],
    [-188, -735, 110],
].map(([x, z, y]) => ({ x, z, y }));

export const ROUTE_STATIONS = [0, 3, 6, 10, 14];

function slope(a, b) {
    return (b.x - a.x) / (b.z - a.z);
}

function tangentAt(index) {
    const here = ROUTE_POINTS[index];
    const before = ROUTE_POINTS[index - 1];
    const after = ROUTE_POINTS[index + 1];
    if (!before) {
        return slope(here, after);
    }
    if (!after) {
        return slope(before, here);
    }
    return (slope(before, here) + slope(here, after)) * 0.5;
}

// Keep each survey peg, rounding only the six metres immediately around a turn.
function surveySection(a, b, index, t) {
    const z = a.z + (b.z - a.z) * t;
    const lineSlope = slope(a, b);
    const first = Math.max(0, 1 - (a.z - z) / 6);
    const last = Math.max(0, 1 - (z - b.z) / 6);
    const bendIn = (z - a.z) * (tangentAt(index) - lineSlope) * first * first;
    const bendOut = (z - b.z) * (tangentAt(index + 1) - lineSlope) * last * last;
    const x = a.x + (b.x - a.x) * t + bendIn + bendOut;
    return { x, z, y: a.y + (b.y - a.y) * t };
}

const samples = [];
for (let index = 0; index < ROUTE_POINTS.length - 1; index += 1) {
    const a = ROUTE_POINTS[index];
    const b = ROUTE_POINTS[index + 1];
    const steps = Math.ceil((a.z - b.z) / 2);
    for (let step = 0; step < steps; step += 1) {
        samples.push(surveySection(a, b, index, step / steps));
    }
}
samples.push(ROUTE_POINTS.at(-1));

let routeLength = 0;
const segments = samples.slice(1).map((end, index) => {
    const start = samples[index];
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const length = Math.hypot(dx, dz);
    const along = routeLength;
    routeLength += length;
    return { start, end, dx, dz, length, along };
});
export const ROUTE_LENGTH = routeLength;

export function trailSection(z) {
    let left = 0;
    let right = segments.length - 1;
    while (left < right) {
        const mid = (left + right) >>> 1;
        if (segments[mid].end.z > z) {
            left = mid + 1;
        } else {
            right = mid;
        }
    }
    const { start, end, dx, dz, length } = segments[left];
    const t = Math.max(0, Math.min(1, (z - start.z) / dz));
    return {
        x: start.x + dx * t,
        y: start.y + (end.y - start.y) * t,
        z: start.z + dz * t,
        across: -dz / length,
    };
}

export function nearestTrail(x, z) {
    const firstGuess = trailSection(z);
    let bestSquared = (firstGuess.x - x) ** 2 + (firstGuess.z - z) ** 2 + 1e-6;
    let matched;
    let fraction = 0;
    for (const segment of segments) {
        const { start, dx, dz, end, length } = segment;
        const zGap = Math.max(0, end.z - z, z - start.z);
        if (zGap * zGap > bestSquared) {
            continue;
        }
        const t = Math.min(1, Math.max(0, ((x - start.x) * dx + (z - start.z) * dz) / (length * length)));
        const squared = (start.x + dx * t - x) ** 2 + (start.z + dz * t - z) ** 2;
        if (squared <= bestSquared) {
            bestSquared = squared;
            matched = segment;
            fraction = t;
        }
    }
    const { start, end, dx, dz, length, along } = matched;
    return {
        distance: Math.sqrt(bestSquared),
        x: start.x + dx * fraction,
        z: start.z + dz * fraction,
        y: start.y + (end.y - start.y) * fraction,
        progress: (along + length * fraction) / ROUTE_LENGTH,
    };
}

export function insideTrailCorridor(x, z) {
    const near = nearestTrail(x, z);
    const width = near.z < -705 ? 13 : 9;
    return near.distance <= width;
}

export function trailWidth(z) {
    return 1.65 + 0.23 * Math.sin(z * 0.07) + 0.13 * Math.sin(z * 0.21);
}
