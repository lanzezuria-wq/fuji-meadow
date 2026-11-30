import { MathUtils, Vector3 } from 'three';
import { smoothstep, WALK_BOUNDS } from './layout.js';
import { insideTrailCorridor } from './alpine-route.js';

export const MAX_WADING_DEPTH = 0.25;

export const FLIGHT_LIMITS = {
    minX: -420,
    maxX: 360,
    minZ: -756,
    maxZ: 65,
    maxY: 326,
};

export const SUMMIT = { x: -199, z: -929 };

export function flightFloor(layout, x, z) {
    const terrainClearance = Math.max(layout.flightHeightAt(x, z), layout.waterSurfaceAt(x, z)) + 1.8;
    // Clear the two rings of foothills, then ascend towards the visible snow face.
    const foothills = 112 * smoothstep(212, 384, Math.hypot(x, z));
    const approach = 96 * smoothstep(568, 752, -z);
    return Math.max(terrainClearance, foothills + approach);
}

export function waterDepthAt(layout, x, z) {
    return Math.max(0, layout.waterSurfaceAt(x, z) - layout.heightAt(x, z));
}

export function canLand(layout, x, z) {
    const meadow = x >= WALK_BOUNDS.minX && x <= WALK_BOUNDS.maxX
        && z >= WALK_BOUNDS.minZ && z <= WALK_BOUNDS.maxZ;
    return (meadow || insideTrailCorridor(x, z)) && waterDepthAt(layout, x, z) <= MAX_WADING_DEPTH;
}

export function createBroomFlight(layout) {
    const velocity = new Vector3();
    const launch = new Vector3();

    function takeOff(position) {
        launch.copy(position);
        velocity.set(0, 0, 0);
        position.y = flightFloor(layout, position.x, position.z);
    }

    function update(position, horizontal, rise, boost, dt) {
        const speed = boost ? 70 : 42;
        const response = 1 - Math.exp(-dt * 4.8);
        velocity.x += (horizontal.x * speed - velocity.x) * response;
        velocity.y += (rise * 29 - velocity.y) * response;
        velocity.z += (-horizontal.y * speed - velocity.z) * response;

        const x = MathUtils.clamp(position.x + velocity.x * dt, FLIGHT_LIMITS.minX, FLIGHT_LIMITS.maxX);
        const z = MathUtils.clamp(position.z + velocity.z * dt, FLIGHT_LIMITS.minZ, FLIGHT_LIMITS.maxZ);
        const minimum = flightFloor(layout, x, z);
        const ceiling = Math.max(FLIGHT_LIMITS.maxY, minimum);
        const y = MathUtils.clamp(position.y + velocity.y * dt, minimum, ceiling);

        position.set(x, y, z);
        if ((y === minimum && velocity.y < 0) || (y === ceiling && velocity.y > 0)) {
            velocity.y = 0;
        }
    }

    function land(position) {
        const dry = waterDepthAt(layout, position.x, position.z) < .015;
        const destination = dry && canLand(layout, position.x, position.z) ? position : launch;
        position.set(destination.x, layout.heightAt(destination.x, destination.z), destination.z);
        velocity.set(0, 0, 0);
    }

    return { takeOff, update, land };
}
