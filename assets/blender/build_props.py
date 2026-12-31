# Blender headless：砌城市道具包（樹 / 街燈 / 噴泉）export GLB 俾 Space 版用。
# 全部 mesh 名有前綴，遊戲嗰邊按名拎 geometry 做 InstancedMesh + 自己材質。
# 跑法：blender -b --python build_props.py
import bpy
import math
import os
import random
from mathutils import Vector

random.seed(42)
OUT_DIR = os.path.dirname(os.path.abspath(__file__))

# 清場
bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, roughness=0.85, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return m


MAT_TRUNK = material("trunk", (0.32, 0.2, 0.12), 0.95)
MAT_LEAF_A = material("leaf_a", (0.16, 0.42, 0.2), 0.9)
MAT_LEAF_B = material("leaf_b", (0.24, 0.55, 0.26), 0.9)
MAT_POLE = material("pole", (0.13, 0.15, 0.18), 0.45, 0.65)
MAT_GLASS = material("lamp_glass", (1.0, 0.93, 0.75), 0.25)
MAT_STONE = material("stone", (0.72, 0.74, 0.76), 0.62)
MAT_STONE_D = material("stone_dark", (0.5, 0.53, 0.57), 0.7)
MAT_WATER = material("water", (0.16, 0.62, 0.85), 0.12)


def finish(obj, name, mat, smooth=True):
    obj.name = name
    if mat:
        obj.data.materials.append(mat)
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def join_objects(objs, name, mat):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    return finish(bpy.context.active_object, name, mat)


def tapered_cylinder(name, loc, r_bottom, r_top, height, mat, verts=10, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts, radius1=r_bottom, radius2=r_top, depth=height, location=loc, rotation=rot)
    return finish(bpy.context.active_object, name, mat)


# ---------------- 樹：斜幹 + 分枝 + 噪點樹冠 ----------------
def build_tree(offset_x):
    parts = []
    # 主幹（微微傾斜，唔係直筒）
    trunk = tapered_cylinder("tmp", (offset_x, 0, 1.15), 0.3, 0.15, 2.3, None, verts=9,
                             rot=(0.045, 0.03, 0))
    parts.append(trunk)
    # 根部 flare
    root = tapered_cylinder("tmp", (offset_x, 0, 0.16), 0.46, 0.3, 0.34, None, verts=9)
    parts.append(root)
    # 三條分枝伸入樹冠
    for ang, tilt, length in [(0.4, 0.62, 1.5), (2.5, 0.55, 1.35), (4.4, 0.7, 1.25)]:
        dx, dy = math.cos(ang) * math.sin(tilt), math.sin(ang) * math.sin(tilt)
        mid = (offset_x + dx * length * 0.42, dy * length * 0.42, 2.15 + math.cos(tilt) * length * 0.42)
        branch = tapered_cylinder("tmp", mid, 0.11, 0.045, length, None, verts=7,
                                  rot=(tilt * math.cos(ang + math.pi / 2) * 0 + tilt * math.sin(ang),
                                       -tilt * math.cos(ang), 0))
        parts.append(branch)
    join_objects(parts, "tree_trunk", MAT_TRUNK)

    # 樹冠：5 個 ico 球噪點位移，兩個綠色層次
    blobs_a, blobs_b = [], []
    blob_defs = [
        (0, 0, 3.55, 1.62, "a"), (0.95, 0.35, 3.1, 1.12, "b"), (-0.92, -0.3, 3.2, 1.05, "a"),
        (0.3, -0.85, 3.3, 1.0, "b"), (-0.35, 0.8, 3.85, 1.08, "b"), (0.05, 0.1, 4.35, 0.92, "a"),
    ]
    for bx, by, bz, r, kind in blob_defs:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=r,
                                              location=(offset_x + bx, by, bz))
        blob = bpy.context.active_object
        # 噪點位移：樹冠唔係完美波，邊緣有凹凸
        tex = bpy.data.textures.new("leaf_noise", type="CLOUDS")
        tex.noise_scale = 0.55
        mod = blob.modifiers.new("disp", type="DISPLACE")
        mod.texture = tex
        mod.strength = 0.34
        mod.mid_level = 0.5
        bpy.context.view_layer.objects.active = blob
        bpy.ops.object.modifier_apply(modifier=mod.name)
        blob.scale = (1.0, 1.0, 0.86)
        bpy.ops.object.transform_apply(scale=True)
        (blobs_a if kind == "a" else blobs_b).append(blob)
    join_objects(blobs_a, "tree_leaf_a", MAT_LEAF_A)
    join_objects(blobs_b, "tree_leaf_b", MAT_LEAF_B)


