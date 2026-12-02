/* 构建产物一致性：prototype/index.html 与 app/js/data.js 必须与源码同步。
 *
 * 为什么单独成文件而不并进 test_stage_pack：
 *   test_stage_pack 跑的是 app/ 源码，它的结论不应受「产物是否已重建」影响；
 *   但产物一旦过期，线上/单文件版就会跑旧逻辑，所以这项必须单独把关。
 *   拆开之后两件事互不干扰：改代码只需源码测试绿，发版前再确认产物已重建。
 *
 * 运行：node tools/test_build_sync.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
/* 统一换行：Windows 检出后源码可能为 CRLF，而构建脚本按 LF 写出 */
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const json = p => JSON.parse(read(p));

let PASS = 0, FAIL = 0;
function ok(cond, msg) {
  if (cond) { PASS++; console.log('  PASS  ' + msg); }
  else { FAIL++; console.log('  FAIL  ' + msg); }
}

/* 按 build_prototype.py 的规则重建单文件，用于与磁盘上的产物逐字节比对 */
function buildExpectedBundle() {
  let html = read('app/index.html');
  const css = read('app/styles.css');

  const linkRe = /<link rel="stylesheet" href="styles\.css">/;
  if (!linkRe.test(html)) throw new Error('app/index.html 中找不到 styles.css 引用');
  html = html.replace(linkRe, () => '<style>\n' + css.replace(/\s+$/, '') + '\n</style>');

  html = html.replace(
    /\s*<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@tencent-ai\/workbuddy-cloud-sdk[^>]*><\/script>/,
    '');

  const scripts = Array.from(html.matchAll(/<script src="js\/([^"]+\.js)"><\/script>/g)).map(m => m[1]);
  if (!scripts.length) throw new Error('app/index.html 中找不到应用脚本引用');

  const parts = scripts.map(n =>
    '/* ==== app/js/' + n + ' ==== */\n' + read('app/js/' + n).replace(/\s+$/, ''));
  const inline = '<script>\n' + parts.join('\n\n') + '\n</script>';

  html = html.replace(/<script src="js\/[^"]+\.js"><\/script>\n?/g, '');
  html = html.replace('</body>', () => inline + '\n</body>');
  return { html, scripts };
}

/* 从 data.js 取一个 `var X = {...};` 的值（构建脚本按单行 JSON 写出） */
function grabVar(name) {
  const m = read('app/js/data.js').match(new RegExp('^var ' + name + ' = (.+);$', 'm'));
  return m ? JSON.parse(m[1]) : null;
}

console.log('\n=== 1. 单文件原型与源码一致 ===');
const expected = buildExpectedBundle();
const actual = read('prototype/index.html');

ok(expected.scripts.length === 10, 'app/index.html 声明 10 个应用脚本（' + expected.scripts.join(',') + '）');
ok(actual === expected.html, 'prototype/index.html 与 app/ 拼接结果逐字节一致');

if (actual !== expected.html) {
  let i = 0;
  while (i < actual.length && i < expected.html.length && actual[i] === expected.html[i]) i++;
  const from = Math.max(0, i - 60);
  console.log('        首个差异位置 ' + i + '（产物 ' + actual.length + ' 字符 / 期望 ' + expected.html.length + ' 字符）');
  console.log('        产物：…' + actual.slice(from, i + 60).replace(/\n/g, '⏎') + '…');
  console.log('        期望：…' + expected.html.slice(from, i + 60).replace(/\n/g, '⏎') + '…');
  console.log('        → 请运行：python tools/build_prototype.py');
}

console.log('\n=== 2. data.js 与各学段数据包一致 ===');
const manifest = json('data/packs/manifest.json');
const packs = grabVar('STAGE_PACKS');
const profiles = grabVar('STAGE_PROFILES');
ok(!!packs && !!profiles, 'data.js 内含 STAGE_PACKS 与 STAGE_PROFILES');

manifest.stages.forEach(s => {
  const dir = 'data/packs/' + (s.dir || s.id);
  const wordsFile = dir + '/words.json';
  if (!fs.existsSync(path.join(ROOT, wordsFile))) return;
  const src = json(wordsFile);
  const got = packs && packs[s.id] && packs[s.id].words && packs[s.id].words.words;
  ok(!!got && got.length === src.words.length, s.id + ' 词数与 data/packs 一致（' + src.words.length + '）');

  const qFile = dir + '/quizzes.json';
  if (fs.existsSync(path.join(ROOT, qFile))) {
    const qs = json(qFile).questions;
    const gotQ = packs && packs[s.id] && packs[s.id].quizzes && packs[s.id].quizzes.questions;
    ok(!!gotQ && gotQ.length === qs.length, s.id + ' 题数与 data/packs 一致（' + qs.length + '）');
  }

  const prof = json(dir + '/profile.json');
  ok(profiles && profiles[s.id] && profiles[s.id].totalWords === prof.totalWords,
    s.id + ' profile.totalWords 一致（' + prof.totalWords + '）');
});

console.log('\n=== 3. 教材原件不入库 ===');
ok(read('.gitignore').indexOf('data/corpus/_raw_fltrp/') >= 0, '.gitignore 排除 data/corpus/_raw_fltrp/（教材原件仅留在本机）');

/* 不依赖原件是否存在：只断言待入库的语料目录里不该出现 xlsx 等原件 */
function listXlsx(dir) {
  const out = [];
  (function walk(d) {
    if (!fs.existsSync(d)) return;
    fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
      const full = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== '_raw_fltrp') walk(full); }
      else if (/\.(xlsx|xls|doc|docx)$/i.test(e.name)) out.push(path.relative(ROOT, full));
    });
  })(path.join(ROOT, dir));
  return out;
}
const leaked = listXlsx('data/corpus');
ok(leaked.length === 0, 'data/corpus 下无教材原件待入库（发现 ' + leaked.length + ' 个）');
if (leaked.length) console.log('        ' + leaked.slice(0, 10).join('\n        '));

console.log('\n结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
process.exit(FAIL ? 1 : 0);
