// 由 worldCampArt.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { TILE_W, TILE_H } = require('../../engine/renderer.js');
// ============================================================
// 营地地面与旋转渲染器（含 90° 复用）
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // 营地地面：踩实的黄土大院 + 主街 + 各建筑地坪，先于实体绘制
  renderCampGround(r) {
    const c = this.camp;
    if (!c) return;
    const ctx = r.ctx;
    const P = (u, v, z) => r.worldToScreen(c.x + (u + v) / 2, c.y + (u - v) / 2, z || 0);
    const quad = (u1, v1, u2, v2, fill, stroke, lw) => {
      const a = P(u1, v1), b = P(u1, v2), d = P(u2, v2), e = P(u2, v1);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(d.x, d.y);
      ctx.lineTo(e.x, e.y);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.5; ctx.stroke(); }
    };

    ctx.save();
    // 大院夯土地面（比沙地略深一点，不要像一块浮起来的白板）
    quad(c.uMin, -c.V, c.uMax, c.V, 'rgba(196,150,104,0.45)', null);
    // 主街：大门 → 避难所前广场（压实的深色土路）
    quad(3.0, -1.5, c.uMax, 1.5, 'rgba(176,138,96,0.5)', null);
    // 避难所前广场
    quad(-1.4, -4.6, 5.4, 4.6, 'rgba(186,150,108,0.42)', null);
    // 主街车辙
    quad(4.0, -0.95, c.uMax, -0.55, 'rgba(150,118,80,0.26)', null);
    quad(4.0, 0.55, c.uMax, 0.95, 'rgba(150,118,80,0.26)', null);

    // 每栋营地建筑的地坪 + 门口小路
    for (const s of this.campStructures) {
      const pad = 1.35;
      quad(s.u - pad, s.v - pad, s.u + pad, s.v + pad,
        'rgba(184,150,110,0.4)', null);
      const v0 = s.v > 0 ? 1.6 : -1.6;
      quad(s.u - 0.55, Math.min(s.v, v0), s.u + 0.55, Math.max(s.v, v0),
        'rgba(208,178,136,0.75)', null);
    }

    // 大门外车辙：沿 +u 方向延伸出营地
    ctx.globalAlpha = 0.3;
    for (const off of [-1.2, 1.2]) {
      quad(c.uMax + 0.4, off - 0.55, c.uMax + 7.5, off + 0.55, '#9C7A52', null);
    }
    ctx.restore();
  },
  // ============================================================
  // 营地建筑（固定槽位）：按功能画不同的小体量建筑
  // ============================================================
  // 把渲染器包一层“绕建筑中心旋转”：建筑内部所有绘制坐标、尺寸、朝向
  // 都会跟着 s.rot 一起转，90° 一步（轴对齐盒子旋转后仍是轴对齐盒子）。
  rotatedRenderer(r, s) {
    // 营地建筑用 s.rot，荒野建筑用 b.rotation
    const ang = isFinite(s.rot) ? s.rot : (s.rotation || 0);
    const step = Math.round(ang / (Math.PI / 2)) & 3;
    const quarter = Math.abs(ang - step * Math.PI / 2) < 1e-4;
    if (quarter) return this.rotatedRenderer90(r, s, step);
    return this.rotatedRendererFree(r, s, ang);
  },
  // 任意角度：复用道具的通用旋转包装（盒子用 obox 画斜盒），
  // 再补上营地建筑的墙面剔除，背面门窗/装饰不会穿帮。
  rotatedRendererFree(r, s, ang) {
    const base = this.spinRenderer(r, { x: s.x, y: s.y, ang: ang });
    const c = Math.cos(ang), sn = Math.sin(ang);
    const vis = {
      up: c + sn > 0.02, un: -c - sn > 0.02,
      vp: c - sn > 0.02, vn: sn - c > 0.02
    };
    const hsx = s.hsx || 0, hsy = s.hsy || 0;
    const o = Object.create(base);
    o.faceShown = (face) => (vis[face] === undefined ? true : vis[face]);

    // 判断一段墙面属于哪一面（局部坐标与旋转无关，和 90° 版本同一套规则）
    const faceOf = (pts) => {
      if (!hsx || !hsy || !pts || pts.length < 2) return null;
      const u0 = pts[0][0], v0 = pts[0][1];
      let sameU = true, sameV = true;
      for (let i = 1; i < pts.length; i++) {
        if (Math.abs(pts[i][0] - u0) > 0.03) sameU = false;
        if (Math.abs(pts[i][1] - v0) > 0.03) sameV = false;
      }
      if (sameV && Math.abs(Math.abs(v0) - hsy) < 0.24) return v0 >= 0 ? 'vp' : 'vn';
      if (sameU && Math.abs(Math.abs(u0) - hsx) < 0.24) return u0 >= 0 ? 'up' : 'un';
      return null;
    };
    const hiddenLine = (a, b) => {
      if (!hsx || !hsy) return false;
      if (Math.abs(a[1] - b[1]) < 0.03 && Math.abs(Math.abs(a[1]) - hsy) < 0.24) {
        return !vis[a[1] >= 0 ? 'vp' : 'vn'];
      }
      if (Math.abs(a[0] - b[0]) < 0.03 && Math.abs(Math.abs(a[0]) - hsx) < 0.24) {
        return !vis[a[0] >= 0 ? 'up' : 'un'];
      }
      return false;
    };
    o.wpoly = (wx, wy, wz, pts, fill, opts) => {
      const f = faceOf(pts);
      if (f && !vis[f]) return;
      return base.wpoly(wx, wy, wz, pts, fill, opts);
    };
    o.wline = (wx, wy, wz, a, b, col, w, al) => {
      if (hiddenLine(a, b)) return;
      return base.wline(wx, wy, wz, a, b, col, w, al);
    };
    o.awning = (wx, wy, wz, sx, depth, a1, a2) => {
      const dx = wx - s.x, dy = wy - s.y;
      const face = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'vp' : 'vn') : (dx >= 0 ? 'up' : 'un');
      if (!vis[face]) return;
      return base.awning(wx, wy, wz, sx, depth, a1, a2);
    };
    return o;
  },
  rotatedRenderer90(r, s, step) {
    if (!step) return r;
    const cx = s.x, cy = s.y;
    const c = Math.cos(step * Math.PI / 2), sn = Math.sin(step * Math.PI / 2);
    const odd = (step & 1) === 1;
    const P = (wx, wy) => {
      const dx = wx - cx, dy = wy - cy;
      return { x: cx + dx * c - dy * sn, y: cy + dx * sn + dy * c };
    };
    const L = (lx, ly) => ({ x: lx * c - ly * sn, y: lx * sn + ly * c });

    const o = Object.create(r);
    o.worldToScreen = (wx, wy, wz) => { const p = P(wx, wy); return r.worldToScreen(p.x, p.y, wz || 0); };

    // ---- 旋转后的可见性剔除 ----
    // 建筑背面/侧面的门窗、墙面装饰如果转到相机背面，仍然会被画出来
    // 并浮在建筑正面之上（穿帮）。这里按“点所在墙面”判断朝向并跳过。
    const hsx = s.hsx || 0, hsy = s.hsy || 0, hz = s.hz || 2.0;
    const vis = {
      up: c + sn > 0.02, un: -c - sn > 0.02,
      vp: c - sn > 0.02, vn: sn - c > 0.02
    };
    const faceOf = (pts) => {
      if (!hsx || !hsy || !pts || pts.length < 2) return null;
      const u0 = pts[0][0], v0 = pts[0][1];
      let sameU = true, sameV = true;
      for (let i = 1; i < pts.length; i++) {
        if (Math.abs(pts[i][0] - u0) > 0.03) sameU = false;
        if (Math.abs(pts[i][1] - v0) > 0.03) sameV = false;
      }
      if (sameV && Math.abs(Math.abs(v0) - hsy) < 0.24) return v0 >= 0 ? 'vp' : 'vn';
      if (sameU && Math.abs(Math.abs(u0) - hsx) < 0.24) return u0 >= 0 ? 'up' : 'un';
      return null;
    };
    const hidden = (pts) => { const f = faceOf(pts); return f ? !vis[f] : false; };
    // 线段版本：避免每帧为墙线分配临时数组
    const hiddenLine = (a, b) => {
      if (!hsx || !hsy) return false;
      if (Math.abs(a[1] - b[1]) < 0.03 && Math.abs(Math.abs(a[1]) - hsy) < 0.24) {
        return !vis[a[1] >= 0 ? 'vp' : 'vn'];
      }
      if (Math.abs(a[0] - b[0]) < 0.03 && Math.abs(Math.abs(a[0]) - hsx) < 0.24) {
        return !vis[a[0] >= 0 ? 'up' : 'un'];
      }
      return false;
    };
    const behind = (px, py, wz) => {
      if (!hsx || !hsy) return false;
      const dx = px - cx, dy = py - cy;
      if ((dx + dy) >= -(hsx + hsy) * 0.55) return false;
      // 从建筑侧面探出的道具仍然要画，不能整件丢掉
      if (Math.abs(dx - dy) > (hsx + hsy) * 0.95) return false;
      return (wz || 0) < hz * 0.62;
    };

    o.box = (wx, wy, wz, sx, sy, h, col, opt) => {
      const p = P(wx, wy);
      if (behind(p.x, p.y, wz) && sx < hsx * 1.7 && sy < hsy * 1.7) return;
      return r.box(p.x, p.y, wz, odd ? sy : sx, odd ? sx : sy, h, col, opt);
    };
    o.obox = (wx, wy, wz, sx, sy, h, ang, col, opt) => {
      const p = P(wx, wy);
      return r.obox(p.x, p.y, wz, odd ? sy : sx, odd ? sx : sy, h, (ang || 0) + step * Math.PI / 2, col, opt);
    };
    o.roofGable = (wx, wy, wz, sx, sy, rise, col, opt) => {
      const p = P(wx, wy);
      // 绕建筑中心按整角度旋转屋顶，屋脊方向与旋转后的墙体一致
      return r.roofGable(p.x, p.y, wz, sx, sy, rise, col,
        Object.assign({}, opt, { angle: step * Math.PI / 2 }));
    };
    o.roofFlat = (wx, wy, wz, sx, sy, col, opt) => {
      const p = P(wx, wy);
      return r.roofFlat(p.x, p.y, wz, sx, sy, col,
        Object.assign({}, opt, { angle: step * Math.PI / 2 }));
    };
    o.roofPyramid = (wx, wy, wz, sx, sy, rise, col, opt) => {
      const p = P(wx, wy);
      return r.roofPyramid(p.x, p.y, wz, sx, sy, rise, col,
        Object.assign({}, opt, { angle: step * Math.PI / 2 }));
    };
    o.awning = (wx, wy, wz, sx, depth, a1, a2) => {
      const dx = wx - cx, dy = wy - cy;
      const face = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'vp' : 'vn') : (dx >= 0 ? 'up' : 'un');
      if (!vis[face]) return;
      const p = P(wx, wy);
      return r.awning(p.x, p.y, wz, odd ? depth : sx, odd ? sx : depth, a1, a2);
    };
    // 供建筑渲染器判断“这个朝向的细节是否该画”
    o.faceShown = (face) => !!vis[face];
    // 窗光也必须跟着墙面剔除，否则转到背面会留下一团浮空光晕；
    // 屋顶以上的灯（招牌、信标）不受墙面剔除影响
    o.windowGlow = (wx, wy, wz, rad) => {
      if (!(wz && hz && wz > hz * 0.92)) {
        const dx = wx - cx, dy = wy - cy;
        const face = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'vp' : 'vn') : (dx >= 0 ? 'up' : 'un');
        if (!vis[face]) return;
      }
      const p = P(wx, wy);
      return r.windowGlow(p.x, p.y, wz, rad);
    };
    o.shadow = (wx, wy, rx, ry, st, off) => {
      const p = P(wx, wy);
      return r.shadow(p.x, p.y, odd ? ry : rx, odd ? rx : ry, st, off);
    };
    o.castShadow = (x1, y1, x2, y2, st, h) => {
      const a = P(x1, y1), b = P(x2, y2);
      return r.castShadow(Math.min(a.x, b.x), Math.min(a.y, b.y),
        Math.max(a.x, b.x), Math.max(a.y, b.y), st, h);
    };
    o.wpoly = (wx, wy, wz, pts, fill, opts) => {
      if (hidden(pts)) return;
      const p = P(wx, wy);
      return r.wpoly(p.x, p.y, wz, pts.map(q => [q[0] * c - q[1] * sn, q[0] * sn + q[1] * c, q[2]]), fill, opts);
    };
    o.wline = (wx, wy, wz, a, b, col, w, al) => {
      if (hiddenLine(a, b)) return;
      const p = P(wx, wy);
      const a2 = L(a[0], a[1]), b2 = L(b[0], b[1]);
      return r.wline(p.x, p.y, wz, [a2.x, a2.y, a[2]], [b2.x, b2.y, b[2]], col, w, al);
    };
    o.fence = (x1, y1, x2, y2, h, col, opt) => {
      const a = P(x1, y1), b = P(x2, y2);
      return r.fence(a.x, a.y, b.x, b.y, h, col, opt);
    };
    o.warningStripes = (wx, wy, wz, sx, sz, nx, ny) => {
      const nwx = (nx || 0) * c - (ny || 0) * sn;
      const nwy = (nx || 0) * sn + (ny || 0) * c;
      if (nwx + nwy < 0.02) return;
      const p = P(wx, wy);
      return r.warningStripes(p.x, p.y, wz, sx, sz, odd ? ny : nx, odd ? nx : ny);
    };
    // 圆形/摆件类只挪位置
    o.crate = (wx, wy, wz, sz2, col) => {
      const p = P(wx, wy);
      if (behind(p.x, p.y, wz)) return;
      return r.crate(p.x, p.y, wz, sz2, col);
    };
    o.barrel = (wx, wy, wz, col) => {
      const p = P(wx, wy);
      if (behind(p.x, p.y, wz)) return;
      return r.barrel(p.x, p.y, wz, col);
    };
    o.cylinder = (wx, wy, wz, rad, h, col, opt) => {
      const p = P(wx, wy);
      if (behind(p.x, p.y, wz)) return;
      return r.cylinder(p.x, p.y, wz, rad, h, col, opt);
    };
    o.tires = (wx, wy, wz, n) => {
      const p = P(wx, wy);
      if (behind(p.x, p.y, wz)) return;
      return r.tires(p.x, p.y, wz, n);
    };
    o.fence = (x1, y1, x2, y2, h, col, opt) => {
      const a = P(x1, y1), b = P(x2, y2);
      if (hsx > 0 && hsy > 0 &&
        (((a.x + b.x) / 2 - cx) + ((a.y + b.y) / 2 - cy)) < -(hsx + hsy) * 0.9) return;
      return r.fence(a.x, a.y, b.x, b.y, h, col, opt);
    };
    return o;
  },
  // ============================================================
  // 地表道具任意角度旋转：p.ang 是玩家设定的朝向（15/30/45/60/90° 步进），
  // 把渲染器包一层绕道具中心旋转；轴对齐盒子在非 90° 时改用 obox 画斜盒。
  // ============================================================
  spinRenderer(r, p) {
    const ang = p.ang || 0;
    if (!ang) return r;
    const cx = p.x, cy = p.y;
    const c = Math.cos(ang), sn = Math.sin(ang);
    const step = Math.round(ang / (Math.PI / 2));
    const near90 = Math.abs(ang - step * Math.PI / 2) < 0.004;
    const odd = near90 && (step & 1) === 1;
    const P = (wx, wy) => {
      const dx = wx - cx, dy = wy - cy;
      return { x: cx + dx * c - dy * sn, y: cy + dx * sn + dy * c };
    };
    const L = (lx, ly) => ({ x: lx * c - ly * sn, y: lx * sn + ly * c });

    const o = Object.create(r);
    o.worldToScreen = (wx, wy, wz) => { const q = P(wx, wy); return r.worldToScreen(q.x, q.y, wz || 0); };
    // 道具朝向的正面可见性（供招牌/显示屏等平面细节使用）
    o.faceShown = (face) => {
      if (face === 'up') return c + sn > 0.02;
      if (face === 'un') return -c - sn > 0.02;
      if (face === 'vp') return c - sn > 0.02;
      if (face === 'vn') return sn - c > 0.02;
      return true;
    };
    o.box = (wx, wy, wz, sx, sy, h, col, opt) => {
      const q = P(wx, wy);
      if (near90) return r.box(q.x, q.y, wz, odd ? sy : sx, odd ? sx : sy, h, col, opt);
      return r.obox(q.x, q.y, wz, sx, sy, h, ang, col, opt);
    };
    o.obox = (wx, wy, wz, sx, sy, h, a, col, opt) => {
      const q = P(wx, wy);
      return r.obox(q.x, q.y, wz, sx, sy, h, (a || 0) + ang, col, opt);
    };
    o.roofGable = (wx, wy, wz, sx, sy, rise, col, opt) => {
      const q = P(wx, wy);
      // 屋顶几何随建筑朝向一起转（不能只换尺寸，否则屋脊方向会错）
      return r.roofGable(q.x, q.y, wz, sx, sy, rise, col, Object.assign({}, opt, { angle: ang }));
    };
    o.roofFlat = (wx, wy, wz, sx, sy, col, opt) => {
      const q = P(wx, wy);
      return r.roofFlat(q.x, q.y, wz, sx, sy, col, Object.assign({}, opt, { angle: ang }));
    };
    o.roofPyramid = (wx, wy, wz, sx, sy, rise, col, opt) => {
      const q = P(wx, wy);
      return r.roofPyramid(q.x, q.y, wz, sx, sy, rise, col, Object.assign({}, opt, { angle: ang }));
    };
    o.awning = (wx, wy, wz, sx, depth, a1, a2) => {
      const q = P(wx, wy);
      if (near90) return r.awning(q.x, q.y, wz, odd ? depth : sx, odd ? sx : depth, a1, a2);
      return r.awning(q.x, q.y, wz, sx, depth, a1, a2, { angle: ang });
    };
    o.shadow = (wx, wy, rx, ry, st, off) => {
      const q = P(wx, wy);
      return r.shadow(q.x, q.y, odd ? ry : rx, odd ? rx : ry, st, off);
    };
    o.castShadow = (x1, y1, x2, y2, st, h) => {
      const a = P(x1, y1), b = P(x2, y2);
      return r.castShadow(Math.min(a.x, b.x), Math.min(a.y, b.y),
        Math.max(a.x, b.x), Math.max(a.y, b.y), st, h);
    };
    o.wpoly = (wx, wy, wz, pts, fill, opts) => {
      const q = P(wx, wy);
      return r.wpoly(q.x, q.y, wz, pts.map(t => [t[0] * c - t[1] * sn, t[0] * sn + t[1] * c, t[2]]), fill, opts);
    };
    o.wline = (wx, wy, wz, a, b, col, w, al) => {
      const q = P(wx, wy);
      const a2 = L(a[0], a[1]), b2 = L(b[0], b[1]);
      return r.wline(q.x, q.y, wz, [a2.x, a2.y, a[2]], [b2.x, b2.y, b[2]], col, w, al);
    };
    o.warningStripes = (wx, wy, wz, sx, sz, nx, ny) => {
      const q = P(wx, wy);
      return r.warningStripes(q.x, q.y, wz, sx, sz, odd ? ny : nx, odd ? nx : ny);
    };
    // 圆形/摆件类只挪位置
    o.crate = (wx, wy, wz, sz, col) => { const q = P(wx, wy); return r.crate(q.x, q.y, wz, sz, col); };
    o.barrel = (wx, wy, wz, col) => { const q = P(wx, wy); return r.barrel(q.x, q.y, wz, col); };
    o.cylinder = (wx, wy, wz, rad, h, col, opt) => { const q = P(wx, wy); return r.cylinder(q.x, q.y, wz, rad, h, col, opt); };
    o.tires = (wx, wy, wz, n) => { const q = P(wx, wy); return r.tires(q.x, q.y, wz, n); };
    return o;
  }
    });
  }
};
