import * as THREE from 'three';

const turn = Math.PI * 2;
const faceProfile = [
    [0, .030, .010, .015],
    [.013, .045, .058, .030],
    [.030, .066, .078, .047],
    [.050, .085, .089, .061],
    [.075, .101, .092, .072],
    [.100, .109, .093, .079],
    [.125, .114, .095, .084],
    [.151, .112, .094, .088],
    [.174, .111, .097, .090],
    [.200, .110, .098, .089],
    [.224, .104, .090, .083],
    [.245, .088, .075, .073],
    [.263, .062, .047, .055],
    [.276, .032, .020, .032],
    [.280, .001, .002, .005],
];

function profileAt(y) {
    const next = faceProfile.findIndex((sample) => sample[0] >= y);
    if (next < 0) {
        return faceProfile.at(-1);
    }
    if (next === 0) {
        return faceProfile[0];
    }
    const first = faceProfile[next - 1];
    const last = faceProfile[next];
    const t = (y - first[0]) / (last[0] - first[0]);
    return first.map((value, index) => THREE.MathUtils.lerp(value, last[index], t));
}

function bell(value, center, spread) {
    const distance = (value - center) / spread;
    return Math.exp(-(distance * distance));
}

// A smooth profile with the nose, cheeks and eye sockets sculpted into the same surface.
function faceDepth(x, y) {
    const [, width, depth] = profileAt(y);
    const arc = Math.max(0, 1 - (x / width) ** 2) ** .39;
    const nose = bell(x, 0, .022) * bell(y, .118, .018) * .032
        + bell(x, 0, .014) * bell(y, .146, .039) * .012;
    const sockets = bell(Math.abs(x), .046, .022) * bell(y, .150, .018) * .006;
    const cheek = bell(Math.abs(x), .068, .035) * bell(y, .105, .029) * .006;
    return -depth * arc + (sockets - nose - cheek) * arc;
}

function radialSurface(rows, columns, pointAt, flip) {
    const positions = [];
    const uv = [];
    const indices = [];
    for (let row = 0; row <= rows; row += 1) {
        for (let column = 0; column <= columns; column += 1) {
            const u = column / columns;
            const v = row / rows;
            const point = pointAt(u * turn, v);
            positions.push(point.x, point.y, point.z);
            uv.push(u, v);
            if (row > 0 && column > 0) {
                const c = row * (columns + 1) + column;
                const b = c - columns - 1;
                const a = b - 1;
                const d = c - 1;
                if (flip) {
                    indices.push(a, d, b, d, c, b);
                } else {
                    indices.push(a, b, d, d, b, c);
                }
            }
        }
    }
    const surface = new THREE.BufferGeometry();
    surface.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    surface.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    surface.setIndex(indices);
    surface.computeVertexNormals();
    const normals = surface.attributes.normal;
    const seam = new THREE.Vector3();
    const other = new THREE.Vector3();
    for (let row = 0; row <= rows; row += 1) {
        const start = row * (columns + 1);
        const end = start + columns;
        seam.fromBufferAttribute(normals, start);
        other.fromBufferAttribute(normals, end);
        seam.add(other).normalize();
        normals.setXYZ(start, seam.x, seam.y, seam.z);
        normals.setXYZ(end, seam.x, seam.y, seam.z);
    }
    return surface;
}

function add(parent, geometry, material, name) {
    const object = new THREE.Mesh(geometry, material);
    object.name = name;
    parent.add(object);
    return object;
}

function makeFace() {
    return radialSurface(42, 72, (theta, t) => {
        const y = t * .280;
        const [, width, , back] = profileAt(y);
        const x = width * Math.sin(theta);
        const cosine = Math.cos(theta);
        const z = cosine >= 0 ? faceDepth(x, y) : -back * cosine;
        return new THREE.Vector3(x, y, z);
    }, true);
}

function tube(parent, points, radius, material, name, closed = false) {
    const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
    const steps = Math.max(10, points.length * 2);
    return add(parent, new THREE.TubeGeometry(curve, steps, radius, 6, closed), material, name);
}

function faceStroke(parent, strokes, radius, material, name, lift = .0017) {
    const points = strokes.map(([x, y]) => new THREE.Vector3(x, y, faceDepth(x, y) - lift));
    return tube(parent, points, radius, material, name);
}

function featurePatch(group, material, centerX, centerY, width, height, depth, almond = false) {
    const geometry = radialSurface(4, 26, (theta, t) => {
        const radius = Math.max(.001, t);
        const across = Math.cos(theta) * radius;
        const x = centerX + across * width;
        const y = centerY + Math.sin(theta) * radius * height * (almond ? 1 - .38 * Math.abs(across) : 1);
        const z = faceDepth(x, y) - depth + t * t * depth * .34;
        return new THREE.Vector3(x - centerX, y - centerY, z);
    }, false);
    add(group, geometry, material, 'Sculpted face detail');
}

