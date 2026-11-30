# Debug: 查资产 .blend 里的物体尺寸和位置
import bpy, os, sys

path = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else r'f:\挖掘机\art\excavator.blend'
bpy.ops.wm.open_mainfile(filepath=path)

deps = bpy.context.evaluated_depsgraph_get()
mn = [1e9, 1e9, 1e9]
mx = [-1e9, -1e9, -1e9]
n_objects = 0
parent_stats = {}

for ob in bpy.context.scene.objects:
    n_objects += 1
    parent = ob.parent.name if ob.parent else '(root)'
    parent_stats[parent] = parent_stats.get(parent, 0) + 1
    if ob.type != 'MESH':
        continue
    ev = ob.evaluated_get(deps)
    for corner in ev.bound_box:
        p = ev.matrix_world @ __import__('mathutils').Vector(corner)
        mn[0] = min(mn[0], p.x)
        mn[1] = min(mn[1], p.y)
        mn[2] = min(mn[2], p.z)
        mx[0] = max(mx[0], p.x)
        mx[1] = max(mx[1], p.y)
        mx[2] = max(mx[2], p.z)

size = [mx[i] - mn[i] for i in range(3)]
center = [(mn[i] + mx[i]) * 0.5 for i in range(3)]
print(f'File: {os.path.basename(path)}')
print(f'  Objects: {n_objects}')
print(f'  Bbox:   X[{mn[0]:.2f},{mx[0]:.2f}]  Y[{mn[1]:.2f},{mx[1]:.2f}]  Z[{mn[2]:.2f},{mx[2]:.2f}]')
print(f'  Size:   W={size[0]:.2f}  D={size[1]:.2f}  H={size[2]:.2f}')
print(f'  Center: ({center[0]:.2f}, {center[1]:.2f}, {center[2]:.2f})')
print(f'  Parents:')
for p, c in sorted(parent_stats.items(), key=lambda x: -x[1]):
    print(f'    {p}: {c} children')
