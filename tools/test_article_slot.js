/* 文章化背词 · 空位身份映射专项验证
 * 覆盖：乱序 slot / 同段多空 / slot 重复缺失多余 / 词形变化 / 目标词泄漏 /
 *       旧格式兼容 / 按 slot 定位渲染 / 乱序下 FSRS 回流正确词
 * 运行：node tools/test_article_slot.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const script = read('prototype/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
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
  return {ctx,ev:e=>vm.runInContext(e,ctx),el:id=>document.getElementById(id)};
}
/* 构造一份「乱序」新协议数据：正文 b2 在 b1 之前，且 no 与 slot 不同 */
function shuffled(){
  return {
    title:'A Small Decision', theme:'校园生活',
    paragraphs:[
      'The family had to {{b2}} the rising cost before winter came.',
      'She did not {{b1}} the risk until the letter arrived.',
      'His plan was {{b3}} enough to convince the whole class.'
    ],
    translation:'一家人不得不在冬天前处理上涨的成本。',
    blanks:[
      {no:1,slot:'b1',answer:'address',surface:'address',paragraph:1},
      {no:2,slot:'b2',answer:'interest',surface:'interest',paragraph:0},
      {no:3,slot:'b3',answer:'sound',surface:'sound',paragraph:2}
    ].map((b,i)=>Object.assign(b,{
      sense_id:'', meaning:'语境义', options:[b.answer,'access','assess','accuse'], reason:'搭配判断。'
    }))
  };
}

console.log('\n=== 1. slot 基础工具 ===');
const A=makeCtx();
A.ev('Store.reset();');
let ex=A.ev("Article.extractSlots('a {{b2}} b {{b1}} c {{b2}}')");
ok(ex.counts.b1===1&&ex.counts.b2===2,'extractSlots 统计每个 slot 出现次数');
ok(ex.order.join()==='b2,b1','extractSlots 保留出现顺序，供乱序场景验证');
let forms=A.ev("Article.inflections('address')");
ok(forms.indexOf('addresses')>=0,'词形工具生成 address → addresses');
ok(A.ev("Article.inflections('plan').indexOf('planned')")>=0,'词形工具生成双写辅音 planned');
ok(A.ev("Article.inflections('make').indexOf('making')")>=0,'词形工具生成 make → making');

console.log('\n=== 2. 乱序 slot 解析通过且身份保留 ===');
const B=makeCtx();
B.ev('Store.reset();');
B.ctx.j=shuffled();
B.ev("Article.state().words=['address','interest','sound']");
let p=B.ev("Article.parseArticle(JSON.stringify(j),Article.state().words)");
ok(!!p,'乱序 slot 数据仍解析成功（顺序不再是判定依据）');
ok(p&&p.blanks[0].slot==='b1'&&p.blanks[0].answer==='address','blanks[0] 保持 b1/address 身份');
ok(p&&p.blanks[1].slot==='b2'&&p.blanks[1].answer==='interest','blanks[1] 保持 b2/interest 身份');
ok(p&&p.blanks[2].paragraph===2,'paragraph 索引正确记录');
ok(p&&p.compat!==true,'新协议不标记为兼容数据');

console.log('\n=== 3. 同段多空与非法 slot 拦截 ===');
const C=makeCtx();
C.ev('Store.reset();');
let same=shuffled();
same.paragraphs=['We had to {{b2}} the cost and {{b1}} the risk together.','It was {{b3}} reasoning.'];
C.ctx.okj=same;
let p2=C.ev("Article.parseArticle(JSON.stringify(okj),['address','interest','sound'])");
ok(!!p2,'同一段落两个 slot 解析通过');
let dup=shuffled(); dup.paragraphs[1]='She did not {{b1}} the risk and {{b1}} the cost.';
C.ctx.bad=dup;
ok(C.ev("Article.parseArticle(JSON.stringify(bad),['address','interest','sound'])")===null,'slot 重复被拒绝');
let miss=shuffled(); miss.paragraphs[1]='She did not the risk until the letter arrived.';
C.ctx.bad=miss;
ok(C.ev("Article.parseArticle(JSON.stringify(bad),['address','interest','sound'])")===null,'slot 缺失被拒绝');
let extra=shuffled(); extra.paragraphs[0]+=' They made {{b4}} choice.';
C.ctx.bad=extra;
ok(C.ev("Article.parseArticle(JSON.stringify(bad),['address','interest','sound'])")===null,'正文多余 slot 被拒绝');
let blankNoSlot=shuffled(); delete blankNoSlot.blanks[0].slot;
C.ctx.bad=blankNoSlot;
ok(C.ev("Article.parseArticle(JSON.stringify(bad),['address','interest','sound'])")===null,'blank 缺少 slot 字段被拒绝');

console.log('\n=== 4. 词形与答案泄漏 ===');
const D=makeCtx();
D.ev('Store.reset();');
let infl=shuffled();
infl.paragraphs[1]='She did not {{b1}} the risk until the letter arrived.';
infl.blanks[0].surface='access';
D.ctx.j=infl;
ok(D.ev("Article.parseArticle(JSON.stringify(j),['address','interest','sound'])")===null,'surface 与 answer 词形不相容被拒绝');
let good=shuffled(); good.blanks[0].surface='addresses';
D.ctx.j=good;
let p3=D.ev("Article.parseArticle(JSON.stringify(j),['address','interest','sound'])");
ok(!!p3&&p3.blanks[0].surface==='addresses','相容词形 addresses 被接受并保留');
let leak=shuffled();
leak.paragraphs[2]='His addresses were sound enough to convince the whole class.'.replace('addresses','{{b3}}')+' Yet another address was mentioned.';
D.ctx.j=leak;
ok(D.ev("Article.parseArticle(JSON.stringify(j),['address','interest','sound'])")===null,'正文残留目标词（含变形）被拒绝');

