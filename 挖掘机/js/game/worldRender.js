// 地形渲染：地表 / 贴花 / 水域 / 大气层 / 天气与夜灯
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { UI } = require('../ui/uiTheme.js');
const { CONFIG } = require('../engine/config.js');
const { NPC } = require('../entities/npc.js');
const { PALETTE, TILE_W, TILE_H } = require('../engine/renderer.js');
const { BOXY_BUILDINGS } = require('./worldConsts.js');

class WorldRender {
  // 一片水域/泥地合并成单条路径：一次填充 + 只描外轮廓，彻底消除逐格菱形拼接

  // 渲染世界 v4 — 大尺度沙地明暗 + 贴花细节
  render(renderer) {
    const ctx = renderer.ctx;
    const zoom = renderer.camZoom;
    const HW = TILE_W / 2 * zoom;
    const HH = TILE_H / 2 * zoom;

    // 相机中心反算到世界坐标：camX/camY 是屏幕像素单位（未乘缩放）
    // 修正前直接拿 camX/HW 当世界坐标，镜头离开营地后整片地形会被错误裁剪
    const camU = renderer.camY / (TILE_H / 2);
    const camV = renderer.camX / (TILE_W / 2);
    const camWorldX = (camU + camV) / 2;
    const camWorldY = (camU - camV) / 2;
    // 视口在世界坐标下的最大跨度（x、y 两个方向都要覆盖屏幕四角）
    const viewSpan = Math.ceil(renderer.width / (2 * HW) + renderer.height / (2 * HH)) + 2;
    const viewRangeX = viewSpan;
    const viewRangeY = viewSpan;
    const halfW = this.width / 2;
    const halfH = this.height / 2;

    const W = renderer.width, H = renderer.height;
    const t = Date.now() * 0.001;

    // 地面色彩梯度缓存（避免每格重复做颜色解析与字符串拼接）
    if (!this._ramp) {
      this._ramp = { sand: [], water: [], mud: [], dug: [] };
      for (let i = 0; i < 48; i++) {
        const k = i / 47;
        this._ramp.sand.push(renderer.mix('#E5BB86', '#C99B6A', k * 0.5));
        this._ramp.water.push(renderer.mix(PALETTE.water, '#8AD2E8', k * 0.4));
        this._ramp.mud.push(renderer.mix(PALETTE.mud, '#A07C56', k * 0.45));
        this._ramp.dug.push(renderer.mix(PALETTE.dug, '#B08A63', k * 0.4));
      }
    }
    const ramp = this._ramp;
    const rampPick = (arr, v) => arr[Math.max(0, Math.min(47, Math.round(v * 47)))];

    // ============ 海洋底层（整屏先铺满海水，岛外的部分就是蓝色大海） ============
    // 屏幕空间渐变缓存：海面与沙地基底只跟画布尺寸有关，不随镜头移动，
    // 每帧重复创建渐变对象纯属浪费，按宽高缓存后视觉完全一致
    if (!this._screenGrad || this._screenGrad.W !== W || this._screenGrad.H !== H) {
      const gSea = ctx.createLinearGradient(0, 0, 0, H);
      gSea.addColorStop(0, '#63BCE6');
      gSea.addColorStop(0.42, '#2F8CC8');
      gSea.addColorStop(1, '#1A5F9C');
      const gBase = ctx.createLinearGradient(0, 0, 0, H);
      gBase.addColorStop(0, '#F2D5AC');
      gBase.addColorStop(0.45, '#E8C496');
      gBase.addColorStop(1, '#D9AE7E');
      this._screenGrad = { W: W, H: H, sea: gSea, base: gBase };
    }
    const sea = this._screenGrad.sea;
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, W, H);

    // 海面涌浪：世界锁定，随镜头平移，不会像贴图一样黏在屏幕上
    this.paintSeaWaves(ctx, renderer, W, H);

