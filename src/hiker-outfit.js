import * as THREE from 'three';

const sectors = 48;
const ornament = new THREE.SphereGeometry(.5, 14, 10);
const tau = Math.PI * 2;

function piece(group, geometry, material) {
    const part = new THREE.Mesh(geometry, material);
    group.add(part);
    return part;
}

function rounded(group, material, size, position) {
    const part = piece(group, ornament, material);
    part.scale.set(...size);
    part.position.set(...position);
    return part;
}

function cord(group, points, radius, material) {
    const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
    return piece(group, new THREE.TubeGeometry(curve, points.length * 4, radius, 7), material);
}

// Profile rows run from the hem to the shoulder. The UV seam runs down the back.
function buildSurface(rows, shape, divisions = sectors) {
    const positions = [];
    const uv = [];
    const indices = [];
    for (let row = 0; row < rows; row += 1) {
        const v = row / (rows - 1);
        for (let column = 0; column <= divisions; column += 1) {
            const u = column / divisions;
            positions.push(...shape(row, u * tau, v));
            uv.push(u, v);
            if (row < rows - 1 && column < divisions) {
                const i = row * (divisions + 1) + column;
                const upper = i + divisions + 1;
                indices.push(i, i + 1, upper, i + 1, upper + 1, upper);
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

function profileGeometry(profile, shape = () => 0) {
    return buildSurface(profile.length, (row, theta, v) => {
        const [y, width, depth, shift = 0] = profile[row];
        const ripples = 1 + shape(theta, v);
        return [Math.sin(theta) * width * ripples, y, shift + Math.cos(theta) * depth * ripples];
    });
}

function neckline(group, materials) {
    const chest = [
        [1.165, .132, .085], [1.208, .139, .086], [1.242, .149, .080],
        [1.274, .131, .073], [1.304, .107, .066], [1.327, .052, .047],
        [1.367, .047, .043],
    ];
    piece(group, profileGeometry(chest), materials.skin);
}

function blouse(group, materials) {
    const profile = [
        [.882, .168, .114], [.893, .170, .114], [.934, .150, .103],
        [.992, .125, .096], [1.014, .126, .096], [1.076, .135, .101],
        [1.137, .147, .112], [1.190, .159, .105], [1.241, .168, .091],
        [1.277, .167, .082], [1.306, .135, .074], [1.331, .077, .055],
        [1.336, .053, .046],
    ];
    const blousePoint = (row, theta) => {
        const [y, width, depth] = profile[row];
        const ruffle = Math.max(0, (.992 - y) / .11);
        const fold = 1 + ruffle * (.073 * Math.cos(theta * 11) + .035 * Math.sin(theta * 19));
        const opening = Math.max(0, 1 - Math.abs(theta - Math.PI) / 1.11);
        const collar = Math.max(0, (y - 1.169) / .167);
        const frontEase = Math.max(0, -Math.cos(theta)) ** 3 * collar * .024;
        return [
            Math.sin(theta) * width * fold,
            y + ruffle * .006 * Math.sin(theta * 7) - collar * .089 * opening,
            Math.cos(theta) * depth * fold - frontEase,
        ];
    };
    piece(group, buildSurface(profile.length, blousePoint), materials.gingham);
    const binding = Array.from({ length: 15 }, (_, index) => {
        const point = blousePoint(profile.length - 1, Math.PI + (index - 7) / 7 * 1.12);
        point[2] -= .002;
        return point;
    });
    cord(group, binding, .003, materials.redTrim);
    cord(group, [[0, 1.242, -.095], [0, 1.14, -.114], [0, 1.01, -.098], [0, .89, -.123]],
        .0033, materials.redTrim);
    for (let index = 0; index < 5; index += 1) {
        const y = 1.169 - index * .052;
        const z = [-.113, -.110, -.103, -.099, -.105][index];
        rounded(group, materials.boneButton, [.017, .017, .009], [0, y, z - .004]);
    }
    for (const side of [-1, 1]) {
        const collar = new THREE.BufferGeometry();
        collar.setAttribute('position', new THREE.Float32BufferAttribute([
            side * .030, 1.315, -.053,
            side * .087, 1.295, -.077,
            side * .055, 1.239, -.104,
            side * .017, 1.268, -.087,
        ], 3));
        collar.setAttribute('uv', new THREE.Float32BufferAttribute([.38, .98, .43, .94, .42, .84, .39, .87], 2));
        collar.setIndex([0, 1, 2, 0, 2, 3]);
        collar.computeVertexNormals();
        piece(group, collar, materials.redTrim);
    }
}

function buildCardigan(group, materials) {
    const dress = [
        [.822, .147, .095], [.918, .147, .097], [1.005, .125, .091],
        [1.109, .139, .100], [1.180, .146, .105], [1.204, .123, .098],
    ];
    piece(group, profileGeometry(dress), materials.dotted);
    const rows = [
        [.902, .154, .111, .215], [.931, .155, .113, .207],
        [.976, .151, .112, .199], [1.040, .142, .107, .174],
        [1.111, .153, .114, .181], [1.185, .165, .118, .247],
        [1.241, .171, .105, .432], [1.278, .169, .089, .711],
        [1.312, .133, .075, .852], [1.331, .079, .061, .929],
        [1.338, .055, .047, .944],
    ];
    const cardiganPoint = (row, theta, v) => {
        const [y, width, depth, opening] = rows[row];
        const angle = (theta - Math.PI) * (1 - opening / Math.PI);
        const knit = 1 + (1 - v) ** 2 * .024 * Math.sin(angle * 9);
        return [Math.sin(angle) * width * knit, y, Math.cos(angle) * depth * knit];
    };
    // The center of the cardigan mesh is its rear. Its UV edges are its two front hems.
    const geometry = buildSurface(rows.length, cardiganPoint);
    piece(group, geometry, materials.knit);
    for (const end of [0, tau]) {
        const edges = rows.slice(0, 9).map((_, index) => cardiganPoint(index, end, index / (rows.length - 1)));
        cord(group, edges, .005, materials.knitTrim);
    }
    const hem = Array.from({ length: 49 }, (_, index) => {
        const point = cardiganPoint(0, index / 48 * tau, 0);
        point[1] -= .003 * (index % 2);
        return point;
    });
    cord(group, hem, .004, materials.knitTrim);
    cord(group, [[-.076, 1.204, -.082], [-.037, 1.202, -.095], [0, 1.200, -.100],
        [.037, 1.202, -.095], [.076, 1.204, -.082]], .003, materials.oliveTrim);
}

function shoulderBag(group, materials) {
    const straps = [
        [[.129, 1.280, -.059], [.068, 1.214, -.119], [.015, 1.096, -.117],
            [-.047, .987, -.113], [-.122, .890, -.100], [-.156, .852, -.051]],
        [[.129, 1.280, -.059], [.130, 1.289, .010], [.115, 1.274, .074],
            [.056, 1.186, .116], [-.054, 1.032, .119], [-.144, .877, .070], [-.156, .852, -.039]],
    ];
    for (const points of straps) {
        cord(group, points, .009, materials.bag);
    }
    const bag = rounded(group, materials.bag, [.086, .119, .139], [-.169, .815, .006]);
    bag.rotation.z = .17;
    rounded(group, materials.metal, [.019, .019, .010], [-.195, .867, -.041]);
    const tassel = new THREE.Group();
    tassel.position.set(-.196, .851, -.046);
    group.add(tassel);
    cord(tassel, [[0, 0, 0], [-.005, -.015, .002], [-.009, -.024, 0]], .004, materials.mustard);
    rounded(tassel, materials.mustard, [.021, .018, .019], [-.009, -.027, 0]);
    for (let i = 0; i < 9; i += 1) {
        const angle = i / 9 * tau;
        const x = Math.cos(angle);
        const z = Math.sin(angle);
        cord(tassel, [[-.009 + x * .003, -.03, z * .003], [-.010 + x * .008, -.055, z * .009],
            [-.011 + x * .014, -.082 - i % 3 * .002, z * .012]], .0028, materials.mustard);
    }
    return tassel;
}

function sleeve(arm, materials, gingham, side) {
    if (gingham) {
        const short = [
            [-.137, .053, .057], [-.127, .061, .065], [-.102, .064, .067],
            [-.059, .067, .074], [-.009, .069, .075], [.031, .060, .065],
            [.055, .036, .049], [.058, .012, .031],
        ];
        const upper = piece(arm, profileGeometry(short, (angle, v) => .02 * Math.sin(angle * 5 + v)),
            materials.gingham);
        upper.rotation.z = side * .12;
        const cuff = profileGeometry([[-.140, .052, .055], [-.135, .055, .058], [-.126, .061, .065]]);
        piece(arm, cuff, materials.gingham);
        return;
    }
    const upper = [
        [-.250, .046, .050], [-.230, .057, .062], [-.169, .060, .064],
        [-.086, .064, .072], [-.019, .066, .076], [.024, .058, .067], [.051, .035, .047], [.056, .016, .027],
    ];
    const lower = [
        [-.217, .037, .040], [-.194, .044, .045], [-.161, .044, .049],
        [-.101, .052, .054], [-.043, .057, .062], [.005, .057, .061], [.027, .046, .051],
    ];
    piece(arm, profileGeometry(upper), materials.knit);
    piece(arm.userData.forearm, profileGeometry(lower), materials.knit);
    const cuff = buildSurface(3, (row, angle) => {
        const radius = [.037, .040, .044][row];
        return [Math.sin(angle) * radius, -.224 + row * .014 + Math.cos(angle * 9) * .0022,
            Math.cos(angle) * (radius + .003)];
    });
    piece(arm.userData.forearm, cuff, materials.knitTrim);
}

function denimSeam(profile, shape, angle) {
    const geometry = buildSurface(profile.length, (row, theta, v) => {
        const [y, width, depth] = profile[row];
        const offset = angle + (theta / tau - .5) * .029;
        const fold = 1 + shape(offset, v);
        return [
            Math.sin(offset) * (width + .0026) * fold,
            y,
            Math.cos(offset) * (depth + .0026) * fold,
        ];
    }, 1);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) {
        uv.setX(i, (angle + (uv.getX(i) - .5) * .029) / tau);
    }
    return geometry;
}

function skirt(group, materials, gingham) {
    const profile = gingham
        ? [[.435, .230, .178], [.446, .233, .177], [.495, .219, .163], [.565, .204, .149],
            [.640, .195, .136], [.725, .187, .129], [.801, .184, .125], [.864, .157, .116],
            [.892, .128, .093]]
        : [[.472, .241, .191], [.489, .241, .187], [.550, .211, .169], [.615, .190, .142],
            [.687, .193, .138], [.762, .188, .134], [.836, .174, .126], [.895, .145, .110],
            [.933, .134, .098]];
    const shape = (theta, v) => {
        const folds = gingham ? 6 : 9;
        const amplitude = gingham ? .022 : .071;
        return (1 - v) ** 1.4 * (amplitude * Math.cos(theta * folds + v * 1.7)
            + .016 * Math.sin(theta * 11 - v));
    };
    const geometry = profileGeometry(profile, shape);
    const cloth = piece(group, geometry, gingham ? materials.denim : materials.dotted);
    const [hem, width, depth] = profile[0];
    const trimProfile = [[hem, width + .0018, depth + .0018], [hem + .010, width + .003, depth + .003]];
    const trim = profileGeometry(trimProfile, (theta) => shape(theta, 0));
    const hemBand = piece(group, trim, gingham ? materials.denimSeam : materials.oliveTrim);
    const surfaces = [cloth, hemBand];
    if (gingham) {
        for (const angle of [0, Math.PI]) {
            surfaces.push(piece(group, denimSeam(profile, shape, angle), materials.denimSeam));
        }
    }
    for (const object of surfaces) {
        object.frustumCulled = false;
        object.geometry.getAttribute('position').setUsage(THREE.DynamicDrawUsage);
    }
    return surfaces.map(({ geometry: surface }) => ({
        surface,
        rest: surface.attributes.position.array.slice(),
        trim: surface === trim,
    }));
}

function moveSkirt(panels, time, motion, seat, swing, legs) {
    const left = legs[0].thigh.rotation.x;
    const right = legs[1].thigh.rotation.x;
    for (const { surface, rest, trim } of panels) {
        const positions = surface.attributes.position;
        const uv = surface.attributes.uv;
        for (let index = 0; index < positions.count; index += 1) {
            const theta = uv.getX(index) * tau;
            const sin = Math.sin(theta);
            const cos = Math.cos(theta);
            const front = Math.max(0, -cos);
            const back = Math.max(0, cos);
            const t = trim ? 1 : 1 - uv.getY(index);
            const sideRotation = THREE.MathUtils.lerp(left, right, .50 + sin * .50);
            const walkFlex = sideRotation - seat * 1.10;
            const gait = -.28 * Math.sin(walkFlex) * (front ** .7 + back ** .7) * t ** 1.55;
            const air = .014 * Math.sin(theta * 3 + time * 2) + swing * .019 * sin;
            const y = rest[index * 3 + 1] + t ** 2 * (air + .006 * motion * Math.sin(theta * 6 - time * 6));
            const x = rest[index * 3] * (1 + seat * .25 * t) + .018 * swing * t ** 2;
            const z = rest[index * 3 + 2] + gait;
            // The front rests over the raised thighs while the back of the skirt hangs toward the broom.
            const seatPitch = seat * t ** .48 * (.79 + .32 * front);
            const seatedY = .826 + (y - .826) * Math.cos(seatPitch) - z * Math.sin(seatPitch);
            const seatedZ = (y - .826) * Math.sin(seatPitch) + z * Math.cos(seatPitch);
            positions.setXYZ(index, x, seatedY, seatedZ);
        }
        positions.needsUpdate = true;
        surface.computeVertexNormals();
    }
}

export function buildTravelerOutfit(materials, look) {
    const group = new THREE.Group();
    const gingham = look === 'gingham';
    const panels = skirt(group, materials, gingham);
    neckline(group, materials);
    let tassel = null;
    if (gingham) {
        blouse(group, materials);
    } else {
        buildCardigan(group, materials);
        tassel = shoulderBag(group, materials);
    }
    return {
        group,
        dressArms(arms) {
            for (const [index, arm] of arms.entries()) {
                sleeve(arm, materials, gingham, index === 0 ? -1 : 1);
            }
        },
        animate(time, motion, seat, swing, legs) {
            moveSkirt(panels, time, motion, seat, swing, legs);
            if (tassel) {
                tassel.rotation.z = swing * .37 + .055 * Math.sin(time * 4.6);
                tassel.rotation.x = .16 * motion + .10 * Math.sin(time * 3.1);
            }
        },
    };
}
