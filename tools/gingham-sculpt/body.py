"""Sculpted first-pass body and wardrobe for the red-gingham traveler."""

import math

import bpy
from mathutils import Vector


TAU = math.tau
SIDES = (-1, 1)


def make_mesh(name, vertices, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    subject = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(subject)
    mesh.materials.append(material)
    for face in mesh.polygons:
        face.use_smooth = True
    return subject


def cardinal(first, start, end, last, t):
    incoming = (end - first) * 0.5
    outgoing = (last - start) * 0.5
    return start + t * (
        incoming
        + t * (3 * (end - start) - 2 * incoming - outgoing
               + t * (2 * (start - end) + incoming + outgoing))
    )


def interpolate(wall, subdivisions):
    for index, first in enumerate(wall[:-1]):
        previous = wall[max(0, index - 1)]
        last = wall[index + 1]
        following = wall[min(len(wall) - 1, index + 2)]
        for sample in range(subdivisions):
            t = sample / subdivisions
            yield tuple(
                cardinal(a, b, c, d, t)
                for a, b, c, d in zip(previous, first, last, following, strict=True)
            )
    yield wall[-1]


def make_loft(name, rows, section, material, columns, caps=True):
    vertices = []
    faces = []
    for row, shape in enumerate(rows):
        for column in range(columns):
            next_column = (column + 1) % columns
            vertices.append(section(shape, column * TAU / columns))
            if row > 0:
                previous = (row - 1) * columns
                current = row * columns
                faces.append((
                    previous + column,
                    previous + next_column,
                    current + next_column,
                    current + column,
                ))
    if caps:
        faces.append(tuple(reversed(range(columns))))
        faces.append(tuple(range(len(vertices) - columns, len(vertices))))
    return make_mesh(name, vertices, faces, material)


def upright(name, rows, material, drape=None, columns=64, caps=True):
    def section(profile, angle):
        z, center_x, center_y, rx, ry = profile
        x = center_x + math.sin(angle) * max(0.001, rx)
        y = center_y - math.cos(angle) * max(0.001, ry)
        return drape(x, y, z, angle) if drape else (x, y, z)

    return make_loft(name, interpolate(rows, 4), section, material, columns, caps)


def sweep(name, rows, material, columns=24, subdivisions=4, reference=(1, 0, 0)):
    samples = list(interpolate(rows, subdivisions))
    rail = []
    reference = Vector(reference)
    for index, sample in enumerate(samples):
        center = Vector(sample[:3])
        previous = Vector(samples[max(index - 1, 0)][:3])
        following = Vector(samples[min(index + 1, len(samples) - 1)][:3])
        tangent = (following - previous).normalized()
        transverse = (reference - tangent * tangent.dot(reference)).normalized()
        normal = tangent.cross(transverse)
        rail.append((center, transverse, normal, max(.0005, sample[3]), max(.0005, sample[4])))

    def section(shape, angle):
        center, transverse, normal, radius, depth = shape
        return center + transverse * (math.sin(angle) * radius) - normal * (math.cos(angle) * depth)

    return make_loft(name, rail, section, material, columns)


def cord(name, points, radius, material):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = 12
    curve.bevel_depth = radius
    curve.bevel_resolution = 2
    path = curve.splines.new('BEZIER')
    path.bezier_points.add(len(points) - 1)
    for point, position in zip(path.bezier_points, points, strict=True):
        point.co = position
        point.handle_left_type = 'AUTO'
        point.handle_right_type = 'AUTO'
    subject = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(subject)
    curve.materials.append(material)
    return subject


def round_form(name, location, radius, material):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=24, ring_count=12, radius=1, location=location,
    )
    subject = bpy.context.object
    subject.name = name
    subject.scale = radius
    subject.data.materials.append(material)
    for face in subject.data.polygons:
        face.use_smooth = True
    return subject


