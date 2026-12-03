#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""拾词 · 外研版小学词表抽取与规范化

把外研版（一年级起点 / 三年级起点）20 册教材词表 xlsx 归一化为一份可复现的词料，
供 build_primary_pack.py 生成小学学段资料包。

设计要点：
  · 只保留事实性字段：单词拼写、音标、所属版本与册次。源文件「释义」列为通用
    成人词典解释（如 apple → 美俚炸弹、blue → 下流的），不适合小学教学，一律丢弃，
    由教研侧重新撰写（见 data/corpus/fltrp_primary_senses.tsv）。
  · 一本书内重复出现只算一次；同一单词在多册出现时保留全部册次，用于溯源。
  · tier 分层规则：出现在三年级起点（课标主流轨道）→ required（掌握）；
    仅出现在一年级起点 → recommended（了解，认读理解即可）。

用法：
  python tools/extract_fltrp_corpus.py
输入：data/corpus/_raw_fltrp/*.xlsx（不纳入版本库）
输出：data/corpus/fltrp_primary.json
"""
import os
import re
import json
import glob
from collections import OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'data', 'corpus', '_raw_fltrp')
OUT = os.path.join(ROOT, 'data', 'corpus', 'fltrp_primary.json')

# 教材册次顺序：同一年级上下册相邻，用于确定「首次出现册次」
ORDER_3Q = ['三上', '三下', '四上', '四下', '五上', '五下', '六上', '六下']
ORDER_1Q = ['一上', '一下', '二上', '二下', '三上', '三下',
            '四上', '四下', '五上', '五下', '六上', '六下']

# 拟声词 / 语气词 / 拼读练习词：教材中作为语音示例出现，不是词汇学习对象。
# 这些词在小学生词库里只会稀释学习密度，抽取时剔除并在报告里列明。
NOISE = {
    'aah', 'aargh', 'aha', 'ooh', 'oops', 'whoops', 'ha ha', 'hm', 'hooray',
    'woof', 'miaow', 'chug', 'beep', 'sh', 'er', 'hmm', 'mm', 'ouch', 'tweet',
}

# 缩写形式：教材单独列出，教学中作为语法点而非生词
CONTRACTION_SUFFIX = ("'m", "'s", "'re", "'ll", "'ve", "'d", "n't")


def norm_key(s):
    """归一化主键：小写、去首尾标点与空白、压缩空格、统一撇号。

    教材里 How about ... / listen to ... 这类条目，去掉省略号后会残留尾部空格，
    必须先删标点再 strip 一次，否则主键会带尾空格而对不上教研词条。
    """
    s = s.replace('’', "'").replace('‘', "'")
    s = s.strip()
    s = re.sub(r'[.!?？。！]+$', '', s)
    s = s.strip()
    s = re.sub(r'\s+', ' ', s)
    return s.lower()


def norm_display(s):
    """展示形态：保留原有大小写（专有名词与节日需要），清理尾标点与多余空格。"""
    s = s.replace('’', "'").strip()
    s = re.sub(r'[.!?]+$', '', s)
    s = s.strip()
    s = re.sub(r'\s+', ' ', s)
    return s


def clean_ipa(s):
    """[ˈæpl] → /ˈæpl/；空值返回空串。"""
    if not s:
        return ''
    s = s.strip()
    s = s.strip('[]/')
    s = s.replace('  ', ' ')
    if not s:
        return ''
    return '/' + s + '/'


def classify(key, display):
    """判定条目类型：contraction / phrase / proper / word。"""
    if any(key.endswith(suf) for suf in CONTRACTION_SUFFIX) or key in ("i'm", "let's"):
        return 'contraction'
    if ' ' in key:
        # 含大写且非句首功能词的短语，按专有名词处理（节日、地名、机构）
        words = display.split(' ')
        if sum(1 for w in words if w[:1].isupper()) >= max(2, len(words)):
            return 'proper'
        return 'phrase'
    if display[:1].isupper() and key not in ('i',):
        return 'proper'
    return 'word'


def book_label(fn):
    """外研版三年级起点三年级上.xlsx → ('3q', '三上')"""
    m = re.search(r'外研版(一年级|三年级)起点(.)年级(.)\.xlsx$', fn)
    if not m:
        return None
    edition = '1q' if m.group(1) == '一年级' else '3q'
    return edition, m.group(2) + m.group(3)


def main():
    files = sorted(glob.glob(os.path.join(RAW, '*.xlsx')))
    if not files:
        raise SystemExit('未找到源文件，请把外研版小学词表 xlsx 放到 %s' % RAW)
    try:
        import openpyxl
    except ImportError:
        raise SystemExit('需要 openpyxl：pip install openpyxl')

    # 读取顺序：三年级起点 8 册在前、一年级起点 12 册在后，册内按教材模块顺序。
    # 这样全局 seq 即「三年级起点主线进度 + 一年级起点独有词补在末尾」的学习顺序。
    def file_rank(fp):
        label = book_label(os.path.basename(fp))
        if not label:
            return (9, 99)
        edition, book = label
        if edition == '3q':
            return (0, ORDER_3Q.index(book) if book in ORDER_3Q else 99)
        return (1, ORDER_1Q.index(book) if book in ORDER_1Q else 99)

    files.sort(key=file_rank)

    entries = OrderedDict()   # key -> record
    stat = OrderedDict()
    dropped = []
    seq = 0                   # 教材原始出现顺序（册内按 Module 顺序），用于生成每日计划

    for fp in files:
        label = book_label(os.path.basename(fp))
        if not label:
            continue
        edition, book = label
        wb = openpyxl.load_workbook(fp, data_only=True)
        ws = wb[wb.sheetnames[0]]
        rows = 0
        for row in ws.iter_rows(min_row=2, values_only=True):
            if not row or not row[0]:
                continue
            raw = str(row[0])
            display = norm_display(raw)
            key = norm_key(raw)
            if not key or not re.search(r'[a-z]', key):
                continue
            rows += 1
            if key in NOISE:
                dropped.append(key)
                continue
            ipa = clean_ipa(row[1] if len(row) > 1 and row[1] else '')
            rec = entries.get(key)
            if rec is None:
                seq += 1
                rec = entries[key] = OrderedDict([
                    ('w', display), ('key', key), ('ipa', ipa),
                    ('type', classify(key, display)), ('editions', []), ('books', []),
                    ('seq', seq),
                ])
            if not rec['ipa'] and ipa:
                rec['ipa'] = ipa
            if edition not in rec['editions']:
                rec['editions'].append(edition)
            if book not in rec['books']:
                rec['books'].append(book)
        stat[edition + '-' + book] = rows
        print('  %-28s %3d 行' % (os.path.basename(fp), rows))

    # 排序：直接沿用读取时的教材顺序（seq）。三年级起点 8 册为主线，
    # 一年级起点独有词自然排在末尾，册内保持 Module 出现顺序。
    words = list(entries.values())
    for rec in words:
        rec['tier'] = 'required' if '3q' in rec['editions'] else 'recommended'
        rec['firstBook'] = None
    words.sort(key=lambda r: r['seq'])

    for rec in words:
        fb = None
        fe = None
        for ed in ('3q', '1q'):
            if ed in rec['editions']:
                order = ORDER_3Q if ed == '3q' else ORDER_1Q
                present = [b for b in order if b in rec['books']]
                if present:
                    fb, fe = present[0], ed
                    break
        rec['firstBook'] = fb
        rec['firstEdition'] = fe

    out = OrderedDict([
        ('meta', OrderedDict([
            ('name', '外研版小学英语词料'),
            ('source', '外研版（新标准）一年级起点 12 册 + 三年级起点 8 册教材词表'),
            ('editions', OrderedDict([('3q', '三年级起点'), ('1q', '一年级起点')])),
            ('note', '仅保留单词拼写、音标、版本与册次等事实性字段；源文件词典释义已丢弃，'
                     '释义与例句由教研侧重新撰写。'),
            ('excluded_noise', sorted(set(dropped))),
            ('tierRule', '出现在三年级起点 → required（掌握）；仅一年级起点 → recommended（了解）'),
            ('count', len(words)),
            ('by_type', {}),
            ('by_tier', {}),
        ])),
        ('words', words),
    ])
    by_type = OrderedDict()
    by_tier = OrderedDict()
    for r in words:
        by_type[r['type']] = by_type.get(r['type'], 0) + 1
        by_tier[r['tier']] = by_tier.get(r['tier'], 0) + 1
    out['meta']['by_type'] = by_type
    out['meta']['by_tier'] = by_tier

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)

    print('\n词料完成：%d 条' % len(words))
    print('  类型：', dict(by_type))
    print('  分层：', dict(by_tier))
    print('  剔除拟声/语气词 %d 个：%s' % (len(set(dropped)), ', '.join(sorted(set(dropped)))))
    print('  输出：%s' % OUT)


if __name__ == '__main__':
    main()
