# ============================================================
# 末日挖掘机探索 - Blender 场景搭建脚本
# 自动构建：地形 + 挖掘机 + 避难所 + 建筑 + 丧尸 + 天气 + 光照 + 45°相机
# 运行: blender --background --python build_world.py
# ============================================================
import bpy
import bmesh
import math
import random
from mathutils import Vector, Color

# ========== 全局设置 ==========
SCALE = 1.0
DEG = math.pi / 180

# ========== 清理默认场景 ==========
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
for block in bpy.data.meshes:
    if block.users == 0: bpy.data.meshes.remove(block)
for block in bpy.data.materials:
    if block.users == 0: bpy.data.materials.remove(block)
for block in bpy.data.lights:
    if block.users == 0: bpy.data.lights.remove(block)
for block in bpy.data.cameras:
    if block.users == 0: bpy.data.cameras.remove(block)

# ========== 材质工厂 ==========
def make_material(name, color, rough=0.6, metal=0.0, alpha=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0) if len(color)==3 else color
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if alpha is not None:
            bsdf.inputs["Alpha"].default_value = alpha
            mat.blend_method = 'BLEND'
    return mat

def make_vertex_color_mesh(name, verts, faces, color_list):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    
    # 顶点色层
    color_layer = mesh.vertex_colors.new(name="Col")
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            vidx = mesh.loops[li].vertex_index
            c = color_list[vidx % len(color_list)]
            color_layer.data[li].color = (*c, 1.0)
    
    mat = bpy.data.materials.new(name+"_VCol")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    attr = mat.node_tree.nodes.new('ShaderNodeAttribute')
    attr.attribute_type = 'GEOMETRY'
    attr.attribute_name = 'Col'
    mat.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.7
    
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj

