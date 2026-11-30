// ============================================================
// 程序化音频引擎 — 不依赖任何音频文件，全部用 WebAudio 实时合成
// ------------------------------------------------------------
// 包含：
//   · 背景音乐（末日氛围铺底 + 心跳 + 稀疏拨弦，夜里/尸潮/尸王自动加紧张层）
//   · 挖掘机柴油引擎声（怠速/行进/挖掘负载变化，油量低时发闷）
//   · 天气环境音（风沙、雨、雷暴）
//   · 全套交互音效（挖掘、金属、攻击、击杀、碾压、补给、建造、任务…）
//
// 浏览器 / 抖音小游戏 / 微信小游戏 通用；拿不到音频上下文时静默降级。
// ============================================================

const AUDIO_KEY = 'moyu_excavator_audio_v1';
const VOLUME_KEY = 'moyu_excavator_sfx_volume_v1';
const MUSIC_KEY = 'moyu_excavator_music_volume_v1';
const ENGINE_KEY = 'moyu_excavator_engine_volume_v1';

// ---------------- 背景音乐文件 ----------------
// 曲目：Silent Descent — Eugenio Mininni（Film Score，末日荒原氛围）
// 来源：https://mixkit.co/free-stock-music/ ，Mixkit Stock Music Free License
// 已裁成 75 秒无缝循环（尾部 3 秒与开头交叉淡化）、96kbps 单声道，约 0.9MB
const BGM_PATH = 'assets/audio/bgm.mp3';
const BGM_VOLUME = 0.42;

// HTML 版可通过全局 BGM_DATA 内联 base64；小游戏 / Node 直接用相对路径
function bgmSource() {
  try {
    if (typeof BGM_DATA !== 'undefined' && BGM_DATA) return BGM_DATA;
  } catch (e) { /* ignore */ }
  return BGM_PATH;
}

// ---------------- 挖掘机引擎声采样 ----------------
// 素材：Pixabay「Excavator」（Sound Effects License，免费商用）
// 已裁成 7.7 秒无缝循环、32kHz 单声道 56kbps，约 53KB
const ENGINE_PATH = 'assets/audio/engine.mp3';

// 优先取内联模块里的 data URI（单文件 HTML 也能出声），否则退回相对路径
function engineSource() {
  try {
    const m = require('../../assets/audio/inline.js');
    if (m && m[ENGINE_PATH]) return m[ENGINE_PATH];
  } catch (e) { /* ignore */ }
  return null;
}

// base64 / data URI → ArrayBuffer（不依赖 atob，小游戏里也能用）
function b64ToArrayBuffer(src) {
  if (!src) return null;
  let s = String(src);
  const comma = s.indexOf(',');
  if (comma >= 0) s = s.slice(comma + 1);
  const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const buf = new Uint8Array(Math.ceil(s.length * 3 / 4));
  let o = 0, acc = 0, bits = 0;
  for (let i = 0; i < s.length; i++) {
    const v = table.indexOf(s.charAt(i));
    if (v < 0) continue;                 // 跳过 '=' 和换行
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      if (o < buf.length) buf[o++] = (acc >> bits) & 0xff;
    }
  }
  return o > 0 ? buf.buffer.slice(0, o) : null;
}

// ---------------- 音量偏好（0~1，默认 1） ----------------
function readVol(key) {
  try {
    let s = null;
    if (typeof tt !== 'undefined' && tt.getStorageSync) s = tt.getStorageSync(key);
    if ((s === null || s === undefined || s === '') && typeof localStorage !== 'undefined') {
      s = localStorage.getItem(key);
    }
    const v = parseFloat(s);
    if (!isFinite(v)) return 1;
    return Math.max(0, Math.min(1, v));
  } catch (e) { return 1; }
}

function writeVol(key, v) {
  try {
    const s = String(Math.max(0, Math.min(1, v)));
    if (typeof tt !== 'undefined' && tt.setStorageSync) tt.setStorageSync(key, s);
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, s);
  } catch (e) { /* 存储不可用时静默失败 */ }
}

// ---------------- 静音偏好（Storage / localStorage） ----------------
function readMuted() {
  try {
    let s = null;
    if (typeof tt !== 'undefined' && tt.getStorageSync) s = tt.getStorageSync(AUDIO_KEY);
    if (!s && typeof localStorage !== 'undefined') s = localStorage.getItem(AUDIO_KEY);
    return s === '1' || s === 1 || s === true;
  } catch (e) { return false; }
}

function writeMuted(muted) {
  try {
    const v = muted ? '1' : '0';
    if (typeof tt !== 'undefined' && tt.setStorageSync) tt.setStorageSync(AUDIO_KEY, v);
    if (typeof localStorage !== 'undefined') localStorage.setItem(AUDIO_KEY, v);
  } catch (e) { /* 存储不可用时静默失败 */ }
}

