function smoothstep(low, high, value) {
    const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
}

export const hamletBuildings = [
    {
        name: 'Lane cottage',
        x: -39.0, z: -104.5,
        width: 5.0, depth: 4.0, height: 3.1, rise: 2.2,
        yaw: 0.42, wall: 'lime', tile: 'red', shutters: 'sage',
        porch: true, pots: true,
    },
    {
        name: 'Orchard farmhouse',
        x: -63.5, z: -108.5,
        width: 8.1, depth: 5.0, height: 3.65, rise: 2.5,
        yaw: 0.35, wall: 'cream', tile: 'ochre', shutters: 'blue',
        upper: true, pots: true, dormer: true,
    },
    {
        name: 'West cottage',
        x: -73.1, z: -112.0,
        width: 5.8, depth: 4.3, height: 3.3, rise: 2.4,
        yaw: 0.90, wall: 'blush', tile: 'red', shutters: 'sage',
        upper: true, gableWindow: true,
    },
    {
        name: 'Orchard barn',
        x: -65.0, z: -119.0,
        width: 5.8, depth: 4.3, height: 2.65, rise: 1.8,
        yaw: 0.23, wall: 'cream', tile: 'russet', shutters: 'blue',
        barn: true,
    },
    {
        name: 'Hill chapel',
        x: -52.4, z: -116.5,
        width: 7.0, depth: 5.0, height: 4.0, rise: 2.45,
        yaw: 0.75, wall: 'lime', tile: 'slate', shutters: 'blue',
        chapel: true,
    },
    {
        name: 'Pottery workshop',
        x: -37.1, z: -119.5,
        width: 7.3, depth: 5.0, height: 3.8, rise: 2.15,
        yaw: -0.51, wall: 'cream', tile: 'ochre', shutters: 'sage',
        upper: true, porch: true, pots: true,
    },
];

export const millShed = {
    name: 'Miller\'s store',
    x: 47.4, z: -96.5,
    width: 5.7, depth: 4.1, height: 2.7, rise: 1.9,
    yaw: -0.37, wall: 'lime', tile: 'red', shutters: 'blue',
    barn: true, plaster: true,
};

export const distantFarm = [
    {
        name: 'East pasture farmhouse',
        x: 108.7, z: -146.4,
        width: 6.9, depth: 4.4, height: 3.8, rise: 1.96,
        yaw: -0.47, wall: 'lime', tile: 'ochre', shutters: 'blue',
        upper: true, gableWindow: true,
    },
    {
        name: 'East pasture store',
        x: 115.5, z: -143.5,
        width: 4.3, depth: 3.5, height: 2.62, rise: 1.68,
        yaw: -0.24, wall: 'blush', tile: 'russet', shutters: 'sage',
        barn: true, plaster: true,
    },
];

export const bellTower = { x: -56.1, z: -119.66, radius: 1.42 };
export const windmill = { x: 60, z: -100, radius: 2.25 };

const hamletLanes = [
    {
        width: 1.04,
        points: [
            [-35.9, -106.55], [-40.4, -108.65], [-45.6, -108.6],
            [-51.2, -106.7], [-56.6, -105.1], [-63.2, -104.5],
            [-69.7, -105.6], [-72.3, -109.0],
        ],
    },
    {
        width: 0.72,
        points: [
            [-48.9, -107.5], [-48.3, -110.1], [-48.5, -114.8],
            [-46.0, -117.6], [-42.1, -116.8], [-39.9, -117.0],
        ],
    },
    {
        width: 0.64,
        points: [
            [-67.5, -105.2], [-68.6, -110.2], [-69.2, -114.7], [-67.0, -117.0],
        ],
    },
];

const millLanes = [
    {
        width: 0.95,
        points: [
            [42.8, -91.3], [47.0, -91.7], [51.4, -93.6],
            [55.4, -96.35], [59.1, -97.6],
        ],
    },
];

