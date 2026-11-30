// 输入处理 v2 — 逻辑分辨率适配 + 浮动摇杆 + 点按
class InputManager {
  constructor(canvas, viewW, viewH) {
    this.canvas = canvas;
    this.viewW = viewW || canvas.width;
    this.viewH = viewH || canvas.height;
    // 窗口 → 设计坐标（720x1440）的缩放与留边，由 GameManager 注入
    this.viewScale = 1;
    this.viewOffX = 0;
    this.viewOffY = 0;

    this.keys = {};
    this.touchMap = {};          // identifier -> touch
    // 摇杆固定显示在屏幕下方中央；在任意位置按下拖动都能操作它
    this.joystick = {
      active: false, id: null,
      startX: 0, startY: 0, curX: 0, curY: 0, dx: 0, dy: 0,
      cx: this.viewW / 2, cy: this.viewH - 108, radius: 56, maxDist: 56
    };
    this.actionButtons = {};
    // 原始指针状态（营地布局编辑器用）：按下 / 拖动 / 抬起都直接读这里
    this.pointer = { x: 0, y: 0, down: false };
    this.editMode = false;
    this.tapCallbacks = [];
    this._tapCandidates = {};
    this._pointerId = null;

    this.setupKeyboard();
    this.setupTouch();
  }

