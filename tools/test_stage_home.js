/* 学段首页布局专项验证：布局表 / 真实重排 / 显隐 / 配色令牌 / 阶段专属卡片
 * 运行：node tools/test_stage_home.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const script = read('prototype/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
const HTML = read('app/index.html');
const BOOT = read('app/js/boot.js');
const STAGE = read('app/js/stage.js');
const APP = read('app/js/app.js');
const CSS = read('app/styles.css');

let PASS = 0, FAIL = 0;
function ok(cond, msg) {
  if (cond) { PASS++; console.log('  PASS  ' + msg); }
  else { FAIL++; console.log('  FAIL  ' + msg); }
}

/* ---------- 极简 DOM：够真到能验证 appendChild 重排 ---------- */
function mkd(id, attrs) {
  const n = {
    id: id || '', attrs: Object.assign({}, attrs || {}), style: {}, _html: '', _text: '',
    children: [], parentNode: null, dataset: {},
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = String(v); },
    get textContent() { return this._text; },
    set textContent(v) { this._text = String(v); },
    getAttribute(k) { return this.attrs[k] != null ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = v; },
    appendChild(c) {
      if (c.parentNode && c.parentNode.children) {
        const i = c.parentNode.children.indexOf(c);
        if (i >= 0) c.parentNode.children.splice(i, 1);
      }
      c.parentNode = n; n.children.push(c); return c;
    },
    querySelectorAll(sel) {
      if (sel === '[data-only]') return n.children.filter(c => c.attrs['data-only']);
      return [];
    },
    addEventListener() {}, scrollTop: 0, focus() {}, click() {}
  };
  return n;
}

function makeDom() {
  const els = {};
  const ptop = mkd('ptop');
  ['homeStageLine', 'homePrimaryHero', 'homeJuniorHero', 'homeCountdown', 'forgetAlert',
    'homeToday', 'homeGrowth', 'homeBooks', 'homeEffect', 'homeRec', 'homeLegal'].forEach(id => {
    const attrs = {};
    if (id === 'homePrimaryHero' || id === 'homeBooks') attrs['data-only'] = 'primary';
    if (id === 'homeJuniorHero') attrs['data-only'] = 'junior';
    const n = mkd(id, attrs);
    els[id] = n; ptop.appendChild(n);
  });
  const document = {
    getElementById(id) { return els[id] || (els[id] = mkd(id)); },
    querySelector(sel) {
      if (sel === '#s-home .ptop') return ptop;
      return mkd('q');
    },
    querySelectorAll() { return []; },
    createElement(t) { return mkd(t); },
    addEventListener() {},
    body: mkd('body'), documentElement: mkd('html'),
    visibilityState: 'visible', readyState: 'complete'
  };
  return { els, ptop, document };
}

function makeCtx(seed) {
  const dom = makeDom();
  const store = Object.assign({}, seed || {});
  const ctx = {
    console, document: dom.document, Symbol, Date,
    localStorage: {
      getItem(k) { return k in store ? store[k] : null; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; }
    },
    sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    URL: global.URL, location: { href: 'https://x.com/', origin: 'https://x.com', assign() {}, reload() {} },
    history: { replaceState() {} },
    setTimeout() { return 0; }, clearTimeout() {}, setInterval() { return 0; }, clearInterval() {},
    requestAnimationFrame() { return 0; },
    Promise, parseInt, parseFloat, isFinite, alert() {}, confirm() { return true; }, print() {}
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx); vm.runInContext(script, ctx, { filename: 'index.html' });
  return { ctx, dom, ev: e => vm.runInContext(e, ctx), el: id => dom.document.getElementById(id), store };
}
const ids = box => box.children.map(c => c.id);