def weld_sculpt(root, forms, voxel, smoothing):
    bpy.ops.object.select_all(action='DESELECT')
    for form in forms:
        form.select_set(True)
    root.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.object.join()
    root.data.remesh_voxel_size = voxel
    bpy.ops.object.voxel_remesh()
    smooth = root.modifiers.new('Soften the sculpted joins', 'SMOOTH')
    smooth.factor = .64
    smooth.iterations = smoothing
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    for face in root.data.polygons:
        face.use_smooth = True


def build_neck(material):
    upright('Continuous collarbone and throat', [
        (1.166, -.022, .009, .126, .074),
        (1.218, -.013, .002, .146, .085),
        (1.265, -.007, .000, .142, .074),
        (1.299, -.004, -.005, .119, .063),
        (1.328, -.002, -.005, .070, .049),
        (1.358, .000, -.005, .050, .044),
        (1.396, .000, -.012, .045, .045),
        (1.433, .000, -.014, .046, .038),
    ], material)


def blouse_drape(x, y, z, angle):
    front = max(0.0, math.cos(angle))
    side = math.sin(angle)
    peplum = max(0.0, 1 - (z - .874) / .122) ** 1.35
    ruffle = peplum * (.009 * math.sin(angle * 10 + .60) + .004 * math.cos(angle * 17))
    waist = math.exp(-((z - 1.019) / .077) ** 2)
    crease = waist * (.0035 * math.sin(125 * z - angle * 3)
                      + .002 * math.sin(178 * z + angle * 6))
    opening = max(0.0, (z - 1.216) / .125) ** 1.45
    z -= .096 * opening * front ** 23
    z -= side * (.008 + .004 * peplum)
    z += peplum * (.006 * math.sin(angle * 9 + .40) + .003 * math.cos(angle * 4))
    return x + side * (ruffle + crease), y - math.cos(angle) * (ruffle + crease), z


def collar_leaf(side, material):
    points = [
        (side * .046, -.045, 1.338 - side * .004),
        (side * .073, -.050, 1.323 - side * .006),
        (side * .088, -.070, 1.292 - side * .007),
        (side * .073, -.094, 1.237 - side * .006),
        (side * .022, -.099, 1.260 - side * .004),
        (side * .019, -.068, 1.299 - side * .003),
        (side * .054, -.090, 1.280 - side * .004),
    ]
    faces = []
    for index in range(6):
        faces.append((index, (index + 1) % 6, 6))
    collar = make_mesh('Folded collar leaf', points, faces, material)
    solid = collar.modifiers.new('Collar cloth thickness', 'SOLIDIFY')
    solid.thickness = .003
    solid.offset = .15
    seam = collar.modifiers.new('Rounded fold edges', 'BEVEL')
    seam.width = .0016
    seam.segments = 3


def build_blouse(materials):
    upright('Blouse and gathered peplum', [
        (.874, -.026, .001, .169, .125),
        (.891, -.026, .001, .170, .121),
        (.930, -.029, .002, .159, .111),
        (.976, -.034, -.001, .142, .100),
        (1.011, -.035, .002, .136, .096),
        (1.052, -.033, .004, .140, .099),
        (1.099, -.030, .006, .143, .105),
        (1.151, -.026, .006, .152, .117),
        (1.202, -.019, .007, .162, .110),
        (1.256, -.012, .008, .171, .091),
        (1.293, -.006, .008, .155, .079),
        (1.317, -.004, .005, .116, .068),
        (1.337, -.001, .002, .057, .049),
    ], materials['top'], blouse_drape, columns=88, caps=False)
    front_seam = [
        (-.025, -.129, .888),
        (-.036, -.111, .959),
        (-.036, -.101, 1.016),
        (-.028, -.117, 1.099),
        (-.022, -.121, 1.162),
        (-.015, -.104, 1.221),
    ]
    cord('Button placket', front_seam, .0021, materials['trim'])
    button_positions = [
        (-.016, -.107, 1.221),
        (-.022, -.120, 1.163),
        (-.028, -.106, 1.104),
        (-.034, -.101, 1.046),
        (-.035, -.106, .988),
        (-.031, -.118, .928),
    ]
    for position in button_positions:
        round_form('Blouse button', position, (.007, .0045, .007), materials['button'])
    for side in SIDES:
        collar_leaf(side, materials['collar'])


