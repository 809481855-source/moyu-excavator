# ============================================================
# 8 方向精灵图烘焙：AI 模型 (.glb/.gltf/.fbx/.obj) → 游戏图集
# ------------------------------------------------------------
# 用法（命令行）：
#   blender -b -P tools/blender_sprites.py -- --only excavator
# 也可以直接在 Blender 的文本编辑器里运行（会处理 JOBS 里的全部条目）。
#
# 输出：assets/sprites/<key>/<state>.png
# 布局：8 行 × N 列，行 = 朝向（行 0 对应 rotation 0），列 = 帧
#       单元格 128×128，整图 768×(128×8)
#
# 视角与游戏等距投影一致：俯角 30°、方位 45°、正交相机、透明背景，
# 渲染后逐帧水平镜像，使 +X 在屏幕右下、+Y 在屏幕左下。
# 主体光源挂在相机上，保证 8 个朝向的受光方向一致。
#
# 模型朝向约定：模型正前方 = +X。若素材朝向不同，运行后改
# assets/sprites/manifest.js 里对应 clip 的 dirOffset（单位：45°）。
# ============================================================
import bpy
import os
import sys
import math
import json
import shutil
import tempfile
from mathutils import Vector

PROJECT = r'f:\挖掘机'
OUT_ROOT = os.path.join(PROJECT, 'assets', 'sprites')

RES = 128
SS = 2          # 超采样倍数，渲染 2x 后降采样，边缘更干净
DIRS = 8
ELEV_DEG = 30.0
AZIMUTH_DEG = 45.0

# state: (名称, 帧数, 起始帧, 动作名或 None)
JOBS = [
    {
        'key': 'excavator',
        'model': 'art/excavator.blend',
        'states': [('idle', 1, 1, None), ('move', 6, 1, None),
                   ('dig', 6, 1, None), ('attack', 6, 1, None)],
        'margin': 1.4,
    },
    {
        'key': 'zombie_normal',
        'model': 'art/zombie_normal.blend',
        'states': [('idle', 1, 1, None), ('walk', 6, 1, None),
                   ('attack', 6, 1, None)],
        'margin': 1.4,
    },
    {
        'key': 'zombie_fast',
        'model': 'art/zombie_fast.blend',
        'states': [('idle', 1, 1, None), ('walk', 6, 1, None),
                   ('attack', 6, 1, None)],
        'margin': 1.4,
    },
    {
        'key': 'zombie_tank',
        'model': 'art/zombie_tank.blend',
        'states': [('idle', 1, 1, None), ('walk', 6, 1, None),
                   ('attack', 6, 1, None)],
        'margin': 1.5,
    },
    {
        'key': 'zombie_acid',
        'model': 'art/zombie_acid.blend',
        'states': [('idle', 1, 1, None), ('walk', 6, 1, None),
                   ('attack', 6, 1, None)],
        'margin': 1.4,
    },
    {
        'key': 'zombie_boss',
        'model': 'art/zombie_boss.blend',
        'states': [('idle', 1, 1, None), ('walk', 6, 1, None),
                   ('attack', 6, 1, None)],
        'margin': 1.18,
    },
    {
        'key': 'npc',
        'model': 'art/npc.blend',
        'states': [('idle', 1, 1, None), ('walk', 6, 1, None),
                   ('attack', 6, 1, None)],
        'margin': 1.45,
    },
]


def parse_args():
    argv = sys.argv
    args = argv[argv.index('--') + 1:] if '--' in argv else []
    only = None
    for i, a in enumerate(args):
        if a == '--only' and i + 1 < len(args):
            only = args[i + 1]
    return only


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_model(path):
    ext = os.path.splitext(path)[1].lower()
    if ext in ('.glb', '.gltf'):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == '.blend':
        bpy.ops.wm.open_mainfile(filepath=path)
    elif ext == '.fbx':
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext == '.obj':
        try:
            bpy.ops.wm.obj_import(filepath=path)
        except AttributeError:
            bpy.ops.import_scene.obj(filepath=path)
    else:
        raise RuntimeError('不支持的模型格式: ' + ext)


def scene_bounds():
    deps = bpy.context.evaluated_depsgraph_get()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    found = False
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH':
            continue
        ev = ob.evaluated_get(deps)
        for corner in ev.bound_box:
            p = ev.matrix_world @ Vector(corner)
            mn.x = min(mn.x, p.x)
            mn.y = min(mn.y, p.y)
            mn.z = min(mn.z, p.z)
            mx.x = max(mx.x, p.x)
            mx.y = max(mx.y, p.y)
            mx.z = max(mx.z, p.z)
            found = True
    if not found:
        raise RuntimeError('模型里没有网格')
    return mn, mx


