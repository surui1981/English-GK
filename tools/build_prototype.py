#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
拾词 · 构建器（多文件源码 → 单文件原型）

源码在 app/：
  app/index.html      页面骨架（含登录门禁）
  app/styles.css      样式
  app/js/config.js    云服务公开配置
  app/js/cloud.js     Auth + Database 适配层
  app/js/fsrs.js      FSRS 引擎 + Store（源：prototype/src/fsrs.js）
  app/js/lex.js       义项级词库（源：prototype/src/lex.js）
  app/js/data.js      学段资料包索引（源：data/packs/*/profile.json）
  app/js/data/pack-*.js  各学段词条数据包（源：data/packs/<stage>/*.json）
  app/js/app.js       页面交互
  app/js/boot.js      启动编排（登录门禁 + 云端恢复）

本脚本做两件事：
  1) 从数据源刷新 app/js/{fsrs,lex}.js 与 app/js/data.js + app/js/data/pack-*.js
  2) 把 app/ 组装成 prototype/index.html 单文件包（便于离线分发与端到端测试）

成书数据按学段拆包：app/js/data.js 只留清单与配置（很小），
词条数据按学段写到 app/js/data/pack-<stage>.js，首屏只下载当前学段那一份。
单文件包里去掉 CDN 的 <script src>：测试环境用替身注入 WorkBuddyCloud。
输入: app/**, prototype/src/**, data/packs/**
输出: app/js/{fsrs,lex,data}.js, app/js/data/pack-*.js, prototype/index.html
"""
import os
import re
import json
import shutil
from collections import OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, 'app')
SRC = os.path.join(ROOT, 'prototype', 'src')
PAGE = os.path.join(ROOT, 'prototype', 'index.html')

# 学段分包加载器：随 data.js 一起生成。
#
# 为什么用同步 document.write 而不是 fetch + Promise：
#   下游 stage.js / app.js / fsrs.js 都按「CTX_* 全局在脚本执行时就绪」的旧契约读数据，
#   改成异步会把整个启动链路（Stage.init → 启动流程 → 首页渲染）都变成异步，
#   回归面远大于收益。document.write 在解析期注入同源 script 是同步的，
#   顺序保证与原来的单个 data.js 完全一致，stage.js / boot.js 不用改。
#
#   单文件原型（prototype/index.html）已经把三个学段的包全部内联，
#   加载器发现 window.STAGE_PACKS[stage] 已就位就直接返回，不会发起分包请求。
LOADER_JS = r"""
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
"""


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def write(p, s):
    with open(p, 'w', encoding='utf-8') as f:
        f.write(s)


def refresh_data():
    """从学段资料包刷新生成物，避免手改被覆盖。

    多学段解耦：data/packs/<stage>/ 每包含 profile.json + 统一词表（主键 w）。
    产出的 data.js 含：
      STAGE_MANIFEST  学段清单
      STAGE_PROFILES  各学段 profile 字典
      STAGE_PACK_PATHS 各学段分包脚本的相对路径
      STAGE_PACKS     已加载的学段包（分包脚本写入；data.js 不再重复内联词条）
    各学段词条数据另写到 app/js/data/pack-<stage>.js：
      原来三学段的词条 + 默认学段的 CTX_* 别名全挤在一个 data.js 里，
      首屏要下全量（22.9 MB）；拆开后每个用户只下自己学段那一份。
    """
    for name in ('fsrs.js', 'lex.js'):
        shutil.copyfile(os.path.join(SRC, name), os.path.join(APP, 'js', name))

    packs_root = os.path.join(ROOT, 'data', 'packs')
    manifest_path = os.path.join(packs_root, 'manifest.json')
    if not os.path.exists(manifest_path):
        raise SystemExit('缺少 data/packs/manifest.json，请先运行资料迁移')
    manifest = json.load(open(manifest_path, encoding='utf-8'))

    COVERAGE_KEYS = ('w', 'ipa', 'pos', 'theme', 'tier', 'deep', 'sense_count', 'is_phrase')

    def coverage_slim(data):
        slim = lambda w: {k: w[k] for k in COVERAGE_KEYS if k in w}
        all_words = [slim(w) for w in data.get('words', [])]
        required = [w for w in all_words if w.get('tier') == 'required']
        recommended = [w for w in all_words if w.get('tier') == 'recommended']
        return OrderedDict([
            ('meta', data.get('meta', {})),
            ('all', all_words),
            ('required', required),
            ('recommended_sample', recommended[:80]),
            ('recommended_total', len(recommended)),
        ])

    profiles = OrderedDict()
    packs = OrderedDict()
    for stage_info in manifest.get('stages', []):
        stage = stage_info['id']
        sdir = os.path.join(packs_root, stage_info.get('dir', stage))
        profile_path = os.path.join(sdir, 'profile.json')
        if not os.path.exists(profile_path):
            continue
        profile = json.load(open(profile_path, encoding='utf-8'))
        profiles[stage] = profile
        pack = OrderedDict()
        for key, fname in (profile.get('dataFiles') or {}).items():
            fpath = os.path.join(sdir, fname)
            if not os.path.exists(fpath):
                continue
            d = json.load(open(fpath, encoding='utf-8'))
            if key == 'coverage':
                pack[key] = coverage_slim(d)
            elif key == 'lex' and isinstance(d, dict) and 'words' in d:
                # LEX 是数组；lex.json 沿用 {meta, words} 封装，打包时解包
                pack[key] = d['words']
            else:
                pack[key] = d
        packs[stage] = pack

    # --- 各学段分包：app/js/data/pack-<stage>.js ---
    pack_dir = os.path.join(APP, 'js', 'data')
    if os.path.isdir(pack_dir):
        for stale in os.listdir(pack_dir):
            if stale.startswith('pack-') and stale.endswith('.js'):
                os.remove(os.path.join(pack_dir, stale))
    if not os.path.isdir(pack_dir):
        os.makedirs(pack_dir)
    paths = OrderedDict()
    for stage, pack in packs.items():
        rel = 'js/data/pack-%s.js' % stage
        paths[stage] = rel
        body = [
            '/* 学段资料包 · %s · 由 tools/build_prototype.py 从 data/packs 生成，请勿手改 */'
            % (profiles[stage].get('label') or stage),
            'window.STAGE_PACKS = window.STAGE_PACKS || {};',
            'window.STAGE_PACKS[%s] = %s;' % (json.dumps(stage), json.dumps(pack, ensure_ascii=False)),
        ]
        write(os.path.join(APP, rel.replace('/', os.sep)), '\n'.join(body) + '\n')

    # --- 瘦索引：app/js/data.js ---
    lines = [
        '/* 学段资料包索引 · 由 tools/build_prototype.py 从 data/packs 生成，请勿手改 */',
        '/* 词条数据按学段拆到 js/data/pack-<stage>.js，首屏只下载当前学段那一份 */',
        'var STAGE_MANIFEST = %s;' % json.dumps(manifest, ensure_ascii=False),
        'var STAGE_PROFILES = %s;' % json.dumps(profiles, ensure_ascii=False),
        'var STAGE_PACK_PATHS = %s;' % json.dumps(paths, ensure_ascii=False),
        LOADER_JS.strip(),
        '/* 已加载的学段包：分包脚本写入这里，stage.js 据此重绑定 CTX_* */',
        'var STAGE_PACKS = window.STAGE_PACKS || {};',
    ]
    write(os.path.join(APP, 'js', 'data.js'), '\n'.join(lines) + '\n')


