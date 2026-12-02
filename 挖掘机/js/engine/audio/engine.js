// 由 audio.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const {
  AUDIO_KEY, VOLUME_KEY, MUSIC_KEY, ENGINE_KEY,
  BGM_PATH, BGM_VOLUME, ENGINE_PATH,
  bgmSource, engineSource, b64ToArrayBuffer,
  readVol, writeVol, readMuted, writeMuted, createAudioContext,
  SFX_GAP, CHORDS, PLUCK_NOTES
} = require('./shared.js');
// ============================================================
// 挖掘机引擎声：采样循环 / 合成回退 / 负载更新
// ============================================================
module.exports = {
  install(Target) {
    Object.defineProperties(Target.prototype, Object.getOwnPropertyDescriptors({
  // ==========================================================
  // 挖掘机柴油引擎声
  // 优先播放真实采样（线上音效，见 ENGINE_PATH）；解码失败自动退回合成引擎
  // 只有开动（移动）或挖掘作业时才明显轰鸣，停车基本安静。
  // ==========================================================
  _startEngine() {
    if (this._startSampledEngine()) return;
    this._startSynthEngine();
  },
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
  },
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
  },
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
  },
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
  },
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
  },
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
    }));
  }
};
