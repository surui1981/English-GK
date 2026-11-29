/* 后台密码登录 + 两档兑换码 + P0 服务端权威发放验证
 * 运行：node tools/test_admin_auth.js
 * 用 SDK 测试替身验证方法调用链，不连接真实云端、不发真实邮件。
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

const HTML = read('prototype/index.html');
const script = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
const ADMIN = read('app/admin/index.html');
const CLOUD_SRC = read('app/js/cloud.js');
const APP_SRC = read('app/js/app.js');

let PASS = 0, FAIL = 0;
function ok(cond, msg){ if(cond){PASS++;console.log('  PASS  '+msg);}else{FAIL++;console.log('  FAIL  '+msg);} }

function makeEl(id){
  return {
    id, _html:'', _text:'', value:'', disabled:false, dataset:{}, style:{},
    classList:{ add(){}, remove(){}, toggle(){}, contains(){return false;} },
    get innerHTML(){return this._html;}, set innerHTML(v){this._html=String(v);},
    get textContent(){return this._text;}, set textContent(v){this._text=String(v);},
    addEventListener(){}, appendChild(c){c.parentNode=this;}, removeChild(){},
    querySelector(){return null;}, querySelectorAll(){return [];}, focus(){}, click(){},
    scrollIntoView(){}
  };
}

/* 记录所有 SDK 调用的替身 */
function makeCloud(calls, session){
  var current = session || null;
  return {
    createWorkBuddyCloud(){
      return {
        auth: {
          getSession(){ return Promise.resolve({ data: current, error: null }); },
          sendOtp(p){ calls.sendOtp.push(p); return Promise.resolve({ data:{ verificationId:'v1', isExistingUser:false }, error:null }); },
          verifyOtp(p){ calls.verifyOtp.push(p); current = { user:{ id:'u-admin', email:p.email } }; return Promise.resolve({ data: current, error:null }); },
          signInWithPassword(p){ calls.pwd.push(p); current = { user:{ id:'u-admin', email:p.email } }; return Promise.resolve({ data: current, error:null }); },
          signOut(){ current = null; return Promise.resolve({ data:null, error:null }); },
        },
        database: {
          from(){ return { select(){return {maybeSingle(){return Promise.resolve({data:null,error:null});}};}, upsert(){return Promise.resolve({data:[],error:null});} }; },
          rpc(name, params){ calls.rpcs.push({name, params}); return Promise.resolve({ data: (calls.rpcResult||{})[name] ?? null, error:null }); }
        }
      };
    }
  };
}

function makeCtx(calls, session){
  const store={};
  const localStorage={ getItem(k){return k in store?store[k]:null;}, setItem(k,v){store[k]=String(v);}, removeItem(k){delete store[k];} };
  const els={};
  const document={ getElementById(id){return els[id]||(els[id]=makeEl(id));}, querySelector(){return makeEl('q');}, querySelectorAll(){return [];}, createElement(t){return makeEl(t);}, addEventListener(){}, body:makeEl('body'), documentElement:makeEl('html'), visibilityState:'visible' };
  const ctx={ console, document, localStorage, WorkBuddyCloud:makeCloud(calls,session), URL:global.URL,
    location:{href:'https://x.com/',origin:'https://x.com',assign(){}}, history:{replaceState(){}},
    setTimeout(){return 0;},clearTimeout(){},setInterval(){return 0;},clearInterval(){},requestAnimationFrame(){return 0;},
    Date,Math,JSON,String,Number,Object,Array,Set,Map,RegExp,Promise,parseInt,parseFloat,
    alert(){},confirm(){return true;},prompt(){return '';} };
  ctx.window=ctx; ctx.globalThis=ctx;
  vm.createContext(ctx);
  vm.runInContext(script, ctx, { filename:'index.html' });
  return { ctx, ev:e=>vm.runInContext(e,ctx), el:id=>document.getElementById(id) };
}
function freshCalls(){ return { sendOtp:[], verifyOtp:[], pwd:[], rpcs:[], rpcResult:{} }; }
const ticks = async () => { for(let i=0;i<8;i++) await new Promise(r=>setImmediate(r)); };

