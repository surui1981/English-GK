/* 学段资料包校验：检查 manifest / profile / 主键 w / 数量一致性
 * 运行：node tools/validate_pack.js [stage]
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const PACKS = path.join(ROOT, 'data', 'packs');
let PASS = 0, FAIL = 0;
function ok(c, m){ if(c){PASS++;console.log('  PASS  '+m);}else{FAIL++;console.log('  FAIL  '+m);} }
function readJSON(p){ try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch(e){ return null; } }

const manifest = readJSON(path.join(PACKS, 'manifest.json'));
console.log('\n=== manifest ===');
ok(!!manifest, 'manifest.json 可读');
ok(manifest && Array.isArray(manifest.stages) && manifest.stages.length >= 2, '至少含两个学段');
ok(manifest && manifest.stages.some(s => s.id === 'gaokao'), '含高考学段');
ok(manifest && manifest.stages.some(s => s.id === 'junior'), '含初中样例包');
ok(manifest && manifest.stages.some(s => s.id === 'primary'), '含小学学段');

/* 默认校验清单中所有已建包的学段；传参可只校验单个学段 */
const stages = process.argv[2] ? [process.argv[2]]
  : (manifest ? manifest.stages.filter(s =>
      fs.existsSync(path.join(PACKS, s.dir || s.id, 'profile.json'))).map(s => s.id) : []);
stages.forEach(stage => {
  console.log('\n=== 学段：' + stage + ' ===');
  const dir = path.join(PACKS, stage);
  const profile = readJSON(path.join(dir, 'profile.json'));
  ok(!!profile, stage + ' profile.json 可读');
  if (!profile) return;
  ok(profile.stage === stage, stage + ' profile.stage 与目录一致');
  ok(!!profile.label && !!profile.examDate, stage + ' 含 label / examDate');
  ok(profile.tiers && profile.tiers.free && profile.tiers.materials && profile.tiers.all,
    stage + ' 含三档分层配置');
  ok(profile.copy && !!profile.copy.countdown, stage + ' 含首页倒计时文案');

  const files = profile.dataFiles || {};
  Object.keys(files).forEach(key => {
    const fp = path.join(dir, files[key]);
    const d = readJSON(fp);
    ok(!!d, stage + ' ' + key + ' 数据文件可读（' + files[key] + '）');
    if (!d) return;
    const arr = d.words || d.questions || d.items || (Array.isArray(d) ? d : null);
    if (arr) {
      const withW = arr.filter(x => x && (x.w || x.headword || x.word)).length;
      ok(withW === arr.length, stage + ' ' + key + ' 每条记录有主键（' + arr.length + ' 条）');
      const withWField = arr.filter(x => x && x.w).length;
      ok(withWField === arr.length, stage + ' ' + key + ' 主键统一为 w（' + withWField + '/' + arr.length + '）');
    }
  });
});

console.log('\n结果：' + PASS + ' 通过 / ' + FAIL + ' 失败');
process.exitCode = FAIL ? 1 : 0;
