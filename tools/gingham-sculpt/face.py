"""The gingham traveler's sculpted head, eyewear, hair, and facial poses."""

import math

import bpy
from mathutils import Vector

from pigments import linear, mix, painted_copy, set_paint


TAU = math.tau
ORIGIN = (0.0, -0.014, 1.392)
EYE_Z = 0.130
EYE_X = 0.044
MOUTH_Z = 0.064
PROFILE = (
    (0.000, 0.014, 0.051, 0.013),
    (0.009, 0.033, 0.071, 0.033),
    (0.020, 0.051, 0.077, 0.047),
    (0.038, 0.071, 0.080, 0.064),
    (0.056, 0.088, 0.084, 0.074),
    (0.080, 0.100, 0.086, 0.083),
    (0.104, 0.108, 0.087, 0.088),
    (0.131, 0.107, 0.085, 0.094),
    (0.150, 0.103, 0.088, 0.093),
    (0.172, 0.100, 0.090, 0.088),
    (0.195, 0.094, 0.085, 0.078),
    (0.218, 0.079, 0.074, 0.066),
    (0.233, 0.055, 0.048, 0.048),
    (0.244, 0.028, 0.027, 0.028),
    (0.248, 0.001, 0.001, 0.003),
)


def smooth_bump(value, center, radius):
    """Return a smooth, localized influence with no cutoff seam."""
    return math.exp(-((value - center) / radius) ** 2)


def blend(a, b, t):
    return a * (1.0 - t) + b * t


def interpolate(before, start, end, after, t):
    start_tangent = (end - before) * 0.5
    end_tangent = (after - start) * 0.5
    return start + t * (
        start_tangent + t * (3 * (end - start) - 2 * start_tangent - end_tangent
                             + t * (2 * (start - end) + start_tangent + end_tangent))
    )


def face_profile(z):
    for upper in range(1, len(PROFILE)):
        if z <= PROFILE[upper][0]:
            break
    low = max(0, upper - 1)
    previous = PROFILE[max(0, low - 1)]
    start, end = PROFILE[low], PROFILE[upper]
    following = PROFILE[min(len(PROFILE) - 1, upper + 1)]
    t = min(1.0, max(0.0, (z - start[0]) / (end[0] - start[0])))
    return tuple(interpolate(previous[i], start[i], end[i], following[i], t)
                 for i in range(1, 4))


def face_depth(x, z):
    """Sculpt the bridge, soft alar forms, muzzle, and cheek plane into the same skin."""
    width, depth, _ = face_profile(z)
    wrap = max(0.0, 1.0 - (x / max(0.001, width)) ** 2) ** 0.43
    nose_bridge = 0.009 * smooth_bump(x, 0.0, 0.017) * smooth_bump(z, 0.129, 0.033)
    nose_tip = 0.013 * smooth_bump(x, 0.0, 0.020) * smooth_bump(z, 0.102, 0.014)
    nostril = 0.008 * smooth_bump(abs(x), 0.013, 0.009) * smooth_bump(z, 0.095, 0.008)
    eye_socket = 0.009 * smooth_bump(abs(x), EYE_X, 0.025) * smooth_bump(z, EYE_Z, 0.014)
    cheek = 0.006 * smooth_bump(abs(x), 0.064, 0.030) * smooth_bump(z, 0.101, 0.030)
    brow = 0.005 * smooth_bump(abs(x), 0.049, 0.032) * smooth_bump(z, 0.149, 0.019)
    mouth = 0.005 * smooth_bump(x, 0.0, 0.049) * smooth_bump(z, MOUTH_Z, 0.017)
    return (-depth - nose_bridge - nose_tip - nostril - cheek - brow - mouth + eye_socket) * wrap


def form(name, vertices, polygons, material, parent):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], polygons)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(material)
    for polygon in data.polygons:
        polygon.use_smooth = True
    return obj


