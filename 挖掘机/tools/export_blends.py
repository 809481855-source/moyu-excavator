# ============================================================
# 切出资产子集 — 清空场景 + 只保留匹配物体（绝对干净）
# ============================================================
import bpy, os

PROJECT = r'f:\挖掘机'
SCENE_BLEND = os.path.join(PROJECT, 'output', 'scene.blend')
OUT_DIR = os.path.join(PROJECT, 'art')
os.makedirs(OUT_DIR, exist_ok=True)

def clear_scene_keep_only(keep_objects):
    """删除场景里所有不在 keep_objects 里的物体"""
    bpy.ops.object.select_all(action='SELECT')
    for ob in bpy.context.selected_objects:
        ob.select_set(ob in keep_objects)
    # 反选后删除
    bpy.ops.object.select_all(action='INVERT')
    bpy.ops.object.delete()
    
    # 清理孤立数据
    for bt in [bpy.data.meshes, bpy.data.materials, bpy.data.textures,
               bpy.data.images, bpy.data.curves, bpy.data.armatures,
               bpy.data.lights, bpy.data.cameras]:
        for b in list(bt):
            if b.users == 0:
                bt.remove(b)

def save_subset(out_path, patterns, name_pattern=None):
    # 每次从头加载完整场景
    bpy.ops.wm.open_mainfile(filepath=SCENE_BLEND)
    
    # 找出所有名字匹配的 root → 向下递归全部 child
    keep = set()
    for ob in bpy.context.scene.objects:
        if any(p in ob.name for p in patterns) and (name_pattern is None or name_pattern in ob.name):
            stack = [ob]
            while stack:
                o = stack.pop()
                if o not in keep:
                    keep.add(o)
                    for c in o.children:
                        stack.append(c)
    
    if not keep:
        print(f'  [skip] {os.path.basename(out_path)} — 无匹配')
        return False
    
    clear_scene_keep_only(keep)
    
    # 验证 bbox
    deps = bpy.context.evaluated_depsgraph_get()
    from mathutils import Vector
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH': continue
        ev = ob.evaluated_get(deps)
        for corner in ev.bound_box:
            p = ev.matrix_world @ Vector(corner)
            mn.x = min(mn.x, p.x); mn.y = min(mn.y, p.y); mn.z = min(mn.z, p.z)
            mx.x = max(mx.x, p.x); mx.y = max(mx.y, p.y); mx.z = max(mx.z, p.z)
    size = mx - mn
    
    bpy.ops.wm.save_as_mainfile(filepath=out_path, check_existing=False)
    sz = os.path.getsize(out_path) / 1024
    print(f'  [ok] {os.path.basename(out_path)}  '
          f'{size.x:.1f}x{size.y:.1f}x{size.z:.1f}  '
          f'({sz:.1f} KB, {len(keep)} 物体)')
    return True

print('切出资产子集...')
save_subset(os.path.join(OUT_DIR, 'excavator.blend'),     ['Excavator'])
save_subset(os.path.join(OUT_DIR, 'zombie_normal.blend'), ['Zombie'], '_normal_')
save_subset(os.path.join(OUT_DIR, 'zombie_fast.blend'),   ['Zombie'], '_fast_')
save_subset(os.path.join(OUT_DIR, 'zombie_tank.blend'),   ['Zombie'], '_tank_')
save_subset(os.path.join(OUT_DIR, 'zombie_acid.blend'),   ['Zombie'], '_acid_')
save_subset(os.path.join(OUT_DIR, 'shelter.blend'),       ['Shelter', 'TunnelEntrance'])
print('完成!')
