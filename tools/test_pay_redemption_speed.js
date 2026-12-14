/* 支付核销提速专项：订单备注 / 复制 / 粘贴识别 / 待开通 / 服务端权威发放守卫
 * 运行：node tools/test_pay_redemption_speed.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const HTML = read('app/index.html');
const APP = read('app/js/app.js');
const BOOT = read('app/js/boot.js');
const ADMIN = read('app/admin/index.html');
const CSS = read('app/styles.css');
const PROTO = read('prototype/index.html');
const script = PROTO.match(/<script>([\s\S]*?)<\/script>/)[1];

let PASS = 0, FAIL = 0;
function ok(cond, msg) {
  if (cond) { PASS++; console.log('  PASS  ' + msg); }
  else { FAIL++; console.log('  FAIL  ' + msg); }
}
function mk(id) {
  return {
    id, _html: '', _text: '', dataset: {}, style: {},
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    get innerHTML() { return this._html; }, set innerHTML(v) { this._html = String(v); },
    get textContent() { return this._text; }, set textContent(v) { this._text = String(v); },
    addEventListener() {}, appendChild() {}, removeChild() {}, select() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    scrollTop: 0, focus() {}, click() {}
  };
}
function makeCtx() {
  const els = {}, store = {}, copied = [];
  const document = {
    getElementById(id) { return els[id] || (els[id] = mk(id)); },
    querySelector() { return mk('q'); }, querySelectorAll() { return []; },
    createElement(t) { return mk(t); }, addEventListener() {}, execCommand() { return true; },
    body: mk('body'), documentElement: mk('html'), visibilityState: 'visible', readyState: 'complete'
  };
  const ctx = {
    console, document, Symbol, Date, Math, JSON, String, Number, Object, Array, Set, Map, RegExp,
    localStorage: { getItem(k) { return k in store ? store[k] : null; }, setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } },
    sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    navigator: { clipboard: { writeText(t) { copied.push(String(t)); return Promise.resolve(); } } },
    URL: global.URL, location: { href: 'https://x.com/', origin: 'https://x.com', assign() {}, reload() {} },
    history: { replaceState() {} },
    setTimeout() { return 0; }, clearTimeout() {}, setInterval() { return 0; }, clearInterval() {},
    requestAnimationFrame() { return 0; }, Promise, parseInt, parseFloat, isFinite,
    alert() {}, confirm() { return true; }, print() {}
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx); vm.runInContext(script, ctx, { filename: 'index.html' });
  /* boot.js 会装登录门禁；专项测试统一按已登录处理，避免 openPay 被拦截 */
  ctx.CloudStore = Object.assign({}, ctx.CloudStore || {}, {
    getSession: function () { return { user: { id: 'u1' } }; }
  });
  return { ctx, ev: e => vm.runInContext(e, ctx), el: id => document.getElementById(id), copied, store };
}

console.log('\n=== 1. 页面与源码接入 ===');
ok(HTML.indexOf('id="redeemPending"') >= 0, '我的页有待开通状态容器');
ok(HTML.indexOf('整句粘贴可自动识别') >= 0, '兑换卡提示整句粘贴可识别');
['PENDING_ORDER_KEY', 'function makePayOrderNo', 'function normalizeRedeemCode',
  'function renderPendingOrder', 'function copyPayOrder', 'function clearPendingOrder'].forEach(k => {
  ok(APP.indexOf(k) >= 0, '主逻辑包含 ' + k);
});
ok(BOOT.indexOf('normalizeRedeemCode(raw)') >= 0, '兑换按钮使用粘贴识别');
ok(BOOT.indexOf("addEventListener('input'") >= 0 && BOOT.indexOf('redeemInput') >= 0,
  '兑换输入框有自动规范化监听');
ok(BOOT.indexOf('clearPendingOrder(tier)') >= 0, '兑换成功后清除待开通状态');
ok(ADMIN.indexOf('copyGeneratedCodes') >= 0 && ADMIN.indexOf('复制全部兑换码') >= 0,
  '后台支持一键复制批量兑换码');
ok(CSS.indexOf('.pay-order') >= 0 && CSS.indexOf('.pending-card') >= 0,
  '订单备注与待开通卡片有样式');
ok(PROTO.indexOf('function normalizeRedeemCode') >= 0 && PROTO.indexOf('payOrderNo') >= 0,
  '构建产物已同步核销提速逻辑');

console.log('\n=== 2. 服务端权威发放未被绕过 ===');
const confirmBlock = (APP.match(/function confirmPay\(\)\{[\s\S]{0,500}?\n\}/) || [''])[0];
ok(confirmBlock.indexOf('grantAll') < 0 && confirmBlock.indexOf('grantMaterials') < 0 &&
  confirmBlock.indexOf('applyFullEntitlement') < 0, 'confirmPay 不直接发放任何权益');
ok(confirmBlock.indexOf('window.__openRedeem') >= 0, 'confirmPay 只引导到兑换码核销');
ok(APP.indexOf("redeemCode: redeemCode") >= 0 || APP.indexOf('CloudStore.redeemCode') >= 0 ||
  APP.indexOf('redeem_code') >= 0, '权益仍由 redeem_code RPC 发放');

