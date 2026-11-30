"""Surface pigments for the red gingham illustrated character study."""

import bpy


def linear(hex_color):
    values = [int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in values)


def mix(a, b, factor):
    factor = max(0., min(1., factor))
    return tuple(x + factor * (y - x) for x, y in zip(a, b))


def set_paint(obj, colors):
    attr = obj.data.color_attributes.new(name='Watercolor', type='FLOAT_COLOR', domain='POINT')
    attr.data.foreach_set('color', [component for color in colors for component in (*color, 1.)])


def color_ramp(nodes, stops):
    node = nodes.new('ShaderNodeValToRGB')
    ramp = node.color_ramp
    for i, (value, color) in enumerate(stops):
        item = ramp.elements[i] if i < 2 else ramp.elements.new(value)
        item.position = value
        item.color = (*linear(color), 1.)
    return node


def cloth(nodes, links, check):
    coord = nodes.new('ShaderNodeTexCoord')
    if check:
        # Follow the front, sleeves and side seams with a continuous bias around the sides.
        parts = nodes.new('ShaderNodeVectorMath')
        parts.operation = 'DOT_PRODUCT'
        parts.inputs[1].default_value = (1., .72, 0.)
        links.new(coord.outputs['Object'], parts.inputs[0])
        vertical = nodes.new('ShaderNodeSeparateXYZ')
        links.new(coord.outputs['Object'], vertical.inputs[0])
        stripes = []
        for component in (parts.outputs['Value'], vertical.outputs['Z']):
            freq = nodes.new('ShaderNodeMath')
            freq.operation = 'MULTIPLY'
            freq.inputs[1].default_value = 610.
            links.new(component, freq.inputs[0])
            wave = nodes.new('ShaderNodeMath')
            wave.operation = 'SINE'
            links.new(freq.outputs[0], wave.inputs[0])
            stripes.append(wave)
        combine = nodes.new('ShaderNodeMath')
        combine.operation = 'MULTIPLY_ADD'
        combine.inputs[1].default_value = .237
        combine.inputs[2].default_value = .50
        total = nodes.new('ShaderNodeMath')
        total.operation = 'ADD'
        for i, wave in enumerate(stripes):
            links.new(wave.outputs[0], total.inputs[i])
        links.new(total.outputs[0], combine.inputs[0])
        ramp = color_ramp(nodes, [(0., '933c40'), (.58, 'c65a53'), (.95, 'ffcab2')])
        links.new(combine.outputs[0], ramp.inputs[0])
    else:
        grain = nodes.new('ShaderNodeTexNoise')
        grain.inputs['Scale'].default_value = 31.
        grain.inputs['Detail'].default_value = 4.
        links.new(coord.outputs['Object'], grain.inputs['Vector'])
        ramp = color_ramp(nodes, [(.22, '758187'), (.53, '899193'), (.78, 'a39e91')])
        links.new(grain.outputs['Fac'], ramp.inputs[0])
    return ramp.outputs[0]


SWATCHES = {
    'skin': 'f3c7a4', 'hair': '4d3326', 'hair_light': '644431', 'hair_shadow': '34251e',
    'frame': '50372b', 'eye_white': 'f4dec0', 'iris': '715039', 'pupil': '30231e',
    'nose_ink': 'b38260', 'lip': 'd5987b', 'brow': '61422e', 'top': 'c75c55', 'collar': 'bc514d',
    'skirt': '889499', 'sock': 'f6e6cd', 'shoe': '684936', 'sole': '473328',
    'trim': 'a88c66', 'button': 'fff0d2', 'watch': 'b8a07f',
}


def make_pigments():
    result = {}
    for name, hex_color in SWATCHES.items():
        mat = bpy.data.materials.new(name)
        result[name] = mat
        mat.diffuse_color = (*linear(hex_color), 1.)
        mat.use_nodes = True
        tree = mat.node_tree
        bsdf = tree.nodes.get('Principled BSDF')
        bsdf.inputs['Base Color'].default_value = mat.diffuse_color
        bsdf.inputs['Roughness'].default_value = .9
        bsdf.inputs['Specular IOR Level'].default_value = .12
        if name in ('top', 'collar', 'skirt'):
            source = cloth(tree.nodes, tree.links, name != 'skirt')
        else:
            source = None
        if source:
            tree.links.new(source, bsdf.inputs['Base Color'])
        # A local pigment fill keeps warm lit paper tones in shadow.
        emission = tree.nodes.new('ShaderNodeEmission')
        emission.inputs[0].default_value = mat.diffuse_color
        if source:
            tree.links.new(source, emission.inputs[0])
        pigment_mix = tree.nodes.new('ShaderNodeMixShader')
        pigment_mix.inputs[0].default_value = .73
        tree.links.new(bsdf.outputs[0], pigment_mix.inputs[1])
        tree.links.new(emission.outputs[0], pigment_mix.inputs[2])
        tree.links.new(pigment_mix.outputs[0], tree.nodes['Material Output'].inputs[0])
    return result


def painted_copy(obj, name):
    mat = obj.data.materials[0].copy()
    mat.name = name
    obj.data.materials[0] = mat
    nodes = mat.node_tree.nodes
    vertex = nodes.new('ShaderNodeVertexColor')
    vertex.layer_name = 'Watercolor'
    for shader in nodes:
        if shader.type in ('BSDF_PRINCIPLED', 'EMISSION'):
            socket = 'Base Color' if shader.type == 'BSDF_PRINCIPLED' else 'Color'
            mat.node_tree.links.new(vertex.outputs['Color'], shader.inputs[socket])
    return mat
