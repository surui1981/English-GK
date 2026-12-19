/* 学段资料包索引 · 由 tools/build_prototype.py 从 data/packs 生成，请勿手改 */
/* 词条数据按学段拆到 js/data/pack-<stage>.js，首屏只下载当前学段那一份 */
var STAGE_MANIFEST = {"version": 1, "defaultStage": "gaokao", "stages": [{"id": "gaokao", "label": "高考英语", "short": "高考", "dir": "gaokao", "status": "active"}, {"id": "junior", "label": "初中英语", "short": "初中", "dir": "junior", "status": "active"}, {"id": "primary", "label": "小学英语", "short": "小学", "dir": "primary", "status": "active"}]};
var STAGE_PROFILES = {"gaokao": {"stage": "gaokao", "label": "高考英语", "shortLabel": "高考", "examDate": "2027-06-07", "totalWords": 4110, "tiers": {"free": 100, "materials": 664, "all": 1007}, "themePrefix": "T-", "copy": {"countdown": "距 2027 高考", "progressLabel": "备考词库掌握进度", "homeTitle": "首页 · 今日任务", "progressLine": "红=新词 · 绿=已学完 · 4110 词全量", "quizTitle": "熟词僻义专项"}, "dataFiles": {"words": "words.json", "collocations": "collocations.json", "quizzes": "quizzes.json", "traps": "traps.json", "highfreq": "highfreq.json", "plans": "plans.json", "coverage": "coverage.json", "paraphrases": "paraphrases.json"}}, "junior": {"stage": "junior", "label": "初中英语", "shortLabel": "初中", "examDate": "2027-06-20", "totalWords": 1410, "tiers": {"free": 200, "materials": 1112, "all": 1410}, "themePrefix": "T-", "copy": {"countdown": "距 2027 中考", "progressLabel": "初中词库掌握进度", "homeTitle": "首页 · 今日任务", "progressLine": "红=新词 · 绿=已学完 · 1410 词 / 142 单元", "quizTitle": "词义辨析专项", "planTitle": "初中词汇分册计划", "planSubtitle": "按册次推进 · 一单元一天 · 每单元十词", "planEyebrow": "分册同步 · 单元计划", "planTotalTail": "天 · 1410 词 · 5 册"}, "dataFiles": {"lex": "lex.json", "words": "words.json", "collocations": "collocations.json", "quizzes": "quizzes.json", "traps": "traps.json", "highfreq": "highfreq.json", "plans": "plans.json", "coverage": "coverage.json", "paraphrases": "paraphrases.json"}}, "primary": {"stage": "primary", "label": "小学英语", "shortLabel": "小学", "examDate": "2027-06-30", "totalWords": 1226, "tiers": {"free": 60, "materials": 1011, "all": 1226}, "themePrefix": "T-", "copy": {"countdown": "距小学毕业", "progressLabel": "小学词库掌握进度", "homeTitle": "首页 · 今日任务", "progressLine": "红=新词 · 绿=已学完 · 掌握 1011 / 了解 215", "quizTitle": "小学词义辨析"}, "source": {"textbook": "外研版（新标准）", "editions": {"3q": "三年级起点", "1q": "一年级起点"}, "books": 12}, "dataFiles": {"lex": "lex.json", "words": "words.json", "traps": "traps.json", "collocations": "collocations.json", "quizzes": "quizzes.json", "highfreq": "highfreq.json", "coverage": "coverage.json", "paraphrases": "paraphrases.json", "plans": "plans.json"}}};
var STAGE_PACK_PATHS = {"gaokao": "js/data/pack-gaokao.js", "junior": "js/data/pack-junior.js", "primary": "js/data/pack-primary.js"};
/* --- 学段分包按需加载 ---
 * 词条数据按学段拆到 js/data/pack-<stage>.js，首屏只下载当前学段那一份。
 * 当前学段与 stage.js 共用同一个 localStorage key（shici_stage_v1）；
 * 学段切换后整页重载，会自动取新学段的包。 */
(function () {
  var KEY = 'shici_stage_v1';
  var m = (typeof STAGE_MANIFEST !== 'undefined' && STAGE_MANIFEST)
    ? STAGE_MANIFEST : { stages: [], defaultStage: 'gaokao' };
  var ids = (m.stages || []).map(function (s) { return s.id; });
  var stage = '';
  try { stage = localStorage.getItem(KEY) || ''; } catch (e) {}
  if (ids.indexOf(stage) < 0) stage = m.defaultStage || 'gaokao';
  /* 已就位（单文件原型已内联全部学段包）则不再请求 */
  if (typeof window !== 'undefined' && window.STAGE_PACKS && window.STAGE_PACKS[stage]) return;
  var paths = (typeof STAGE_PACK_PATHS !== 'undefined' && STAGE_PACK_PATHS) ? STAGE_PACK_PATHS : {};
  var url = paths[stage];
  if (!url || typeof document === 'undefined' || !document.write) return;
  document.write('<script src="' + url + '"><\/script>');
})();
/* 已加载的学段包：分包脚本写入这里，stage.js 据此重绑定 CTX_* */
var STAGE_PACKS = window.STAGE_PACKS || {};