# ======================================================
# 1. 地形 - 沙地 + 挖开的沟 + 水 + 废墟散落
# ======================================================
def build_terrain():
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, -0.05))
    ground = bpy.context.active_object
    ground.name = "Ground_Sand"
    
    # 细分并造地形起伏
    bpy.context.view_layer.objects.active = ground
    ground.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.subdivide(number_cuts=60)
    bpy.ops.object.mode_set(mode='OBJECT')
    
    # 随机抬点造沙丘
    import mathutils
    for v in ground.data.vertices:
        x, y = v.co.x, v.co.y
        # 距离中心的噪声 + 波浪沙丘
        d = math.sqrt(x*x + y*y)
        noise = math.sin(x*0.3)*math.cos(y*0.25)*0.6 + math.sin((x+y)*0.1)*0.4
        noise += random.uniform(-0.1, 0.1)
        v.co.z = noise * 0.5
    
    # 材质 - 沙尘黄（带噪声纹理）
    mat_sand = bpy.data.materials.new("Sand")
    mat_sand.use_nodes = True
    nodes = mat_sand.node_tree.nodes
    links = mat_sand.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    
    # 清除默认连接
    for l in list(links): links.remove(l)
    
    # 噪声 -> 混合颜色
    noise1 = nodes.new('ShaderNodeTexNoise')
    noise1.inputs["Scale"].default_value = 25.0
    noise1.inputs["Detail"].default_value = 15.0
    
    noise2 = nodes.new('ShaderNodeTexNoise')
    noise2.inputs["Scale"].default_value = 80.0
    noise2.inputs["Detail"].default_value = 30.0
    
    mix = nodes.new('ShaderNodeMixRGB')
    mix.inputs["Fac"].default_value = 0.5
    mix.inputs["Color1"].default_value = (0.80, 0.65, 0.38, 1)
    mix.inputs["Color2"].default_value = (0.68, 0.55, 0.32, 1)
    
    bump = nodes.new('ShaderNodeBump')
    bump.inputs["Strength"].default_value = 0.15
    
    links.new(noise1.outputs["Fac"], mix.inputs["Fac"])
    links.new(noise2.outputs["Fac"], bump.inputs["Height"])
    links.new(mix.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.9
    
    ground.data.materials.append(mat_sand)
    try:
        ground.shadow_catcher = False
    except: pass
    
    # 水面 - 边缘一些水域
    bpy.ops.mesh.primitive_plane_add(size=30, location=(35, 35, 0))
    water = bpy.context.active_object
    water.name = "Water_Pond"
    mat_water = make_material("Water", (0.17, 0.45, 0.6), rough=0.15, metal=0.3, alpha=0.7)
    water.data.materials.append(mat_water)
    try: water.hide_set(True)
    except: pass
    # 第二片
    bpy.ops.mesh.primitive_plane_add(size=22, location=(-38, -28, 0))
    w2 = bpy.context.active_object; w2.name="Water_Pond2"; w2.data.materials.append(mat_water)
    try: w2.hide_set(True)
    except: pass
    
    # 挖开的土壤沟（深色）
    for i in range(12):
        angle = random.random() * math.pi * 2
        dist = random.uniform(5, 30)
        px, py = math.cos(angle)*dist, math.sin(angle)*dist
        bpy.ops.mesh.primitive_plane_add(size=random.uniform(2,5), location=(px, py, -0.04))
        hole = bpy.context.active_object
        hole.name = f"DugHole_{i}"
        mat_hole = make_material("DugEarth", (0.45, 0.35, 0.22), rough=0.95)
        hole.data.materials.append(mat_hole)
        try: hole.hide_set(True)
        except: pass
    
    return ground

# ======================================================
# 2. 挖掘机
# ======================================================
def build_excavator():
    # 履带底盘
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.3))
    track_chassis = bpy.context.active_object
    track_chassis.name = "TrackChassis"
    track_chassis.scale = (1.8, 1.2, 0.4)
    
    # 履带板（4条长条）
    mat_track = make_material("Track", (0.15, 0.15, 0.15), rough=0.8, metal=0.3)
    for side in [-1.0, 1.0]:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, side*1.3, 0.15))
        t = bpy.context.active_object
        t.scale = (2.2, 0.4, 0.15)
        t.data.materials.append(mat_track)
        t.name = f"Track_{side}"
    
    # 车身主体 - 工程黄
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 1.0))
    body = bpy.context.active_object
    body.name = "Body"
    body.scale = (1.6, 1.0, 0.8)
    mat_body = make_material("ExcavatorYellow", (0.96, 0.77, 0.19), rough=0.55, metal=0.3)
    body.data.materials.append(mat_body)
    
    # 车身铆钉/装饰 - 叠加小块
    mat_bolt = make_material("Bolt", (0.4, 0.4, 0.4), rough=0.3, metal=0.7)
    for (bx, by) in [(-1.2, -0.7), (-1.2, 0.7), (1.2, -0.7), (1.2, 0.7)]:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.08, location=(bx, by, 1.5))
        bolt = bpy.context.active_object; bolt.name="Bolt"; bolt.data.materials.append(mat_bolt)
    
    # 后部配重（深色）
    bpy.ops.mesh.primitive_cube_add(size=1, location=(-1.6, 0, 0.9))
    counter = bpy.context.active_object
    counter.scale = (0.4, 0.9, 0.7)
    mat_counter = make_material("CounterWeight", (0.55, 0.45, 0.35), rough=0.8, metal=0.2)
    counter.data.materials.append(mat_counter)
    
    # 驾驶室
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.2, 0, 1.85))
    cab = bpy.context.active_object
    cab.name = "Cab"
    cab.scale = (0.6, 0.8, 0.7)
    mat_cab = make_material("CabMetal", (0.1, 0.1, 0.12), rough=0.5, metal=0.6)
    cab.data.materials.append(mat_cab)
    
    # 挡风玻璃
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.35, 0, 1.9))
    glass = bpy.context.active_object
    glass.name = "Windshield"
    glass.scale = (0.35, 0.65, 0.55)
    mat_glass = make_material("Glass", (0.5, 0.7, 0.9), rough=0.05, metal=0.9, alpha=0.3)
    glass.data.materials.append(mat_glass)
    
    # 顶灯/警示灯
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1, location=(0.2, 0, 2.3))
    becon = bpy.context.active_object; becon.name="Beacon"
    mat_becon = make_material("Beacon", (1.0, 0.2, 0.2), rough=0.2, metal=0.5)
    becon.data.materials.append(mat_becon)
    
    # 液压吊臂 pivot
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.2, location=(1.1, 0, 1.3))
    pivot = bpy.context.active_object; pivot.name="Pivot"
    pivot.data.materials.append(mat_bolt)
    
    # 吊臂 arm
    bpy.ops.mesh.primitive_cube_add(size=1, location=(1.8, 0, 1.6))
    arm = bpy.context.active_object
    arm.name = "Arm1"
    arm.scale = (0.9, 0.2, 0.25)
    arm.data.materials.append(make_material("ArmMetal", (0.55, 0.42, 0.3), rough=0.5, metal=0.5))
    
    # 臂2
    bpy.ops.mesh.primitive_cube_add(size=1, location=(2.6, 0, 1.2))
    arm2 = bpy.context.active_object
    arm2.name = "Arm2"
    arm2.scale = (0.7, 0.18, 0.2)
    arm2.data.materials.append(make_material("ArmMetal2", (0.45, 0.35, 0.25), rough=0.5, metal=0.5))
    
    # 液压杆（圆柱）
    bpy.ops.mesh.primitive_cylinder_add(radius=0.06, depth=1.0, location=(2.0, 0.25, 1.7))
    piston = bpy.context.active_object; piston.name="Piston"
    piston.data.materials.append(make_material("PistonMetal", (0.75, 0.75, 0.7), rough=0.2, metal=0.9))
    
    bpy.ops.mesh.primitive_cylinder_add(radius=0.06, depth=0.8, location=(2.7, 0.2, 1.25))
    piston2 = bpy.context.active_object; piston2.name="Piston2"
    piston2.data.materials.append(piston.data.materials[0])
    
    # 挖斗
    bpy.ops.mesh.primitive_cube_add(size=1, location=(3.2, 0, 0.9))
    bucket = bpy.context.active_object
    bucket.name = "Bucket"
    bucket.scale = (0.3, 0.45, 0.4)
    mat_bucket = make_material("BucketSteel", (0.45, 0.45, 0.45), rough=0.6, metal=0.7)
    bucket.data.materials.append(mat_bucket)
    
    # 斗齿 - 4个三棱锥
    mat_tooth = make_material("Teeth", (0.15, 0.15, 0.15), rough=0.4, metal=0.8)
    for ti in range(4):
        tx = 3.2 - 0.3 + ti * 0.2
        ty = -0.35 + ti * 0.23
        bpy.ops.mesh.primitive_cone_add(radius1=0.06, depth=0.25, location=(tx, ty, 0.6))
        tooth = bpy.context.active_object; tooth.name=f"Tooth_{ti}"
        tooth.data.materials.append(mat_tooth)
        tooth.rotation_euler = (math.radians(90), 0, 0)
    
    # 车头灯
    for s in [-0.5, 0.5]:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.07, location=(1.7, s, 0.9))
        hl = bpy.context.active_object; hl.name=f"Headlight_{s}"
        mat_hl = make_material("Headlight", (1.0, 1.0, 0.9), rough=0.1, metal=0.5, alpha=0.7)
        hl.data.materials.append(mat_hl)
    
    # 把所有部件 parent 到 root
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.01, location=(0, 0, 0))
    root = bpy.context.active_object
    root.name = "Excavator_Root"
    root.hide_set(True)
    
    all_parts = [obj for obj in bpy.data.objects if obj.name in 
                ["TrackChassis","Track_-1.0","Track_1.0","Body","Cab","Windshield","Beacon",
                 "Pivot","Arm1","Arm2","Piston","Piston2","Bucket"] or 
                obj.name.startswith("Bolt") or obj.name.startswith("Tooth_") or obj.name.startswith("Headlight_")]
    
    bpy.ops.object.select_all(action='DESELECT')
    for p in all_parts:
        p.select_set(True)
    root.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.object.parent_set(type='OBJECT', keep_transform=False)
    
    # 把挖掘机放在坐标 (3, 3)
    root.location = (3, 3, 0)
    
    return root