def rings(name, row_count, segments, point, material, parent, reverse=False, capped=True):
    vertices = [point(row / row_count, TAU * column / segments)
                for row in range(row_count + 1) for column in range(segments)]
    polygons = []
    for row in range(row_count):
        for column in range(segments):
            a = row * segments + column
            b = row * segments + (column + 1) % segments
            quad = (a, b, b + segments, a + segments)
            polygons.append(quad[::-1] if reverse else quad)
    if capped:
        bottom = tuple(range(segments))
        top = tuple(row_count * segments + i for i in range(segments))
        polygons.extend((bottom if reverse else bottom[::-1], top[::-1] if reverse else top))
    return form(name, vertices, polygons, material, parent)


def tube(name, points, radius, material, parent, closed=False):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions = '3D'
    data.bevel_depth = radius
    data.bevel_resolution = 3
    data.use_fill_caps = True
    spline = data.splines.new('POLY')
    spline.points.add(len(points) - 1)
    for point, (x, y, z) in zip(spline.points, points):
        point.co = (x, y, z, 1.0)
    spline.use_cyclic_u = closed
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(material)
    return obj


def add_key(obj, name, deform):
    if obj.data.shape_keys is None:
        obj.shape_key_add(name='Basis')
    key = obj.shape_key_add(name=name)
    for point in key.data:
        point.co = deform(*point.co)
    return key


def smile_motion(x, y, z):
    soft_corners = smooth_bump(abs(x), 0.025, 0.014) * smooth_bump(z, MOUTH_Z, 0.018)
    cheek_lift = (smooth_bump(abs(x), 0.059, 0.024)
                  * smooth_bump(z, 0.092, 0.032))
    front = min(1.0, max(0.0, -y / 0.060))
    tilt = 1.11 if x > 0.0 else 0.90
    return (
        x + math.copysign(0.0028 * front * soft_corners, x),
        y - front * (0.0027 * cheek_lift + 0.0005 * soft_corners),
        z + front * tilt * (0.0064 * soft_corners + 0.0038 * cheek_lift),
    )


def face_skin(root, materials):
    def point(v, angle):
        z = PROFILE[-1][0] * v
        width, _, rear = face_profile(z)
        x = width * math.sin(angle)
        cosine = math.cos(angle)
        y = face_depth(x, z) if cosine >= 0 else -rear * cosine
        chin = .013 * max(0., 1. - z / .052) ** 2
        return x, y, z + chin

    face = rings('Face · continuous sculpt', 80, 112, point, materials['skin'], root)
    painted_copy(face, 'Skin · peach wash')
    colors = []
    for vertex in face.data.vertices:
        x, y, z = vertex.co
        front = smooth_unit(-y / .052)
        blush = smooth_bump(abs(x), .069, .030) * smooth_bump(z, .100, .019)
        tip = smooth_bump(x, 0., .015) * smooth_bump(z, .097, .011)
        edge = smooth_bump(z, .19, .064) * smooth_bump(abs(x), .085, .032)
        colors.append(mix(linear('f7c69b'), linear('da946e'), front * (.40 * blush + .18 * tip + .25 * edge)))
    set_paint(face, colors)
    return add_key(face, 'Smile.CheekLift', smile_motion)


def almond_z(u, openness, upper):
    slope = 0.0025 * u
    rounded = max(0.0, 1.0 - u * u) ** 0.72
    peak = (0.0145 if upper else -0.0085) * openness
    return EYE_Z + slope + rounded * peak


def sphere_eye_depth(x, z, center):
    ellipse = (x - center) / 0.040
    vertical = (z - EYE_Z) / 0.027
    return -0.068 - 0.022 * math.sqrt(max(0.0, 1.0 - ellipse * ellipse - vertical * vertical))


def quad_panel(name, columns, rows, point, material, parent, flip=False):
    vertices = [point(column / columns, row / rows)
                for row in range(rows + 1) for column in range(columns + 1)]
    polygons = []
    for row in range(rows):
        for column in range(columns):
            a = row * (columns + 1) + column
            b = a + columns + 1
            quad = (a, a + 1, b + 1, b)
            polygons.append(quad[::-1] if flip else quad)
    return form(name, vertices, polygons, material, parent)


