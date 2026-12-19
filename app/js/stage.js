/* ============================================================
 * 拾词 · 学段资料适配层
 * ------------------------------------------------------------
 * 职责：
 *   1) 管理当前学段（默认高考，用户可在启动页切换到初中）
 *   2) 按学段把 STAGE_PACKS 的数据重绑定到 CTX_* 全局别名，
 *      使所有既有页面/引擎代码无需改动即可读取新学段资料
 *   3) 提供统一的 profile 读取（考试日期/词数/文案/分层）
 *   4) 学习进度按 stage 维度隔离，避免小学/初中进度污染高考
 *
 * 依赖：data.js 先加载（提供 STAGE_PACKS / STAGE_PROFILES / STAGE_MANIFEST）
 * ============================================================ */
var Stage = (function () {
  'use strict';

  var KEY = 'shici_stage_v1';
  /* LEX 由 lex.js 提供（默认高考 100 精修词），切到别的学段时由该包覆盖，
   * 切回默认学段时恢复原始引用，不重复解析大数据。 */
  var ORIGINAL_LEX = (typeof LEX !== 'undefined') ? LEX : null;
  var ALIAS = {
    lex: 'LEX',
    words: 'CTX_BOOK',
    collocations: 'CTX_COLLOC',
    quizzes: 'CTX_QUIZ',
    traps: 'CTX_TRAP',
    highfreq: 'CTX_HIGHFREQ',
    plans: 'CTX_PLAN',
    paraphrases: 'CTX_PARAPHRASE',
    coverage: 'CTX_COVERAGE'
  };

  function manifest() {
    return typeof STAGE_MANIFEST !== 'undefined' ? STAGE_MANIFEST : { stages: [], defaultStage: 'gaokao' };
  }
  function profiles() {
    return typeof STAGE_PROFILES !== 'undefined' ? STAGE_PROFILES : {};
  }
  function packs() {
    return typeof STAGE_PACKS !== 'undefined' ? STAGE_PACKS : {};
  }
  function defaultStage() {
    return manifest().defaultStage || 'gaokao';
  }
  /* 当前学段：localStorage 优先，非法值回退默认 */
  function current() {
    var s = null;
    try {
      if (typeof localStorage !== 'undefined') s = localStorage.getItem(KEY);
    } catch (e) { /* 隐私模式忽略 */ }
    var ids = manifest().stages.map(function (x) { return x.id; });
    return s && ids.indexOf(s) >= 0 ? s : defaultStage();
  }
  /* 该学段是否有资料包：只看 profile。
   * 各学段的 profile 都在 data.js 里常驻（很小），而词条数据按学段分包按需加载，
   * 未加载的学段 packs() 里没有 —— 若依赖 packs() 会把「还没下载」误判成
   * 「没这个学段」，学段切换入口会被误禁用。 */
  function exists(stage) {
    return !!profiles()[stage];
  }
  /* 把某学段数据重绑定到全局 CTX_*，供旧代码读取 */
  function bindAliases(stage) {
    var pack = packs()[stage] || {};
    Object.keys(ALIAS).forEach(function (key) {
      var varname = ALIAS[key];
      var value = pack[key] != null ? pack[key]
        : (key === 'lex' ? ORIGINAL_LEX : null);
      if (value == null) return;
      /* eslint-disable no-global-assign */
      try { window[varname] = value; }
      catch (e) { /* 非浏览器环境忽略 */ }
    });
  }
  /* 切换学段：持久化 + 重绑定 CTX_*，返回是否成功 */
  function select(stage) {
    if (!exists(stage)) return false;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, stage);
    } catch (e) { /* 忽略 */ }
    apply(stage);
    return true;
  }
  function apply(stage) {
    bindAliases(stage);
    /* 旧学段的今日任务缓存必须失效，否则首页词预览仍是上一学段的词 */
    try { dailyCache = null; } catch (e) { /* app.js 未加载时忽略 */ }
    /* 整站换肤：主题色随学段变化，用户一眼看出当前资料包 */
    try {
      if (typeof document !== 'undefined' && document.documentElement && document.documentElement.setAttribute)
        document.documentElement.setAttribute('data-stage', stage);
    } catch (e) { /* 非浏览器环境忽略 */ }
  }
  /* 当前学段的 profile */
  function profile(stage) {
    return profiles()[stage || current()] || profiles()[defaultStage()] || {};
  }
  /* 清单里可切换的学段（status != planned 或已有包） */
  function options() {
    return manifest().stages.filter(function (s) {
      return s.status !== 'planned' || exists(s.id);
    });
  }
  /* 资料页切换条用：展示全部学段，附 available 标记，未建包的显示「筹备中」 */
  function allStages() {
    return manifest().stages.map(function (s) {
      var item = {};
      Object.keys(s).forEach(function (k) { item[k] = s[k]; });
      item.available = exists(s.id);
      return item;
    });
  }
  /* 学段隔离的 localStorage key：默认学段保持原 key，兼容老数据 */
  function stateKey(base) {
    var stage = current();
    return stage === defaultStage() ? base : base + '_' + stage;
  }
  /* 启动时调用：确保 CTX_* 与当前学段一致 */
  function init() { apply(current()); }

  /* ---------- 学段布局与配色 ----------
   * 三套首页不是三套代码：同一批模块按不同顺序摆放、按需显隐，
   * 再给 <html> 打上 data-stage，由 styles.css 换整套配色令牌。
   * 未列出的模块保持在原位（如学段标识条）。 */
  var HOME_ORDER = {
    gaokao: ['homeCountdown', 'forgetAlert', 'homeToday', 'homeGrowth', 'homeEffect', 'homeRec', 'homeLegal'],
    junior: ['homeJuniorHero', 'homeToday', 'homeCountdown', 'forgetAlert', 'homeGrowth', 'homeEffect', 'homeRec', 'homeLegal'],
    primary: ['homePrimaryHero', 'homeToday', 'forgetAlert', 'homeBooks', 'homeGrowth', 'homeEffect', 'homeRec', 'homeLegal']
  };
  /* 首页全部可重排模块：不在当前布局表里的一律隐藏（如小学不显示倒计时） */
  var HOME_MODULES = ['homeCountdown', 'forgetAlert', 'homeToday', 'homeGrowth', 'homeEffect',
    'homeRec', 'homePrimaryHero', 'homeBooks', 'homeJuniorHero'];
  var LAYOUT_META = {
    gaokao: { chip: '高考', text: '冲刺模式 · 倒计时驱动' },
    junior: { chip: '初中', text: '同步模式 · 课本单元推进' },
    primary: { chip: '小学', text: '启蒙模式 · 每天 10 个词' }
  };
  function homeOrder(stage) {
    return HOME_ORDER[stage || current()] || HOME_ORDER[defaultStage()] || [];
  }
  function layoutMeta(stage) {
    return LAYOUT_META[stage || current()] || LAYOUT_META[defaultStage()] || { chip: '', text: '' };
  }
  /* 把学段写到 <html data-stage>，CSS 主题与首页模块顺序都依赖它 */
  function chrome(stage) {
    var s = stage || current();
    try {
      if (typeof document !== 'undefined' && document.documentElement &&
          document.documentElement.setAttribute) {
        document.documentElement.setAttribute('data-stage', s);
      }
    } catch (e) { /* 非浏览器环境忽略 */ }
    return s;
  }

  /* 切换按钮入口：确认 → 选学段 → 整页重载，重建引擎/数据/文案。
   * 放在 stage.js 内以保持自包含，不依赖 boot.js 内部函数。 */
  function switchTo(stage) {
    if (!exists(stage) || stage === current()) return;
    var label = (profiles()[stage] && profiles()[stage].label) || stage;
    if (typeof window !== 'undefined' && window.confirm &&
        !window.confirm('切换到「' + label + '」资料包？学习进度按学段分开保存。')) return;
    /* 整页重载会丢失路由：记下当前页面，重载后由 boot.js 恢复（资料页切换后仍停留资料页） */
    try {
      var active = (typeof document !== 'undefined' && document.querySelector)
        ? document.querySelector('.screen.on') : null;
      if (active && active.id && typeof sessionStorage !== 'undefined')
        sessionStorage.setItem('shici_stage_return', active.id);
    } catch (e) { /* 隐私模式忽略 */ }
    select(stage);
    if (typeof location !== 'undefined') {
      try { location.reload(); } catch (e) { location.href = location.href; }
    }
  }

  /* 立即绑定一次别名。
   * 词条数据已按学段分包（js/data/pack-<stage>.js），data.js 里的加载器
   * 在脚本执行期同步注入当前学段的包，所以此刻 packs() 里已经有数据。
   *
   * 必须早于 app.js 执行：app.js 顶层有 `const QUIZ = buildTrapQuiz()` 这类
   * 在脚本执行期就读 CTX_* 的语句；若等到 boot.js 的 Stage.init() 才绑定，
   * 它们会读到未绑定的别名并退回少量手写样例。 */
  try { bindAliases(current()); } catch (e) { /* 非浏览器环境忽略 */ }

  return {
    KEY: KEY,
    current: current, select: select, init: init, apply: apply,
    bindAliases: bindAliases,
    profile: profile, options: options, allStages: allStages, exists: exists,
    manifest: manifest, packs: packs, profiles: profiles,
    stateKey: stateKey, defaultStage: defaultStage, switchTo: switchTo,
    homeOrder: homeOrder, layoutMeta: layoutMeta, chrome: chrome,
    HOME_ORDER: HOME_ORDER, LAYOUT_META: LAYOUT_META, HOME_MODULES: HOME_MODULES
  };
})();