console.log('\n=== 1. 首页结构与「我的」入口 ===');
const homeBlock = HTML.slice(HTML.indexOf('id="s-home"'), HTML.indexOf('id="s-study"'));
const meBlock = HTML.slice(HTML.indexOf('id="s-me"'));
ok(homeBlock.indexOf('id="homeStageLine"') >= 0, '首页顶部有当前学段标识条');
ok(homeBlock.indexOf('id="hsCount"') >= 0 && homeBlock.indexOf('id="hsGo"') >= 0, '标识条含当前词量与一键切换入口');
ok(homeBlock.indexOf('id="homePrimaryHero"') >= 0 && homeBlock.indexOf('data-only="primary"') >= 0, '首页含小学专属首屏卡');
ok(homeBlock.indexOf('id="homeJuniorHero"') >= 0 && homeBlock.indexOf('data-only="junior"') >= 0, '首页含初中专属首屏卡');
ok(homeBlock.indexOf('id="homeBooks"') >= 0, '首页含小学课本进度模块');
ok(homeBlock.indexOf('id="homeCountdown"') >= 0 && homeBlock.indexOf('class="countdown hmod"') >= 0, '倒计时卡可被布局表定位');
['homeToday', 'homeGrowth', 'homeEffect', 'homeRec'].forEach(id => {
  ok(homeBlock.indexOf('id="' + id + '"') >= 0, '首页模块 ' + id + ' 已命名，可参与重排');
});
ok(homeBlock.indexOf('id="stageSwitch"') < 0, '学段切换条仍只在资料页，未回退到首页');
ok(meBlock.indexOf('id="stageCards"') >= 0 && meBlock.indexOf('id="stagePickHint"') >= 0, '「我的」页新增学习阶段选择区');
ok(STAGE.indexOf('var HOME_ORDER') >= 0 && STAGE.indexOf('function homeOrder') >= 0, 'Stage 提供学段布局表');
ok(BOOT.indexOf('function applyHomeLayout') >= 0 && BOOT.indexOf('function renderStageHome') >= 0, 'boot 负责重排与阶段卡片渲染');
ok(APP.indexOf('renderStageHome()') >= 0, '首页刷新会同步刷新阶段卡片');