def look_at(obj, target):
    d = obj.location - target
    obj.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()


def setup_render(scene, center, size, margin):
    max_dim = max(size.x, size.y, size.z)
    horiz = math.hypot(size.x, size.y)
    ortho = max(max_dim, horiz) * margin

    cam_data = bpy.data.cameras.new('SpriteCam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = ortho
    cam_data.clip_start = 0.1
    cam_data.clip_end = 10000
    cam = bpy.data.objects.new('SpriteCam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    # 主光 + 补光都挂在相机上 → 每个朝向的受光一致
    key_data = bpy.data.lights.new('Key', 'SUN')
    key_data.energy = 4.8
    key_data.angle = math.radians(6)
    key = bpy.data.objects.new('Key', key_data)
    scene.collection.objects.link(key)
    key.location = (0, 0, 0)
    key.rotation_euler = (math.radians(50), 0, math.radians(-40))
    key.parent = cam

    fill_data = bpy.data.lights.new('Fill', 'SUN')
    fill_data.energy = 0.9
    fill_data.angle = math.radians(20)
    fill = bpy.data.objects.new('Fill', fill_data)
    scene.collection.objects.link(fill)
    fill.rotation_euler = (math.radians(72), 0, math.radians(140))
    fill.parent = cam

    rim_data = bpy.data.lights.new('Rim', 'SUN')
    rim_data.energy = 2.0
    rim_data.angle = math.radians(14)
    rim = bpy.data.objects.new('Rim', rim_data)
    scene.collection.objects.link(rim)
    rim.rotation_euler = (math.radians(64), 0, math.radians(65))
    rim.parent = cam

    world = bpy.data.worlds.new('SpriteWorld')
    world.use_nodes = True
    scene.world = world
    bg = world.node_tree.nodes.get('Background')
    if bg:
        bg.inputs[0].default_value = (0.50, 0.56, 0.66, 1.0)
        bg.inputs[1].default_value = 0.42

    try:
        scene.render.engine = 'BLENDER_EEVEE_NEXT'
    except TypeError:
        scene.render.engine = 'BLENDER_EEVEE'
    try:
        scene.eevee.taa_render_samples = 32
    except Exception:
        pass
    try:
        scene.eevee.use_raytracing = True
        scene.eevee.ray_tracing_options.use_denoise = True
    except Exception:
        pass

    scene.render.resolution_x = RES * SS
    scene.render.resolution_y = RES * SS
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '8'
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0

    return cam, center, max_dim


def bind_action(name):
    act = bpy.data.actions.get(name) if name else None
    actions = list(bpy.data.actions)
    if act is None and name:
        for a in actions:
            if name.lower() in a.name.lower():
                act = a
                break
    if act is None and len(actions) == 1:
        act = actions[0]
    if act is None:
        return None

    for ob in bpy.context.scene.objects:
        ad = ob.animation_data
        if ad is None and ob.type == 'ARMATURE':
            ad = ob.animation_data_create()
        if ad is None:
            continue
        try:
            ad.action = act
            if hasattr(ad, 'action_slot') and getattr(act, 'slots', None):
                ad.action_slot = act.slots[0]
        except Exception:
            pass
    return act.name


PIVOT_NAMES = ('PivotBoom', 'PivotStick', 'PivotBucket')


def reset_pose():
    for name in PIVOT_NAMES:
        ob = bpy.data.objects.get(name)
        if ob:
            ob.rotation_mode = 'XYZ'
            ob.rotation_euler = (0.0, 0.0, 0.0)


def apply_pose(angles):
    for name, deg in zip(PIVOT_NAMES, angles):
        ob = bpy.data.objects.get(name)
        if ob:
            ob.rotation_mode = 'XYZ'
            ob.rotation_euler = (0.0, math.radians(deg), 0.0)


def origin_uv(cam):
    """世界原点在单元格内的 UV（已考虑打包时的水平镜像），用于逐方向锚点"""
    inv = cam.matrix_world.inverted()
    p = inv @ Vector((0.0, 0.0, 0.0))
    ortho = cam.data.ortho_scale
    ax = 0.5 + p.x / ortho
    ay = 0.5 - p.y / ortho
    return [round(1.0 - ax, 4), round(ay, 4)]


def render_dirs(scene, cam, center, dist, start_frame, frames, tmpdir, poses=None):
    paths = [[None] * frames for _ in range(DIRS)]
    anchors = []
    for k in range(DIRS):
        az = math.radians(AZIMUTH_DEG + k * (360.0 / DIRS))
        elev = math.radians(ELEV_DEG)
        cam.location = center + Vector((
            math.cos(az) * math.cos(elev),
            math.sin(az) * math.cos(elev),
            math.sin(elev),
        )) * dist
        look_at(cam, center)
        bpy.context.view_layer.update()
        anchors.append(origin_uv(cam))
        for f in range(frames):
            if poses:
                apply_pose(poses[f % len(poses)])
            scene.frame_set(start_frame + f)
            path = os.path.join(tmpdir, 'd%d_f%d.png' % (k, f))
            scene.render.filepath = path
            bpy.ops.render.render(write_still=True)
            paths[k][f] = path
    return paths, anchors


def add_outline(cell):
    """给降采样后的单元格加一圈深色描边，和游戏里的矢量描边风格一致"""
    import numpy as np
    h, w = cell.shape[:2]
    a = cell[:, :, 3]
    pad = np.pad(a, 1, mode='edge')
    dil = np.zeros_like(a)
    for dy in range(3):
        for dx in range(3):
            dil = np.maximum(dil, pad[dy:dy + h, dx:dx + w])
    rim = np.clip(dil - a, 0.0, 1.0) ** 0.65
    col = np.array([0.17, 0.12, 0.08], dtype=np.float32)
    rgb = cell[:, :, :3] * a[:, :, None] + col * rim[:, :, None] * 0.95
    al = np.clip(a + rim * 0.95 * (1.0 - a), 0.0, 1.0)
    rgb = rgb / np.maximum(al[:, :, None], 1e-4)
    return np.concatenate([rgb, al[:, :, None]], axis=2)


def pack_sheet(paths, frames, out_path, outline=True):
    import numpy as np

    R = RES * SS
    W = RES * frames
    H = RES * DIRS
    sheet = np.zeros((H, W, 4), dtype=np.float32)
    buf = np.empty(R * R * 4, dtype=np.float32)

    for d in range(DIRS):
        row = (DIRS - 1 - d) * RES          # 行 0 位于图片顶部
        for f in range(frames):
            img = bpy.data.images.load(paths[d][f], check_existing=False)
            img.colorspace_settings.name = 'Non-Color'
            if img.size[0] != R or img.size[1] != R:
                img.scale(R, R)
            img.pixels.foreach_get(buf)
            px = buf.reshape(R, R, 4)[:, ::-1, :]          # 水平镜像，匹配游戏投影
            cell = px.reshape(RES, SS, RES, SS, 4).mean(axis=(1, 3))  # 2x 降采样
            if outline:
                cell = add_outline(cell)
            sheet[row:row + RES, f * RES:(f + 1) * RES, :] = cell
            bpy.data.images.remove(img)

    out = bpy.data.images.new('sheet', width=W, height=H, alpha=True)
    out.colorspace_settings.name = 'Non-Color'
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw = out_path
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(out)


def run_job(job):
    model = job['model']
    if not os.path.isabs(model):
        model = os.path.join(PROJECT, model)
    if not os.path.exists(model):
        print('[skip] 模型不存在: ' + model)
        return

    out_dir = os.path.join(OUT_ROOT, job['key'])
    os.makedirs(out_dir, exist_ok=True)

    for name, frames, start, action in job['states']:
        reset_scene()
        import_model(model)
        reset_pose()
        bpy.context.view_layer.update()
        mn, mx = scene_bounds()
        center = (mn + mx) * 0.5
        size = mx - mn
        cam, center, max_dim = setup_render(
            bpy.context.scene, center, size, job.get('margin', 1.15))
        bound = bind_action(action)
        dist = max_dim * 6.0 + 2.0

        tmpdir = tempfile.mkdtemp(prefix='sprites_')
        try:
            poses = job.get('poses', {}).get(name)
            paths, anchors = render_dirs(bpy.context.scene, cam, center, dist, start, frames, tmpdir, poses)
            out_path = os.path.join(out_dir, name + '.png')
            pack_sheet(paths, frames, out_path, job.get('outline', True))
            if anchors:
                with open(os.path.join(out_dir, 'anchors.json'), 'w') as f:
                    json.dump(anchors, f)
            print('[ok] %s/%s  %d向 x %d帧  动作=%s' %
                  (job['key'], name, DIRS, frames, bound or '静止'))
            print('    anchors=' + json.dumps(anchors))
        finally:
            shutil.rmtree(tmpdir, ignore_errors=True)


def main():
    only = parse_args()
    for job in JOBS:
        if only and job['key'] != only:
            continue
        print('=== 处理: %s ===' % job['key'])
        run_job(job)
    print('全部完成，输出目录: ' + OUT_ROOT)


if __name__ == '__main__':
    main()
