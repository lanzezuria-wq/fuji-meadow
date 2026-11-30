// Low meadow brush consists of flexible stems with paired, folded leaves.
import * as THREE from 'three';

function shootPoint(angle, height, reach, t) {
    const radius = reach * (.08 + .92 * t ** 1.35);
    return new THREE.Vector3(Math.cos(angle) * radius,
        -.56 + height * t - .22 * t * t, Math.sin(angle) * radius);
}

export function createShrubGeometry() {
    const vertices = [];
    const tones = [];
    const normals = [];
    const indices = [];

    function vertex(point, tone, normal) {
        vertices.push(...point.toArray());
        tones.push(tone);
        normals.push(...normal.toArray());
        return tones.length - 1;
    }

    for (let stem = 0; stem < 26; stem += 1) {
        const angle = stem * 2.399963;
        const level = (stem + .5) / 26;
        const reach = .22 + .83 * Math.sqrt(level);
        const height = 1.80 - level * .87 + .17 * Math.sin(stem * 4.81);
        const side = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
        const outward = new THREE.Vector3(Math.cos(angle), .55, Math.sin(angle)).normalize();
        for (let limb = 0; limb < 4; limb += 1) {
            const t = limb / 4;
            const base = shootPoint(angle, height, reach, t);
            const tip = shootPoint(angle, height, reach, t + .25);
            const width = .014 * (1 - t * .7);
            const start = vertex(base.clone().addScaledVector(side, -width), -.45, outward);
            vertex(base.clone().addScaledVector(side, width), -.45, outward);
            vertex(tip.clone().addScaledVector(side, -width * .72), -.38, outward);
            vertex(tip.clone().addScaledVector(side, width * .72), -.38, outward);
            indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
        }
        for (let pair = 0; pair < 5; pair += 1) {
            const t = .30 + pair * .165;
            for (const hand of [-1, 1]) {
                const origin = shootPoint(angle, height, reach, t + hand * .014);
                const spread = angle + hand * (1.02 + .22 * Math.sin(pair + stem));
                const length = .22 + .12 * Math.sin(Math.PI * t);
                const run = new THREE.Vector3(Math.cos(spread), .20 + .48 * t, Math.sin(spread)).multiplyScalar(length);
                const edge = new THREE.Vector3(-Math.sin(spread), .21 * hand, Math.cos(spread)).multiplyScalar(length * .32);
                const center = origin.clone().addScaledVector(run, .49);
                center.y -= length * .075;
                const tone = .28 * Math.sin(stem * 2.3 + pair * 4.21) + .38 * t;
                const normal = new THREE.Vector3(Math.cos(spread) * .58, .78, Math.sin(spread) * .58);
                const start = vertex(origin, tone - .13, normal);
                vertex(center.clone().add(edge), tone + .04, normal);
                vertex(origin.clone().add(run), tone + .15, normal);
                vertex(center.clone().sub(edge), tone - .08, normal);
                indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
            }
        }
    }
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    mesh.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    mesh.setAttribute('leafTone', new THREE.Float32BufferAttribute(tones, 1));
    mesh.setIndex(indices);
    return mesh;
}
