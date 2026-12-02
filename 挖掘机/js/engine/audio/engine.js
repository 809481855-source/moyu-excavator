// 由 audio.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const {
  AUDIO_KEY, VOLUME_KEY, MUSIC_KEY, ENGINE_KEY,
  BGM_PATH, BGM_VOLUME, ENGINE_PATH,
  bgmSource, engineSource, sampleSource, b64ToArrayBuffer,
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
  // 优先播放真实录音采样（Freesound CC0），解码失败才退回程序化合成
  // ==========================================================
  _startEngine() {
    if (this._startSampledEngine()) return;
    this._startSynthEngine();
  },
  // 采样缓冲首尾交叉淡化，循环时不会“咔哒”
  _makeSeamless(buf, fadeSec) {
    const c = this.ctx;
    const sr = buf.sampleRate || 44100;
    const n = buf.length;
    const f = Math.max(2, Math.min(Math.floor(sr * (fadeSec || 0.35)), Math.floor(n * 0.3)));
    const out = c.createBuffer(1, n - f, sr);
    const src = buf.getChannelData(0);
    const dst = out.getChannelData(0);
    for (let i = 0; i < n - f; i++) dst[i] = src[i];
    for (let i = 0; i < f; i++) {
      const a = i / f;
      dst[i] = src[i] * a + src[n - f + i] * (1 - a);
    }
    return out;
  },
  // 真实录音：循环播放 + 低通 + 油门控制转速，行走/作业时明显、怠速低沉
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
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1600;
        lp.Q.value = 0.5;
        lp.connect(out);
        const src = c.createBufferSource();
        src.buffer = this._makeSeamless(buf, 0.35);
        src.loop = true;
        src.playbackRate.value = 0.9;
        src.connect(lp);
        try { src.start(0); } catch (e) { try { src.start(); } catch (e2) { /* ignore */ } }
        // 液压细音仍用合成垫一层，挖掘时更接近真机动作声
        const whine = c.createOscillator();
        whine.type = 'sine';
        whine.frequency.value = 900;
        const whineG = c.createGain();
        whineG.gain.value = 0.0001;
        whine.connect(whineG);
        whineG.connect(out);
        whine.start();
        this.engine = { out, lp, src, whine, whineG, sample: true };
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
  // 两级一阶低通的系数（按采样率折算）
  _lpCoef(hz, sr) {
    return Math.max(0.0005, Math.min(1, 2 * Math.PI * hz / sr));
  },
  // 柴油机循环缓冲：点火脉冲 → 排气腔体 → 饱和，首尾交叉淡化保证无缝
  _buildDieselBuffer(c) {
    const sr = c.sampleRate || 44100;
    const dur = 2.0;
    const n = Math.floor(sr * dur);
    const buf = c.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    // 参考转速 1100rpm、四缸四冲程 → 点火频率 36.5Hz（2 秒 73 个循环，正好首尾相接）
    const fire = 36.5;
    const kLow = this._lpCoef(210, sr);      // 排气低通
    const kRumble = this._lpCoef(62, sr);    // 机体低频
    const kKnock = this._lpCoef(2600, sr);   // 机械敲击的高频包络
    let lpA = 0, lpB = 0, rum1 = 0, rum2 = 0, knockLp = 0;
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      phase += fire / sr;
      if (phase >= 1) phase -= 1;
      // 点火压力脉冲：陡升缓降，越靠前越强
      const env = Math.exp(-phase * 13);
      // 每循环的燃烧差异（多缸不完全同步），用缓慢调制模拟
      const cycle = Math.floor(t * fire);
      const jitter = 0.9 + 0.1 * Math.sin(cycle * 2.17);
      const pulse = env * jitter;
      // 排气声：脉冲经过低通变成有厚度的“咚咚”，两级一阶接近二阶
      lpA += (pulse - lpA) * kLow;
      lpB += (lpA - lpB) * kLow;
      // 机体共振：更低一档的底子
      rum1 += (pulse - rum1) * kRumble;
      rum2 += (rum1 - rum2) * kRumble;
      // 燃烧的宽频噪声只在脉冲前沿出现，形成“哒”的粗糙感
      const nz = (Math.random() * 2 - 1) * Math.pow(env, 3.2);
      knockLp += (nz - knockLp) * kKnock;
      // 机械敲击（喷油/气门）：高频、极短
      const tick = (Math.random() * 2 - 1) * Math.pow(env, 9) * 0.5;
      let s = lpB * 1.25 + rum2 * 1.1 + knockLp * 0.5 + tick * 0.35;
      // 轻微饱和，像从消音器里挤出来的声音
      s = Math.tanh(s * 1.7) * 0.72;
      d[i] = s;
    }
    this._seamFade(d, sr, 0.06);
    return buf;
  },
  // 履带行走循环缓冲：低频滚动 + 按链节节奏的金属敲击
  _buildTrackBuffer(c) {
    const sr = c.sampleRate || 44100;
    const dur = 2.0;
    const n = Math.floor(sr * dur);
    const buf = c.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    const link = 15;                 // 参考链节频率 15 次/秒
    const kRumble = this._lpCoef(120, sr);
    let rum = 0, brown = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      // 棕噪声做滚动轰鸣，低通压掉刺耳的高频
      brown += (Math.random() * 2 - 1) * 0.06;
      if (brown > 1) brown = 1; else if (brown < -1) brown = -1;
      rum += (brown - rum) * kRumble;
      // 链节撞击：短促金属声 + 尾音
      const ph = (t * link) % 1;
      const hit = ph < 0.12 ? Math.exp(-ph * 34) : 0;
      const metal = Math.sin(2 * Math.PI * (2450 + 380 * Math.sin(link * t)) * t) * hit * 0.5
        + Math.sin(2 * Math.PI * 3720 * t) * Math.exp(-ph * 46) * 0.28;
      const clack = (Math.random() * 2 - 1) * Math.exp(-ph * 60) * 0.5;
      let s = rum * 1.5 + (metal + clack) * 0.55;
      s = Math.tanh(s * 1.5) * 0.62;
      d[i] = s;
    }
    this._seamFade(d, sr, 0.06);
    return buf;
  },
  // 循环缓冲首尾交叉淡化，消除接缝爆音
  _seamFade(d, sr, sec) {
    const k = Math.max(2, Math.floor(sr * sec));
    const n = d.length;
    for (let i = 0; i < k; i++) {
      const a = i / k;
      d[i] = d[i] * a + d[n - k + i] * (1 - a);
    }
  },
  _startSynthEngine() {
    const c = this.ctx;
    if (!c) return;
    const out = c.createGain();
    out.gain.value = 0.0001;
    out.connect(this.engBus);

    // 引擎总线：低通随油门打开，听起来更“通”
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    lp.Q.value = 0.5;
    lp.connect(out);

    const src = c.createBufferSource();
    src.buffer = this._buildDieselBuffer(c);
    src.loop = true;
    src.playbackRate.value = 0.8;
    src.connect(lp);
    try { src.start(0); } catch (e) { try { src.start(); } catch (e2) { /* ignore */ } }

    // 履带行走声：单独一路，静止时关闭
    const trackOut = c.createGain();
    trackOut.gain.value = 0.0001;
    trackOut.connect(this.engBus);
    const trackLp = c.createBiquadFilter();
    trackLp.type = 'lowpass';
    trackLp.frequency.value = 900;
    trackLp.Q.value = 0.4;
    const trackSrc = c.createBufferSource();
    trackSrc.buffer = this._buildTrackBuffer(c);
    trackSrc.loop = true;
    trackSrc.playbackRate.value = 0.9;
    trackSrc.connect(trackLp);
    trackLp.connect(trackOut);
    try { trackSrc.start(0); } catch (e) { try { trackSrc.start(); } catch (e2) { /* ignore */ } }

    // 液压 / 涡轮细音：只在挖掘作业时垫一层
    const whine = c.createOscillator();
    whine.type = 'sine';
    whine.frequency.value = 880;
    const whineG = c.createGain();
    whineG.gain.value = 0.0001;
    whine.connect(whineG);
    whineG.connect(out);
    whine.start();

    this.engine = { out, lp, src, trackOut, trackLp, trackSrc, whine, whineG };
  },
  _updateEngine(dt, st, on) {
    const e = this.engine;
    if (!e) return;
    if (e.sample) { this._updateSampledEngine(dt, st, on, e); return; }

    const moving = on && !!st.moving;
    const working = on && (!!st.digging || !!st.attacking);
    // 真实挖掘机只要着车就有怠速声，行走时转速拉满，作业时略低于行走
    let target = on ? 0.3 : 0;
    if (moving) target = 1;
    else if (working) target = 0.78;
    if (on && st.panel) target *= 0.32;
    if (on && st.fuel < 0.16) target *= 0.72;

    // 起步抬得快，收油回落慢，像带着负荷的柴油机
    const rate = target > this._engThrottle ? 4.8 : 2.0;
    this._engThrottle += (target - this._engThrottle) * Math.min(1, dt * rate);
    const th = this._engThrottle;

    // 引擎音量：怠速可闻、行走明显轰鸣
    const level = on ? (0.055 + th * 0.34) : 0.0001;
    this._smooth(e.out.gain, level, 0.14);

    // 转速：怠速约 0.80（≈875rpm）→ 满负荷 1.5（≈1640rpm）
    this._smooth(e.src.playbackRate, 0.8 + th * 0.7, 0.12);
    // 油门越大排气越“开”，声音更亮
    this._smooth(e.lp.frequency, 260 + th * 520, 0.12);

    // 履带：只在行走时出现，滚动 + 链节敲击（音量压住，不盖过引擎）
    const trackTarget = moving ? (0.105 + th * 0.24) : 0.0001;
    this._smooth(e.trackOut.gain, trackTarget, moving ? 0.1 : 0.24);
    this._smooth(e.trackSrc.playbackRate, 0.82 + th * 0.55, 0.14);
    this._smooth(e.trackLp.frequency, 620 + th * 620, 0.15);

    // 液压细音：挖掘、攻击时更明显
    const wl = working ? 0.012 : (th > 0.7 ? 0.004 : 0.0001);
    this._smooth(e.whineG.gain, wl, 0.2);
    this._smooth(e.whine.frequency, 820 + th * 320 + (working ? 90 : 0), 0.3);
  },
  // 采样引擎：油门决定播放速率（转速）与音量，怠速低沉、行走拉高
  _updateSampledEngine(dt, st, on, e) {
    const moving = on && !!st.moving;
    const working = on && (!!st.digging || !!st.attacking);
    let target = on ? 0.26 : 0;
    if (moving) target = 1;
    else if (working) target = 0.72;
    if (on && st.panel) target *= 0.3;
    if (on && st.fuel < 0.16) target *= 0.7;

    const rate = target > this._engThrottle ? 4.8 : 2.0;
    this._engThrottle += (target - this._engThrottle) * Math.min(1, dt * rate);
    const th = this._engThrottle;

    const level = on ? (0.16 + th * 0.34) : 0.0001;
    this._smooth(e.out.gain, level, 0.14);
    if (e.src) this._smooth(e.src.playbackRate, 0.92 + th * 0.26, 0.12);
    this._smooth(e.lp.frequency, 1400 + th * 5200, 0.12);

    const wl = working ? 0.008 : (th > 0.7 ? 0.003 : 0.0001);
    this._smooth(e.whineG.gain, wl, 0.2);
    this._smooth(e.whine.frequency, 860 + th * 300 + (working ? 80 : 0), 0.3);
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
