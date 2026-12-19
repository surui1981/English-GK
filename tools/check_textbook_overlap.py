#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
教材释义重叠检测器

版权红线：教材释义（含 2007 旧课标）须自行改写措辞后才能对外；词典释义不可搬运；
单词拼写与音标属事实性信息，可用。

本脚本拿「本机不入库的原始素材库」当基准，去比对**实际对外发货的数据**，
量化三件事：

  A. 教材编纂体例逐字重合  —— FAIL
     教材/词典型词典特有的注记体例：[pl.]、[C]、[U]、<英>、<美>、(=<美>)、
     (尤指)、(13至19岁之间的) 等。这类指纹说明释义直接来自教材原句，
     属于「未改写」，必须改写。

  B. 长短语逐字重合        —— WARN（阈值由 --max-len 控制）
     教材释义 >= max-len 字且与产品释义完全逐字相等。
     纯常用词（如「调查」「投票」）中文释义无替代写法，不计。

  C. 单元词表结构外传      —— FAIL
     发货数据里不得出现教材的单元号（"必修1 3.0"）或单元标题
     （"必修一 U1 Teenage Life"）。

用法：
    python3 tools/check_textbook_overlap.py                 # 常规检测
    python3 tools/check_textbook_overlap.py --max-len 0      # 只查 A、C
    python3 tools/check_textbook_overlap.py --list           # 列出待改写条目

依赖（仅本机有，不入库）：
    data/textbook_lexicon.json
    data/legacy_lexicon.json
若这两个文件不存在（换主机后），脚本只报告「基准不可用」并以 0 退出。
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

TB = os.path.join(ROOT, "data", "textbook_lexicon.json")
LG = os.path.join(ROOT, "data", "legacy_lexicon.json")

# 教材编纂体例指纹
MARK = re.compile(
    r"\[pl\.\]|\[C\]|\[U\]|<英>|<美>|（英）|（美）|\(英\)|\(美）"
    r"|尤指|（=\s*<|\(=\s*<|\(\s*\d+\s*至\s*\d+\s*岁\)|\(\d+\s*至\s*\d+\s*岁\)"
    r"|\[前缀\]|\[后缀\]"
)

# 教材单元标识
UNIT_ID = re.compile(r"(必修\s*\d+\s+\d+\.0|选修\s*\d+\s+\d+\.0|必修\s*\d+\s+\d+|选修\s*\d+\s+\d+)")
UNIT_TITLE = re.compile(r"(必修[一二三四五12345]|选修[一二三四1234]|选择性必修[一二三四1234])"
                        r"\s*(U|Unit)\s*\d+\s*[·\.\-]?\s*[A-Za-z]")

DEF_FIELDS = ("core_meaning",)


def load_baseline():
    """返回 {headword: set(sense)} 与教材单元号/标题集合"""
    gloss, uids, titles = {}, set(), set()
    for path in (TB, LG):
        if not os.path.exists(path):
            continue
        data = json.load(open(path, encoding="utf-8"))
        for w in data.get("words", []):
            h = str(w.get("headword", "")).lower()
            for s in (w.get("senses_raw") or []):
                gloss.setdefault(h, set()).add(str(s).strip())
            if w.get("unit_id"):
                uids.add(str(w["unit_id"]))
            if w.get("unit_title"):
                titles.add(str(w["unit_title"]))
    return gloss, uids, titles


def defs_of(word):
    """取一个词条里所有「释义字段」的文本"""
    out = []
    if isinstance(word.get("core_meaning"), str):
        out.append(("core_meaning", word["core_meaning"]))
    for s in (word.get("senses") or []):
        if isinstance(s, dict) and isinstance(s.get("text"), str):
            out.append(("senses[].text", s["text"]))
    return out


def main():
    max_len = 5
    do_list = "--list" in sys.argv
    for a in sys.argv:
        if a.startswith("--max-len="):
            max_len = int(a.split("=", 1)[1])
        elif a == "--max-len":
            max_len = 0
    if "--max-len" in sys.argv and "--max-len=" not in " ".join(sys.argv):
        i = sys.argv.index("--max-len")
        if i + 1 < len(sys.argv) and sys.argv[i + 1].isdigit():
            max_len = int(sys.argv[i + 1])

    gloss, uids, titles = load_baseline()
    if not gloss:
        print("基准不可用：本机缺少 data/textbook_lexicon.json / data/legacy_lexicon.json")
        print("（这两个文件按版权红线不入库；检测需在本机执行）")
        sys.exit(0)

    packs = sorted(glob.glob(os.path.join(ROOT, "data", "packs", "*", "*.json")))

    mark_hits = []   # (pack, headword, field, text)
    long_hits = []   # (pack, headword, field, text)
    unit_hits = []   # (pack, unit_id/title)

    for p in packs:
        rel = os.path.relpath(p, ROOT)
        raw = open(p, encoding="utf-8").read()
        for u in uids:
            if u in raw:
                unit_hits.append((rel, "单元号", u))
        for t in titles:
            if t in raw:
                unit_hits.append((rel, "单元标题", t))

        if os.path.basename(p) != "words.json":
            continue
        data = json.load(open(p, encoding="utf-8"))
        for w in data.get("words", []):
            hw = str(w.get("headword", ""))
            gs = gloss.get(hw.lower())
            if not gs:
                continue
            for field, text in defs_of(w):
                t = text.strip()
                if t not in gs:
                    continue
                if MARK.search(t):
                    mark_hits.append((rel, hw, field, t))
                elif len(t) >= max_len and max_len > 0:
                    long_hits.append((rel, hw, field, t))

    print("=== 教材释义重叠检测 ===")
    print("基准：textbook_lexicon + legacy_lexicon（%d 个词条）" % len(gloss))
    print("受检发货数据：%d 个文件\n" % len(packs))

    print("A. 教材编纂体例逐字重合 —— 必须为 0")
    if mark_hits:
        for rel, hw, field, t in mark_hits:
            print("   ⚠ %-30s %-22s %-16s 「%s」" % (rel, hw, field, t))
    print("   合计 %d 处\n" % len(mark_hits))

    print("B. 长短语逐字重合（>= %d 字）—— 需逐条改写措辞" % max_len)
    seen = set()
    uniq = []
    for rel, hw, field, t in long_hits:
        if (hw, t) in seen:
            continue
        seen.add((hw, t))
        uniq.append((rel, hw, field, t))
    if do_list:
        for rel, hw, field, t in uniq:
            print("   %-30s %-22s %-16s 「%s」" % (rel, hw, field, t))
    else:
        for rel, hw, field, t in uniq[:15]:
            print("   %-30s %-22s %-16s 「%s」" % (rel, hw, field, t))
        if len(uniq) > 15:
            print("   …… 另有 %d 条（用 --list 看全部）" % (len(uniq) - 15))
    print("   合计 %d 条不同词条\n" % len(uniq))

    print("C. 教材单元词表结构外传 —— 必须为 0")
    for rel, kind, u in unit_hits[:20]:
        print("   ⚠ %-30s %s「%s」" % (rel, kind, u))
    print("   合计 %d 处\n" % len(unit_hits))

    fail = len(mark_hits) + len(unit_hits)
    print("结果：%s" % ("不通过，需修 A/C 两项" if fail else "通过（A、C 两项均为 0）"))
    sys.exit(1 if fail else 0)


if __name__ == "__main__":
    main()
