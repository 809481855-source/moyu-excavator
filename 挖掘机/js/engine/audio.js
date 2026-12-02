const audioShared = require('./audio/shared.js');
const {
  AUDIO_KEY, VOLUME_KEY, MUSIC_KEY, ENGINE_KEY,
  BGM_PATH, BGM_VOLUME, ENGINE_PATH,
  bgmSource, engineSource, b64ToArrayBuffer,
  readVol, writeVol, readMuted, writeMuted, createAudioContext,
  SFX_GAP, CHORDS, PLUCK_NOTES
} = audioShared;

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
}

require('./audio/core.js').install(AudioEngine);
require('./audio/bgm.js').install(AudioEngine);
require('./audio/engine.js').install(AudioEngine);
require('./audio/sfx.js').install(AudioEngine);

module.exports = { AudioEngine };
