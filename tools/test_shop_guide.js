/* 资料商店导购专项：两档并列/推荐层级/附赠词表归属/按钮直达
 * 运行：node tools/test_shop_guide.js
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
    createElement(t) { return mk(t); }, addEventListener() {},
    body: mk('body'), documentElement: mk('html'), visibilityState: 'visible', readyState: 'complete'
  };
  const ctx = {
    console, document, Symbol, Date, Math, JSON, String, Number, Object, Array, Set, Map, RegExp,
    localStorage: { getItem(k) { return k in store ? store[k] : null; }, setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } },
    sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    URL: global.URL, location: { href: 'https://x.com/', origin: 'https://x.com', assign() {}, reload() {} },
    history: { replaceState() {} },
    setTimeout() { return 0; }, clearTimeout() {}, setInterval() { return 0; }, clearInterval() {},
    requestAnimationFrame() { return 0; }, Promise, parseInt, parseFloat, isFinite,
    alert() {}, confirm() { return true; }, print() {}
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx); vm.runInContext(script, ctx, { filename: 'index.html' });
  return { ev: e => vm.runInContext(e, ctx), el: id => document.getElementById(id) };
}

console.log('\n=== 1. 导购总览结构 ===');
const shop = HTML.slice(HTML.indexOf('id="s-shop"'), HTML.indexOf('id="s-me"'));
ok(shop.indexOf('class="shop-guide"') >= 0, '资料页顶部有导购总览模块');
ok(shop.indexOf('怎么选？') >= 0, '导购用用户视角文案「怎么选」');
ok((shop.match(/class="sg-row/g) || []).length === 2, '导购并列展示两档，不多不少');
ok(shop.indexOf('sg-best') >= 0 && shop.indexOf('sg-rec') >= 0 && shop.indexOf('推荐') >= 0, '全包档标记推荐');
ok(shop.indexOf('全包 · 最划算') >= 0 && shop.indexOf('¥9.9') >= 0, '全包档明确 ¥9.9 与最划算');
ok(shop.indexOf('单买资料') >= 0 && shop.indexOf('不含云端与分析') >= 0, '单买档明确 ¥2.9 且写清不含项');
ok(shop.indexOf('只想下载资料 → ¥2.9') >= 0 && shop.indexOf('要用云端进度和全部分析 → ¥9.9') >= 0, '导购脚注给出选择建议');
ok(CSS.indexOf('.sg-row.sg-best') >= 0 && CSS.indexOf('.shop-guide') >= 0, '导购总览有独立样式');

console.log('\n=== 2. 两档直达按钮 ===');
ok(shop.indexOf("onclick=\"openPay('all')\"") >= 0 && shop.indexOf('sg-best') < shop.indexOf('sg-row"'), '导购第一行直达全包档');
ok(shop.indexOf('id="shopBuyBtn"') >= 0 && /shopBuyBtn[^>]*onclick="openPay\('all'\)"/.test(shop), '全包卡主按钮直达全包支付');
ok(shop.indexOf('id="materialsBtn"') >= 0 && /materialsBtn[^>]*onclick="openPay\('materials'\)"/.test(shop), '资料包卡主按钮直达资料包支付');
ok(shop.indexOf('id="shopAllBtn"') >= 0 && /shopAllBtn[^>]*onclick="openFullPack\(\)"/.test(shop), '词库详情试读入口保留');

console.log('\n=== 3. 附赠词表归属全包 ===');
const fullCard = shop.slice(shop.indexOf('mcard-best'), shop.indexOf('mcard-lite'));
ok(fullCard.indexOf('附赠 688 词表') >= 0 || fullCard.indexOf('688 高频词表附赠') >= 0, '全包卡权益清单列出附赠 688 词表');
ok(shop.indexOf('附赠词表 · 全包内已含') >= 0, '词表分区标题标注全包内已含');
ok(shop.indexOf('<b>全包附赠</b>') >= 0, '词表卡价格位改为全包附赠，不再写含于 ¥2.9');
ok(shop.indexOf('含于 ¥2.9') < 0, '词表卡不再误导为资料包专属');
ok(shop.indexOf('全包直接含 · 资料包同享') >= 0, '词表卡写清真实门禁：全包含、资料包同享');

console.log('\n=== 4. 权益文案与门禁不被破坏 ===');
ok(shop.indexOf('资料包 + 云端账号 + 全部分析') >= 0, '保留测试约束的全包权益文案');
ok(shop.indexOf('四本资料包') >= 0 && /打包 ¥2\.9/.test(shop), '保留四本打包 ¥2.9 文案');
ok(APP.indexOf("function hfBookBuy(){ openPay('materials')") >= 0, '词表下单仍走资料包收款码（门禁未改）');
ok(APP.indexOf('hasMaterials') >= 0 && APP.indexOf('hasAll') >= 0, '两档权益 API 未改');
const A = makeCtx();
A.ev('Store.reset();Store.resetEnt();refreshEntitlementUI();');
ok(/开通全包 ¥9.9/.test(A.el('shopBuyBtn').textContent), '未解锁时全包按钮显示开通金额');
A.ev('Store.grantAll();refreshEntitlementUI();');
ok(/全包已生效/.test(A.el('shopBuyBtn').textContent) && A.el('shopBuyBtn').disabled === true, '全包态按钮禁用并显示已生效');

console.log('\n=== 5. 构建产物同步 ===');
ok(PROTO.indexOf('shop-guide') >= 0 && PROTO.indexOf('shopBuyBtn') >= 0, '单文件原型同步导购模块');
ok(PROTO.indexOf('附赠词表 · 全包内已含') >= 0, '单文件原型同步词表归属文案');

console.log('\n----------------------------------------');
console.log('结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
process.exit(FAIL ? 1 : 0);