# ======================================================
# 3. 避难所 - 庞大混凝土庇护所
# ======================================================
def build_shelter(x=0, y=0):
    # 大平台
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 0.3))
    platform = bpy.context.active_object
    platform.name = "Shelter_Platform"
    platform.scale = (6, 6, 0.3)
    platform.data.materials.append(make_material("Concrete", (0.5, 0.5, 0.5), rough=0.9))
    
    # 主体建筑
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 2.5))
    main = bpy.context.active_object
    main.name = "Shelter_Main"
    main.scale = (4, 3.5, 2.2)
    main.data.materials.append(make_material("ReinforcedConcrete", (0.42, 0.42, 0.42), rough=0.85))
    
    # 屋顶斜面（金字塔型）
    bpy.ops.mesh.primitive_cone_add(radius1=3.2, radius2=0.5, depth=1.5, location=(x, y, 4.3))
    roof = bpy.context.active_object
    roof.name = "Shelter_Roof"
    roof.scale = (1.2, 1.1, 1.0)
    roof.data.materials.append(make_material("MetalRoof", (0.4, 0.38, 0.35), rough=0.5, metal=0.6))
    
    # 入口门
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x+4.0, y, 1.5))
    door = bpy.context.active_object
    door.name = "Shelter_Door"
    door.scale = (0.1, 1.2, 1.2)
    door.data.materials.append(make_material("Door", (0.2, 0.15, 0.1), rough=0.7, metal=0.3))
    
    # 窗户（一排小窗）
    for i in range(-2, 3):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y+3.5, 2.5))
        win = bpy.context.active_object
        win.name = f"Window_{i}"
        win.scale = (0.35, 0.1, 0.3)
        win.location = (x, 3.5, 2.5 + i * 0.1 * 0)  # 重新定位
        # 实际上在背面
        pass
    
    # 防空洞入口（地下通道）
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x-3, y, 1.0))
    tunnel = bpy.context.active_object
    tunnel.name = "TunnelEntrance"
    tunnel.scale = (0.5, 1.0, 1.5)
    tunnel.data.materials.append(make_material("TunnelDark", (0.15, 0.15, 0.15), rough=0.95))
    
    return main

