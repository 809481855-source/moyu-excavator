// 由 worldCampArt.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { TILE_W, TILE_H } = require('../../engine/renderer.js');
// ============================================================
// 营地建筑与设施（精灵烘焙 + 主体绘制）
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // 营地设施：静态美术烘焙成精灵，每帧一次 drawImage
  drawCampStructure(r, s) {
    const spr = this.campSprite(r, s);
    if (spr && r.ctx.drawImage) {
      r.drawWorldSprite(spr, spr.bx, spr.by);
      return;
    }
    this.renderCampStructure(r, s);
  },
  // 预烘焙营地建筑：开局一次性生成白天/夜晚贴图，避免开过去才临时烘焙
  preloadCampSprites(r) {
    if (!r || !r.worldSprite || !this.campStructures) return 0;
    const dk = r.darkK, nk = r.nightK;
    let n = 0;
    for (const s of this.campStructures) {
      if (!s) continue;
      r.darkK = 0; r.nightK = 0;
      if (this.campSprite(r, s)) n++;
      r.darkK = 1; r.nightK = 1;
      if (this.campSprite(r, s)) n++;
    }
    r.darkK = dk; r.nightK = nk;
    return n;
  },
  campSprite(r, s) {
    if (!r.worldSprite) return null;
    // 任意角度不走精灵缓存（缓存按角度分桶会串帧），直接实时绘制
    const ang = isFinite(s.rot) ? s.rot : (s.rotation || 0);
    const q = ang / (Math.PI / 2);
    if (Math.abs(q - Math.round(q)) > 0.001) return null;
    const z = r.camZoom;
    const HW = TILE_W / 2 * z, HH = TILE_H / 2 * z, ZU = 54 * z;
    // 保守包围盒（考虑到 90° 旋转与夜间灯光外溢， tallest 无线电塔约 5 格高）
    const ex = 1.85 * (HW + HH) + 20;
    const top = 5.6 * ZU + 20;
    const bot = 1.75 * (HW + HH) + 14;
    const cx = (s.x - s.y) * HW;
    const cy = (s.x + s.y) * HH;
    const night = (r.darkK || 0) > 0.25 ? 'n' : 'd';
    const rot = Math.round(((s.rot || 0) % (Math.PI * 2)) * 4) % 8;
    const key = 'camp|' + s.id + '|' + rot + '|' + (this.structureBuilt(s) ? 1 : 0) + '|' + night;
    const bx = cx - ex, by = cy - top;
    const spr = r.worldSprite(key, bx, by, ex * 2, top + bot, 6,
      (rr) => this.renderCampStructure(rr, s));
    if (!spr) return null;
    return { canvas: spr.canvas, w: spr.w, h: spr.h, bx: bx, by: by };
  },
  renderCampStructure(r, s) {
    const x = s.x, y = s.y;
    const w = 2.2, d = 1.7;
    const hsx = w / 2, hsy = d / 2;
    const raw = r;
    const ang = isFinite(s.rot) ? s.rot : (s.rotation || 0);
    // 局部旋转：建筑朝向由 s.rot 决定（编辑器里可 90° 调向）
    r = this.rotatedRenderer(r, { x: x, y: y, rot: ang, hsx: hsx, hsy: hsy, hz: 2.0 });
    const built = this.structureBuilt(s);
    const ctx = r.ctx;

    const door = (dy, u, ww, hh, col) => {
      r.wpoly(x, y, 0, [
        [u - ww / 2, dy + 0.004, 0.04], [u + ww / 2, dy + 0.004, 0.04],
        [u + ww / 2, dy + 0.004, hh], [u - ww / 2, dy + 0.004, hh]
      ], col || '#3B2A1C');
    };
    const win = (dy, u, ww, hh, zz, lit) => {
      r.wpoly(x, y, 0, [
        [u - ww / 2, dy + 0.004, zz], [u + ww / 2, dy + 0.004, zz],
        [u + ww / 2, dy + 0.004, zz + hh], [u - ww / 2, dy + 0.004, zz + hh]
      ], lit ? '#FFCB7D' : '#5F93AE');
      r.wpoly(x, y, 0, [
        [u - ww / 2 - 0.05, dy + 0.006, zz - 0.06], [u + ww / 2 + 0.05, dy + 0.006, zz - 0.06],
        [u + ww / 2 + 0.05, dy + 0.006, zz], [u - ww / 2 - 0.05, dy + 0.006, zz]
      ], 'rgba(244,234,214,0.55)');
    };

    if (!built) {
      // 未建造：虚线地基 + 加号
      const a = r.worldToScreen(x - hsx, y - hsy, 0);
      const b = r.worldToScreen(x + hsx, y - hsy, 0);
      const c2 = r.worldToScreen(x + hsx, y + hsy, 0);
      const d2 = r.worldToScreen(x - hsx, y + hsy, 0);
      ctx.save();
      ctx.setLineDash && ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(84,62,40,0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.lineTo(c2.x, c2.y); ctx.lineTo(d2.x, d2.y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash && ctx.setLineDash([]);
      const p = r.worldToScreen(x, y, 0.1);
      ctx.fillStyle = 'rgba(84,62,40,0.6)';
      ctx.font = UI.font((14 * r.camZoom), true, 'sans-serif');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+', p.x, p.y);
      ctx.restore();
      return;
    }

    const lit = r.darkK > 0.25;
    const showRight = r.faceShown ? r.faceShown('up') : true;

    // ---------- 细节绘制小工具（局部坐标，自动跟随建筑朝向） ----------
    // +v 墙面上的矩形：dy 为该墙面在局部 y 上的位置
    const faceY = (dy, u1, u2, z1, z2, fill, o) => r.wpoly(x, y, 0, [
      [u1, dy + (o || 0.006), z1], [u2, dy + (o || 0.006), z1],
      [u2, dy + (o || 0.006), z2], [u1, dy + (o || 0.006), z2]
    ], fill);
    // +u 墙面上的矩形
    const faceX = (dx, v1, v2, z1, z2, fill, o) => r.wpoly(x, y, 0, [
      [dx + (o || 0.006), v1, z1], [dx + (o || 0.006), v2, z1],
      [dx + (o || 0.006), v2, z2], [dx + (o || 0.006), v1, z2]
    ], fill);
    // 墙面竖线 / 横线
    const ribY = (dy, u, z1, z2, col, w) =>
      r.wline(x, y, 0, [u, dy + 0.005, z1], [u, dy + 0.005, z2], col, w);
    const ribX = (dx, v, z1, z2, col, w) =>
      r.wline(x, y, 0, [dx + 0.005, v, z1], [dx + 0.005, v, z2], col, w);
    // 地面污渍 / 车辙
    const stain = (wx, wy, rx, ry, col) => {
      const p = r.worldToScreen(wx, wy, 0.014);
      ctx.save();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx * TILE_W * 0.5 * r.camZoom,
        ry * TILE_H * 0.5 * r.camZoom, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    // 墙面文字（门牌 / 箱号）
    const label = (wx, wy, wz, txt, col, size) => {
      const p = r.worldToScreen(wx, wy, wz);
      ctx.save();
      ctx.font = UI.font(Math.round((size || 8) * r.camZoom), true, '"PingFang SC", sans-serif');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = col || '#E8D6AE';
      ctx.fillText(txt, p.x, p.y);
      ctx.restore();
    };

    switch (s.kind) {
      // ---------- 工坊：金属棚 + 卷帘门 + 檐口 + 烟囱 + 屋顶通风 ----------
      case 'workshop': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.75);
        r.shadow(x, y, hsx * 1.08, hsy * 1.08, 0.4, 0);
        // 混凝土散水地坪（比棚体大一圈，边缘是压出来的）
        r.box(x, y, 0, w + 0.45, d + 0.45, 0.1, '#9C968B',
          { outline: '#6C665C', outlineWidth: 1, rim: false });
        r.wline(x, y, 0, [-hsx - 0.2, hsy + 0.22, 0.1], [hsx + 0.2, hsy + 0.22, 0.1],
          'rgba(70,64,56,0.35)', 1.4);
        // 棚体
        r.box(x, y, 0.1, w, d, 1.3, '#8C9498', { outline: '#616A6E' });
        // 波纹板竖纹 / 墙裙 / 墙裙亮边
        for (let i = -4; i <= 4; i++) ribY(hsy, i * 0.25, 0.16, 1.36, 'rgba(26,30,32,0.13)', 1);
        faceY(hsy, -hsx, hsx, 0.12, 0.44, 'rgba(92,100,104,0.55)');
        faceY(hsy, -hsx, hsx, 0.44, 0.475, 'rgba(232,234,230,0.25)');
        // 双坡屋顶 + 檐口木条 + 屋脊压条
        r.roofGable(x, y, 1.4, w, d, 0.52, '#8D6A46', { overhang: 0.24, corrugationCount: 5 });
        r.wline(x, y, 0, [-hsx - 0.12, hsy + 0.12, 1.4], [hsx + 0.12, hsy + 0.12, 1.4],
          'rgba(76,54,32,0.7)', 1.8);
        r.wline(x, y, 0, [-hsx - 0.12, hsy + 0.12, 1.5], [hsx + 0.12, hsy + 0.12, 1.5],
          'rgba(48,34,20,0.42)', 1.2);
        // 屋顶通风帽 + 排气管
        r.cylinder(x - 0.62, y - 0.3, 1.66, 0.17, 0.3, '#8E979B');
        r.cylinder(x - 0.62, y - 0.3, 1.96, 0.23, 0.07, '#69737A');
        r.wline(x, y, 0, [0.52, -0.5, 1.42], [0.52, -0.5, 1.86], '#7E878B', 1.6);
        // 烟囱 + 管帽 + 拉索
        r.box(x + 0.8, y - 0.42, 1.7, 0.22, 0.22, 0.95, '#6E7478', { outline: '#4C5256' });
        r.box(x + 0.8, y - 0.42, 2.65, 0.32, 0.32, 0.08, '#4E5458',
          { outline: '#33383C', outlineWidth: 0.8, rim: false });
        r.wline(x, y, 0, [0.8, -0.42, 2.42], [1.28, -0.06, 1.42], 'rgba(70,76,80,0.72)', 1);
        // 卷帘门：门框立柱 + 门楣 + 帘片 + 门牌
        faceY(hsy, -0.86, -0.8, 0.12, 0.92, '#62696D');
        faceY(hsy, -0.1, -0.04, 0.12, 0.92, '#62696D');
        faceY(hsy, -0.86, -0.04, 0.92, 0.96, '#525A5E');
        door(hsy, -0.45, 0.74, 0.78, '#33261A');
        for (let z = 0.22; z < 0.8; z += 0.12) {
          faceY(hsy, -0.79, -0.11, z, z + 0.032, 'rgba(18,14,10,0.24)', 0.008);
        }
        // 卷帘门上的门头字（直接刷在门帘上，不会因朝向变化跑位）
        faceY(hsy, -0.8, -0.1, 0.58, 0.64, 'rgba(20,16,12,0.35)', 0.01);
        label(x - 0.45, y + hsy + 0.02, 0.49, '工坊', '#E8CF9A', 7);
        // 窗 + 窗上雨棚
        win(hsy, 0.62, 0.5, 0.4, 0.62, lit);
        r.awning(x + 0.62, y + hsy - 0.02, 1.06, 0.62, 0.3, '#57696E', '#3E4C51');
        // 门灯
        r.box(x - 0.02, y + hsy - 0.14, 1.3, 0.14, 0.16, 0.12, '#C8B26A',
          { outline: '#8E7A3A', outlineWidth: 0.6, rim: false });
        if (lit) r.windowGlow(x - 0.02, y + hsy + 0.06, 1.3, 0.7);
        // 右墙外挂配电箱 + 落水管
        if (showRight) {
          r.box(x + hsx + 0.07, y - 0.3, 0.62, 0.14, 0.34, 0.42, '#7E888C',
            { outline: '#525A5E' });
          faceX(hsx + 0.14, -0.42, -0.18, 0.7, 0.94, 'rgba(228,230,224,0.28)');
          r.wline(x, y, 0, [hsx + 0.1, -0.3, 0.42], [hsx + 0.02, -0.3, 0.14],
            'rgba(48,52,54,0.7)', 1.4);
        }
        r.wline(x, y, 0, [hsx + 0.03, hsy + 0.02, 0.12], [hsx + 0.03, hsy + 0.02, 1.36],
          '#5A646A', 1.8);
        // 地面：油渍 / 工作台 / 轮胎 / 木料堆
        stain(x - 0.4, y + hsy + 0.55, 0.72, 0.34, 'rgba(46,42,36,0.2)');
        r.box(x - hsx - 0.52, y + 0.42, 0, 0.92, 0.54, 0.46, '#9A7448',
          { outline: '#6A4C2A' });
        r.wline(x, y, 0.46, [-hsx - 0.98, 0.42, 0], [-hsx - 0.06, 0.42, 0],
          'rgba(58,44,28,0.55)', 1.4);
        r.box(x - hsx - 0.52, y + 1.05, 0, 0.86, 0.34, 0.1, '#A8815A',
          { outline: '#6E5030', outlineWidth: 0.7, rim: false });
        r.tires(x + hsx + 0.52, y + 0.68, 0, 2);
        r.crate(x + hsx + 0.64, y - 0.4, 0, 0.4);
        break;
      }
      // ---------- 仓库：两只集装箱叠放 + 角柱 + 锁杆 + 托盘货 ----------
      case 'storage': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.95);
        r.shadow(x, y, hsx * 1.09, hsy * 1.09, 0.4, 0);
        // 碎石堆场地坪
        r.box(x, y, 0, w + 0.45, d + 0.45, 0.08, '#8E877A',
          { outline: '#645E52', outlineWidth: 0.9, rim: false });
        // 下层集装箱
        r.box(x - 0.1, y + 0.25, 0.08, 2.3, 1.5, 1.04, '#7E8C64', { outline: '#5A6448' });
        for (let i = -3; i <= 3; i++) ribY(1.0, i * 0.3, 0.14, 1.1, 'rgba(30,38,24,0.16)', 1.1);
        // 两端角柱 + 顶角吊件
        faceY(1.0, -1.26, -1.16, 0.1, 1.12, 'rgba(52,60,42,0.8)');
        faceY(1.0, 0.96, 1.06, 0.1, 1.12, 'rgba(52,60,42,0.8)');
        for (const cu of [-1.2, 1.0]) {
          r.box(x - 0.1 + cu, y + 0.25, 1.12, 0.14, 0.14, 0.09, '#5A6244',
            { outline: '#3E442E', outlineWidth: 0.7, rim: false });
        }
        // 箱门锁杆 + 锁扣
        for (const u of [-0.64, -0.14]) {
          ribY(1.0, u, 0.16, 1.1, '#5C6650', 2);
          r.box(x - 0.1 + u, y + 1.0, 0.5, 0.06, 0.1, 0.16, '#4E5642',
            { outline: '#333A28', outlineWidth: 0.5, rim: false });
        }
        r.wline(x, y, 0, [-0.88, 1.005, 0.14], [-0.88, 1.005, 1.09],
          'rgba(28,34,22,0.55)', 1);
        // 上层集装箱
        r.box(x + 0.2, y - 0.55, 1.12, 2.0, 1.25, 0.95, '#A2653C', { outline: '#74472A' });
        for (let i = -3; i <= 3; i++) {
          ribY(0.075, 0.2 + i * 0.28, 1.16, 2.02, 'rgba(58,30,14,0.15)', 1.1);
        }
        // 上层箱体与下层顶面的接触阴影
        r.wline(x, y, 1.122, [-0.8, 0.075, 0], [1.2, 0.075, 0],
          'rgba(28,36,22,0.42)', 2.6);
        // 箱号牌
        faceY(0.085, -0.28, 0.66, 1.5, 1.7, '#3E2A18', 0.01);
        label(x + 0.2, y + 0.09, 1.6, 'CS-118', '#E4CB9C', 7);
        // 顶部吊角件
        for (const cu of [-0.76, 1.16]) {
          r.box(x + 0.2 + cu, y - 0.55, 2.07, 0.13, 0.13, 0.08, '#7A4A2C',
            { outline: '#4E2C16', outlineWidth: 0.6, rim: false });
        }
        // 托盘 + 缠膜货垛
        r.box(x + 1.74, y + 0.55, 0.02, 0.72, 0.56, 0.12, '#8A6A44',
          { outline: '#5A4228', outlineWidth: 0.7, rim: false });
        r.cylinder(x + 1.74, y + 0.55, 0.14, 0.3, 0.5, '#C8CFC8');
        r.cylinder(x + 1.74, y + 0.55, 0.64, 0.2, 0.06, '#B4BCB4');
        // 散货：木箱 + 油桶
        r.crate(x + hsx + 0.18, y - 0.5, 0, 0.4);
        r.crate(x + hsx + 0.34, y + 1.02, 0, 0.34);
        r.barrel(x - hsx - 0.42, y - 0.1, 0, '#8C5A3C');
        r.barrel(x - hsx - 0.46, y + 0.34, 0, '#5E7A86');
        // 叉车辙 + 油污
        stain(x + 0.3, y + 1.62, 0.94, 0.3, 'rgba(60,54,44,0.13)');
        stain(x - 0.6, y + 1.5, 0.4, 0.2, 'rgba(42,38,32,0.16)');
        break;
      }
      // ---------- 宿舍：木屋 + 亮窗 + 门廊 ----------
      case 'dorm': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.85);
        r.shadow(x, y, hsx * 1.07, hsy * 1.07, 0.4, 0);
        // 木地台
        r.box(x, y, 0, w + 0.2, d + 0.2, 0.1, '#8A6A48',
          { outline: '#5C4228', outlineWidth: 0.9, rim: false });
        r.box(x, y, 0.1, w - 0.15, d - 0.1, 1.25, '#B08A60', { outline: '#84633F' });
        // 木板横缝 + 两端角柱
        for (let z = 0.34; z < 1.34; z += 0.24) {
          r.wline(x, y, 0, [-hsx + 0.08, hsy - 0.046, z], [hsx - 0.08, hsy - 0.05, z],
            'rgba(90,64,38,0.3)', 1);
        }
        faceY(hsy - 0.05, -hsx + 0.04, -hsx + 0.14, 0.1, 1.35, 'rgba(122,88,52,0.85)');
        faceY(hsy - 0.05, hsx - 0.14, hsx - 0.04, 0.1, 1.35, 'rgba(122,88,52,0.85)');
        // 屋顶 + 檐口压条
        r.roofGable(x, y, 1.35, w, d, 0.62, '#A65B45', { overhang: 0.26, corrugationCount: 6 });
        r.wline(x, y, 0, [-hsx - 0.13, hsy + 0.09, 1.35], [hsx + 0.13, hsy + 0.09, 1.35],
          'rgba(70,42,28,0.62)', 1.7);
        // 屋顶烟管
        r.cylinder(x + 0.56, y - 0.5, 1.7, 0.1, 0.42, '#8E7A64');
        r.cylinder(x + 0.56, y - 0.5, 2.12, 0.14, 0.06, '#6A5A48');
        // 窗 + 窗台花箱
        win(hsy - 0.05, 0.55, 0.56, 0.44, 0.58, lit);
        r.box(x + 0.55, y + hsy + 0.05, 0.46, 0.62, 0.2, 0.16, '#7A5A3C',
          { outline: '#4E3A24', outlineWidth: 0.7 });
        for (let i = -1; i <= 1; i++) {
          r.box(x + 0.55 + i * 0.18, y + hsy + 0.07, 0.62, 0.1, 0.1, 0.14, '#5E8B3A',
            { outline: '#3E6024', outlineWidth: 0.5, rim: false, shadowAO: false });
        }
        // 门 + 门框 + 门楣 + 台阶
        faceY(hsy - 0.05, -0.89, -0.83, 0.1, 1.12, '#6E4E32');
        faceY(hsy - 0.05, -0.27, -0.21, 0.1, 1.12, '#6E4E32');
        faceY(hsy - 0.05, -0.89, -0.21, 1.12, 1.19, '#5E4128');
        door(hsy - 0.05, -0.55, 0.62, 1.02, '#4A3524');
        r.stairs(x - 0.55, y + hsy + 0.5, 0, 0, -1, 2, 0.72, 0.08, 0.18, '#9C8464');
        // 门廊：立柱 + 柱脚
        for (const px of [-0.34, 0.34]) {
          r.box(x + px, y + hsy + 0.44, 0, 0.1, 0.1, 1.14, '#8B6B44',
            { outline: '#5C4224', outlineWidth: 0.6 });
          r.box(x + px, y + hsy + 0.44, 0, 0.18, 0.18, 0.08, '#6E5436',
            { outline: '#4A3622', outlineWidth: 0.6, rim: false });
        }
        // 门廊雨棚
        r.awning(x, y + hsy - 0.05, 1.2, 0.7, 0.52, '#C8AE82', '#9C7A52');
        // 门灯
        r.box(x + 0.02, y + hsy - 0.14, 1.26, 0.12, 0.14, 0.12, '#C8B26A',
          { outline: '#8E7A3A', outlineWidth: 0.6, rim: false });
        if (lit) r.windowGlow(x + 0.02, y + hsy + 0.06, 1.26, 0.62);
        // 晾衣绳：两根木桩 + 衣物
        r.wline(x, y, 0, [-hsx - 0.42, hsy + 0.9, 0], [-hsx - 0.42, hsy + 0.9, 1.24],
          '#6E5638', 1.8);
        r.wline(x, y, 0, [hsx + 0.5, hsy + 1.0, 0], [hsx + 0.5, hsy + 1.0, 1.18],
          '#6E5638', 1.8);
        r.wline(x, y, 0, [-hsx - 0.42, hsy + 0.9, 1.22], [hsx + 0.5, hsy + 1.0, 1.16],
          'rgba(214,206,184,0.65)', 1);
        const cloths = [
          [-0.5, '#C8B88E', 0.26], [-0.06, '#7E94A0', 0.22], [0.34, '#B2705E', 0.24]
        ];
        for (const cth of cloths) {
          faceY(hsy + 0.95, cth[0] - cth[2] / 2, cth[0] + cth[2] / 2, 0.9, 1.18, cth[1], 0.002);
          r.wline(x, y, 0, [cth[0] - 0.06, hsy + 0.95, 1.18], [cth[0] - 0.06, hsy + 0.95, 1.23],
            'rgba(180,170,150,0.7)', 1.1);
          r.wline(x, y, 0, [cth[0] + 0.06, hsy + 0.95, 1.18], [cth[0] + 0.06, hsy + 0.95, 1.22],
            'rgba(180,170,150,0.7)', 1.1);
        }
        r.barrel(x - hsx - 0.34, y + 0.66, 0, '#5A6E72');
        r.crate(x - hsx - 0.62, y + 1.5, 0, 0.36);
        break;
      }
      // ---------- 厨房：棚子 + 烟囱 + 长桌 ----------
      case 'kitchen': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.62);
        r.shadow(x, y, hsx * 1.07, hsy * 1.07, 0.4, 0);
        // 砖砌地台 + 墙身 + 砖缝
        r.box(x, y, 0, 2.6, 1.95, 0.1, '#9A8A70',
          { outline: '#6A5C46', outlineWidth: 0.9, rim: false });
        r.box(x, y, 0.1, 2.4, 1.8, 1.15, '#C2A276', { outline: '#8E7048' });
        for (let z = 0.28; z < 1.24; z += 0.19) {
          r.wline(x, y, 0, [-1.2, hsy + 0.004, z], [1.2, hsy, z], 'rgba(122,92,58,0.22)', 1);
        }
        // 错缝砖的竖缝
        for (let row = 0; row < 6; row++) {
          const z0 = 0.1 + row * 0.19;
          for (let u = -1.08 + (row % 2) * 0.14; u < 1.14; u += 0.28) {
            ribY(hsy, u, z0, z0 + 0.19, 'rgba(122,92,58,0.16)', 1);
          }
        }
        // 平屋顶 + 女儿墙
        r.roofFlat(x, y, 1.25, 2.5, 1.9, '#8E6A45', { thickness: 0.1, parapetHeight: 0.14 });
        // 屋面：排油烟罩 + 风管 + 水箱
        r.box(x + 0.58, y - 0.28, 1.37, 0.52, 0.42, 0.34, '#8A9296', { outline: '#5A6266' });
        r.cylinder(x + 0.58, y - 0.28, 1.71, 0.12, 0.36, '#7A8488');
        r.cylinder(x + 0.58, y - 0.28, 2.07, 0.16, 0.06, '#5E686C');
        r.cylinder(x - 0.58, y - 0.4, 1.37, 0.32, 0.46, '#B2B8BA');
        r.cylinder(x - 0.58, y - 0.4, 1.83, 0.2, 0.05, '#939B9E');
        // 门 + 门框 + 菜单牌
        faceY(hsy, 0.02, 0.08, 0.1, 1.2, '#6A4C2C');
        faceY(hsy, -0.28, -0.22, 0.1, 1.2, '#6A4C2C');
        faceY(hsy, -0.28, 0.08, 1.2, 1.26, '#5A3E22');
        door(hsy, -0.1, 0.76, 0.96, '#33261A');
        faceY(hsy, 0.16, 0.66, 0.9, 1.08, '#33302A', 0.012);
        label(x + 0.41, y + hsy + 0.02, 0.99, '食堂', '#F0D79B', 7);
        // 门面雨棚
        r.awning(x, y + hsy - 0.05, 1.16, 1.9, 0.5, '#D8B24C', '#B68A2A');
        // 挂灯串：檐下一串灯泡
        r.wline(x, y, 0, [-1.24, hsy + 0.06, 1.28], [1.24, hsy + 0.06, 1.28],
          'rgba(52,42,30,0.7)', 1);
        for (let i = -2; i <= 2; i++) {
          const bp = r.worldToScreen(x + i * 0.5, y + hsy + 0.07, 1.22);
          ctx.beginPath();
          ctx.arc(bp.x, bp.y, Math.max(1.4, 2.4 * r.camZoom), 0, Math.PI * 2);
          ctx.fillStyle = lit ? '#FFD98A' : '#E4D2A6';
          ctx.fill();
        }
        // 前场：长桌 + 两条长凳
        r.box(x + 0.3, y + 2.0, 0.66, 1.12, 0.56, 0.08, '#A8815A',
          { outline: '#6E5030', outlineWidth: 0.8 });
        for (const tx of [-0.2, 0.8]) {
          for (const ty of [1.78, 2.22]) {
            r.box(x + 0.3 + tx, y + ty, 0, 0.06, 0.06, 0.66, '#7A5A3C',
              { outline: '#4E3A24', outlineWidth: 0.5, rim: false });
          }
        }
        r.box(x + 0.3, y + 1.5, 0.4, 1.04, 0.22, 0.06, '#9C7A52',
          { outline: '#66492C', outlineWidth: 0.7, rim: false });
        r.box(x + 0.3, y + 2.48, 0.4, 1.04, 0.22, 0.06, '#9C7A52',
          { outline: '#66492C', outlineWidth: 0.7, rim: false });
        // 洗菜桶 + 来自墙面的水管 + 水渍
        r.barrel(x - hsx - 0.42, y + 0.7, 0, '#5A8E9C');
        r.wline(x, y, 0, [-hsx - 0.42, 1.02, 0.72], [-hsx - 0.06, 1.02, 0.9], '#7E878B', 1.4);
        r.wline(x, y, 0, [-hsx - 0.42, 1.02, 0.55], [-hsx - 0.42, 1.02, 0.6], '#5E686C', 1.2);
        stain(x - 0.85, y + 1.5, 0.48, 0.22, 'rgba(52,60,58,0.18)');
        // 菜筐 + 木箱
        r.box(x + hsx + 0.55, y + 0.45, 0, 0.9, 0.55, 0.4, '#9A7448', { outline: '#6A4C2A' });
        r.box(x - hsx - 0.45, y + 1.55, 0, 0.5, 0.5, 0.34, '#8C9498', { outline: '#606A6E' });
        break;
      }
      // ---------- 菜园：围栏 + 土垄 + 幼苗 ----------
      case 'garden': {
        r.shadow(x, y, hsx * 1.12, hsy * 1.12, 0.3, 0);
        // 抬高的木框苗床
        r.box(x, y, 0, 2.5, 1.9, 0.12, '#6E5232',
          { outline: '#4C3820', outlineWidth: 0.8, rim: false });
        r.box(x, y, 0.12, 2.4, 1.8, 0.1, '#8A6A44',
          { outline: '#60482C', outlineWidth: 0.8, rim: false });
        // 苗床四周的木挡板
        r.box(x, y + hsy, 0, 2.5, 0.12, 0.24, '#9A7448',
          { outline: '#66492C', outlineWidth: 0.7, rim: false });
        r.box(x - hsx, y, 0, 0.12, 1.9, 0.24, '#8A6A44',
          { outline: '#5C4228', outlineWidth: 0.7, rim: false });
        r.box(x + hsx, y, 0, 0.12, 1.9, 0.24, '#A07A4C',
          { outline: '#6A4C2A', outlineWidth: 0.7, rim: false });
        for (let i = -1; i <= 1; i++) {
          r.box(x, y + i * 0.5, 0.22, 2.15, 0.3, 0.1, '#6E5232',
            { outline: '#4C3820', outlineWidth: 0.7, rim: false, shadowAO: false });
          for (let k = -2; k <= 2; k++) {
            r.box(x + k * 0.42, y + i * 0.5, 0.32, 0.16, 0.16, 0.14, '#5E8B3A',
              { outline: '#3E6024', outlineWidth: 0.6, rim: false, shadowAO: false });
          }
        }
        // 豆架：竹竿 + 横杆（中间那条垄）
        for (const bu of [-0.42, 0, 0.42]) {
          r.wline(x, y, 0.3, [bu, 0, 0], [bu + 0.04, 0, 1.05], '#C8B078', 1.4);
        }
        r.wline(x, y, 0.95, [-0.46, 0, 0], [0.48, 0, 0], '#C8B078', 1.2);
        r.wline(x, y, 0.7, [-0.46, 0, 0], [0.48, 0, 0], '#C8B078', 1.1);
        // 铁丝网围栏（后左两面）
        r.fence(x - hsx, y - hsy, x - hsx, y + hsy, 0.72, '#8E9AA0');
        r.fence(x + hsx, y - hsy, x + hsx, y + hsy, 0.72, '#8E9AA0');
        // 前侧围栏留出入口 + 木门框
        r.fence(x - hsx, y + hsy, x - 0.5, y + hsy, 0.72, '#8E9AA0');
        r.fence(x + 0.62, y + hsy, x + hsx, y + hsy, 0.72, '#8E9AA0');
        for (const gu of [-0.5, 0.62]) {
          r.box(x + gu, y + hsy, 0, 0.1, 0.1, 0.86, '#8B6B44',
            { outline: '#5C4224', outlineWidth: 0.6 });
          r.box(x + gu, y + hsy, 0.86, 0.14, 0.14, 0.07, '#6E5436',
            { outline: '#4A3622', outlineWidth: 0.5, rim: false });
        }
        // 半开的木栅门（沿门轴外摆）
        r.wline(x, y, 0.1, [0.62, hsy, 0], [0.62, hsy + 0.62, 0], '#8B6B44', 2.2);
        r.wline(x, y, 0.62, [0.62, hsy, 0], [0.62, hsy + 0.62, 0], '#8B6B44', 1.8);
        r.wline(x, y, 0.36, [0.62, hsy, 0], [0.62, hsy + 0.62, 0], '#8B6B44', 1.4);
        r.wline(x, y, 0.1, [0.62, hsy + 0.05, 0], [0.62, hsy + 0.55, 0.54], 'rgba(94,68,42,0.9)', 1.2);
        // 木牌：菜园
        r.wline(x, y, 0, [-hsx - 0.32, hsy + 0.35, 0], [-hsx - 0.32, hsy + 0.35, 1.15],
          '#7A5A3A', 2);
        r.wpoly(x, y, 0, [
          [-hsx - 0.72, hsy + 0.35, 0.82], [-hsx + 0.08, hsy + 0.35, 0.82],
          [-hsx + 0.08, hsy + 0.35, 1.12], [-hsx - 0.72, hsy + 0.35, 1.12]
        ], '#A8815A', { stroke: '#66492C', lineWidth: 0.9 });
        label(x - hsx - 0.32, y + hsy + 0.36, 0.97, '菜园', '#3E2C18', 7);
        // 洒水壶 + 水管 + 水桶
        r.cylinder(x + hsx + 0.42, y + 0.42, 0, 0.16, 0.34, '#8A9498');
        r.wline(x, y, 0.28, [hsx + 0.42, 0.42, 0], [hsx + 0.78, 0.42, 0.42], '#8A9498', 1.4);
        r.barrel(x - hsx - 0.4, y + 0.7, 0, '#5A8E9C');
        r.wline(x, y, 0.04, [-hsx - 0.4, 0.7, 0], [-hsx - 0.1, 1.2, 0.02], 'rgba(58,74,78,0.75)', 1.2);
        // 堆肥箱 + 锄头
        r.crate(x + hsx + 0.62, y - 0.75, 0, 0.46, '#6E5232');
        r.box(x + hsx + 0.62, y - 0.75, 0.4, 0.5, 0.5, 0.08, '#54401F',
          { outline: '#33260F', outlineWidth: 0.6, rim: false });
        r.wline(x, y, 0, [-hsx - 0.5, hsy - 0.35, 0], [-hsx - 0.62, hsy - 0.35, 0.92],
          '#7A5A3A', 1.4);
        r.box(x - hsx - 0.63, y + hsy - 0.35, 0.92, 0.2, 0.1, 0.08, '#6E7478',
          { outline: '#4C5256', outlineWidth: 0.5, rim: false });
        break;
      }
      // ---------- 医疗室：白墙 + 红十字 + 屋顶灯箱 + 担架 + 氧气瓶 ----------
      case 'infirmary': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.7);
        r.shadow(x, y, hsx * 1.07, hsy * 1.07, 0.4, 0);
        // 混凝土台阶地坪
        r.box(x, y, 0, 2.6, 2.1, 0.1, '#B4AC9C',
          { outline: '#847C6C', outlineWidth: 0.9, rim: false });
        r.box(x, y, 0.1, 2.4, 1.9, 1.2, '#E4DDCE', { outline: '#A89E8C' });
        // 下部浅蓝墙裙
        faceY(hsy, -hsx, hsx, 0.1, 0.44, 'rgba(150,176,186,0.55)');
        faceY(hsy, -hsx, hsx, 0.44, 0.475, 'rgba(238,242,244,0.5)');
        // 屋顶 + 檐口 + 屋脊
        r.roofGable(x, y, 1.3, 2.4, 1.9, 0.46, '#B9524A',
          { overhang: 0.22, corrugationCount: 5 });
        r.wline(x, y, 0, [-hsx - 0.11, hsy + 0.12, 1.3], [hsx + 0.11, hsy + 0.12, 1.3],
          'rgba(88,38,32,0.5)', 1.6);
        // 红十字
        faceY(hsy, -0.1, 0.1, 0.62, 1.02, '#C8433A', 0.008);
        faceY(hsy, -0.26, 0.26, 0.74, 0.9, '#C8433A', 0.007);
        faceY(hsy, -0.29, 0.29, 0.6, 1.04, 'rgba(240,236,228,0.5)', 0.004);
        // 屋顶十字灯箱
        r.box(x - 0.55, y - 0.4, 1.68, 0.3, 0.26, 0.3, '#F2EEE4',
          { outline: '#B0A896', outlineWidth: 0.7 });
        faceY(-0.26, -0.72, -0.38, 1.72, 1.92, 'rgba(200,67,58,0.9)', 0.008);
        if (lit) r.windowGlow(x - 0.55, y - 0.4, 1.84, 1.2);
        // 门 + 门框 + 台阶
        faceY(hsy, 0.46, 0.52, 0.1, 1.12, '#7E8C94');
        faceY(hsy, 1.08, 1.14, 0.1, 1.12, '#7E8C94');
        faceY(hsy, 0.46, 1.14, 1.12, 1.2, '#6E7C84');
        door(hsy, 0.78, 0.6, 1.0, '#4A5A62');
        faceY(hsy, 0.62, 0.94, 0.28, 0.5, 'rgba(190,214,222,0.5)', 0.01);
        r.stairs(x + 0.78, y + hsy + 0.58, 0, 0, -1, 2, 0.86, 0.07, 0.18, '#B4AC9C');
        // 门头雨棚 + 门灯
        r.awning(x, y + hsy - 0.05, 1.2, 0.7, 0.5, '#DCE4E8', '#AEBCC4');
        r.box(x + 1.22, y + hsy - 0.12, 1.22, 0.12, 0.14, 0.12, '#C8B26A',
          { outline: '#8E7A3A', outlineWidth: 0.6, rim: false });
        // 外挂空调 + 落水管
        if (showRight) {
          r.acUnit(x + hsx + 0.11, y - 0.1, 0.62, 0.34);
          r.wline(x, y, 0, [hsx + 0.05, -0.42, 0.1], [hsx + 0.05, -0.42, 1.24],
            '#8E9498', 1.6);
        }
        // 靠墙的折叠担架
        r.box(x - hsx - 0.34, y + 0.1, 0.56, 0.1, 1.0, 0.06, '#C8C2B4',
          { outline: '#8E8778', outlineWidth: 0.7, rim: false });
        r.wline(x, y, 0.56, [-hsx - 0.34, -0.4, 0], [-hsx - 0.34, 0.42, 0], 'rgba(120,124,128,0.9)', 1.6);
        r.wline(x, y, 0, [-hsx - 0.34, 0.46, 0], [-hsx - 0.34, 0.46, 0.9], '#9AA0A4', 1.4);
        r.wline(x, y, 0, [-hsx - 0.34, -0.44, 0], [-hsx - 0.34, -0.44, 0.9], '#9AA0A4', 1.4);
        // 两只氧气瓶 + 医疗废物桶
        r.cylinder(x + hsx + 0.34, y + 0.72, 0, 0.12, 0.72, '#5E8E7A');
        r.cylinder(x + hsx + 0.34, y + 0.72, 0.72, 0.06, 0.12, '#8E9498');
        r.cylinder(x + hsx + 0.62, y + 0.62, 0, 0.12, 0.62, '#6A9A86');
        r.barrel(x + hsx + 0.2, y + 1.2, 0, '#B24A3C');
        stain(x - 0.9, y + hsy + 0.5, 0.4, 0.2, 'rgba(60,64,66,0.13)');
        break;
      }
      // ---------- 水塔：四腿 + 斜撑 + 平台护栏 + 爬梯 + 管路阀门 ----------
      case 'water': {
        r.castShadow(x - 1, y - 1, x + 1, y + 1, 0.35, 2.6);
        r.shadow(x, y, 1.05, 0.85, 0.35, 0);
        // 四个混凝土独立基础
        for (const sx2 of [-1, 1]) {
          for (const sy2 of [-1, 1]) {
            r.box(x + sx2 * 0.62, y + sy2 * 0.62, 0, 0.34, 0.34, 0.24, '#A8A294',
              { outline: '#726C60', outlineWidth: 0.8, rim: false });
          }
        }
        // 塔腿
        for (const sx2 of [-1, 1]) {
          for (const sy2 of [-1, 1]) {
            r.wline(x, y, 0, [sx2 * 0.62, sy2 * 0.62, 0.2], [sx2 * 0.5, sy2 * 0.5, 2.1], '#6E6252', 2.4);
          }
        }
        // 两道水平箍 + 交叉斜撑
        for (const zz of [0.8, 1.5]) {
          const k = 1 - (zz / 2.1) * 0.16;
          r.wline(x, y, zz, [-0.62 * k, -0.62 * k, 0], [0.62 * k, -0.62 * k, 0], 'rgba(96,86,72,0.75)', 1.2);
          r.wline(x, y, zz, [-0.62 * k, 0.62 * k, 0], [0.62 * k, 0.62 * k, 0], 'rgba(96,86,72,0.75)', 1.2);
          r.wline(x, y, zz, [-0.62 * k, -0.62 * k, 0], [-0.62 * k, 0.62 * k, 0], 'rgba(96,86,72,0.55)', 1.1);
          r.wline(x, y, zz, [0.62 * k, -0.62 * k, 0], [0.62 * k, 0.62 * k, 0], 'rgba(96,86,72,0.55)', 1.1);
        }
        r.wline(x, y, 0, [-0.6, 0.6, 0.24], [0.6, -0.6, 1.9], 'rgba(88,78,64,0.7)', 1.3);
        r.wline(x, y, 0, [0.6, 0.6, 0.24], [-0.6, -0.6, 1.9], 'rgba(88,78,64,0.7)', 1.3);
        // 平台 + 护栏
        r.box(x, y, 2.1, 1.6, 1.6, 0.1, '#7E7262', { outline: '#544A3C', outlineWidth: 0.8 });
        r.railing(x, y + 0.72, 2.2, 1.5, 0.1, 0.48, '#7A7160');
        r.railing(x + 0.72, y, 2.2, 0.1, 1.5, 0.42, '#7A7160');
        // 水箱 + 箍带 + 顶盖 + 通气帽
        r.cylinder(x, y, 2.2, 0.72, 1.0, '#AEB6BA');
        for (const zz of [2.46, 2.76, 3.06]) {
          r.wline(x, y, zz, [-0.7, 0, 0], [0.7, 0, 0], 'rgba(92,102,106,0.55)', 1.4);
        }
        r.cylinder(x, y, 3.2, 0.52, 0.16, '#8E979B');
        r.cylinder(x, y, 3.36, 0.12, 0.14, '#6E777B');
        // 出水立管 + 阀门手轮
        r.wline(x + 0.66, y + 0.34, 0, [0, 0, 2.24], [0, 0, 0.5], '#6E7478', 2.2);
        r.wline(x + 0.66, y + 0.34, 0.5, [0, 0, 0], [0.44, 0.3, 0], '#6E7478', 2);
        const vp = r.worldToScreen(x + 0.66, y + 0.36, 1.1);
        ctx.beginPath();
        ctx.arc(vp.x, vp.y, Math.max(2.2, 3.4 * r.camZoom), 0, Math.PI * 2);
        ctx.strokeStyle = '#B84A3A';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        // 水位标尺
        faceY(0.74, -0.16, -0.06, 2.3, 3.1, 'rgba(236,238,232,0.8)', 0.01);
        for (let i = 0; i < 6; i++) {
          faceY(0.74, -0.16, i % 2 ? -0.11 : -0.08, 2.35 + i * 0.12, 2.39 + i * 0.12,
            'rgba(52,58,60,0.8)', 0.012);
        }
        // 地面水渍 + 水桶
        stain(x + 0.1, y + 1.15, 0.6, 0.26, 'rgba(48,66,70,0.16)');
        r.barrel(x - 0.95, y + 0.75, 0, '#5A8E9C');
        break;
      }
      // ---------- 炼油：卧式罐 + 管道 + 火光 ----------
      case 'refinery': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.42, 1.62);
        r.shadow(x, y, hsx * 1.07, hsy * 1.07, 0.4, 0);
        // 带围堰的混凝土台
        r.box(x, y, 0, 2.4, 1.8, 0.2, '#8A7C64', { outline: '#5E5442', outlineWidth: 0.9 });
        r.box(x, y + hsy, 0, 2.4, 0.12, 0.34, '#9A8C74',
          { outline: '#66594A', outlineWidth: 0.7, rim: false });
        r.box(x, y - hsy, 0, 2.4, 0.12, 0.34, '#7E7058',
          { outline: '#57493A', outlineWidth: 0.7, rim: false });
        // 卧式储罐 ×2：罐身 + 加强环 + 鞍座
        r.cylinder(x - 0.45, y + 0.1, 0.2, 0.62, 1.0, '#8E7BA0');
        r.cylinder(x + 0.6, y - 0.2, 0.2, 0.5, 0.8, '#7E6A94');
        for (const zz of [0.45, 0.75]) {
          r.wline(x, y, zz, [-1.03, 0.1, 0], [-0.13, 0.1, 0], 'rgba(58,48,70,0.45)', 1.2);
        }
        r.box(x - 0.45, y + 0.1, 0.2, 0.3, 1.1, 0.14, '#6E6252',
          { outline: '#4A4038', outlineWidth: 0.6, rim: false });
        r.box(x + 0.6, y - 0.2, 0.2, 0.26, 0.95, 0.12, '#6E6252',
          { outline: '#4A4038', outlineWidth: 0.6, rim: false });
        // 罐顶人孔
        r.cylinder(x - 0.45, y + 0.1, 1.2, 0.16, 0.1, '#6A5E78');
        r.cylinder(x + 0.6, y - 0.2, 1.0, 0.14, 0.09, '#5E5470');
        // 管路：主管 + 支管 + 法兰
        r.wline(x, y, 0, [-0.45, 0.1, 0.8], [0.6, -0.2, 1.4], '#6E7478', 2.2);
        r.wline(x, y, 0, [0.6, -0.2, 1.4], [1.15, -0.4, 0.5], '#6E7478', 2.2);
        r.wline(x, y, 0, [1.15, -0.4, 0.5], [1.15, 0.7, 0.5], '#666C70', 2);
        r.wline(x, y, 0, [1.15, 0.7, 0.5], [1.15, 0.7, 0.22], '#666C70', 2);
        for (const f of [[0.05, -0.05, 1.1], [0.88, -0.3, 0.95]]) {
          r.wline(x, y, 0, [f[0], f[1], f[2] - 0.05], [f[0], f[1], f[2] + 0.05], '#8E9498', 3.4);
        }
        // 阀门手轮
        const wh = r.worldToScreen(x + 1.15, y + 0.7, 0.72);
        ctx.beginPath();
        ctx.arc(wh.x, wh.y, Math.max(2.4, 3.6 * r.camZoom), 0, Math.PI * 2);
        ctx.strokeStyle = '#B84A3A';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        // 检修平台 + 四根支柱 + 护栏 + 爬梯
        r.box(x + 0.35, y - 0.1, 1.36, 0.9, 0.7, 0.08, '#7E7262',
          { outline: '#544A3C', outlineWidth: 0.7, rim: false });
        for (const pgx of [-0.38, 0.38]) {
          for (const pgy of [-0.28, 0.28]) {
            r.box(x + 0.35 + pgx, y - 0.1 + pgy, 0.2, 0.08, 0.08, 1.16, '#6E6454',
              { outline: '#464034', outlineWidth: 0.5, rim: false });
          }
        }
        r.wline(x, y, 0.55, [-0.03, -0.38, 0], [0.73, -0.38, 0], 'rgba(90,82,66,0.6)', 1.1);
        r.wline(x, y, 0.55, [-0.03, 0.18, 0], [0.73, 0.18, 0], 'rgba(90,82,66,0.6)', 1.1);
        r.railing(x + 0.35, y - 0.1, 1.44, 0.86, 0.62, 0.42, '#7A7160');
        r.wline(x, y, 0, [0.86, 0.28, 0.22], [0.86, 0.28, 1.36], '#6E6A62', 1.4);
        r.wline(x, y, 0, [0.66, 0.28, 0.22], [0.66, 0.28, 1.36], '#6E6A62', 1.4);
        for (let i = 1; i < 6; i++) {
          r.wline(x, y, 0.22 + i * 0.19, [0.66, 0.28, 0], [0.86, 0.28, 0], '#6E6A62', 1.1);
        }
        // 警示条纹 + 桶堆
        r.warningStripes(x - 0.9, y + 0.92, 0, 0.6, 0.2, 0, 1);
        r.barrel(x - hsx - 0.42, y + 1.0, 0, '#8E5A3C');
        r.barrel(x - hsx - 0.12, y + 1.34, 0, '#6E7A52');
        // 地面油污
        stain(x + 0.5, y + 1.5, 0.72, 0.3, 'rgba(40,34,28,0.22)');
        stain(x - 0.9, y + 1.5, 0.4, 0.22, 'rgba(34,30,24,0.24)');
        // 炼油炉火
        const fp = r.worldToScreen(x + 0.15, y + 0.55, 0.24);
        const fl = 0.7 + 0.3 * Math.sin(r.time * 9);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fg = ctx.createRadialGradient(fp.x, fp.y, 0, fp.x, fp.y, 26 * r.camZoom * fl);
        fg.addColorStop(0, 'rgba(255,178,86,0.65)');
        fg.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fp.x, fp.y, 26 * r.camZoom * fl, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      }
      // ---------- 眺望塔：四腿高台 + 沙袋护栏 + 重型机枪 ----------
      case 'guard': {
        const H = 2.5;                 // 平台高度
        const lx = 0.66, ly = 0.56;
        r.castShadow(x - 1.0, y - 1.0, x + 1.0, y + 1.0, 0.42, 1.9);
        r.shadow(x, y, 1.0, 0.95, 0.38, 0);
        // 四根承重腿
        const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (let i = 0; i < 4; i++) {
          const sx = legs[i][0], sy = legs[i][1];
          r.box(x + sx * lx, y + sy * ly, 0, 0.26, 0.26, H,
            sx * sy > 0 ? '#7A5F38' : '#8B6E42',
            { outline: '#553F22', outlineWidth: 0.6 });
        }
        // 交叉斜撑
        r.wline(x, y, 0, [-lx, -ly, 0.28], [lx, -ly, H - 0.38], '#6A5230', 1.4);
        r.wline(x, y, 0, [lx, -ly, 0.28], [-lx, -ly, H - 0.38], '#6A5230', 1.4);
        r.wline(x, y, 0, [-lx, ly, 0.28], [lx, ly, H - 0.38], '#6A5230', 1.4);
        r.wline(x, y, 0, [lx, ly, 0.28], [-lx, ly, H - 0.38], '#6A5230', 1.4);
        // 平台
        r.box(x, y, H, 2.1, 1.8, 0.24, '#9C7C4E', { outline: '#6A5230' });
        // 四边沙袋护栏
        const bagCols = ['#A89675', '#B6A582'];
        for (let i = -2; i <= 2; i++) {
          const t = i * 0.38;
          r.box(x + t, y - 0.82, H + 0.24, 0.34, 0.24, 0.36, bagCols[(i + 4) % 2],
            { outline: '#7C6C50', outlineWidth: 0.6 });
          r.box(x + t, y + 0.82, H + 0.24, 0.34, 0.24, 0.36, bagCols[(i + 5) % 2],
            { outline: '#7C6C50', outlineWidth: 0.6 });
        }
        for (let i = -1; i <= 1; i++) {
          const t = i * 0.42;
          r.box(x - 0.86, y + t, H + 0.24, 0.24, 0.34, 0.36, bagCols[(i + 4) % 2],
            { outline: '#7C6C50', outlineWidth: 0.6 });
          r.box(x + 0.86, y + t, H + 0.24, 0.24, 0.34, 0.36, bagCols[(i + 5) % 2],
            { outline: '#7C6C50', outlineWidth: 0.6 });
        }
        // 塔顶照明灯
        r.wline(x - 0.86, y - 0.82, H + 0.24, [0, 0, 0], [0, 0, 0.62], '#6E6A62', 1.4);
        r.box(x - 0.86, y - 0.82, H + 0.86, 0.24, 0.24, 0.2, '#C8B26A',
          { outline: '#8E7A3A', outlineWidth: 0.6 });
        // 重型机枪：枪座 + 弹箱 + 双枪管
        const gz = H + 0.24;
        r.box(x + 0.15, y - 0.1, gz, 0.5, 0.42, 0.26, '#5E5E5A',
          { outline: '#3E3E3A', outlineWidth: 0.6 });
        r.box(x - 0.26, y + 0.22, gz + 0.02, 0.34, 0.3, 0.22, '#6D6B3E',
          { outline: '#4A4826', outlineWidth: 0.6 });
        r.wline(x + 0.15, y - 0.1, gz + 0.24, [0, 0, 0], [0.95, 0.02, 0.1], '#3F413E', 2.4);
        r.wline(x + 0.15, y - 0.1, gz + 0.3, [-0.1, 0.2, 0], [0.82, 0.22, 0.08], '#33352F', 1.8);
        // 平台横梁 + 底脚垫木
        for (const zz of [0.92, 1.72]) {
          r.wline(x, y, zz, [-lx, -ly, 0], [lx, -ly, 0], 'rgba(90,70,42,0.72)', 1.7);
          r.wline(x, y, zz, [-lx, ly, 0], [lx, ly, 0], 'rgba(90,70,42,0.72)', 1.7);
          r.wline(x, y, zz, [-lx, -ly, 0], [-lx, ly, 0], 'rgba(90,70,42,0.5)', 1.3);
        }
        for (const L of legs) {
          r.box(x + L[0] * lx, y + L[1] * ly, 0, 0.36, 0.36, 0.12, '#6E6450',
            { outline: '#4A4232', outlineWidth: 0.6, rim: false });
        }
        // 上塔楼梯（从地面外挂到平台）
        r.stairs(x, y + 1.9, 0, 0, -1, 5, 0.7, 0.5, 0.34, '#8B6E42');
        // 平台踢脚板
        r.box(x, y - 0.88, H + 0.16, 2.1, 0.06, 0.12, '#7A5F38',
          { outline: '#553F22', outlineWidth: 0.5, rim: false });
        r.box(x + 0.9, y, H + 0.16, 0.06, 1.8, 0.12, '#7A5F38',
          { outline: '#553F22', outlineWidth: 0.5, rim: false });
        // 平台上的弹药箱 + 水壶
        r.box(x - 0.38, y + 0.42, gz, 0.34, 0.26, 0.22, '#6D6B3E',
          { outline: '#4A4826', outlineWidth: 0.6 });
        r.box(x - 0.38, y + 0.42, gz + 0.22, 0.1, 0.26, 0.04, '#8E8A56',
          { outline: '#4A4826', outlineWidth: 0.4, rim: false });
        r.cylinder(x - 0.7, y - 0.42, gz, 0.09, 0.2, '#5E7A66');
        // 角上的风向袋
        r.wline(x - 0.95, y - 0.9, H + 0.2, [0, 0, 0], [0, 0, 1.1], '#7E7A72', 1.4);
        r.wpoly(x, y, H + 1.2, [
          [-0.95, -0.9, 0], [-0.95, -0.9 + 0.62, 0.1],
          [-0.95, -0.9 + 0.62, -0.1], [-0.95, -0.9, -0.14]
        ], '#D87A3A', { stroke: '#9E5226', lineWidth: 0.7 });
        // 塔底杂物
        r.crate(x - 1.05, y + 0.7, 0, 0.4);
        r.barrel(x + 1.0, y + 0.9, 0, '#6E7A52');
        break;
      }
      // ---------- 温室大棚：玻璃棚 + 钢结构骨架 + 菜畦 ----------
      case 'greenhouse': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.35, 1.7);
        r.shadow(x, y, hsx * 1.05, hsy * 1.05, 0.32, 0);
        r.box(x, y, 0, w + 0.4, d + 0.4, 0.1, '#8E877A',
          { outline: '#625C50', outlineWidth: 0.8, rim: false });
        r.box(x, y, 0.1, 2.3, 1.85, 0.3, '#A8AEA2', { outline: '#6E766C' });
        // 玻璃墙 + 钢结构竖肋
        r.box(x, y, 0.4, 2.16, 1.7, 1.05, 'rgba(206,236,222,0.45)', { outline: '#7FA694' });
        for (let i = -3; i <= 3; i++) {
          ribY(0.85, i * 0.3, 0.42, 1.45, 'rgba(92,124,108,0.6)', 1.1);
        }
        faceY(0.85, -hsx, hsx, 1.42, 1.48, 'rgba(102,132,116,0.55)');
        // 玻璃双坡屋顶 + 屋脊
        r.roofGable(x, y, 1.45, 2.16, 1.7, 0.55, 'rgba(204,238,224,0.42)',
          { overhang: 0.16, corrugationCount: 4 });
        r.wline(x, y, 0, [-hsx - 0.06, 0, 1.98], [hsx + 0.06, 0, 1.98], '#7E9A88', 1.4);
        // 棚内菜畦（透过玻璃可见的鲜绿）
        for (let i = -1; i <= 1; i++) {
          r.box(x, y + i * 0.46, 0.44, 1.85, 0.26, 0.12, '#5E8B3A',
            { outline: '#3E6024', outlineWidth: 0.6, rim: false, shadowAO: false });
        }
        // 侧面通风窗 + 门口 + 水桶
        faceY(0.85, 0.5, 0.95, 0.7, 1.18, 'rgba(230,246,238,0.55)', 0.01);
        faceY(0.85, 0.5, 0.95, 1.16, 1.2, 'rgba(96,128,112,0.6)');
        door(0.85, -0.52, 0.5, 0.92, '#3A4A40');
        r.barrel(x - hsx - 0.4, y + 0.62, 0, '#5A8E9C');
        // 木牌
        r.wline(x, y, 0, [hsx + 0.34, hsy + 0.2, 0], [hsx + 0.34, hsy + 0.2, 1.1], '#7A5A3A', 1.7);
        r.wpoly(x, y, 0, [
          [hsx + 0.06, hsy + 0.2, 0.78], [hsx + 0.62, hsy + 0.2, 0.78],
          [hsx + 0.62, hsy + 0.2, 1.06], [hsx + 0.06, hsy + 0.2, 1.06]
        ], '#A8815A', { stroke: '#66492C', lineWidth: 0.8 });
        label(x + hsx + 0.34, y + hsy + 0.22, 0.92, '温室', '#3E2C18', 7);
        stain(x - 0.7, y + hsy + 0.45, 0.5, 0.2, 'rgba(58,74,66,0.14)');
        break;
      }
      // ---------- 蓄水池：圆形混凝土水罐 + 爬梯 + 出水管 ----------
      case 'cistern': {
        r.castShadow(x - 1, y - 1, x + 1, y + 1, 0.4, 1.5);
        r.shadow(x, y, 1.02, 0.9, 0.36, 0);
        r.cylinder(x, y, 0, 1.04, 1.25, '#9CA5A1');
        r.cylinder(x, y, 1.25, 1.12, 0.12, '#7E8985');
        r.cylinder(x + 0.08, y - 0.08, 1.37, 0.2, 0.08, '#5E6A66');
        for (const zz of [0.36, 0.72, 1.06]) {
          r.cylinder(x, y, zz, 1.05, 0.05, 'rgba(104,114,110,0.55)');
        }
        // 顶部通气管与检修口
        r.cylinder(x - 0.42, y + 0.22, 1.37, 0.1, 0.28, '#7E8985');
        r.cylinder(x - 0.42, y + 0.22, 1.65, 0.14, 0.06, '#5E6A66');
        // 出水管 + 阀门
        r.wline(x + 0.82, y + 0.28, 0, [0, 0, 0.9], [0.6, 0.2, 0.9], '#6E7478', 2.2);
        r.wline(x + 1.42, y + 0.48, 0, [0, 0, 0.9], [0, 0, 0.3], '#666C70', 2);
        const vp = r.worldToScreen(x + 0.82, y + 0.3, 0.68);
        ctx.beginPath();
        ctx.arc(vp.x, vp.y, Math.max(2.2, 3.2 * r.camZoom), 0, Math.PI * 2);
        ctx.strokeStyle = '#B84A3A';
        ctx.lineWidth = 1.7;
        ctx.stroke();
        // 爬梯
        for (const lx of [-0.2, 0.2]) {
          r.wline(x + 0.42 + lx, y + 0.94, 0, [0, 0, 0], [0, 0, 1.62], '#6E7478', 1.3);
        }
        for (let i = 1; i < 6; i++) {
          r.wline(x + 0.42, y + 0.94, i * 0.26, [-0.2, 0, 0], [0.2, 0, 0], '#6E7478', 1.1);
        }
        stain(x + 0.1, y + 1.2, 0.7, 0.26, 'rgba(46,66,70,0.16)');
        r.barrel(x - 1.1, y + 0.5, 0, '#5A8E9C');
        break;
      }
      // ---------- 净水站：双滤罐 + 泵机 + 管路 ----------
      case 'purifier': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.36, 1.4);
        r.shadow(x, y, hsx * 1.04, hsy * 1.04, 0.34, 0);
        r.box(x, y, 0, 2.35, 1.85, 0.12, '#8A9296', { outline: '#5E666A', outlineWidth: 0.8 });
        // 两只立式滤罐
        r.cylinder(x - 0.52, y + 0.1, 0.12, 0.42, 1.24, '#5E9AC0');
        r.cylinder(x - 0.52, y + 0.1, 1.36, 0.3, 0.14, '#43809F');
        r.cylinder(x + 0.5, y - 0.18, 0.12, 0.36, 1.05, '#6AA6C8');
        r.cylinder(x + 0.5, y - 0.18, 1.17, 0.26, 0.12, '#4A88A8');
        for (const zz of [0.5, 0.86]) {
          r.wline(x, y, zz, [-0.98, 0.1, 0], [-0.06, 0.1, 0], 'rgba(40,72,88,0.45)', 1.2);
          r.wline(x, y, zz, [0.12, -0.18, 0], [0.88, -0.18, 0], 'rgba(40,72,88,0.4)', 1.1);
        }
        // 泵机 + 压力表 + 管路
        r.box(x + 0.02, y + 0.62, 0.12, 0.62, 0.5, 0.55, '#7E888C', { outline: '#525A5E' });
        r.wline(x, y, 0, [-0.52, 0.1, 0.72], [0.02, 0.62, 0.72], '#6E7478', 1.9);
        r.wline(x, y, 0, [0.02, 0.62, 0.72], [0.5, -0.18, 0.72], '#6E7478', 1.9);
        r.wline(x, y, 0, [0.5, -0.18, 0.72], [0.98, -0.18, 0.72], '#666C70', 1.7);
        const gp = r.worldToScreen(x + 0.02, y + 0.88, 0.72);
        ctx.beginPath();
        ctx.arc(gp.x, gp.y, Math.max(2.4, 3.6 * r.camZoom), 0, Math.PI * 2);
        ctx.fillStyle = '#E8EEE8';
        ctx.fill();
        ctx.strokeStyle = '#5A6E76';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(gp.x, gp.y);
        ctx.lineTo(gp.x + 2.2 * r.camZoom, gp.y - 1.4 * r.camZoom);
        ctx.stroke();
        // 蓝色蓄水桶 + 过滤芯备件
        r.cylinder(x - 0.95, y + 0.78, 0.12, 0.24, 0.7, '#5EA8C8');
        r.crate(x + 0.95, y + 0.5, 0.12, 0.34, '#8A9498');
        label(x + 0.02, y + hsy + 0.02, 0.5, '净水', '#D6F2FA', 6);
        stain(x - 0.8, y + 1.18, 0.6, 0.22, 'rgba(42,62,66,0.18)');
        break;
      }
      // ---------- 发电机房：混凝土机房 + 排气管 + 油桶 ----------
      case 'generator': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.55);
        r.shadow(x, y, hsx * 1.06, hsy * 1.06, 0.36, 0);
        r.box(x, y, 0, 2.35, 1.85, 0.12, '#8E8A80', { outline: '#625E54', outlineWidth: 0.8 });
        r.box(x, y, 0.12, 2.15, 1.65, 1.05, '#8A8E84', { outline: '#5E6258' });
        // 散热百叶 + 警示条
        for (let i = 0; i < 5; i++) {
          faceY(0.83, 0.42, 0.96, 0.3 + i * 0.13, 0.37 + i * 0.13, 'rgba(40,44,38,0.35)', 0.008);
        }
        faceY(0.83, -hsx, hsx, 0.16, 0.28, 'rgba(226,178,70,0.62)');
        door(0.83, -0.5, 0.66, 0.9, '#3A3E36');
        // 平屋顶 + 排气管 + 电缆
        r.roofFlat(x, y, 1.17, 2.2, 1.7, '#6E7268', { thickness: 0.1, parapetHeight: 0.12 });
        r.cylinder(x + 0.6, y - 0.3, 1.27, 0.12, 0.85, '#5E6258');
        r.cylinder(x + 0.6, y - 0.3, 2.12, 0.16, 0.08, '#3E4238');
        r.wline(x, y, 0, [hsx, hsy - 0.1, 0.5], [hsx + 0.9, hsy - 0.1, 0.24], 'rgba(38,36,32,0.7)', 1.2);
        // 门外柴油桶 + 油尺
        r.barrel(x - hsx - 0.35, y + 0.55, 0, '#8C5A3C');
        r.barrel(x - hsx - 0.62, y + 0.88, 0, '#6E7A52');
        r.barrel(x + hsx + 0.32, y + 0.62, 0, '#8C5A3C');
        // 运行指示灯
        const lp = r.worldToScreen(x - 0.5, y + hsy + 0.02, 1.0);
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, Math.max(1.6, 2.4 * r.camZoom), 0, Math.PI * 2);
        ctx.fillStyle = lit ? '#FFD86A' : '#7A8A5A';
        ctx.fill();
        if (lit) r.windowGlow(x - 0.5, y + hsy + 0.1, 0.95, 0.4);
        label(x + 0.02, y + hsy + 0.02, 0.44, '电力', '#F0E2CE', 6);
        stain(x + 0.4, y + 1.2, 0.7, 0.24, 'rgba(40,36,30,0.2)');
        break;
      }
      // ---------- 无线电塔：混凝土基座 + 格构桅杆 + 天线锅 ----------
      case 'radio': {
        r.castShadow(x - 0.7, y - 0.7, x + 0.7, y + 0.7, 0.4, 3.2);
        r.shadow(x, y, 0.85, 0.8, 0.34, 0);
        r.box(x, y, 0, 1.9, 1.7, 0.18, '#9A9488', { outline: '#686258', outlineWidth: 0.8 });
        // 设备间
        r.box(x - 0.5, y + 0.42, 0.18, 1.0, 0.86, 0.9, '#8C9498', { outline: '#616A6E' });
        r.roofFlat(x - 0.5, y + 0.42, 1.08, 1.04, 0.9, '#6E7278', { thickness: 0.08, parapetHeight: 0.1 });
        door(0.85, -0.5, 0.4, 0.72, '#33383A');
        // 格构桅杆：四腿收分 + 横撑 + 交叉斜撑
        const base = 0.42, topW = 0.12, Hm = 4.1;
        const leg = (sx2, sy2) => {
          const bx0 = sx2 * base, by0 = sy2 * base;
          const bx1 = sx2 * topW, by1 = sy2 * topW;
          r.wline(x + 0.55, y - 0.32, 0, [bx0, by0, 0.18], [bx1, by1, Hm], '#7E8A90', 1.7);
        };
        leg(-1, -1); leg(1, -1); leg(1, 1); leg(-1, 1);
        for (let i = 1; i <= 4; i++) {
          const t = i / 5, zz = 0.18 + Hm * t;
          const k = base + (topW - base) * t;
          r.wline(x + 0.55, y - 0.32, zz, [-k, -k, 0], [k, -k, 0], 'rgba(96,108,112,0.75)', 1.1);
          r.wline(x + 0.55, y - 0.32, zz, [-k, k, 0], [k, k, 0], 'rgba(96,108,112,0.75)', 1.1);
          r.wline(x + 0.55, y - 0.32, zz, [-k, -k, 0], [-k, k, 0], 'rgba(96,108,112,0.55)', 1);
          r.wline(x + 0.55, y - 0.32, zz, [k, -k, 0], [k, k, 0], 'rgba(96,108,112,0.55)', 1);
        }
        // 天线锅 + 顶部信标
        r.dish(x + 0.55, y - 0.32, 2.9, 0.72);
        r.wline(x + 0.55, y - 0.32, Hm, [0, 0, 0], [0, 0, 0.62], '#8A9092', 1.4);
        const bp = r.worldToScreen(x + 0.55, y - 0.32, Hm + 0.64);
        ctx.beginPath();
        ctx.arc(bp.x, bp.y, Math.max(1.8, 2.8 * r.camZoom), 0, Math.PI * 2);
        ctx.fillStyle = lit ? '#FF7A5A' : '#8A6A5A';
        ctx.fill();
        if (lit) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const rg2 = ctx.createRadialGradient(bp.x, bp.y, 0, bp.x, bp.y, 16 * r.camZoom);
          rg2.addColorStop(0, 'rgba(255,96,64,0.6)');
          rg2.addColorStop(1, 'rgba(255,96,64,0)');
          ctx.fillStyle = rg2;
          ctx.beginPath();
          ctx.arc(bp.x, bp.y, 16 * r.camZoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        // 拉索 + 电缆
        for (const sgn of [-1, 1]) {
          r.wline(x + 0.55, y - 0.32, 0, [sgn * 0.14, 0, 3.2], [sgn * 1.5, 0, 0.1], 'rgba(80,86,88,0.55)', 0.9);
        }
        r.wline(x, y, 0, [-0.02, 0.85, 0.2], [-0.02, 1.4, 0.04], 'rgba(40,38,34,0.7)', 1.1);
        label(x - 0.5, y + 0.86, 0.5, '通信', '#E8D6AE', 6);
        break;
      }
      // ---------- 修理厂：敞开式维修棚 + 吊架 + 轮胎堆 ----------
      case 'repair': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.8);
        r.shadow(x, y, hsx * 1.06, hsy * 1.06, 0.34, 0);
        r.box(x, y, 0, 2.5, 2.0, 0.1, '#8E877A', { outline: '#625C50', outlineWidth: 0.8, rim: false });
        // 后墙 + 两侧立柱 + 雨棚
        r.box(x, y - hsy + 0.1, 0.1, 2.4, 0.16, 1.5, '#8C9498', { outline: '#5E666A' });
        for (const px of [-hsx + 0.12, hsx - 0.12]) {
          for (const py of [-hsy + 0.12, hsy - 0.12]) {
            r.box(x + px, y + py, 0.1, 0.14, 0.14, 1.5, '#6E7478',
              { outline: '#4C5256', outlineWidth: 0.5, rim: false });
          }
        }
        r.roofGable(x, y, 1.6, 2.5, 2.0, 0.4, '#7E6A52', { overhang: 0.2, corrugationCount: 4 });
        // 工具墙 + 工作台
        faceY(-hsy + 0.19, -1.1, 1.1, 0.5, 1.1, 'rgba(64,70,74,0.5)', 0.008);
        for (let i = -3; i <= 3; i++) {
          r.wline(x, y, 0, [i * 0.28, -hsy + 0.21, 0.62], [i * 0.28, -hsy + 0.21, 0.98],
            'rgba(198,206,210,0.45)', 0.9);
        }
        r.box(x - 0.5, y - 0.55, 0, 0.9, 0.5, 0.55, '#8A6A44', { outline: '#5C4428' });
        // 发动机吊架
        r.wline(x + 0.76, y + 0.3, 0, [0, 0, 0], [0, 0, 1.85], '#6E7478', 2.2);
        r.wline(x + 0.76, y + 0.3, 1.85, [0, 0, 0], [-0.72, 0, 0], '#6E7478', 2.2);
        r.wline(x + 0.04, y + 0.3, 1.82, [0, 0, 0], [0, 0, -0.5], 'rgba(60,60,56,0.8)', 1.2);
        r.box(x + 0.04, y + 0.3, 1.12, 0.4, 0.34, 0.28, '#5E5E5A', { outline: '#3E3E3A' });
        // 轮胎堆 + 油污
        r.tires(x + hsx + 0.52, y + 0.55, 0, 3);
        r.tires(x - hsx - 0.42, y + 0.9, 0, 2);
        stain(x + 0.1, y + 0.9, 0.8, 0.3, 'rgba(36,32,28,0.22)');
        stain(x - 0.7, y + 1.3, 0.46, 0.2, 'rgba(30,28,24,0.2)');
        r.crate(x + hsx + 0.3, y - 0.45, 0, 0.36);
        label(x, y + hsy + 0.02, 1.55, '修理厂', '#E8D6AE', 6);
        break;
      }
      // ---------- 犬舍：狗屋 + 围栏活动区 + 食盆 ----------
      case 'kennel': {
        r.shadow(x, y, hsx * 1.08, hsy * 1.08, 0.3, 0);
        r.box(x, y, 0, 2.4, 1.95, 0.08, 'rgba(180,150,112,0.7)', { rim: false });
        // 狗屋
        r.box(x - 0.55, y - 0.28, 0.08, 1.05, 0.95, 0.82, '#A67B4E', { outline: '#71502E' });
        r.roofGable(x - 0.55, y - 0.28, 0.9, 1.12, 1.0, 0.38, '#8A5A3A', { overhang: 0.12, corrugationCount: 3 });
        // 门洞（半圆）
        const dp = r.worldToScreen(x - 0.55, y + 0.2, 0.42);
        ctx.beginPath();
        ctx.arc(dp.x, dp.y + 5 * r.camZoom, 10 * r.camZoom, Math.PI, 0);
        ctx.closePath();
        ctx.fillStyle = '#33241A';
        ctx.fill();
        // 围栏活动区（前侧留门）
        const rx0 = x - 1.15, rx1 = x + 1.15, ry0 = y - 0.95, ry1 = y + 0.95;
        r.fence(rx0, ry0, rx1, ry0, 0.72, '#8E9AA0');
        r.fence(rx0, ry0, rx0, ry1, 0.72, '#8E9AA0');
        r.fence(rx0, ry1, x - 0.35, ry1, 0.72, '#8E9AA0');
        r.fence(x + 0.35, ry1, rx1, ry1, 0.72, '#8E9AA0');
        // 食盆 + 水盆 + 水桶
        r.cylinder(x + 0.45, y + 0.42, 0.06, 0.18, 0.1, '#9E9E9E');
        r.box(x + 0.8, y + 0.42, 0.06, 0.22, 0.2, 0.09, '#B24A3C');
        r.cylinder(x + 1.02, y - 0.3, 0.08, 0.24, 0.42, '#5A8E9C');
        // 木牌
        r.wline(x, y, 0, [-hsx - 0.12, hsy + 0.12, 0], [-hsx - 0.12, hsy + 0.12, 0.95], '#7A5A3A', 1.6);
        label(x - hsx - 0.12, y + hsy + 0.14, 0.8, '犬舍', '#3E2C18', 6);
        break;
      }
      // ---------- 停尸房：冷藏集装箱 + 冷机 + 担架 ----------
      case 'morgue': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.7);
        r.shadow(x, y, hsx * 1.06, hsy * 1.06, 0.34, 0);
        r.box(x, y, 0, 2.4, 1.9, 0.1, '#8E8A80', { outline: '#625E54', outlineWidth: 0.8 });
        // 冷藏箱体
        r.box(x, y, 0.1, 2.15, 1.6, 1.22, '#B8BCB6', { outline: '#7E847E' });
        for (let i = -3; i <= 3; i++) {
          ribY(0.8, i * 0.3, 0.14, 1.3, 'rgba(96,104,100,0.28)', 1.1);
        }
        // 冷机 + 风扇 + 排水管
        r.acUnit(x + hsx + 0.08, y - 0.15, 0.7, 0.4);
        r.cylinder(x - hsx - 0.3, y - 0.4, 0.1, 0.1, 1.15, '#8A9292');
        r.wline(x, y, 0, [-hsx - 0.3, -0.4, 1.25], [-hsx - 0.3, -0.66, 1.25], '#7E8888', 1.4);
        // 门 + 警示牌
        faceY(0.81, -hsx, hsx, 1.28, 1.34, 'rgba(80,86,84,0.6)');
        door(0.81, -0.08, 0.72, 1.12, '#5E6664');
        faceY(0.81, 0.28, 0.62, 0.66, 0.86, 'rgba(226,178,70,0.75)', 0.012);
        label(x + 0.45, y + 0.83, 0.76, '停尸', '#3A3226', 6);
        // 担架 + 遗物箱
        r.box(x - hsx - 0.32, y + 0.72, 0.1, 0.12, 0.9, 0.08, '#C8C2B4', { outline: '#8E8778' });
        for (const py of [-0.3, 0.3]) {
          r.wline(x, y, 0, [-hsx - 0.32, 0.72 + py, 0.12], [-hsx - 0.32, 0.72 + py, 0.44], '#9AA0A4', 1.2);
        }
        r.crate(x + hsx + 0.55, y + 0.78, 0, 0.38, '#8A9290');
        // 夜间冷光
        if (lit) {
          const gp = r.worldToScreen(x + hsx + 0.08, y - 0.15, 0.7);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const gg = ctx.createRadialGradient(gp.x, gp.y, 0, gp.x, gp.y, 20 * r.camZoom);
          gg.addColorStop(0, 'rgba(120,200,230,0.5)');
          gg.addColorStop(1, 'rgba(120,200,230,0)');
          ctx.fillStyle = gg;
          ctx.beginPath();
          ctx.arc(gp.x, gp.y, 20 * r.camZoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        stain(x + 0.2, y + 1.2, 0.5, 0.2, 'rgba(40,44,44,0.16)');
        break;
      }
      // ---------- 防御工事：沙袋掩体 + 重机枪 + 探照灯 ----------
      case 'defense': {
        r.castShadow(x - 0.95, y - 0.95, x + 0.95, y + 0.95, 0.4, 1.2);
        r.shadow(x, y, 0.95, 0.8, 0.36, 0);
        r.box(x, y, 0, 2.1, 1.75, 0.1, '#8E8471', { outline: '#655F4E', outlineWidth: 0.8, rim: false });
        // 半圆沙袋两层
        for (let i = -3; i <= 3; i++) {
          const a = i * 0.34;
          const bx = x + Math.sin(a) * 0.92;
          const by = y + Math.cos(a) * 0.9;
          const hh = 0.4 + (i === 0 ? 0.14 : 0);
          r.box(bx, by, 0, 0.44, 0.34, hh, i % 2 ? '#A89675' : '#B6A582',
            { outline: '#7C6C50', outlineWidth: 0.7, rim: false });
          if (i !== 0 && i !== 3) {
            r.box(bx, by, hh, 0.4, 0.3, 0.28, i % 2 ? '#B6A582' : '#A89675',
              { outline: '#7C6C50', outlineWidth: 0.6, rim: false });
          }
        }
        // 射击台 + 重机枪
        r.box(x, y - 0.12, 0, 1.05, 0.8, 0.58, '#8C8578', { outline: '#635E52' });
        r.box(x + 0.12, y - 0.12, 0.58, 0.48, 0.4, 0.24, '#5E5E5A', { outline: '#3E3E3A' });
        r.wline(x + 0.12, y - 0.12, 0.82, [0, 0, 0], [0.95, 0.04, 0.08], '#3F413E', 2.4);
        r.wline(x + 0.12, y - 0.12, 0.88, [-0.08, 0.2, 0], [0.82, 0.2, 0.06], '#33352F', 1.7);
        // 弹药箱 + 探照灯
        r.box(x - 0.5, y + 0.52, 0, 0.34, 0.28, 0.22, '#6D6B3E', { outline: '#4A4826' });
        r.wline(x + 0.62, y - 0.55, 0, [0, 0, 0], [0, 0, 1.55], '#6E6A62', 1.5);
        r.box(x + 0.62, y - 0.55, 1.55, 0.26, 0.24, 0.2, '#C8B26A', { outline: '#8E7A3A' });
        if (lit) r.windowGlow(x + 0.62, y - 0.55, 1.55, 0.5);
        // 铁丝网桩
        for (const sgn of [-1, 1]) {
          r.wline(x, y, 0, [sgn * 1.12, -0.62, 0], [sgn * 1.12, -0.56, 0.7], '#8A7A5E', 1.4);
          r.wline(x, y, 0.34, [sgn * 1.12, -0.62, 0], [sgn * 1.12, 0.34, 0.04], 'rgba(200,206,210,0.45)', 1);
        }
        break;
      }
      // ---------- 加固城墙：混凝土胸墙 + 钢板 + 刺铁丝 ----------
      case 'wall': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.42, 1.6);
        r.shadow(x, y, hsx * 1.05, hsy * 1.05, 0.38, 0);
        // 地基 + 胸墙
        r.box(x, y, 0, 2.45, 0.7, 0.18, '#8E8A80', { outline: '#5E5A50', outlineWidth: 0.8 });
        r.box(x, y, 0.18, 2.35, 0.58, 1.05, '#9A968C', { outline: '#66625A' });
        // 混凝土分缝 + 顶部压顶
        for (let i = -2; i <= 2; i++) {
          ribY(0.3, i * 0.52, 0.2, 1.22, 'rgba(70,68,62,0.3)', 1.1);
        }
        r.box(x, y, 1.23, 2.45, 0.68, 0.14, '#7E7A72', { outline: '#524E48', outlineWidth: 0.7 });
        // 钢板补强 + 铆钉
        for (const px of [-0.72, 0.72]) {
          faceY(0.305, px - 0.36, px + 0.36, 0.32, 1.02, 'rgba(108,116,120,0.85)', 0.012);
          for (let i = 0; i < 3; i++) {
            faceY(0.305, px - 0.28, px - 0.22, 0.4 + i * 0.22, 0.45 + i * 0.22, 'rgba(206,212,214,0.7)', 0.014);
            faceY(0.305, px + 0.22, px + 0.28, 0.4 + i * 0.22, 0.45 + i * 0.22, 'rgba(206,212,214,0.7)', 0.014);
          }
        }
        // 顶部刺铁丝与支撑桩
        for (const px of [-0.9, 0.9]) {
          r.wline(x, y, 1.3, [px, 0, 0], [px, 0, 0.55], '#6E6A62', 1.4);
        }
        r.wline(x, y, 1.72, [-1.05, 0, 0], [1.05, 0, 0], 'rgba(206,214,218,0.75)', 1);
        r.wline(x, y, 1.55, [-1.05, 0, 0], [1.05, 0, 0], 'rgba(206,214,218,0.6)', 0.9);
        // 支撑沙袋
        for (let i = -2; i <= 2; i++) {
          r.box(x + i * 0.46, y + 0.44, 0, 0.42, 0.32, 0.3, i % 2 ? '#A89675' : '#B6A582',
            { outline: '#7C6C50', outlineWidth: 0.6, rim: false });
        }
        label(x, y + 0.305, 0.72, '城墙加固', '#E8D6AE', 5);
        break;
      }
      // ---------- 防御工事：沙袋掩体 + 机枪架 + 探照灯 ----------
      default: {
        r.castShadow(x - 0.85, y - 0.85, x + 0.85, y + 0.85, 0.38, 1.1);
        r.shadow(x, y, 0.88, 0.74, 0.35, 0);
        // 掩体前的沙土袋台
        r.box(x, y, 0, 1.9, 1.6, 0.1, '#8E8471',
          { outline: '#655F4E', outlineWidth: 0.8, rim: false });
        // 半圆沙袋（两层错缝）
        for (let i = -2; i <= 2; i++) {
          const a = i * 0.42;
          const bx = x + Math.sin(a) * 0.85;
          const by = y + Math.cos(a) * 0.85;
          const hh = 0.42 + (i === 0 ? 0.12 : 0);
          r.box(bx, by, 0, 0.46, 0.36, hh,
            i % 2 ? '#A89675' : '#B6A582',
            { outline: '#7C6C50', outlineWidth: 0.7, rim: false });
          if (i !== 0 && i !== 2) {
            r.box(bx, by, hh, 0.42, 0.32, 0.3,
              i % 2 ? '#B6A582' : '#A89675',
              { outline: '#7C6C50', outlineWidth: 0.6, rim: false });
          }
        }
        // 射击台 + 台前挡板
        r.box(x, y - 0.15, 0, 1.0, 0.85, 0.55, '#8C8578', { outline: '#635E52' });
        faceY(0.28, -0.5, 0.5, 0.42, 0.55, 'rgba(62,58,50,0.45)');
        // 机枪
        r.wline(x, y - 0.15, 0.62, [0, 0, 0], [0, 0, 0.42], '#5A5A56', 2);
        r.wline(x, y - 0.15, 1.0, [-0.1, 0.55, 0], [0.55, 0.9, 0], '#4A4A46', 2.2);
        // 弹链箱 + 弹药箱
        r.box(x - 0.28, y - 0.28, 0.55, 0.3, 0.24, 0.18, '#6D6B3E',
          { outline: '#4A4826', outlineWidth: 0.6, rim: false });
        r.box(x - 0.62, y + 0.42, 0, 0.34, 0.28, 0.22, '#7A6E3E',
          { outline: '#4E4826', outlineWidth: 0.6 });
        // 探照灯 + 电缆
        r.wline(x + 0.5, y - 0.5, 0, [0, 0, 0], [0, 0, 1.6], '#6E6A62', 1.6);
        r.box(x + 0.5, y - 0.5, 1.6, 0.26, 0.26, 0.2, '#C8B26A',
          { outline: '#8E7A3A', outlineWidth: 0.7 });
        r.wline(x, y, 0.04, [0.5, -0.5, 0], [0.5, 0.75, 0], 'rgba(40,38,32,0.7)', 1.1);
        // 两侧铁丝网桩
        for (const sgn of [-1, 1]) {
          r.wline(x, y, 0, [sgn * 1.0, -0.55, 0], [sgn * 1.0, -0.5, 0.72], '#8A7A5E', 1.5);
          r.wline(x, y, 0.3, [sgn * 1.0, -0.55, 0], [sgn * 1.0, 0.3, 0.05], 'rgba(200,206,210,0.5)', 1);
          r.wline(x, y, 0.62, [sgn * 1.0, -0.55, 0], [sgn * 1.0, 0.3, 0.05], 'rgba(200,206,210,0.4)', 1);
        }
        break;
      }
    }

    // 背立面补全：旋转到背面时也有完整的窗、通风口、落水管，而不是一面空墙
    if (['workshop', 'storage', 'dorm', 'kitchen', 'infirmary'].indexOf(s.kind) >= 0) {
      raw.backFacadeDetail(x, y, hsx, hsy, ang, 1.55, true);
    }

    // 槽位名牌（夜里亮一点）
    if (r.darkK > 0.3) {
      const p = r.worldToScreen(x, y, 1.9);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,196,110,' + (0.16 * r.darkK) + ')';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 26 * r.camZoom, 13 * r.camZoom, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
    });
  }
};
