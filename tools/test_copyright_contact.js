/* 版权与咨询信息专项：用户端首页/我的页/后台页脚 / 可点击电话 / 构建产物同步
 * 运行：node tools/test_copyright_contact.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const HTML = read('app/index.html');
const ADMIN = read('app/admin/index.html');
const CSS = read('app/styles.css');
const STAGE = read('app/js/stage.js');
const BOOT = read('app/js/boot.js');
const PROTO = read('prototype/index.html');

let PASS = 0, FAIL = 0;
function ok(cond, msg) {
  if (cond) { PASS++; console.log('  PASS  ' + msg); }
  else { FAIL++; console.log('  FAIL  ' + msg); }
}

console.log('\n=== 1. 用户端版权与联系方式 ===');
ok(HTML.indexOf('© 2026 拾词') >= 0, '用户端包含版权年份与应用名');
ok(HTML.indexOf('保留所有权利') >= 0, '用户端包含权利声明');
ok(HTML.indexOf('王女士') >= 0 && HTML.indexOf('17743059156') >= 0, '用户端包含咨询人与电话');
ok(HTML.indexOf('href="tel:17743059156"') >= 0, '电话为可直接拨打的 tel 链接');
ok(HTML.indexOf('class="home-legal"') >= 0, '首页底部有轻量版权行');
ok(HTML.indexOf('class="about-card"') >= 0, '我的页有版权与咨询卡片');
ok((HTML.match(/href="tel:17743059156"/g) || []).length === 2,
  '首页与我的页各有一个拨号链接');
ok(HTML.indexOf('id="homeLegal"') >= 0, '首页版权行有固定 ID');
const stageLines = STAGE.split('\n').filter(l => /^\s+(gaokao|junior|primary):\s*\[/.test(l));
const stageLastOk = stageLines.length === 3 &&
  stageLines.every(l => /'homeLegal'\],?$/.test(l.trim()));
const pinAt = BOOT.indexOf('ptop.appendChild(legal)');
const hiddenAt = BOOT.indexOf('for (var n = 0; n < mods.length; n++)');
ok(stageLastOk && BOOT.indexOf("var legal = byId('homeLegal')") >= 0 &&
  pinAt > hiddenAt, '版权行在学段布局与隐藏模块沉底后仍固定最后');

console.log('\n=== 2. 后台页脚 ===');
ok(ADMIN.indexOf('© 2026 拾词') >= 0 && ADMIN.indexOf('保留所有权利') >= 0,
  '后台页脚包含同一版权声明');
ok(ADMIN.indexOf('王女士') >= 0 && ADMIN.indexOf('17743059156') >= 0,
  '后台页脚包含咨询人与电话');
ok(ADMIN.indexOf('href="tel:17743059156"') >= 0, '后台电话可点击拨打');

console.log('\n=== 3. 样式与构建同步 ===');
ok(CSS.indexOf('.home-legal') >= 0 && CSS.indexOf('.about-card') >= 0,
  '版权行与咨询卡有独立样式');
ok(PROTO.indexOf('© 2026 拾词') >= 0 && PROTO.indexOf('17743059156') >= 0 &&
  PROTO.indexOf('class="about-card"') >= 0, '单文件构建产物已同步版权与联系方式');
ok(HTML.indexOf('javascript:') < 0 || HTML.indexOf('tel:17743059156') >= 0,
  '拨号使用 tel 协议而非脚本伪链接');

console.log('\n结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
if (FAIL) process.exit(1);
