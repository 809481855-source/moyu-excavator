// 由 audio.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const {
  AUDIO_KEY, VOLUME_KEY, MUSIC_KEY, ENGINE_KEY,
  BGM_PATH, BGM_VOLUME, ENGINE_PATH,
  bgmSource, engineSource, b64ToArrayBuffer,
  readVol, writeVol, readMuted, writeMuted, createAudioContext,
  SFX_GAP, CHORDS, PLUCK_NOTES
} = require('./shared.js');
// ============================================================
// 背景音乐：和弦推进 / 心跳 / 拨弦 / 低频铺底
// ============================================================
module.exports = {
  install(Target) {
    Object.defineProperties(Target.prototype, Object.getOwnPropertyDescriptors({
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
  },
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
  },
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
  },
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
  },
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
  },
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
  },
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
    }));
  }
};