  setupKeyboard() {
    if (typeof tt !== 'undefined' && tt.onKeyDown) {
      tt.onKeyDown((e) => { this.keys[e.keyCode] = true; });
      tt.onKeyUp && tt.onKeyUp((e) => { this.keys[e.keyCode] = false; });
    } else if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => {
        this.keys[e.keyCode] = true;
        if (e.code) this.keys[e.code] = true;
        if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
          if (e.preventDefault) e.preventDefault();
        }
      });
      window.addEventListener('keyup', (e) => {
        this.keys[e.keyCode] = false;
        if (e.code) this.keys[e.code] = false;
      });
    }
  }

  getPos(t) {
    const rx = t.clientX != null ? t.clientX : (t.pageX != null ? t.pageX : (t.x || 0));
    const ry = t.clientY != null ? t.clientY : (t.pageY != null ? t.pageY : (t.y || 0));
    const s = this.viewScale || 1;
    let ox = this.viewOffX || 0, oy = this.viewOffY || 0;
    const c = this.canvas;
    if (c && c.getBoundingClientRect) {
      try {
        const rect = c.getBoundingClientRect();
        ox += rect.left || 0;
        oy += rect.top || 0;
      } catch (e) {}
    }
    return { x: (rx - ox) / s, y: (ry - oy) / s };
  }

  setupTouch() {
    const normalize = (event) => {
      const list = event.changedTouches != null ? event.changedTouches : (event.touches || []);
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const p = this.getPos(list[i]);
        out.push({ x: p.x, y: p.y, identifier: list[i].identifier != null ? list[i].identifier : i });
      }
      return out;
    };

    if (typeof tt !== 'undefined' && tt.onTouchStart) {
      tt.onTouchStart((e) => this.onStart(normalize(e)));
      tt.onTouchMove((e) => this.onMove(normalize(e)));
      tt.onTouchEnd((e) => this.onEnd(normalize(e)));
      tt.onTouchCancel && tt.onTouchCancel((e) => this.onEnd(normalize(e), true));
      return;
    }

    if (!this.canvas || !this.canvas.addEventListener) return;

    this.canvas.addEventListener('touchstart', (e) => { e.preventDefault(); this.onStart(normalize(e)); }, { passive: false });
    this.canvas.addEventListener('touchmove', (e) => { e.preventDefault(); this.onMove(normalize(e)); }, { passive: false });
    this.canvas.addEventListener('touchend', (e) => { e.preventDefault(); this.onEnd(normalize(e)); }, { passive: false });
    this.canvas.addEventListener('touchcancel', (e) => { e.preventDefault(); this.onEnd(normalize(e), true); }, { passive: false });

    // 鼠标模拟
    let down = false;
    this.canvas.addEventListener('mousedown', (e) => {
      down = true;
      this.onStart([Object.assign(this.getPos(e), { identifier: 0 })]);
    });
    this.canvas.addEventListener('mousemove', (e) => {
      const p = this.getPos(e);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      if (down) this.onMove([Object.assign({}, p, { identifier: 0 })]);
    });
    this.canvas.addEventListener('mouseup', (e) => {
      down = false;
      this.onEnd([Object.assign(this.getPos(e), { identifier: 0 })]);
    });
  }

  hitButton(x, y) {
    for (const id in this.actionButtons) {
      const b = this.actionButtons[id];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
    }
    return null;
  }

  // 是否处于“以 UI 为主”的状态（登录 / 弹窗打开）：由 GameManager 注入
  uiModeOn() {
    return !!(this.uiTapMode && this.uiTapMode());
  }

  // 点击判定参数：UI 上的点击放宽容差和时长（手指会抖、会停留）；
  // 场景里的点击保持原判定，避免摇杆轻推被误判成点地移动。
  tapSlopFor(uiTap) {
    return uiTap ? 38 : (this.joystick.maxDist || 56) * 0.18;
  }

  tapMaxDurFor(uiTap) {
    return uiTap ? 1600 : 300;
  }

  onStart(touches) {
    for (const t of touches) {
      this.touchMap[t.identifier] = t;
      if (this._pointerId === null) this._pointerId = t.identifier;
      if (this._pointerId === t.identifier) {
        this.pointer.x = t.x;
        this.pointer.y = t.y;
        this.pointer.down = true;
      }
      // 编辑模式：只记录指针，交给布局编辑器拖拽，不触发动作键和摇杆
      if (this.editMode) continue;
      // 登录 / 面板打开时，动作按钮虽然还在画布下面，但不该抢走点击
      //（手机档软键盘正好盖在右下角动作键上）
      const blocked = this.actionGuard && !this.actionGuard();
      const btn = blocked ? null : this.hitButton(t.x, t.y);
      if (btn) {
        btn.touchIds[t.identifier] = true;
        if (!btn.pressed) {
          btn.pressed = true;
          if (btn.onPress) btn.onPress();
        }
        continue;
      }
      // 轻点候选：全屏任意位置都要记录，否则面板/顶部按钮点不动
      // uiTap：登录 / 弹窗 / HUD 按钮上的点击，判定更宽松
      const uiTap = this.uiModeOn() || !!(this.uiHitTest && this.uiHitTest(t.x, t.y));
      this._tapCandidates[t.identifier] = { x: t.x, y: t.y, time: Date.now(), moved: false, ui: uiTap };
      // 摇杆：屏幕任意位置按下都能操作（本体固定在下方中央）
      if (!this.joystick.active) {
        this.joystick.active = true;
        this.joystick.id = t.identifier;
        this.joystick.startX = t.x;
        this.joystick.startY = t.y;
        this.joystick.curX = this.joystick.cx;
        this.joystick.curY = this.joystick.cy;
        this.joystick.dx = 0;
        this.joystick.dy = 0;
      }
    }
  }

  onMove(touches) {
    for (const t of touches) {
      this.touchMap[t.identifier] = t;
      if (this._pointerId === t.identifier) {
        this.pointer.x = t.x;
        this.pointer.y = t.y;
      }
      const cand = this._tapCandidates[t.identifier];
      if (cand && Math.hypot(t.x - cand.x, t.y - cand.y) >= this.tapSlopFor(cand.ui)) cand.moved = true;
      if (this.editMode) continue;
      if (this.joystick.active && this.joystick.id === t.identifier) {
        const maxDist = this.joystick.maxDist || 56;
        let dx = t.x - this.joystick.startX;
        let dy = t.y - this.joystick.startY;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > maxDist) { dx = dx / d * maxDist; dy = dy / d * maxDist; }
        this.joystick.curX = this.joystick.cx + dx;
        this.joystick.curY = this.joystick.cy + dy;
        this.joystick.dx = dx / maxDist;
        this.joystick.dy = dy / maxDist;
      }
    }
  }

  onEnd(touches, cancelled) {
    if (cancelled && !touches.length) touches = Object.values(this.touchMap);
    const ended = {};
    for (const t of touches) {
      ended[t.identifier] = true;
      delete this.touchMap[t.identifier];
      const cand = this._tapCandidates[t.identifier];
      if (cand && !cancelled && !cand.moved &&
        Date.now() - cand.time < this.tapMaxDurFor(cand.ui) &&
        Math.hypot(t.x - cand.x, t.y - cand.y) < this.tapSlopFor(cand.ui)) {
        this.emitTap({ x: cand.x, y: cand.y });
      }
      delete this._tapCandidates[t.identifier];
    }

    // 轻点判定：全屏任意位置都派发，UI 面板按钮依赖这条通道
    if (this._pointerId !== null && ended[this._pointerId]) {
      const remaining = Object.values(this.touchMap);
      this._pointerId = remaining.length ? remaining[0].identifier : null;
      this.pointer.down = remaining.length > 0;
      if (remaining.length) {
        this.pointer.x = remaining[0].x;
        this.pointer.y = remaining[0].y;
      }
    }

    if (this.joystick.active && ended[this.joystick.id]) {
      this.joystick.active = false;
      this.joystick.id = null;
      this.joystick.dx = 0;
      this.joystick.dy = 0;
    }

    for (const id in this.actionButtons) {
      const b = this.actionButtons[id];
      for (const id in ended) delete b.touchIds[id];
      if (b.pressed && Object.keys(b.touchIds).length === 0) {
        b.pressed = false;
        if (b.onRelease) b.onRelease();
      }
    }
  }

  emitTap(pos) {
    for (const cb of this.tapCallbacks) cb(pos);
  }

  onTap(cb) { this.tapCallbacks.push(cb); }

  registerActionButton(id, x, y, w, h, onPress, onRelease) {
    this.actionButtons[id] = { x, y, w, h, pressed: false, touchIds: {}, onPress, onRelease };
  }

  // 返回世界方向（非屏幕方向）
  getMoveDirection() {
    let sx = this.joystick.dx;
    let sy = this.joystick.dy;

    // 键盘（屏幕方向）
    if (this.keys['KeyW'] || this.keys['ArrowUp']) sy -= 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) sy += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) sx -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) sx += 1;

    // 屏幕 → 世界：x = sx+sy, y = sy-sx
    let wx = sx + sy;
    let wy = sy - sx;

    const len = Math.sqrt(wx * wx + wy * wy);
    if (len > 1) { wx /= len; wy /= len; }

    return { dx: wx, dy: wy, active: len > 0.08 };
  }

  drawJoystick(ctx) {
    const j = this.joystick;
    if (!j) return;
    const cx = j.cx, cy = j.cy, R = j.radius || 56;
    const travel = j.maxDist || 56;
    const kx = cx + j.dx * travel, ky = cy + j.dy * travel;
    ctx.save();
    // 外圈（常驻显示，未操作时淡一些）
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = j.active ? 'rgba(250,242,225,0.18)' : 'rgba(250,242,225,0.1)';
    ctx.fill();
    ctx.strokeStyle = j.active ? 'rgba(250,242,225,0.6)' : 'rgba(250,242,225,0.32)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // 四向刻度
    ctx.strokeStyle = j.active ? 'rgba(250,242,225,0.5)' : 'rgba(250,242,225,0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      const r0 = R - 9, r1 = R - 3;
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    }
    ctx.stroke();
    // 内圈（摇杆头）
    const kr = 27;
    ctx.beginPath();
    ctx.arc(kx, ky, kr, 0, Math.PI * 2);
    const g = ctx.createRadialGradient(kx - 6, ky - 8, 4, kx, ky, kr);
    g.addColorStop(0, j.active ? 'rgba(255,246,225,0.97)' : 'rgba(255,246,225,0.8)');
    g.addColorStop(1, j.active ? 'rgba(226,190,130,0.92)' : 'rgba(214,186,142,0.7)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = j.active ? 'rgba(90,64,38,0.85)' : 'rgba(90,64,38,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

module.exports = { InputManager };
