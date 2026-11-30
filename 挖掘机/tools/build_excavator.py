# ============================================================
# 程序化挖掘机建模（Blender）—— 输出 art/excavator.blend + .glb
# 用法：
#   blender -b -P tools/build_excavator.py
#
# 坐标约定：+X 为车头方向，+Z 向上，单位为米。
# 吊臂/斗杆/挖斗挂在三个 Empty 关节上，供烘焙脚本摆姿势：
#   PivotBoom（肩关节）/ PivotStick（肘关节）/ PivotBucket（斗关节）
# 关节绕本地 Y 轴旋转，正角度 = 抬臂 / 收斗（具体方向可在烘焙时调）。
# ============================================================
import bpy
import os
import math
from mathutils import Vector

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(PROJECT, 'art')


# ---------------- 工具 ----------------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'


def make_mat(name, color, metallic=0.0, rough=0.5, emission=None):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (color[0], color[1], color[2], 1.0)
        bsdf.inputs['Metallic'].default_value = metallic
        bsdf.inputs['Roughness'].default_value = rough
        if emission:
            try:
                bsdf.inputs['Emission Color'].default_value = (emission[0], emission[1], emission[2], 1.0)
                bsdf.inputs['Emission Strength'].default_value = emission[3]
            except KeyError:
                pass
    return m


def attach(ob, parent):
    mw = ob.matrix_world.copy()
    ob.parent = parent
    ob.matrix_world = mw


def bevel(ob, width=0.02):
    if width <= 0:
        return
    mod = ob.modifiers.new('bev', 'BEVEL')
    mod.width = width
    mod.segments = 2
    mod.limit_method = 'ANGLE'
    mod.angle_limit = math.radians(40)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=mod.name)