def eyelid_keys(obj, panel, opening, columns, rows):
    obj.shape_key_add(name='Basis')
    key = obj.shape_key_add(name='Lid.Narrow')
    for row in range(rows + 1):
        for column in range(columns + 1):
            index = row * (columns + 1) + column
            key.data[index].co = panel(column / columns, row / rows, opening)
    return key


def make_eye(root, materials, side):
    center = side * EYE_X
    names = ('Left' if side < 0 else 'Right')
    span = 0.026
    columns = 40

    def white(s, t, opening=1.0):
        u = 2.0 * s - 1.0
        x = center + side * span * u
        z = blend(almond_z(u, opening, False), almond_z(u, opening, True), t)
        depth = min(sphere_eye_depth(x, z, center), face_depth(x, z) - 0.002)
        return x, depth, z

    white_surface = quad_panel(
        names + ' sclera', columns, 10, white, materials['eye_white'], root, side < 0,
    )
    lid_keys = [eyelid_keys(white_surface, white, 0.34, columns, 10)]
    for upper in (False, True):
        border = ' upper eyelid skin' if upper else ' lower eyelid skin'
        extra = 0.0079 if upper else -0.0063

        def lid(s, t, opening=1.0, upper=upper, extra=extra):
            u = 2.0 * s - 1.0
            x, y, z = white(s, float(upper), opening)
            contour = max(0.0, 1.0 - u * u) ** 0.65
            z += extra * contour * t
            x += side * 0.0035 * u * t
            skin_depth = face_depth(x, z) + 0.0005
            y = blend(y - 0.0008, skin_depth, t)
            y -= math.sin(math.pi * t) * contour * 0.0019
            return x, y, z

        flip = (side < 0) != (not upper)
        surface = quad_panel(names + border, columns, 8, lid, materials['skin'], root, flip)
        lid_keys.append(eyelid_keys(surface, lid, 0.34, columns, 8))

    def upper_line(s, t, opening=1.0):
        x, y, z = white(s, 1.0, opening)
        thickness = 0.0023 * math.sin(math.pi * s) ** .69
        return x, y - 0.0011, z + thickness * (t - 0.30)

    lash = quad_panel(names + ' upper eyelid edge', columns, 2, upper_line, materials['pupil'], root, side < 0)
    lid_keys.append(eyelid_keys(lash, upper_line, 0.34, columns, 2))

    def add_disc(name, radius, material, layer, offset=(0.0, 0.0)):
        def point(v, angle):
            x = center + math.sin(angle) * radius * v + offset[0]
            z = EYE_Z + .0032 + math.cos(angle) * radius * v + offset[1]
            u = (x - center) / (span * side)
            z = min(almond_z(u, 1., True) - .0002, max(almond_z(u, 1., False) + .0002, z))
            depth = min(sphere_eye_depth(x, z, center), face_depth(x, z) - 0.002)
            return x, depth - layer, z

        mesh = rings(name, 14, 64, point, material, root, capped=False)
        if name.endswith(' iris'):
            painted_copy(mesh, names + ' honey iris wash')
            colors = []
            for vertex in mesh.data.vertices:
                x, _, z = vertex.co
                r = math.hypot(x - center, z - EYE_Z - .0032) / radius
                gold = smooth_unit((EYE_Z + .010 - z) / .019)
                tint = mix(linear('493021'), linear('b48451'), gold)
                colors.append(mix(tint, linear('513c2a'), smooth_unit((r - .79) / .19)))
            set_paint(mesh, colors)
        poses = {}
        for name, dx, dz, opening in (
            ('lake', -.012, -.0021, .92), ('smile', .0018, .0004, .79),
        ):
            def aim(x, y, z):
                x += dx
                z += dz
                u = (x - center) / (span * side)
                low = almond_z(u, opening, False)
                high = almond_z(u, opening, True)
                z = min(high - .0002, max(low + .0002, z))
                depth = min(sphere_eye_depth(x, z, center), face_depth(x, z) - .002)
                return x, depth - layer, z

            poses[name] = add_key(mesh, 'Gaze.' + name.capitalize(), aim)
        return poses

    gaze = (
        add_disc(names + ' iris', .0142, materials['iris'], .0012),
        add_disc(names + ' pupil', .0080, materials['pupil'], .0018),
        add_disc(names + ' catchlight', .0026, materials['eye_white'], .0026, (-.0035, .0041)),
    )

    def pose(name, opening):
        for key in lid_keys:
            key.value = (1.0 - opening) / .66
        for poses in gaze:
            for target, key in poses.items():
                key.value = float(name == target)

    return pose