def build_sleeve(side, materials):
    rows = [
        (side * .120, .005, 1.270 - side * .010, .024, .037),
        (side * .142, .002, 1.274 - side * .010, .048, .061),
        (side * .164, .003, 1.235 - side * .010, .060, .061),
        (side * .181, .004, 1.199 - side * .011, .055, .056),
        (side * .189, .006, 1.176 - side * .010, .046, .049),
        (side * .190, .007, 1.173 - side * .010, .045, .049),
    ]
    sweep('Short sleeve with shoulder ease', rows, materials['top'])
    cuff = [
        (side * .185, .005, 1.181 - side * .010, .045, .050),
        (side * .190, .007, 1.176 - side * .010, .049, .052),
        (side * .191, .007, 1.171 - side * .010, .047, .050),
    ]
    sweep('Turned sleeve hem', cuff, materials['collar'])


def arm_profile(side):
    if side < 0:
        return [
            (-.148, .006, 1.259, .051, .050),
            (-.178, .006, 1.203, .049, .049),
            (-.194, .007, 1.141, .041, .044),
            (-.211, .020, 1.055, .037, .035),
            (-.218, .022, 1.016, .033, .035),
            (-.229, .006, .963, .037, .033),
            (-.235, -.020, .899, .030, .028),
            (-.235, -.039, .853, .024, .022),
        ]
    return [
        (.145, .008, 1.253, .051, .049),
        (.176, .010, 1.194, .050, .047),
        (.196, .012, 1.113, .043, .043),
        (.211, .021, 1.045, .038, .035),
        (.217, .024, 1.015, .035, .035),
        (.223, .005, .969, .036, .032),
        (.229, -.037, .921, .030, .027),
        (.222, -.073, .875, .023, .022),
    ]


def make_digit(name, start, direction, primary, depth, length, radius, offset, material):
    rows = []
    for fraction, width, curve in [
        (0.00, 1.00, 0.00),
        (.35, .93, .03),
        (.64, .77, .11),
        (.87, .73, .23),
        (1.00, .37, .34),
    ]:
        pos = start + direction * (length * fraction)
        pos += primary * (fraction * offset) + depth * (length * curve)
        rows.append((*pos, radius * width, radius * width * .84))
    return sweep(name, rows, material, columns=14, subdivisions=3, reference=primary)


def build_arm(side, materials):
    profile = arm_profile(side)
    before = Vector(profile[-2][:3])
    wrist = Vector(profile[-1][:3])
    direction = (wrist - before).normalized()
    primary = Vector((.78, -side * .60, .024))
    primary = (primary - direction * primary.dot(direction)).normalized()
    palm_side = direction.cross(primary) * side
    material = materials['skin']
    for depth, width, thickness in [
        (.013, .026, .021),
        (.032, .031, .0215),
        (.050, .028, .0165),
        (.057, .018, .0115),
    ]:
        tip = wrist + direction * depth
        profile.append((*tip, width, thickness))
    arm = sweep('Arm and palm', profile, material, columns=36, reference=primary)
    fingers = []
    for number, (offset, length, radius) in enumerate([
        (-.020, .040, .0078),
        (-.006, .052, .0081),
        (.008, .048, .0075),
        (.021, .037, .0068),
    ]):
        nail_base = wrist + direction * .045 + primary * (side * offset)
        fingers.append(make_digit(
            f'Finger {number + 1}', nail_base, direction, primary, palm_side,
            length, radius, side * (-.005 + number * .004), material,
        ))
    thumb_start = wrist + direction * .022 - primary * (side * .024) + palm_side * .006
    thumb_direction = (direction * .89 - primary * (side * .48) + palm_side * .16).normalized()
    fingers.append(make_digit(
        'Thumb', thumb_start, thumb_direction, primary, palm_side, .049, .010,
        side * .004, material,
    ))
    weld_sculpt(arm, fingers, .0023, 3)
    arm.name = 'Relaxed left arm' if side > 0 else 'Relaxed right arm'
    if side > 0:
        watch_start = wrist - direction * .011
        watch_end = wrist + direction * .002
        sweep('Watch band', [
            (*watch_start, .026, .024),
            (*watch_end, .026, .025),
        ], materials['watch'], columns=28)
        watch_face = watch_start + palm_side * -.026 + direction * .004
        round_form('Rounded watch case', watch_face,
                   (.018, .005, .016), materials['watch'])
        round_form('Watch dial', watch_face + Vector((0, -.003, 0)),
                   (.013, .0025, .012), materials['button'])


