# ============================================================
# 从 scene.blend 导出各个游戏资产为独立 GLB
# ------------------------------------------------------------
# 用法： blender -b -P export_models.py
# 输出： art/zombie_normal.glb, art/zombie_fast.glb, ...
#       art/shelter.glb, art/train_car.glb, art/plane_fuselage.glb, ...
#       art/supermarket.glb, art/gas_station.glb, art/tractor.glb
# ============================================================
import bpy, os, sys, re

PROJECT = r'f:\挖掘机'
SCENE_BLEND = os.path.join(PROJECT, 'output', 'scene.blend')
OUT_DIR = os.path.join(PROJECT, 'art')
os.makedirs(OUT_DIR, exist_ok=True)

# 如果本工作目录没有 scene.blend，从 f:\output 拿（Blender 渲染时的输出）
if not os.path.exists(SCENE_BLEND):
    alt = r'f:\output\scene.blend'
    if os.path.exists(alt):
        import shutil
        os.makedirs(os.path.dirname(SCENE_BLEND), exist_ok=True)
        shutil.copy(alt, SCENE_BLEND)
        print('从 f:\\output 复制 scene.blend 过来')
    else:
        print('FATAL: scene.blend 不存在于: ' + SCENE_BLEND + ' 或 ' + alt)
        sys.exit(1)

print('[1/3] 加载场景: ' + SCENE_BLEND)
bpy.ops.wm.open_mainfile(filepath=SCENE_BLEND)

def select_only(patterns, name_pattern=None):
    """隐藏所有物体，只保留匹配 pattern 的可见；返回匹配的 root 对象列表"""
    bpy.ops.object.select_all(action='DESELECT')
    roots = []
    for ob in bpy.context.scene.objects:
        ob.hide_set(False)
        ob.hide_render = False
        name = ob.name
        # 匹配 root 名称（root 通常是隐藏的空 mesh）
        if any(p in name for p in patterns):
            if name_pattern is None or name_pattern in name:
                ob.select_set(True)
                roots.append(ob)
        else:
            # 检查它的父链
            parent = ob.parent
            while parent:
                if any(p in parent.name for p in patterns) and (name_pattern is None or name_pattern in parent.name):
                    ob.select_set(True)
                    break
                parent = parent.parent
    return roots

def export_glb(path, patterns, name_pattern=None):
    """隐藏不相关的物体并导出 GLB"""
    # 先隐藏全部
    for ob in bpy.context.scene.objects:
        ob.hide_set(True)
        ob.hide_render = True
    
    # 选中匹配的
    roots = select_only(patterns, name_pattern)
    if not roots:
        print('  [skip] 没有匹配: ' + str(patterns))
        return False
    
    # 把选中的和它们的所有子物体都设为可见
    for root in roots:
        root.hide_set(False)
        root.hide_render = False
        stack = [root]
        while stack:
            parent = stack.pop()
            for child in parent.children:
                child.hide_set(False)
                child.hide_render = False
                child.select_set(True)
                stack.append(child)
    
    # 导出 GLB
    try:
        bpy.ops.export_scene.gltf(
            filepath=path,
            export_format='GLB',
            use_selection=True,
            export_apply=True,
            export_morph=False,
            export_animations=False,
            export_materials='EXPORT',
        )
    except TypeError:
        bpy.ops.export_scene.gltf(
            filepath=path,
            export_format='GLB',
            use_selection=True,
            export_apply=True,
            export_materials='EXPORT',
        )
    sz = os.path.getsize(path) / 1024
    print('  [ok] {} ({:.0f} KB, {} 个 root)'.format(os.path.basename(path), sz, len(roots)))
    return True

print('[2/3] 导出 GLB 模型...')

# 丧尸类型 — 每种取 1 个代表
for ztype in ['normal', 'fast', 'tank', 'acid']:
    out = os.path.join(OUT_DIR, f'zombie_{ztype}.glb')
    export_glb(out, patterns=['Zombie'], name_pattern=f'_{ztype}_')

# 建筑
export_glb(os.path.join(OUT_DIR, 'shelter.glb'),      patterns=['Shelter', 'TunnelEntrance', 'Window_'])
export_glb(os.path.join(OUT_DIR, 'train_car.glb'),    patterns=['Train'], name_pattern='Train')
export_glb(os.path.join(OUT_DIR, 'plane_fuselage.glb'), patterns=['Plane'])
export_glb(os.path.join(OUT_DIR, 'supermarket.glb'),  patterns=['Supermarket', 'Market'])
export_glb(os.path.join(OUT_DIR, 'gas_station.glb'),   patterns=['Gas', 'Station', 'Pump', 'Canopy'])
export_glb(os.path.join(OUT_DIR, 'tractor.glb'),       patterns=['Tractor'])

# 挖掘机 (已有 excavator.glb，重新导出确保是最新)
export_glb(os.path.join(OUT_DIR, 'excavator.glb'),    patterns=['Excavator', 'TrackChassis', 'Track_', 'Body', 'Cab',
                'Windshield', 'Beacon', 'Pivot', 'Arm1', 'Arm2', 'Piston', 'Bucket', 'Tooth_', 'Headlight_', 'Bolt'])

# NPC — 用简单的几何体代表（和丧尸结构类似）
# scene 里没有 NPC，但 build_world.py 也没有生成 NPC，跳过

print('[3/3] 完成。输出目录: ' + OUT_DIR)
for f in sorted(os.listdir(OUT_DIR)):
    if f.endswith('.glb'):
        sz = os.path.getsize(os.path.join(OUT_DIR, f)) / 1024
        print('  {} ({:.0f} KB)'.format(f, sz))