console.log('\n=== 2. 三套配色令牌 ===');
function tokens(stage) {
  const m = CSS.match(new RegExp('html\\[data-stage="' + stage + '"\\]\\{([\\s\\S]*?)\\}'));
  const out = {};
  if (m) m[1].replace(/--([a-z0-9-]+)\s*:\s*([^;]+);/g, (_, k, v) => { out[k] = v.trim(); });
  return out;
}
const G = tokens('gaokao'), J = tokens('junior'), P = tokens('primary');
ok(Object.keys(G).length >= 8 && Object.keys(J).length >= 8 && Object.keys(P).length >= 8, '三个学段各有一套完整配色令牌');
ok(new Set([G.accent, J.accent, P.accent]).size === 3, '三学段强调色互不相同（不是同一套色）');
ok(/^(#|rgb)/.test(G.accent) && /^(#|rgb)/.test(J.accent) && /^(#|rgb)/.test(P.accent), '强调色均为具体色值');
ok(G['stage-hero-1'] !== P['stage-hero-1'], '首屏深色底随学段变化');
ok(CSS.indexOf('.hero-kid') >= 0 && CSS.indexOf('.hero-jun') >= 0 && CSS.indexOf('.book-prog') >= 0, '阶段专属卡片样式齐备');
ok(CSS.indexOf('.stage-card[data-stage="primary"]') >= 0, '阶段选择卡按学段区分图标色');
ok(CSS.indexOf('html[data-stage="primary"] .card') >= 0, '小学学段有整体圆角/暖色微调');
ok(CSS.indexOf('.pl-check.on{background:var(--accent-deep)') >= 0, '打卡勾选色随学段主题变化');
ok(CSS.indexOf('.heat i.l1{background:var(--accent-tint)}') >= 0, '热力图低阶色随学段主题变化');
ok(CSS.indexOf('.mcard{background:linear-gradient(150deg,#fff 0%,var(--accent-tint) 100%)') >= 0, '商品卡浅色底随学段主题变化');

console.log('\n=== 3. 布局表差异 ===');
const C = makeCtx();
const orderG = C.ev('Stage.homeOrder("gaokao")');
const orderJ = C.ev('Stage.homeOrder("junior")');
const orderP = C.ev('Stage.homeOrder("primary")');
ok(orderG[0] === 'homeCountdown', '高考首屏是倒计时（紧迫感优先）');
ok(orderJ[0] === 'homeJuniorHero', '初中首屏是课本同步卡');
ok(orderJ.indexOf('homeCountdown') > orderJ.indexOf('homeToday'), '初中把倒计时降到今日任务之后');
ok(orderP[0] === 'homePrimaryHero', '小学首屏是星星卡');
ok(orderP.indexOf('homeCountdown') < 0, '小学不出现倒计时（避免施压）');
ok(orderP.indexOf('homeBooks') > 0, '小学在今日任务之后接课本进度');
ok(JSON.stringify(orderG) !== JSON.stringify(orderJ) && JSON.stringify(orderJ) !== JSON.stringify(orderP), '三套模块顺序互不相同');
ok(C.ev('Stage.layoutMeta("primary").chip') === '小学' && C.ev('Stage.layoutMeta("junior").text').indexOf('同步') >= 0, '标识条文案按学段给出');
ok(C.ev('window.__stage.layout') !== undefined && C.ev('typeof window.__stage.pickers') === 'function', 'boot 暴露布局与阶段卡渲染钩子');

console.log('\n=== 4. 真实重排与显隐 ===');
const D = makeCtx();
/* 隐藏模块会按布局规则沉到末尾；版权行最后再压底。
 * 因此这里只看布局表列出的可见模块顺序，并单独校验版权行确实是末位。 */
const listedOrder = (ctx, order) => {
  const set = new Set(order);
  return ids(ctx.dom.ptop).filter(id => set.has(id));
};
const legalLast = ctx => ids(ctx.dom.ptop).slice(-1)[0] === 'homeLegal';
const before = ids(D.dom.ptop);
ok(before[0] === 'homeStageLine', '初始顺序：学段标识条在最前');
D.ev("Stage.select('junior')");
D.ev('window.__stage.layout()');
const jOrder = ids(D.dom.ptop);
ok(jOrder[0] === 'homeStageLine', '重排不影响标识条位置');
ok(listedOrder(D, orderJ).join(',') === orderJ.join(',') && legalLast(D),
  '初中首页可见顺序等于布局表且版权行沉底');
ok(D.el('homeJuniorHero').style.display === '', '初中显示单元同步卡');
ok(D.el('homePrimaryHero').style.display === 'none', '初中隐藏小学星星卡');
ok(D.el('homeBooks').style.display === 'none', '初中隐藏课本进度');
ok(D.el('hsChip').textContent === '初中', '标识条切为初中');
ok(D.el('hsCount').textContent.indexOf('1410 词') >= 0, '初中标识条显示当前词量');
ok(D.ev('document.documentElement.getAttribute("data-stage")') === 'junior', '<html data-stage> 切为初中');

D.ev("Stage.select('primary')");
D.ev('window.__stage.layout()');
const pOrder = ids(D.dom.ptop);
ok(listedOrder(D, orderP).join(',') === orderP.join(',') && legalLast(D),
  '小学首页可见顺序等于布局表且版权行沉底');
ok(D.el('homeCountdown').style.display === 'none', '小学把倒计时整块隐藏');
ok(D.el('homePrimaryHero').style.display === '' && D.el('homeBooks').style.display === '', '小学显示星星卡与课本进度');
ok(D.ev('document.documentElement.getAttribute("data-stage")') === 'primary', '<html data-stage> 切为小学');
ok(D.el('hsText').textContent.indexOf('启蒙') >= 0, '小学标识文案为启蒙模式');
ok(D.el('hsCount').textContent.indexOf('掌握 1011 / 了解 215') >= 0, '小学标识条显示掌握/了解分层');

D.ev("Stage.select('gaokao')");
D.ev('window.__stage.layout()');
ok(listedOrder(D, orderG).join(',') === orderG.join(',') && legalLast(D),
  '切回高考恢复默认顺序且版权行沉底');
ok(D.el('homeCountdown').style.display === '' && D.el('homePrimaryHero').style.display === 'none', '高考恢复倒计时并隐藏小学卡');

console.log('\n=== 5. 「我的」页阶段选择卡 ===');
D.ev('window.__stage.pickers()');
const cards = D.el('stageCards').innerHTML;
ok((cards.match(/class="stage-card/g) || []).length === 3, '渲染三张学段卡');
ok(cards.indexOf('高考英语') >= 0 && cards.indexOf('初中英语') >= 0 && cards.indexOf('小学英语') >= 0, '三张卡都有学段名');
ok(/class="stage-card on" data-stage="gaokao"/.test(cards), '当前学段卡片高亮');
ok(cards.indexOf("Stage.switchTo('primary')") >= 0, '切卡直接调用 Stage.switchTo');
ok(cards.indexOf('1226') >= 0, '小学卡展示真实词量（1226）');
ok(D.el('stagePickHint').textContent.indexOf('高考') >= 0, '提示行显示当前阶段');
D.ev("Stage.select('primary')");
D.ev('window.__stage.pickers()');
ok(D.el('stageCards').innerHTML.indexOf('data-stage="primary"') >= 0 &&
  /class="stage-card on" data-stage="primary"/.test(D.el('stageCards').innerHTML), '切换后小学卡变为高亮');

console.log('\n=== 6. 阶段专属首屏内容 ===');
D.ev('window.__stage.home()');
const stars = D.el('hkStars').innerHTML;
ok((stars.match(/★/g) || []).length === 10, '小学星星卡渲染 10 颗星');
ok(D.el('hkTitle').textContent.length > 0, '小学星星卡有鼓励语');
ok(D.el('bpList').innerHTML.indexOf('三上') >= 0 && D.el('bpList').innerHTML.indexOf('六下') >= 0, '课本进度覆盖三上到六下八册');
ok(D.el('bpTotal').textContent.indexOf('三起 8 册') >= 0, '课本进度标题标注版本与册数');
/* 造真实已学记录：把三上第一个词标为已学，进度应按册推进 */
D.ev('Store.hydrate({learnedAt:{"i":' + Date.now() + '}}, null)');
D.ev('window.__stage.home()');
ok(D.el('hkDone').textContent === '1', '今日新学词数来自真实学习记录');
ok((D.el('hkStars').innerHTML.match(/span class="on"/g) || []).length === 1, '星星点亮数随进度变化');
ok(/<span class="bk">三上<\/span>/.test(D.el('bpList').innerHTML), '课本进度按册渲染行');
ok(D.el('bpTotal').textContent.indexOf('已学 1 /') >= 0, '课本进度累计已学词数正确');

D.ev("Stage.select('junior')");
D.ev('window.__stage.home()');
ok(/年级.*第 \d+ 单元/.test(D.el('hjUnit').textContent), '初中卡显示当前单元（册次 · 单元 · 主题）');
ok(/\d+ \/ \d+ 词/.test(D.el('hjLearned').textContent), '初中卡显示单元内已学/总数');
D.ev("Stage.select('gaokao')");
const gaokaoHome = D.ev('(function(){try{window.__stage.home();return "ok";}catch(e){return e.message;}})()');
ok(gaokaoHome === 'ok', '高考阶段调用阶段卡片渲染不抛错');

console.log('\n----------------------------------------');
console.log('结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
process.exit(FAIL ? 1 : 0);
