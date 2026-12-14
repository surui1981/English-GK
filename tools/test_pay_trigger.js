/* 本地断点付费触发专项：真实学习数据 / 三档断点 / 可关闭冷却 / 不锁基础数据
 * 运行：node tools/test_pay_trigger.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const HTML = read('app/index.html');
const APP = read('app/js/app.js');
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
    addEventListener() {}, appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, scrollTop: 0, focus() {}, click() {}
  };
}
function makeCtx() {
  const els = {}, store = {};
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
    navigator: {}, URL: global.URL,
    location: { href: 'https://x.com/', origin: 'https://x.com', assign() {}, reload() {} },
    history: { replaceState() {} },
    setTimeout() { return 0; }, clearTimeout() {}, setInterval() { return 0; }, clearInterval() {},
    requestAnimationFrame() { return 0; }, Promise, parseInt, parseFloat, isFinite,
    alert() {}, confirm() { return true; }, print() {}
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx); vm.runInContext(script, ctx, { filename: 'index.html' });
  return { ev: e => vm.runInContext(e, ctx), el: id => document.getElementById(id), store };
}
function setState(ctx, opts) {
  opts = opts || {};
  ctx.ev('Store.hasAll=function(){return ' + (!!opts.all) + '};' +
    'Store.hasMaterials=function(){return ' + (!!opts.materials) + '};' +
    'Store.learnedCount=function(){return ' + (opts.learned || 0) + '};' +
    'Store.reviewForecast=function(){return {atRisk:' + (opts.atRisk || 0) +
      ',dueToday:' + (opts.dueToday || 0) + ',weakWords:[],cards:0,dueTomorrow:0,solid:0,' +
      'solidPct:0,avgR:0,lapses:0,familyTotal:0,familySolid:0,familySolidPct:0};};' +
    'Store.stats=function(){return {streak:' + (opts.streak === undefined ? 3 : opts.streak) + '};};');
}

console.log('\n=== 1. 页面与源码接入 ===');
ok(HTML.indexOf('id="payTrigger"') >= 0, '首页有付费触发卡容器');
['PAY_TRIGGER_KEY', 'function payTriggerData', 'function renderPayTrigger', 'function dismissPayTrigger'].forEach(k => {
  ok(APP.indexOf(k) >= 0, '主逻辑包含 ' + k);
});
ok(APP.indexOf('3*86400000') >= 0, '关闭后冷却 3 天，不反复打扰');
ok(APP.indexOf('if(typeof renderPayTrigger===\'function\') renderPayTrigger();') >= 0,
  '统计刷新时自动更新触发卡');
ok(CSS.indexOf('.pay-trigger') >= 0 && CSS.indexOf('.pt-risk') >= 0 && CSS.indexOf('.pt-comeback') >= 0,
  '触发卡有独立样式');
ok(PROTO.indexOf('function payTriggerData') >= 0 && PROTO.indexOf('id="payTrigger"') >= 0,
  '构建产物已同步触发卡');

console.log('\n=== 2. 不打扰新用户与全包用户 ===');
const A = makeCtx();
setState(A, { learned: 5 });
A.ev('renderPayTrigger()');
ok(A.el('payTrigger').innerHTML === '', '新用户不显示付费触发卡');
setState(A, { learned: 60, all: true });
A.ev('renderPayTrigger()');
ok(A.el('payTrigger').innerHTML === '', '全包用户不再被引导付费');

console.log('\n=== 3. 三类本地断点 ===');
const B = makeCtx();
setState(B, { learned: 60, streak: 3, atRisk: 0, dueToday: 0 });
B.ev('renderPayTrigger()');
let h = B.el('payTrigger').innerHTML;
ok(h.indexOf('已学 60 词，目前只存在本机') >= 0 && h.indexOf('pt-local') >= 0, '本机断点：提示成果只存本机');
ok(h.indexOf("openPay('all')") >= 0 && h.indexOf('开通全包 ¥9.9') >= 0, '本机断点 CTA 直达全包');

setState(B, { learned: 60, streak: 3, atRisk: 7, dueToday: 2 });
B.ev('renderPayTrigger()');
h = B.el('payTrigger').innerHTML;
ok(h.indexOf('有 7 个词快忘了') >= 0 && h.indexOf('pt-risk') >= 0, '高危断点：使用真实 atRisk 数量');

setState(B, { learned: 60, streak: 0, atRisk: 0, dueToday: 4 });
B.ev('renderPayTrigger()');
h = B.el('payTrigger').innerHTML;
ok(h.indexOf('已经断更，4 个词在等复习') >= 0 && h.indexOf('pt-comeback') >= 0, '断更断点：使用真实 dueToday 数量');

setState(B, { learned: 60, streak: 3, atRisk: 0, dueToday: 0, materials: true });
B.ev('renderPayTrigger()');
h = B.el('payTrigger').innerHTML;
ok(h.indexOf("openPay('upgrade')") >= 0 && h.indexOf('补 ¥7 升级全包') >= 0, '资料包用户 CTA 走补差价升级');
ok(h.indexOf('基础数据永久免费') >= 0, '明确基础数据免费，不把免费内容锁进付费墙');

console.log('\n=== 4. 可关闭与冷却 ===');
B.ev('dismissPayTrigger()');
ok(B.el('payTrigger').innerHTML === '', '点关闭后立即隐藏');
const st = JSON.parse(B.store['shici_pay_trigger_v1']);
ok(!!st.at, '关闭时间已本地记录（3 天冷却）');
B.ev('renderPayTrigger()');
ok(B.el('payTrigger').innerHTML === '', '冷却期内不再弹出');
B.ev("localStorage.setItem('shici_pay_trigger_v1',JSON.stringify({at:Date.now()-4*86400000}))");
B.ev('renderPayTrigger()');
ok(B.el('payTrigger').innerHTML.indexOf('pay-trigger') >= 0, '冷却期满后按当前状态重新出现');

console.log('\n结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
if (FAIL) process.exit(1);
