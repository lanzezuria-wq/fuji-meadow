"""Prepare the selected textured character for Blender review and glTF delivery."""

import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def base_color_material(mesh):
    material = mesh.data.materials[0]
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    surface = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    input_ = surface.inputs['Base Color']
    if not input_.is_linked or input_.links[0].from_node.type != 'TEX_IMAGE':
        raise ValueError('The source model must have an image connected to Base Color.')
    texture = input_.links[0].from_node
    texture.image.name = 'Red gingham · Base Color'
    texture.image.colorspace_settings.name = 'sRGB'
    output = next(node for node in nodes if node.type == 'OUTPUT_MATERIAL')
    nodes.remove(surface)
    for node in tuple(nodes):
        if node not in (texture, output):
            nodes.remove(node)
    emission = nodes.new('ShaderNodeEmission')
    emission.location = (0, 80)
    transparent = nodes.new('ShaderNodeBsdfTransparent')
    transparent.location = (0, 275)
    ray = nodes.new('ShaderNodeLightPath')
    ray.location = (-265, 480)
    mix = nodes.new('ShaderNodeMixShader')
    mix.location = (250, 210)
    texture.location = (-320, 50)
    output.location = (485, 210)
    links.new(texture.outputs['Color'], emission.inputs['Color'])
    links.new(ray.outputs['Is Camera Ray'], mix.inputs[0])
    links.new(transparent.outputs[0], mix.inputs[1])
    links.new(emission.outputs[0], mix.inputs[2])
    links.new(mix.outputs[0], output.inputs['Surface'])
    material.name = 'Red gingham · Albedo'


def render_angles(scene, output, prefix):
    shots = (
        ('front', 0, .51, 1.35, 540, 680),
        ('side', 90, .51, 1.35, 540, 680),
        ('back', 180, .51, 1.35, 540, 680),
        ('face', 34, .978, .47, 580, 580),
    )
    for name, degrees, height, span, width, pixels_y in shots:
        angle = math.radians(degrees)
        camera = scene.camera
        camera.location = (3 * math.sin(angle), -3 * math.cos(angle), height)
        camera.rotation_euler = (Vector((0, 0, height)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera.data.ortho_scale = span
        scene.render.resolution_x = width
        scene.render.resolution_y = pixels_y
        scene.render.filepath = str(output / f'{prefix}-{name}.png')
        bpy.ops.render.render(write_still=True)


def prepare_review_camera(scene):
    data = bpy.data.cameras.new('Albedo review camera')
    data.type = 'ORTHO'
    camera = bpy.data.objects.new(data.name, data)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 4
    scene.cycles.max_bounces = 2
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'


def simplify(mesh, target):
    bpy.context.view_layer.objects.active = mesh
    modifier = mesh.modifiers.new(name='Review mesh reduction', type='DECIMATE')
    modifier.ratio = min(1., target / len(mesh.data.polygons))
    modifier.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    if not mesh.data.uv_layers or not mesh.data.polygons:
        raise RuntimeError('The reduced mesh is missing faces or its UV map.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--target', type=int, default=130_000)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    args.output.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.source), merge_vertices=True)
    meshes = [item for item in bpy.context.scene.objects if item.type == 'MESH']
    if len(meshes) != 1:
        raise ValueError('Expected one mesh in the selected Hunyuan export.')
    mesh = meshes[0]
    mesh.name = 'Gingham Traveler'
    base_color_material(mesh)

    scene = bpy.context.scene
    prepare_review_camera(scene)
    render_angles(scene, args.output, 'source')
    source_faces = len(mesh.data.polygons)
    simplify(mesh, args.target)
    print(f'Faces: {source_faces:,} → {len(mesh.data.polygons):,}', flush=True)
    render_angles(scene, args.output, 'preview')

    bpy.ops.object.select_all(action='DESELECT')
    mesh.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(args.output / '红格衫-反照率.glb'),
        export_format='GLB',
        use_selection=True,
        export_animations=False,
    )
    for image in tuple(bpy.data.images):
        if image.users == 0:
            bpy.data.images.remove(image)
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output / '红格衫-反照率.blend'))


if __name__ == '__main__':
    main()
