// ============================================================
// 海岛规划沙盘：整座 600×600 海岛的功能区划总览
// ------------------------------------------------------------
// 入口：右侧「🗺 沙盘」按钮 / 点击小地图 / 桌面端 P 键
// 内容：海岸线、公路网、营地、玩家位置、14 处区划地标
// 探索：第一次进入区划后解锁定位、威胁、传闻与重建规划
// ============================================================
const { UI } = require('./uiTheme.js');
const { CONFIG } = require('../engine/config.js');
const { ISLAND, edgeDist, terrainAt } = require('../game/worldRegions.js');
const { wrapLinesDialog } = require('./panels/shared.js');

const KIND_ICON = {
  lake: '💧', wreck: '✈', military: '🛡', town: '🏘', village: '🌾',
  forest: '🌲', industrial: '🏭', city: '🏙', harbor: '⚓',
  lighthouse: '🗼', windridge: '🌬', saltpan: '🧂', quarantine: '☣', bridge: '🌉'
};

function threatStars(n) {
  const v = Math.max(0, Math.min(5, Math.round(n || 0)));
  let s = '';
  for (let i = 0; i < 5; i++) s += i < v ? '★' : '☆';
  return s;
}

module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
      // ======================================================
      // 打开 / 关闭
      // ======================================================
      openIslandMap() {
        this.ui.showIslandMap = true;
        const cur = this.currentRegion || this.world.currentRegion;
        if (cur && cur.id) this.islandSelId = cur.id;
        if (!this.islandSelId && this.world.regionList.length) {
          this.islandSelId = this.world.regionList[0].id;
        }
        this.audio.play('ui_open');
      },
      closeIslandMap() {
        this.ui.showIslandMap = false;
        this.audio.play('ui_close');
      },
      // ======================================================
      // 路网规划：把公路当作图，算出「营地 → 各区划」的沿路里程
      // ------------------------------------------------------
      // 节点 = 公路端点 + 丁字路口投影 + 营地/区划投影；
      // 边 = 沿路相邻节点之间的距离（世界单位）。
      // 结果缓存到 world.roads 引用变化为止（重开一局会换新数组）。
      // ======================================================
      roadPlan() {
        if (this._roadPlan && this._roadPlanFor === this.world.roads) return this._roadPlan;
        const roads = this.world.roads || [];
        const nodes = [];
        const nodeAt = (x, y) => {
          for (const n of nodes) {
            if (Math.abs(n.x - x) < 0.3 && Math.abs(n.y - y) < 0.3) return n;
          }
          const n = { x, y, edges: [] };
          nodes.push(n);
          return n;
        };
        const link = (a, b, w, road) => {
          if (!a || !b || a === b) return;
          a.edges.push({ to: b, w, road });
          b.edges.push({ to: a, w, road });
        };
        const roadGeo = roads.map((rd) => {
          const a = nodeAt(rd.a.x, rd.a.y), b = nodeAt(rd.b.x, rd.b.y);
          const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          link(a, b, len, rd);
          return { rd, a, b, len, sites: [{ t: 0, node: a }, { t: 1, node: b }] };
        });

        // 丁字路口：一条路的端点落在另一条路中间
        for (const g1 of roadGeo) {
          for (const endNode of [g1.a, g1.b]) {
            for (const g2 of roadGeo) {
              if (g1 === g2) continue;
              const dx = g2.b.x - g2.a.x, dy = g2.b.y - g2.a.y;
              const l2 = dx * dx + dy * dy || 1;
              let t = ((endNode.x - g2.a.x) * dx + (endNode.y - g2.a.y) * dy) / l2;
              if (t <= 0.02 || t >= 0.98) continue;
              const px = g2.a.x + dx * t, py = g2.a.y + dy * t;
              const d = Math.hypot(endNode.x - px, endNode.y - py);
              if (d > 1.6) continue;
              const node = nodeAt(px, py);
              link(endNode, node, d, g2.rd);
              g2.sites.push({ t, node });
            }
          }
        }

        // 营地 / 区划中心：投影到最近公路，用一段“越野连接”接进路网
        const sh = this.world.shelter;
        const camp = {
          id: '__camp',
          x: sh && isFinite(sh.x) ? sh.x : ISLAND.cx,
          y: sh && isFinite(sh.y) ? sh.y : ISLAND.cy
        };
        const features = [camp].concat((this.world.regionList || []).map((rg) => ({
          id: rg.id, x: (rg.u + rg.v) / 2, y: (rg.u - rg.v) / 2,
          // 湖心/海面不能开车直达：路线只到最近的岸边公路
          wet: terrainAt(rg.u, rg.v) === 'water' || terrainAt(rg.u, rg.v) === 'sea'
        })));
        for (const f of features) {
          const node = nodeAt(f.x, f.y);
          f.node = node;
          let best = { d: 1e9, t: 0, node: null, road: null };
          for (const g2 of roadGeo) {
            const dx = g2.b.x - g2.a.x, dy = g2.b.y - g2.a.y;
            const l2 = dx * dx + dy * dy || 1;
            let t = ((f.x - g2.a.x) * dx + (f.y - g2.a.y) * dy) / l2;
            t = Math.max(0, Math.min(1, t));
            const px = g2.a.x + dx * t, py = g2.a.y + dy * t;
            const d = Math.hypot(f.x - px, f.y - py);
            if (d < best.d) best = { d, t, node: nodeAt(px, py), road: g2 };
          }
          // 离海/离岛太远就不强行接路，保持“未勘探”的神秘感
          if (!best.road || best.d > 70) continue;
          if (f.wet) {
            // 目标在水里：只到岸边，不把越野连接画进水面
            f.goal = best.node;
            f.endX = best.node.x;
            f.endY = best.node.y;
            f.offRoad = 0;
          } else {
            link(node, best.node, best.d, best.road.rd);
            f.goal = node;
            f.endX = f.x;
            f.endY = f.y;
            f.offRoad = best.d;
          }
          // 岸边节点同样要沿路串进路网，否则水域区划算不出车程
          best.road.sites.push({ t: best.t, node: best.node });
        }

        // 每条公路按 t 排序，连接相邻站点
        for (const g2 of roadGeo) {
          g2.sites.sort((a, b) => a.t - b.t);
          for (let i = 1; i < g2.sites.length; i++) {
            const s0 = g2.sites[i - 1], s1 = g2.sites[i];
            if (s0.node === s1.node) continue;
            link(s0.node, s1.node, Math.max(0.05, (s1.t - s0.t) * g2.len), g2.rd);
          }
        }

        // 从营地出发做一次 Dijkstra
        const start = camp.node;
        const dist = new Map(), prev = new Map();
        dist.set(start, 0);
        const open = [start];
        while (open.length) {
          open.sort((a, b) => dist.get(a) - dist.get(b));
          const cur = open.shift();
          const dc = dist.get(cur);
          for (const e of cur.edges) {
            const nd = dc + e.w;
            if (!dist.has(e.to) || nd < dist.get(e.to)) {
              dist.set(e.to, nd);
              prev.set(e.to, { from: cur, w: e.w, road: e.road });
              open.push(e.to);
            }
          }
        }
        const routes = {};
        for (const f of features) {
          const goal = f.goal || (f.id === '__camp' ? f.node : null);
          if (!goal) continue;
          const d = dist.get(goal);
          if (!isFinite(d)) continue;
          const endX = (f.endX != null) ? f.endX : f.x;
          const endY = (f.endY != null) ? f.endY : f.y;
          const path = [{ x: endX, y: endY }];
          let cur = goal;
          let guard = 0;
          while (cur && cur !== start && guard++ < 200) {
            path.push({ x: cur.x, y: cur.y });
            const p = prev.get(cur);
            cur = p ? p.from : null;
          }
          path.push({ x: camp.x, y: camp.y });
          path.reverse();
          routes[f.id] = { dist: d, path, wet: !!f.wet, offRoad: f.offRoad || 0 };
        }
        this._roadPlanFor = this.world.roads;
        this._roadPlan = { routes, nodes: nodes.length, roads: roads.length };
        return this._roadPlan;
      },
      // ======================================================
      // 几何：地图 / 关闭按钮 / 可点击区划标记
      // ======================================================
      islandMapGeometry() {
        const L = this.layout;
        const W = L.W, H = L.H, phone = !!L.phone;
        const pad = phone ? 10 : 18;
        const panel = { x: pad, y: pad, w: W - pad * 2, h: H - pad * 2 };
        const headH = phone ? 104 : 82;
        const close = { x: panel.x + panel.w - (phone ? 64 : 52), y: panel.y + 12, w: phone ? 52 : 40, h: phone ? 52 : 40 };
        // 关闭热区外扩，手指点在 ✕ 附近也能命中
        const closeHit = { x: close.x - 10, y: close.y - 10, w: close.w + 20, h: close.h + 20 };
        const map = {
          x: panel.x + (phone ? 12 : 20),
          y: panel.y + headH,
          w: panel.w - (phone ? 24 : 40),
          // 手机档给下方区划清单多留 6% 高度：清单是主要点击目标，需要更大的热区
          h: Math.min(panel.w - (phone ? 24 : 40), panel.h * (phone ? 0.40 : 0.52))
        };
        const detail = {
          x: panel.x + (phone ? 12 : 20),
          y: map.y + map.h + (phone ? 12 : 16),
          w: panel.w - (phone ? 24 : 40),
          h: panel.y + panel.h - (map.y + map.h + (phone ? 24 : 32))
        };
        // 世界坐标 → 沙盘坐标（北向上，x 向右 / y 向下）
        const span = 560;
        const k = Math.min(map.w, map.h) / span;
        const cx = map.x + map.w / 2, cy = map.y + map.h / 2;
        const toMap = (x, y) => ({ x: cx + x * k, y: cy + y * k });
        const markers = [];
        const list = this.world.regionList || [];
        for (let i = 0; i < list.length; i++) {
          const rg = list[i];
          const p = toMap((rg.u + rg.v) / 2, (rg.u - rg.v) / 2);
          const rw = Math.max(16, (rg.ru + rg.rv) / 2 / Math.SQRT2 * k);
          markers.push({ rg, x: p.x, y: p.y, r: Math.max(phone ? 24 : 18, rw * 0.82) });
        }
        // 详情卡底部的区划清单：手机 3 列 × 5 行（大热区），桌面 2 列
        const chips = [];
        const gap = phone ? 8 : 6;
        // 手机档 72 设计 px ≈ 39 CSS px 高，既保留大热区，也给上方 “车程/传闻” 留出空间
        const chipH = phone ? 72 : 34;
        const cols = phone ? 3 : 2;
        const rows = Math.ceil(list.length / cols);
        const cw = (detail.w - 32 - gap * (cols - 1)) / cols;
        const startY = detail.y + detail.h - rows * (chipH + gap) - (phone ? 34 : 30);
        for (let i = 0; i < list.length; i++) {
          const col = i % cols, row = Math.floor(i / cols);
          chips.push({
            rg: list[i],
            x: detail.x + 16 + col * (cw + gap),
            y: startY + row * (chipH + gap),
            w: cw, h: chipH
          });
        }
        return { panel, headH, close, closeHit, map, detail, k, cx, cy, toMap, markers, chips, phone };
      },
      // ======================================================
      // 点击：关闭 / 选中区划 / 点地图空白处关闭
      // ======================================================
      handleIslandMapTap(pos) {
        const g = this.islandMapGeometry();
        if (this.inRect(pos, g.closeHit)) { this.closeIslandMap(); return; }
        let best = null, bestD = 1e9;
        for (let i = 0; i < g.markers.length; i++) {
          const m = g.markers[i];
          const d = Math.hypot(pos.x - m.x, pos.y - m.y);
          if (d <= m.r + (g.phone ? 16 : 10) && d < bestD) { best = m; bestD = d; }
        }
        if (best) {
          this.islandSelId = best.rg.id;
          this.audio.play('tap');
          return;
        }
        for (let i = 0; i < g.chips.length; i++) {
          if (this.inRect(pos, g.chips[i])) {
            this.islandSelId = g.chips[i].rg.id;
            this.audio.play('tap');
            return;
          }
        }
        if (!this.inRect(pos, g.panel)) { this.closeIslandMap(); return; }
      },
      // ======================================================
      // 绘制
      // ======================================================
      drawIslandMap() {
        const r = this.renderer, ctx = this.ctx;
        const g = this.islandMapGeometry();
        const phone = g.phone;
        const panel = g.panel;
        const list = this.world.regionList || [];
        const discovered = this.exploredRegions || {};
        let found = 0;
        for (let i = 0; i < list.length; i++) if (discovered[list[i].id]) found++;
        const selected = (function (self) {
          for (let i = 0; i < list.length; i++) if (list[i].id === self.islandSelId) return list[i];
          return list[0] || null;
        })(this);

        ctx.save();
        // 背景遮罩
        ctx.fillStyle = 'rgba(12,8,5,0.86)';
        ctx.fillRect(0, 0, this.layout.W, this.layout.H);

        // 沙盘主体：深色海图
        r.roundRect(panel.x, panel.y, panel.w, panel.h, 22, '#132231', '#5E8CA0', 2);
        r.roundRect(panel.x, panel.y, panel.w, g.headH, 22, '#1B3243');

        // 标题
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#EAF7FF';
        ctx.font = UI.fontDialog(phone ? 24 : 22, true);
        ctx.fillText('🗺 海岛规划沙盘', panel.x + 20, panel.y + (phone ? 34 : 30));
        ctx.fillStyle = '#8FB6C8';
        ctx.font = UI.fontDialog(phone ? 15 : 13);
        ctx.fillText('600×600 · 末日海岛总图 · 已勘探 ' + found + ' / ' + list.length + ' 处', panel.x + 20, panel.y + (phone ? 70 : 56));

        // 关闭按钮
        const cp = this.pointerInRect(g.closeHit);
        this.chip(g.close.x, g.close.y + (cp ? 1 : 0), g.close.w, g.close.h,
          cp ? 'rgba(225,82,65,0.28)' : 'rgba(255,255,255,0.08)', 'rgba(190,220,235,0.6)', 1.2, 10);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#DCEFF8';
        ctx.font = UI.fontDialog(phone ? 22 : 18, true);
        ctx.fillText('✕', g.close.x + g.close.w / 2, g.close.y + g.close.h / 2 + 1);

        // ---- 海面 / 海岛轮廓 ----
        const map = g.map;
        ctx.save();
        ctx.beginPath();
        ctx.rect(map.x, map.y, map.w, map.h);
        ctx.clip();
        const sea = ctx.createLinearGradient(0, map.y, 0, map.y + map.h);
        sea.addColorStop(0, '#0B1A26');
        sea.addColorStop(1, '#12303F');
        ctx.fillStyle = sea;
        ctx.fillRect(map.x, map.y, map.w, map.h);
        // 海面网格
        ctx.strokeStyle = 'rgba(120,180,205,0.08)';
        ctx.lineWidth = 1;
        for (let gx = map.x; gx <= map.x + map.w; gx += 42) {
          ctx.beginPath(); ctx.moveTo(gx, map.y); ctx.lineTo(gx, map.y + map.h); ctx.stroke();
        }
        for (let gy = map.y; gy <= map.y + map.h; gy += 42) {
          ctx.beginPath(); ctx.moveTo(map.x, gy); ctx.lineTo(map.x + map.w, gy); ctx.stroke();
        }

        // 海岸线：一点采样即可得到半径（edgeDist = 海岸半径 - r）
        const N = 140;
        const coast = [];
        for (let i = 0; i < N; i++) {
          const a = i / N * Math.PI * 2;
          const px = ISLAND.cx + Math.cos(a) * ISLAND.radius;
          const py = ISLAND.cy + Math.sin(a) * ISLAND.radius;
          const rad = ISLAND.radius + edgeDist(px, py);
          const p = g.toMap(ISLAND.cx + Math.cos(a) * rad, ISLAND.cy + Math.sin(a) * rad);
          coast.push(p);
        }
        ctx.beginPath();
        for (let i = 0; i < coast.length; i++) {
          if (i === 0) ctx.moveTo(coast[i].x, coast[i].y);
          else ctx.lineTo(coast[i].x, coast[i].y);
        }
        ctx.closePath();
        const land = ctx.createRadialGradient(g.cx, g.cy, 10, g.cx, g.cy, map.w * 0.55);
        land.addColorStop(0, '#4C5B3C');
        land.addColorStop(0.7, '#3A4A33');
        land.addColorStop(1, '#2E3A2A');
        ctx.fillStyle = land;
        ctx.fill();
        ctx.strokeStyle = 'rgba(150,210,225,0.62)';
        ctx.lineWidth = 2;
        ctx.stroke();
        // 沙滩描边
        ctx.strokeStyle = 'rgba(228,210,160,0.32)';
        ctx.lineWidth = 6;
        ctx.stroke();

        // ---- 区划色块 ----
        for (let i = 0; i < list.length; i++) {
          const rg = list[i];
          const c = g.toMap((rg.u + rg.v) / 2, (rg.u - rg.v) / 2);
          const rx = Math.max(7, rg.ru / Math.SQRT2 * g.k);
          const ry = Math.max(7, rg.rv / Math.SQRT2 * g.k);
          const known = !!discovered[rg.id];
          ctx.save();
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, rx, ry, -Math.PI / 4, 0, Math.PI * 2);
          ctx.fillStyle = known ? (rg.mini ? rg.mini.fill : 'rgba(180,170,150,0.45)') : 'rgba(120,140,150,0.16)';
          ctx.globalAlpha = known ? 0.72 : 0.5;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.lineWidth = rg.id === this.islandSelId ? 2.6 : 1;
          ctx.strokeStyle = rg.id === this.islandSelId ? '#FFE479'
            : (known ? 'rgba(240,250,255,0.45)' : 'rgba(160,190,205,0.32)');
          if (!known) ctx.setLineDash && ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash && ctx.setLineDash([]);
          // 地标徽记
          const label = (rg.mini && rg.mini.label) || '?';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = UI.fontDialog(phone ? 20 : 16, true);
          ctx.fillStyle = known ? '#FFFFFF' : 'rgba(190,210,220,0.62)';
          ctx.fillText(known ? label : '?', c.x, c.y - 1);
          ctx.restore();
        }

        // ---- 公路网：画在区划之上，真正能用来规划路线 ----
        const plan = this.roadPlan();
        if (this.world.roads) {
          ctx.lineCap = 'round';
          // 先压一层深色底，保证沙地/色块上的公路对比度
          for (const rd of this.world.roads) {
            const a = g.toMap(rd.a.x, rd.a.y), b = g.toMap(rd.b.x, rd.b.y);
            ctx.strokeStyle = 'rgba(8,16,22,0.6)';
            ctx.lineWidth = rd.kind === 'highway' ? 4.8 : 3.2;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
          for (const rd of this.world.roads) {
            const a = g.toMap(rd.a.x, rd.a.y), b = g.toMap(rd.b.x, rd.b.y);
            ctx.strokeStyle = rd.kind === 'highway'
              ? 'rgba(246,232,198,0.72)' : 'rgba(208,196,170,0.44)';
            ctx.lineWidth = rd.kind === 'highway' ? 2.6 : 1.7;
            ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
          }
          ctx.lineCap = 'butt';
        }
        // 当前选中区划的规划路线：营地 → 最近公路 → 沿路 → 区划中心
        const selRoute = plan && plan.routes[this.islandSelId];
        if (selRoute && selRoute.path.length > 1) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.setLineDash && ctx.setLineDash([7, 6]);
          ctx.strokeStyle = 'rgba(255,216,104,0.92)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (let i = 0; i < selRoute.path.length; i++) {
            const p = g.toMap(selRoute.path[i].x, selRoute.path[i].y);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
          ctx.setLineDash && ctx.setLineDash([]);
          ctx.restore();
        }

        // 公路与路线画完后，重绘一次区划徽记，避免线条压住地标文字
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const rg of list) {
          const c = g.toMap((rg.u + rg.v) / 2, (rg.u - rg.v) / 2);
          const known = !!discovered[rg.id];
          const label = (rg.mini && rg.mini.label) || '?';
          ctx.font = UI.fontDialog(phone ? 20 : 16, true);
          ctx.fillStyle = known ? '#FFFFFF' : 'rgba(190,210,220,0.62)';
          ctx.fillText(known ? label : '?', c.x, c.y - 1);
        }

        // ---- 营地 ----
        const camp = g.toMap(ISLAND.cx, ISLAND.cy);
        ctx.fillStyle = '#6EC25A';
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(camp.x, camp.y - 7); ctx.lineTo(camp.x + 7, camp.y);
        ctx.lineTo(camp.x, camp.y + 7); ctx.lineTo(camp.x - 7, camp.y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.textAlign = 'center';
        ctx.font = UI.fontDialog(phone ? 14 : 11, true);
        ctx.fillStyle = '#DFF8D6';
        ctx.fillText('营地', camp.x, camp.y + 18);

        // ---- 玩家位置 ----
        const ex = this.world.excavator;
        if (ex) {
          const pp = g.toMap(ex.x, ex.y);
          const pulse = 0.5 + 0.5 * Math.sin(this.gameTime * 4);
          ctx.strokeStyle = 'rgba(255,228,121,' + (0.45 + pulse * 0.35) + ')';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(pp.x, pp.y, 7 + pulse * 3, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = '#FFE479';
          ctx.beginPath(); ctx.arc(pp.x, pp.y, 4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();

        // ---- 底部详情卡 ----
        const d = g.detail;
        r.roundRect(d.x, d.y, d.w, d.h, 16, 'rgba(22,38,50,0.94)', 'rgba(110,160,180,0.55)', 1.4);
        if (selected) {
          const known = !!discovered[selected.id];
          const icon = KIND_ICON[selected.kind] || '📍';
          // 行高跟随实际字号：弹框字号下限 20，行距必须同步放大
          const lh = (n) => UI.fsDialog(n) + 5;
          let yy = d.y + (phone ? 26 : 22);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = known ? '#F4FBFF' : '#BCD3DE';
          ctx.font = UI.fontDialog(phone ? 21 : 18, true);
          ctx.fillText(icon + ' ' + selected.name + (known ? '' : ' · 未勘探'), d.x + 18, yy);
          ctx.textAlign = 'right';
          ctx.fillStyle = '#FFD86A';
          ctx.font = UI.fontDialog(phone ? 16 : 13, true);
          ctx.fillText('威胁 ' + threatStars(selected.threat), d.x + d.w - 18, yy);
          yy += lh(phone ? 21 : 18) + 2;
          ctx.textAlign = 'left';
          ctx.fillStyle = '#9FD3E6';
          ctx.font = UI.fontDialog(phone ? 16 : 13, true);
          ctx.fillText(selected.role || '功能定位待补充', d.x + 18, yy);
          yy += lh(phone ? 16 : 13);

          // 沿路网的真实里程与预计车程（含驶出营地/驶离公路的越野段）
          const route = plan && plan.routes[selected.id];
          if (route) {
          // 车程按实际时速估算：基础速度 × 履带推进倍率 × 赶路加速（长途基本全程加速）
          const base = (CONFIG.EXCAVATOR && CONFIG.EXCAVATOR.SPEED) || 3.5;
          const gain = (CONFIG.EXCAVATOR && CONFIG.EXCAVATOR.MOVE_GAIN) || 2;
          const cruise = (CONFIG.EXCAVATOR && CONFIG.EXCAVATOR.CRUISE_MULT) || 1.35;
          const speed = base * gain * cruise;
            const secs = Math.max(1, Math.round(route.dist / speed));
            ctx.fillStyle = '#FFD86A';
            ctx.font = UI.fontDialog(phone ? 15 : 13, true);
            ctx.fillText('🚗 车程约 ' + secs + ' 秒 · 路程 ' + Math.round(route.dist) + ' 格' +
              (route.wet ? '（到岸边）' : ''), d.x + 18, yy);
            yy += lh(phone ? 15 : 13);
          }

          // 规划沙盘：功能规划始终公开，传闻与物资需要实地勘探解锁
          ctx.fillStyle = '#C9B98E';
          ctx.font = UI.fontDialog(phone ? 15 : 13);
          const planLines = wrapLinesDialog(ctx, '规划：' + (selected.plan || '待补充'), d.w - 36, phone ? 15 : 13, false, 2);
          for (let i = 0; i < planLines.length; i++) {
            ctx.fillText(planLines[i], d.x + 18, yy);
            yy += lh(phone ? 15 : 13);
          }
          if (known) {
            ctx.fillStyle = '#D8E8EF';
            const loreLines = wrapLinesDialog(ctx, selected.lore || '', d.w - 36, phone ? 15 : 13, false, 2);
            for (let i = 0; i < loreLines.length; i++) {
              ctx.fillText(loreLines[i], d.x + 18, yy);
              yy += lh(phone ? 15 : 13);
            }
            ctx.fillStyle = '#BFE6A8';
            ctx.font = UI.fontDialog(phone ? 15 : 13, true);
            const lootLines = wrapLinesDialog(ctx, '物资：' + (selected.loot || '未知'), d.w - 36, phone ? 15 : 13, true, 1);
            if (lootLines.length) ctx.fillText(lootLines[0], d.x + 18, yy);
          } else {
            ctx.fillStyle = '#8FB6C8';
            ctx.font = UI.fontDialog(phone ? 15 : 13);
            ctx.fillText('未勘探：驶入该区后解锁传闻、威胁评估与物资情报。', d.x + 18, yy);
          }
        }

        // ---- 桌面端：用三块摘要填满详情卡中部，说明整岛规划 ----
        if (!phone && g.chips.length) {
          const sy = g.chips[0].y - 120;
          const contentBottom = d.y + 210;
          if (sy > contentBottom) {
            const bw = (d.w - 36 - 16) / 3;
            const stats = [
              ['规划区划', list.length + ' 处', '内环 8 · 外环 6'],
              ['威胁梯度', '★ 1—5', '越远离营地越危险'],
              ['勘探解锁', '传闻 · 物资', '规划图始终公开']
            ];
            for (let i = 0; i < stats.length; i++) {
              const bx = d.x + 18 + i * (bw + 8);
              this.chip(bx, sy, bw, 84, 'rgba(255,255,255,0.045)', 'rgba(120,165,185,0.28)', 1, 10);
              ctx.textAlign = 'left';
              ctx.fillStyle = '#7FA7B8';
              ctx.font = UI.fontDialog(11, true);
              ctx.fillText(stats[i][0], bx + 12, sy + 18);
              ctx.fillStyle = '#E7F6FD';
              ctx.font = UI.fontDialog(22, true);
              ctx.fillText(stats[i][1], bx + 12, sy + 44);
              ctx.fillStyle = '#8FB6C8';
              ctx.font = UI.fontDialog(10);
              ctx.fillText(stats[i][2], bx + 12, sy + 70);
            }
          }
        }

        // ---- 区划清单：手机 3 列大热区，桌面 2 列 ----
        if (g.chips.length) {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#7FA7B8';
          ctx.font = UI.fontDialog(phone ? 14 : 12, true);
          ctx.fillText('🗂 全部区划 · 点击切换', d.x + 16, g.chips[0].y - (phone ? 24 : 18));
        }
        for (let i = 0; i < g.chips.length; i++) {
          const c = g.chips[i];
          const rg = c.rg;
          const known = !!discovered[rg.id];
          const on = rg.id === this.islandSelId;
          this.chip(c.x, c.y, c.w, c.h,
            on ? 'rgba(232,178,60,0.28)' : (known ? 'rgba(120,180,200,0.12)' : 'rgba(120,140,150,0.08)'),
            on ? '#FFE479' : 'rgba(140,180,200,0.34)', 1, 10);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = UI.fontDialog(phone ? 14 : 11, true);
          ctx.fillStyle = known ? '#DCEFF8' : '#86A2B0';
          const icon = KIND_ICON[rg.kind] || '📍';
          UI.fitDialog(ctx, icon + ' ' + rg.name, c.w - 34, phone ? 14 : 11, true);
          ctx.fillText(icon + ' ' + rg.name, c.x + 12, c.y + c.h / 2);
          ctx.textAlign = 'right';
          ctx.fillStyle = known ? '#8FE08A' : 'rgba(160,190,200,0.5)';
          ctx.font = UI.fontDialog(phone ? 12 : 10, true);
          ctx.fillText(known ? '✓' : '未', c.x + c.w - 12, c.y + c.h / 2);
        }

        // 底部操作提示
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(180,210,225,0.7)';
        ctx.font = UI.fontDialog(phone ? 13 : 11);
        ctx.fillText('亮线 公路 · 金线 当前路线 · 点击区划查看规划', panel.x + panel.w / 2, panel.y + panel.h - 14);

        ctx.restore();
      }
    });
  }
};
