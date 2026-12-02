// 帧循环与渲染管线：世界层离屏合成 / 动态分辨率 / 自适应画质
// 由 gameManager.js 拆出，install() 挂到 GameManager 原型
const { UI } = require('../ui/uiTheme.js');
const { GameState } = require('../engine/config.js');

class RenderPipeline {
  render() {
    const r = this.renderer;
    const ctx = this.ctx;

    // 登录 / 开始界面：不绘制世界，只画账号界面
    if (this.screen && this.screen !== 'game') {
      r.beginFrame();
      this.drawLoginFlow();
      return;
    }

    // 屏幕震动
    let shX = 0, shY = 0;
    if (this.shake > 0.2) {
      shX = (Math.random() - 0.5) * this.shake;
      shY = (Math.random() - 0.5) * this.shake;
    }

    const camX = r.camX, camY = r.camY;
    r.camX += shX;
    r.camY += shY;

    // 世界层：优先画到低分辨率离屏画布，再一次性放大合成（动态分辨率）
    const scene = this.ensureScene();
    if (scene) {
      r.setRenderTarget(scene.ctx, scene.scale);
      this.drawWorldLayer();
      r.restoreTarget();
      this.composeScene(ctx, scene);
    } else {
      r.beginFrame();
      this.drawWorldLayer();
    }

    r.camX = camX;
    r.camY = camY;

    // UI 层（需要重新应用 DPR 变换）
    r.beginFrame();
    if (this.editMode) {
      this.drawCampEditor();
    } else if (this.devMode) {
      this.drawDevOverlay();
    } else if (this.state === GameState.GAME_OVER) {
      // 结算态只保留结算面板，避免 HUD、尸潮横幅和血条在背后抢视觉焦点
      this.drawGameOver();
    } else {
      this.drawHUD();
      if (this.ui.showSettings) this.drawSettings();
      if (this.ui.showShelterPanel) this.drawShelterPanel();
      if (this.ui.showGarage) this.drawGaragePanel();
      if (this.ui.showModelPanel) this.drawModelPanel();
      if (this.ui.confirmRestart) this.drawRestartConfirm();
      // 海岛规划沙盘：全屏覆盖，放在所有面板之上
      if (this.ui.showIslandMap) this.drawIslandMap();
    }
  }

  // 世界层内容（地形 / 实体 / 光照 / 天气 / 世界锚定特效）
  drawWorldLayer() {
    const r = this.renderer;
    r.beginFrame();
    r.clear();
    // 先同步天气光照参数，保证建筑灯光/阴影当帧生效
    const wx = this.world.wx;
    r.setWeather(wx ? wx.type : this.world.weather, wx ? wx.k : 0, wx ? wx.wind : 0.2,
      wx ? wx.flash : 0, wx ? wx.bolt : null);
    this.world.render(r);
    r.flush();

    // 光照 / 天色 / 尘埃 / 天气（盖在世界之上，UI 之下）
    // 灯光位置传入压暗幕布，让灯下自然透光、保持清晰（不贴画面，只少盖一层）
    r.applyLighting(0.016, this.litHoles(r));
    this.world.renderNightLights(r);
    this.world.renderWeather(r);
    // 蓝天白云：高空云层压在光照之后，晴天时缓慢飘过海岛
    if (this.world.renderClouds) this.world.renderClouds(r);

    // 世界锚定特效（布局编辑时不需要，避免挡住建筑）
    if (!this.editMode) {
      if (this.world.excavator && this.world.excavator.renderWeapons) this.world.excavator.renderWeapons(r);
      this.drawParticles();
      this.drawMarkers();
      this.drawMoveTarget();
      this.drawFloats();
      this.drawSearchBubble();
    }
  }

  // 离屏场景画布（与主画布 1:1，保证矢量细节不被放大）
  ensureScene() {
    const r = this.renderer;
    const dpr = r.dpr || 1;
    const vs = r.viewScale || 1;
    const scale = dpr * vs;
    const pw = Math.max(2, Math.round(r.width * scale));
    const ph = Math.max(2, Math.round(r.height * scale));
    let s = this.scene;
    if (!s || !s.canvas || !s.canvas.getContext) {
      const cv = this.opts && this.opts.createCanvas ? this.opts.createCanvas(pw, ph) : null;
      if (!cv || !cv.getContext) { this.scene = null; return null; }
      s = { canvas: cv, ctx: cv.getContext('2d'), pw: pw, ph: ph, scale: scale };
      this.scene = s;
      return s;
    }
    if (s.pw !== pw || s.ph !== ph) {
      s.canvas.width = pw;
      s.canvas.height = ph;
      s.ctx = s.canvas.getContext('2d');
      s.pw = pw;
      s.ph = ph;
    }
    s.scale = scale;
    return s;
  }

