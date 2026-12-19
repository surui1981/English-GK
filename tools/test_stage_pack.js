/* 多学段资料包专项验证：manifest / w 主键 / Stage 适配 / 启动页切换 / 进度隔离
 * 运行：node tools/test_stage_pack.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

/* 被测代码直接取 app/js/*.js 源码，按 index.html 的加载顺序拼接。
 * 不读 prototype/index.html：那是构建产物，改了 app/ 忘记重建时，
 * 测试会静默跑在旧代码上并给出「通过」，正是本文最容易踩的坑。 */
const HTML = read('app/index.html');
const SCRIPTS = Array.from(HTML.matchAll(/<script src="js\/([^"]+\.js)"><\/script>/g)).map(m => m[1]);
if (!SCRIPTS.length) throw new Error('未从 app/index.html 解析到脚本加载顺序');
/* 词条数据已按学段拆到 js/data/pack-<stage>.js（首屏只下当前学段那一份）。
 * 测试里把三个分包先加载进来，等价于「各学段包均已就位」，
 * 这样 Stage.packs() 拿到的是完整数据，既有断言不必逐条改写。 */
const CHUNK_DIR = path.join(ROOT, 'app', 'js', 'data');
const CHUNKS = fs.existsSync(CHUNK_DIR)
  ? fs.readdirSync(CHUNK_DIR).filter(f => /^pack-.*\.js$/.test(f)).sort()
  : [];
const chunkScript = CHUNKS.map(f => read('app/js/data/' + f)).join('\n\n');
const script = [chunkScript, SCRIPTS.map(n => read('app/js/' + n)).join('\n\n')]
  .filter(Boolean).join('\n\n');