# ======================================================
# 4. 建筑资产：高铁车厢、飞机残骸、超市、农具
# ======================================================
def add_train_car(x, y):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 1.8))
    car = bpy.context.active_object
    car.scale = (8, 1.2, 1.8)
    car.data.materials.append(make_material("TrainBody", (0.08, 0.15, 0.38), rough=0.4, metal=0.6))
    # 窗框
    for i in range(-3, 4):
        bpy.ops.mesh.primitive_cube_add(size=0.6, location=(x + i*1.5, y + 1.21, 2.0))
        w = bpy.context.active_object; w.name="TrainWin"; w.data.materials.append(make_material("GlassTrain", (0.5, 0.7, 0.9), alpha=0.5, rough=0.1, metal=0.9))
        bpy.ops.mesh.primitive_cube_add(size=0.6, location=(x + i*1.5, y - 1.21, 2.0))
        w2 = bpy.context.active_object; w2.name="TrainWin2"; w2.data.materials.append(w.data.materials[0])
    return car

def add_plane_fuselage(x, y):
    bpy.ops.mesh.primitive_cylinder_add(radius=1.2, depth=6, location=(x, y, 2))
    fus = bpy.context.active_object
    fus.name = "PlaneFuselage"
    fus.rotation_euler = (0, math.radians(90), math.radians(15))  # 倒下歪斜
    fus.data.materials.append(make_material("PlaneMetal", (0.45, 0.48, 0.5), rough=0.4, metal=0.8))
    # 断裂截面 - 一个黑色圆
    bpy.ops.mesh.primitive_cylinder_add(radius=1.2, depth=0.3, location=(x-3, y+1, 2))
    cut = bpy.context.active_object
    cut.rotation_euler = (0, math.radians(90), 0)
    cut.data.materials.append(make_material("PlaneCut", (0.2, 0.15, 0.12), rough=0.9))
    return fus

def add_tractor(x, y):
    # 车身
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 0.8))
    body = bpy.context.active_object
    body.scale = (1.5, 1.0, 0.6)
    body.data.materials.append(make_material("TractorRed", (0.88, 0.32, 0.06), rough=0.7, metal=0.3))
    # 大后轮
    for wx in [x-1.0, x+1.0]:
        bpy.ops.mesh.primitive_cylinder_add(radius=0.6, depth=0.4, location=(wx, y, 0.5))
        wheel = bpy.context.active_object
        wheel.rotation_euler = (0, 0, math.radians(90))
        wheel.data.materials.append(make_material("Tire", (0.1, 0.1, 0.1), rough=0.9))
    # 小前轮
    for wx in [x-0.5, x+0.5]:
        bpy.ops.mesh.primitive_cylinder_add(radius=0.4, depth=0.3, location=(wx, y+0.9, 0.4))
        wheel2 = bpy.context.active_object
        wheel2.rotation_euler = (0, 0, math.radians(90))
        wheel2.data.materials.append(make_material("TireSmall", (0.1, 0.1, 0.1), rough=0.9))
    # 烟囱
    bpy.ops.mesh.primitive_cylinder_add(radius=0.12, depth=0.6, location=(x-0.8, y-0.5, 1.4))
    exhaust = bpy.context.active_object
    exhaust.data.materials.append(make_material("Exhaust", (0.3, 0.25, 0.2), rough=0.4, metal=0.6))
    return body