  // 把离屏世界层放大合成到主画布（黑边 + 等比缩放）
  composeScene(ctx, scene) {
    const r = this.renderer;
    const dpr = r.dpr || 1;
    const vs = r.viewScale || 1;
    const cw = r.canvas.width, ch = r.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#100a06';
    ctx.fillRect(0, 0, cw, ch);
    if (ctx.imageSmoothingEnabled !== undefined) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
    }
    ctx.drawImage(scene.canvas,
      (r.viewOffX || 0) * dpr, (r.viewOffY || 0) * dpr,
      r.width * vs * dpr, r.height * vs * dpr);
  }
  // 收集本帧需要“透光”的灯光（目前是挖掘机作业灯）：坐标 / 范围 / 强度
  // 夜色与天气的压暗幕布会在这些位置柔和减淡，灯下自然清晰。
  litHoles(r) {
    const ex = this.world && this.world.excavator;
    if (!ex || !ex.litAreas) return null;
    const list = ex.litAreas(r);
    return (list && list.length) ? list : null;
  }


  drawParticles() {
    const r = this.renderer;
    // 画到渲染器当前目标（可能是低分辨率世界层），保证与场景一起合成
    const ctx = r.ctx;
    ctx.save();
    for (const p of this.particles) {
      const s = r.worldToScreen(p.x, p.y, p.z);
      const a = Math.max(0, p.life / p.max);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, p.size * r.camZoom, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawMarkers() {
    if (!this.markers.length) return;
    const r = this.renderer, ctx = r.ctx;
    const W = this.layout.W, H = this.layout.H;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const m of this.markers) {
      const p = r.worldToScreen(m.x, m.y, 1.4);
      if (p.x < -80 || p.x > W + 80 || p.y < -80 || p.y > H + 80) continue;
      const fade = Math.min(1, m.life / 3);
      const pulse = 0.5 + 0.5 * Math.sin(this.gameTime * 4 + m.x);
      // 光柱
      ctx.globalAlpha = 0.22 * fade;
      const g = ctx.createLinearGradient(p.x, p.y - 90 * r.camZoom, p.x, p.y + 10);
      g.addColorStop(0, 'rgba(255,214,110,0)');
      g.addColorStop(0.55, 'rgba(255,214,110,0.55)');
      g.addColorStop(1, 'rgba(255,214,110,0.08)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x - 9, p.y - 90 * r.camZoom, 18, 100);
      // 图标
      ctx.globalAlpha = fade;
      ctx.font = UI.font((18 * r.camZoom), true, 'sans-serif');
      ctx.fillText(m.icon, p.x, p.y - 26 * r.camZoom - pulse * 3);
      ctx.font = UI.font(11, true, '"PingFang SC", sans-serif');
      ctx.strokeStyle = 'rgba(35,22,10,0.85)';
      ctx.lineWidth = 3;
      ctx.strokeText(m.label, p.x, p.y - 6 * r.camZoom);
      ctx.fillStyle = '#FFE9A8';
      ctx.fillText(m.label, p.x, p.y - 6 * r.camZoom);
    }
    ctx.restore();
  }

  // 点击移动的落点指示（到达 / 被打断后自动消失）
  drawMoveTarget() {
    const ex = this.world && this.world.excavator;
    if (!ex || !ex.moveTarget) return;
    const r = this.renderer;
    const ctx = r.ctx;
    const p = r.worldToScreen(ex.moveTarget.x, ex.moveTarget.y, 0.04);
    const z = r.camZoom;
    const pulse = 0.5 + 0.5 * Math.sin((r.time || 0) * 7);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,214,110,' + (0.55 + 0.3 * pulse).toFixed(2) + ')';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 16 * z, 8 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,214,110,0.26)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, (16 + 7 * pulse) * z, (8 + 3.5 * pulse) * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,226,150,' + (0.5 + 0.3 * pulse).toFixed(2) + ')';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.2 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawFloats() {
    const r = this.renderer;
    const ctx = r.ctx;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of this.floatTexts) {
      const s = r.worldToScreen(f.x, f.y, 1.2);
      const a = Math.max(0, Math.min(1, f.life / f.max));
      ctx.globalAlpha = a;
      // 手机档世界飘字放大：26 × 镜头缩放后再按档位映射（≈13 CSS px）
      ctx.font = UI.font((UI.isPhone() ? 26 : 15) * r.camZoom, true);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(35,22,10,0.9)';
      ctx.lineWidth = 4;
      ctx.strokeText(f.text, s.x, s.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, s.x, s.y);
    }
    ctx.restore();
  }

  drawSearchBubble() {
    const r = this.renderer;
    const b = this.searching || this.nearBuilding;
    if (!b) return;
    const z = b.height + 1.1;
    if (this.searching === b) {
      const left = Math.max(0, (1 - b.searchProgress) * 2.4);
      const txt = left >= 1 ? Math.ceil(left) + 's' : left.toFixed(1) + 's';
      r.bubble(b.x, b.y, z, '🔍', txt, b.searchProgress);
    } else {
      r.bubble(b.x, b.y, z, b.searched ? '✓' : '🔍', b.searched ? '已搜' : '搜索', null);
    }
  }
}

module.exports = { install(Target) {
  const src = RenderPipeline.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
