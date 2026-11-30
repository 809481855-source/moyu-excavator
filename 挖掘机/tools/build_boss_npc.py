# ============================================================
# 程序化生成缺失的骨骼模型：尸王 / 幸存者
# 运行：blender -b -P tools/build_boss_npc.py
# 输出：art/zombie_boss.blend/.glb、art/npc.blend/.glb
# 约定：模型正前方 = +X，与 tools/blender_sprites.py 一致
# ============================================================
import bpy
import os
import math

PROJECT = r'f:\挖掘机'


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, rough=0.75, metal=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (color[0], color[1], color[2], 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (emit[0], emit[1], emit[2], 1.0)
        b.inputs['Emission Strength'].default_value = emit[3]
    return m


def box(name, loc, size, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = (size[0], size[1], size[2])
    o.data.materials.append(m)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return o


def sphere(name, loc, r, m, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=r, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    o.data.materials.append(m)
    bpy.ops.object.shade_smooth()
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return o


def cyl(name, loc, r, depth, m, rot=(0, 0, 0), verts=14):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth,
                                        location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    return o


def cone(name, loc, r, depth, m, rot=(0, 0, 0), verts=8):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=0.0,
                                    depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    return o


# ---------------- 幸存者 ----------------
def build_npc():
    reset()
    skin = mat('Skin', (0.78, 0.60, 0.44))
    jacket = mat('Jacket', (0.20, 0.36, 0.50))
    jacket2 = mat('JacketDark', (0.14, 0.26, 0.37))
    pants = mat('Pants', (0.28, 0.25, 0.20))
    boot = mat('Boot', (0.13, 0.11, 0.09))
    packm = mat('Backpack', (0.34, 0.27, 0.16))
    strap = mat('Strap', (0.22, 0.18, 0.12))
    metal = mat('GunMetal', (0.22, 0.23, 0.24), rough=0.4, metal=0.8)
    hat = mat('Cap', (0.36, 0.30, 0.18))

    # 腿 / 靴
    for s in (-1, 1):
        box('leg', (0.0, 0.135 * s, 0.42), (0.19, 0.19, 0.76), pants)
        box('boot', (0.045, 0.135 * s, 0.09), (0.30, 0.21, 0.18), boot)
    # 躯干
    box('torso', (0.0, 0.0, 1.12), (0.36, 0.52, 0.62), jacket)
    box('belt', (0.0, 0.0, 0.83), (0.38, 0.54, 0.10), jacket2)
    # 背包
    box('pack', (-0.26, 0.0, 1.16), (0.22, 0.42, 0.50), packm)
    box('packTop', (-0.26, 0.0, 1.44), (0.18, 0.34, 0.12), strap)
    # 肩带
    for s in (-1, 1):
        box('strap', (0.02, 0.20 * s, 1.22), (0.34, 0.07, 0.16), strap)
    # 手臂
    for s in (-1, 1):
        box('arm', (0.0, 0.31 * s, 1.14), (0.17, 0.17, 0.52), jacket, rot=(0, 0, 0))
        box('forearm', (0.03, 0.31 * s, 0.82), (0.15, 0.15, 0.30), skin)
    # 脖子 / 头
    cyl('neck', (0.0, 0.0, 1.48), 0.09, 0.10, skin)
    sphere('head', (0.01, 0.0, 1.62), 0.165, skin, scale=(1.0, 0.92, 1.05))
    cyl('cap', (0.0, 0.0, 1.735), 0.175, 0.06, hat)
    box('brim', (0.16, 0.0, 1.715), (0.16, 0.24, 0.03), hat)
    # 挎枪
    box('rifle', (-0.10, 0.0, 1.20), (0.55, 0.06, 0.07), metal, rot=(0, math.radians(-28), 0))
    box('stock', (-0.36, 0.0, 1.32), (0.20, 0.07, 0.09), packm, rot=(0, math.radians(-28), 0))
    # 头灯
    sphere('lamp', (0.16, 0.0, 1.70), 0.045, mat('Lamp', (0.95, 0.92, 0.7), emit=(1.0, 0.9, 0.6, 1.4)))
    return 'npc'


# ---------------- 尸王 ----------------
def build_boss():
    reset()
    hide = mat('BossHide', (0.30, 0.23, 0.16))
    hide2 = mat('BossHide2', (0.19, 0.15, 0.11))
    flesh = mat('BossFlesh', (0.47, 0.52, 0.33))
    bone = mat('BossBone', (0.82, 0.79, 0.70), rough=0.6)
    eye = mat('BossEye', (1.0, 0.15, 0.10), emit=(1.0, 0.2, 0.1, 6.0))
    metal = mat('BossMetal', (0.34, 0.24, 0.19), rough=0.5, metal=0.6)

    # 腿
    for s in (-1, 1):
        box('leg', (0.0, 0.20 * s, 0.50), (0.26, 0.28, 0.96), hide2)
        box('foot', (0.09, 0.20 * s, 0.06), (0.40, 0.28, 0.14), hide)
    # 躯干（收窄，显人形）
    box('torso', (0.0, 0.0, 1.40), (0.42, 0.54, 0.92), hide)
    box('belly', (0.06, 0.0, 1.04), (0.36, 0.46, 0.34), flesh)
    # 胸甲铁片（窄条）
    box('plate', (0.23, 0.0, 1.52), (0.05, 0.34, 0.46), metal)
    # 肩甲 + 骨刺
    for s in (-1, 1):
        sphere('shoulder', (0.0, 0.34 * s, 1.86), 0.23, hide2, scale=(1.0, 1.0, 0.8))
        for k in range(2):
            cone('spike', (-0.05 + k * 0.13, 0.34 * s + (k - 0.5) * 0.09, 2.06),
                 0.07, 0.30, bone, rot=(math.radians(14), math.radians(10), 0))
        box('arm', (0.0, 0.42 * s, 1.24), (0.23, 0.23, 0.92), flesh)
        box('fist', (0.05, 0.42 * s, 0.72), (0.27, 0.27, 0.26), hide2)
    # 头
    cyl('neck', (0.0, 0.0, 1.90), 0.12, 0.14, flesh)
    sphere('head', (0.02, 0.0, 2.14), 0.25, flesh, scale=(1.0, 0.95, 1.08))
    box('jaw', (0.17, 0.0, 2.01), (0.13, 0.21, 0.12), hide2)
    for s in (-1, 1):
        sphere('eye', (0.20, 0.09 * s, 2.20), 0.048, eye)
    # 头顶骨冠
    for k in range(3):
        cone('crest', (-0.06 + k * 0.09, 0.0, 2.42), 0.06, 0.24, bone,
             rot=(0, math.radians(-10 + k * 10), 0))
    # 背刺
    for k in range(3):
        cone('backspike', (-0.22, 0.0, 1.30 + k * 0.30), 0.09, 0.36, bone,
             rot=(math.radians(-52), 0, 0))
    return 'zombie_boss'


def save(key):
    blend = os.path.join(PROJECT, 'art', key + '.blend')
    glb = os.path.join(PROJECT, 'art', key + '.glb')
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=False)
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=False)
    print('saved', blend, glb)


for fn in (build_boss, build_npc):
    key = fn()
    save(key)
print('DONE')