function makeEye(head, materials, side) {
    const eye = new THREE.Group();
    const x = side * .046;
    const y = .146;
    eye.position.set(x, y, 0);
    head.add(eye);
    featurePatch(eye, materials.eyeWhite, x, y, .026, .0105, .004, true);
    featurePatch(eye, materials.iris, x, y + .001, .010, .0091, .0058);
    featurePatch(eye, materials.pupil, x, y + .001, .0049, .0063, .0075);
    featurePatch(eye, materials.glint, x - .0030, y + .0045, .0024, .0020, .0090);
    const lid = [
        [-.025, -.001, 0],
        [-.018, .006, 0],
        [-.005, .010, 0],
        [.008, .010, 0],
        [.019, .006, 0],
        [.025, .000, 0],
    ].map(([u, v]) => new THREE.Vector3(u, v, faceDepth(x + u, y + v) - .0036));
    tube(eye, lid, .0017, materials.brow, 'Upper eyelid');
    const brow = [
        [x - side * .024, .179],
        [x - side * .012, .185],
        [x + side * .005, .186],
        [x + side * .020, .182],
    ];
    faceStroke(head, brow, .0026, materials.brow, 'Brow');
    return eye;
}

function makeGlasses(head, material) {
    const y = .151;
    const radiusX = .044;
    const radiusY = .036;
    function depthAt(x, height) {
        const curve = Math.abs(x) / .101;
        return -.128 + .040 * curve ** 2 + (height - y) * .10;
    }
    for (const side of [-1, 1]) {
        const center = side * .051;
        const rim = Array.from({ length: 30 }, (_, index) => {
            const theta = index / 30 * turn;
            const x = center + Math.cos(theta) * radiusX;
            const height = y + Math.sin(theta) * radiusY;
            return new THREE.Vector3(x, height, depthAt(x, height));
        });
        tube(head, rim, .0020, material, 'Round wire eyewear rim', true);
        const earpiece = [
            [.091, .164, depthAt(.091, .164)],
            [.107, .169, -.071],
            [.118, .166, -.036],
            [.112, .155, .022],
        ].map(([x, height, z]) => new THREE.Vector3(side * x, height, z));
        tube(head, earpiece, .0021, material, 'Wire eyewear temple');
    }
    const bridge = [
        [-.009, .155, -.128],
        [-.005, .162, -.133],
        [0, .164, -.135],
        [.005, .162, -.133],
        [.009, .155, -.128],
    ].map(([x, height, z]) => new THREE.Vector3(x, height, z));
    tube(head, bridge, .0019, material, 'Wire bridge');
}

function makeScalp() {
    return radialSurface(32, 70, (theta, t) => {
        const angle = Math.acos(Math.cos(theta));
        const curtain = THREE.MathUtils.smoothstep(angle, .48, 1.48);
        const fringe = .247 - .041 * THREE.MathUtils.smoothstep(angle, 0, .76);
        const curl = Math.sin(theta * 11 + .3) * .011 + Math.sin(theta * 17) * .006;
        const edge = THREE.MathUtils.lerp(fringe, -.125 + curl, curtain);
        const y = THREE.MathUtils.lerp(.302, edge, t);
        const dome = Math.max(.001, 1 - ((Math.max(y, .178) - .177) / .125) ** 2) ** .52;
        const fall = THREE.MathUtils.smoothstep(y, -.15, .205);
        const width = Math.max(.004, .135 * dome + (1 - fall) * .010);
        const flare = (1 - fall) * Math.sin(theta * 5.0 + t * 8.0) * .010;
        const ruffle = 1 + .027 * Math.cos(theta * 15.0 - t * turn) * Math.sin(t * Math.PI * .83);
        const x = (width + flare) * Math.sin(theta) * ruffle;
        const depth = (Math.cos(theta) < 0 ? .116 : .101) * dome + (1 - fall) * .016;
        const z = -(depth + flare) * Math.cos(theta) * ruffle + .008;
        return new THREE.Vector3(x, y, z);
    }, false);
}

function hairLock(parent, side, controls, width, depth, material) {
    const points = controls.map(([x, y, z]) => new THREE.Vector3(side * x, y, z));
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const axis = new THREE.Vector3();
    const surface = radialSurface(22, 10, (theta, t) => {
        const center = curve.getPoint(t);
        curve.getTangent(t, axis);
        const across = new THREE.Vector3(axis.y, -axis.x, 0).normalize();
        const normal = new THREE.Vector3().crossVectors(axis, across).normalize();
        const taper = Math.max(.008, Math.sin(Math.PI * t ** 1.20) ** .62);
        return center
            .addScaledVector(across, Math.cos(theta) * width * taper)
            .addScaledVector(normal, Math.sin(theta) * depth * taper);
    }, false);
    return add(parent, surface, material, 'Wavy hair lock');
}

