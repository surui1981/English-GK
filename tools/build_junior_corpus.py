#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""拾词 · 初中词表语料归一化

把人工分组的 words_*.txt（word|unit|theme）合并成一份可复现的语料文件，
顺带做四件事：清洗非法词形、按（册, 单元）排序、全局去重、统计缺口。

词表为自建分组（主题相近的词十词一组），不映射任何教材的单元编排；
单词拼写与音标属事实性信息，释义与例句一律自研，见 senses/ 目录。

用法：python tools/build_junior_corpus.py
输出：data/corpus/junior/words.json
"""
import os
import re
import json
from collections import OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'data', 'corpus', 'junior')
OUT = os.path.join(SRC, 'words.json')

# 册次顺序：数值用于排序与「课本进度」口径
BOOKS = [
    ('7a', '七年级上', 1),
    ('7b', '七年级下', 2),
    ('8a', '八年级上', 3),
    ('8b', '八年级下', 4),
    ('9', '九年级', 5),
]

WORD_RE = re.compile(r"^[A-Za-z][A-Za-z'\-]*$")


def parse_file(path):
    """读取一份词表：word|unit|theme；跳过注释与空行"""
    rows = []
    bad = []
    with open(path, encoding='utf-8') as f:
        for lineno, line in enumerate(f, 1):
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            parts = [x.strip() for x in line.split('|')]
            if len(parts) != 3:
                bad.append((os.path.basename(path), lineno, line, '字段数不是 3'))
                continue
            w, unit, theme = parts
            if not WORD_RE.match(w):
                bad.append((os.path.basename(path), lineno, line, '词形非法'))
                continue
            try:
                unit = int(unit)
            except ValueError:
                bad.append((os.path.basename(path), lineno, line, '单元号不是整数'))
                continue
            rows.append((w, unit, theme))
    return rows, bad


def main():
    words = []
    seen = {}
    bad_all = []
    for code, label, order in BOOKS:
        path = os.path.join(SRC, 'words_%s.txt' % code)
        if not os.path.exists(path):
            print('  缺少 %s' % path)
            continue
        rows, bad = parse_file(path)
        bad_all.extend(bad)
        # 同一册内按单元号稳定排序，保留人工给的词序
        rows.sort(key=lambda r: r[1])
        kept = 0
        for w, unit, theme in rows:
            key = w.lower()
            if key in seen:
                continue
            seen[key] = True
            words.append(OrderedDict([
                ('w', w),
                ('book', code),
                ('bookLabel', label),
                ('bookOrder', order),
                ('unit', unit),
                ('theme', theme),
            ]))
            kept += 1
        print('  %-6s %-6s 收录 %3d 词（原始 %3d）' % (label, code, kept, len(rows)))

    if bad_all:
        print('\n  丢弃 %d 行：' % len(bad_all))
        for f, ln, txt, why in bad_all[:20]:
            print('    %s:%d %s ← %s' % (f, ln, txt, why))

    units = OrderedDict()
    for x in words:
        units.setdefault((x['book'], x['unit']), []).append(x['w'])

    data = OrderedDict([
        ('meta', OrderedDict([
            ('name', '初中英语核心词表'),
            ('subtitle', '按册次与主题分组 · 十词一单元 · 自建分组'),
            ('version', 1),
            ('wordCount', len(words)),
            ('unitCount', len(units)),
            ('bookCount', len(BOOKS)),
            ('source', '自建词表：按初中常见主题人工分组，覆盖课标三级范围内的常用词'),
            ('grouping', '按主题相近十词一组，单元号为自建编号，不对应任何教材的单元编排'),
            ('copyright', '词表为自建分组；单词拼写与音标属事实性信息；释义与例句全部自研，不采用教材或词典原文'),
        ])),
        ('books', [OrderedDict([('code', c), ('label', l), ('order', o),
                                ('wordCount', sum(1 for x in words if x['book'] == c))])
                   for c, l, o in BOOKS]),
        ('words', words),
    ])
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print('\n  合计 %d 词 / %d 册 / %d 单元 → %s'
          % (len(words), len(BOOKS), len(units), os.path.relpath(OUT, ROOT)))


if __name__ == '__main__':
    main()
