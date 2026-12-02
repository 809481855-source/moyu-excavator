// 由 audio.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const {
  AUDIO_KEY, VOLUME_KEY, MUSIC_KEY, ENGINE_KEY,
  BGM_PATH, BGM_VOLUME, ENGINE_PATH,
  METAL_HIT_PATH, METAL_HIT2_PATH, WRECK_PATH, sampleSource,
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
  // ==========================================================
  // 真实感音效：导弹 / 爆炸 / 撞击
  // 实时合成的短音容易“电子味”，这里改成离线生成波形缓冲后播放：
  // 冲击波、火球噪声、金属泛音、余震都按真实声学的层次叠加。
  // ==========================================================
  _newBuf(sec) {
    const c = this.ctx;
    const sr = c.sampleRate || 44100;
    const n = Math.max(1, Math.floor(sr * sec));
    const buf = c.createBuffer(1, n, sr);
    return { buf: buf, d: buf.getChannelData(0), sr: sr, n: n };
  },
  _normBuf(b, peak) {
    const d = b.d, n = b.n;
    let m = 0.0001;
    for (let i = 0; i < n; i++) { const v = Math.abs(d[i]); if (v > m) m = v; }
    const k = (peak == null ? 0.95 : peak) / m;
    for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] * k);
    return b.buf;
  },
  _playSynth(name, gain, rate) {
    try {
      if (!this._sfxBuf) this._sfxBuf = {};
      let buf = this._sfxBuf[name];
      if (!buf) {
        const fn = this['_build_' + name];
        if (!fn) return;
        buf = fn.call(this);
        this._sfxBuf[name] = buf;
      }
      const c = this.ctx;
      const s = c.createBufferSource();
      s.buffer = buf;
      s.playbackRate.value = (rate || 1) * (0.97 + Math.random() * 0.06);
      const g = c.createGain();
      g.gain.value = gain == null ? 1 : gain;
      s.connect(g);
      g.connect(this.sfxBus);
      s.start();
    } catch (e) { /* 合成失败不影响玩法 */ }
  },
  // 预生成合成缓冲、预解码采样（进游戏后台完成，避免首次触发时卡一帧）
  _warmSynthSfx() {
    if (!this.ctx) return;
    if (!this._sfxBuf) this._sfxBuf = {};
    const names = ['missile_launch', 'explosion', 'impact', 'metal_break', 'hit_vehicle', 'crush'];
    for (const n of names) {
      if (this._sfxBuf[n]) continue;
      const fn = this['_build_' + n];
      if (fn) this._sfxBuf[n] = fn.call(this);
    }
    // 真实采样预解码
    this._loadSample(METAL_HIT_PATH);
    this._loadSample(METAL_HIT2_PATH);
    this._loadSample(WRECK_PATH);
  },
  // ---------- 真实录音采样：解码缓存 + 播放 ----------
  _loadSample(path, cb) {
    if (!this._samples) this._samples = {};
    const cached = this._samples[path];
    if (cached) {
      if (cached.buf) { if (cb) cb(cached.buf); }
      else if (cb) cached.cbs.push(cb);
      return;
    }
    const item = { buf: null, cbs: cb ? [cb] : [] };
    this._samples[path] = item;
    const done = (b) => {
      if (!b) return;
      item.buf = b;
      const list = item.cbs;
      item.cbs = [];
      for (const f of list) f(b);
    };
    try {
      const ab = b64ToArrayBuffer(sampleSource(path));
      if (!ab) return;
      const p = this.ctx.decodeAudioData(ab, done, () => {});
      if (p && p.then) p.then(done, () => {});
    } catch (e) { /* 解码失败则静默，不影响玩法 */ }
  },
  _playSample(path, gain, rate, lowpassHz) {
    this._loadSample(path, (buf) => {
      try {
        const c = this.ctx;
        const s = c.createBufferSource();
        s.buffer = buf;
        s.playbackRate.value = rate || 1;
        const g = c.createGain();
        g.gain.value = gain == null ? 0.6 : gain;
        s.connect(g);
        let tail = g;
        if (lowpassHz) {
          const f = c.createBiquadFilter();
          f.type = 'lowpass';
          f.frequency.value = lowpassHz;
          f.Q.value = 0.6;
          g.connect(f);
          tail = f;
        }
        tail.connect(this.sfxBus);
        s.start();
      } catch (e) { /* ignore */ }
    });
  },
  // 导弹发射：点火爆响 + 固体燃料喷流噪声 + 低频推力 + 推进剂噼啪
  _build_missile_launch() {
    const b = this._newBuf(1.6);
    const d = b.d, sr = b.sr, n = b.n;
    let lp = 0, lp2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const nz = Math.random() * 2 - 1;
      const ignite = Math.exp(-t * 52);
      // 喷流噪声：先亮后闷，像是从发射筒里冲出来
      const roarEnv = t < 0.035 ? t / 0.035 : Math.exp(-(t - 0.035) * 1.75);
      const cut = 2400 * Math.exp(-t * 1.2) + 220;
      const k = Math.max(0.002, Math.min(1, 2 * Math.PI * cut / sr));
      lp += (nz - lp) * k;
      lp2 += (lp - lp2) * k;
      const thrust = Math.sin(2 * Math.PI * (98 - Math.min(58, t * 70)) * t) * Math.exp(-t * 7) * 0.95;
      const crackle = Math.random() < 0.0018 ? (Math.random() * 2 - 1) * 0.7 : 0;
      d[i] = lp2 * 1.25 * roarEnv + lp * 0.3 * roarEnv + thrust + nz * ignite * 0.55 + crackle;
    }
    return this._normBuf(b, 0.9);
  },
  // 爆炸：起爆裂纹 + 低频冲击波 + 火球宽带噪声 + 低频余震与回响
  _build_explosion() {
    const b = this._newBuf(2.0);
    const d = b.d, sr = b.sr, n = b.n;
    let lp = 0, lp2 = 0, rum = 0;
    const rumK = Math.max(0.001, Math.min(1, 2 * Math.PI * 95 / sr));
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const nz = Math.random() * 2 - 1;
      const crack = t < 0.1 ? nz * Math.exp(-t * 45) * 1.25 : 0;
      // 冲击波：频率快速下扫的低频
      const shock = (Math.sin(2 * Math.PI * (72 * Math.exp(-t * 1.6) + 24) * t) +
        0.55 * Math.sin(2 * Math.PI * (128 * Math.exp(-t * 2.3) + 38) * t)) * Math.exp(-t * 2.5) * 1.15;
      // 火球：噪声低通从亮到闷
      const cut = 3000 * Math.exp(-t * 2.0) + 140;
      const k = Math.max(0.002, Math.min(1, 2 * Math.PI * cut / sr));
      lp += (nz - lp) * k;
      lp2 += (lp - lp2) * k;
      const body = (lp + lp2 * 0.85) * (t < 0.02 ? t / 0.02 : Math.exp(-(t - 0.02) * 1.1));
      rum += (nz - rum) * rumK;
      const tail = t > 0.16 ? Math.exp(-(t - 0.16) * 1.35) : 0;
      const echo = t > 0.32 ? Math.exp(-(t - 0.32) * 2.1) * 0.4 : 0;
      d[i] = crack + shock + body * 0.9 + rum * (tail * 0.9 + echo);
    }
    return this._normBuf(b, 0.95);
  },
  // 金属撞击：不谐和泛音（真实钢板不是纯音）+ 低频闷响 + 碎屑噪声
  _build_impact() {
    const b = this._newBuf(0.65);
    const d = b.d, sr = b.sr, n = b.n;
    const P = [[196, 0.5, 10], [437, 0.36, 13], [782, 0.24, 17], [1290, 0.15, 22], [2130, 0.09, 28]];
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const nz = Math.random() * 2 - 1;
      let ring = 0;
      for (let p = 0; p < P.length; p++) {
        ring += Math.sin(2 * Math.PI * P[p][0] * t) * P[p][1] * Math.exp(-t * P[p][2]);
      }
      const thud = Math.sin(2 * Math.PI * 62 * t) * Math.exp(-t * 15) * 1.0;
      const grit = nz * Math.exp(-t * 40) * 0.45;
      d[i] = ring * 0.55 + thud + grit * 0.6;
    }
    return this._normBuf(b, 0.9);
  },
  // 建筑被砸碎：首击金属声 + 连续断裂的金属呻吟 + 塌落碎屑
  _build_metal_break() {
    const b = this._newBuf(1.1);
    const d = b.d, sr = b.sr, n = b.n;
    const hits = [[0, 1.0], [0.085, 0.62], [0.19, 0.42], [0.31, 0.26]];
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const nz = Math.random() * 2 - 1;
      let s = 0;
      for (let h = 0; h < hits.length; h++) {
        const dt2 = t - hits[h][0];
        if (dt2 < 0) continue;
        const a = hits[h][1];
        s += Math.sin(2 * Math.PI * 173 * dt2) * Math.exp(-dt2 * 12) * 0.42 * a;
        s += Math.sin(2 * Math.PI * 523 * dt2) * Math.exp(-dt2 * 16) * 0.3 * a;
        s += Math.sin(2 * Math.PI * 1180 * dt2) * Math.exp(-dt2 * 22) * 0.2 * a;
        s += nz * Math.exp(-dt2 * 55) * 0.33 * a;
      }
      const rumble = Math.sin(2 * Math.PI * 54 * t) * Math.exp(-t * 3.2) * 0.55;
      const debris = nz * Math.exp(-t * 3.0) * 0.18;
      d[i] = s + rumble + debris;
    }
    return this._normBuf(b, 0.92);
  },
  // 车体被砸中：厚重金属闷击，比铲斗砸墙更低更钝
  _build_hit_vehicle() {
    const b = this._newBuf(0.6);
    const d = b.d, sr = b.sr, n = b.n;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const nz = Math.random() * 2 - 1;
      const low = Math.sin(2 * Math.PI * (58 * Math.exp(-t * 2.2) + 30) * t) * Math.exp(-t * 9) * 1.05;
      const ring = (Math.sin(2 * Math.PI * 262 * t) * 0.32 + Math.sin(2 * Math.PI * 618 * t) * 0.2) * Math.exp(-t * 14);
      const noise = nz * Math.exp(-t * 30) * 0.5;
      d[i] = low + ring + noise;
    }
    return this._normBuf(b, 0.9);
  },
  // 履带碾碎：湿闷的骨肉碎裂 + 车体低频压过
  _build_crush() {
    const b = this._newBuf(0.55);
    const d = b.d, sr = b.sr, n = b.n;
    let lp = 0;
    const k = Math.max(0.002, Math.min(1, 2 * Math.PI * 520 / sr));
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const nz = Math.random() * 2 - 1;
      lp += (nz - lp) * k;
      const burst = Math.exp(-t * 9) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 37 * t));
      const thud = Math.sin(2 * Math.PI * 66 * t) * Math.exp(-t * 12) * 0.8;
      d[i] = lp * burst * 1.1 + thud + nz * Math.exp(-t * 26) * 0.2;
    }
    return this._normBuf(b, 0.85);
  },
  // 建筑 / 大型车辆彻底破坏时的爆炸
  _sfx_explosion() {
    this._playSynth('explosion', 0.55);
  },
  // 导弹发射
  _sfx_missile_launch() {
    this._playSynth('missile_launch', 0.5);
  },
  // 导弹命中：同一套爆炸素材，压低音高让听感更沉
  _sfx_missile_boom() {
    this._playSynth('explosion', 0.62, 0.9);
  },
  // 真实录音：金属撞击（每击带轻微随机音高，避免机械重复）
  _sfx_metal() {
    this._playSample(METAL_HIT_PATH, 0.65, 0.96 + Math.random() * 0.12, 9000);
  },
  // 真实录音：建筑 / 物件被撞毁的塌落声，叠一记金属重击做起点
  _sfx_metal_break() {
    this._playSample(WRECK_PATH, 0.72, 0.96 + Math.random() * 0.06, 8000);
    this._playSample(METAL_HIT2_PATH, 0.35, 0.9 + Math.random() * 0.08, 6000);
  },
  // 挖斗挥击 / 命中 / 击杀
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
    this._playSynth('crush', 0.5);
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
    this._playSample(METAL_HIT2_PATH, 0.55, 0.78 + Math.random() * 0.06, 4200);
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