// ---------------- 创建音频上下文 ----------------
function createAudioContext() {
  try {
    if (typeof window !== 'undefined') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) return new AC();
    }
  } catch (e) { /* ignore */ }
  try {
    if (typeof tt !== 'undefined' && tt.createWebAudioContext) return tt.createWebAudioContext();
    if (typeof wx !== 'undefined' && wx.createWebAudioContext) return wx.createWebAudioContext();
  } catch (e) { /* ignore */ }
  return null;
}

// 各种音效的最小触发间隔（秒），避免同一帧叠成噪音
const SFX_GAP = {
  tap: 0.04, hit: 0.05, crush: 0.10, kill: 0.05, pickup: 0.08, search: 0.45,
  low_fuel: 4, low_hp: 3, thunder: 2.5, hit_vehicle: 0.25,
  zombie_attack: 0.16, turret: 0.09, dig: 0.18, metal: 0.08,
  explosion: 0.32
};

// 背景音乐和弦走向：Am - F - C - G（末日荒凉感）
const CHORDS = [
  { root: 55.00, pad: [220.00, 261.63, 329.63] },   // Am
  { root: 43.65, pad: [174.61, 220.00, 261.63] },   // F
  { root: 65.41, pad: [261.63, 329.63, 392.00] },   // C
  { root: 49.00, pad: [196.00, 246.94, 293.66] }    // G
];