console.log('\n=== 3. 订单备注生成与复制 ===');
const A = makeCtx();
A.ev("payPlan='materials';gotoQR()");
const no = A.ev('payOrderNo');
ok(/^SC-\d{6}-[A-Z0-9]{4}-MAT$/.test(no), '资料包订单备注格式正确：' + no);
const p = A.ev('loadPendingOrder()');
ok(p && p.no === no && p.plan === 'materials' && p.status === 'awaiting_code', '本地待开通记录已生成');
const sheet = A.el('sheet').innerHTML;
ok(sheet.indexOf('转账备注') >= 0 && sheet.indexOf(no) >= 0 && sheet.indexOf('复制备注') >= 0,
  '收款码页展示订单备注和复制按钮');
const copiedBefore = A.copied.length;
A.ev("copyPayOrder(document.getElementById('btnCopyPayOrder'))");
ok(A.copied.length === copiedBefore + 1 && A.copied[A.copied.length - 1] === no, '一键复制写入订单备注');
ok(A.ev("document.getElementById('btnCopyPayOrder').textContent") === '已复制', '复制后按钮给出反馈');

console.log('\n=== 4. 已付款待码状态 ===');
let openRedeemCalls = 0;
A.ctx.__openRedeem = function () { openRedeemCalls++; };
A.ev('Store.grantAll=function(){throw new Error("forbidden")};Store.grantMaterials=function(){throw new Error("forbidden")}');
A.ev('confirmPay()');
ok(openRedeemCalls === 1, '点已付款后进入兑换入口');
const p2 = A.ev('loadPendingOrder()');
ok(p2 && p2.status === 'paid_await_code' && !!p2.paidAt, '待开通状态标记为已付款待码');
const pendingHtml = A.el('redeemPending').innerHTML;
ok(pendingHtml.indexOf('待开通 · 资料包 ¥2.9') >= 0 && pendingHtml.indexOf(no) >= 0,
  '我的页显示待开通卡片与订单号');
ok(pendingHtml.indexOf('整句粘贴') >= 0 && pendingHtml.indexOf('去粘贴兑换码') >= 0,
  '待开通卡片引导粘贴兑换码');

console.log('\n=== 5. 粘贴自动识别 ===');
ok(A.ev("normalizeRedeemCode('兑换码：sc 2026 test1234，请查收')") === 'SC-2026-TEST1234',
  '整句与小写空格可识别为规范兑换码');
ok(A.ev("normalizeRedeemCode('SC-2026-ABCD1234')") === 'SC-2026-ABCD1234', '标准兑换码保持不变');
ok(A.ev("normalizeRedeemCode('随便一段文本')") === '', '非兑换码文本不会被误识别');
A.ev("clearPendingOrder('all')");
ok(!!A.ev('loadPendingOrder()'), '不同档位的兑换成功不会误清待开通状态');
A.ev("clearPendingOrder('materials')");
ok(!A.ev('loadPendingOrder()') && A.el('redeemPending').innerHTML === '', '同档位兑换成功后清除待开通状态');

console.log('\n=== 6. 已购资料包补差价升级 ===');
ok(APP.indexOf("payPlan==='upgrade'") >= 0 && APP.indexOf("'7.00'") >= 0 &&
  APP.indexOf('补 ¥7 升级全包') >= 0, '存在 ¥7 补差价升级通道');
ok(APP.indexOf("plan==='upgrade'?'UPG'") >= 0, '升级订单备注使用 UPG 标识');
ok(APP.indexOf("p.plan==='upgrade'") >= 0, '全包兑换成功可清除升级待开通状态');
const B = makeCtx();
B.ev('Store.hasMaterials=function(){return true;};Store.hasAll=function(){return false;};refreshEntitlementUI()');
ok(B.ev("document.getElementById('upgradeBtn').textContent") === '补 ¥7 升级', '资料包用户的升级按钮显示补差价');
ok(B.ev("document.getElementById('shopBuyBtn').textContent") === '补 ¥7 升级全包', '商店主按钮切换为补差价升级');
B.ev("openPay('upgrade')");
ok(B.ev('payPlan') === 'upgrade' && B.ev('payAmount()') === '7.00', '升级通道金额为 ¥7');
ok(B.el('sheet').innerHTML.indexOf('已购资料与 688 词表不重复收费') >= 0,
  '升级页明确资料不重复收费');
B.ev('gotoQR()');
ok(/^SC-\d{6}-[A-Z0-9]{4}-UPG$/.test(B.ev('payOrderNo')), '升级订单备注格式为 UPG');
ok(B.ev('loadPendingOrder()').plan === 'upgrade', '升级待开通记录按 upgrade 保存');
ok(B.el('sheet').innerHTML.indexOf('¥7.00') >= 0, '收款码页展示升级金额 ¥7.00');
B.ev("clearPendingOrder('all')");
ok(!B.ev('loadPendingOrder()'), '全包兑换码可清除 UPG 待开通卡');
const C = makeCtx();
C.ev("openPay('upgrade')");
ok(C.ev('payPlan') === 'all', '未购资料包时 upgrade 自动回退到 ¥9.9 全包');

console.log('\n结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
if (FAIL) process.exit(1);
