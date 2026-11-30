// ============================================================
// 精灵图清单（AI 建模资产入口）
// ------------------------------------------------------------
// 生成方式：Blender 打开 tools/blender_sprites.py，按脚本顶部 JOBS
// 配置模型路径，运行后会输出到 assets/sprites/<key>/<state>.png。
//
// 图集约定：
//  - dirRows：8 行 = 8 个朝向，行 0 对应 rotation 0（模型朝 +X）
//  - 每列一帧，从左到右播放
//  - 单元格为正方形（建议 128×128），整图宽 = 128×帧数，高 = 128×8
//    若调整单元格尺寸，请同步 tools/blender_sprites.py 里的 RES
//
// 任何一张图缺失/加载失败时，对应实体会自动退回原有矢量绘制，
// 因此可以先接入管线，再逐步补素材。
// ============================================================
module.exports = {
  clips: {
    // ---------------- 挖掘机（8 方向） ----------------
    excavator: {
      dirs: 8,
      layout: 'dirRows',
      eager: true,              // 主角，启动时预加载
      worldWidth: 4.2,          // 素材在世界中的横向尺寸（格）
      anchor: [0.5, 0.66],
      anchors: [
        [0.3989, 0.3132], [-0.0193, 0.4417], [-0.1333, 0.6804], [0.1237, 0.8895],
        [0.6011, 0.9465], [1.0193, 0.818], [1.1333, 0.5793], [0.8763, 0.3702]
      ],
      shadow: { rx: 1.3, ry: 0.7, strength: 0.52 },
      states: {
        idle:   { src: 'assets/sprites/excavator/idle.png',   frames: 1, fps: 0 },
        move:   { src: 'assets/sprites/excavator/move.png',   frames: 6, fps: 14 },
        dig:    { src: 'assets/sprites/excavator/dig.png',    frames: 6, fps: 12 },
        attack: { src: 'assets/sprites/excavator/attack.png', frames: 6, fps: 14 }
      }
    },

    // ---------------- 丧尸（按类型分图集） ----------------
    zombie_normal: {
      dirs: 8,
      layout: 'dirRows',
      worldWidth: 1.0,
      anchor: [0.5, 0.92],
      anchors: [
        [0.4677, 0.5103], [0.4806, 0.521], [0.5048, 0.524], [0.5263, 0.5176],
        [0.5323, 0.5055], [0.5194, 0.4947], [0.4952, 0.4917], [0.4737, 0.4982]
      ],
      shadow: { rx: 0.34, ry: 0.22, strength: 0.45 },
      states: {
        idle:   { src: 'assets/sprites/zombie_normal/idle.png',   frames: 1, fps: 0 },
        walk:   { src: 'assets/sprites/zombie_normal/walk.png',   frames: 6, fps: 10 },
        attack: { src: 'assets/sprites/zombie_normal/attack.png', frames: 6, fps: 14 }
      }
    },
    zombie_fast: {
      dirs: 8,
      layout: 'dirRows',
      worldWidth: 0.9,
      anchor: [0.5, 0.92],
      anchors: [
        [0.4295, 0.3991], [0.2868, 0.4578], [0.269, 0.5498], [0.3865, 0.6212],
        [0.5705, 0.6301], [0.7132, 0.5713], [0.731, 0.4793], [0.6135, 0.408]
      ],
      shadow: { rx: 0.3, ry: 0.2, strength: 0.45 },
      states: {
        idle:   { src: 'assets/sprites/zombie_fast/idle.png',   frames: 1, fps: 0 },
        walk:   { src: 'assets/sprites/zombie_fast/walk.png',   frames: 6, fps: 14 },
        attack: { src: 'assets/sprites/zombie_fast/attack.png', frames: 6, fps: 16 }
      }
    },
    zombie_tank: {
      dirs: 8,
      layout: 'dirRows',
      worldWidth: 1.4,
      anchor: [0.5, 0.92],
      anchors: [
        [0.5055, 0.5015], [0.4929, 0.5018], [0.4844, 0.5065], [0.4851, 0.5128],
        [0.4945, 0.5171], [0.5071, 0.5167], [0.5156, 0.512], [0.5149, 0.5057]
      ],
      shadow: { rx: 0.48, ry: 0.3, strength: 0.5 },
      states: {
        idle:   { src: 'assets/sprites/zombie_tank/idle.png',   frames: 1, fps: 0 },
        walk:   { src: 'assets/sprites/zombie_tank/walk.png',   frames: 6, fps: 8 },
        attack: { src: 'assets/sprites/zombie_tank/attack.png', frames: 6, fps: 10 }
      }
    },
    zombie_acid: {
      dirs: 8,
      layout: 'dirRows',
      worldWidth: 1.0,
      anchor: [0.5, 0.92],
      anchors: [
        [0.5652, 0.5441], [0.5945, 0.5111], [0.5685, 0.4773], [0.5024, 0.4626],
        [0.4348, 0.4756], [0.4055, 0.5087], [0.4315, 0.5425], [0.4976, 0.5571]
      ],
      shadow: { rx: 0.34, ry: 0.22, strength: 0.45 },
      states: {
        idle:   { src: 'assets/sprites/zombie_acid/idle.png',   frames: 1, fps: 0 },
        walk:   { src: 'assets/sprites/zombie_acid/walk.png',   frames: 6, fps: 10 },
        attack: { src: 'assets/sprites/zombie_acid/attack.png', frames: 6, fps: 14 }
      }
    },
    zombie_boss: {
      dirs: 8,
      layout: 'dirRows',
      worldWidth: 1.4,
      anchor: [0.5, 0.864],
      anchors: [
        [0.5023, 0.8653], [0.5033, 0.8641], [0.5023, 0.863], [0.5, 0.8625],
        [0.4977, 0.863], [0.4967, 0.8641], [0.4977, 0.8653], [0.5, 0.8658]
      ],
      shadow: { rx: 0.85, ry: 0.5, strength: 0.55 },
      states: {
        idle:   { src: 'assets/sprites/zombie_boss/idle.png',   frames: 1, fps: 0 },
        walk:   { src: 'assets/sprites/zombie_boss/walk.png',   frames: 6, fps: 8 },
        attack: { src: 'assets/sprites/zombie_boss/attack.png', frames: 6, fps: 12 }
      }
    },

    // ---------------- NPC 幸存者 ----------------
    npc: {
      dirs: 8,
      layout: 'dirRows',
      worldWidth: 1.05,
      anchor: [0.5, 0.795],
      anchors: [
        [0.5312, 0.8142], [0.5441, 0.7986], [0.5312, 0.783], [0.5, 0.7766],
        [0.4688, 0.783], [0.4559, 0.7986], [0.4688, 0.8142], [0.5, 0.8207]
      ],
      shadow: { rx: 0.34, ry: 0.22, strength: 0.45 },
      states: {
        idle:   { src: 'assets/sprites/npc/idle.png',   frames: 1, fps: 0 },
        walk:   { src: 'assets/sprites/npc/walk.png',   frames: 6, fps: 9 },
        attack: { src: 'assets/sprites/npc/attack.png', frames: 6, fps: 14 }
      }
    }
  }
};