def make_eyebrow(root, materials, side):
    def point(v, t):
        offset = 2.0 * v - 1.0
        x = side * (0.044 + 0.028 * offset)
        height = 0.156 + 0.0054 * (1.0 - (offset + 0.18) ** 2) - 0.0032 * offset
        thickness = 0.0030 * math.sin(math.pi * v) ** 0.68
        z = height + thickness * (2.0 * t - 1.0)
        return x, face_depth(x, z) - 0.0007, z

    brow = quad_panel('Sculpted brow', 40, 3, point, materials['brow'], root, side < 0)

    def raised(x, y, z):
        shift = 0.0045 * smooth_bump(abs(x), 0.034, 0.027)
        return x, face_depth(x, z + shift) - 0.0007, z + shift

    return add_key(brow, 'Brow.Lift', raised)


def make_mouth(root, materials):
    def seam_height(t):
        return MOUTH_Z + 0.0042 * t * t + 0.0005 * t

    keys = []
    for upper in (True, False):
        def point(s, t):
            across = s * 2.0 - 1.0
            x = 0.027 * across
            taper = max(0.0, 1.0 - across * across)
            bow = (0.72 + 0.28 * math.cos(13.7 * (abs(across) - 0.24))) if upper else 1.0
            height = (0.0024 if upper else -0.0034) * taper * bow
            z = seam_height(across) + height * t
            depth = face_depth(x, z) - 0.0005 - 0.0026 * math.sin(math.pi * t) * taper
            return x, depth, z

        name = 'Upper lip · cupid bow' if upper else 'Lower lip · softer plane'
        lip = quad_panel(name, 42, 7, point, materials['lip'], root, not upper)
        keys.append(add_key(lip, 'Smile.CornerPull', smile_motion))

    def crease(s, t):
        across = s * 2.0 - 1.0
        x = across * 0.027
        thickness = 0.00086 * max(0.0, 1.0 - across * across) ** 0.8
        z = seam_height(across) + (t - 0.5) * 2.0 * thickness
        return x, face_depth(x, z) - 0.00115, z

    line = quad_panel('Mouth contact line', 48, 2, crease, materials['brow'], root)
    keys.append(add_key(line, 'Smile.CornerPull', smile_motion))
    return keys


def nose_accents(root, material):
    for sign in (-1., 1.):
        def point(u, v):
            x = sign * (.0058 + .0068 * u)
            z = .094 - .0011 * math.sin(math.pi * u)
            z += (v - .5) * .00105 * math.sin(math.pi * u)
            return x, face_depth(x, z) - .00045, z

        quad_panel('Nose · nostril wash', 20, 2, point, material, root, flip=sign < 0.)


def make_glasses(root, material):
    for side in (-1.0, 1.0):
        points = []
        for i in range(96):
            angle = TAU * i / 96
            dx = 0.0405 * math.cos(angle)
            upper = math.sin(angle)
            x = side * EYE_X + dx
            y = -0.116 + side * dx * 0.16 + abs(upper) * 0.0013
            z = EYE_Z - 0.001 + 0.0330 * upper
            points.append((x, y, z))
        tube('Thin rounded eyewear rim', points, 0.00115, material, root, closed=True)
        temple = (
            (side * 0.0865, -0.109, EYE_Z + 0.008),
            (side * 0.1010, -0.055, EYE_Z + 0.009),
            (side * 0.1050, 0.004, EYE_Z + 0.010),
            (side * 0.1040, 0.028, EYE_Z + 0.003),
        )
        tube('Glasses temple arm', temple, 0.00140, material, root)
    bridge = [(blend(-0.009, 0.009, i / 20), -0.1165,
               0.131 + math.sin(math.pi * i / 20) * 0.0055) for i in range(21)]
    tube('Eyewear bridge', bridge, 0.00155, material, root)