def add_box(name, loc, size, material, rot=(0, 0, 0), parent=None, bev=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    ob = bpy.context.object
    ob.name = name
    ob.scale = (size[0], size[1], size[2])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.rotation_euler = rot
    ob.data.materials.append(material)
    bevel(ob, bev)
    if parent:
        attach(ob, parent)
    return ob


def add_cyl(name, loc, radius, depth, material, rot=(0, 0, 0), parent=None, verts=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, vertices=verts,
                                        location=loc, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    ob.data.materials.append(material)
    if parent:
        attach(ob, parent)
    return ob


def add_beam(name, p1, p2, width, height, material, parent=None, bev=0.02):
    p1 = Vector(p1)
    p2 = Vector(p2)
    d = p2 - p1
    length = d.length
    if length < 1e-6:
        return None
    mid = (p1 + p2) * 0.5
    ang = -math.atan2(d.z, d.x)
    return add_box(name, (mid.x, mid.y, mid.z), (length, width, height),
                   material, rot=(0, ang, 0), parent=parent, bev=bev)


def add_empty(name, loc, parent=None):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.empty_display_size = 0.15
    e.location = loc
    if parent:
        attach(e, parent)
    return e


# ---------------- 建模 ----------------
def build():
    reset()

    yellow = make_mat('PaintYellow', (0.80, 0.49, 0.03), 0.12, 0.42)
    yellow_d = make_mat('PaintYellowDark', (0.62, 0.36, 0.02), 0.1, 0.45)
    dark = make_mat('DarkSteel', (0.09, 0.09, 0.10), 0.3, 0.55)
    steel = make_mat('Steel', (0.55, 0.57, 0.60), 0.9, 0.28)
    rubber = make_mat('Rubber', (0.035, 0.035, 0.04), 0.0, 0.95)
    glass = make_mat('CabGlass', (0.07, 0.20, 0.28), 0.45, 0.08)
    rust = make_mat('Rust', (0.30, 0.16, 0.07), 0.1, 0.8)
    lamp = make_mat('Lamp', (1.0, 0.95, 0.75), 0.0, 0.2, emission=(1.0, 0.93, 0.7, 2.2))
    beacon = make_mat('Beacon', (0.95, 0.30, 0.05), 0.0, 0.35, emission=(1.0, 0.35, 0.05, 1.5))

    # ---------- 履带 ----------
    for side in (-0.95, 0.95):
        add_box('track_body', (0, side, 0.36), (3.10, 0.62, 0.50), rubber, bev=0.06)
        # 前后导向轮
        add_cyl('track_wheel_f', (1.56, side, 0.36), 0.34, 0.64, steel, rot=(math.pi / 2, 0, 0))
        add_cyl('track_wheel_r', (-1.56, side, 0.36), 0.34, 0.64, steel, rot=(math.pi / 2, 0, 0))
        # 负重轮
        for i in range(5):
            x = -1.0 + i * 0.5
            add_cyl('road_wheel', (x, side, 0.22), 0.17, 0.60, steel, rot=(math.pi / 2, 0, 0), verts=18)
        # 履带齿
        for i in range(13):
            x = -1.5 + i * 0.25
            for z in (0.10, 0.62):
                add_box('tread', (x, side, z), (0.15, 0.66, 0.055), dark, bev=0.008)
        for x in (-1.56, 1.56):
            for i in range(5):
                a = -0.9 + i * 0.45
                add_box('tread_arc', (x + math.cos(a) * 0.34, side, 0.36 + math.sin(a) * 0.34),
                        (0.12, 0.66, 0.05), dark, rot=(0, a, 0), bev=0.008)
        # 履带侧护板
        add_box('track_guard', (0, side * 1.0, 0.60), (2.6, 0.10, 0.16), yellow_d, bev=0.02)

    # ---------- 底盘 / 回转 ----------
    add_box('carbody', (0, 0, 0.82), (2.0, 1.55, 0.30), yellow_d, bev=0.04)
    add_cyl('turntable', (0, 0, 1.00), 0.72, 0.14, dark, verts=32)

    # ---------- 上部车体 ----------
    add_box('main_body', (0.05, -0.10, 1.30), (1.80, 1.35, 0.56), yellow, bev=0.04)
    add_box('belly', (0.05, -0.10, 1.58), (1.55, 1.15, 0.06), yellow_d, bev=0.015)
    # 配重
    add_box('counterweight', (-1.02, 0, 1.30), (0.52, 1.50, 0.66), dark, bev=0.05)
    for i in range(6):
        add_box('cw_stripe', (-1.30, -0.60 + i * 0.24, 1.30), (0.03, 0.10, 0.5),
                yellow if i % 2 == 0 else dark, bev=0.004)
    # 发动机罩 + 散热格栅
    add_box('hood', (-0.52, -0.28, 1.62), (1.05, 0.85, 0.16), yellow, bev=0.02)
    for i in range(6):
        add_box('vent', (-0.90 + i * 0.14, -0.28, 1.705), (0.06, 0.62, 0.012), dark, bev=0)
    add_cyl('exhaust', (-0.72, -0.48, 1.92), 0.065, 0.55, dark, verts=16)
    add_cyl('exhaust_cap', (-0.72, -0.48, 2.20), 0.085, 0.06, rust, verts=16)
    # 左侧油箱 + 工具箱
    add_box('tank', (-0.05, 0.62, 1.30), (0.75, 0.22, 0.42), yellow_d, bev=0.03)
    add_box('toolbox', (0.72, -0.62, 1.30), (0.34, 0.16, 0.30), dark, bev=0.02)

    # ---------- 驾驶室 ----------
    cab = (0.55, 0.38, 1.28)
    add_box('cab_base', cab, (1.02, 0.86, 0.14), yellow, bev=0.02)
    add_box('cab_glass_box', (cab[0], cab[1], 1.72), (0.94, 0.78, 0.80), glass, bev=0.015)
    add_box('cab_frame_low', (cab[0], cab[1], 1.35), (0.98, 0.82, 0.06), dark, bev=0.01)
    add_box('cab_frame_high', (cab[0], cab[1], 2.09), (0.98, 0.82, 0.05), dark, bev=0.01)
    add_box('cab_roof', (cab[0], cab[1], 2.15), (1.06, 0.90, 0.07), yellow, bev=0.02)
    for sx in (-0.45, 0.45):
        for sy in (-0.37, 0.37):
            add_box('cab_post', (cab[0] + sx, cab[1] + sy, 1.72), (0.06, 0.06, 0.84), yellow_d, bev=0.006)
    add_box('cab_door_frame', (cab[0] + 0.02, cab[1] + 0.40, 1.60), (0.90, 0.03, 0.58), yellow_d, bev=0.006)
    add_box('cab_step', (0.10, 0.68, 1.16), (0.34, 0.14, 0.05), dark, bev=0.01)
    # 车门分缝 / 门把手 / 后视镜
    add_box('cab_door_seam', (cab[0] - 0.18, cab[1] + 0.41, 1.66), (0.02, 0.02, 0.78), yellow_d, bev=0)
    add_box('cab_handle', (cab[0] + 0.22, cab[1] + 0.41, 1.52), (0.12, 0.04, 0.04), steel, bev=0.008)
    add_cyl('mirror_arm', (1.02, 0.80, 2.02), 0.018, 0.26, dark, rot=(0.5, 0, 0), verts=8)
    add_box('mirror', (1.06, 0.92, 1.92), (0.05, 0.16, 0.20), dark, bev=0.01)
    # 车身分缝 / 检修门
    for i in range(3):
        add_box('body_seam', (-0.52 + i * 0.50, -0.775, 1.30), (0.018, 0.012, 0.42), yellow_d, bev=0)
    add_box('body_door', (-0.50, -0.78, 1.30), (0.36, 0.02, 0.34), yellow_d, bev=0.008)
    add_box('body_badge', (0.48, -0.78, 1.46), (0.20, 0.02, 0.10), dark, bev=0.006)
    # 车顶灯 / 顶灯架
    add_box('lamp_bar', (0.92, 0.38, 2.22), (0.10, 0.78, 0.10), dark, bev=0.01)
    add_box('lamp_l', (0.97, 0.18, 2.22), (0.06, 0.16, 0.12), lamp, bev=0.01)
    add_box('lamp_r', (0.97, 0.58, 2.22), (0.06, 0.16, 0.12), lamp, bev=0.01)
    add_cyl('beacon', (0.30, 0.38, 2.24), 0.075, 0.14, beacon, verts=16)

    # ---------- 扶手 ----------
    for y in (0.86, -0.86):
        for x in (-0.95, 0.95):
            add_cyl('rail_post', (x, y, 1.58), 0.022, 0.36, steel, verts=10)
        add_cyl('rail_bar', (0, y, 1.76), 0.022, 1.9, steel, rot=(0, math.pi / 2, 0), verts=10)

    # ---------- 关节（吊臂在驾驶室右侧，符合真实布局） ----------
    B = (0.52, -0.12, 1.55)    # 肩关节
    E = (2.38, -0.12, 2.62)    # 肘关节
    S = (3.42, -0.12, 1.24)    # 斗关节
    add_box('boom_foot', (0.30, -0.12, 1.42), (0.46, 0.44, 0.30), yellow_d, bev=0.03)
    pivot_boom = add_empty('PivotBoom', B)
    pivot_stick = add_empty('PivotStick', E, parent=pivot_boom)
    pivot_bucket = add_empty('PivotBucket', S, parent=pivot_stick)

    # ---------- 吊臂（两段折线） ----------
    K = (1.62, 0.10, 2.42)
    add_beam('boom_1', B, K, 0.34, 0.46, yellow, parent=pivot_boom, bev=0.03)
    add_beam('boom_2', K, E, 0.30, 0.40, yellow, parent=pivot_boom, bev=0.03)
    add_box('boom_boss', B, (0.42, 0.44, 0.44), yellow_d, parent=pivot_boom, bev=0.03)
    add_box('elbow_boss', E, (0.36, 0.36, 0.36), yellow_d, parent=pivot_boom, bev=0.03)
    # 斗杆
    add_beam('stick', E, S, 0.26, 0.34, yellow, parent=pivot_stick, bev=0.025)
    add_box('stick_boss', S, (0.30, 0.30, 0.30), yellow_d, parent=pivot_stick, bev=0.02)

    # ---------- 液压缸（外置，侧向可见） ----------
    def ram(p1, p2, parent, r=0.075):
        p1v, p2v = Vector(p1), Vector(p2)
        mid = (p1v + p2v) * 0.5
        d = p2v - p1v
        ang = -math.atan2(d.z, d.x)
        add_cyl('ram_body', (p1v.x + d.x * 0.35, p1v.y, p1v.z + d.z * 0.35),
                r, d.length * 0.6, dark, rot=(0, ang + math.pi / 2, 0), parent=parent, verts=16)
        add_cyl('ram_rod', (p1v.x + d.x * 0.76, p1v.y, p1v.z + d.z * 0.76),
                r * 0.42, d.length * 0.55, steel, rot=(0, ang + math.pi / 2, 0), parent=parent, verts=12)
        # 缸筒端头
        add_cyl('ram_eye', (p1v.x, p1v.y, p1v.z), r * 1.15, 0.06, steel,
                rot=(math.pi / 2, 0, 0), parent=parent, verts=12)

    # 斗杆/挖斗油缸贴着臂体，避免出现“天线”感
    ram((2.02, -0.12, 2.86), (2.98, -0.12, 2.04), pivot_stick, 0.115)
    ram((3.06, -0.12, 1.96), (3.40, -0.12, 1.50), pivot_bucket, 0.078)
    # 沿吊臂侧面的硬管
    add_beam('hardline1', (0.30, -0.33, 1.62), (1.30, -0.33, 2.28), 0.045, 0.045, dark, parent=pivot_boom, bev=0.006)
    add_beam('hardline2', (1.30, -0.33, 2.28), (2.20, -0.33, 2.56), 0.045, 0.045, dark, parent=pivot_boom, bev=0.006)
    # 液压缸支座
    add_box('ram_mount_c', (2.02, -0.12, 2.84), (0.14, 0.20, 0.12), yellow_d, bev=0.01, parent=pivot_stick)

    # ---------- 挖斗 ----------
    def bpart(name, off, size, mat, rot=(0, 0, 0), bev=0.02):
        return add_box(name, (S[0] + off[0], S[1] + off[1], S[2] + off[2]),
                       size, mat, rot=rot, parent=pivot_bucket, bev=bev)

    # 斗体：后板 + 底板 + 两侧板（相对斗关节 S 定位）
    bpart('bucket_back', (0.10, 0, -0.26), (0.12, 0.84, 0.56), dark, rot=(0, 0.22, 0))
    bpart('bucket_bottom', (0.43, 0, -0.54), (0.70, 0.84, 0.10), dark, rot=(0, -0.10, 0))
    for sy in (-0.42, 0.42):
        bpart('bucket_side', (0.29, sy, -0.33), (0.66, 0.05, 0.56), dark)
    # 耳板与连杆，消除“斗悬空”的脱节感
    bpart('bucket_ear', (0.02, 0, -0.04), (0.22, 0.24, 0.20), yellow_d)
    add_beam('bucket_link1', (S[0] + 0.01, S[1], S[2] - 0.02),
             (S[0] + 0.32, S[1], S[2] - 0.36), 0.06, 0.08, steel, parent=pivot_bucket)
    add_beam('bucket_link2', (S[0] + 0.01, S[1], S[2] - 0.02),
             (S[0] + 0.60, S[1], S[2] - 0.16), 0.05, 0.07, steel, parent=pivot_bucket)
    # 斗齿
    for i in range(4):
        y = S[1] - 0.30 + i * 0.20
        add_box('tooth', (S[0] + 0.80, y, S[2] - 0.60), (0.17, 0.065, 0.09), steel,
                rot=(0, -0.18, 0), parent=pivot_bucket, bev=0.004)
    # 斗内泥土
    bpart('bucket_dirt', (0.38, 0, -0.45), (0.46, 0.68, 0.11), rust, bev=0.01)

    # 收尾：选一个空物体作为根，方便烘焙
    root = add_empty('ExcavatorRoot', (0, 0, 0))

    # 导出
    os.makedirs(ART, exist_ok=True)
    blend_path = os.path.join(ART, 'excavator.blend')
    glb_path = os.path.join(ART, 'excavator.glb')
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    try:
        bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', use_selection=False)
    except Exception as e:
        print('[warn] glb 导出失败: %s' % e)
    print('[ok] 已生成 %s' % blend_path)
    print('[ok] 已生成 %s' % glb_path)


if __name__ == '__main__':
    build()
