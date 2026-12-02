// 由 audio.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const {
  AUDIO_KEY, VOLUME_KEY, MUSIC_KEY, ENGINE_KEY,
  BGM_PATH, BGM_VOLUME, ENGINE_PATH,
  bgmSource, engineSource, b64ToArrayBuffer,
  readVol, writeVol, readMuted, writeMuted, createAudioContext,
  SFX_GAP, CHORDS, PLUCK_NOTES
} = require('./shared.js');
// ============================================================
// 音频上下文 / 总线 / 音量控制 / 噪声与合成器构建
// ============================================================
module.exports = {
  install(Target) {
    Object.defineProperties(Target.prototype, Object.getOwnPropertyDescriptors({
  get supported() { return !this.failed; },
  // 浏览器里安装一次性手势监听，第一次点击/按键就能拿到音频权限
  attach() {
    if (this._attached) return;
    this._attached = true;
    if (typeof document !== 'undefined' && document.addEventListener) {
      const go = () => { this.unlock(); };
      ['pointerdown', 'touchstart', 'mousedown', 'keydown'].forEach((ev) => {
        try { document.addEventListener(ev, go, { passive: true }); } catch (e) { /* ignore */ }
      });
    }
  },
  // 在小游戏里需要由输入事件主动调用（不能重复注册 tt.onTouchStart，避免顶掉游戏输入）
  unlock() {
    try {
      if (this.failed) return;
      if (!this.ctx) {
        const ctx = createAudioContext();
        if (!ctx) { this.failed = true; return; }
        this.ctx = ctx;
        this._build();
      }
      if (!this.muted && this.ctx.state === 'suspended' && this.ctx.resume) {
        const p = this.ctx.resume();
        if (p && p.catch) p.catch(function () {});
      }
      if (!this.ready) {
        this.ready = true;
        this._startAll();
      }
      this._applyMaster();
    } catch (e) {
      // 任何一步失败都整体降级为无声，绝不能影响游戏启动
      this.ctx = null;
      this.ready = false;
      this.failed = true;
    }
  },
  toggleMute() {
    this.muted = !this.muted;
    writeMuted(this.muted);
    if (!this.muted) this.unlock();
    this._applyMaster();
    return !this.muted;
  },
  setMuted(m) {
    this.muted = !!m;
    writeMuted(this.muted);
    this._applyMaster();
  },
  // 音效音量（0~1）：只影响交互音效与天气环境音，不影响引擎与音乐
  setSfxVolume(v) {
    const nv = Math.max(0, Math.min(1, isFinite(v) ? v : 1));
    if (Math.abs(nv - this.sfxVolume) < 0.001) return;
    this.sfxVolume = nv;
    writeVol(VOLUME_KEY, nv);
    this._applyBuses();
  },
  // 挖掘机引擎音量（0~1）：独立一档，和背景音乐、音效互不影响
  setEngineVolume(v) {
    const nv = Math.max(0, Math.min(1, isFinite(v) ? v : 1));
    if (Math.abs(nv - this.engineVolume) < 0.001) return;
    this.engineVolume = nv;
    writeVol(ENGINE_KEY, nv);
    this._applyBuses();
  },
  // 背景音乐音量（0~1）：只影响音乐，不影响音效与引擎声
  setMusicVolume(v) {
    const nv = Math.max(0, Math.min(1, isFinite(v) ? v : 1));
    if (Math.abs(nv - this.musicVolume) < 0.001) return;
    this.musicVolume = nv;
    writeVol(MUSIC_KEY, nv);
    this._applyBuses();
  },
  _applyBuses() {
    // 直接赋值，保证小游戏 WebAudio 不支持自动化时音量也能立即生效
    const k = this.muted ? 0 : 1;
    this._set(this.sfxBus && this.sfxBus.gain, 0.9 * this.sfxVolume * k);
    this._set(this.bgmBus && this.bgmBus.gain, 0.5 * this.musicVolume * k);
    this._set(this.engBus && this.engBus.gain, 1.0 * this.engineVolume * k);
    this._applyFileVolume();
  },
  _applyMaster() {
    if (!this.master) return;
    this._set(this.master.gain, this.muted ? 0 : 0.85);
    this._applyBuses();
    if (!this.ctx) return;
    // 静音时直接挂起音频上下文，确保任何残留节点都绝对无声
    try {
      if (this.muted && this.ctx.suspend) {
        const p = this.ctx.suspend();
        if (p && p.catch) p.catch(function () {});
      } else if (!this.muted && this.ctx.state === 'suspended' && this.ctx.resume) {
        const p = this.ctx.resume();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) { /* ignore */ }
  },
  _now() { return this.ctx ? this.ctx.currentTime : 0; },
  // 直接设置参数值（音量/静音走这里，不依赖自动化支持）
  _set(param, value) {
    if (!param) return;
    try { param.value = value; } catch (e) { /* ignore */ }
  },
  // 参数平滑；不支持自动化时直接赋值
  _smooth(param, value, tc) {
    if (!param) return;
    try {
      if (param.setTargetAtTime) param.setTargetAtTime(value, this._now(), tc || 0.15);
      else param.value = value;
    } catch (e) {
      try { param.value = value; } catch (e2) { /* ignore */ }
    }
  },
  // 指数滑音（琴键/和弦换音用）
  _ramp(param, value, dur, when) {
    if (!param) return;
    const t = when == null ? this._now() : when;
    try {
      param.cancelScheduledValues(t);
      param.setValueAtTime(Math.max(0.01, param.value), t);
      param.exponentialRampToValueAtTime(Math.max(0.01, value), t + dur);
    } catch (e) {
      try { param.value = value; } catch (e2) { /* ignore */ }
    }
  },
  // ---------------- 噪声缓冲（仅用于一次性音效，不做循环底噪） ----------------
  _makeNoise(seconds) {
    const c = this.ctx;
    const sr = c.sampleRate || 44100;
    const len = Math.max(1, Math.floor(sr * seconds));
    const buf = c.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  },
  _build() {
    const c = this.ctx;

    // 总输出：增益 → 压缩 → 扬声器（压缩防止多音效叠加破音）
    const master = c.createGain();
    master.gain.value = this.muted ? 0.0001 : 0.85;
    let out = master;
    try {
      if (c.createDynamicsCompressor) {
        const comp = c.createDynamicsCompressor();
        comp.threshold.value = -15;
        comp.knee.value = 22;
        comp.ratio.value = 4;
        comp.attack.value = 0.004;
        comp.release.value = 0.24;
        master.connect(comp);
        out = comp;
      }
    } catch (e) { out = master; }
    out.connect(c.destination);
    this.master = master;

    const bus = (v) => {
      const g = c.createGain();
      g.gain.value = v;
      g.connect(master);
      return g;
    };
    this.sfxBus = bus(0.9 * this.sfxVolume);
    this.bgmBus = bus(0.5 * this.musicVolume);
    this.engBus = bus(1.0 * this.engineVolume);

    this.noiseWhite = this._makeNoise(2.2);

    // 沙漠空间感：给拨弦加一点短回声
    try {
      const delay = c.createDelay(1.0);
      delay.delayTime.value = 0.34;
      const fb = c.createGain();
      fb.gain.value = 0.26;
      const dlp = c.createBiquadFilter();
      dlp.type = 'lowpass';
      dlp.frequency.value = 1700;
      delay.connect(dlp);
      dlp.connect(fb);
      fb.connect(delay);
      dlp.connect(this.bgmBus);
      this.bgmDelayIn = c.createGain();
      this.bgmDelayIn.gain.value = 1;
      this.bgmDelayIn.connect(delay);
    } catch (e) {
      this.bgmDelayIn = null;
    }
  },
  _startAll() {
    // 优先播放音乐文件；文件不可用时退回程序化音乐
    this._startFileBgm();
    this._bgmFallback = 4;
    this._startEngine();
    // 预热导弹/爆炸/撞击的合成缓冲，避免首次触发时现场生成造成卡顿
    setTimeout(() => { try { this._warmSynthSfx(); } catch (e) { /* ignore */ } }, 500);
  },
  // ==========================================================
  // 文件背景音乐（优先）：小游戏用 InnerAudioContext，浏览器用 Audio
  // ==========================================================
  _startFileBgm() {
    if (this.bgmFile || this.bgmFileFailed) return;
    const src = bgmSource();
    const vol = Math.max(0, Math.min(1, BGM_VOLUME * this.musicVolume * (this.muted ? 0 : 1)));
    try {
      let a = null;
      if (typeof tt !== 'undefined' && tt.createInnerAudioContext) {
        a = tt.createInnerAudioContext();
      } else if (typeof wx !== 'undefined' && wx.createInnerAudioContext) {
        a = wx.createInnerAudioContext();
      }
      if (a) {
        a.src = src;
        a.loop = true;
        try { a.volume = vol; } catch (e) { /* ignore */ }
        if (a.onError) a.onError(() => this._failFileBgm());
        if (a.onCanplay) a.onCanplay(() => { this.bgmFileReady = true; });
        // 音乐音量已关到 0 时不要开始播放，避免某些平台忽略 volume 直接出声
        if (vol > 0.001) a.play();
        this.bgmFile = a;
        return;
      }
      if (typeof Audio !== 'undefined') {
        const el = new Audio(src);
        el.loop = true;
        el.volume = vol;
        el.preload = 'auto';
        el.addEventListener('error', () => this._failFileBgm());
        el.addEventListener('canplay', () => { this.bgmFileReady = true; });
        if (vol > 0.001) {
          const p = el.play();
          if (p && p.catch) p.catch(() => this._failFileBgm());
        }
        this.bgmFile = el;
        return;
      }
    } catch (e) { /* 继续走失败兜底 */ }
    this._failFileBgm();
  },
  // 文件音乐不可用：销毁并启动程序化音乐，保证游戏一定有背景声
  _failFileBgm() {
    if (this.bgmFileFailed) return;
    this.bgmFileFailed = true;
    const a = this.bgmFile;
    this.bgmFile = null;
    try { if (a && a.stop) a.stop(); } catch (e) { /* ignore */ }
    try { if (a && a.destroy) a.destroy(); } catch (e) { /* ignore */ }
    if (this.ctx && !this.bgm) this._startBgm();
  },
  _applyFileVolume() {
    const a = this.bgmFile;
    if (!a) return;
    const v = Math.max(0, Math.min(1, BGM_VOLUME * this.musicVolume * (this.muted ? 0 : 1)));
    try { a.volume = v; } catch (e) { /* ignore */ }
    try {
      // iOS Safari / 部分 WebView 里媒体元素的 volume 是只读的，
      // 只把音量设成 0 仍会出声，所以关闭音乐必须真正暂停播放
      if (this.muted || v <= 0.001) {
        if (a.pause) a.pause();
      } else {
        const p = a.play();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (e) { /* ignore */ }
  }
    }));
  }
};
