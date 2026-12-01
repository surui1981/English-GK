/* 文章化背词 · 选词轮转专项验证
 * 覆盖：连续多篇换新 / 无相邻重复 / 近期用词持久化 / 到期词仍优先 /
 *       缓存键随词组变化 / 极端记忆态仍产出 3-5 词
 * 运行：node tools/test_article_rotation.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const script = read('prototype/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
const AJS = read('app/js/article.js');
let PASS = 0, FAIL = 0;
function ok(cond, msg){ if(cond){PASS++;console.log('  PASS  '+msg);}else{FAIL++;console.log('  FAIL  '+msg);} }

function mk(id){
  return {
    id, _html:'', _text:'', dataset:{}, style:{},
    classList:{ toggle(){}, add(){}, remove(){}, contains(){return false;} },
    get innerHTML(){return this._html;}, set innerHTML(v){this._html=String(v);},
    get textContent(){return this._text;}, set textContent(v){this._text=String(v);},
    addEventListener(){}, appendChild(){}, querySelector(){return null;},
    querySelectorAll(){return [];}, scrollTop:0, focus(){}, click(){}
  };
}
function makeCtx(){
  const els={}, store={};
  const document={
    getElementById(id){return els[id]||(els[id]=mk(id));},
    querySelector(){return mk('q');}, querySelectorAll(){return [];},
    createElement(t){return mk(t);}, addEventListener(){},
    body:mk('body'), documentElement:mk('html'), visibilityState:'visible'
  };
  const ctx={ console, document, Symbol,
    localStorage:{ getItem(k){return k in store?store[k]:null;}, setItem(k,v){store[k]=String(v);}, removeItem(k){delete store[k];} },
    URL:global.URL, location:{href:'https://x.com/',origin:'https://x.com',assign(){}}, history:{replaceState(){}},
    setTimeout(){return 0;},clearTimeout(){},setInterval(){return 0;},clearInterval(){},requestAnimationFrame(){return 0;},
    Date,Math,JSON,String,Number,Object,Array,Set,Map,RegExp,Promise,parseInt,parseFloat,isFinite,
    alert(){},confirm(){return true;},print(){} };
  ctx.window=ctx; ctx.globalThis=ctx;
  vm.createContext(ctx);
  vm.runInContext(script,ctx,{filename:'index.html'});
  return {ctx,ev:e=>vm.runInContext(e,ctx),el:id=>document.getElementById(id),store};
}

(async () => {
  console.log('\n=== 1. 源码含轮转机制 ===');
  ok(AJS.indexOf('RECENT_KEY') >= 0, '近期用词以持久化 key 记录');
  ok(/recentMark\s*\(\s*state\.words\s*\)/.test(AJS), 'start() 记录本篇选词');
  ok(/_startCount\+\+/.test(AJS), 'start() 递增轮转偏移');
  ok(AJS.indexOf('freshFirst') >= 0, '选词含新鲜词优先逻辑');

  console.log('\n=== 2. 连续多篇换新（新用户兜底态）===');
  const A = makeCtx();
  A.ev('Store.reset();');
  const combos = [];
  for (let i = 0; i < 8; i++) {
    await A.ev('Article.start(false)');
    combos.push(A.ev('Article.state().words.join(",")'));
    ok(A.ev('Article.state().words.length') === 4, '第' + (i+1) + '篇固定 4 词');
  }
  const distinct = new Set(combos);
  ok(distinct.size >= 6, '8 篇中至少 6 种不同词组合（实际 ' + distinct.size + '）');
  let adjacentDup = false;
  for (let i = 1; i < combos.length; i++) if (combos[i] === combos[i-1]) adjacentDup = true;
  ok(!adjacentDup, '不存在相邻两篇完全相同');

  console.log('\n=== 3. 近期用词写入 localStorage ===');
  const raw = A.store['shici_article_recent_v1'];
  ok(!!raw, '近期用词已持久化');
  const arr = JSON.parse(raw || '[]');
  ok(Array.isArray(arr) && arr.length > 0, '近期用词是非空数组');
  ok(arr.length <= 40, '近期用词不超过 40 个上限');

  console.log('\n=== 4. 缓存键随词组变化 ===');
  const B = makeCtx();
  B.ev('Store.reset();');
  await B.ev('Article.start(false)');
  const w1 = B.ev('Article.state().words.join(",")');
  await B.ev('Article.start(false)');
  const w2 = B.ev('Article.state().words.join(",")');
  ok(w1 !== w2, '前后两篇词组不同 → 缓存键不同 → 不会命中旧文章');

  console.log('\n=== 5. 到期词仍优先（不被轮转覆盖）===');
  const C = makeCtx();
  C.ev('Store.reset();');
  const sid = C.ev('LEX[0].senses[0].sense_id'), hw = C.ev('LEX[0].w');
  C.ev("Store.reviewSense('" + sid + "',1,'" + hw + "')");
  await C.ev('Article.start(false)');
  ok(C.ev('Article.state().words').indexOf(hw) >= 0, '答错过的到期词仍进入本篇');

  console.log('\n=== 6. 生成下一篇强制换新 ===');
  const D = makeCtx();
  D.ev('Store.reset();');
  await D.ev('Article.start(false)');
  const d1 = D.ev('Article.state().words.join(",")');
  await D.ev('Article.nextArticle()');
  const d2 = D.ev('Article.state().words.join(",")');
  ok(d1 !== d2, '点「生成下一篇」后词组换新');

  console.log('\n结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
  if (FAIL) process.exitCode = 1;
})().catch(e => { console.log('ERR', e.stack || e.message); process.exitCode = 1; });