    // 阳光在海面上的反光（夜间会被后处理压暗，不会刺眼）
    {
      const sp0 = renderer.celestialPos ? renderer.celestialPos() : { x: W * 0.5, y: H * 0.2 };
      const gl = ctx.createRadialGradient(sp0.x, sp0.y, 0, sp0.x, sp0.y, Math.max(W, H) * 0.72);
      gl.addColorStop(0, 'rgba(255,250,226,' + (0.20 * (1 - (renderer.nightK || 0))) + ')');
      gl.addColorStop(0.5, 'rgba(226,246,255,0.06)');
      gl.addColorStop(1, 'rgba(226,246,255,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(0, 0, W, H);
    }

    // ============ 岛内地面：裁剪到地图方形内，沙地基底 / 沙丘 / 风纹 ============
    const c0 = renderer.worldToScreen(-halfW, -halfH, 0);
    const c1 = renderer.worldToScreen(halfW, -halfH, 0);
    const c2 = renderer.worldToScreen(halfW, halfH, 0);
    const c3 = renderer.worldToScreen(-halfW, halfH, 0);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.lineTo(c3.x, c3.y);
    ctx.closePath();
    ctx.clip();

    // ============ 连续沙地底层（整片铺满，彻底消除逐格拼接） ============
    ctx.fillStyle = this._screenGrad.base;
    ctx.fillRect(0, 0, W, H);

    // 大尺度沙丘明暗：世界锚点 + 柔和径向渐变，边界不可见
    if (!this._duneSpots) {
      this._duneSpots = [];
      let seed = 1337;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 16; i++) {
        this._duneSpots.push({
          x: (rnd() - 0.5) * this.width * 0.92,
          y: (rnd() - 0.5) * this.height * 0.92,
          r: (4.5 + rnd() * 9) * this.scale,
          light: rnd() > 0.45 ? 1 : -1,
          a: 0.07 + rnd() * 0.07
        });
      }
    }
    for (const d of this._duneSpots) {
      const p = renderer.worldToScreen(d.x, d.y, 0);
      const R = d.r * HW;
      if (p.x < -R || p.x > W + R || p.y < -R * 0.7 || p.y > H + R * 0.7) continue;
      const col = d.light > 0 ? '255,238,204' : '112,80,48';
      const g = ctx.createRadialGradient(p.x, p.y, R * 0.08, p.x, p.y, R);
      g.addColorStop(0, 'rgba(' + col + ',' + d.a + ')');
      g.addColorStop(0.55, 'rgba(' + col + ',' + (d.a * 0.5) + ')');
      g.addColorStop(1, 'rgba(' + col + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, R, R * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 细颗粒沙纹（世界锁定、无缝平铺，避免纯色塑料感）
    const sandPat = (renderer.quality >= 0.7 && renderer.sandPattern) ? renderer.sandPattern() : null;
    if (sandPat) {
      const S = 256;
      const ox = ((-renderer.camX * zoom + W / 2) % S + S) % S;
      const oy = ((-renderer.camY * zoom + H / 2) % S + S) % S;
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.translate(ox - S, oy - S);
      ctx.fillStyle = sandPat;
      ctx.fillRect(0, 0, W + S * 2, H + S * 2);
      ctx.restore();
    }

    // 风蚀沙纹：世界空间成组平行曲线，比贴图循环更自然（沙地的主要"真实感"来源）
    {
      const windAng = 0.52;
      const dX = Math.cos(windAng), dY = Math.sin(windAng);
      const pX = -dY, pY = dX;
      const span = 19;
      const lines = renderer.quality >= 0.75 ? 15 : 8;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = -lines; i <= lines; i++) {
        const off = i * 1.15;
        const bwx = camWorldX + pX * off, bwy = camWorldY + pY * off;
        let prevX = 0, prevY = 0;
        ctx.beginPath();
        for (let k = 0; k <= 4; k++) {
          const u = (k / 4 - 0.5) * span * 2;
          const wob = Math.sin((u + off * 1.7) * 0.55 + i * 0.7) * 0.16;
          const wx2 = bwx + dX * u + pX * wob;
          const wy2 = bwy + dY * u + pY * wob;
          const sp = renderer.worldToScreen(wx2, wy2, 0);
          if (k === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.quadraticCurveTo(prevX, prevY, (prevX + sp.x) / 2, (prevY + sp.y) / 2);
          prevX = sp.x; prevY = sp.y;
        }
        ctx.strokeStyle = 'rgba(255,246,222,0.16)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(150,112,72,0.10)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.restore();
    }
    // 岛内地面裁剪结束（岛外始终是海）
    ctx.restore();

    const x0 = Math.max(-halfW, Math.floor(camWorldX - viewRangeX));
    const x1 = Math.min(halfW, Math.floor(camWorldX + viewRangeX));
    const y0 = Math.max(-halfH, Math.floor(camWorldY - viewRangeY));
    const y1 = Math.min(halfH, Math.floor(camWorldY + viewRangeY));

    // 各类地表先收集，循环结束后按类型整片合并绘制（消除逐格菱形色块）
    const seaPts = [];
    const beachPts = [];
    const wetBeachPts = [];
    const waterPts = [];
    const mudPts = [];
    const grassPts = [];
    const fieldPts = [];
    const asphaltPts = [];
    const concretePts = [];
    const gravelPts = [];
    const dirtPts = [];

    // 屏幕偏移（供逐行解析裁剪与递推使用）
    const camOffX = renderer.camX * zoom - W / 2;
    const camOffY = renderer.camY * zoom - H / 2;
    // 画质：低配时降低地面贴花密度
    const q = renderer.quality == null ? 1 : renderer.quality;
    const decalStride = q >= 0.85 ? 1 : (q >= 0.7 ? 2 : 3);
    const buriedGlow = this.buriedGlowSprite(renderer);

    for (let ty = y0; ty < y1; ty++) {
      const row = this.tiles[ty];
      if (!row) continue;
      // 按行解析求出本行真正落在视口内的瓦片区间（菱形裁剪），少遍历一半瓦片
      let lo = Math.floor((-HW * 1.5 + camOffX) / HW + ty) - 1;
      let hi = Math.ceil(((W + HW * 1.5) + camOffX) / HW + ty) + 1;
      const lo2 = Math.floor((-HH * 3 + camOffY) / HH - ty - 1) - 1;
      const hi2 = Math.ceil((H + HH * 3 + camOffY) / HH - ty - 1) + 1;
      if (lo2 > lo) lo = lo2;
      if (hi2 < hi) hi = hi2;
      if (lo < x0) lo = x0;
      if (hi > x1) hi = x1;
      if (hi <= lo) continue;
      // 屏幕坐标按行递推，避免逐格重复乘法
      let sx = (lo - ty) * HW - camOffX;
      let sy = (lo + ty + 1) * HH - camOffY;
      for (let tx = lo; tx < hi; tx++, sx += HW, sy += HH) {
        const tile = row[tx];
        if (!tile) continue;

        // 哈希（仅用于细节贴花）
        const hash = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
        const h1 = hash % 1000;

        let top;
        if (tile.type === 'sea') {
          seaPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'beach') {
          beachPts.push(sx, sy, tx, ty);
          // 紧挨海水的沙滩打湿，颜色更深，海岸线更有层次
          const nb = this.tiles[ty - 1] && this.tiles[ty - 1][tx];
          const nb2 = this.tiles[ty + 1] && this.tiles[ty + 1][tx];
          const nb3 = row[tx - 1], nb4 = row[tx + 1];
          if ((nb && nb.type === 'sea') || (nb2 && nb2.type === 'sea') ||
            (nb3 && nb3.type === 'sea') || (nb4 && nb4.type === 'sea')) {
            wetBeachPts.push(sx, sy);
          }
        } else if (tile.type === 'water') {
          waterPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'mud') {
          mudPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'grass') {
          grassPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'field') {
          fieldPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'asphalt') {
          asphaltPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'concrete') {
          concretePts.push(sx, sy, tx, ty);
        } else if (tile.type === 'gravel') {
          gravelPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'dirt') {
          dirtPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'dug') {
          const n1 = Math.sin(tx * 0.19 + ty * 0.11) * 0.5 + 0.5;
          const n2 = Math.sin((tx - ty) * 0.07 + 1.7) * 0.5 + 0.5;
          top = rampPick(ramp.dug, n1 * 0.6 + n2 * 0.4);

          // 菱形路径（略微外扩，消除接缝）
          const pad = 1.1;
          ctx.beginPath();
          ctx.moveTo(sx, sy - HH - pad);
          ctx.lineTo(sx + HW + pad, sy);
          ctx.lineTo(sx, sy + HH + pad);
          ctx.lineTo(sx - HW - pad, sy);
          ctx.closePath();
          ctx.fillStyle = top;
          ctx.fill();

          // 挖坑：内侧阴影
          ctx.save();
          ctx.clip();
          const ig = ctx.createLinearGradient(0, sy - HH, 0, sy + HH);
          ig.addColorStop(0, 'rgba(35,22,10,0.5)');
          ig.addColorStop(0.55, 'rgba(35,22,10,0)');
          ig.addColorStop(1, 'rgba(255,225,180,0.1)');
          ctx.fillStyle = ig;
          ctx.fillRect(sx - HW, sy - HH, HW * 2, HH * 2);
          ctx.restore();
        }

        // ---------- 沙地贴花（预烘焙小图，每处一次 drawImage） ----------
        if (tile.type === 'sand') {
          const dm = h1 % 97;
          if (dm < 25 && (h1 % decalStride) === 0) {
            let spr = null, ox = 0, oy = 0;
            if (dm < 7) {
              spr = this.decalSprite('stone', renderer);
              ox = (h1 % 13) - 6; oy = ((h1 % 11) - 5) * 0.5;
            } else if (dm < 13) {
              spr = this.decalSprite('grass', renderer);
              ox = (h1 % 15) - 7; oy = ((h1 % 9) - 4) - 3;
            } else if (dm < 16) {
              spr = this.decalSprite('crack', renderer);
              ox = (h1 % 17) - 8; oy = 0;
            } else if (dm < 19) {
              spr = this.decalSprite('tire', renderer);
              ox = 0; oy = 0;
            } else if (dm < 23) {
              spr = this.decalSprite('rubble', renderer);
              ox = (h1 % 19) - 9; oy = ((h1 % 13) - 6) * 0.5;
            } else {
              spr = this.decalSprite('oil', renderer);
              ox = (h1 % 17) - 8; oy = ((h1 % 11) - 5) * 0.5;
            }
            if (spr) {
              ctx.drawImage(spr.cv, sx + ox - spr.w * 0.5, sy + oy - spr.h * 0.5, spr.w, spr.h);
            }
          }
        }

        // 埋资源的闪烁标记
        if (tile.buriedResource) {
          const pulse = 0.4 + Math.sin(t * 3 + tx + ty) * 0.25;
          const R = 16 * zoom;
          if (buriedGlow) {
            ctx.globalAlpha = 0.25 + pulse * 0.6;
            ctx.drawImage(buriedGlow, sx - R, sy - R, R * 2, R * 2);
            ctx.globalAlpha = 1;
          }
          ctx.save();
          ctx.fillStyle = 'rgba(255,245,210,0.9)';
          ctx.font = UI.font((11 * zoom), true, 'sans-serif');
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('★', sx, sy);
          ctx.restore();
        }
      }
    }

    // ---------- 分区地表：沙滩 / 泥土 / 砂砾 / 农田 / 草地 / 水泥 / 柏油 ----------
    this.drawTerrainPatch(renderer, beachPts, 'beach');
    // 海滩细节：被浪打湿的沙 + 贝壳碎石点缀
    if (wetBeachPts.length) {
      ctx.beginPath();
      for (let i = 0; i < wetBeachPts.length; i += 2) {
        const x = wetBeachPts[i], y = wetBeachPts[i + 1];
        ctx.moveTo(x, y - HH - 1.2);
        ctx.lineTo(x + HW + 1.2, y);
        ctx.lineTo(x, y + HH + 1.2);
        ctx.lineTo(x - HW - 1.2, y);
        ctx.closePath();
      }
      ctx.fillStyle = 'rgba(166,138,96,0.34)';
      ctx.fill();
    }
    if (beachPts.length) {
      const pebble = this.beachPebbleSprite(renderer);
      if (pebble) {
        for (let i = 0; i < beachPts.length; i += 4) {
          const hs = ((beachPts[i + 2] * 73856093) ^ (beachPts[i + 3] * 196613)) >>> 0;
          if (hs % 100 > 22) continue;
          const x = beachPts[i] + (hs % 21) - 10;
          const y = beachPts[i + 1] + ((hs >> 3) % 11) - 5;
          const sc = 0.7 + ((hs >> 7) % 5) * 0.12;
          const w = pebble.w * sc, h = pebble.h * sc;
          ctx.drawImage(pebble.cv, x - w * 0.5, y - h * 0.5, w, h);
        }
      }
    }
    this.drawTerrainPatch(renderer, dirtPts, 'dirt');
    this.drawTerrainPatch(renderer, gravelPts, 'gravel');
    this.drawTerrainPatch(renderer, fieldPts, 'field');
    this.drawTerrainPatch(renderer, grassPts, 'grass');
    this.drawTerrainPatch(renderer, concretePts, 'concrete');
    this.drawTerrainPatch(renderer, asphaltPts, 'asphalt');

    // ---------- 海水 / 水域 / 泥地：整片合并绘制 ----------
    this.drawLiquid(ctx, renderer, seaPts, 'sea');
    this.drawLiquid(ctx, renderer, waterPts, 'water');
    this.drawLiquid(ctx, renderer, mudPts, 'mud');

    // ---------- 挖掘机履带痕迹（压在土面上，60 秒内淡出） ----------
    if (this.excavator && this.excavator.drawTrackMarks) {
      this.excavator.drawTrackMarks(renderer);
    }

    // ---------- 沙丘脊线（长弧线明暗，制造自然起伏） ----------
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const wx = -halfW + (((i * 0.37 + 0.08) % 1) * this.width);
      const wy = -halfH + (((i * 0.61 + 0.31) % 1) * this.height);
      const a = renderer.worldToScreen(wx, wy, 0);
      if (a.x < -180 || a.x > W + 180 || a.y < -120 || a.y > H + 120) continue;
      const m1 = renderer.worldToScreen(wx + 5, wy - 5, 0);
      const b = renderer.worldToScreen(wx + 10, wy - 10, 0);
      const c = renderer.worldToScreen(wx + 14, wy - 13, 0);
      // 迎光面
      ctx.strokeStyle = 'rgba(255,242,216,0.10)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + 2);
      ctx.quadraticCurveTo(m1.x, m1.y + 4, b.x, b.y + 3);
      ctx.stroke();
      // 背光面（略下压）
      ctx.strokeStyle = 'rgba(140,102,64,0.13)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y + 7);
      ctx.quadraticCurveTo(c.x, c.y + 5, c.x + 26 * zoom, c.y + 6);
      ctx.stroke();
    }
    ctx.restore();

    // ---------- 风蚀沙纹（长条低对比度细纹，打破格子感） ----------
    ctx.save();
    ctx.strokeStyle = 'rgba(255,240,214,0.10)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const hh = ((i * 2654435761) >>> 0) % 1000;
      const wx = -halfW + (hh / 1000) * this.width;
      const wy = -halfH + ((((i * 40503) >>> 0) % 1000) / 1000) * this.height;
      const a = renderer.worldToScreen(wx, wy, 0);
      if (a.x < -120 || a.x > W + 120 || a.y < -60 || a.y > H + 60) continue;
      const b = renderer.worldToScreen(wx + 2.6, wy - 2.6, 0);
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.restore();

    // ---------- 远景沙尘霾 + 夜色 + 大范围地面光影 ----------
    // 三层都是屏空间渐变：量化后烘焙成一张贴图，每帧只做一次 drawImage
    const nk = renderer.nightK || 0;
    if (renderer && renderer.atmoLayer) {
      const groundLayer = renderer.atmoLayer('ground', 0.5,
        (c, w, h) => this.paintGroundAtmo(c, renderer, w, h));
      if (groundLayer && ctx.drawImage) {
        ctx.drawImage(groundLayer, 0, 0, W, H);
      } else {
        this.paintGroundAtmo(ctx, renderer, W, H);
      }
    } else {
      this.paintGroundAtmo(ctx, renderer, W, H);
    }

    // ---------- 夜间：废墟窗口透出的暖光 ----------
    if (nk > 0.15) {
      ctx.save();
      for (const b of this.buildings) {
        const p = renderer.worldToScreen(b.x, b.y, 0);
        if (p.x < -120 || p.x > W + 120 || p.y < -120 || p.y > H + 120) continue;
        const R = (b.size || 3) * 40 * zoom;
        const g = ctx.createRadialGradient(p.x, p.y - R * 0.25, 0, p.x, p.y - R * 0.25, R);
        g.addColorStop(0, 'rgba(255,198,112,' + (0.26 * nk) + ')');
        g.addColorStop(0.55, 'rgba(255,184,96,' + (0.1 * nk) + ')');
        g.addColorStop(1, 'rgba(255,184,96,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y - R * 0.1, R, R * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // 基地：夜里灯火通明，是沙漠中唯一的“家”
      if (this.shelter) {
        const p = renderer.worldToScreen(this.shelter.x, this.shelter.y, 0);
        const R = 210 * zoom;
        const g = ctx.createRadialGradient(p.x, p.y - R * 0.15, 0, p.x, p.y - R * 0.15, R);
        g.addColorStop(0, 'rgba(255,206,128,' + (0.34 * nk) + ')');
        g.addColorStop(0.45, 'rgba(255,186,100,' + (0.16 * nk) + ')');
        g.addColorStop(1, 'rgba(255,176,88,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y - R * 0.06, R, R * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ---------- 营地与分区地表（营地后方的山体已去掉，海岛四周开阔） ----------
    this.renderWastelandRoads(renderer);
    this.renderRegionGround(renderer);
    this.renderCampGround(renderer);

    // 丧尸血迹贴地绘制（在所有实体之前，可被车辆/丧尸遮挡）
    if (this.renderBloodStains) this.renderBloodStains(renderer);

    // 收集所有需要绘制的对象（用于排序）
    // 先添加瓦片（已经画了），然后3D对象按y排序
    // 等距视角下 y+z 作为排序键
    
    // 视口裁剪：只把屏幕附近的物体加入绘制列表（大幅降低无谓绘制）
    const zz = zoom;
    // 预载边距：物体会在进入屏幕前约 1/4 屏宽的范围就被加入绘制，
    // 兼顾高速行驶时的提前量与帧率。
    const viewPad = Math.max(220, Math.round(renderer.width * 0.26));
    // 用不分配对象的裁剪（每帧要判断上千个实体）
    const inView = (wx, wy, pad) => renderer.inViewWorld(wx, wy, pad);

    // 营地栅栏（分件参与深度排序，保证车从门口进出时遮挡正确）
    for (const piece of this.fencePosts) {
      const mx = (piece.a.x + piece.b.x) * 0.5;
      const my = (piece.a.y + piece.b.y) * 0.5;
      if (!inView(mx, my, Math.max(150, Math.round(viewPad * 0.6)))) continue;
      renderer.addToDrawList(() => this.drawFencePiece(renderer, piece), piece.sort);
    }
    // 大门门柱（比普通立柱高，挂一盏灯）
    if (this.gatePosts) {
      for (const g of this.gatePosts) {
        if (!inView(g.x, g.y, Math.round(viewPad * 0.7))) continue;
        renderer.addToDrawList(() => this.drawGatePost(renderer, g), (g.x + g.y) * 100 + 6);
      }
    }
    // 营地加油点
    if (this.fuelPoint && inView(this.fuelPoint.x, this.fuelPoint.y, Math.round(viewPad * 0.8))) {
      renderer.addToDrawList(() => this.drawFuelPoint(renderer),
        (this.fuelPoint.x + this.fuelPoint.y) * 100 + 7);
    }
    // 自动门门叶（关闭时封住门洞，开启时滑向两侧门柱）
    if (this.camp && this.camp.gateA && inView(this.camp.gate.x, this.camp.gate.y, Math.round(viewPad * 0.7))) {
      renderer.addToDrawList(() => this.drawCampGate(renderer),
        (this.camp.gate.x + this.camp.gate.y) * 100 + 5);
    }

    // 避难所
    if (this.shelter && inView(this.shelter.x, this.shelter.y, viewPad)) {
      renderer.addToDrawList(() => this.shelter.render(renderer),
        (this.shelter.x + this.shelter.y) * 100);
    }

    // 营地固定建筑（沿主街功能分区）
    for (const s of this.campStructures) {
      if (!inView(s.x, s.y, viewPad)) continue;
      renderer.addToDrawList(() => this.drawCampStructure(renderer, s), s.sort);
    }
    
    // 建筑
    for (const b of this.buildings) {
      const pad = Math.max(viewPad, (b.size || 3) * 42 * zz + (b.height || 3) * 54 * zz + 80);
      if (!inView(b.x, b.y, pad)) continue;
      renderer.addToDrawList(() => {
        // 朝向：开发者模式里可 90° 调向，整栋楼绕自身中心旋转
        const turn = isFinite(b.rotation) ? b.rotation : 0;
        const wrapped = turn ? this.rotatedRenderer(renderer, {
          x: b.x, y: b.y, rot: turn, hsx: b.sx / 2, hsy: b.sy / 2, hz: b.height
        }) : renderer;
        b.render(wrapped, this.excavator);
        // 旋转到背面时补全后墙/侧墙细节；右侧墙已有细节则不重复补
        if (turn && BOXY_BUILDINGS[b.type]) {
          renderer.backFacadeDetail(b.x, b.y, b.sx / 2, b.sy / 2, turn, b.height,
            !(wrapped && wrapped._uDecor));
        }
      }, (b.x + b.y) * 100 + b.z);
    }

    // 森林 / 湖畔树木（参与深度排序，和建筑、车辆互相遮挡）
    if (this.trees) {
      for (const tr of this.trees) {
        if (!inView(tr.x, tr.y, Math.round(viewPad * 0.85))) continue;
        renderer.addToDrawList(() => {
          this.drawTree(renderer, tr);
          this.renderPropDamage(renderer, tr);
        }, (tr.x + tr.y) * 100 + 1);
      }
    }

    // 地表道具
    for (const p of this.props) {
      if (!inView(p.x, p.y, Math.round(viewPad * 0.8))) continue;
      renderer.addToDrawList(() => {
        this.renderProp(renderer, p);
        this.renderPropDamage(renderer, p);
      }, p.sort != null ? p.sort : (p.x + p.y) * 100);
    }

    // 拆除后的废墟
    for (const rb of this.rubble) {
      if (!inView(rb.x, rb.y, Math.round(viewPad * 0.8))) continue;
      renderer.addToDrawList(() => this.renderRubble(renderer, rb),
        (rb.x + rb.y) * 100 - 25);
    }
    
    // 资源掉落
    for (const r of this.resourceDrops) {
      if (!inView(r.x, r.y, Math.round(viewPad * 0.65))) continue;
      renderer.addToDrawList(() => r.render(renderer), 
        (r.x + r.y) * 100);
    }
    
    // 挖掘机
    if (this.excavator) {
      renderer.addToDrawList(() => this.excavator.render(renderer), 
        (this.excavator.x + this.excavator.y) * 100 + this.excavator.z);
    }
    
    // 丧尸：按与玩家的距离分三档 LOD。
    // 0 = 完整细节（血条/标签/红光），1 = 简化本体，2 = 极简轮廓。
    // 手机端再限制“完整细节”的数量，巨量尸潮时把渲染开销压到最低。
    const zEx = this.excavator;
    const zCount = this.zombies.length;
    let detailBudget = zCount > (this.mobile ? 32 : 72)
      ? (this.mobile ? 14 : 40)
      : (this.mobile ? 22 : 64);
    // 手机端尸潮超过 90 只后，矢量模式下统一用极简轮廓（位图图集可用时仍走图集）
    const simpleBody = this.mobile && zCount > 90;
    for (const z of this.zombies) {
      if (!inView(z.x, z.y, Math.round(viewPad * 0.55))) continue;
      z._simpleBody = simpleBody;
      if (z.isBoss) {
        z._lod = 0;
      } else {
        const dx = z.x - (zEx ? zEx.x : 0);
        const dy = z.y - (zEx ? zEx.y : 0);
        const d2 = dx * dx + dy * dy;
        let lod = d2 > (this.mobile ? 576 : 1024) ? 2 : (d2 > (this.mobile ? 170 : 256) ? 1 : 0);
        if (lod === 0 && detailBudget-- <= 0) lod = 1;
        z._lod = lod;
      }
      renderer.addToDrawList(() => z.render(renderer),
        (z.x + z.y) * 100 + z.z);
    }
    
    // NPC
    for (const npc of this.npcs) {
      if (!inView(npc.x, npc.y, Math.round(viewPad * 0.55))) continue;
      renderer.addToDrawList(() => npc.render(renderer), 
        (npc.x + npc.y) * 100 + npc.z);
    }
    
    // 眺望塔射击轨迹：画在所有实体之上
    if (this.towerShots && this.towerShots.length) {
      for (const sh of this.towerShots) {
        renderer.addToDrawList(() => this.drawTowerShot(renderer, sh), 1e7);
      }
    }

    // 建筑 / 大型物件的爆炸、燃烧、余烬：盖在所有世界实体之上
    if (this.destructionFx && this.destructionFx.length) {
      renderer.addToDrawList(() => this.renderDestructionFx(renderer), 1e8);
    }

    // 天气效果由 GameManager 在 flush 之后叠加（确保盖在建筑之上）
  }
}

require('./worldrender/ground.js').install(WorldRender);
require('./worldrender/destruction.js').install(WorldRender);
require('./worldrender/weather.js').install(WorldRender);
require('./worldrender/terrain.js').install(WorldRender);

module.exports = { install(Target) {
  const src = WorldRender.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
