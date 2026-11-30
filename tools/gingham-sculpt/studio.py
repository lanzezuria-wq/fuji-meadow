"""Build an editable Blender study and render consistent character review views."""
import argparse
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pigments import make_pigments

POSES = {"neutral": 1, "lake": 25, "smile": 49}


def material(name, rgb, roughness):
    pigment = bpy.data.materials.new(name)
    color = (*rgb, 1)
    pigment.diffuse_color = color
    pigment.use_nodes = True
    surface = pigment.node_tree.nodes.get("Principled BSDF")
    surface.inputs["Base Color"].default_value = color
    surface.inputs["Roughness"].default_value = roughness
    return pigment


def aim(object_, target):
    direction = Vector(target) - object_.location
    object_.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def area_light(name, position, size, power, color, target):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.shape = "DISK"
    data.size = size
    data.color = color
    object_ = bpy.data.objects.new(name, data)
    object_.location = position
    aim(object_, target)
    bpy.context.scene.collection.objects.link(object_)


def camera(name, position, target, span):
    data = bpy.data.cameras.new(name)
    data.type = "ORTHO"
    data.ortho_scale = span
    object_ = bpy.data.objects.new(name, data)
    object_.location = position
    aim(object_, target)
    bpy.context.scene.collection.objects.link(object_)
    return object_


def add_backdrop(surface):
    profile = [
        (5.5, -.003), (5.85, .019), (6.19, .107), (6.50, .252),
        (6.75, .45), (6.94, .70), (7.06, 1.0), (7.11, 1.32), (7.12, 5.0),
    ]
    divisions = 64
    points = []
    faces = []
    for row, (radius, height) in enumerate(profile):
        for segment in range(divisions):
            angle = math.tau * segment / divisions
            points.append((radius * math.cos(angle), radius * math.sin(angle), height))
            if row > 0:
                lower = (row - 1) * divisions
                upper = row * divisions
                neighbor = (segment + 1) % divisions
                faces.append((lower + segment, upper + segment, upper + neighbor, lower + neighbor))
    mesh = bpy.data.meshes.new("Cyclorama")
    mesh.from_pydata(points, [], faces)
    mesh.update()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    backdrop = bpy.data.objects.new("Cyclorama", mesh)
    backdrop.data.materials.append(surface)
    bpy.context.scene.collection.objects.link(backdrop)


def setup_studio(scene, draft):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 13 if draft else 25
    scene.cycles.adaptive_threshold = .045
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = .0
    world = bpy.data.worlds.new("Warm studio fill")
    world.use_nodes = True
    ambient = world.node_tree.nodes["Background"]
    ambient.inputs[0].default_value = (.45, .48, .54, 1)
    ambient.inputs[1].default_value = .25
    scene.world = world

    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -.004))
    floor = bpy.context.object
    floor.name = "Review stage"
    surface = material("Studio matte floor", (.83, .71, .56), .95)
    backdrop_shader = surface.node_tree.nodes.new('ShaderNodeEmission')
    backdrop_shader.inputs[0].default_value = (.935, .847, .718, 1.)
    blend = surface.node_tree.nodes.new('ShaderNodeMixShader')
    blend.inputs[0].default_value = .91
    surface.node_tree.links.new(surface.node_tree.nodes['Principled BSDF'].outputs[0], blend.inputs[1])
    surface.node_tree.links.new(backdrop_shader.outputs[0], blend.inputs[2])
    surface.node_tree.links.new(blend.outputs[0], surface.node_tree.nodes['Material Output'].inputs[0])
    floor.data.materials.append(surface)
    add_backdrop(surface)

    area_light("Broad key", (-2.0, -3.2, 4.0), 2.7, 350, (1, .914, .804), (0, 0, 1.1))
    area_light("Soft fill", (2.2, -1.35, 2.6), 2.8, 130, (.835, .906, 1), (0, 0, 1.3))
    area_light("Separation", (.8, 2.5, 3.0), 1.7, 230, (1, .88, .76), (0, 0, 1.2))
    area_light("Back fill", (-1.6, 2.75, 2.1), 2.5, 98, (.88, .92, 1), (0, 0, 1.0))


def make_cameras():
    z_center = .825
    return {
        "front": camera("Body · Front", (0, -5, 1.14), (0, 0, z_center), 1.88),
        "side": camera("Body · Right", (5, 0, 1.14), (0, 0, z_center), 1.88),
        "back": camera("Body · Back", (0, 5, 1.14), (0, 0, z_center), 1.88),
        "face": camera("Face · Three-quarter", (.72, -2.9, 1.61), (0, -.035, 1.501), .435),
    }


def write_expression_keys(scene, set_expression):
    meshes = [mesh.shape_keys for mesh in bpy.data.meshes if mesh.shape_keys]
    animated = []
    for owner in scene.objects:
        animated.extend((owner, channel) for channel in ("location", "rotation_euler"))
    for keys in meshes:
        animated.extend((block, "value") for block in tuple(keys.key_blocks)[1:])

    values = {}
    for name in POSES:
        set_expression(name)
        current = []
        for owner, channel in animated:
            data = getattr(owner, channel)
            current.append(data if channel == "value" else tuple(data))
        values[name] = current

    variable = [
        index
        for index in range(len(animated))
        if any(values[name][index] != values["neutral"][index] for name in POSES)
    ]
    if not meshes or not variable:
        raise RuntimeError("The study must contain editable expressions and moving eye controls.")
    labels = {"neutral": "放松", "lake": "望湖", "smile": "轻笑"}
    for name, frame in POSES.items():
        scene.timeline_markers.new(labels[name], frame=frame)
        for index in variable:
            owner, channel = animated[index]
            setattr(owner, channel, values[name][index])
            owner.keyframe_insert(data_path=channel, frame=frame)
    scene.frame_start = 1
    scene.frame_end = 49
    scene.frame_set(1)
    print(f"Prepared {len(variable)} animated channels, {len(meshes)} shape-key meshes.", flush=True)


def render_review(scene, cameras, output, draft):
    prefix = "draft-" if draft else ""
    if draft:
        shots = [("01-正面", "front", 1), ("04-放松", "face", 1), ("06-轻笑", "face", 49)]
    else:
        shots = [
            ("01-正面", "front", 1),
            ("02-侧面", "side", 1),
            ("03-背面", "back", 1),
            ("04-放松", "face", 1),
            ("05-望湖", "face", 25),
            ("06-轻笑", "face", 49),
        ]
    for title, view, frame in shots:
        scene.camera = cameras[view]
        scene.frame_set(frame)
        width = 780 if view == "face" else 690
        height = 770 if view == "face" else 970
        scene.render.resolution_x = width
        scene.render.resolution_y = height
        scene.render.resolution_percentage = 53 if draft else 100
        scene.render.filepath = str(output / f"{prefix}{title}.png")
        bpy.ops.render.render(write_still=True)


def main():
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("--out", type=Path, required=True)
    arguments.add_argument("--draft", action="store_true")
    args = arguments.parse_args(sys.argv[sys.argv.index("--") + 1:])
    output = args.out.resolve()
    output.mkdir(parents=True, exist_ok=True)

    from body import build_body
    from face import build_face

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    palette = make_pigments()
    build_body(palette)
    set_expression = build_face(palette)
    write_expression_keys(scene, set_expression)
    setup_studio(scene, args.draft)
    cameras = make_cameras()
    scene.camera = cameras["front"]

    if not args.draft:
        scene.render.resolution_x = 690
        scene.render.resolution_y = 970
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(output / "红格衫角色-水彩.blend"))
    render_review(scene, cameras, output, args.draft)


if __name__ == "__main__":
    main()
