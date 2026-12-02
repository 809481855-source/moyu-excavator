'use strict';

const BASE_GEOM = {
  trackLen: 2.78, trackH: 0.39, trackV: 0.65, trackW: 0.49,
  cabU: -0.15, cabV: 0.45, cabW: 0.79, cabD: 0.57, cabZ0: 0.68, cabZ1: 1.52,
  hullLen: 2.13, hullW: 1.54, tailLen: 0.83, tailH: 0.53,
  boomFootU: 0.31, boomFootZ: 0.96, boomLen: 1.56, stickLen: 1.36,
  boomAngle: 39, stickAngle: -72, bucketScale: 1, bucketWidth: 0.62, teeth: 5,
  bladeW: 1.77, bladeH: 0.52, bladeLift: 0.05, launchU: -0.78, launchV: 0.29, launchZ: 1.87,
  gunU: 0.32, gunV: 0.83, gunZ: 1.27
};

const NO_ACC = { dozer: true, ripper: false, spikes: false, cage: false, dualPipe: false,
  roofRack: false, lightBar: false, tanks: false, flag: false };

const DESIGNS = [
  ['classic', '工兵黄 · 铁砧', '标准', '长履带、斜切驾驶室与满宽推铲，保留图稿中的标准工兵轮廓。', '#C79B49', 'wedge', 1,
    { }, { lightBar: true }, ['#725037', '#667077', '#43565D']],
  ['rust', '废土锈甲 · 拾铁者', '拾荒', '低矮宽底座、宽厚刃板、外补甲和双齿松土架。', '#8E613E', 'patch', 1,
    { trackLen: 2.64, trackV: 0.72, trackW: 0.57, trackH: 0.43, cabZ1: 1.35, hullLen: 2.24, hullW: 1.68, tailH: 0.49, bladeW: 2.06, bladeH: 0.62, boomAngle: 32, boomLen: 1.49, bucketScale: 1.09, bucketWidth: 0.74, teeth: 4, launchZ: 1.74 },
    { ripper: true, cage: true }, ['#594135', '#696762', '#475A54']],
  ['arctic', '极地破冰 · 白犀', '寒地', '宽雪履、抬高的破冰铲和大块封闭装甲。', '#C7CCC4', 'wedge', 1.03,
    { trackLen: 2.99, trackW: 0.61, trackV: 0.73, hullW: 1.67, cabD: 0.65, tailLen: 0.95, bladeW: 1.98, bladeH: 0.59, bladeLift: 0.16, bucketWidth: 0.69, teeth: 4, launchV: 0.35 },
    { lightBar: true }, ['#6F8588', '#65777D', '#4E707D']],
  ['stealth', '夜行幽灵 · 灰狐', '潜行', '压低车顶、收窄车身，把大型轮廓收拢到履带上。', '#4F5753', 'slat', 0.96,
    { trackLen: 2.86, trackH: 0.35, hullW: 1.34, cabV: 0.39, cabZ1: 1.31, tailH: 0.41, tailLen: 0.98, bladeW: 1.52, bladeH: 0.28, boomAngle: 27, boomLen: 1.55, stickAngle: -59, bucketScale: 0.86, bucketWidth: 0.51, launchZ: 1.62, launchV: 0.25 },
    { lightBar: true }, ['#786D51', '#414548', '#53666D']],
  ['lava', '熔岩重工 · 铸炉', '重工', '厚重后配重、双排气和钝齿重斗，整车重心偏后。', '#A85236', 'vent', 1.06,
    { trackLen: 2.74, trackH: 0.46, tailLen: 1.12, tailH: 0.70, cabZ1: 1.53, stickLen: 1.25, bucketScale: 1.17, bucketWidth: 0.81, teeth: 4, bladeH: 0.47, launchU: -0.93, launchZ: 1.96 },
    { dualPipe: true }, ['#553B33', '#554F4C', '#5E6662']],
  ['forest', '林场绿霸 · 长颈鹿', '林场', '高位驾驶舱配长动臂与窄斗，车尾不再叠推铲。', '#71804D', 'slat', 1.02,
    { trackLen: 2.97, trackH: 0.44, cabU: -0.13, cabZ0: 0.84, cabZ1: 1.83, cabD: 0.53, boomFootZ: 1.05, boomLen: 1.96, stickLen: 1.48, boomAngle: 43, stickAngle: -82, bucketWidth: 0.50, bucketScale: 0.85, teeth: 3, launchU: -0.91, launchZ: 1.94 },
    { dozer: false, cage: true, roofRack: true, ripper: true }, ['#544B34', '#555F4E', '#4B6561']],
  ['marine', '海岸蓝鲨 · 泥鳍', '沿岸', '最长的底盘、宽潮滩铲和侧向防撞板。', '#50788A', 'panel', 1.02,
    { trackLen: 3.12, trackV: 0.73, trackW: 0.55, hullLen: 2.43, hullW: 1.69, tailLen: 1.02, cabW: 0.89, bladeW: 2.02, bladeH: 0.45, bladeLift: 0.12, stickLen: 1.46, bucketWidth: 0.82, teeth: 6, launchV: 0.35 },
    { flag: true }, ['#775E44', '#465D65', '#4A6774']],
  ['gold', '黄金督军 · 王座', '重甲', '高肩装甲、深色斜甲面和宽车尾，保留黑金仪仗感。', '#BA9553', 'wedge', 1.06,
    { trackLen: 2.93, trackV: 0.69, trackH: 0.44, tailLen: 1.04, tailH: 0.66, cabD: 0.66, cabZ1: 1.62, bladeW: 1.94, bladeH: 0.58, boomAngle: 41, bucketScale: 1.07, launchV: 0.36, launchZ: 2.00 },
    { flag: true, lightBar: true, spikes: true }, ['#624A40', '#4B4741', '#594F45']],
  ['bio', '生化净化 · 隔离者', '净化', '机尾双罐、圆润封闭甲板和低装护铲，突出维护车比例。', '#B4BEAB', 'panel', 1,
    { trackLen: 2.74, hullLen: 2.31, tailLen: 1.04, tailH: 0.47, cabU: -0.06, cabD: 0.63, bladeW: 1.72, bladeH: 0.30, bucketWidth: 0.67, boomAngle: 36, launchU: -0.65, launchV: 0.36, launchZ: 1.88 },
    { tanks: true, lightBar: true }, ['#697757', '#61716A', '#3C6862']],
  ['punk', '废土朋克 · 刺獾', '改装', '短履带、外露护架和尖齿装甲；没有前推铲。', '#9B533F', 'patch', 0.97,
    { trackLen: 2.36, trackV: 0.69, trackH: 0.46, hullLen: 1.98, hullW: 1.57, tailLen: 0.78, tailH: 0.52, cabW: 0.66, cabZ1: 1.47, boomLen: 1.45, stickLen: 1.29, boomAngle: 43, bucketScale: 1.06, bucketWidth: 0.59, teeth: 3, launchZ: 1.79 },
    { dozer: false, dualPipe: true, cage: true, spikes: true }, ['#554335', '#555651', '#4C6660']]
];