console.log('\n=== 5. 旧 ____ 格式兼容 ===');
const E=makeCtx();
E.ev('Store.reset();');
let old={
  title:'Legacy',theme:'test',
  paragraphs:['We had to ____ the problem.','It was a ____ decision.','Please ____ the form.'],
  translation:'旧格式',
  blanks:['address','sound','access'].map((w,i)=>({
    no:i+1,answer:w,sense_id:'',meaning:'义',options:[w,'a','b','c'],reason:'r'
  }))
};
E.ctx.old=old;
let p4=E.ev("Article.parseArticle(JSON.stringify(old),['address','sound','access'])");
ok(!!p4,'旧 ____ 格式仍可解析（旧缓存不白屏）');
ok(p4&&p4.compat===true,'旧数据被标记为兼容');
ok(p4&&p4.paragraphs.join(' ').indexOf('{{b1}}')>=0,'旧格式升级为 slot 标记');
ok(p4&&p4.blanks.every(b=>!!b.slot&&!!b.surface),'旧 blanks 补齐 slot/surface 字段');

console.log('\n=== 6. 按 slot 定位渲染 ===');
const F=makeCtx();
F.ev('Store.reset();');
F.ctx.j=shuffled();
let pa=F.ev("Article.parseArticle(JSON.stringify(j),['address','interest','sound'])");
F.ctx.pa=pa;
let reading=F.ev('Article.textOf(pa,"reading")');
ok(reading.indexOf('<mark class="ar-hl">interest</mark>')<reading.indexOf('<mark class="ar-hl">address</mark>'),
  '通读阶段按 slot 还原：b2 的 interest 出现在 b1 的 address 之前');
ok(reading.indexOf('{{b')<0,'通读阶段不留原始 slot 标记');
let ans=F.ev('Article.textOf(pa,"answer","b1")');
ok(ans.indexOf('<span class="ar-slot">____</span>')>=0,'填词阶段当前空 b1 显示为待填');
ok(ans.indexOf('<span class="ar-locked">interest</span>')<ans.indexOf('<span class="ar-slot">____</span>'),
  '填词阶段其它空显示为灰色答案，不抢焦');
ok(F.ev('Article.slotSentence(pa,"b1")').indexOf('{{b1}}')>=0,'slotSentence 命中的是 b1 所在句');
ok(F.ev('Article.slotSentence(pa,"b1")').indexOf('{{b2}}')<0,'slotSentence 不含其它空的句子');
let res=F.ev('Article.textOf(pa,"result")');
ok(res.indexOf('<mark class="ar-hl">address</mark>')>=0,'结果阶段还原词典答案');

console.log('\n=== 7. 乱序下 FSRS 回流写回正确词 ===');
const G=makeCtx();
G.ev('Store.reset();');
G.ctx.j=shuffled();
let pg=G.ev("Article.parseArticle(JSON.stringify(j),['address','interest','sound'])");
let sid=G.ev("LEX.filter(function(x){return x.w==='address';})[0].senses[0].sense_id");
pg.blanks[0].sense_id=sid;
G.ctx.pg=pg;
G.ev("Article.state().article=pg; Article.state().stage='answer'; Article.state().idx=0; Article.state().picked=[]; Article.state().rated=[];");
G.ev('Article._render()');
ok(G.el('arBody').innerHTML.indexOf('空位 b1')>=0,'填词页显示当前空位身份 b1');
ok(G.el('arBody').innerHTML.indexOf('<span class="ar-slot">____</span>')>=0 &&
   G.el('arBody').innerHTML.indexOf('<mark class="ar-hl">address</mark>')<0,
   '当前空 b1 显示为待填，未以高亮形式暴露答案');
G.ev('Article.pick(0); Article.rate(3);');
ok(G.ev("!!Store.load().cards['"+sid+"']")===true,'乱序场景仍写回 address 的 sense_id，不串到 b2 的词');
G.ev('Article.next()');
ok(G.ev('Article.state().idx')===1,'进入下一题后索引推进');
G.ev('Article._render()');
ok(G.el('arBody').innerHTML.indexOf('空位 b2')>=0,'第二题显示空位 b2');

console.log('\n=== 8. 离线降级输出统一 slot 协议 ===');
const H=makeCtx();
H.ev('Store.reset();');
H.ctx.ws=H.ev("Article.pickWords(4)");
let off=H.ev('Article.localFallback(ws)');
ok(off.blanks.every((b,i)=>b.slot==='b'+i),'离线包 slot 从 b0 起连续且唯一（b0 为引导句空位）');
ok(off.blanks.every((b,i)=>off.paragraphs[b.paragraph]&&off.paragraphs[b.paragraph].indexOf('{{'+b.slot+'}}')>=0),'离线包段落索引指向含 slot 的段落');
ok(off.blanks.every(b=>off.paragraphs.filter(p=>p.indexOf('{{'+b.slot+'}}')>=0).length===1),'离线包每个 slot 在正文恰好出现一次');
ok(off.blanks.every(b=>!!b.surface),'离线包记录文中实际词形');
ok(H.ev('Article.textOf(Article.localFallback(ws),"reading")').indexOf('{{b')<0,'离线包渲染不残留 slot 标记');

console.log('\n结果：'+PASS+' 通过 / '+FAIL+' 失败');
process.exitCode=FAIL?1:0;
