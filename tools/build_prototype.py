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
  app/js/data.js      成书数据（源：data/product/*.json）
  app/js/app.js       页面交互
  app/js/boot.js      启动编排（登录门禁 + 云端恢复）

本脚本做两件事：
  1) 从数据源刷新 app/js/{fsrs,lex,data}.js
  2) 把 app/ 组装成 prototype/index.html 单文件包（便于离线分发与端到端测试）

单文件包里去掉 CDN 的 <script src>：测试环境用替身注入 WorkBuddyCloud。
输入: app/**, prototype/src/**, data/product/**
输出: app/js/{fsrs,lex,data}.js, prototype/index.html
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
      STAGE_PACKS     各学段数据字典（books/words/... 及 coverage  slim 版）
      CTX_*           默认学段的兼容别名（页面旧代码继续用）
    """
    for name in ('fsrs.js', 'lex.js'):
        shutil.copyfile(os.path.join(SRC, name), os.path.join(APP, 'js', name))

    packs_root = os.path.join(ROOT, 'data', 'packs')
    manifest_path = os.path.join(packs_root, 'manifest.json')
    if not os.path.exists(manifest_path):
        raise SystemExit('缺少 data/packs/manifest.json，请先运行资料迁移')
    manifest = json.load(open(manifest_path, encoding='utf-8'))

    # 兼容别名：pack 数据文件键 → 旧 CTX 变量名
    ALIAS = {
        'words': 'CTX_BOOK',
        'collocations': 'CTX_COLLOC',
        'quizzes': 'CTX_QUIZ',
        'traps': 'CTX_TRAP',
        'highfreq': 'CTX_HIGHFREQ',
        'plans': 'CTX_PLAN',
        'paraphrases': 'CTX_PARAPHRASE',
    }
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

    default = manifest.get('defaultStage', 'gaokao')
    default_pack = packs.get(default, {})
    lines = [
        '/* 学段资料包数据 · 由 tools/build_prototype.py 从 data/packs 生成，请勿手改 */',
        'var STAGE_MANIFEST = %s;' % json.dumps(manifest, ensure_ascii=False),
        'var STAGE_PROFILES = %s;' % json.dumps(profiles, ensure_ascii=False),
        'var STAGE_PACKS = %s;' % json.dumps(packs, ensure_ascii=False),
        '/* 默认学段兼容别名：旧页面代码继续引用 CTX_*；切换学段由 stage.js 重绑定 */',
    ]
    for key, varname in ALIAS.items():
        if key in default_pack:
            lines.append('var %s = %s;' % (varname, json.dumps(default_pack[key], ensure_ascii=False)))
    if 'coverage' in default_pack:
        lines.append('var CTX_COVERAGE = %s;' % json.dumps(default_pack['coverage'], ensure_ascii=False))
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

    # 3) 内联全部应用脚本（按 index.html 中声明的顺序）
    scripts = re.findall(r'<script src="js/([^"]+\.js)"></script>', html)
    if not scripts:
        raise SystemExit('app/index.html 中找不到应用脚本引用')
    parts = []
    for name in scripts:
        parts.append('/* ==== app/js/%s ==== */\n%s' % (name, read(os.path.join(APP, 'js', name)).rstrip()))
    inline = '<script>\n' + '\n\n'.join(parts) + '\n</script>'
    html = re.sub(r'<script src="js/[^"]+\.js"></script>\n?', '', html)
    html = html.replace('</body>', inline + '\n</body>', 1)

    write(PAGE, html)
    return scripts


def main():
    refresh_data()
    scripts = build_bundle()
    size = os.path.getsize(PAGE) / 1024
    print('单文件原型已生成：%s（%.1f KB）' % (PAGE, size))
    print('  内联脚本：' + ', '.join(scripts))
    print('  源码目录：app/（多文件，为唯一可维护源）')


if __name__ == '__main__':
    main()