def skirt_drape(x, y, z, angle):
    depth = max(0.0, (.978 - z) / .514)
    latitude = math.sin(angle)
    fold = depth ** 1.35 * (
        .0065 * math.sin(angle * 5 + .50) + .0038 * math.sin(angle * 9 + .70 * z)
    )
    x += fold * latitude
    y -= fold * math.cos(angle)
    z += .015 * latitude - .004 * depth * math.sin(angle * 5 + z)
    return (x, y, z)


def build_skirt(materials):
    shape = [
        (.482, -.021, .009, .219, .147),
        (.490, -.021, .009, .220, .149),
        (.511, -.022, .009, .216, .148),
        (.568, -.024, .006, .198, .134),
        (.658, -.027, .005, .179, .119),
        (.744, -.029, .006, .171, .113),
        (.831, -.028, .007, .156, .107),
        (.899, -.031, .005, .141, .100),
        (.957, -.034, .004, .131, .095),
    ]
    skirt = upright('Denim A-line skirt', shape, materials['skirt'],
                    skirt_drape, columns=88, caps=False)
    solid = skirt.modifiers.new('Denim thickness', 'SOLIDIFY')
    solid.thickness = .004
    solid.offset = -1.0
    for side in (-1, 1):
        angle = 0 if side < 0 else math.pi
        points = []
        for z, x, y, width, depth in shape[:-1]:
            points.append(skirt_drape(x, y + side * (depth + .001), z, angle))
        cord('Denim center seam', points, .0018, materials['trim'])
    points = []
    for index in range(65):
        angle = index * TAU / 64
        x = -.021 + .220 * math.sin(angle)
        y = .009 - .149 * math.cos(angle)
        points.append(skirt_drape(x, y, .492, angle))
    cord('Denim hem seam', points, .0018, materials['trim'])


def leg_profile(side):
    if side < 0:
        return [
            (.073, -.074, -.019, .040, .041),
            (.120, -.074, -.014, .039, .040),
            (.184, -.073, -.015, .043, .048),
            (.255, -.079, -.014, .052, .060),
            (.327, -.079, -.017, .057, .063),
            (.390, -.076, -.027, .052, .056),
            (.441, -.078, -.041, .047, .047),
            (.496, -.085, -.037, .056, .051),
            (.556, -.090, -.021, .065, .064),
            (.649, -.096, .001, .074, .073),
        ]
    return [
        (.076, .108, .052, .038, .040),
        (.126, .106, .045, .038, .041),
        (.181, .101, .033, .044, .048),
        (.246, .087, .018, .051, .056),
        (.311, .074, .006, .055, .060),
        (.370, .065, -.007, .049, .057),
        (.425, .058, -.020, .046, .049),
        (.474, .054, -.021, .050, .052),
        (.538, .056, -.010, .061, .059),
        (.640, .057, .002, .072, .069),
    ]


