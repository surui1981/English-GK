/* 文章化背词 · 离线语境包（多例句 + 多结构）专项验证
 * 覆盖：四种骨架轮换 / 例句来自真实词库 / 无通用占位句 / 义项轮换 /
 *       slot 一一对应 / slotSentence 定位 / 辨析段不泄漏空位标记
 * 运行：node tools/test_article_offline.js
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
  return { id, _html:'', _text:'', dataset:{}, style:{},
    classList:{toggle(){},add(){},remove(){},contains(){return false;}},
    get innerHTML(){return this._html;}, set innerHTML(v){this._html=String(v);},
    get textContent(){return this._text;}, set textContent(v){this._text=String(v);},
    addEventListener(){}, appendChild(){}, querySelector(){return null;},
    querySelectorAll(){return [];}, scrollTop:0, focus(){}, click(){} };
}
function makeCtx(){
  const els={}, store={};
  const document={ getElementById(id){return els[id]||(els[id]=mk(id));},
    querySelector(){return mk('q');}, querySelectorAll(){return [];},
    createElement(t){return mk(t);}, addEventListener(){},
    body:mk('body'), documentElement:mk('html'), visibilityState:'visible' };
  const ctx={ console, document, Symbol,
    localStorage:{ getItem(k){return k in store?store[k]:null;}, setItem(k,v){store[k]=String(v);}, removeItem(k){delete store[k];} },
    URL:global.URL, location:{href:'https://x.com/',origin:'https://x.com',assign(){}}, history:{replaceState(){}},
    setTimeout(){return 0;},clearTimeout(){},setInterval(){return 0;},clearInterval(){},requestAnimationFrame(){return 0;},
    Date,Math,JSON,String,Number,Object,Array,Set,Map,RegExp,Promise,parseInt,parseFloat,isFinite,
    alert(){},confirm(){return true;},print(){} };
  ctx.window=ctx; ctx.globalThis=ctx;
  vm.createContext(ctx); vm.runInContext(script,ctx,{filename:'index.html'});
  return {ctx,ev:e=>vm.runInContext(e,ctx),store};
}

(async () => {
  console.log('\n=== 1. 源码含多结构定义 ===');
  ok(AJS.indexOf("key: 'scene'") >= 0, '含场景串联骨架');
  ok(AJS.indexOf("key: 'contrast'") >= 0, '含义项辨析骨架');
  ok(AJS.indexOf("key: 'theme'") >= 0, '含主题串讲骨架');
  ok(AJS.indexOf("key: 'quick'") >= 0, '含快问快答骨架');
  ok(/localFallback\(words,\s*_startCount - 1\)/.test(AJS), '篇序号驱动骨架/例句轮换');
  ok(AJS.indexOf('students were asked to') < 0, '已移除通用占位句');

  console.log('\n=== 2. 连续 8 篇覆盖四种骨架 ===');
  const A = makeCtx(); A.ev('Store.reset(); CloudStore.getClient=function(){return null;};');
  const forms = new Set();
  for (let i = 0; i < 8; i++) {
    await A.ev('Article.start(false)');
    const a = A.ev('Article.state().article');
    forms.add(a.form);
    ok(a.source === 'offline', '第' + (i+1) + '篇为离线包');
    ok(a.formName && a.title.indexOf(a.formName) >= 0, '第' + (i+1) + '篇标题标注骨架');
  }
  ok(forms.size === 4, '8 篇覆盖全部四种骨架（实际 ' + forms.size + '）');

  console.log('\n=== 3. slot 协议正确性 ===');
  const B = makeCtx(); B.ev('Store.reset(); CloudStore.getClient=function(){return null;};');
  for (let i = 0; i < 6; i++) {
    await B.ev('Article.start(false)');
    const body = B.ev('Article.state().article.paragraphs.join(" ")');
    const slots = B.ev('Article.state().article.blanks.map(function(b){return b.slot;})');
    let allOnce = slots.every(s => (body.match(new RegExp('\\{\\{'+s+'\\}\\}','g'))||[]).length === 1);
    ok(allOnce, '第' + (i+1) + '篇每个 slot 在正文恰好出现一次');
    let loc = true;
    slots.forEach(s => { const t=B.ev("Article.slotSentence(Article.state().article,'"+s+"')"); if(t.indexOf(s)<0) loc=false; });
    ok(loc, '第' + (i+1) + '篇 slotSentence 均能定位到含 slot 的句子');
  }

  console.log('\n=== 4. 例句轮换（同义词不同篇取不同义项）===');
  const C = makeCtx(); C.ev('Store.reset(); CloudStore.getClient=function(){return null;};');
  const senses = new Set();
  for (let i = 0; i < 8; i++) {
    await C.ev('Article.start(false)');
    const first = C.ev('Article.state().article.blanks[0].meaning');
    senses.add(first);
  }
  ok(senses.size >= 2, '首词释义在多篇间发生轮换（实际 ' + senses.size + ' 种）');

  console.log('\n=== 5. 引导句 b0 真填词题 ===');
  const E = makeCtx(); E.ev('Store.reset(); CloudStore.getClient=function(){return null;};');
  const introAnswers = new Set();
  for (let i = 0; i < 9; i++) {
    await E.ev('Article.start(false)');
    const a = E.ev('Article.state().article');
    const b0 = a.blanks[0];
    ok(b0.slot === 'b0', '第' + (i+1) + '篇首空为 b0');
    ok(b0.options.length === 4 && b0.options.indexOf(b0.answer) >= 0, '第' + (i+1) + '篇 b0 四选项含答案');
    ok(!!b0.meaning && !!b0.reason, '第' + (i+1) + '篇 b0 带义项与解析');
    ok(a.paragraphs[0].indexOf('{{b0}}') >= 0, '第' + (i+1) + '篇引导句含 b0 空位');
    introAnswers.add(b0.answer);
  }
  ok(introAnswers.size >= 4, '引导句答案多篇轮换（实际 ' + introAnswers.size + ' 种）');

  console.log('\n=== 6. 无占位句 / 例句真实 ===');
  const D = makeCtx(); D.ev('Store.reset(); CloudStore.getClient=function(){return null;};');
  for (let i = 0; i < 5; i++) {
    await D.ev('Article.start(false)');
    const body = D.ev('Article.state().article.paragraphs.join(" ")');
    ok(body.indexOf('is a key word in this unit') < 0 && body.indexOf('students were asked to') < 0,
      '第' + (i+1) + '篇无旧版通用占位句');
  }

  console.log('\n结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
  if (FAIL) process.exitCode = 1;
})().catch(e => { console.log('ERR', e.stack || e.message); process.exitCode = 1; });