def make_ears(root, materials):
    for side in (-1.0, 1.0):
        def outline(v, angle):
            polar = v * math.pi
            radius = math.sin(polar)
            x = side * (0.103 + 0.0085 * radius * math.cos(angle))
            y = -0.017 + 0.017 * radius * math.sin(angle)
            z = 0.109 + 0.029 * math.cos(polar)
            return x, y, z

        rings('Ear', 22, 28, outline, materials['skin'], root, reverse=side > 0)


def smooth_unit(value):
    t = max(0.0, min(value, 1.0))
    return t * t * (3.0 - 2.0 * t)


def scalp_point(v, angle):
    # Flow lines splay from the part and settle into broad S waves at the shoulders.
    side = math.sin(angle)
    cosine = math.cos(angle)
    spread = .67 * math.sin(angle) * (1. - v) ** 1.28
    a = angle - spread
    front = max(0., cosine)
    curtain = smooth_unit((1. - cosine - .12) / .73)
    hairline = .217 - .093 * abs(side) ** 1.40 + .003 * math.sin(4 * angle)
    ends = -.109 + .014 * math.cos(6 * angle + .4) + .009 * math.sin(11 * angle)
    edge = blend(hairline, ends, curtain)
    z = .268 - (.268 - edge) * (1. - math.cos(v * math.pi * .51))
    dome = math.sqrt(max(0., 1. - (max(0., z - .141) / .127) ** 2))
    fall = smooth_unit((.158 - z) / .20)
    a += fall * (.062 * math.sin(z * 39. + 4. * angle) + .038 * math.cos(z * 58. - angle))
    ripple = fall * (.006 * math.sin(18. * angle + z * 28.) + .004 * math.cos(9. * angle - z * 15.))
    width = dome * (.121 + .027 * fall + ripple)
    depth = dome * (.111 + .013 * fall + ripple)
    x = width * math.sin(a) + .003 * (1. - v)
    y = -depth * math.cos(a) + .008 * fall
    # The crown grows from a sagittal part running from the forehead to the back.
    # Tilting the upper dome along that seam gives the locks a sideways sweep.
    pitch = -.72 * cosine * (1. - v) ** 1.65
    local_y = y / .111
    local_z = (z - .141) / .127
    y = .111 * (local_y * math.cos(pitch) + local_z * math.sin(pitch))
    z = .141 + .127 * (local_z * math.cos(pitch) - local_y * math.sin(pitch))
    return x, y, z


def hair_wash(angle, v, seed=0.):
    ridge = angle + .019 * math.sin(4. * angle + v * 7. + seed)
    ribbon = .5 + .5 * math.cos(32. * ridge + .65 * math.sin(v * 9. + seed))
    fiber = .5 + .5 * math.cos(131. * ridge + .72 * math.sin(v * 12. + angle))
    gleam = (.38 + .62 * math.sin(v * math.pi) ** .6)
    tint = mix(linear('39291f'), linear('71513a'), .24 + ribbon * .47)
    return mix(tint, linear('916b48'), fiber ** 7 * gleam * .34)


