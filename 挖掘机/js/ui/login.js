// ============================================================
// 登录界面 / 开始界面 / 账号管理
// ------------------------------------------------------------
// 流程：登录界面 →（账号功能按钮：账号管理 / 新建账号）→ 开始界面 → 游戏
// 账号数据保存在本机；游戏存档按账号独立；
// 开发者模式数据（荒野摆放 / 营地布局）所有账号共用同一份。
// 实现按功能拆分到 login/ 目录
// ============================================================

class LoginFlow {}

require('./login/flow.js').install(LoginFlow);
require('./login/art.js').install(LoginFlow);
require('./login/screens.js').install(LoginFlow);

module.exports = { install(Target) {
  const src = LoginFlow.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