def add_supermarket(x, y):
    # 主仓库
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 1.5))
    store = bpy.context.active_object
    store.scale = (4, 3, 1.5)
    store.data.materials.append(make_material("Supermarket", (0.75, 0.72, 0.68), rough=0.85))
    # 屋顶（平屋顶 + 金属框架）
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 3.1))
    roof = bpy.context.active_object
    roof.scale = (4.1, 3.1, 0.1)
    roof.data.materials.append(make_material("RoofMetal", (0.5, 0.5, 0.5), rough=0.5, metal=0.7))
    # 招牌（已掉落）
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x-3.5, y, 0.3))
    sign = bpy.context.active_object
    sign.rotation_euler = (0, 0, math.radians(-20))
    sign.scale = (1.5, 0.15, 0.3)
    sign.data.materials.append(make_material("SignRusty", (0.6, 0.3, 0.2), rough=0.8, metal=0.3))
    return store

def add_gas_station(x, y):
    # 加油机
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 0.6))
    pump = bpy.context.active_object
    pump.scale = (0.5, 0.5, 0.6)
    pump.data.materials.append(make_material("GasPump", (0.95, 0.5, 0.0), rough=0.6, metal=0.3))
    # 顶棚
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, 1.8))
    canopy = bpy.context.active_object
    canopy.scale = (1.5, 1.2, 0.08)
    canopy.data.materials.append(make_material("Canopy", (0.95, 0.5, 0.0), rough=0.6))
    # 支柱
    for (px, py) in [(-0.7, -0.5), (0.7, -0.5), (-0.7, 0.5), (0.7, 0.5)]:
        bpy.ops.mesh.primitive_cylinder_add(radius=0.06, depth=1.2, location=(x+px, y+py, 1.2))
        col = bpy.context.active_object
        col.data.materials.append(make_material("Column", (0.3, 0.3, 0.3), rough=0.7, metal=0.4))
    return pump

# ======================================================
# 5. 丧尸角色
# ======================================================
def build_zombie(x, y, ztype="normal"):
    # 随机旋转
    rot = random.random() * math.pi * 2
    
    # 身体颜色
    colors = {
        "normal": (0.62, 0.62, 0.58),
        "fast":   (0.3,  0.65, 0.35),
        "tank":   (0.45, 0.35, 0.3),
        "acid":   (0.55, 0.7,  0.3)
    }
    c = colors.get(ztype, colors["normal"])
    
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.35, location=(x, y, 0.9))
    body = bpy.context.active_object
    body.scale = (0.7, 0.7, 1.2)
    body.data.materials.append(make_material("ZombieBody", c, rough=0.9))
    
    # 头
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.22, location=(x, y, 1.4))
    head = bpy.context.active_object
    head.data.materials.append(make_material("ZombieHead", c, rough=0.85))
    
    # 红眼（两个小立方体）
    bpy.ops.mesh.primitive_cube_add(size=0.06, location=(x-0.08, y+0.18, 1.42))
    eye1 = bpy.context.active_object; eye1.data.materials.append(make_material("ZombieEye", (1.0, 0.1, 0.1), rough=0.3, metal=0.5))
    bpy.ops.mesh.primitive_cube_add(size=0.06, location=(x+0.08, y+0.18, 1.42))
    eye2 = bpy.context.active_object; eye2.data.materials.append(make_material("ZombieEye", (1.0, 0.1, 0.1), rough=0.3, metal=0.5))
    
    # 手臂（伸出前方向）
    bpy.ops.mesh.primitive_cylinder_add(radius=0.07, depth=0.7, location=(x-0.25, y+0.55, 0.95))
    arm1 = bpy.context.active_object
    arm1.rotation_euler = (math.radians(60), 0, math.radians(-20))
    arm1.data.materials.append(make_material("ZombieArm", c, rough=0.9))
    
    bpy.ops.mesh.primitive_cylinder_add(radius=0.07, depth=0.7, location=(x+0.25, y+0.55, 0.95))
    arm2 = bpy.context.active_object
    arm2.rotation_euler = (math.radians(60), 0, math.radians(20))
    arm2.data.materials.append(make_material("ZombieArm", c, rough=0.9))
    
    # 腿
    bpy.ops.mesh.primitive_cylinder_add(radius=0.09, depth=0.6, location=(x-0.15, y, 0.3))
    leg1 = bpy.context.active_object
    leg1.data.materials.append(make_material("ZombieLeg", (0.25, 0.22, 0.2), rough=0.95))
    bpy.ops.mesh.primitive_cylinder_add(radius=0.09, depth=0.6, location=(x+0.15, y, 0.3))
    leg2 = bpy.context.active_object
    leg2.data.materials.append(make_material("ZombieLeg", (0.25, 0.22, 0.2), rough=0.95))
    
    # 设置旋转
    for obj in [body, head, eye1, eye2, arm1, arm2, leg1, leg2]:
        obj.rotation_euler.z = rot
    
    # parent 到 root
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.01, location=(x, y, 0))
    root = bpy.context.active_object; root.hide_set(True); root.name = f"Zombie_{ztype}_{int(x)}_{int(y)}"
    
    bpy.ops.object.select_all(action='DESELECT')
    for obj in [body, head, eye1, eye2, arm1, arm2, leg1, leg2]:
        obj.select_set(True)
    root.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.object.parent_set(type='OBJECT', keep_transform=False)
    
    return root

