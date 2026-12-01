/* 首页问候语专项验证：时段问候 + 手机号脱敏 + 游客/登录态
 * 运行：node tools/test_greeting.js
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const script = read('prototype/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
const HTML = read('app/index.html');
const BOOT = read('app/js/boot.js');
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
/* 注入可控 Date：hours 固定返回指定小时 */
function makeCtx(hours){
  const els={}, store={};
  class FakeDate extends Date {
    constructor(...a){ super(...(a.length?a:[Date.now()])); }
    getHours(){ return hours; }
  }
  const document={ getElementById(id){return els[id]||(els[id]=mk(id));},
    querySelector(){return mk('q');}, querySelectorAll(){return [];},
    createElement(t){return mk(t);}, addEventListener(){},
    body:mk('body'), documentElement:mk('html'), visibilityState:'visible', readyState:'complete' };
  const ctx={ console, document, Symbol, Date:FakeDate,
    localStorage:{ getItem(k){return k in store?store[k]:null;}, setItem(k,v){store[k]=String(v);}, removeItem(k){delete store[k];} },
    sessionStorage:{ getItem(){return null;}, setItem(){}, removeItem(){} },
    URL:global.URL, location:{href:'https://x.com/',origin:'https://x.com',assign(){}}, history:{replaceState(){}},
    setTimeout(){return 0;},clearTimeout(){},setInterval(){return 0;},clearInterval(){},requestAnimationFrame(){return 0;},
    Promise,parseInt,parseFloat,isFinite,alert(){},confirm(){return true;},print(){} };
  ctx.window=ctx; ctx.globalThis=ctx;
  vm.createContext(ctx); vm.runInContext(script,ctx,{filename:'index.html'});
  return {ctx, ev:e=>vm.runInContext(e,ctx), el:id=>document.getElementById(id)};
}

console.log('\n=== 1. 源码结构 ===');
ok(HTML.indexOf('id="cdGreet"') >= 0, '首页问候语有 cdGreet id 供动态更新');
ok(BOOT.indexOf('function greetWord') >= 0, '含时段问候函数');
ok(BOOT.indexOf('function maskPhone') >= 0, '含手机号脱敏函数');
ok(BOOT.indexOf('renderGreeting(session)') >= 0, 'renderAuthUI 调用问候语刷新');
ok(HTML.indexOf('林同学') < 0, '不再写死假名「林同学」');

console.log('\n=== 2. 时段问候映射 ===');
const cases = [
  [3, '夜深了'], [6, '早上好'], [10, '早上好'], [12, '中午好'],
  [15, '下午好'], [19, '晚上好'], [23, '晚上好']
];
cases.forEach(([h, want]) => {
  const c = makeCtx(h);
  ok(c.ev('window.__greet.word()') === want, h + ' 点 → ' + want);
});

console.log('\n=== 3. 手机号脱敏 ===');
const M = makeCtx(19);
const masks = [
  ['13800138000', '138****8000'],
  ['13912345678', '139****5678'],
  ['138-0013-8000', '138****8000'],
  ['1234567', '123****4567'],
  ['123', '123']
];
masks.forEach(([inV, want]) => {
  const got = M.ev("window.__greet.mask(" + JSON.stringify(inV) + ")");
  ok(got === want, inV + ' → ' + want + '（实际 ' + got + '）');
});

console.log('\n=== 4. 游客态通用问候 ===');
const G = makeCtx(19);
G.ev('window.__greet.render(null)');
ok(G.el('cdGreet').textContent === '晚上好，同学', '游客显示「晚上好，同学」');
const G2 = makeCtx(9);
G2.ev('window.__greet.render(null)');
ok(G2.el('cdGreet').textContent === '早上好，同学', '游客早上显示「早上好，同学」');

console.log('\n=== 5. 登录态脱敏问候 ===');
const L = makeCtx(19);
L.ev('window.__greet.render({user:{phone:"13800138000"}})');
ok(L.el('cdGreet').textContent === '晚上好，138****8000', '登录用户显示脱敏手机号');
const L2 = makeCtx(9);
L2.ev('window.__greet.render({user:{phone_number:"13912345678"}})');
ok(L2.el('cdGreet').textContent === '早上好，139****5678', 'phone_number 字段兼容');
const L3 = makeCtx(15);
L3.ev('window.__greet.render({user:{name:"测试同学"}})');
ok(L3.el('cdGreet').textContent === '下午好，同学', '登录但无手机号回退到通用问候');

console.log('\n=== 6. 不泄漏完整手机号 ===');
const S = makeCtx(19);
S.ev('window.__greet.render({user:{phone:"13800138000"}})');
ok(S.el('cdGreet').textContent.indexOf('13800138000') < 0, '页面问候语不含完整手机号');
ok(S.el('cdGreet').textContent.indexOf('****') >= 0, '页面问候语含脱敏星号');

console.log('\n结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
process.exitCode = FAIL ? 1 : 0;
