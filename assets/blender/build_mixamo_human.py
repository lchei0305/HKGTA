# Blender headless: Mixamo realistic human character + GTA animations -> GLB.
# Human proportions / real face / clothes textures, PS2 treatment on top:
# textures downscaled to 256px with closest interpolation, roughness 1.
#
# Run:
#   blender -b --python build_mixamo_human.py -- <character.fbx> <anim-dir> <out.glb> [out.blend]
# Animation FBXs in <anim-dir> are matched by filename keywords to clip names.
import bpy
import os
import sys

argv = sys.argv[sys.argv.index("--") + 1:]
CHAR_FBX = os.path.expanduser(argv[0])
ANIM_DIR = os.path.expanduser(argv[1])
OUT_GLB = os.path.expanduser(argv[2])
OUT_BLEND = os.path.expanduser(argv[3]) if len(argv) > 3 and not argv[3].startswith("--") else None
FLAGS = [a for a in argv if a.startswith("--")]

CLIP_KEYWORDS = [
    ("enter_car", ["entering_car", "getting_in_car", "opening_car_door"]),
    ("exit_car", ["exiting_car", "getting_out", "out_of_car"]),
    ("drive", ["driving"]),
    ("phone_talk", ["talking_on_a_cell_phone", "talking_on_phone", "on_phone"]),
    ("phone_walk", ["walking_while_texting", "texting", "looking_at_phone"]),
    ("aim", ["pistol_idle", "aim"]),
    ("shoot", ["shooting"]),
    ("reload", ["reloading", "reload"]),
    ("crouch_walk", ["crouched_walking", "crouch_walking", "crouch_walk"]),
    ("crouch_idle", ["crouching_idle", "crouch_idle"]),
    ("injured_walk", ["injured_walking", "injured"]),
    ("pickup", ["picking_up", "pick_up"]),
    ("push", ["pushing", "push"]),
    ("climb", ["climbing", "ladder"]),
    ("swim", ["swimming", "swim"]),
    ("sit", ["sitting_idle", "sitting"]),
    ("eat", ["eating"]),
    ("drink", ["drinking"]),
    ("fall", ["falling"]),
    ("get_up", ["getting_up"]),
    ("sprint", ["sprint"]),
    ("run", ["running"]),
    ("walk", ["walking"]),
    ("jump", ["jump"]),
    ("punch", ["punch"]),
    ("hit", ["hit_reaction"]),
    ("wave", ["waving"]),
    ("talk", ["talking"]),
    ("idle", ["breathing_idle", "idle"]),
]


def clip_name_for(filename):
    low = filename.lower().replace("-", "_").replace(" ", "_")
    for name, keys in CLIP_KEYWORDS:
        if any(k.replace(" ", "_") in low for k in keys):
            return name
    return os.path.splitext(filename)[0].lower().replace(" ", "_").replace("-", "_")


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=CHAR_FBX)
char_arm = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"][0]
print("CHARACTER armature", char_arm.name,
      "meshes", [o.name for o in bpy.context.scene.objects if o.type == "MESH"])

# PS2 treatment: crunch textures, flat rough materials
for img in bpy.data.images:
    if img.size[0] > 256 or img.size[1] > 256:
        img.scale(min(256, img.size[0]), min(256, img.size[1]))
    img.pack()
for mat in bpy.data.materials:
    if mat.use_nodes:
        for n in mat.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED":
                n.inputs["Roughness"].default_value = 1.0
                n.inputs["Metallic"].default_value = 0.0
                if "Specular IOR Level" in n.inputs:
                    n.inputs["Specular IOR Level"].default_value = 0.15
            if n.type == "TEX_IMAGE":
                n.interpolation = "Closest"

