/* 首页数字详情 → 按此训练专项：点击入口 / 真实明细 / 定向组卷
 * 运行：node tools/test_home_drill.js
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
  return {
    ev: e => vm.runInContext(e, ctx),
    el: id => document.getElementById(id)
  };
}

console.log('\n=== 1. 首页数字均可点开明细 ===');
const home = HTML.slice(HTML.indexOf('id="s-home"'), HTML.indexOf('id="s-shop"'));
const detailKeys = ['days', 'streak', 'learned', 'total', 'remain', 'pace', 'today',
  'plan', 'level', 'week', 'mastery', 'kid', 'junior'];
detailKeys.forEach(k => {
  ok(home.indexOf("openHomeDetail('" + k + "')") >= 0, '首页有 ' + k + ' 数字详情入口');
});
ok((home.match(/class="[^"]*num-tap/g) || []).length >= 12, '首页至少 12 处数字带可点标记');
ok(home.indexOf('id="cdTrainBtn"') >= 0 && home.indexOf("homeTrain('pace')") >= 0,
  '倒计时文案旁提供「按此训练」直达按钮');
ok(CSS.indexOf('.num-tap:hover') >= 0 && CSS.indexOf('.cd-cta') >= 0 && CSS.indexOf('.dt-rows') >= 0,
  '可点数字、训练按钮与详情弹层均有独立样式');
ok(APP.indexOf('function openHomeDetail') >= 0 && APP.indexOf('function homeTrain') >= 0 &&
  APP.indexOf('function startHomeDrill') >= 0 && APP.indexOf('function resetStudy(forceItems)') >= 0,
  '详情面板与定向组卷入口已落地在主逻辑');
ok(PROTO.indexOf('function openHomeDetail') >= 0 && PROTO.indexOf('class="cd-cta"') >= 0,
  '单文件构建产物已同步首页新逻辑');

console.log('\n=== 2. 今日任务三段也可点开明细 ===');
ok(APP.indexOf("data-detail=\\\"seg-new\\\"") >= 0 || APP.indexOf("data-detail='seg-new'") >= 0 ||
  APP.indexOf('data-detail="seg-new"') >= 0, '新学数字带详情标记');
ok(APP.indexOf("openHomeDetail(\\'seg-new\\')") >= 0 || APP.indexOf("openHomeDetail('seg-new')") >= 0,
  '新学段数字可打开明细');
const C = makeCtx();
C.ev("renderDailyCard()");
const segHtml = C.el('dpSeg').innerHTML;
ok(segHtml.indexOf('seg-new') >= 0 && segHtml.indexOf('seg-review') >= 0 && segHtml.indexOf('seg-consolidate') >= 0,
  '三段构成均渲染为可点区域');

console.log('\n=== 3. 明细来自真实 Store 数据 ===');
let sheet = (function () { C.ev("openHomeDetail('days')"); return C.el('sheet').innerHTML; })();
ok(sheet.indexOf('倒计时怎么算') >= 0 && sheet.indexOf('剩余天数') >= 0 && sheet.indexOf('按此训练') >= 0,
  '倒计时明细展示计算口径与训练按钮');
ok(sheet.indexOf('词还没学') < 0, '明细弹层不复用首页标签式假数据');
const pace = C.ev('homePaceData()');
ok(pace.total === C.ev('pgAll().length') && pace.learned === C.ev('Store.learnedCount()'),
  '每日节奏总量 / 已学数与真实词库一致');
ok(pace.perDay === (pace.days > 0 ? Math.max(1, Math.ceil(pace.remain / pace.days)) : pace.remain),
  '每日词量严格按 未学词 ÷ 剩余天数 向上取整');
sheet = (function () { C.ev("openHomeDetail('plan')"); return C.el('sheet').innerHTML; })();
ok(sheet.indexOf('新学 → 复习 → 巩固') >= 0 && sheet.indexOf('今日组卷') >= 0,
  '今日任务明细说明三段闭环来源');
sheet = (function () { C.ev("openHomeDetail('seg-new')"); return C.el('sheet').innerHTML; })();
ok(sheet.indexOf('新学段明细') >= 0 && sheet.indexOf('只练这') >= 0,
  '分段明细可直接只练这一段');
sheet = (function () { C.ev("openHomeDetail('mastery')"); return C.el('sheet').innerHTML; })();
ok(sheet.indexOf('牢固掌握') >= 0 && sheet.indexOf('高风险词') >= 0,
  '熟练度明细来自真实掌握度与 FSRS 风险预测');

console.log('\n=== 4. 按此训练直达组卷 ===');
const D = makeCtx();
const beforePerDay = D.ev('homePaceData().perDay');
D.ev("homeTrain('pace')");
ok(D.ev("studyMode") === 'daily', '按此训练进入今日任务训练模式');
ok(D.ev('dailyRoundItems.length') === beforePerDay, '训练词数等于每天需拿下的 ' + beforePerDay + ' 词');
ok(D.ev("Store.dailySessionStats().roundWords.length") === beforePerDay, 'FSRS 会话按定向词数登记');
ok(D.ev('dailyRoundItems.every(x=>x.stage==="new")'), '按此节奏只装未学词，不混入复习词');
const E = makeCtx();
const newCount = E.ev('getDailyPlan().counts.new');
E.ev("homeTrain('seg-new')");
ok(E.ev('dailyRoundItems.length') === newCount, '只练新学段：词数等于今日新学段词数');
ok(E.ev('dailyRoundItems.every(x=>x.stage==="new")'), '只练新学段：没有混入其他段');
const F = makeCtx();
F.ev("homeTrain('new')");
ok(F.ev("studyMode") === 'new', '「继续学新词」切到既有新词训练模式');
const G = makeCtx();
G.ev("homeTrain('due')");
ok(G.ev("studyMode") === 'due', '「复习到期词」切到既有待复习模式');
const H = makeCtx();
H.ev("homeTrain('weak')");
ok(H.ev("studyMode") === 'weak', '「练薄弱词」切到既有薄弱词模式');

console.log('\n结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
if (FAIL) process.exit(1);