def build_sock(side, leg, materials):
    x = leg[1][1]
    y = leg[1][2]
    rows = [
        (.068, x, y - .012, .044, .048),
        (.088, x, y - .007, .043, .046),
        (.111, x, y - .001, .042, .044),
        (.138, x, y - .004, .043, .046),
        (.157, x, y - .002, .044, .046),
        (.177 - side * .004, x, y - .002, .045, .048),
    ]

    def drape(px, py, z, angle):
        ripple = math.sin(z * 279 + angle * 2 + side * 1.4)
        wrinkle = max(0.0, .003 * ripple) * (.55 + .45 * math.sin(.5 * angle) ** 2)
        ribbing = .0006 * math.sin(angle * 35)
        return px + (wrinkle + ribbing) * math.sin(angle), py - wrinkle * math.cos(angle), z

    upright('Folded ankle sock', rows, materials['sock'], drape, caps=False)
    z, x, y, width, depth = rows[-1]
    upright('Scalloped sock cuff', [
        (z - .012, x, y, width, depth),
        (z - .008, x, y, width + .001, depth + .001),
        (z - .002, x, y, width + .001, depth + .001),
        (z, x, y, width, depth),
    ], materials['sock'], caps=False)


def make_shoe(side, ankle, materials):
    x, y = ankle[1:3]
    yaw = side * .150 + .046
    sine = math.sin(yaw)
    cosine = math.cos(yaw)

    def outline(profile, angle):
        z, shift, rx, ry = profile
        s = math.sin(angle)
        c = math.cos(angle)
        px = math.copysign(abs(s) ** .83, s) * rx * (.85 + .15 * c)
        py = shift - math.copysign(abs(c) ** .78, c) * ry
        return x + px * cosine - py * sine, y + px * sine + py * cosine, z

    layers = [
        (.004, -.049, .061, .117),
        (.011, -.049, .066, .121),
        (.021, -.049, .065, .122),
        (.028, -.049, .064, .120),
    ]
    make_loft('Loafer sole', interpolate(layers, 4), outline, materials['sole'], 64)
    welt = [
        (.025, -.049, .064, .120),
        (.030, -.049, .065, .120),
        (.035, -.049, .064, .118),
    ]
    make_loft('Leather welt', interpolate(welt, 4), outline, materials['trim'], 64)
    upper = [
        (.030, -.049, .063, .117),
        (.043, -.046, .063, .113),
        (.054, -.043, .060, .106),
        (.064, -.026, .057, .095),
        (.074, -.014, .052, .083),
        (.086, .003, .046, .064),
        (.091, .006, .043, .057),
    ]
    make_loft('Soft loafer upper', interpolate(upper, 4), outline, materials['shoe'], 64, False)
    cord('Raised toe stitch', [
        outline((.060, -.050, .048, .094), angle)
        for angle in (-1.05, -.78, -.45, 0, .45, .78, 1.05)
    ], .0020, materials['trim'])
    cord('Loafer saddle', [
        outline((.088, -.063, .054, .005), angle)
        for angle in (-math.pi / 2, -math.pi / 4, 0, math.pi / 4, math.pi / 2)
    ], .006, materials['shoe'])
    cord('Penny slot', [
        outline((.094, -.064, .023, .004), angle)
        for angle in (-math.pi / 2, 0, math.pi / 2)
    ], .0015, materials['sole'])


def build_body(materials):
    """Create the body in its relaxed standing pose, with the head added separately."""
    build_neck(materials['skin'])
    build_blouse(materials)
    build_skirt(materials)
    for side in SIDES:
        build_sleeve(side, materials)
        build_arm(side, materials)
        leg = leg_profile(side)
        upright('Weighted leg' if side < 0 else 'Relaxed leg', leg, materials['skin'])
        build_sock(side, leg, materials)
        make_shoe(side, leg[0], materials)