# HK street look: white polo -> black tee, jeans darker (tint via multiply)
for o in bpy.context.scene.objects:
    if "--keep-clothes" in FLAGS:
        break
    if o.type != "MESH" or not o.data.materials:
        continue
    tint = None
    def flag_tint(name, default):
        for a in FLAGS:
            if a.startswith(name + "="):
                h = a.split("=", 1)[1].lstrip("#")
                return tuple(int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4)) + (1.0,)
        return default
    if "Shirt" in o.name or "Sweater" in o.name or "Hoody" in o.name or "Suit" in o.name or "Coat" in o.name:
        tint = flag_tint("--shirt-tint", (0.055, 0.058, 0.070, 1.0))
    elif "Pants" in o.name or "Shorts" in o.name:
        tint = flag_tint("--pants-tint", (0.35, 0.38, 0.45, 1.0))
    if tint is None:
        continue
    mat = o.data.materials[0].copy()
    mat.name = o.name + "Mat"
    o.data.materials[0] = mat
    nt = mat.node_tree
    bsdf = [n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"][0]
    link = bsdf.inputs["Base Color"].links[0] if bsdf.inputs["Base Color"].links else None
    if link:
        mix = nt.nodes.new("ShaderNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        mix.inputs[2].default_value = tint
        nt.links.new(link.from_socket, mix.inputs[1])
        nt.links.new(mix.outputs[0], bsdf.inputs["Base Color"])

# --- Hong Kong look: hairstyle meshes (Brian is bald) ---
# Each style is a named mesh Hair_<style> skinned to the Head bone, sharing
# material HKHairMat. Game shows one at a time (default Hair_short) and
# recolours HKHairMat for hair colour. Bald = hide all.
head_verts = []
for o in bpy.context.scene.objects:
    if o.type != "MESH":
        continue
    gi = None
    for g in o.vertex_groups:
        if g.name.endswith(":Head"):
            gi = g.index
    if gi is None:
        continue
    for v in o.data.vertices:
        if any(gr.group == gi and gr.weight > 0.6 for gr in v.groups):
            head_verts.append(o.matrix_world @ v.co)
if head_verts and "--no-hairstyles" not in FLAGS:
    import bmesh
    xs = [v.x for v in head_verts]; ys = [v.y for v in head_verts]; zs = [v.z for v in head_verts]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    top, bottom = max(zs), min(zs)
    width, depth = max(xs) - min(xs), max(ys) - min(ys)
    height = top - bottom
    print("HEAD bbox centre", round(cx, 3), round(cy, 3),
          "z", round(bottom, 3), round(top, 3),
          "w", round(width, 3), "d", round(depth, 3))
    front_sign = -1.0
    for o in bpy.context.scene.objects:
        if "Eyelash" in o.name and o.type == "MESH":
            ey = sum((o.matrix_world @ v.co).y for v in o.data.vertices) / max(1, len(o.data.vertices))
            front_sign = -1.0 if ey < cy else 1.0
    hair_mat = bpy.data.materials.new("HKHairMat")
    hair_mat.use_nodes = True
    _b = hair_mat.node_tree.nodes["Principled BSDF"]
    _b.inputs["Roughness"].default_value = 0.55
    # Procedural strand texture: vertical streaks so hair reads as strands,
    # not a solid board. White/grey strands multiplied by material colour
    # in-game (HKHairMat colour = hair colour).
    import random as _rnd
    _rnd.seed(7)
    W = H = 256
    img = bpy.data.images.new("HKHairStrands", W, H, alpha=True)
    px = [0.0] * (W * H * 4)
    col_shade = []
    for x in range(W):
        base = 0.25 + 0.55 * abs(((x * 7) % 23) / 23.0 - 0.5) * 2
        if _rnd.random() < 0.06:
            base = 0.95  # highlight strand
        if _rnd.random() < 0.10:
            base = 0.08  # dark strand
        col_shade.append(base)
    for y in range(H):
        v = y / H
        for x in range(W):
            shade = col_shade[x] * (0.75 + 0.25 * v)
            i = (y * W + x) * 4
            px[i] = px[i + 1] = px[i + 2] = shade
            # strand tips: alpha breaks into separate strands near one edge
            tip = 1.0
            if v < 0.22:
                tip = 1.0 if ((x * 13) % 17) / 17.0 > (0.22 - v) * 3.2 else 0.0
            px[i + 3] = tip
    img.pixels = px
    img.pack()
    tex = hair_mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Linear"
    mix = hair_mat.node_tree.nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1.0
    # near-black default hair; game recolours by changing this mix colour
    mix.inputs[2].default_value = (0.05, 0.045, 0.045, 1.0)
    hair_mat.node_tree.links.new(tex.outputs["Color"], mix.inputs[1])
    hair_mat.node_tree.links.new(mix.outputs[0], _b.inputs["Base Color"])
    hair_mat.node_tree.links.new(tex.outputs["Alpha"], _b.inputs["Alpha"])
    hair_mat.blend_method = "BLEND"
    hair_mat.surface_render_method = "DITHERED"
    head_bone = [b.name for b in char_arm.data.bones if b.name.endswith(":Head")][0]

    def finish_hair(obj, name):
        obj.name = name
        obj.data.materials.clear()
        obj.data.materials.append(hair_mat)
        vg = obj.vertex_groups.new(name=head_bone)
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = char_arm
        return obj

    def make_cap(name, thick=1.0, front_line=0.78, back_line=0.38, lift=0.0):
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=20, ring_count=12, radius=1.0,
            location=(cx, cy - front_sign * depth * 0.06,
                      bottom + height * (0.62 + lift)))
        cap = bpy.context.active_object
        cap.scale = (width * 0.56 * thick, depth * 0.58 * thick, height * 0.52 * thick)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bm = bmesh.new(); bm.from_mesh(cap.data)
        kill = []
        for v in bm.verts:
            w = cap.matrix_world @ v.co
            rel_y = (w.y - cy) * front_sign
            hairline = bottom + height * (front_line if rel_y > depth * 0.18 else back_line)
            if w.z < hairline:
                kill.append(v)
        bmesh.ops.delete(bm, geom=kill, context="VERTS")
        bm.to_mesh(cap.data); bm.free()
        sol = cap.modifiers.new("Solidify", "SOLIDIFY")
        sol.thickness = 0.008
        bpy.context.view_layer.objects.active = cap
        bpy.ops.object.modifier_apply(modifier=sol.name)
        return finish_hair(cap, name)

    def add_part(kind, loc, scale, rot=(0, 0, 0)):
        if kind == "box":
            bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
        else:
            bpy.ops.mesh.primitive_cylinder_add(vertices=10, location=loc, rotation=rot)
        o = bpy.context.active_object
        o.scale = scale
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        if kind == "cyl":
            # taper: narrower towards bottom tip, slight forward bend
            zs = [v.co.z for v in o.data.vertices]
            z0, z1 = min(zs), max(zs)
            for v in o.data.vertices:
                t = (v.co.z - z0) / max(1e-6, z1 - z0)  # 0 bottom, 1 top
                v.co.x *= 0.45 + 0.55 * t
                v.co.y *= 0.6 + 0.4 * t
        return o

    def join_into(base, parts):
        bpy.ops.object.select_all(action="DESELECT")
        base.select_set(True)
        for o in parts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = base
        bpy.ops.object.join()
        # re-skin after join (vertex groups merged)
        for vg in list(base.vertex_groups):
            base.vertex_groups.remove(vg)
        vg = base.vertex_groups.new(name=head_bone)
        vg.add(list(range(len(base.data.vertices))), 1.0, "REPLACE")
        return base

    back_y = cy - front_sign * depth * 0.52
    front_y = cy + front_sign * depth * 0.50

    make_cap("Hair_short")
    make_cap("Hair_buzz", thick=0.94, front_line=0.86, back_line=0.52)
    # Centre part: cap + two front curtains
    cap = make_cap("Hair_centre_part", thick=1.04, front_line=0.70, back_line=0.34)
    parts = []
    for sx in (-1, 1):
        parts.append(add_part("cyl",
            (cx + sx * width * 0.44, front_y - front_sign * 0.035, bottom + height * 0.66),
            (width * 0.13, 0.010, height * 0.24),
            (front_sign * 0.10, sx * 0.30, 0)))
    join_into(cap, parts)
    # Long: cap + back panel to shoulders + side panels
    cap = make_cap("Hair_long", thick=1.05, front_line=0.74, back_line=0.30)
    parts = [add_part("cyl", (cx, back_y, bottom - height * 0.55),
                      (width * 0.48, 0.016, height * 0.95))]
    for sx in (-1, 1):
        parts.append(add_part("cyl",
            (cx + sx * width * 0.58, cy - front_sign * depth * 0.10, bottom - height * 0.30),
            (0.011, depth * 0.30, height * 0.70)))
    join_into(cap, parts)
    # Ponytail: cap + tail down the back
    cap = make_cap("Hair_ponytail", thick=1.02, front_line=0.76, back_line=0.40)
    tail = add_part("cyl", (cx, back_y - front_sign * 0.03, bottom - height * 0.35),
                    (0.035, 0.035, height * 0.85), (front_sign * 0.16, 0, 0))
    join_into(cap, [tail])
    # Mohawk: narrow ridge
    cap = make_cap("Hair_mohawk", thick=0.96, front_line=0.88, back_line=0.55)
    ridge = add_part("box", (cx, cy, top + height * 0.04),
                     (0.010, depth * 0.40, height * 0.13))
    join_into(cap, [ridge])
    # Side part （分界）: cap + swept fringe panel across forehead
    cap = make_cap("Hair_side_part", thick=1.03, front_line=0.72, back_line=0.36)
    sweep = add_part("cyl",
        (cx + width * 0.10, front_y - front_sign * 0.02, bottom + height * 0.80),
        (width * 0.46, 0.014, height * 0.16),
        (front_sign * 0.35, 0, -0.28))
    join_into(cap, [sweep])
    # Blunt fringe （齊陰）: cap with low straight fringe across forehead
    cap = make_cap("Hair_fringe", thick=1.04, front_line=0.66, back_line=0.34)
    fringe = add_part("cyl",
        (cx, front_y - front_sign * 0.015, bottom + height * 0.72),
        (width * 0.50, 0.014, height * 0.20),
        (front_sign * 0.22, 0, 0))
    join_into(cap, [fringe])
    print("HAIRSTYLES", [o.name for o in bpy.context.scene.objects
                         if o.name.startswith("Hair_")])

# Drop the character's own bundled action; GTA clips come from anim FBXs
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
if char_arm.animation_data:
    char_arm.animation_data.action = None

loaded = []
for fname in sorted(os.listdir(ANIM_DIR)):
    if not fname.lower().endswith(".fbx"):
        continue
    before = set(bpy.data.actions.keys())
    before_objs = set(bpy.context.scene.objects.keys())
    bpy.ops.import_scene.fbx(filepath=os.path.join(ANIM_DIR, fname))
    new_actions = [a for a in bpy.data.actions if a.name not in before]
    for o in list(bpy.context.scene.objects):
        if o.name not in before_objs:
            bpy.data.objects.remove(o, do_unlink=True)
    if not new_actions:
        print("NO ACTION in", fname)
        continue
    act = new_actions[0]
    act.name = clip_name_for(fname)
    act.use_fake_user = True
    for extra in new_actions[1:]:
        bpy.data.actions.remove(extra)
    loaded.append((fname, act.name))
    print("CLIP", fname, "->", act.name)

os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB, export_format="GLB",
    export_animations=True, export_skins=True, export_yup=True,
)
if OUT_BLEND:
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, compress=True)
print("BUILT", OUT_GLB, os.path.getsize(OUT_GLB), "clips", [c for _, c in loaded])
