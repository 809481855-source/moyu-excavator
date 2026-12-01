'use strict';

const { CONFIG } = require('../engine/config.js');
const { modelOf } = require('./excavatorModels.js');

const DEG = Math.PI / 180;
const ARM_V = 0;
const TOOTH_U = 0.87;
const ACTIONS = {
  dig: { duration: 0.6, cooldown: 0.8, contact: 0.30, hold: 0.39, angle: -51 },
  attack: { duration: 0.4, cooldown: 0.6, contact: 0.46, hold: 0.56, angle: -32 }
};

function vehicleScale(model) { return 1.28 * (model.scale || 1); }

function projectVehicle(r, x, y, rotation, scale, u, v, z) {
  return r.localPoint(x, y, rotation, u * scale, v * scale, z * scale);
}

function toWorld(ex, u, v, z, scale = vehicleScale(modelOf(ex))) {
  const cos = Math.cos(ex.rotation), sin = Math.sin(ex.rotation);
  return { x: ex.x + (u * cos - v * sin) * scale, y: ex.y + (u * sin + v * cos) * scale, z: z * scale };
}

function bucketSize(ex, model = modelOf(ex)) {
  return model.geom.bucketScale * (0.78 + ((ex.upgrades && ex.upgrades.bucket) || 0) * 0.07);
}

function contactPose(geom, bucketAngle, reach, height, size, bob) {
  const dx = reach - Math.cos(bucketAngle) * TOOTH_U * size - geom.boomFootU;
  const dz = height - Math.sin(bucketAngle) * TOOTH_U * size - geom.boomFootZ - bob;
  const distance = Math.hypot(dx, dz);
  const cosElbow = (distance ** 2 - geom.boomLen ** 2 - geom.stickLen ** 2) / (2 * geom.boomLen * geom.stickLen);
  const bend = -Math.acos(Math.max(-1, Math.min(1, cosElbow)));
  const boom = Math.atan2(dz, dx) - Math.atan2(geom.stickLen * Math.sin(bend), geom.boomLen + geom.stickLen * Math.cos(bend));
  return [boom, boom + bend, bucketAngle];
}

function blendPose(start, end, amount) {
  const t = Math.max(0, Math.min(1, amount));
  const ease = t * t * (3 - 2 * t);
  return start.map((angle, index) => angle + (end[index] - angle) * ease);
}

function armPose(ex, model = modelOf(ex)) {
  const geom = model.geom;
  const bob = (ex.bodyBob || 0) * 0.004;
  const curl = ex.bucketRotation || 0;
  let idle = [(geom.boomAngle + curl * 4 + (ex.boomExtra || 0)) * DEG,
    (geom.stickAngle - curl * 7 + (ex.stickExtra || 0)) * DEG, (-111 - curl * 42) * DEG];
  const size = bucketSize(ex, model);
  const idleToeU = geom.boomFootU + Math.cos(idle[0]) * geom.boomLen + Math.cos(idle[1]) * geom.stickLen + Math.cos(idle[2]) * TOOTH_U * size;
  const idleToeZ = geom.boomFootZ + Math.sin(idle[0]) * geom.boomLen + Math.sin(idle[1]) * geom.stickLen + Math.sin(idle[2]) * TOOTH_U * size + bob;
  const clearance = model.acc.dozer ? Math.max(0.24, geom.bladeLift + geom.bladeH * 0.4) : 0.19;
  const minReach = model.acc.dozer ? geom.trackLen * 0.5 + 0.79 : 0;
  if (idleToeZ < clearance || idleToeU < minReach) {
    idle = contactPose(geom, idle[2], Math.max(idleToeU, minReach), Math.max(idleToeZ, clearance), size, bob);
  }
  const kind = ex.toolAction && ex.toolAction.kind;
  const preset = ACTIONS[kind];
  let angles = idle;
  if (preset) {
    const t = ex.toolAction.elapsed / preset.duration;
    const reach = CONFIG.EXCAVATOR.DIG_RANGE / vehicleScale(model);
    const attack = kind === 'attack';
    const impactHeight = attack ? 0.34 : 0.015;
    const contact = contactPose(geom, preset.angle * DEG, reach, impactHeight, size, bob);
    const followTime = attack ? 0.76 : 0.79;
    if (attack && t < 0.21) {
      const windup = [idle[0] + 0.19, idle[1] - 0.28, idle[2] - 0.33];
      angles = blendPose(idle, windup, t / 0.21);
    } else if (t < preset.contact) {
      const start = attack ? [idle[0] + 0.19, idle[1] - 0.28, idle[2] - 0.33] : idle;
      angles = blendPose(start, contact, (t - (attack ? 0.21 : 0)) / (preset.contact - (attack ? 0.21 : 0)));
    } else if (t <= preset.hold) {
      angles = contact;
    } else {
      const follow = contactPose(geom, (attack ? -115 : -164) * DEG, reach * (attack ? 0.87 : 0.64), attack ? 0.52 : 0.90, size, bob);
      angles = t < followTime ? blendPose(contact, follow, (t - preset.hold) / (followTime - preset.hold))
        : blendPose(follow, idle, (t - followTime) / (1 - followTime));
    }
  }
  const [boom, stick, bucket] = angles;
  const boomTip = [geom.boomFootU + Math.cos(boom) * geom.boomLen, geom.boomFootZ + Math.sin(boom) * geom.boomLen];
  const stickTip = [boomTip[0] + Math.cos(stick) * geom.stickLen, boomTip[1] + Math.sin(stick) * geom.stickLen];
  return { boom, stick, bucket, boomTip, stickTip, tooth: [stickTip[0] + Math.cos(bucket) * TOOTH_U * size,
    ARM_V, stickTip[1] + Math.sin(bucket) * TOOTH_U * size + bob] };
}

function launcherPoint(model, index, along, across = 0, up = 0) {
  const { launchU, launchV, launchZ } = model.geom;
  const pitch = 27 * DEG;
  return [launchU + along * Math.cos(pitch) - up * Math.sin(pitch),
    (index % 2 ? launchV : -launchV) + across,
    launchZ + (index > 1 ? 0.24 : 0) + along * Math.sin(pitch) + up * Math.cos(pitch)];
}

function gunPoint(model, side, aim, along, across, up) {
  const { gunU, gunV, gunZ } = model.geom;
  const cos = Math.cos(aim), sin = Math.sin(aim);
  return [gunU + along * cos - across * sin, (side ? gunV : -gunV) + along * sin + across * cos, gunZ + up];
}

module.exports = { ACTIONS, ARM_V, vehicleScale, projectVehicle, toWorld, bucketSize, armPose, launcherPoint, gunPoint };