# ---------------- 街燈：底座 + 漸幼燈柱 + 弧形燈臂 + 燈頭 ----------------
def build_lamp(offset_x):
    parts = []
    base = tapered_cylinder("tmp", (offset_x, 0, 0.28), 0.3, 0.2, 0.56, None, verts=12)
    parts.append(base)
    collar = tapered_cylinder("tmp", (offset_x, 0, 0.62), 0.17, 0.17, 0.14, None, verts=12)
    parts.append(collar)
    pole = tapered_cylinder("tmp", (offset_x, 0, 2.35), 0.105, 0.062, 3.5, None, verts=12)
    parts.append(pole)
    # 弧形燈臂：bezier curve 轉 mesh
    curve = bpy.data.curves.new("arm_curve", type="CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.05
    curve.bevel_resolution = 3
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(2)
    pts = [(offset_x, 0, 4.05), (offset_x + 0.55, 0, 4.42), (offset_x + 1.25, 0, 4.38)]
    for bp, co in zip(spline.bezier_points, pts):
        bp.co = co
        bp.handle_left_type = "AUTO"
        bp.handle_right_type = "AUTO"
    arm = bpy.data.objects.new("tmp", curve)
    bpy.context.collection.objects.link(arm)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.convert(target="MESH")
    parts.append(bpy.context.active_object)
    join_objects(parts, "lamp_pole", MAT_POLE)

    # 燈頭：拉長圓角盒 + 玻璃面
    bpy.ops.mesh.primitive_cube_add(size=1, location=(offset_x + 1.42, 0, 4.34))
    head = bpy.context.active_object
    head.scale = (0.62, 0.3, 0.17)
    bpy.ops.object.transform_apply(scale=True)
    bevel = head.modifiers.new("bev", type="BEVEL")
    bevel.width = 0.07
    bevel.segments = 3
    bpy.context.view_layer.objects.active = head
    bpy.ops.object.modifier_apply(modifier=bevel.name)
    finish(head, "lamp_head", MAT_POLE)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(offset_x + 1.42, 0, 4.24))
    glass = bpy.context.active_object
    glass.scale = (0.5, 0.22, 0.06)
    bpy.ops.object.transform_apply(scale=True)
    finish(glass, "lamp_glass", MAT_GLASS)


# ---------------- 噴泉：車削石盆 + 中柱 + 上層水盤 ----------------
def lathe(name, profile, mat, offset_x, segments=28):
    # profile: [(radius, z), ...] 由下而上，繞 Z 軸車削
    verts, faces = [], []
    for r, z in profile:
        for i in range(segments):
            a = (i / segments) * math.pi * 2
            verts.append((offset_x + math.cos(a) * r, math.sin(a) * r, z))
    for ring in range(len(profile) - 1):
        for i in range(segments):
            a = ring * segments + i
            b = ring * segments + (i + 1) % segments
            c = (ring + 1) * segments + (i + 1) % segments
            d = (ring + 1) * segments + i
            faces.append((a, b, c, d))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finish(obj, name, mat)


def build_fountain(offset_x):
    # 外盆：底座 -> 盆壁 -> 盆邊卷邊 -> 內壁落去水面
    lathe("fountain_basin", [
        (0.0, 0.02), (2.9, 0.02), (3.25, 0.14), (3.38, 0.5), (3.42, 0.92),
        (3.58, 1.06), (3.62, 1.22), (3.5, 1.34), (3.3, 1.3), (3.18, 1.08), (3.14, 0.86),
    ], MAT_STONE, offset_x)
    # 中柱 + 上層水盤 + 頂珠
    lathe("fountain_column", [
        (0.0, 0.7), (0.85, 0.7), (0.95, 0.9), (0.55, 1.1), (0.34, 1.5),
        (0.3, 2.05), (0.48, 2.2), (1.28, 2.34), (1.42, 2.5), (1.4, 2.64),
        (1.24, 2.62), (1.16, 2.5), (0.34, 2.44), (0.2, 2.72), (0.3, 2.92),
        (0.16, 3.14), (0.0, 3.3),
    ], MAT_STONE_D, offset_x)
    # 水面（遊戲嗰邊會換成流動水 shader）
    bpy.ops.mesh.primitive_circle_add(vertices=36, radius=3.16, fill_type="NGON",
                                      location=(offset_x, 0, 1.02))
    finish(bpy.context.active_object, "fountain_water", MAT_WATER, smooth=False)


build_tree(0)
build_lamp(8)
build_fountain(17)

# 每件道具歸返原點（遊戲按名拎 geometry，位置由遊戲決定）
for obj in bpy.data.objects:
    if obj.name.startswith("tree_"):
        obj.location.x -= 0
    elif obj.name.startswith("lamp_"):
        obj.location.x -= 8
    elif obj.name.startswith("fountain_"):
        obj.location.x -= 17

# 套用所有 transform 入 geometry，export 出嚟就係原點座標
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

glb_path = os.path.join(OUT_DIR, "props.glb")
bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", export_apply=True)
print("EXPORTED", glb_path, os.path.getsize(glb_path))
for obj in bpy.data.objects:
    if obj.type == "MESH":
        print("MESH", obj.name, len(obj.data.polygons), "polys")
