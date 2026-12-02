// ============================================================
// 音频引擎共用：存储键 / 采样路径 / base64 解码 / 音量偏好 / 合成参数
// ============================================================

const { Platform } = require('../platform.js');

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

// ---------------- 挖掘机引擎 / 撞击 / 撞毁 音效采样 ----------------
// 素材：Freesound CC0（可商用、无需署名）
//  engine_loop：SieuAmThanh「Động Cơ Xe Cần Cẩu - Excavator Engine」截取稳定运转段
//  metal_hit / metal_hit2：adgawrhbshbffsfgvsrf「Light Metal Impacts」两次重击
//  wreck：greyfeather「building collapse / demolition」
// 已裁切、单声道 24kHz、响度归一
const ENGINE_PATH = 'assets/audio/engine_loop.mp3';
const METAL_HIT_PATH = 'assets/audio/metal_hit.mp3';
const METAL_HIT2_PATH = 'assets/audio/metal_hit2.mp3';
const WRECK_PATH = 'assets/audio/wreck.mp3';

// 优先取内联模块里的 data URI（单文件 HTML 也能出声），否则退回相对路径
function sampleSource(p) {
  try {
    const m = require('../../../assets/audio/inline.js');
    if (m && m[p]) return m[p];
  } catch (e) { /* ignore */ }
  return null;
}
function engineSource() {
  return sampleSource(ENGINE_PATH);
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
  const s = Platform.store.get(key);
  const v = parseFloat(s);
  if (!isFinite(v)) return 1;
  return Math.max(0, Math.min(1, v));
}

function writeVol(key, v) {
  Platform.store.set(key, String(Math.max(0, Math.min(1, v))));
}

// ---------------- 静音偏好（Storage / localStorage） ----------------
function readMuted() {
  const s = Platform.store.get(AUDIO_KEY);
  return s === '1' || s === 1 || s === true;
}

function writeMuted(muted) {
  Platform.store.set(AUDIO_KEY, muted ? '1' : '0');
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
  explosion: 0.32, missile_launch: 0.3, missile_boom: 0.3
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


module.exports = {
  AUDIO_KEY, VOLUME_KEY, MUSIC_KEY, ENGINE_KEY,
  BGM_PATH, BGM_VOLUME, ENGINE_PATH,
  METAL_HIT_PATH, METAL_HIT2_PATH, WRECK_PATH, sampleSource,
  bgmSource, engineSource, b64ToArrayBuffer,
  readVol, writeVol, readMuted, writeMuted, createAudioContext,
  SFX_GAP, CHORDS, PLUCK_NOTES
};