# ======================================================
# 6. 场景装饰 - 沙尘粒子 + 碎石 + 骸骨
# ======================================================
def add_scatter_debris():
    mat_rock = make_material("Rock", (0.45, 0.42, 0.38), rough=0.95)
    mat_bone = make_material("Bone", (0.85, 0.82, 0.75), rough=0.7)
    mat_rust = make_material("RustMetal", (0.55, 0.28, 0.15), rough=0.8, metal=0.3)
    
    for i in range(60):
        x = random.uniform(-40, 40)
        y = random.uniform(-40, 40)
        s = random.uniform(0.15, 0.5)
        # 跳过中心（挖掘机和避难所附近）
        if abs(x) < 5 and abs(y) < 5: continue
        
        kind = random.random()
        if kind < 0.6:
            # 碎石
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=s, location=(x, y, s*0.4))
            rock = bpy.context.active_object
            rock.scale.y = random.uniform(0.7, 1.0)
            rock.scale.x = random.uniform(0.7, 1.2)
            rock.data.materials.append(mat_rock)
            rock.rotation_euler.z = random.random() * math.pi * 2
        elif kind < 0.85:
            # 废铁片
            bpy.ops.mesh.primitive_cube_add(size=s, location=(x, y, s*0.15))
            metal = bpy.context.active_object
            metal.scale = (random.uniform(1, 2.5), random.uniform(0.8, 1.8), 0.15)
            metal.data.materials.append(mat_rust)
            metal.rotation_euler.z = random.random() * math.pi * 2
        else:
            # 骸骨 - 简单的椭圆代表
            bpy.ops.mesh.primitive_cylinder_add(radius=s*0.15, depth=s*1.5, location=(x, y, s*0.3))
            bone = bpy.context.active_object
            bone.data.materials.append(mat_bone)
            bone.rotation_euler = (random.uniform(-0.3, 0.3), 0, random.random() * math.pi)
    
    # 沙尘暴粒子 - 简化（Blender 5 API 有变化）
    bpy.ops.mesh.primitive_cube_add(size=0.01, location=(0, 0, 5))
    emitter = bpy.context.active_object
    emitter.name = "SandEmitter"
    try: emitter.hide_set(True)
    except: pass
    
    try:
        ps = emitter.modifiers.new(name="SandParticles", type='PARTICLE_SYSTEM')
        settings = ps.particle_system.settings
        settings.type = 'EMITTER'
        settings.count = 150
        settings.lifetime = 12.0
        try:
            settings.emit_shape = 'BOX'
            settings.emit_box = (60, 60, 5)
        except:
            pass
        settings.normal_factor = 0.3
    except Exception as e:
        print(f"  Particle system skip: {e}")
    
    mat_dust = make_material("Dust", (0.85, 0.7, 0.45), rough=0.9, alpha=0.2)
    emitter.data.materials.append(mat_dust)
    
    return emitter