const DATAJS = read('app/js/data.js');
const BOOT = read('app/js/boot.js');
const STAGE = read('app/js/stage.js');
const APP = read('app/js/app.js');
const CSS = read('app/styles.css');
const MANIFEST = JSON.parse(read('data/packs/manifest.json'));
const GAOKAO_PROFILE = JSON.parse(read('data/packs/gaokao/profile.json'));
const JUNIOR_PROFILE = JSON.parse(read('data/packs/junior/profile.json'));
const PRIMARY_PROFILE = JSON.parse(read('data/packs/primary/profile.json'));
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
    querySelectorAll() { return []; }, scrollTop: 0, focus() {}, click() {},
    _attrs: {}, setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return this._attrs[k] == null ? null : this._attrs[k]; }
  };
}
function makeCtx(seed) {
  const els = {}, store = Object.assign({}, seed || {});
  const document = {
    getElementById(id) { return els[id] || (els[id] = mk(id)); },
    querySelector() { return mk('q'); }, querySelectorAll() { return []; },
    createElement(t) { return mk(t); }, addEventListener() {},
    /* 学段分包加载器在「数据包未就位」时会同步注入 script；测试里分包已先加载，
     * 正常不会走到这里，留一个空实现兜底。 */
    write() {},
    body: mk('body'), documentElement: mk('html'), visibilityState: 'visible', readyState: 'complete'
  };
  const ctx = {
    console, document, Symbol, Set, Map, Date,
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
  return { ctx, ev: e => vm.runInContext(e, ctx), el: id => document.getElementById(id), store };
}

console.log('\n=== 1. 源码与清单结构 ===');
ok(fs.existsSync(path.join(ROOT, 'data/packs/gaokao/profile.json')), '高考资料包 profile 存在');
ok(fs.existsSync(path.join(ROOT, 'data/packs/junior/profile.json')), '初中资料包 profile 存在');
ok(fs.existsSync(path.join(ROOT, 'data/packs/primary/profile.json')), '小学资料包 profile 存在');
ok(fs.existsSync(path.join(ROOT, 'tools/build_primary_pack.py')), '小学资料包生成器存在');
ok(MANIFEST.defaultStage === 'gaokao', '默认学段为高考（兼容老数据）');
ok(MANIFEST.stages.some(s => s.id === 'junior' && s.status === 'active'), '初中包已转正式包');
ok(MANIFEST.stages.some(s => s.id === 'primary' && s.status === 'active'), '小学包已激活可用');
ok(DATAJS.indexOf('var STAGE_MANIFEST') >= 0, 'data.js 输出学段清单');
ok(DATAJS.indexOf('var STAGE_PACKS') >= 0, 'data.js 输出各学段数据包');
ok(DATAJS.indexOf('var STAGE_PROFILES') >= 0, 'data.js 输出学段配置');

/* --- 按学段分包：首屏只下载当前学段那一份 --- */
ok(CHUNKS.length === 3, '三个学段各有独立分包文件（' + CHUNKS.join(',') + '）');
ok(fs.statSync(path.join(ROOT, 'app', 'js', 'data.js')).size < 64 * 1024,
  'data.js 瘦身到 64KB 以内（只剩清单与配置，不含词条）');
ok(DATAJS.indexOf('STAGE_PACK_PATHS') >= 0, 'data.js 输出分包路径表');
ok(DATAJS.indexOf('document.write') >= 0, 'data.js 内含分包加载器（同步注入当前学段）');
ok(!/var CTX_BOOK\s*=/.test(DATAJS), 'data.js 不再重复内联默认学段的 CTX_BOOK');
ok(STAGE.indexOf('function exists') >= 0 && /function exists\(stage\)\s*\{\s*return !!profiles\(\)\[stage\]/.test(STAGE),
  'Stage.exists 只看 profile（不依赖已加载的包，否则切换入口会被误禁用）');
ok(CHUNKS.every(f => fs.readFileSync(path.join(CHUNK_DIR, f), 'utf8').indexOf('window.STAGE_PACKS[') >= 0),
  '各分包脚本把词条挂到 window.STAGE_PACKS');

/* --- 出题双源：高考走 traps 的题干，初中/小学走本学段的词义题 --- */
ok(APP.indexOf('x.question && x.question.stem') >= 0,
  'buildTrapQuiz 只取带题干的词条（初中/小学的 traps 无题干，不过滤会渲染空题干）');
ok(APP.indexOf('CTX_QUIZ&&CTX_QUIZ.questions') >= 0,
  'buildTrapQuiz 在 traps 无题干时回落到本学段的词义题库');
ok(APP.indexOf('opts.indexOf(q.answer)') >= 0,
  '本学段题库的答案文本换算成选项下标');
ok(SCRIPTS.join(',') === 'config.js,cloud.js,fsrs.js,notices.js,lex.js,data.js,stage.js,app.js,article.js,boot.js', '被测脚本按 index.html 声明顺序加载（stage 在 data 之后、boot 在最后）');
ok(STAGE.indexOf('function stateKey') >= 0, 'Stage 提供进度隔离 key');
const shopBlock = HTML.slice(HTML.indexOf('id="s-shop"'), HTML.indexOf('id="s-me"'));
const homeBlock = HTML.slice(HTML.indexOf('id="s-home"'), HTML.indexOf('id="s-study"'));
ok(shopBlock.indexOf('id="stageSwitch"') >= 0, '资料页含学段切换容器');
ok(homeBlock.indexOf('id="stageSwitch"') < 0, '学段切换入口已从首页移至资料页');
ok(BOOT.indexOf('shici_stage_return') >= 0 && STAGE.indexOf('shici_stage_return') >= 0, '切换后重载会恢复资料页路由');
ok(HTML.indexOf('js/stage.js') >= 0, '页面在 data.js 之后载入 stage.js');
ok(BOOT.indexOf('Stage.init()') >= 0 && BOOT.indexOf('renderStageSwitch()') >= 0, '启动流程渲染学段切换条');
ok(CSS.indexOf('.stage-switch') >= 0 && CSS.indexOf('.ss-btn.on') >= 0, '切换条与选中态样式存在');
ok(APP.indexOf('examDateFromProfile') >= 0 && APP.indexOf('GAOKAO_DATE') < 0, '倒计时日期改由学段配置提供');
ok(read('app/js/cloud.js').indexOf('snap.state._stage') >= 0, '云端快照标注学段');
ok(BOOT.indexOf('crossStage') >= 0, '登录恢复时拦截跨学段进度合并');
ok(CSS.indexOf('html[data-stage="junior"]') >= 0 && CSS.indexOf('html[data-stage="primary"]') >= 0, '初中/小学各有独立主题换肤');
ok(STAGE.indexOf('data-stage') >= 0, '学段切换时写入 data-stage 属性');
ok(homeBlock.indexOf('id="hsCount"') >= 0 && homeBlock.indexOf('id="hsGo"') >= 0, '首页标识条显示当前词量并提供切换入口');
ok(CSS.indexOf('.hs-count') >= 0 && CSS.indexOf('.hs-go') >= 0 && CSS.indexOf('.ss-note') >= 0, '词量徽标、切换入口与学段说明有独立样式');
ok(CSS.indexOf('.pl-check.on{background:var(--accent-deep)') >= 0 && CSS.indexOf('.heat i.l1{background:var(--accent-tint)}') >= 0, '打卡与热力图配色随学段主题变化');
ok(CSS.indexOf('--accent-soft:#6ee7b7') >= 0 && CSS.indexOf('--accent-soft:#5eead4') >= 0 && CSS.indexOf('--accent-soft:#fdba74') >= 0, '三学段各有 accent-soft（深色底上的强调色）');
ok(/\.cd-track i\{[^}]*var\(--accent-soft\)/.test(CSS), '倒计时进度条随主题换色，不再写死绿色渐变');
ok(/\.hk-btn\{[^}]*background:var\(--accent\)/.test(CSS), '小学星卡按钮取主题色');
ok(APP.indexOf('#10b981') < 0 && APP.indexOf('#34d399') < 0, '成效图例 / 甜甜圈 / 撒花不再写死品牌绿');
{
  /* 结构守卫：CSS 里每个 var(--x) 都要有定义，否则声明被静默丢弃（--deep 就踩过） */
  const used = [...new Set([...CSS.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]))];
  const defs = new Set([...CSS.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
  const dangling = used.filter(v => !defs.has(v) && v !== '--bx' && v !== '--by');
  ok(dangling.length === 0, 'CSS 引用的变量都有定义（悬空：' + (dangling.join(',') || '无') + '）');
}

console.log('\n=== 2. 统一主键 w 与包数据 ===');
const C = makeCtx();
const packs = C.ev('Stage.packs()');
const profiles = C.ev('Stage.profiles()');
let wTotal = 0, wBad = 0;
Object.keys(packs).forEach(stage => {
  Object.keys(packs[stage]).forEach(key => {
    const box = packs[stage][key];
    const rows = Array.isArray(box) ? box
      : (box && (box.words || box.questions || box.all)) || [];
    rows.forEach(r => { if (r && typeof r === 'object') { wTotal++; if (!('w' in r)) wBad++; } });
  });
});
ok(wBad === 0, '全部学段数据包记录都有 w 主键（' + wTotal + ' 条）');
ok(C.ev('Stage.packs().gaokao.words.words.length') === 4110, '高考包 4110 词已迁移');
ok(C.ev('Stage.packs().junior.words.words.length') === JUNIOR_PROFILE.totalWords, '初中包词数与 profile 一致（' + JUNIOR_PROFILE.totalWords + ' 词）');
ok(C.ev('Stage.packs().junior.words.words.length') > 1000, '初中包已是全量词库，不再是样例规模');
ok(C.ev("(function(){var w=Stage.packs().junior.words.words;return w.length===new Set(w.map(function(x){return x.w;})).size;})()"), '初中词主键唯一（进度按 w 记账）');
ok(C.ev("Stage.packs().junior.words.words.every(function(x){return x.ipa && x.ipa.length>2;})"), '初中全量词条均带音标');
ok(C.ev("Stage.packs().junior.words.words.every(function(x){return x.senses && x.senses.length && x.senses[0].example;})"), '初中全量词条均有义项与例句');
ok(C.ev("Stage.packs().junior.words.words.every(function(x){return x.layer==='L1-仿真语境';})"), '初中全量词条都是 L1 语境层（无释义卡残留）');
ok(C.ev("Stage.packs().junior.words.words.every(function(x){return x.note.indexOf('释义卡')<0;})"), '初中词条 note 不再出现「释义卡」标记');
ok(C.ev("Stage.packs().junior.words.words.every(function(x){var s=x.senses[0];return s.example_zh && s.example_zh.length>1;})"), '初中例句均带中文译文');
ok(C.ev("Stage.packs().junior.words.words.every(function(x){var s=x.senses[0].source||'';return s.indexOf('外研版')<0 && s.indexOf('高考')<0;})"), '初中例句来源不标注为小学教材或高考语境（出处必须属实）');
ok(C.ev("Stage.packs().junior.words.words.filter(function(x){return x.senses[0].example.split(/\\s+/).length>4;}).length > 1200"), '初中例句绝大多数为完整句（>4 词）');
ok(C.ev("Stage.packs().junior.words.words.every(function(x){return !!x.bookLabel && x.unit>0;})"), '初中词条均带册次与单元归属（首页单元卡依赖）');
ok(C.ev('Stage.packs().junior.plans.units.length') === 142, '初中计划按单元切分（142 单元）');
ok(C.ev("Stage.packs().junior.plans.units.every(function(u){return !!u.theme && !!u.bookLabel;})"), '初中单元均带主题与册次（单元卡文案来源）');
ok(C.ev("Stage.packs().junior.words.words.every(function(x){return typeof x.w==='string'&&x.w.length>0;})"), '初中包词主键均为非空字符串');
ok(C.ev('Stage.packs().primary.words.words.length') === PRIMARY_PROFILE.totalWords, '小学包词数与 profile 一致（外研版词料）');
ok(C.ev("Stage.packs().primary.lex.length") === PRIMARY_PROFILE.totalWords, '小学包 LEX 词条齐备');
ok(C.ev("Stage.packs().primary.coverage.all.filter(function(x){return x.tier==='required';}).length") === 1011, '小学掌握层 1011 词（三起教材）');
ok(C.ev("Stage.packs().primary.coverage.all.filter(function(x){return x.tier==='recommended';}).length") === 215, '小学了解层 215 词（一起独有）');
ok(C.ev("Stage.packs().primary.quizzes.questions.length") === 200, '小学词义专项 200 题');
ok(PRIMARY_PROFILE.tiers.materials === 1011 && PRIMARY_PROFILE.tiers.all === 1226, '小学分层与掌握/了解口径对齐');
ok(C.ev("Stage.packs().primary.words.words.every(function(x){return x.ipa && x.ipa.length>2;})"), '小学全量词条均带音标');
ok(C.ev("(function(){var w=Stage.packs().primary.words.words;return w.length===new Set(w.map(function(x){return x.w;})).size;})()"), '小学词主键唯一（进度按 w 记账，重复会串词）');
ok(C.ev("Stage.packs().primary.words.words.every(function(x){return (x.core_tier==='required')===((x.editions||[]).indexOf('3q')>=0);})"), '分层与教材版本互斥：三起词=掌握，一起独有词=了解');
ok(C.ev("(function(){var m={},ws=Stage.packs().primary.words.words;for(var i=0;i<ws.length;i++)m[ws[i].w]=ws[i];var c=Stage.packs().primary.coverage.all;for(var j=0;j<c.length;j++){var x=c[j];if(!m[x.w]||m[x.w].core_tier!==x.tier)return false;}return true;})()"), 'coverage 与 words 的分层口径一致（两份生成文件不得漂移）');
ok(C.ev("(function(){var b=['三上','三下','四上','四下','五上','五下','六上','六下','一上','一下','二上','二下'];return Stage.packs().primary.words.words.every(function(x){return b.indexOf(x.firstBook)>=0;});})()"), '首现册次全部落在教材册次范围内');
ok(profiles.gaokao.examDate === '2027-06-07', '高考考试日期来自 profile');
ok(profiles.junior.examDate === '2027-06-20', '初中考试日期来自 profile');
ok(GAOKAO_PROFILE.tiers.all === 1007 && JUNIOR_PROFILE.tiers.all === JUNIOR_PROFILE.totalWords, '两学段分层配置独立');
ok(C.ev('CTX_BOOK.words.length') === 4110, '默认学段下 CTX_BOOK 仍指向高考词表（旧代码兼容）');
ok(C.ev('LEX.length') === 100, '默认 LEX 仍为高考 100 精修词');
ok(C.ev('Stage.packs().junior.lex.length') === JUNIOR_PROFILE.totalWords, '初中包 LEX 词条随词库全量生成');

console.log('\n=== 3. Stage 切换 API ===');
ok(C.ev('Stage.current()') === 'gaokao', '无本地偏好时当前为高考');
ok(JSON.stringify(C.ev('Stage.options().map(function(s){return s.id;})')) === '["gaokao","junior","primary"]', '三个学段均可切换');
ok(JSON.stringify(C.ev('Stage.allStages().map(function(s){return s.id;})')) === '["gaokao","junior","primary"]', 'allStages 覆盖全部三个学段');
ok(C.ev("Stage.allStages().filter(function(s){return s.available;}).length") === 3, '三个学段数据包均已就绪');
ok(C.ev("Stage.stateKey('shici_state_v1')") === 'shici_state_v1', '默认学段沿用原状态 key');
ok(C.ev("Stage.select('junior')") === true, '可选择初中样例包');
ok(C.ev('Stage.current()') === 'junior', '选择后当前学段为初中');
ok(C.ev('CTX_BOOK.words.length') === JUNIOR_PROFILE.totalWords, 'CTX_BOOK 被重绑定到初中词表（全量 ' + JUNIOR_PROFILE.totalWords + ' 词）');
ok(C.ev('CTX_TRAP.words.length') > 0 && C.ev('CTX_TRAP.words.length === Stage.packs().junior.traps.words.length'), 'CTX_TRAP 被重绑定到初中用法辨析');
ok(C.ev('LEX.length') === JUNIOR_PROFILE.totalWords && C.ev('LEX[0].w') === C.ev('CTX_BOOK.words[0].w'), 'LEX 被重绑定到初中精修词（背词页取词随之切换）');
ok(C.ev('CTX_BOOK.meta.coverage.current_words') === JUNIOR_PROFILE.totalWords, '初中 meta 兼容图书详情渲染口径');
ok(C.ev("(function(){try{renderBook();renderBook2();return true;}catch(e){return false;}})()"), '初中资料详情页渲染不抛错');
ok(C.ev('Stage.profile().examDate') === '2027-06-20', 'profile() 返回当前学段配置');
ok(C.ev("Stage.profile('gaokao').examDate") === '2027-06-07', 'profile(id) 可指定学段');
ok(C.ev("Stage.select('primary')") === true, '小学可切换');
ok(C.ev('Stage.current()') === 'primary', '选择后当前学段为小学');
ok(C.ev('LEX.length') === 1226 && C.ev("LEX.some(function(x){return x.w==='apple';})"), 'LEX 重绑定到小学词库（含 apple）');
ok(C.ev('CTX_BOOK.words.length') === 1226, 'CTX_BOOK 重绑定到小学词表');
ok(C.ev('Stage.profile().examDate') === '2027-06-30', '小学 profile 提供毕业倒计时日期');
ok(C.ev("Stage.stateKey('shici_state_v1')") === 'shici_state_v1_primary', '小学状态 key 带 _primary 后缀');
ok(C.ev('Stage.profile().copy.quizTitle') === '小学词义辨析', '小学专项文案来自 profile');
ok(C.ev("stageLabels().a === '掌握' && stageLabels().b === '了解'"), '小学词库分层文案为掌握/了解');
ok(C.ev("Stage.select('junior')") === true, '切回初中继续后续验收');
ok(C.ev("Stage.select('bogus')") === false, '非法学段不可切换');
ok(C.ev("Stage.stateKey('shici_state_v1')") === 'shici_state_v1_junior', '初中状态 key 带 _junior 后缀');
ok(C.ev("Stage.select('gaokao')") === true, '可切回高考学段');
ok(C.ev('LEX.length') === 100 && C.ev('CTX_BOOK.words.length') === 4110, '切回高考后恢复原词库引用');
ok(C.ev("Stage.select('junior')") === true, '再次切回初中继续后续验收');

console.log('\n=== 4. 启动页切换条与文案 ===');
ok(C.ev('typeof window.__stage.render') === 'function', 'boot 暴露切换条渲染钩子');
C.ev('window.__stage.render()');
const swHtml = C.el('stageSwitch').innerHTML;
ok(swHtml.indexOf('高考') >= 0 && swHtml.indexOf('初中') >= 0 && swHtml.indexOf('小学') >= 0, '资料页切换条展示高考 / 初中 / 小学');
ok(/class="ss-btn on"[^>]*>初中/.test(swHtml), '当前学段按钮带选中态');
ok(swHtml.indexOf("Stage.switchTo('junior')") >= 0, '按钮调用 Stage.switchTo 切换');
ok(swHtml.indexOf('当前：初中英语 · 1410 词') >= 0, '切换条显示当前学段与词数');
ok(C.ev('document.documentElement.getAttribute("data-stage")') === 'junior', '初中态写入 data-stage=junior');
ok(homeBlock.indexOf("go('s-shop')") >= 0, '首页标识条可一键到资料页切换');
C.ev('window.__stage.layout()');
ok(C.el('hsCount').textContent.indexOf('1410 词') >= 0, '首页标识条显示当前词量');
ok(swHtml.indexOf("Stage.switchTo('primary')") >= 0, '小学按钮可直接切换');
ok(swHtml.indexOf('筹备中') < 0, '小学不再显示筹备中标记');
C.ev('window.__stage.copy()');
ok(C.el('cdLabel').textContent === '距 2027 中考', '倒计时文案切为中考');
ok(C.el('cdProgressLabel').textContent === '初中词库掌握进度', '进度标签切为初中词库');
const d = C.ev('examDateFromProfile()');
ok(d.getFullYear() === 2027 && d.getMonth() === 5 && d.getDate() === 20, '倒计时日期按初中 profile 计算');
ok(C.ev("(function(){var p=getDailyPlan().words;if(!p.length)return false;var s={};Stage.packs().junior.words.words.forEach(function(x){s[x.w]=1;});return p.every(function(w){return s[w];});})()"), '切换学段后今日任务缓存失效，预览词来自初中');
C.ev("Stage.select('primary')");
C.ev('window.__stage.copy()');
C.ev('window.__stage.render()');
C.ev('window.__stage.layout()');
ok(C.ev('document.documentElement.getAttribute("data-stage")') === 'primary', '小学态写入 data-stage=primary');
ok(C.el('hsCount').textContent.indexOf('掌握 1011 / 了解 215') >= 0, '小学标识条提示掌握/了解分层');
ok(C.el('stageSwitch').innerHTML.indexOf('当前：小学英语 · 1226 词 · 掌握 1011 / 了解 215') >= 0, '小学切换条说明当前词数与分层');
ok(C.el('cdLabel').textContent === '距小学毕业', '小学倒计时文案来自 profile');
ok(C.el('homeQuizTitle').textContent === '小学词义辨析', '小学专项标题来自 profile');
ok(C.ev("getDailyPlan().words.every(function(w){return Stage.packs().primary.words.words.some(function(x){return x.w===w;});})"), '小学今日任务全部取自小学词表');
C.ev("Stage.select('junior')");
C.ev('window.__stage.copy()');
C.ev('window.__stage.render()');

console.log('\n=== 5. 学习进度按学段隔离 ===');
const G = makeCtx();
ok(G.ev('Store.stage()') === 'gaokao', 'Store 当前学段跟随 Stage');
ok(G.ev("Store.stateKey('shici_state_v1')") === 'shici_state_v1', '高考进度写原 key');
G.ev('Store.practiceQuick("achieve",3);Store.save();');
const gaokaoSnap = G.store['shici_state_v1'];
ok(!!gaokaoSnap && gaokaoSnap.indexOf('achieve') >= 0, '高考进度写入 shici_state_v1');
ok(!('shici_state_v1_junior' in G.store), '高考学习不产生初中 key');
G.ev("Stage.select('junior')");
ok(G.ev("Store.stateKey('shici_state_v1')") === 'shici_state_v1_junior', '切初中后状态 key 改变');
G.ev('Store.save();');
ok(G.store['shici_state_v1'] === gaokaoSnap, '写初中进度不覆盖高考快照');
ok(!!G.store['shici_state_v1_junior'], '初中进度写入独立 key');
G.ev('Store.grantMaterials();');
ok(!!G.store['shici_entitlements_v1'], '权益仍写共享 key');
ok(!('shici_entitlements_v1_junior' in G.store), '权益不按学段隔离（账号级资产）');

/* 模拟页面重载：只预置初中 key，不得误读高考进度 */
const R = makeCtx({ shici_stage_v1: 'junior', shici_state_v1: JSON.stringify({ quiz: { answered: 99 } }),
  shici_state_v1_junior: JSON.stringify({ quiz: { answered: 7, right: 6, wrong: 1 } }) });
ok(R.ev('Stage.current()') === 'junior', '重载后恢复初中学段偏好');
ok(R.ev('Store.load().quiz.answered') === 7, '重载后只读初中进度（7）');
const R2 = makeCtx({ shici_stage_v1: 'junior', shici_state_v1: JSON.stringify({ quiz: { answered: 99 } }) });
ok(R2.ev('Store.load().quiz.answered') === 0, '初中无本地数据时不会误读高考进度');
const R3 = makeCtx({ shici_state_v1: JSON.stringify({ quiz: { answered: 42 } }) });
ok(R3.ev('Store.load().quiz.answered') === 42, '默认学段仍读到老数据');

console.log('\n结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
process.exit(FAIL ? 1 : 0);