(async function main(){
  console.log('\n=== 1. cloud.js 新增邮箱密码登录方法 ===');
  ok(/function sendEmailCode\(/.test(CLOUD_SRC),'提供邮箱验证码发送方法');
  ok(/function signUpEmailWithPassword\(/.test(CLOUD_SRC),'提供邮箱验证码+设密码开通方法');
  ok(/function signInWithPassword\(/.test(CLOUD_SRC),'提供邮箱密码登录方法');
  ok(/signInWithPassword: signInWithPassword/.test(CLOUD_SRC),'方法已导出到模块 API');

  console.log('\n=== 2. 密码不硬编码在前端 ===');
  ok(!/3911/.test(ADMIN) && !/3911/.test(CLOUD_SRC) && !/3911/.test(APP_SRC),'前端源码无 3911 明文密码');
  ok(/type="password"/.test(ADMIN),'后台使用密码输入框，密码由用户输入');

  console.log('\n=== 3. 邮箱验证码注册 + 设密码链路 ===');
  let calls=freshCalls(); let T=makeCtx(calls);
  T.ev('CloudStore.sendEmailCode("admin@example.com").then(function(r){window.__r=r;});');
  await ticks();
  ok(calls.sendOtp.length===1 && calls.sendOtp[0].email==='admin@example.com','调用 SDK 发送邮箱验证码');
  ok(T.ev('window.__r && window.__r.email')==='admin@example.com','返回目标邮箱');
  T.ev('CloudStore.signUpEmailWithPassword("admin@example.com","123456","3911").then(function(){window.__ok=true;},function(e){window.__err=e.message;});');
  await ticks();
  ok(calls.verifyOtp.length===1,'调用 verifyOtp 完成注册');
  ok(calls.verifyOtp[0].password==='3911','注册时提交用户设置的密码（非前端写死）');
  ok(calls.verifyOtp[0].token==='123456','提交邮箱验证码');
  ok(T.ev('!!CloudStore.getSession()')===true,'注册后建立真实云端 session');

  console.log('\n=== 4. 邮箱 + 密码登录链路 ===');
  calls=freshCalls(); T=makeCtx(calls);
  T.ev('CloudStore.signInWithPassword("admin@example.com","3911").then(function(){window.__ok=true;},function(e){window.__err=e.message;});');
  await ticks();
  ok(calls.pwd.length===1 && calls.pwd[0].email==='admin@example.com','调用 SDK 密码登录');
  ok(calls.pwd[0].password==='3911','提交用户输入的密码');
  ok(T.ev('!!CloudStore.getSession()')===true,'密码登录产生真实 session（is_admin/RPC 可用）');

  console.log('\n=== 5. 后台登录页改造 ===');
  ok(/function login\(\)/.test(ADMIN) && /signInWithPassword/.test(ADMIN),'后台登录走密码登录');
  ok(/function setupAccount\(\)/.test(ADMIN) && /signUpEmailWithPassword/.test(ADMIN),'后台提供首次开通入口');
  ok(/afterAuth/.test(ADMIN) && /bootstrapFirstAdmin/.test(ADMIN) && /isAdmin/.test(ADMIN),'登录后仍经自举+管理员校验');
  ok(!/sendPhoneCode/.test(ADMIN),'后台不再依赖短信验证码');

  console.log('\n=== 6. 两档兑换码 createBatch 传档位 ===');
  calls=freshCalls(); T=makeCtx(calls);
  T.ev('CloudStore.createBatch("春季",20,"备注","materials")');
  await ticks();
  var cb=calls.rpcs.filter(function(r){return r.name==='create_batch';})[0];
  ok(!!cb && cb.params.p_entitlement==='materials','管理员可生成资料包档兑换码');
  T.ev('CloudStore.createBatch("春季",20,"备注","all")');
  await ticks();
  cb=calls.rpcs.filter(function(r){return r.name==='create_batch';}).pop();
  ok(cb.params.p_entitlement==='all','管理员可生成全包档兑换码');

  console.log('\n=== 7. 权益发放服务端权威（P0） ===');
  ok(!/Store\.grantAll\(\)/.test(APP_SRC.slice(APP_SRC.indexOf('function confirmPay'), APP_SRC.indexOf('function renderPay'))),'confirmPay 段落无本地 grantAll');
  ok(!/Store\.grantMaterials\(\)/.test(APP_SRC.slice(APP_SRC.indexOf('function confirmPay'), APP_SRC.indexOf('function renderPay'))),'confirmPay 段落无本地 grantMaterials');
  ok(/输入兑换码解锁/.test(APP_SRC),'扫码页引导兑换码核销');
  calls=freshCalls(); T=makeCtx(calls);
  T.ev('CloudStore.applyFullEntitlement("materials");');
  ok(T.ev('Store.hasMaterials()')===true && T.ev('Store.hasAll()')===false,'materials 档只发资料，不越权开全包');
  T.ev('CloudStore.applyFullEntitlement("all");');
  ok(T.ev('Store.hasAll()')===true,'all 档发全包');

  console.log('\n========== 结果：'+PASS+' 通过 / '+FAIL+' 失败 ==========');
  process.exit(FAIL?1:0);
})().catch(function(e){ console.error(e); process.exit(2); });