# ======================================================
# 7. 光照和天空
# ======================================================
def setup_lighting():
    # 清除默认灯
    for obj in list(bpy.data.objects):
        if obj.type == 'LIGHT':
            bpy.data.objects.remove(obj, do_unlink=True)
    
    # 太阳光（昏黄的末日太阳）
    bpy.ops.object.light_add(type='SUN', location=(20, -20, 30))
    sun = bpy.context.active_object
    sun.name = "DustSun"
    sun.rotation_euler = (0.35, 0, 0.6)
    sun.data.energy = 3.5
    sun.data.color = (1.0, 0.85, 0.55)  # 昏黄
    sun.data.use_shadow = True
    try:
        sun.data.shadow_map_size = '2048'
        sun.data.shadow_bias = 0.005
        sun.data.shadow_soft_size = 2.0
    except: pass
    
    # 环境光 - Blender 5 已删除 HEMI，改用 AREA 做大面积补光
    try:
        bpy.ops.object.light_add(type='AREA', location=(0, 0, 25))
        hemi = bpy.context.active_object
        hemi.name = "AmbientFill"
        hemi.data.energy = 150
        hemi.data.shape = 'RECTANGLE'
        hemi.data.size = 60
        hemi.data.color = (0.75, 0.65, 0.5)
        hemi.data.energy = 100  # 降低避免太亮
        try:
            hemi.rotation_euler = (math.pi, 0, 0)  # 向下照
        except: pass
    except Exception as e:
        print(f"  HEMI skip: {e}")
    
    # 补光 - 从反方向来一个更暗的橙色光
    bpy.ops.object.light_add(type='AREA', location=(-15, 15, 8))
    fill = bpy.context.active_object
    fill.name = "FillLight"
    fill.data.energy = 200
    fill.data.shape = 'RECTANGLE'
    fill.data.size = 10
    fill.rotation_euler = (0.5, 0.5, 0.5)
    fill.data.color = (0.9, 0.55, 0.3)
    
    return sun

def setup_world_background():
    world = bpy.context.scene.world
    if not world:
        world = bpy.data.worlds.new("World")
        bpy.context.scene.world = world
    
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    
    # 渐变天空 - 末日昏黄
    sky = world.node_tree.nodes.new('ShaderNodeTexCoord')
    sep = world.node_tree.nodes.new('ShaderNodeSeparateXYZ')
    ramp = world.node_tree.nodes.new('ShaderNodeValToRGB')
    
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.18, 0.11, 0.04, 1.0)  # 地平线深棕
    ramp.color_ramp.elements.new(0.3)
    ramp.color_ramp.elements[1].color = (0.55, 0.42, 0.22, 1.0)  # 沙尘黄
    ramp.color_ramp.elements.new(0.6)
    ramp.color_ramp.elements[2].color = (0.7, 0.5, 0.25, 1.0)
    ramp.color_ramp.elements.new(1.0)
    ramp.color_ramp.elements[3].color = (0.25, 0.18, 0.08, 1.0)  # 顶部暗棕
    
    world.node_tree.links.new(sky.outputs["Generated"], sep.inputs["Vector"])
    world.node_tree.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    world.node_tree.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.8
    
    # 场景世界设置
    try:
        bpy.context.scene.world_settings.threshold = 0.1
        bpy.context.scene.world_settings.distance = 50.0
    except: pass

# ======================================================
# 8. 45度等距相机
# ======================================================
def setup_camera():
    bpy.ops.object.camera_add(location=(12, -12, 14))
    cam = bpy.context.active_object
    cam.name = "GameCamera_Isometric"
    # 45度俯视角
    cam.rotation_euler = (0.78, 0, 0.78)  # ~45度
    cam.data.lens = 55
    cam.data.sensor_width = 36
    cam.data.shift_x = -0.03
    cam.data.shift_y = 0.05
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = 20
    cam.data.dof.aperture_fstop = 2.8
    bpy.context.scene.camera = cam
    return cam

# ======================================================
# 9. 渲染设置
# ======================================================
def setup_render_settings():
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    try: scene.cycles.device = 'CPU'
    except: pass
    
    # 快速预览
    scene.cycles.samples = 64
    try: scene.cycles.preview_samples = 16
    except: pass
    try: scene.cycles.use_square_samples = True
    except: pass
    
    # 分辨率 - 竖屏 720x1440 但横向渲染图用 720x960 给场景看
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    
    # 阴影
    try: scene.cycles.use_shadow_catcher = False
    except: pass
    scene.view_settings.exposure = 0.95
    scene.view_settings.gamma = 1.1
    
    # 色彩管理 - Blender 5 用 AgX 替代 Filmic
    try:
        scene.display_settings.display_device = 'sRGB'
        # AgX Medium Contrast 比较接近旧 Filmic
        scene.view_settings.look = 'AgX - Medium Contrast'
        scene.view_settings.exposure = 1.0
        scene.view_settings.gamma = 1.1
    except:
        try:
            scene.view_settings.look = 'AgX - Base Contrast'
        except:
            pass
    
    # 输出
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.compression = 0