def make_scalp(root, materials):
    rows = 100
    sectors = 420
    hair = rings('Hair · parted shoulder waves', rows, sectors, scalp_point,
                 materials['hair'], root, reverse=True, capped=False)
    painted_copy(hair, 'Hair · brushed chestnut')
    set_paint(hair, [hair_wash(TAU * col / sectors, row / rows)
                     for row in range(rows + 1) for col in range(sectors)])
    # Slim tapered curls depart from, then rejoin, the silhouette.
    for sign in (-1., 1.):
        for index, angle in enumerate((.79, .98, 1.17, 1.43, 1.67, 2.05, 2.66)):
            points = []
            for step in range(15):
                v = .24 + .76 * step / 14
                x, y, z = scalp_point(v, sign * angle)
                bend = math.sin(math.pi * step / 14)
                x += sign * (.004 + .011 * bend) * math.sin(v * 14. + index * .73)
                y -= .005 * bend
                z -= .010 * v ** 5
                width = .00035 + (.0025 + .002 * bend) * math.sin(math.pi * step / 14)
                points.append((x, y, z, width, width * .63))
            hair_lock(root, materials['hair_light'], points, 'Hair · loose wave')


def curve_sample(points, t):
    index = int(t)
    u = t - index
    low = min(len(points) - 1, index)
    previous = points[max(0, low - 1)]
    start = points[low]
    end = points[min(len(points) - 1, low + 1)]
    following = points[min(len(points) - 1, low + 2)]
    return tuple(interpolate(previous[i], start[i], end[i], following[i], u) for i in range(5))


def hair_lock(root, material, points, name):
    guide = Vector((0, -1, 0))

    def point(v, angle):
        t = v * (len(points) - 1)
        cx, cy, z, width, depth = curve_sample(points, t)
        center = Vector((cx, cy, z))
        before = Vector(curve_sample(points, max(0.0, t - 0.034))[:3])
        after = Vector(curve_sample(points, min(len(points) - 1, t + 0.034))[:3])
        tangent = (after - before).normalized()
        side_axis = tangent.cross(guide).normalized()
        depth_axis = side_axis.cross(tangent).normalized()
        return center + side_axis * math.cos(angle) * width + depth_axis * math.sin(angle) * depth

    return rings(name, 66, 26, point, material, root, reverse=True)


def make_hair(root, materials):
    make_scalp(root, materials)

    # Two thin sweeping forelocks cross the crown and curl toward the collar.
    for sign in (-1., 1.):
        for k in range(3):
            points = []
            for step in range(18):
                t = step / 17.
                angle = sign * (.08 + .92 * t ** .80 + k * .09)
                v = .13 + .87 * t
                x, y, z = scalp_point(v, angle)
                x += sign * (.003 + .004 * math.sin(9. * t + k))
                y -= .004 + .009 * t
                z -= (.030 + .012 * k) * t ** 3
                swell = math.sin(math.pi * t) ** .7
                points.append((x, y, z, .0005 + .0065 * swell, .0006 + .0030 * swell))
            hair_lock(root, materials['hair_light' if k == 1 else 'hair'], points,
                      'Hair · swept forelock')


def build_face(materials):
    root = bpy.data.objects.new('Gingham traveler · head pivot', None)
    bpy.context.collection.objects.link(root)
    root.location = ORIGIN
    smile_keys = [face_skin(root, materials), *make_mouth(root, materials)]
    eyes = [make_eye(root, materials, side) for side in (-1.0, 1.0)]
    eyebrows = [make_eyebrow(root, materials, side) for side in (-1.0, 1.0)]
    nose_accents(root, materials['nose_ink'])
    make_ears(root, materials)
    make_glasses(root, materials['frame'])
    make_hair(root, materials)

    def set_expression(name):
        opening, smile, lift_left, lift_right, angles = {
            'neutral': (1.00, 0.06, 0.02, 0.08, (0.00, 0.01, -0.02)),
            'lake': (0.92, 0.20, 0.29, 0.10, (-0.035, -0.05, -0.18)),
            'smile': (0.79, 0.86, 0.07, 0.18, (0.014, 0.075, 0.046)),
        }[name]
        for key in smile_keys:
            key.value = smile
        for pose_eye in eyes:
            pose_eye(name, opening)
        eyebrows[0].value = lift_left
        eyebrows[1].value = lift_right
        root.rotation_euler = angles

    set_expression('neutral')
    return set_expression