function buildingFootprint(plan) {
    const { x, z, yaw, width, depth } = plan;
    return {
        x,
        z,
        sine: Math.sin(yaw),
        cosine: Math.cos(yaw),
        halfWidth: width * 0.5,
        halfDepth: depth * 0.5,
    };
}

function buildingGround(footprint, x, z) {
    const dx = x - footprint.x;
    const dz = z - footprint.z;
    const { sine, cosine, halfWidth, halfDepth } = footprint;
    const horizontal = Math.abs(dx * cosine - dz * sine) - halfWidth;
    const vertical = Math.abs(dx * sine + dz * cosine) - halfDepth;
    return 1 - smoothstep(0.08, 0.55, Math.max(horizontal, vertical));
}

function laneSegments(lanes) {
    return lanes.flatMap(({ points, width }) => points.slice(1).map(([endX, endZ], index) => {
        const [x, z] = points[index];
        const dx = endX - x;
        const dz = endZ - z;
        return { x, z, dx, dz, width, lengthSquared: dx * dx + dz * dz };
    }));
}

export const chapelYard = { x: -49.3, z: -112.55, radiusX: 3.15, radiusZ: 2.45 };
export const workshopYard = { x: -39.5, z: -114.95, radiusX: 2.40, radiusZ: 1.59 };

const hamletSegments = laneSegments(hamletLanes);
const millSegments = laneSegments(millLanes);
const hamletFootprints = hamletBuildings.map(buildingFootprint);
const millShedFootprint = buildingFootprint(millShed);
const distantFarmFootprints = distantFarm.map(buildingFootprint);
const distantFarmLane = laneSegments([{
    width: 0.78,
    points: [[104.3, -141.0], [107.3, -143.2], [111.8, -141.7], [114.9, -140.9]],
}]);

function laneGround(segments, x, z) {
    let strength = 0;
    for (const segment of segments) {
        const offsetX = x - segment.x;
        const offsetZ = z - segment.z;
        const along = (offsetX * segment.dx + offsetZ * segment.dz) / segment.lengthSquared;
        const t = Math.min(1, Math.max(0, along));
        const distance = Math.hypot(offsetX - t * segment.dx, offsetZ - t * segment.dz);
        strength = Math.max(strength, 1 - smoothstep(segment.width * 0.66, segment.width * 1.12, distance));
    }
    return strength;
}

function roundGround(circle, x, z) {
    return 1 - smoothstep(circle.radius * 0.78, circle.radius + 0.36, Math.hypot(x - circle.x, z - circle.z));
}

function yardGround(yard, x, z) {
    const distance = Math.hypot((x - yard.x) / yard.radiusX, (z - yard.z) / yard.radiusZ);
    return 1 - smoothstep(0.56, 1.04, distance);
}

function hamletGroundAmount(x, z) {
    if (x < -80 || x > -31 || z < -126 || z > -100) {
        return 0;
    }
    let strength = Math.max(
        laneGround(hamletSegments, x, z),
        roundGround(bellTower, x, z),
        yardGround(chapelYard, x, z),
        yardGround(workshopYard, x, z),
    );
    for (const building of hamletFootprints) {
        strength = Math.max(strength, buildingGround(building, x, z));
    }
    return strength;
}

function millGroundAmount(x, z) {
    if (x < 40 || x > 64 || z < -104 || z > -89) {
        return 0;
    }
    return Math.max(laneGround(millSegments, x, z), roundGround(windmill, x, z), buildingGround(millShedFootprint, x, z));
}

function distantFarmGroundAmount(x, z) {
    if (x < 101 || x > 119 || z < -151 || z > -138) {
        return 0;
    }
    let strength = laneGround(distantFarmLane, x, z);
    for (const building of distantFarmFootprints) {
        strength = Math.max(strength, buildingGround(building, x, z));
    }
    return strength;
}

export function villageGroundAmount(x, z) {
    return Math.max(hamletGroundAmount(x, z), millGroundAmount(x, z), distantFarmGroundAmount(x, z));
}