function shade(hex, factor) {
  return '#' + hex.slice(1).match(/../g).map(pair => Math.min(255, Math.round(parseInt(pair, 16) * factor)).toString(16).padStart(2, '0')).join('');
}

// 朝白色混合提亮：保留色相与明暗关系，只整体抬亮度（避免直接乘系数导致高光溢出）
function lift(hex, amount) {
  return '#' + hex.slice(1).match(/../g).map(pair => {
    const v = parseInt(pair, 16);
    return Math.round(v + (255 - v) * amount).toString(16).padStart(2, '0');
  }).join('');
}

// 车身配色整体提亮量：车体最明显，履带/装甲次之，驾驶舱补一层避免糊成黑块
const LIFT = {
  body: 0.18, bodyTop: 0.10, bodyDark: 0.18, bodyTrim: 0.18, hood: 0.18,
  chassis: 0.14, track: 0.14, trackTop: 0.14, trackWear: 0.12, cab: 0.18, cabDark: 0.08,
  bucket: 0.14, bucketDark: 0.16, bucketLight: 0.08
};

const MODELS = DESIGNS.map(([id, name, tag, desc, accent, armorStyle, scale, geom, acc, [wear, plate, glass]], index) => {
  const palette = {
    body: accent, bodyTop: shade(accent, 1.13), bodyDark: shade(accent, 0.65), bodyTrim: shade(accent, 0.86),
    hood: shade(accent, 0.97), chassis: shade(plate, 0.76), chassisDark: shade(plate, 0.42),
    track: shade(plate, 0.54), trackTop: shade(plate, 0.66), trackWear: shade(plate, 0.90),
    cab: '#343B3C', cabDark: '#222629', glass: shade(glass, 1.34), glassHi: shade(glass, 2.05), glassDeep: shade(glass, 0.72),
    bucket: plate, bucketDark: shade(plate, 0.62), bucketLight: shade(plate, 1.39)
  };
  for (const key in LIFT) palette[key] = lift(palette[key], LIFT[key]);
  return {
    id, name, tag, desc, accent, armorStyle, scale, serial: String(index + 1).padStart(2, '0'),
    wear: lift(wear, 0.12),
    flagColor: id === 'marine' ? '#C28141' : '#373231',
    geom: { ...BASE_GEOM, ...geom }, acc: { ...NO_ACC, ...acc },
    palette
  };
});

const DEFAULT_MODEL_ID = 'classic';
const MODEL_MAP = new Map(MODELS.map(model => [model.id, model]));
const getModel = id => MODEL_MAP.get(id) || MODEL_MAP.get(DEFAULT_MODEL_ID);
const modelOf = ex => getModel(ex && (ex.modelId || ex.model));

module.exports = { MODELS, BASE_GEOM, DEFAULT_MODEL_ID, getModel, modelOf };