function makeHair(head, materials) {
    add(head, makeScalp(), materials.hair, 'Hair crown and shoulder-length back');
    const tips = [];
    for (const side of [-1, 1]) {
        const locks = new THREE.Group();
        head.add(locks);
        tips.push(locks);
        const offset = side * .011;
        hairLock(locks, side, [
            [.008, .298, -.028],
            [.053, .272, -.066],
            [.103, .218, -.071],
            [.111, .162, -.069],
            [.107, .101, -.066],
            [.130, .054, -.078],
            [.148, .003, -.082],
            [.127, -.050 + offset, -.103],
            [.100, -.090 + offset, -.104],
            [.111, -.133 + offset, -.086],
        ], .030, .019, materials.hair);
        hairLock(locks, side, [
            [.052, .281, .043],
            [.117, .225, .033],
            [.139, .151, .007],
            [.132, .093, -.010],
            [.148, .042, -.019],
            [.171, -.017, -.035],
            [.153, -.072 - offset, -.069],
            [.143, -.111 - offset, -.061],
            [.156, -.152 - offset, -.051],
        ], .027, .021, materials.hairShade);
        hairLock(locks, side, [
            [.009, .289, -.058],
            [.040, .271, -.076],
            [.078, .249, -.088],
            [.100, .212, -.095],
            [.112, .165, -.089],
            [.108, .113, -.088],
            [.127, .075, -.093],
            [.140, .029, -.106],
            [.134, -.021, -.108],
            [.112, -.071 + offset, -.117],
            [.107, -.107 + offset, -.106],
        ], .008, .006, materials.hairLight);
        hairLock(locks, side, [
            [.025, .302, -.019],
            [.067, .281, -.045],
            [.110, .235, -.058],
            [.128, .193, -.057],
            [.130, .118, -.064],
            [.147, .072, -.060],
            [.164, .013, -.064],
            [.165, -.043, -.060],
            [.145, -.094 - offset, -.076],
            [.148, -.128 - offset, -.062],
        ], .012, .008, materials.hairLight);
        hairLock(locks, side, [
            [.093, .243, -.064],
            [.120, .200, -.070],
            [.123, .148, -.081],
            [.125, .101, -.075],
            [.150, .051, -.084],
            [.154, .007, -.091],
            [.141, -.041, -.100],
            [.121, -.083 + offset, -.108],
            [.121, -.119 + offset, -.095],
        ], .009, .008, materials.hair);
        hairLock(locks, side, [
            [.093, .262, .024],
            [.138, .195, .008],
            [.150, .112, -.006],
            [.153, .035, -.008],
            [.171, -.024, -.018],
            [.162, -.095, -.039],
        ], .016, .012, materials.hair);
        hairLock(locks, side, [
            [.038, .284, .043],
            [.054, .227, .096],
            [.082, .158, .114],
            [.063, .065, .134],
            [.089, -.029, .131],
            [.076, -.107 + offset, .121],
            [.060, -.149 + offset, .111],
        ], .036, .014, materials.hair);
        hairLock(locks, side, [
            [.045, .275, .054],
            [.045, .223, .101],
            [.061, .134, .128],
            [.054, .038, .138],
            [.076, -.067, .140],
            [.061, -.129 + offset, .124],
        ], .008, .006, materials.hairLight);
    }
    return tips;
}

export function buildTravelerFace(materials) {
    const head = new THREE.Group();
    head.name = 'Traveler face and hair';
    add(head, makeFace(), materials.skin, 'Continuous face mesh');
    const eyes = [-1, 1].map((side) => makeEye(head, materials, side));
    const noseShade = [
        [-.013, .112],
        [-.010, .108],
        [-.006, .107],
        [-.002, .108],
    ];
    faceStroke(head, noseShade, .00135, materials.skinWarm, 'Soft nose wash', .0008);
    const lowerLip = [
        [-.020, .073],
        [-.009, .068],
        [.002, .0665],
        [.014, .069],
        [.021, .0735],
    ];
    faceStroke(head, lowerLip, .0034, materials.skinWarm, 'Warm lower lip', .0008);
    const smile = [
        [-.024, .079],
        [-.011, .074],
        [0, .072],
        [.014, .0745],
        [.025, .0805],
    ];
    faceStroke(head, smile, .0017, materials.lip, 'Relaxed smile');
    makeGlasses(head, materials.frame);
    const locks = makeHair(head, materials);
    return {
        head,
        animate(time, motion, seat) {
            const blink = 1 - .92 * bell(time % 5.37, 4.63, .074);
            for (const eye of eyes) {
                eye.scale.y = blink;
            }
            for (const [index, lock] of locks.entries()) {
                const flutter = Math.sin(time * 3.9 + index * 1.06);
                lock.rotation.x = (motion * -.025 - seat * .081) + flutter * (.005 + motion * .025);
                lock.rotation.z = Math.cos(time * 2.7 + index * 1.74) * (.006 + motion * .015);
            }
        },
    };
}
