"""Draw the Silicon MCP terminal and patch panel. Run with Blender in background."""

import argparse
import math
import sys
from pathlib import Path

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

cli = argparse.ArgumentParser()
cli.add_argument("subject", choices=["terminal", "panel"])
cli.add_argument("file", type=Path)
cli.add_argument("--width", type=int, default=1680)
cli.add_argument("--samples", type=int, default=72)
cli.add_argument("--metal", action="store_true")
args = cli.parse_args(sys.argv[sys.argv.index("--") + 1 :])
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = args.samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 7
scene.render.film_transparent = True
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.quality = 94
scene.render.image_settings.color_mode = "RGBA"
scene.render.filepath = str(args.file.resolve())
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
if args.metal:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    for dev in prefs.devices:
        dev.use = dev.type == "METAL"
    scene.cycles.device = "GPU"

pi = math.pi
half = pi / 2
tau = pi * 2
sin, cos = math.sin, math.cos
front = (half, 0, 0)
side = (0, half, 0)
top = (0, 0, 0)


def paint(name, color, rough=0.42, metal=0, gloss=0, light=0, grain=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    rgb = [
        ((int(color[i : i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4)
    ] + [1]
    for key, value in [
        ("Base Color", rgb),
        ("Roughness", rough),
        ("Metallic", metal),
        ("Coat Weight", gloss),
        ("Coat Roughness", rough * 0.58),
        ("Emission Color", rgb),
        ("Emission Strength", light),
    ]:
        shader.inputs[key].default_value = value
    if grain:
        tree = mat.node_tree
        texture = tree.nodes.new("ShaderNodeTexNoise")
        texture.inputs["Scale"].default_value = 145
        texture.inputs["Detail"].default_value = 2.0
        bump = tree.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.14
        bump.inputs["Distance"].default_value = 0.009
        coord = tree.nodes.new("ShaderNodeTexCoord")
        tree.links.new(coord.outputs["Object"], texture.inputs["Vector"])
        tree.links.new(texture.outputs["Fac"], bump.inputs["Height"])
        tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return mat


cream = paint("Oyster ABS", "efede4", grain=True)
cap = paint("Ivory keycaps", "f9f7ee", grain=True)
plastic = paint("Putty", "dcdad1", grain=True)
trim = paint("Ash", "a3a4a3", grain=True)
gray = paint("Graphite", "737577", grain=True)
coal = paint("Powder coated black", "22252a", grain=True)
black = paint("Rubber", "101319", 0.54)
glass = paint("Smoked glass", "031122", 0.24, 0, 0.055)
glass.node_tree.nodes.get("Principled BSDF").inputs[
    "Specular IOR Level"
].default_value = 0.12
blue = paint("Ultramarine plastic", "113bf6", 0.31, 0, 0.18, grain=True)
cord = paint("Jacket", "0a34f4", 0.29, 0, 0.26)
orange = paint("Tangerine", "ff5b0b", 0.30, 0, 0.22)
brass = paint("Satin aluminum", "adb5bb", 0.26, 0.8)
led = paint("Power light", "71ffab", 0.25, 0, 0.4, 2.5)
ice = paint("Phosphor", "afffe0", 0.35, 0, 0, 1.6)
world = bpy.data.worlds.new("Daylight")
world.use_nodes = True
scene.world = world
world.node_tree.nodes.get("Background").inputs[0].default_value = (0.78, 0.84, 1.0, 1.0)
world.node_tree.nodes.get("Background").inputs[1].default_value = 0.36


def lights(pos, target, energy, size, tint, ratio=1):
    data = bpy.data.lights.new("Softbox", "AREA")
    data.energy = energy
    data.shape = "RECTANGLE"
    data.size = size
    data.size_y = size * ratio
    data.color = tint
    obj = bpy.data.objects.new("Softbox", data)
    scene.collection.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = (
        (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    )


lights((-4, -5, 8), (0, 0, 1), 1000, 4.3, (1.0, 0.96, 0.90))
lights((3, 3.5, 6), (0, 0, 1), 450, 4.1, (0.80, 0.88, 1))
lights((-1, -6, 2), (0, 0, 2), 74, 4.0, (0.96, 0.98, 1), 0.35)


def style(obj, mat, bevel=0, parent=None):
    obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    if bevel:
        for p in obj.data.polygons:
            p.use_smooth = True
        mod = obj.modifiers.new("Fillet", "BEVEL")
        mod.width = bevel
        mod.segments = 8 if bevel >= 0.05 else 4
        mod.harden_normals = True
        mod = obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
        mod.keep_sharp = True
    return obj


def mesh(verts, faces):
    data = bpy.data.meshes.new("Part")
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new("Part", data)
    scene.collection.objects.link(obj)
    return obj


def box(pos, size, mat, bevel=0.02, parent=None):
    x, y, z = [n / 2 for n in size]
    verts = [
        (-x, -y, -z),
        (x, -y, -z),
        (x, y, -z),
        (-x, y, -z),
        (-x, -y, z),
        (x, -y, z),
        (x, y, z),
        (-x, y, z),
    ]
    obj = mesh(
        verts,
        [
            (3, 2, 1, 0),
            (4, 5, 6, 7),
            (0, 1, 5, 4),
            (1, 2, 6, 5),
            (2, 3, 7, 6),
            (3, 0, 4, 7),
        ],
    )
    obj.location = pos
    return style(obj, mat, bevel, parent)


def cylinder(pos, r, d, mat, bevel=0.008, rot=front, parent=None):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=56, radius=r, depth=d, location=pos, rotation=rot
    )
    return style(bpy.context.object, mat, bevel, parent)


def words(text, pos, size, mat, rot=front, align="CENTER", parent=None):
    data = bpy.data.curves.new("Legend", "FONT")
    data.align_x = align
    data.align_y = "CENTER"
    data.body = text
    data.size = size
    data.extrude = 0.0006
    data.resolution_u = 5
    obj = bpy.data.objects.new("Legend", data)
    scene.collection.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = rot
    return style(obj, mat, 0, parent)


def pipe(points, r, mat, kind="BEZIER", parent=None):
    data = bpy.data.curves.new("Cable", "CURVE")
    data.dimensions = "3D"
    data.resolution_u = 28
    data.bevel_depth = r
    data.bevel_resolution = 6
    data.use_fill_caps = True
    spline = data.splines.new(kind)
    if kind == "BEZIER":
        spline.bezier_points.add(len(points) - 1)
        for p, v in zip(spline.bezier_points, points):
            p.co = v
            p.handle_left_type = p.handle_right_type = "AUTO"
    else:
        spline.points.add(len(points) - 1)
        for p, v in zip(spline.points, points):
            p.co = (*v, 1)
    obj = bpy.data.objects.new("Cable", data)
    scene.collection.objects.link(obj)
    return style(obj, mat, 0, parent)


def rounded(w, h, r):
    for quadrant in range(4):
        x = (w / 2 - r) * [1, -1, -1, 1][quadrant]
        z = (h / 2 - r) * [1, 1, -1, -1][quadrant]
        for j in range(17):
            t = half * (quadrant + j / 16)
            yield x + r * cos(t), z + r * sin(t)


def profile(pos, sections, mat, closed=False):
    # Rounded cross sections from back to front. The interior lip can turn back
    # into the housing to form a recessed bezel.
    verts = []
    for w, h, r, depth in sections:
        verts.extend((x, depth, z) for x, z in rounded(w, h, r))
    n = len(verts) // len(sections)
    faces = []
    for j in range(len(sections) - 1):
        for i in range(n):
            a = j * n + i
            b = j * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    if closed:
        faces.append(tuple(reversed(range(n))))
        faces.append(tuple(range(len(verts) - n, len(verts))))
    obj = mesh(verts, faces)
    for p in obj.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    obj.location = pos
    return style(obj, mat)


def badge(x, y, z, scale=1):
    box((x, y, z), (0.112 * scale, 0.014, 0.112 * scale), blue, 0.006)
    cylinder((x + 0.124 * scale, y, z), 0.064 * scale, 0.015, blue, 0.004)
    words(
        "Silicon MCP",
        (x + 0.239 * scale, y - 0.007, z + 0.001),
        0.158 * scale,
        coal,
        front,
        "LEFT",
    )


def monitor():
    # Foot, rear cabinet, gasket and front shell.
    box((0, 0, 0.09), (3.3, 1.95, 0.18), coal, 0.065)
    box((0, 0, 0.176), (3.55, 2.15, 0.20), trim, 0.08)
    box((0, 0.339, 1.933), (3.82, 1.89, 3.43), plastic, 0.22)
    box((0, -0.549, 1.935), (3.846, 0.205, 3.438), gray, 0.075)
    box((0, -0.875, 1.935), (3.89, 0.613, 3.49), cream, 0.18)
    # Air slots and their inset walls, on two planes of the cabinet.
    for j in range(12):
        y = -0.312 + j * 0.114
        box((1.902, y, 2.774), (0.021, 0.061, 1.08), gray, 0.01)
        box((1.909, y, 2.765), (0.012, 0.052, 1.055), coal, 0.005)
        box((0.98, y, 3.645), (1.25, 0.057, 0.011), gray, 0.005)
    for j in range(4):
        box((1.909, 0.59, 0.59 + j * 0.083), (0.019, 0.82, 0.04), gray, 0.009)
    # Screen border and inset smoked glass.
    z = 2.143
    profile(
        (0, 0, z),
        [
            (3.59, 2.503, 0.351, -1.16),
            (3.58, 2.493, 0.345, -1.23),
            (3.554, 2.464, 0.329, -1.267),
            (3.505, 2.42, 0.312, -1.298),
            (3.434, 2.35, 0.288, -1.31),
            (3.387, 2.308, 0.272, -1.308),
            (3.361, 2.28, 0.263, -1.30),
            (3.21, 2.13, 0.24, -1.198),
        ],
        cream,
    )
    profile(
        (0, 0, z),
        [
            (3.30, 2.215, 0.275, -1.231),
            (3.226, 2.141, 0.238, -1.237),
            (3.16, 2.075, 0.221, -1.22),
            (3.128, 2.05, 0.21, -1.195),
        ],
        coal,
    )
    profile(
        (0, 0, z),
        [
            (3.178, 2.087, 0.24, -1.184),
            (3.154, 2.073, 0.238, -1.202),
            (3.08, 2.012, 0.23, -1.222),
            (2.966, 1.93, 0.216, -1.241),
            (2.805, 1.84, 0.205, -1.254),
            (2.56, 1.686, 0.18, -1.259),
        ],
        glass,
        True,
    )
    badge(-1.54, -1.188, 0.601, 1.18)
    # Grille and a recessed power button.
    for i in range(11):
        x = 0.01 + i * 0.073
        box((x, -1.181, 0.595), (0.04, 0.014, 0.253), gray, 0.006)
        box((x, -1.19, 0.601), (0.029, 0.008, 0.233), coal, 0.003)
    cylinder((1.086, -1.184, 0.60), 0.061, 0.019, coal)
    cylinder((1.086, -1.20, 0.60), 0.041, 0.021, led)
    cylinder((1.483, -1.191, 0.6), 0.201, 0.02, gray)
    cylinder((1.483, -1.208, 0.6), 0.178, 0.023, black)
    cylinder((1.483, -1.253, 0.6), 0.153, 0.112, blue, 0.021)
    box((1.483, -1.311, 0.706), (0.018, 0.005, 0.063), cap, 0.002)
    # Coax connector with strain relief.
    for x, r, d, m in [
        (1.919, 0.194, 0.08, trim),
        (1.964, 0.161, 0.04, coal),
        (2.033, 0.122, 0.145, brass),
        (2.179, 0.142, 0.23, blue),
    ]:
        cylinder((x, -0.04, 0.75), r, d, m, 0.012, side)
    for j in range(4):
        cylinder(
            (2.3 + j * 0.052, -0.04, 0.75), 0.106 - 0.007 * j, 0.045, cord, 0.008, side
        )


def keyboard():
    kb = bpy.data.objects.new("Keyboard", None)
    scene.collection.objects.link(kb)
    kb.location = (0.015, -3.005, 0.182)
    kb.rotation_euler = (0.071, 0, 0.085)
    box((0, 0, -0.071), (4.108, 1.708, 0.133), trim, 0.055, kb)
    box((0, 0, 0.027), (4.15, 1.753, 0.205), cream, 0.094, kb)
    box((0, 0, 0.132), (3.947, 1.56, 0.04), gray, 0.019, kb)
    pitch = 0.297

    def key(cx, cy, width, color, label):
        w = width * pitch - 0.014
        h = pitch - 0.014
        obj = box((cx, cy, 0.245), (w, h, 0.205), color, 0.034, kb)
        for v in obj.data.vertices:
            if v.co.z > 0:
                v.co.x *= 1 - 0.057 / w
                v.co.y *= 1 - 0.049 / h
        if label:
            words(
                label,
                (cx, cy, 0.349),
                0.079 if len(label) > 1 else 0.102,
                cap if color in [blue, gray, orange] else coal,
                top,
                parent=kb,
            )

    rows = [
        [(1, "esc", orange), *[(1, k, cap) for k in "1234567890"], (2, "delete", trim)],
        [(1.46, "tab", trim), *[(1, k, cap) for k in "QWERTYUIOP"], (1.54, "/", cap)],
        [
            (1.78, "caps", trim),
            *[(1, k, cap) for k in "ASDFGHJKL"],
            (2.22, "return", blue),
        ],
        [
            (2.09, "shift", trim),
            *[(1, k, cap) for k in "ZXCVBNM,."],
            (1.91, "shift", trim),
        ],
        [
            (1.1, "ctrl", trim),
            (1.1, "alt", trim),
            (1.4, "cmd", trim),
            (5.2, "", blue),
            (1.2, "fn", trim),
            (1, "<", blue),
            (1, "v", blue),
            (1, ">", blue),
        ],
    ]
    for j, row in enumerate(rows):
        start = -6.5
        for width, label, color in row:
            key((start + width / 2) * pitch, (2 - j) * pitch, width, color, label)
            start += width
    cylinder((1.51, 0.925, 0.003), 0.104, 0.22, blue, 0.023, front, kb)
    # A telephone-style coiled lead with smooth tails at either end.
    bpy.context.view_layer.update()
    plug = kb.matrix_world @ Vector((1.51, 1.02, 0.003))
    pipe(
        [
            (2.389, -0.04, 0.75),
            (2.834, 0.016, 0.683),
            (3.14, -0.003, 0.410),
            (3.15, -0.41, 0.25),
        ],
        0.072,
        cord,
    )
    helix = []
    for j in range(7 * 48 + 1):
        t = j / (7 * 48)
        helix.append(
            (
                2.982 + 0.168 * cos(tau * 7 * t),
                -0.41 - 1.4 * t,
                0.25 + 0.168 * sin(tau * 7 * t),
            )
        )
    pipe(helix, 0.072, cord, "POLY")
    pipe(
        [
            helix[-1],
            (3.13, -2.005, 0.37),
            (2.88, -2.266, 0.182),
            (2.399, -2.156, 0.093),
            (2.078, -1.706, 0.134),
            (1.57, -1.558, 0.237),
            tuple(plug),
        ],
        0.072,
        cord,
    )


def shoot(pos, size, heading, elevation, ratio):
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0))
    floor = style(bpy.context.object, cap)
    floor.is_shadow_catcher = True
    data = bpy.data.cameras.new("Camera")
    cam = bpy.data.objects.new("Camera", data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    ray = Vector(
        (sin(heading) * cos(elevation), -cos(heading) * cos(elevation), sin(elevation))
    )
    cam.location = Vector(pos) + ray * 19
    cam.rotation_euler = (-ray).to_track_quat("-Z", "Y").to_euler()
    data.type = "ORTHO"
    data.ortho_scale = size
    scene.render.resolution_x = args.width
    scene.render.resolution_y = round(args.width / ratio)
    scene.render.resolution_percentage = 100
    bpy.context.view_layer.update()
    if args.subject == "terminal":
        for v in [
            (-1.56, -1.26, 3.17),
            (1.56, -1.26, 3.17),
            (-1.56, -1.26, 1.116),
            (1.56, -1.26, 1.116),
        ]:
            x, y, _ = world_to_camera_view(scene, cam, Vector(v))
            print(
                "screen",
                round(x * 1000, 2),
                round((1 - y) * 1000 / ratio, 2),
                flush=True,
            )
    bpy.ops.render.render(write_still=True)


def panel():
    # Three stackable half-rack units and two short patch leads.
    for row in range(3):
        z = 0.52 + row * 0.92
        for x in [-1.8, 1.8]:
            for y in [-0.76, 0.76]:
                cylinder((x, y, z - 0.43), 0.155, 0.18, black, 0.023, top)
        box((0, 0.043, z), (4.6, 2.21, 0.805), plastic, 0.118)
        box((0, -0.989, z), (4.62, 0.191, 0.798), cream, 0.08)
        box((0, -0.822, z), (4.58, 0.23, 0.786), trim, 0.04)
        for n in range(13):
            box((2.30, -0.461 + n * 0.114, z), (0.02, 0.054, 0.422), gray, 0.009)
        # Recessed jack sockets.
        for j in range(4):
            x = 0.254 + 0.526 * j
            cylinder((x, -1.093, z), 0.176, 0.032, trim, 0.012)
            cylinder((x, -1.12, z), 0.137, 0.044, brass, 0.011)
            cylinder((x, -1.142, z), 0.1, 0.012, black, 0.004)
        if row == 2:
            badge(-1.933, -1.089, z, 1.24)
        else:
            box((-1.066, -1.092, z), (1.866, 0.018, 0.444), gray, 0.008)
            box((-1.066, -1.106, z), (1.81, 0.022, 0.389), glass, 0.009)
            words(
                ">_   git1" if row == 1 else ">_   docs",
                (-1.825, -1.121, z),
                0.246,
                ice,
                front,
                "LEFT",
            )
            for n in range(row + 2):
                box(
                    (-0.363 - 0.078 * n, -1.127, z - 0.071 + 0.03 * n),
                    (0.046, 0.007, 0.051 + 0.06 * n),
                    led,
                    0.003,
                )
        for x in [-2.14, 2.14]:
            cylinder((x, -1.092, z), 0.045, 0.016, brass)
            box((x, -1.102, z), (0.052, 0.004, 0.009), gray, 0.002)
        for i in range(2):
            cylinder((1.95, -1.089, z + 0.248 * (i * 2 - 1)), 0.041, 0.018, coal)
            cylinder(
                (1.95, -1.102, z + 0.248 * (i * 2 - 1)),
                0.029,
                0.015,
                led if i else trim,
                0.006,
            )
    for j in range(15):
        y = -0.624 + j * 0.099
        for x in [-1.31, 1.31]:
            box((x, y, 2.762), (1.30, 0.047, 0.01), gray, 0.004)
    for x, z, material in [
        (0.254, 2.36, blue),
        (0.78, 0.52, blue),
        (1.306, 1.44, orange),
        (1.832, 2.36, orange),
    ]:
        cylinder((x, -1.243, z), 0.111, 0.259, material, 0.015)
        for u in range(4):
            cylinder(
                (x, -1.382 - u * 0.044, z), 0.099 - u * 0.007, 0.035, material, 0.006
            )
    pipe(
        [
            (0.254, -1.498, 2.36),
            (0.254, -1.83, 2.32),
            (0.311, -2.123, 2.084),
            (0.416, -2.266, 1.252),
            (0.518, -2.233, 0.472),
            (0.736, -2.12, 0.268),
            (0.803, -1.809, 0.419),
            (0.78, -1.497, 0.52),
        ],
        0.069,
        cord,
    )
    pipe(
        [
            (1.306, -1.498, 1.44),
            (1.306, -1.92, 1.402),
            (1.59, -2.076, 1.309),
            (2.288, -2.156, 1.607),
            (2.382, -2.002, 2.243),
            (2.132, -1.87, 2.396),
            (1.848, -1.718, 2.37),
            (1.832, -1.497, 2.36),
        ],
        0.069,
        orange,
    )


if args.subject == "terminal":
    monitor()
    keyboard()
    shoot((0.175, -1.118, 1.825), 7.71, 0.424, 0.422, 1.14)
else:
    panel()
    shoot((-0.08, -0.31, 1.36), 7.05, 0.48, 0.421, 1.458)
