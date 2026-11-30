// Survey stations follow the valley upstream from the pond.
const stations = [
    [-43, 25, 3.1],
    [-57, 29, 4.0],
    [-74, 34, 5.0],
    [-94, 14, 5.4],
    [-112, 23, 4.1],
    [-134, 71, 6.2],
    [-163, 93, 5.8],
    [-191, 89, 5.2],
    [-216, 119, 4.2],
    [-247, 134, 2.1],
];
export const LAKE_LEVEL = 1.34;
export const RIVER_FROM = stations[0][0];
export const RIVER_TO = stations.at(-1)[0];

function curved(first, a, b, last, t) {
    const m0 = (b - first) * .5;
    const m1 = (last - a) * .5;
    return a + t * (m0 + t * (3 * (b - a) - 2 * m0 - m1 + t * (2 * (a - b) + m0 + m1)));
}

export function riverAt(z) {
    if (z > RIVER_FROM || z < RIVER_TO) {
        return null;
    }

    const index = stations.findIndex((point, position) => position < stations.length - 1 && z >= stations[position + 1][0]);
    const first = stations[Math.max(0, index - 1)];
    const a = stations[index];
    const b = stations[index + 1];
    const last = stations[Math.min(stations.length - 1, index + 2)];
    const t = (z - a[0]) / (b[0] - a[0]);
    const x = curved(first[1], a[1], b[1], last[1], t);
    const halfWidth = curved(first[2], a[2], b[2], last[2], t);
    const level = LAKE_LEVEL + Math.max(0, -z - 58) * .032;
    return { x, halfWidth, level };
}

export function riverSurfaceAt(x, z) {
    if (x < 5 || x > 150) {
        return -Infinity;
    }
    const section = riverAt(z);
    if (!section || Math.abs(x - section.x) > section.halfWidth * 1.57) {
        return -Infinity;
    }
    return section.level;
}
