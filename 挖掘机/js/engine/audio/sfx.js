// 由 audio.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const {
  AUDIO_KEY, VOLUME_KEY, MUSIC_KEY, ENGINE_KEY,
  BGM_PATH, BGM_VOLUME, ENGINE_PATH,
  bgmSource, engineSource, b64ToArrayBuffer,
  readVol, writeVol, readMuted, writeMuted, createAudioContext,
  SFX_GAP, CHORDS, PLUCK_NOTES
} = require('./shared.js');
// ============================================================
// 全部交互音效（挖掘 / 战斗 / 补给 / 建造 / 天气 / 任务）
// ============================================================
module.exports = {
  install(Target) {
    Object.defineProperties(Target.prototype, Object.getOwnPropertyDescriptors({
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
  },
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
  },
  _sfx_tap() { this._tone(this._now(), 'square', 900, 620, 0.05, 0.05); },
  _sfx_ui_open() {
    const t = this._now();
    this._tone(t, 'sine', 480, 720, 0.09, 0.06);
    this._tone(t + 0.07, 'sine', 720, 960, 0.1, 0.05);
  },
  _sfx_ui_close() { this._tone(this._now(), 'sine', 700, 480, 0.11, 0.05); },
  _sfx_error() {
    const t = this._now();
    this._tone(t, 'square', 180, 150, 0.12, 0.08);
    this._tone(t + 0.14, 'square', 180, 150, 0.12, 0.08);
  },
  // 挖掘：入土闷响 + 一小段土块碎裂（不再是一串持续的沙沙噪声）
  _sfx_dig() {
    const t = this._now();
    this._tone(t, 'sine', 96, 44, 0.2, 0.24);
    this._tone(t, 'triangle', 150, 96, 0.12, 0.08);
    this._noise(t + 0.02, 0.11, 0.14, 'bandpass', 460, 240, 1.3);
    this._noise(t + 0.03, 0.05, 0.05, 'highpass', 2600, 3200, 0.7);
  },
  _sfx_dig_found() {
    this._sfx_dig();
    const t = this._now() + 0.2;
    this._tone(t, 'sine', 880, 880, 0.12, 0.07);
    this._tone(t + 0.1, 'sine', 1320, 1320, 0.16, 0.06);
  },
  // 金属撞击 / 建筑被砸碎
  _sfx_metal() {
    const t = this._now();
    const partials = [[523, 0.16], [1180, 0.1], [1720, 0.07]];
    for (let i = 0; i < partials.length; i++) {
      this._tone(t, 'triangle', partials[i][0], partials[i][0] * 0.98, 0.35, partials[i][1]);
    }
    this._noise(t, 0.08, 0.14, 'highpass', 2500, 3000, 0.5);
  },
  _sfx_metal_break() {
    this._sfx_metal();
    const t = this._now();
    this._noise(t + 0.02, 0.5, 0.28, 'lowpass', 1200, 180, 0.7);
    this._tone(t, 'sine', 90, 38, 0.4, 0.24);
  },
  // 挖斗挥击 / 命中 / 击杀
  // 建筑 / 大型车辆彻底破坏时的爆炸
  _sfx_explosion() {
    const t = this._now();
    this._tone(t, 'sine', 108, 30, 0.9, 0.5);
    this._tone(t + 0.02, 'triangle', 74, 28, 0.7, 0.34);
    this._noise(t, 0.7, 0.42, 'lowpass', 1900, 160, 0.9);
    this._noise(t + 0.1, 0.5, 0.22, 'bandpass', 950, 300, 0.7);
    this._tone(t + 0.4, 'sine', 58, 24, 0.55, 0.16);
  },
  // 导弹发射：火药喷燃的短促爆响 + 上升呼啸
  _sfx_missile_launch() {
    const t = this._now();
    this._noise(t, 0.28, 0.34, 'bandpass', 620, 2200, 1.1);
    this._tone(t, 'sawtooth', 150, 420, 0.3, 0.1);
    this._tone(t + 0.04, 'sine', 90, 48, 0.24, 0.2);
  },
  // 导弹命中：更沉的低频冲击 + 撕裂噪声 + 余震回响
  _sfx_missile_boom() {
    const t = this._now();
    this._tone(t, 'sine', 96, 26, 0.85, 0.62);
    this._tone(t + 0.01, 'triangle', 66, 22, 0.65, 0.4);
    this._noise(t, 0.55, 0.55, 'lowpass', 2600, 140, 0.8);
    this._noise(t + 0.03, 0.32, 0.34, 'bandpass', 1250, 320, 0.7);
    this._noise(t + 0.16, 0.5, 0.18, 'highpass', 1800, 900, 0.6);
    this._tone(t + 0.32, 'sine', 52, 20, 0.7, 0.2);
    this._tone(t + 0.5, 'sine', 44, 18, 0.6, 0.12);
  },
  _sfx_swing() { this._noise(this._now(), 0.2, 0.12, 'bandpass', 420, 1600, 1.4); },
  _sfx_hit() {
    const t = this._now();
    this._noise(t, 0.13, 0.26, 'bandpass', 700, 260, 1.2);
    this._tone(t, 'square', 170, 80, 0.12, 0.14);
  },
  _sfx_kill() {
    const t = this._now();
    this._noise(t, 0.36, 0.22, 'lowpass', 1000, 140, 0.9);
    this._tone(t, 'sawtooth', 150, 60, 0.3, 0.08);
  },
  // 履带碾压
  _sfx_crush() {
    const t = this._now();
    this._tone(t, 'sine', 70, 30, 0.3, 0.3);
    this._noise(t, 0.32, 0.26, 'lowpass', 900, 120, 0.6);
  },
  // 拾取 / 搜刮 / 卸货
  _sfx_pickup() {
    const t = this._now();
    this._tone(t, 'sine', 720, 720, 0.07, 0.07);
    this._tone(t + 0.06, 'sine', 1080, 1080, 0.09, 0.06);
  },
  _sfx_loot() {
    const t = this._now();
    this._noise(t, 0.18, 0.1, 'highpass', 1600, 2400, 0.6);
    this._tone(t + 0.1, 'sine', 880, 880, 0.12, 0.06);
    this._tone(t + 0.18, 'sine', 1174, 1174, 0.16, 0.05);
  },
  _sfx_unload() {
    const t = this._now();
    for (let i = 0; i < 3; i++) {
      this._tone(t + i * 0.1, 'sine', 180 - i * 20, 90, 0.14, 0.16);
      this._noise(t + i * 0.1, 0.1, 0.1, 'bandpass', 900, 500, 1);
    }
  },
  _sfx_refuel() {
    const t = this._now();
    this._noise(t, 0.5, 0.12, 'highpass', 1200, 2200, 0.6);
    for (let i = 0; i < 4; i++) {
      this._tone(t + 0.06 + i * 0.11, 'sine', 320 + i * 40, 520 + i * 50, 0.09, 0.06);
    }
  },
  _sfx_repair() {
    const t = this._now();
    for (let i = 0; i < 4; i++) {
      this._noise(t + i * 0.11, 0.05, 0.14, 'highpass', 2600, 3200, 0.8);
      this._tone(t + i * 0.11, 'square', 900, 700, 0.045, 0.03);
    }
  },
  // 建造 / 升级 / 招募 / 任务
  _sfx_build() {
    const t = this._now();
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.16;
      this._noise(tt, 0.07, 0.18, 'bandpass', 1400, 900, 1);
      this._tone(tt, 'triangle', 600, 420, 0.12, 0.08);
    }
  },
  _sfx_upgrade() {
    const t = this._now();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) this._tone(t + i * 0.09, 'triangle', notes[i], notes[i], 0.35, 0.07);
  },
  _sfx_recruit() {
    const t = this._now();
    const notes = [392, 493.88, 587.33];
    for (let i = 0; i < notes.length; i++) this._tone(t + i * 0.05, 'triangle', notes[i], notes[i], 0.9, 0.05);
  },
  _sfx_quest() {
    const t = this._now();
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      this._tone(t + i * 0.12, 'sine', notes[i], notes[i], 0.5, 0.09);
      this._tone(t + i * 0.12, 'triangle', notes[i] * 2, notes[i] * 2, 0.3, 0.03);
    }
  },
  // 尸潮警报 / 尸王 / 结束
  _sfx_siren() {
    const t = this._now();
    for (let i = 0; i < 3; i++) this._tone(t + i * 0.55, 'sawtooth', 380, 720, 0.5, 0.07);
  },
  _sfx_boss_roar() {
    const t = this._now();
    this._tone(t, 'sawtooth', 52, 40, 1.5, 0.16);
    this._tone(t, 'square', 78, 46, 1.4, 0.08);
    this._noise(t, 1.4, 0.14, 'lowpass', 600, 160, 0.8);
    for (let i = 0; i < 8; i++) {
      this._tone(t + i * 0.16, 'sawtooth', 48 + (i % 2) * 10, 44, 0.15, 0.05);
    }
  },
  _sfx_gameover() {
    const t = this._now();
    const notes = [392, 329.63, 261.63, 196];
    for (let i = 0; i < notes.length; i++) {
      this._tone(t + i * 0.28, 'triangle', notes[i], notes[i] * 0.98, 0.7, 0.1);
      this._tone(t + i * 0.28, 'sine', notes[i] / 2, notes[i] / 2, 0.8, 0.06);
    }
  },
  _sfx_restart() {
    const t = this._now();
    this._tone(t, 'sine', 220, 880, 0.4, 0.08);
    this._tone(t + 0.35, 'sine', 880, 880, 0.25, 0.07);
    this._tone(t + 0.45, 'sine', 1174, 1174, 0.35, 0.06);
  },
  _sfx_wave_clear() {
    const t = this._now();
    const notes = [392, 523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) this._tone(t + i * 0.1, 'triangle', notes[i], notes[i], 0.6, 0.06);
  },
  _sfx_boss_down() {
    const t = this._now();
    this._tone(t, 'sine', 70, 30, 0.8, 0.3);
    this._sfx_quest();
  },
  // 天气 / 昼夜
  _sfx_thunder() {
    const t = this._now();
    this._noise(t, 0.22, 0.4, 'highpass', 800, 2400, 0.5);
    this._noise(t + 0.12, 1.8, 0.34, 'lowpass', 600, 120, 0.7);
    this._tone(t + 0.1, 'sine', 48, 32, 1.8, 0.26);
  },
  _sfx_weather_change() { this._noise(this._now(), 0.9, 0.1, 'bandpass', 300, 900, 0.7); },
  _sfx_night() {
    const t = this._now();
    this._tone(t, 'sine', 300, 180, 1.4, 0.06);
    this._tone(t + 0.2, 'sine', 240, 150, 1.2, 0.04);
  },
  _sfx_dawn() {
    const t = this._now();
    const notes = [523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) this._tone(t + i * 0.14, 'sine', notes[i], notes[i], 0.8, 0.05);
  },
  // 警告 / 受击 / 丧尸
  _sfx_low_fuel() {
    const t = this._now();
    this._tone(t, 'square', 1150, 1150, 0.07, 0.06);
    this._tone(t + 0.11, 'square', 1150, 1150, 0.07, 0.06);
  },
  _sfx_low_hp() {
    const t = this._now();
    this._tone(t, 'square', 760, 760, 0.12, 0.05);
    this._tone(t + 0.16, 'square', 560, 560, 0.16, 0.05);
  },
  _sfx_hit_vehicle() {
    const t = this._now();
    this._tone(t, 'sawtooth', 160, 70, 0.2, 0.14);
    this._noise(t, 0.2, 0.2, 'bandpass', 1100, 400, 0.9);
  },
  _sfx_zombie_attack() {
    const t = this._now();
    this._noise(t, 0.18, 0.12, 'bandpass', 520, 300, 1);
    this._tone(t, 'sawtooth', 130, 85, 0.2, 0.06);
  },
  _sfx_turret() {
    const t = this._now();
    this._noise(t, 0.07, 0.18, 'highpass', 1800, 3000, 0.7);
    this._tone(t, 'square', 320, 140, 0.08, 0.08);
  },
  _sfx_search() { this._noise(this._now(), 0.16, 0.05, 'highpass', 1400, 2600, 0.7); },
  // 随机事件
  _sfx_airdrop() {
    const t = this._now();
    this._tone(t, 'sine', 1200, 400, 1.2, 0.07);
    this._tone(t + 1.2, 'sine', 80, 40, 0.4, 0.22);
    this._noise(t + 1.2, 0.4, 0.2, 'lowpass', 700, 150, 0.7);
  },
  _sfx_trade() {
    const t = this._now();
    this._tone(t, 'triangle', 1046, 1046, 0.25, 0.06);
    this._tone(t + 0.1, 'triangle', 1318, 1318, 0.3, 0.06);
  },
  _sfx_npc() { this._tone(this._now(), 'sine', 520, 780, 0.3, 0.07); },
  _sfx_horn() {
    const t = this._now();
    this._tone(t, 'square', 196, 196, 0.5, 0.06);
    this._tone(t, 'square', 247, 247, 0.5, 0.05);
  },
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
    }));
  }
};