def build_bundle():
    html = read(os.path.join(APP, 'index.html'))

    # 1) 内联样式
    css = read(os.path.join(APP, 'styles.css'))
    html, n = re.subn(
        r'<link rel="stylesheet" href="styles\.css">',
        '<style>\n' + css.rstrip() + '\n</style>', html, count=1)
    if n != 1:
        raise SystemExit('app/index.html 中找不到 styles.css 引用')

    # 2) 去掉 CDN SDK（测试环境自行注入替身；线上仍从 app/ 走 CDN）
    html, n = re.subn(
        r'\s*<script src="https://cdn\.jsdelivr\.net/npm/@tencent-ai/workbuddy-cloud-sdk[^>]*></script>',
        '', html, count=1)
    if n != 1:
        raise SystemExit('app/index.html 中找不到云服务 SDK 引用')

    # 3) 内联学段分包（必须排在主脚本之前）
    #    分包脚本负责把词条数据挂到 window.STAGE_PACKS；data.js 里的加载器看到
    #    「当前学段已就位」就不再发起分包请求，单文件原型因此保持自包含、可离线。
    chunk_dir = os.path.join(APP, 'js', 'data')
    chunk_files = sorted(
        f for f in os.listdir(chunk_dir)
        if f.startswith('pack-') and f.endswith('.js')) if os.path.isdir(chunk_dir) else []
    chunk_parts = [
        '/* ==== app/js/data/%s ==== */\n%s' % (f, read(os.path.join(chunk_dir, f)).rstrip())
        for f in chunk_files]

    # 4) 内联全部应用脚本（按 index.html 中声明的顺序）
    scripts = re.findall(r'<script src="js/([^"]+\.js)"></script>', html)
    if not scripts:
        raise SystemExit('app/index.html 中找不到应用脚本引用')
    parts = []
    for name in scripts:
        parts.append('/* ==== app/js/%s ==== */\n%s' % (name, read(os.path.join(APP, 'js', name)).rstrip()))
    inline = '<script>\n' + '\n\n'.join(parts) + '\n</script>'
    if chunk_parts:
        inline = '<script>\n' + '\n\n'.join(chunk_parts) + '\n</script>\n' + inline

    html = re.sub(r'<script src="js/[^"]+\.js"></script>\n?', '', html)
    html = html.replace('</body>', inline + '\n</body>', 1)

    write(PAGE, html)
    return scripts, chunk_files


def main():
    refresh_data()
    scripts, chunk_files = build_bundle()
    size = os.path.getsize(PAGE) / 1024
    print('单文件原型已生成：%s（%.1f KB）' % (PAGE, size))
    print('  内联脚本：' + ', '.join(scripts))
    print('  内联学段分包：' + (', '.join(chunk_files) if chunk_files else '（无）'))
    print('  源码目录：app/（多文件，为唯一可维护源）')
    print('  首屏只加载当前学段的数据包：js/data/pack-<stage>.js')


if __name__ == '__main__':
    main()
