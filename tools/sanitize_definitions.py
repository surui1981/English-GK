#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
教材释义体例清洗器（版权红线第 7 条）

`definition_rewrite.py` 里的改写表在**生成器写盘时**生效；本脚本负责另一头：
把仓库里已经存在的数据文件（源素材与产物）就地洗一遍。

两者配合，构��闭环：

    原始素材库（不入库，仅本机）
        ↓ build_*.py  ← 写盘时 rewrite_tree()
    data/product/*.json
        ↓ migrate_to_pack.py / build_junior_pack.py / build_primary_pack.py
    data/packs/*/*.json
        ↓ build_prototype.py
    app/js/data/pack-*.js  →  线上发货

在库数据文件本身也要洗，因为仓库是 Public，未登录即可 raw 下载——
仓库里留着教材编纂体例，等于把「释义直接来自教材」的证据公开挂出去。

本脚本幂等：洗完再洗，输出不变。

用法：
    python tools/sanitize_definitions.py           # 清洗并写回
    python tools/sanitize_definitions.py --check   # 只检查不写回，有残留则非零退出
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from definition_rewrite import rewrite_text  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 需要清洗的目录 / 文件
TARGET_DIRS = [
    os.path.join(ROOT, 'data', 'batch1'),
    os.path.join(ROOT, 'data', 'corpus'),
    os.path.join(ROOT, 'data', 'product'),
    os.path.join(ROOT, 'data', 'packs'),
]
TARGET_FILES = [
    os.path.join(ROOT, 'data', 'batch1_words.json'),
]


def collect():
    out = []
    for d in TARGET_DIRS:
        if not os.path.isdir(d):
            continue
        for dirpath, _dirs, files in os.walk(d):
            for fn in files:
                if fn.endswith('.json') or fn.endswith('.txt'):
                    out.append(os.path.join(dirpath, fn))
    for f in TARGET_FILES:
        if os.path.exists(f):
            out.append(f)
    return sorted(out)


def main():
    check_only = '--check' in sys.argv
    changed = []
    checked = 0
    for path in collect():
        rel = os.path.relpath(path, ROOT)
        # 原文替换而非重新序列化：改写表里的标记不含 JSON 转义字符
        # （无 " 与 \），所以原文替换与结构化改写等价，且能逐字节保留
        # 原有排版——初中包是紧凑格式，重新序列化会造成巨大 diff 并破坏
        # test_build_sync.js 的逐字节比对。
        with open(path, encoding='utf-8') as f:
            raw = f.read()
        new = rewrite_text(raw)
        checked += 1
        if new != raw:
            changed.append(rel)
            if not check_only:
                with open(path, 'w', encoding='utf-8') as f:
                    f.write(new)

    print('检查 %d 个数据文件' % checked)
    if changed:
        print('含教材编纂体例、需要改写 %d 个文件：' % len(changed))
        for c in changed:
            print('  · ' + c)
    else:
        print('全部干净：无教材编纂体例')
    if check_only and changed:
        sys.exit(1)
    sys.exit(0)


if __name__ == '__main__':
    main()
