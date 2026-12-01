#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""拾词 · 资料迁移器：data/product/*.json → data/packs/<stage>/

统一主键为 w（保留 headword 作向后兼容），把高考现有资料迁入 gaokao 包。
迁移是可重复的：每次运行都从 data/product 重新生成，不手工改产物。

用法：
  python tools/migrate_to_pack.py            # 迁移 gaokao
  python tools/migrate_to_pack.py gaokao     # 同上
"""
import os
import sys
import json
from collections import OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRODUCT = os.path.join(ROOT, 'data', 'product')

# 源文件 → 目标文件。目标文件保持源结构，仅补 w 主键。
MAP = [
    ('context_book.json', 'words.json'),
    ('colloc_book.json', 'collocations.json'),
    ('quiz_book.json', 'quizzes.json'),
    ('trap_variants.json', 'traps.json'),
    ('highfreq688.json', 'highfreq.json'),
    ('plan_book.json', 'plans.json'),
    ('word_coverage.json', 'coverage.json'),
    ('ai_paraphrase.json', 'paraphrases.json'),
]


def load(name):
    p = os.path.join(PRODUCT, name)
    if not os.path.exists(p):
        return None
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def normalize_word(obj):
    """给单条词记录补 w 主键（从 headword / w 取），保留原字段。"""
    if not isinstance(obj, dict):
        return obj
    if not obj.get('w'):
        if obj.get('headword'):
            obj['w'] = obj['headword']
        elif obj.get('word'):
            obj['w'] = obj['word']
    return obj


def normalize(data):
    """对常见容器做主键补齐，不破坏其它字段。"""
    if isinstance(data, list):
        return [normalize_word(x) for x in data]
    if isinstance(data, dict):
        out = OrderedDict()
        for k, v in data.items():
            if k in ('words', 'questions', 'units', 'items'):
                out[k] = [normalize_word(x) for x in v] if isinstance(v, list) else v
            else:
                out[k] = v
        return out
    return data


def stats(data):
    if isinstance(data, dict):
        for key in ('words', 'questions', 'units', 'items'):
            if isinstance(data.get(key), list):
                return '%s=%d' % (key, len(data[key]))
    if isinstance(data, list):
        return 'list=%d' % len(data)
    return 'n/a'


def main():
    stage = sys.argv[1] if len(sys.argv) > 1 else 'gaokao'
    outdir = os.path.join(ROOT, 'data', 'packs', stage)
    if not os.path.isdir(outdir):
        print('目标包目录不存在:', outdir)
        sys.exit(1)
    print('迁移 →', outdir)
    for src, dst in MAP:
        data = load(src)
        if data is None:
            print('  跳过（源缺失）', src)
            continue
        data = normalize(data)
        with open(os.path.join(outdir, dst), 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
        print('  %-24s → %-22s %s' % (src, dst, stats(data)))
    print('完成。')


if __name__ == '__main__':
    main()
