// ============================================================
// 渲染引擎常量：瓦片尺寸 / 调色板 / 昼夜天空关键帧
// ============================================================
const { UI } = require('../ui/uiTheme.js');
const TILE_W = 96;      // 瓦片屏幕宽
const TILE_H = 48;      // 瓦片屏幕高（2:1 等距）
const Z_UNIT = 54;      // 1 世界高度单位 = 多少屏幕像素

// ---------------- 调色板 ----------------
const PALETTE = {
  // 地面
  sand:      '#DEB183',
  sandAlt:   '#D6A879',
  sandDark:  '#C08F5C',
  sandDeep:  '#A97844',
  dug:       '#9C7551',
  dugDark:   '#7B5A3A',
  water:     '#5FBAD8',
  waterDark: '#3B93B4',
  mud:       '#8A6A4A',
  mudDark:   '#63482F',

  // 天空
  skyTop:    '#F6E2C0',
  skyMid:    '#EFD3A8',
  skyLow:    '#DFBB8C',

  // 建筑材质
  wallWood:  '#B08A60',
  wallWoodD: '#997349',
  wallMetal: '#A6AEB2',
  wallMetalD:'#878F94',
  wallRed:   '#BB5A43',
  wallRedD:  '#9B4735',
  wallGreen: '#8E9C84',
  roofGreen: '#6E8E58',
  roofGreenD:'#557040',
  roofBlue:  '#5C7C93',
  roofBlueD: '#45616F',
  roofRed:   '#B85A42',
  roofRedD:  '#95402D',
  roofRust:  '#9A6A47',
  roofRustD: '#7A4F33',
  wood:      '#8A6239',
  woodDark:  '#6A4827',
  metal:     '#8C959B',
  metalDark: '#69737A',
  glass:     '#8FC6DF',
  glassDark: '#5F93AE',
  accent:    '#E9B23C',
  accentDark:'#C08E22',
  red:       '#C9483A',
  white:     '#F2EDE2',

  // 描边
  outline:   '#3A2A1C'
};

// ============================================================
// 昼夜配色关键帧（t：0=清晨06:00，0.5≈18:00，0.8=深夜）
// ============================================================
const SKY_KEYS = [
  { t: 0.00, top: '#F6C79A', mid: '#F0A87C', low: '#DB8F66', amb: [52, 32, 58],  ambA: 0.20, sun: '#FFDCA6', sunA: 0.80, dust: 0.30, night: 0.10 },
  { t: 0.10, top: '#A8D8F0', mid: '#D3ECF7', low: '#EDF3E6', amb: [246, 250, 246], ambA: 0.03, sun: '#FFF9E8', sunA: 0.50, dust: 0.12, night: 0.00 },
  { t: 0.40, top: '#7FC4EA', mid: '#B7DFF2', low: '#E2F0EC', amb: [252, 253, 246], ambA: 0.015, sun: '#FFFFFF', sunA: 0.38, dust: 0.09, night: 0.00 },
  { t: 0.56, top: '#9BCFE9', mid: '#CFE6F1', low: '#F2E6C8', amb: [255, 232, 198], ambA: 0.08, sun: '#FFE7B8', sunA: 0.62, dust: 0.13, night: 0.02 },
  { t: 0.68, top: '#5A446F', mid: '#9C6072', low: '#DE8A62', amb: [126, 68, 94],  ambA: 0.28, sun: '#FF9C6C', sunA: 0.55, dust: 0.22, night: 0.45 },
  { t: 0.78, top: '#16203A', mid: '#202C4A', low: '#3A4460', amb: [26, 36, 78],   ambA: 0.48, sun: '#D8E4FF', sunA: 0.30, dust: 0.14, night: 0.92 },
  { t: 0.94, top: '#111B33', mid: '#1B2745', low: '#33405E', amb: [22, 30, 66],   ambA: 0.50, sun: '#D8E4FF', sunA: 0.26, dust: 0.12, night: 1.00 },
  { t: 1.00, top: '#F6C79A', mid: '#F0A87C', low: '#DB8F66', amb: [52, 32, 58],   ambA: 0.20, sun: '#FFDCA6', sunA: 0.80, dust: 0.30, night: 0.10 }
];

// ============================================================
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);

module.exports = { TILE_W, TILE_H, Z_UNIT, PALETTE, SKY_KEYS, clamp };