// 稀疏拨弦可用的音（A 小调五声）
const PLUCK_NOTES = [220.00, 261.63, 293.66, 329.63, 392.00, 440.00, 523.25];

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.failed = false;
    this.muted = readMuted();
    this.sfxVolume = readVol(VOLUME_KEY);
    this.musicVolume = readVol(MUSIC_KEY);
    this.engineVolume = readVol(ENGINE_KEY);
    this.time = 0;
    this.musicMode = 'calm';
    this.nightK = 0;
    this._engThrottle = 0;
    this._engLoad = 0;
    this._last = {};
    this._attached = false;
    this.bgm = null;
    this.engine = null;
    this.master = null;
    // 文件背景音乐（优先于程序化音乐）
    this.bgmFile = null;
    this.bgmFileReady = false;
    this.bgmFileFailed = false;
    this._bgmFallback = 0;
  }

  get supported() { return !this.failed; }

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
  }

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
  }

  toggleMute() {
    this.muted = !this.muted;
    writeMuted(this.muted);
    if (!this.muted) this.unlock();
    this._applyMaster();
    return !this.muted;
  }

  setMuted(m) {
    this.muted = !!m;
    writeMuted(this.muted);
    this._applyMaster();
  }

  // 音效音量（0~1）：只影响交互音效与天气环境音，不影响引擎与音乐
  setSfxVolume(v) {
    const nv = Math.max(0, Math.min(1, isFinite(v) ? v : 1));
    if (Math.abs(nv - this.sfxVolume) < 0.001) return;
    this.sfxVolume = nv;
    writeVol(VOLUME_KEY, nv);
    this._applyBuses();
  }

  // 挖掘机引擎音量（0~1）：独立一档，和背景音乐、音效互不影响
  setEngineVolume(v) {
    const nv = Math.max(0, Math.min(1, isFinite(v) ? v : 1));
    if (Math.abs(nv - this.engineVolume) < 0.001) return;
    this.engineVolume = nv;
    writeVol(ENGINE_KEY, nv);
    this._applyBuses();
  }

  // 背景音乐音量（0~1）：只影响音乐，不影响音效与引擎声
  setMusicVolume(v) {
    const nv = Math.max(0, Math.min(1, isFinite(v) ? v : 1));
    if (Math.abs(nv - this.musicVolume) < 0.001) return;
    this.musicVolume = nv;
    writeVol(MUSIC_KEY, nv);
    this._applyBuses();
  }

  _applyBuses() {
    // 直接赋值，保证小游戏 WebAudio 不支持自动化时音量也能立即生效
    const k = this.muted ? 0 : 1;
    this._set(this.sfxBus && this.sfxBus.gain, 0.9 * this.sfxVolume * k);
    this._set(this.bgmBus && this.bgmBus.gain, 0.5 * this.musicVolume * k);
    this._set(this.engBus && this.engBus.gain, 1.0 * this.engineVolume * k);
    this._applyFileVolume();
  }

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
  }

  _now() { return this.ctx ? this.ctx.currentTime : 0; }

  // 直接设置参数值（音量/静音走这里，不依赖自动化支持）
  _set(param, value) {
    if (!param) return;
    try { param.value = value; } catch (e) { /* ignore */ }
  }

  // 参数平滑；不支持自动化时直接赋值
  _smooth(param, value, tc) {
    if (!param) return;
    try {
      if (param.setTargetAtTime) param.setTargetAtTime(value, this._now(), tc || 0.15);
      else param.value = value;
    } catch (e) {
      try { param.value = value; } catch (e2) { /* ignore */ }
    }
  }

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
  }

  // ---------------- 噪声缓冲（仅用于一次性音效，不做循环底噪） ----------------
  _makeNoise(seconds) {
    const c = this.ctx;
    const sr = c.sampleRate || 44100;
    const len = Math.max(1, Math.floor(sr * seconds));
    const buf = c.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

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
  }

  _startAll() {
    // 优先播放音乐文件；文件不可用时退回程序化音乐
    this._startFileBgm();
    this._bgmFallback = 4;
    this._startEngine();
  }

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
  }

  // 文件音乐不可用：销毁并启动程序化音乐，保证游戏一定有背景声
  _failFileBgm() {
    if (this.bgmFileFailed) return;
    this.bgmFileFailed = true;
    const a = this.bgmFile;
    this.bgmFile = null;
    try { if (a && a.stop) a.stop(); } catch (e) { /* ignore */ }
    try { if (a && a.destroy) a.destroy(); } catch (e) { /* ignore */ }
    if (this.ctx && !this.bgm) this._startBgm();
  }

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

  // ==========================================================
  // 背景音乐
  // ==========================================================
  _startBgm() {
    const c = this.ctx;

    const droneLp = c.createBiquadFilter();
    droneLp.type = 'lowpass';
    droneLp.frequency.value = 190;
    droneLp.Q.value = 0.8;
    const droneOut = c.createGain();
    droneOut.gain.value = 0.15;
    droneLp.connect(droneOut);
    droneOut.connect(this.bgmBus);

    const drone1 = c.createOscillator();
    drone1.type = 'sawtooth';
    drone1.frequency.value = CHORDS[0].root;
    const drone2 = c.createOscillator();
    drone2.type = 'triangle';
    drone2.frequency.value = CHORDS[0].root * 1.5;
    const drone3 = c.createOscillator();
    drone3.type = 'sine';
    drone3.frequency.value = CHORDS[0].root * 0.667;
    const dg1 = c.createGain(); dg1.gain.value = 0.26;
    const dg2 = c.createGain(); dg2.gain.value = 0.2;
    const dg3 = c.createGain(); dg3.gain.value = 0.3;
    drone1.connect(dg1); dg1.connect(droneLp);
    drone2.connect(dg2); dg2.connect(droneLp);
    drone3.connect(dg3); dg3.connect(droneLp);

    // 慢速滤波起伏，像远处风穿过铁皮
    const flfo = c.createOscillator();
    flfo.type = 'sine';
    flfo.frequency.value = 0.055;
    const fg = c.createGain();
    fg.gain.value = 55;
    flfo.connect(fg);
    fg.connect(droneLp.frequency);

    // 和声铺底
    const padLp = c.createBiquadFilter();
    padLp.type = 'lowpass';
    padLp.frequency.value = 1100;
    padLp.Q.value = 0.5;
    const padGain = c.createGain();
    padGain.gain.value = 0.11;
    padLp.connect(padGain);
    padGain.connect(this.bgmBus);
    const pads = [];
    for (let i = 0; i < 3; i++) {
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.value = CHORDS[0].pad[i];
      const g = c.createGain();
      g.gain.value = 0.33;
      o.connect(g);
      g.connect(padLp);
      pads.push(o);
    }
    const plfo = c.createOscillator();
    plfo.type = 'sine';
    plfo.frequency.value = 0.075;
    const plg = c.createGain();
    plg.gain.value = 0.045;
    plfo.connect(plg);
    plg.connect(padGain.gain);

    // 紧张层（夜晚 / 尸潮 / 尸王）
    const tension = c.createOscillator();
    tension.type = 'sine';
    tension.frequency.value = 440;
    tension.detune.value = 6;
    const tensionG = c.createGain();
    tensionG.gain.value = 0.0001;
    tension.connect(tensionG);
    tensionG.connect(this.bgmBus);

    drone1.start(); drone2.start(); drone3.start();
    flfo.start(); plfo.start(); pads.forEach(p => p.start());
    tension.start();

    this.bgm = {
      drone1, drone2, drone3, droneLp, droneOut, pads, padGain,
      tension, tensionG, chord: 0, step: 0, next: this._now() + 0.2
    };
  }

  _setChord(index, when) {
    const b = this.bgm;
    if (!b) return;
    const ch = CHORDS[index % CHORDS.length];
    this._ramp(b.drone1.frequency, ch.root, 1.7, when);
    this._ramp(b.drone2.frequency, ch.root * 1.5, 1.7, when);
    this._ramp(b.drone3.frequency, ch.root * 0.667, 1.7, when);
    for (let i = 0; i < b.pads.length; i++) {
      this._ramp(b.pads[i].frequency, ch.pad[i], 1.5, when);
    }
    b.chord = index % CHORDS.length;
  }

  _kick(when, gain) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(92, when);
    o.frequency.exponentialRampToValueAtTime(38, when + 0.18);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.34);
    o.connect(g);
    g.connect(this.bgmBus);
    o.start(when);
    o.stop(when + 0.4);
  }

  _tom(when, gain) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(128, when);
    o.frequency.exponentialRampToValueAtTime(68, when + 0.16);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.24);
    o.connect(g);
    g.connect(this.bgmBus);
    o.start(when);
    o.stop(when + 0.3);
  }

  _pluck(when) {
    const c = this.ctx;
    const f = PLUCK_NOTES[Math.floor(Math.random() * PLUCK_NOTES.length)];
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const o2 = c.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2.005;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.055, when + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 1.25);
    const g2 = c.createGain();
    g2.gain.value = 0.25;
    o.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(this.bgmBus);
    if (this.bgmDelayIn) g.connect(this.bgmDelayIn);
    o.start(when); o2.start(when);
    o.stop(when + 1.3); o2.stop(when + 1.3);
  }

  _growl(when) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(52, when);
    o.frequency.linearRampToValueAtTime(41, when + 0.28);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.05, when + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.3);
    o.connect(lp); lp.connect(g); g.connect(this.bgmBus);
    o.start(when); o.stop(when + 0.34);
  }

  // 音乐节拍调度：0.5 秒一步，所有音符提前 0.25 秒排好
  _advanceBgm() {
    const b = this.bgm;
    if (!b || !this.ctx) return;
    if (this.ctx.state === 'suspended') return;
    const now = this._now();
    if (this.muted) { b.next = now + 0.2; return; }
    if (b.next < now - 2) b.next = now + 0.1;
    while (b.next < now + 0.25) {
      const t = b.next;
      const step = b.step;
      if (step % 12 === 0) this._setChord(Math.floor(step / 12), t);
      // 心跳般的低鼓
      if (step % 4 === 0) {
        this._kick(t, this.nightK > 0.5 ? 0.28 : 0.15);
        this._kick(t + 0.22, this.nightK > 0.5 ? 0.18 : 0.09);
      }
      // 尸潮战鼓 / 尸王低吼
      if (this.musicMode === 'wave') this._tom(t, 0.13);
      if (this.musicMode === 'boss') {
        this._tom(t, 0.19);
        if (step % 2 === 0) this._growl(t);
      }
      // 稀疏的拨弦旋律
      if (step % 8 === 5 && Math.random() < 0.72) this._pluck(t);
      b.step++;
      b.next += 0.5;
    }
  }

  // ==========================================================
  // 挖掘机柴油引擎声
  // 优先播放真实采样（线上音效，见 ENGINE_PATH）；解码失败自动退回合成引擎
  // 只有开动（移动）或挖掘作业时才明显轰鸣，停车基本安静。
  // ==========================================================
  _startEngine() {
    if (this._startSampledEngine()) return;
    this._startSynthEngine();
  }

  // 真实采样：解码 → 循环播放 → 低通 → 音量门控（播放速率随油门）
  _startSampledEngine() {
    const c = this.ctx;
    if (!c || !c.decodeAudioData) return false;
    let ab = null;
    try { ab = b64ToArrayBuffer(engineSource()); } catch (e) { return false; }
    if (!ab) return false;

    let settled = false;
    const fail = () => {
      if (settled) return;
      settled = true;
      this._startSynthEngine();
    };
    const ok = (buf) => {
      if (settled || !buf) return;
      settled = true;
      try {
        const out = c.createGain();
        out.gain.value = 0.0001;
        out.connect(this.engBus);

        // 只做柔化，保留真实录音的质感
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1400;
        lp.Q.value = 0.4;
        lp.connect(out);

        const src = c.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(lp);
        try { src.playbackRate.value = 0.9; } catch (e) { /* ignore */ }
        try { src.start(0); } catch (e) { src.start(); }
        this.engine = { out, lp, src, sample: true };
      } catch (e) {
        this._startSynthEngine();
      }
    };
    try {
      const p = c.decodeAudioData(ab, ok, fail);
      if (p && p.then) p.then(ok, fail);
    } catch (e) {
      fail();
      return false;
    }
    return true;
  }

  // 生成圆润的脉冲波：谐波按 1/n^decay 衰减，偶数谐波稍弱
  _enginePulseWave(c, n, decay) {
    if (!c.createPeriodicWave) return null;
    try {
      const real = new Float32Array(n + 1);
      const imag = new Float32Array(n + 1);
      for (let i = 1; i <= n; i++) {
        imag[i] = Math.pow(1 / i, decay) * (i % 2 === 0 ? 0.72 : 1);
      }
      return c.createPeriodicWave(real, imag);
    } catch (e) { return null; }
  }

  // 合成引擎（兜底）：缸内爆发脉冲 + 缸体共振 + 极轻进气噪声 + 负载细音
  // 不用高 Q 谐振，避免锯齿味“沙沙”声。
  _startSynthEngine() {

    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = 0.0001;
    out.connect(this.engBus);

    // 缸内爆发：两组略微失谐，像多缸点火不完全同步，声音更厚
    const wave = this._enginePulseWave(c, 14, 1.9);
    const mkFire = (detune, gain) => {
      const o = c.createOscillator();
      if (wave) {
        try { o.setPeriodicWave(wave); } catch (e) { o.type = 'triangle'; }
      } else {
        o.type = 'triangle';
      }
      o.detune.value = detune;
      o.frequency.value = 27;
      const g = c.createGain();
      g.gain.value = gain;
      o.connect(g);
      return { o: o, g: g };
    };
    const f1 = mkFire(0, 0.52);
    const f2 = mkFire(9, 0.3);

    // 低通只做柔化，不做高 Q 谐振（谐振会把排气声染成刺耳的沙响）
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    lp.Q.value = 0.6;
    f1.g.connect(lp);
    f2.g.connect(lp);

    // 缸体低频共振（柴油机那种“压得住”的低频底子）
    const block = c.createOscillator();
    block.type = 'sine';
    block.frequency.value = 13.5;
    const blockG = c.createGain();
    blockG.gain.value = 0.45;
    block.connect(blockG);
    blockG.connect(out);

    // 极轻的进气/排气呼吸声：重度低通，只保留低频气流，不会出现嘶嘶声
    const air = c.createBufferSource();
    air.buffer = this.noiseWhite;
    air.loop = true;
    const airLp = c.createBiquadFilter();
    airLp.type = 'lowpass';
    airLp.frequency.value = 380;
    airLp.Q.value = 0.5;
    const airG = c.createGain();
    airG.gain.value = 0.0001;
    air.connect(airLp);
    airLp.connect(airG);
    airG.connect(out);

    // 涡轮 / 液压的细高频：只在带负荷时轻轻垫一层，增加清晰度
    const whine = c.createOscillator();
    whine.type = 'sine';
    whine.frequency.value = 860;
    const whineG = c.createGain();
    whineG.gain.value = 0.0001;
    whine.connect(whineG);
    whineG.connect(out);

    // 极慢的失谐抖动，让轰鸣不是死板的电子音
    const wob = c.createOscillator();
    wob.type = 'sine';
    wob.frequency.value = 0.8;
    const wobG = c.createGain();
    wobG.gain.value = 5;
    wob.connect(wobG);
    try { wobG.connect(f1.o.detune); wobG.connect(f2.o.detune); } catch (e) { /* ignore */ }

    lp.connect(out);

    f1.o.start(); f2.o.start(); block.start(); air.start(); whine.start(); wob.start();
    this.engine = { out, f1, f2, lp, block, blockG, airG, whine, whineG };
  }

  _updateEngine(dt, st, on) {
    const e = this.engine;
    if (!e) return;
    if (e.sample) { this._updateSampledEngine(dt, st, on, e); return; }

    const moving = on && !!st.moving;
    const working = on && (!!st.digging || !!st.attacking);
    let target = 0;
    if (moving) target = 1;
    else if (working) target = 0.85;
    if (on && st.panel) target *= 0.25;
    if (on && st.fuel < 0.16) target *= 0.7;

    // 踩油门：起步抬得快，收油回落慢，像带着负荷的柴油机
    const rate = target > this._engThrottle ? 5.5 : 2.6;
    this._engThrottle += (target - this._engThrottle) * Math.min(1, dt * rate);
    const th = this._engThrottle;

    // 停车不走 → 基本无声；开动/作业才有明显轰鸣
    const level = th > 0.02 ? (0.10 + th * 0.34) : 0.0001;
    this._smooth(e.out.gain, level, 0.12);

    // 缸频：怠速约 800rpm，全负荷约 1750rpm（四缸四冲程 = rpm/60×2）
    const fire = 26.7 + th * 31.5;
    this._smooth(e.f1.o.frequency, fire, 0.08);
    this._smooth(e.f2.o.frequency, fire * 1.004, 0.08);
    this._smooth(e.block.frequency, fire * 0.5, 0.1);
    this._smooth(e.lp.frequency, 260 + th * 480, 0.1);
    this._smooth(e.blockG.gain, 0.42 + th * 0.34, 0.12);

    // 进气低频只在明显带负荷时出现，音量很低
    this._smooth(e.airG.gain, th > 0.35 ? 0.010 + th * 0.022 : 0.0001, 0.2);

    // 液压/涡轮细音：挖掘、攻击时更明显
    const wl = working ? 0.013 : (th > 0.6 ? 0.006 : 0.0001);
    this._smooth(e.whineG.gain, wl, 0.2);
    this._smooth(e.whine.frequency, 780 + th * 420 + (working ? 120 : 0), 0.3);
  }

  // 采样引擎：油门决定播放速率（音高/转速）与音量门控，静止时几乎无声
  _updateSampledEngine(dt, st, on, e) {
    const moving = on && !!st.moving;
    const working = on && (!!st.digging || !!st.attacking);
    let target = 0;
    if (moving) target = 1;
    else if (working) target = 0.8;
    if (on && st.panel) target *= 0.25;
    if (on && st.fuel < 0.16) target *= 0.7;

    // 起步抬得快，收油回落慢，像带着负荷的柴油机
    const rate = target > this._engThrottle ? 5.5 : 2.6;
    this._engThrottle += (target - this._engThrottle) * Math.min(1, dt * rate);
    const th = this._engThrottle;

    // 停车不走 → 基本无声；开动/作业才有明显轰鸣
    const level = th > 0.02 ? (0.12 + th * 0.52) : 0.0001;
    this._smooth(e.out.gain, level, 0.12);

    // 转速：怠速 0.86 → 满负荷 1.16
    if (e.src) this._smooth(e.src.playbackRate, 0.86 + th * 0.3, 0.15);

    // 油门越大越“开口”，声音更亮更实
    this._smooth(e.lp.frequency, 1200 + th * 2800, 0.18);
  }

  // ==========================================================
  // 每帧更新（由 GameManager 调用）
  // ==========================================================
  update(dt, s) {
    if (!this.ready) return;
    this.time += dt;

    // 文件音乐 4 秒内既没就绪也没报错：视为可用（部分小游戏不回调 canplay），
    // 完全没有文件对象则退回程序化音乐
    if (this._bgmFallback > 0) {
      this._bgmFallback -= dt;
      if (this._bgmFallback <= 0) {
        this._bgmFallback = 0;
        if (this.bgmFile) this.bgmFileReady = true;
        else this._failFileBgm();
      }
    }
    const st = s || {};
    const playing = st.mode === 'playing';
    const engineOn = !this.muted && playing && !st.panel && (st.fuel || 0) > 0;
    this._updateEngine(dt, st, engineOn);

    const night = !!st.night || st.mode === 'game_over';
    const mode = st.boss ? 'boss' : (st.wave ? 'wave' : (night ? 'night' : 'calm'));
    this.musicMode = mode;
    this.nightK += ((night ? 1 : 0) - this.nightK) * Math.min(1, dt * 0.8);

    const b = this.bgm;
    if (b) {
      const tension = mode === 'boss' ? 0.05 : mode === 'wave' ? 0.036 : mode === 'night' ? 0.018 : 0.0001;
      this._smooth(b.tensionG.gain, tension, 0.7);
      this._smooth(b.tension.frequency, mode === 'boss' ? 466.16 : 440, 1.0);
      const pad = mode === 'boss' ? 0.2 : mode === 'wave' ? 0.16 : mode === 'night' ? 0.15 : 0.11;
      this._smooth(b.padGain.gain, pad, 0.8);
      this._smooth(b.droneOut.gain, 0.15 + this.nightK * 0.035, 1.2);
    }
    this._advanceBgm();
  }

  // ==========================================================
  // 音效素材（全部实时合成）
  // ==========================================================
  _tone(t, type, f0, f1, dur, gain, dest) {
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(1, f0), t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.015, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest || this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  _noise(t, dur, gain, fType, f0, f1, q) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noiseWhite;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = fType || 'bandpass';
    f.frequency.setValueAtTime(Math.max(20, f0 || 1000), t);
    f.Q.value = q == null ? 1 : q;
    if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    try { s.start(t, Math.random() * 1.5); } catch (e) { s.start(t); }
    s.stop(t + dur + 0.02);
  }

  _sfx_tap() { this._tone(this._now(), 'square', 900, 620, 0.05, 0.05); }
  _sfx_ui_open() {
    const t = this._now();
    this._tone(t, 'sine', 480, 720, 0.09, 0.06);
    this._tone(t + 0.07, 'sine', 720, 960, 0.1, 0.05);
  }
  _sfx_ui_close() { this._tone(this._now(), 'sine', 700, 480, 0.11, 0.05); }
  _sfx_error() {
    const t = this._now();
    this._tone(t, 'square', 180, 150, 0.12, 0.08);
    this._tone(t + 0.14, 'square', 180, 150, 0.12, 0.08);
  }

  // 挖掘：入土闷响 + 一小段土块碎裂（不再是一串持续的沙沙噪声）
  _sfx_dig() {
    const t = this._now();
    this._tone(t, 'sine', 96, 44, 0.2, 0.24);
    this._tone(t, 'triangle', 150, 96, 0.12, 0.08);
    this._noise(t + 0.02, 0.11, 0.14, 'bandpass', 460, 240, 1.3);
    this._noise(t + 0.03, 0.05, 0.05, 'highpass', 2600, 3200, 0.7);
  }
  _sfx_dig_found() {
    this._sfx_dig();
    const t = this._now() + 0.2;
    this._tone(t, 'sine', 880, 880, 0.12, 0.07);
    this._tone(t + 0.1, 'sine', 1320, 1320, 0.16, 0.06);
  }

  // 金属撞击 / 建筑被砸碎
  _sfx_metal() {
    const t = this._now();
    const partials = [[523, 0.16], [1180, 0.1], [1720, 0.07]];
    for (let i = 0; i < partials.length; i++) {
      this._tone(t, 'triangle', partials[i][0], partials[i][0] * 0.98, 0.35, partials[i][1]);
    }
    this._noise(t, 0.08, 0.14, 'highpass', 2500, 3000, 0.5);
  }
  _sfx_metal_break() {
    this._sfx_metal();
    const t = this._now();
    this._noise(t + 0.02, 0.5, 0.28, 'lowpass', 1200, 180, 0.7);
    this._tone(t, 'sine', 90, 38, 0.4, 0.24);
  }

  // 挖斗挥击 / 命中 / 击杀
  // 建筑 / 大型车辆彻底破坏时的爆炸
  _sfx_explosion() {
    const t = this._now();
    this._tone(t, 'sine', 108, 30, 0.9, 0.5);
    this._tone(t + 0.02, 'triangle', 74, 28, 0.7, 0.34);
    this._noise(t, 0.7, 0.42, 'lowpass', 1900, 160, 0.9);
    this._noise(t + 0.1, 0.5, 0.22, 'bandpass', 950, 300, 0.7);
    this._tone(t + 0.4, 'sine', 58, 24, 0.55, 0.16);
  }
  _sfx_swing() { this._noise(this._now(), 0.2, 0.12, 'bandpass', 420, 1600, 1.4); }
  _sfx_hit() {
    const t = this._now();
    this._noise(t, 0.13, 0.26, 'bandpass', 700, 260, 1.2);
    this._tone(t, 'square', 170, 80, 0.12, 0.14);
  }
  _sfx_kill() {
    const t = this._now();
    this._noise(t, 0.36, 0.22, 'lowpass', 1000, 140, 0.9);
    this._tone(t, 'sawtooth', 150, 60, 0.3, 0.08);
  }
  // 履带碾压
  _sfx_crush() {
    const t = this._now();
    this._tone(t, 'sine', 70, 30, 0.3, 0.3);
    this._noise(t, 0.32, 0.26, 'lowpass', 900, 120, 0.6);
  }

  // 拾取 / 搜刮 / 卸货
  _sfx_pickup() {
    const t = this._now();
    this._tone(t, 'sine', 720, 720, 0.07, 0.07);
    this._tone(t + 0.06, 'sine', 1080, 1080, 0.09, 0.06);
  }
  _sfx_loot() {
    const t = this._now();
    this._noise(t, 0.18, 0.1, 'highpass', 1600, 2400, 0.6);
    this._tone(t + 0.1, 'sine', 880, 880, 0.12, 0.06);
    this._tone(t + 0.18, 'sine', 1174, 1174, 0.16, 0.05);
  }
  _sfx_unload() {
    const t = this._now();
    for (let i = 0; i < 3; i++) {
      this._tone(t + i * 0.1, 'sine', 180 - i * 20, 90, 0.14, 0.16);
      this._noise(t + i * 0.1, 0.1, 0.1, 'bandpass', 900, 500, 1);
    }
  }
  _sfx_refuel() {
    const t = this._now();
    this._noise(t, 0.5, 0.12, 'highpass', 1200, 2200, 0.6);
    for (let i = 0; i < 4; i++) {
      this._tone(t + 0.06 + i * 0.11, 'sine', 320 + i * 40, 520 + i * 50, 0.09, 0.06);
    }
  }
  _sfx_repair() {
    const t = this._now();
    for (let i = 0; i < 4; i++) {
      this._noise(t + i * 0.11, 0.05, 0.14, 'highpass', 2600, 3200, 0.8);
      this._tone(t + i * 0.11, 'square', 900, 700, 0.045, 0.03);
    }
  }

  // 建造 / 升级 / 招募 / 任务
  _sfx_build() {
    const t = this._now();
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.16;
      this._noise(tt, 0.07, 0.18, 'bandpass', 1400, 900, 1);
      this._tone(tt, 'triangle', 600, 420, 0.12, 0.08);
    }
  }
  _sfx_upgrade() {
    const t = this._now();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) this._tone(t + i * 0.09, 'triangle', notes[i], notes[i], 0.35, 0.07);
  }
  _sfx_recruit() {
    const t = this._now();
    const notes = [392, 493.88, 587.33];
    for (let i = 0; i < notes.length; i++) this._tone(t + i * 0.05, 'triangle', notes[i], notes[i], 0.9, 0.05);
  }
  _sfx_quest() {
    const t = this._now();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      this._tone(t + i * 0.12, 'sine', notes[i], notes[i], 0.5, 0.09);
      this._tone(t + i * 0.12, 'triangle', notes[i] * 2, notes[i] * 2, 0.3, 0.03);
    }
  }

  // 尸潮警报 / 尸王 / 结束
  _sfx_siren() {
    const t = this._now();
    for (let i = 0; i < 3; i++) this._tone(t + i * 0.55, 'sawtooth', 380, 720, 0.5, 0.07);
  }
  _sfx_boss_roar() {
    const t = this._now();
    this._tone(t, 'sawtooth', 52, 40, 1.5, 0.16);
    this._tone(t, 'square', 78, 46, 1.4, 0.08);
    this._noise(t, 1.4, 0.14, 'lowpass', 600, 160, 0.8);
    for (let i = 0; i < 8; i++) {
      this._tone(t + i * 0.16, 'sawtooth', 48 + (i % 2) * 10, 44, 0.15, 0.05);
    }
  }
  _sfx_gameover() {
    const t = this._now();
    const notes = [392, 329.63, 261.63, 196];
    for (let i = 0; i < notes.length; i++) {
      this._tone(t + i * 0.28, 'triangle', notes[i], notes[i] * 0.98, 0.7, 0.1);
      this._tone(t + i * 0.28, 'sine', notes[i] / 2, notes[i] / 2, 0.8, 0.06);
    }
  }
  _sfx_restart() {
    const t = this._now();
    this._tone(t, 'sine', 220, 880, 0.4, 0.08);
    this._tone(t + 0.35, 'sine', 880, 880, 0.25, 0.07);
    this._tone(t + 0.45, 'sine', 1174, 1174, 0.35, 0.06);
  }
  _sfx_wave_clear() {
    const t = this._now();
    const notes = [392, 523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) this._tone(t + i * 0.1, 'triangle', notes[i], notes[i], 0.6, 0.06);
  }
  _sfx_boss_down() {
    const t = this._now();
    this._tone(t, 'sine', 70, 30, 0.8, 0.3);
    this._sfx_quest();
  }

  // 天气 / 昼夜
  _sfx_thunder() {
    const t = this._now();
    this._noise(t, 0.22, 0.4, 'highpass', 800, 2400, 0.5);
    this._noise(t + 0.12, 1.8, 0.34, 'lowpass', 600, 120, 0.7);
    this._tone(t + 0.1, 'sine', 48, 32, 1.8, 0.26);
  }
  _sfx_weather_change() { this._noise(this._now(), 0.9, 0.1, 'bandpass', 300, 900, 0.7); }
  _sfx_night() {
    const t = this._now();
    this._tone(t, 'sine', 300, 180, 1.4, 0.06);
    this._tone(t + 0.2, 'sine', 240, 150, 1.2, 0.04);
  }
  _sfx_dawn() {
    const t = this._now();
    const notes = [523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) this._tone(t + i * 0.14, 'sine', notes[i], notes[i], 0.8, 0.05);
  }

  // 警告 / 受击 / 丧尸
  _sfx_low_fuel() {
    const t = this._now();
    this._tone(t, 'square', 1150, 1150, 0.07, 0.06);
    this._tone(t + 0.11, 'square', 1150, 1150, 0.07, 0.06);
  }
  _sfx_low_hp() {
    const t = this._now();
    this._tone(t, 'square', 760, 760, 0.12, 0.05);
    this._tone(t + 0.16, 'square', 560, 560, 0.16, 0.05);
  }
  _sfx_hit_vehicle() {
    const t = this._now();
    this._tone(t, 'sawtooth', 160, 70, 0.2, 0.14);
    this._noise(t, 0.2, 0.2, 'bandpass', 1100, 400, 0.9);
  }
  _sfx_zombie_attack() {
    const t = this._now();
    this._noise(t, 0.18, 0.12, 'bandpass', 520, 300, 1);
    this._tone(t, 'sawtooth', 130, 85, 0.2, 0.06);
  }
  _sfx_turret() {
    const t = this._now();
    this._noise(t, 0.07, 0.18, 'highpass', 1800, 3000, 0.7);
    this._tone(t, 'square', 320, 140, 0.08, 0.08);
  }
  _sfx_search() { this._noise(this._now(), 0.16, 0.05, 'highpass', 1400, 2600, 0.7); }

  // 随机事件
  _sfx_airdrop() {
    const t = this._now();
    this._tone(t, 'sine', 1200, 400, 1.2, 0.07);
    this._tone(t + 1.2, 'sine', 80, 40, 0.4, 0.22);
    this._noise(t + 1.2, 0.4, 0.2, 'lowpass', 700, 150, 0.7);
  }
  _sfx_trade() {
    const t = this._now();
    this._tone(t, 'triangle', 1046, 1046, 0.25, 0.06);
    this._tone(t + 0.1, 'triangle', 1318, 1318, 0.3, 0.06);
  }
  _sfx_npc() { this._tone(this._now(), 'sine', 520, 780, 0.3, 0.07); }
  _sfx_horn() {
    const t = this._now();
    this._tone(t, 'square', 196, 196, 0.5, 0.06);
    this._tone(t, 'square', 247, 247, 0.5, 0.05);
  }

  // ==========================================================
  // 播放入口
  // ==========================================================
  play(name, opt) {
    if (!this.ready || this.muted) return;
    const fn = this['_sfx_' + name];
    if (!fn) return;
    const now = this._now();
    const gap = SFX_GAP[name] || 0.03;
    if (this._last[name] != null && now - this._last[name] < gap) return;
    this._last[name] = now;
    try { fn.call(this, opt || {}); } catch (e) { /* 单个音效失败不影响游戏 */ }
  }
}

module.exports = { AudioEngine };
