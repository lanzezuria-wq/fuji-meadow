import * as THREE from 'three';

const broomVertex = /* glsl */ `
    varying vec3 face;
    void main() {
        face = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

const broomFragment = /* glsl */ `
    uniform vec3 pigment;
    uniform vec3 sunColor;
    uniform vec3 sunDir;
    uniform float glow;
    varying vec3 face;
    void main() {
        float light = smoothstep(-.24, .46, dot(normalize(face), sunDir));
        vec3 tone = pigment * mix(.54, 1.05, light);
        vec3 gold = mix(tone * mix(vec3(1.0), sunColor, .38), pigment, glow);
        gl_FragColor = vec4(gold, mix(.21, .31, glow));
    }
`;

function paint(light, color, glow = 0) {
    return new THREE.ShaderMaterial({
        uniforms: {
            pigment: { value: new THREE.Color(color) },
            sunColor: light.sunColor,
            sunDir: light.sunDir,
            glow: { value: glow },
        },
        vertexShader: broomVertex,
        fragmentShader: broomFragment,
    });
}

function woodCurve(group, points, radius, pigment, segments = 13) {
    const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 7, false), pigment);
    group.add(mesh);
    return curve;
}

function addBrush(group, light) {
    const profile = [[0, .54], [.077, .56], [.14, .85], [.21, 1.25], [.18, 1.57], [.07, 1.80], [0, 1.83]];
    const silhouette = new THREE.LatheGeometry(profile.map((point) => new THREE.Vector2(...point)), 13);
    const bundle = new THREE.Mesh(silhouette, paint(light, '#a96c36'));
    bundle.rotation.x = Math.PI * .5;
    group.add(bundle);
    const tones = ['#c5924d', '#9f5d34', '#dfae66'].map((color) => paint(light, color));

    for (let index = 0; index < 18; index += 1) {
        const angle = index * 2.39996;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const length = 1.57 + .26 * Math.sin(index * 5.03) ** 2;

        woodCurve(group, [
            [cos * .064, sin * .064, .60],
            [cos * .149, sin * .149, .94],
            [cos * .212, sin * .212 - .027, 1.35],
            [cos * .158, sin * .158 - .067, length],
        ], .019 + (index % 3) * .003, tones[index % 3], 7);
    }
}

function addCopper(group, light) {
    const collar = paint(light, '#cb8c46');
    const ribbon = paint(light, '#317e77');
    for (const [z, width, radius, pigment] of [[.65, .046, .106, collar], [.708, .071, .118, ribbon], [.78, .040, .130, collar]]) {
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 12), pigment);
        ring.rotation.x = Math.PI * .5;
        ring.position.z = z;
        group.add(ring);
    }
    const charm = new THREE.Mesh(new THREE.OctahedronGeometry(.071), paint(light, '#ffe6a5', .72));
    charm.position.set(0, .073, -1.46);
    charm.rotation.x = .45;
    group.add(charm);
}

function createSparks(group, light) {
    const geometry = new THREE.OctahedronGeometry(.075, 0);
    const colors = [paint(light, '#ffdf82', 1), paint(light, '#b8ffea', 1)];
    return Array.from({ length: 9 }, (_, index) => {
        const spark = new THREE.Mesh(geometry, colors[index % 2]);
        group.add(spark);
        return spark;
    });
}

export function createBroom(light) {
    const group = new THREE.Group();
    group.name = 'Windwood broom';
    group.position.y = .71;
    group.visible = false;
    const handle = woodCurve(group, [
        [0, .15, -1.48],
        [0, .180, -.84],
        [0, .172, -.42],
        [0, .193, -.30],
        [0, .017, -.10],
        [0, 0, .06],
        [0, -.012, .39],
        [0, 0, .98],
    ], .051, paint(light, '#875134'), 23);
    addBrush(group, light);
    addCopper(group, light);
    const sparks = createSparks(group, light);

    function contact(z, x, lift) {
        let start = 0;
        let end = 1;
        for (let pass = 0; pass < 16; pass += 1) {
            const mid = (start + end) * .5;
            if (handle.getPoint(mid).z < z) {
                start = mid;
            } else {
                end = mid;
            }
        }
        const point = handle.getPoint((start + end) * .5).add(group.position);
        point.x += x;
        point.y += lift;
        return point;
    }
    const riderContacts = {
        seat: contact(.070, 0, .051),
        cruiseGrip: contact(-.280, .018, .033),
        boostGrips: [contact(-.448, .015, .031), contact(-.386, -.016, .030)],
    };
    return {
        group,
        riderContacts,
        update(time) {
            for (const [index, spark] of sparks.entries()) {
                const age = (time * .91 + index / sparks.length) % 1;
                const angle = index * 2.39996 + age * 1.85;
                spark.position.set(Math.cos(angle) * (.16 + age * .28), .12 * Math.sin(angle) - age * .13, 1.63 + age * 1.8);
                spark.scale.setScalar(Math.sin(Math.PI * age) * (.75 + .20 * Math.cos(index * 5.0)));
                spark.rotation.y = angle;
            }
        },
    };
}