# ======================================================
# 主函数
# ======================================================
def main():
    print("=" * 50)
    print("🚜 末日挖掘机探索 - 场景构建开始")
    print("=" * 50)
    
    # 1. 地形
    print("[1/9] 构建地形...")
    ground = build_terrain()
    
    # 2. 挖掘机
    print("[2/9] 构建挖掘机...")
    excavator = build_excavator()
    excavator.location = (3, 3, 0)
    
    # 3. 避难所
    print("[3/9] 构建避难所...")
    shelter = build_shelter(0, 0)
    
    # 4. 末日建筑散落
    print("[4/9] 构建末日建筑...")
    # 高铁车厢
    add_train_car(-10, 8)
    # 飞机残骸
    add_plane_fuselage(15, -12)
    # 大农具（拖拉机）
    for (tx, ty) in [(8, 15), (-18, -5), (20, 10)]:
        add_tractor(tx, ty)
    # 掩埋超市
    add_supermarket(-15, 15)
    # 加油站
    add_gas_station(12, 18)
    add_gas_station(-20, -15)
    
    # 5. 丧尸群
    print("[5/9] 放置丧尸群...")
    z_types = ["normal", "normal", "normal", "fast", "tank", "acid"]
    for i in range(18):
        angle = random.random() * math.pi * 2
        dist = random.uniform(8, 28)
        x = math.cos(angle) * dist
        y = math.sin(angle) * dist
        ztype = z_types[int(random.random() * len(z_types))]
        build_zombie(x, y, ztype)
    
    # 6. 散落的碎石/骸骨/废铁
    print("[6/9] 场景点缀...")
    add_scatter_debris()
    
    # 7. 光照
    print("[7/9] 光照系统...")
    setup_lighting()
    setup_world_background()
    
    # 8. 相机
    print("[8/9] 45度等距相机...")
    setup_camera()
    
    # 9. 渲染设置
    print("[9/9] 渲染设置...")
    setup_render_settings()
    
    print("=" * 50)
    print(f"✅ 场景构建完成！")
    print(f"   物体数: {len(bpy.data.objects)}")
    print(f"   网格数: {len(bpy.data.meshes)}")
    print(f"   材质数: {len(bpy.data.materials)}")
    print("=" * 50)
    
    # 保存 .blend 文件
    blend_path = r"f:\output\scene.blend"
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"💾 场景已保存: {blend_path}")
    
    # 渲染预览
    preview_path = r"f:\output\scene_preview.png"
    bpy.context.scene.render.filepath = preview_path
    print("🎨 开始渲染预览图...")
    bpy.ops.render.render(write_still=True)
    print(f"   预览图: {preview_path}")
    
    # 不同角度再渲染一张（接近俯视）
    bpy.context.scene.camera.location = (0.1, -25, 28)
    bpy.context.scene.camera.rotation_euler = (0.85, 0, 0.0)
    bpy.context.scene.render.resolution_x = 1080
    bpy.context.scene.render.resolution_y = 1080
    top_path = r"f:\output\scene_topdown.png"
    bpy.context.scene.render.filepath = top_path
    print("🎨 渲染俯视视角...")
    bpy.ops.render.render(write_still=True)
    print(f"   俯视图: {top_path}")
    
    # 挖掘机特写
    bpy.context.scene.camera.location = (8, -8, 8)
    bpy.context.scene.camera.rotation_euler = (0.78, 0, 0.78)
    bpy.context.scene.render.resolution_x = 960
    bpy.context.scene.render.resolution_y = 540
    ex_path = r"f:\output\excavator_closeup.png"
    bpy.context.scene.render.filepath = ex_path
    print("🎨 渲染挖掘机特写...")
    bpy.ops.render.render(write_still=True)
    print(f"   挖掘机特写: {ex_path}")
    
    print("\n🎉 全部完成！")
    print("   在 Blender 中打开 .blend 文件查看完整场景")
    print("   三张预览图可直接查看效果")

if __name__ == "__main__":
    main()
