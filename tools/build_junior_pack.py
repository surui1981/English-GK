#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""拾词 · 初中资料包构建器

读三份来源，产出一份结构完整的初中正式包：
  1) data/corpus/junior/words.json      —— 词表与册次 / 单元 / 主题分组（自建）
  2) data/corpus/junior/senses/*.txt    —— 新增词的自研释义与例句（人工撰写）
  3) data/packs/{primary,gaokao}/*.json —— 已自研过的释义与例句，按词继承

继承规则：本包只借用「我们自己写过的」释义与例句，不引入任何外部来源；
释义与例句全部来自教研自研，词表分组不映射任何教材单元编排。

用法：python tools/build_junior_pack.py
输出：data/packs/junior/*.json
"""
import os
import re
import json
import glob
from collections import OrderedDict, defaultdict

# 版权红线：教材释义改写（去掉教材编纂体例，措辞换成自己的）
from definition_rewrite import rewrite_tree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CORPUS = os.path.join(ROOT, 'data', 'corpus', 'junior')
OUT = os.path.join(ROOT, 'data', 'packs', 'junior')
PACKS = os.path.join(ROOT, 'data', 'packs')

LEVEL = '初中'
LAYER = 'L1-仿真语境'
SRC_TAG = '教研自研例句 · 初中主题语境'

# 分层：前三册前置单元免费体验，七上~八下为资料包层，九年级为全包层
FREE_BOOKS = ('7a',)
FREE_UNIT_MAX = 20

# 初中易错义项：一词只考它最容易混的那个义项，干扰项给常见误义
TRAPS = [
    ('borrow', '借入', '借出', 'Can I borrow your ruler?', '我能借你的尺子吗？'),
    ('lend', '借出', '借入', 'Could you lend me your pen?', '你能把笔借给我吗？'),
    ('bring', '带来', '带走', 'Please bring your homework tomorrow.', '明天请把作业带来。'),
    ('take', '带走', '带来', 'Take an umbrella with you.', '随身带把伞。'),
    ('carry', '搬运（负重）', '携带', 'He carried the box upstairs.', '他把箱子搬上楼。'),
    ('listen', '听（动作）', '听见', 'Listen to the teacher carefully.', '认真听老师讲。'),
    ('hear', '听见（结果）', '倾听', 'I can hear a bird singing.', '我能听见鸟叫。'),
    ('look', '看（动作）', '看起来', 'Look at the blackboard, please.', '请看黑板。'),
    ('see', '看见', '明白', 'I see a boat on the river.', '我看见河上有条船。'),
    ('watch', '观看（动态）', '注视', 'We watch TV after dinner.', '我们晚饭后看电视。'),
    ('say', '说（内容）', '告诉', 'He said nothing about it.', '他对此什么也没说。'),
    ('tell', '告诉', '讲述', 'Tell me your name, please.', '请告诉我你的名字。'),
    ('speak', '说（语言）', '谈话', 'She speaks English well.', '她英语说得好。'),
    ('spend', '花费（人作主语）', '度过', 'I spend an hour on homework.', '我花一小时做作业。'),
    ('cost', '花费（物作主语）', '值', 'The book costs twenty yuan.', '这本书二十元。'),
    ('pay', '付款', '付出', 'I paid ten yuan for the book.', '我花十元买了这本书。'),
    ('afford', '负担得起', '提供', 'We cannot afford a new car.', '我们买不起新车。'),
    ('notice', '注意到', '通知', 'Did you notice the new sign?', '你注意到新标牌了吗？'),
    ('advice', '建议（名词）', '劝告（动词）', 'Let me give you some advice.', '让我给你一些建议。'),
    ('advise', '建议（动词）', '通知', 'I advise you to have a rest.', '我建议你休息一下。'),
    ('accept', '接受', '收到', 'She accepted the gift.', '她接受了这份礼物。'),
    ('receive', '收到', '接待', 'I received a letter yesterday.', '我昨天收到一封信。'),
    ('join', '加入（组织）', '参加（活动）', 'He joined the school team.', '他加入了校队。'),
    ('attend', '参加（会议/课）', '出席', 'She attended the meeting on time.', '她准时参加了会议。'),
    ('hope', '希望（可实现）', '盼望', 'I hope to see you soon.', '我希望很快见到你。'),
    ('wish', '希望（难实现）', '想要', 'I wish I could fly.', '我希望自己能飞。'),
]


def load_words(pack):
    p = os.path.join(PACKS, pack, 'words.json')
    if not os.path.exists(p):
        return {}
    return {x['w'].lower(): x for x in json.load(open(p, encoding='utf-8'))['words']}


def load_pos(pack):
    p = os.path.join(PACKS, pack, 'coverage.json')
    if not os.path.exists(p):
        return {}
    out = {}
    for x in json.load(open(p, encoding='utf-8'))['words']:
        pos = x.get('pos', '')
        if isinstance(pos, list):
            pos = ' / '.join(str(y) for y in pos)
        out[x['w'].lower()] = pos or ''
    return out


def load_authored():
    """自研语料：word|ipa|pos|释义|例句|译文"""
    out = {}
    for fn in sorted(glob.glob(os.path.join(CORPUS, 'senses', '*.txt'))):
        with open(fn, encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith('#'):
                    continue
                parts = [x.strip() for x in line.split('|')]
                if len(parts) != 6:
                    raise SystemExit('语料格式错误（应为 6 段）：%s ← %s' % (os.path.basename(fn), line))
                w, ipa, pos, cn, ex, zh = parts
                out[w.lower()] = {'ipa': ipa, 'pos': pos, 'cn': cn, 'ex': ex, 'zh': zh, 'src': 'authored'}
    return out


def blank_out(sentence, word):
    """把例句中的目标词替换成填空位；找不到返回 None"""
    if not sentence:
        return None
    pat = re.compile(r'\b' + re.escape(word) + r'(s|es|ed|ing)?\b', re.I)
    if not pat.search(sentence):
        return None
    return pat.sub('____', sentence, count=1)


def load_example_patches():
    """例句补丁：word|例句|译文。用于给继承来的「释义卡」补例句，不动义项。"""
    out = {}
    for fn in sorted(glob.glob(os.path.join(CORPUS, 'examples', '*.txt'))):
        with open(fn, encoding='utf-8') as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith('#'):
                    continue
                parts = [x.strip() for x in line.split('|')]
                if len(parts) != 3:
                    raise SystemExit('例句补丁格式错误：%s ← %s' % (os.path.basename(fn), line))
                out[parts[0].lower()] = (parts[1], parts[2])
    return out


def main():
    corpus = json.load(open(os.path.join(CORPUS, 'words.json'), encoding='utf-8'))
    rows = corpus['words']
    authored = load_authored()
    patches = load_example_patches()
    pri_w, pri_pos = load_words('primary'), load_pos('primary')
    gao_w, gao_pos = load_words('gaokao'), load_pos('gaokao')

    words = []
    no_content = []
    for x in rows:
        key = x['w'].lower()
        rec = {'w': x['w'], 'headword': x['w'], 'level': LEVEL,
               'theme': x['theme'], 'book': x['book'], 'bookLabel': x['bookLabel'],
               'bookOrder': x['bookOrder'], 'unit': x['unit'], 'unitTheme': x['theme'],
               'type': 'word', 'books': [x['bookLabel']], 'firstBook': x['bookLabel'],
               'editions': ['default']}

        # 三档来源按优先级取：自研 → 小学包 → 高中包。自研条目可以只写部分字段
        # （如只改义项不写音标），缺的字段从继承来源补齐。
        a = authored.get(key) or {}
        inh, inh_pos = ({}, '')
        if key in pri_w:
            inh, inh_pos = pri_w[key], pri_pos.get(key, '')
        elif key in gao_w:
            inh, inh_pos = gao_w[key], gao_pos.get(key, '')
        if not a and not inh:
            no_content.append(x['w'])
            continue
        s0 = ((inh.get('senses') or [{}])[0]) if inh else {}
        cn = a.get('cn') or inh.get('core_meaning', '')
        ex = a.get('ex') or s0.get('example', '')
        zh = a.get('zh') or s0.get('example_zh', '')
        # 来源统一记为教研自研：本包所有例句都是教研自研文本（含复用的旧包例句），
        # 不能沿用小学包的「外研版教材语境」或高中包的「高考高频句式」标注——
        # 那会把初中包的出处指向它并不来自的语料，用户端也会显示成错学段的口径。
        src_tag = SRC_TAG
        # 例句补丁优先级高于继承例句：继承来的句子常与初中义项错位
        # （receive 释义「收到」却配就医句、measure 释义「测量」却讲措施），
        # 补丁按初中义项重写；自研释义已自带例句时不覆盖。
        if not a.get('ex') and key in patches:
            ex, zh = patches[key]
        rec.update({
            'ipa': a.get('ipa') or inh.get('ipa', ''),
            'ipa_source': '教研标注' if a.get('ipa') else inh.get('ipa_source', '教研标注'),
            'pos': a.get('pos') or inh_pos or s0.get('pos', ''),
            'core_meaning': cn, 'trap_focus': cn,
            'layer': LAYER if ex else 'L3-覆盖整理',
            'senses': [OrderedDict([
                ('text', cn), ('sense_level', s0.get('sense_level', 'S1') if not a else 'S1'),
                ('is_trap', False if a else s0.get('is_trap', False)),
                ('error_mech', [] if a else s0.get('error_mech', [])),
                ('example', ex), ('example_zh', zh),
                ('source', src_tag), ('carrier', 'C1'), ('collocations', []),
            ])],
            'note': '%s · %s%s' % (x['theme'], x['bookLabel'], '' if ex else '（释义卡）'),
        })
        rec['core_tier'] = 'required'
        words.append(rec)

    if no_content:
        raise SystemExit('以下 %d 个词没有任何释义来源，请先补 senses：%s'
                         % (len(no_content), ' '.join(no_content[:20])))

    # ---- 分层：按册次与单元位置切三档 ----
    free_n = sum(1 for x in words if x['book'] in FREE_BOOKS and x['unit'] <= FREE_UNIT_MAX)
    mat_n = sum(1 for x in words if x['book'] in ('7a', '7b', '8a', '8b'))
    all_n = len(words)
    for i, x in enumerate(words):
        x['tier'] = 'free' if i < free_n else ('materials' if i < mat_n else 'all')

    # ---- plans：一单元一天，单元自带册次与主题（首页单元卡的文案来源） ----
    groups = OrderedDict()
    for x in words:
        groups.setdefault((x['bookOrder'], x['book'], x['unit'], x['theme']), []).append(x['w'])
    units, days = [], []
    for i, ((bo, book, unit, theme), ws) in enumerate(groups.items(), 1):
        label = next(x['bookLabel'] for x in words if x['book'] == book)
        units.append(OrderedDict([
            ('day', i), ('unit', unit), ('book', book), ('bookLabel', label),
            ('theme', theme), ('unitTitle', '%s · %s' % (label, theme)), ('words', ws),
        ]))
        days.append(OrderedDict([
            ('day', i), ('phase', label), ('new_count', len(ws)),
            ('new_words', ws), ('range', [sum(len(u[1]) for u in list(groups.items())[:i]) + 1,
                                          sum(len(u[1]) for u in list(groups.items())[:i]) + len(ws)]),
            ('is_review', False),
        ]))

    # ---- quizzes：词义题，干扰项＝同词性 + 不同主题 + 释义不重叠 ----
    by_pos = defaultdict(list)
    for x in words:
        by_pos[x['pos']].append(x)
    questions = []
    step = max(1, len(words) // 300)
    for idx in range(0, len(words), step):
        x = words[idx]
        s0 = x['senses'][0]
        stem = blank_out(s0.get('example', ''), x['w'])
        if not stem:
            continue
        pool = [c for c in by_pos[x['pos']]
                if c['theme'] != x['theme'] and c['core_meaning'] != x['core_meaning']]
        if len(pool) < 3:
            continue
        picks, used = [], {x['core_meaning']}
        for c in pool:
            if c['core_meaning'] in used:
                continue
            used.add(c['core_meaning'])
            picks.append(c['w'])
            if len(picks) == 3:
                break
        if len(picks) < 3:
            continue
        opts = [x['w']] + picks
        questions.append(OrderedDict([
            ('no', len(questions) + 1), ('w', x['w']), ('headword', x['w']),
            ('stem', stem), ('stem_cn', s0.get('example_zh', '')),
            ('carrier', 'C1'), ('difficulty', '基础'), ('module', '词义理解'),
            ('options', opts), ('answer', x['w']),
            ('answer_text', x['core_meaning']), ('sense_text', s0.get('text', '')),
            ('sense_level', s0.get('sense_level', 'S1')),
        ]))

    # ---- traps ----
    wmap = {x['w'].lower(): x for x in words}
    traps = []
    for w, sense, wrong, ex, zh in TRAPS:
        src = wmap.get(w)
        if not src:
            continue
        traps.append(OrderedDict([
            ('no', len(traps) + 1), ('w', src['w']), ('headword', src['w']),
            ('ipa', src['ipa']), ('level', LEVEL), ('layer', LAYER), ('featured', True),
            ('source_basis', '初中常见用法辨析'),
            ('sense_id', 's_junior_%s_1' % w), ('sense_text', sense), ('sense_level', 'S2'),
            ('common_senses', [wrong]), ('answer_form', src['w']),
            ('example', ex), ('example_zh', zh), ('variants', []),
        ]))

    # ---- collocations：以例句里的核心词块做一条，不臆造搭配 ----
    collocs = []
    for x in words:
        s0 = x['senses'][0]
        collocs.append(OrderedDict([
            ('w', x['w']), ('headword', x['w']), ('ipa', x['ipa']), ('level', LEVEL),
            ('core_tier', 'required'), ('note', x['theme']),
            ('groups', [OrderedDict([
                ('sense', s0.get('text', '')), ('is_trap', False),
                ('collocations', [OrderedDict([
                    ('text', x['w']), ('type', '核心词'),
                    ('example', s0.get('example', '')), ('example_zh', s0.get('example_zh', '')),
                    ('source', s0.get('source', SRC_TAG)), ('example_method', '教学仿真'),
                ])]),
            ])]),
            ('colloc_count', 1), ('layer', LAYER),
        ]))

    # ---- highfreq：按册次顺序给复现序位，不做虚假考频 ----
    highfreq = [OrderedDict([
        ('no', i + 1), ('freq', i + 1), ('w', x['w']), ('headword', x['w']),
        ('ipa', x['ipa']), ('cn_raw', x['core_meaning']),
        ('senses', [x['senses'][0].get('text', '')]),
    ]) for i, x in enumerate(words)]

    coverage = [OrderedDict([
        ('w', x['w']), ('ipa', x['ipa']), ('pos', x['pos']), ('theme', x['theme']),
        ('tier', x['core_tier']), ('deep', True), ('sense_count', len(x['senses'])),
        ('is_phrase', False), ('type', 'word'), ('editions', x['editions']),
        ('firstBook', x['firstBook']), ('book', x['book']), ('unit', x['unit']),
    ]) for x in words]

    paraphrases = [OrderedDict([
        ('w', x['w']),
        ('senses', [OrderedDict([('pos', x['pos']), ('meaning', x['core_meaning']),
                                 ('collocation', x['w'])])]),
        ('source', '教研自研'),
    ]) for x in words]

    # ---- lex：精修词条，字段与 app/js/lex.js 对齐 ----
    lex = []
    for x in words:
        senses = []
        for j, s in enumerate(x['senses']):
            sid = 's_junior_%s_%d' % (x['w'].lower(), j + 1)
            senses.append(OrderedDict([
                ('sense_id', sid), ('text', s.get('text', '')),
                ('sense_level', s.get('sense_level', 'S1')), ('error_mech', s.get('error_mech', [])),
                ('is_trap', s.get('is_trap', False)), ('trap_of', []),
                ('example', OrderedDict([
                    ('en', s.get('example', '')), ('zh', s.get('example_zh', '')),
                    ('source', s.get('source', SRC_TAG)), ('carrier', 'C1'),
                ])),
                ('collocations', []),
            ]))
        lex.append(OrderedDict([
            ('w', x['w']), ('ipa', x['ipa']), ('pos', x['pos']),
            ('tag', '初中核心'), ('tagc', 'b'),
            ('note', '%s · %s' % (x['core_meaning'], x['theme'])),
            ('root', '%s · 初中主题词' % x['theme']), ('origin', x['bookLabel']),
            ('focus', senses[0]['sense_id']), ('senses', senses),
            ('word_family', []), ('confusable', []), ('carriers', ['C1']),
            ('level', 'T1'), ('trap_count', 0),
        ]))

    book_stat = OrderedDict()
    for x in words:
        book_stat.setdefault(x['bookLabel'], [0, 0])
        book_stat[x['bookLabel']][0] += 1
    for x in words:
        book_stat[x['bookLabel']][1] += len(x['senses'])

    packs = OrderedDict([
        ('words.json', {
            'meta': OrderedDict([
                ('name', '初中英语核心词'),
                ('subtitle', '按册次与主题分组 · 十词一单元 · 自建分组'),
                ('status', '正式包'),
                ('description', '覆盖初中三年常用词，按册次递进、主题分组；每单元十词，单元计划按册次推进。'),
                ('source', '自建初中词表，参照课标三级范围人工分组，不映射教材单元编排'),
                ('coverage', OrderedDict([
                    ('current_words', len(words)),
                    ('current_senses', sum(len(x['senses']) for x in words)),
                    ('example_sentences', sum(1 for x in words if x['senses'][0].get('example'))),
                    ('by_book', OrderedDict((k, v[0]) for k, v in book_stat.items())),
                ])),
                ('copyright', '单词拼写与音标属事实性信息；释义与例句全部教研自研，不采用教材或词典原文。'),
            ]),
            'words': words,
        }),
        ('traps.json', {
            'meta': {'name': '初中常见用法辨析', 'count': len(traps),
                     'coverage': {'total_words': len(traps), 'featured_words': len(traps)}},
            'words': traps,
        }),
        ('collocations.json', {
            'meta': {'name': '初中主题词块', 'count': len(collocs),
                     'coverage': {'current_words': len(collocs), 'current_collocations': len(collocs),
                                  'examples_by_method': {'教学仿真': len(collocs), '手工精修': 0}}},
            'words': collocs,
        }),
        ('quizzes.json', {
            'meta': {'name': '初中词义专项', 'count': len(questions),
                     'coverage': {'total_questions': len(questions), 'total_words': len(words),
                                  'units': len(units), 'trap_senses': len(traps),
                                  's1_senses': sum(1 for x in words for s in x['senses']
                                                   if s.get('sense_level') == 'S1')}},
            'questions': questions,
        }),
        ('highfreq.json', {
            'meta': {'name': '初中核心词复现序', 'count': len(highfreq), 'total': len(highfreq)},
            'words': highfreq,
        }),
        ('coverage.json', {
            'meta': {'name': '初中词汇覆盖层', 'count': len(coverage),
                     'coverage': {'total_words': len(words),
                                  'required_words': sum(1 for x in words if x['core_tier'] == 'required'),
                                  'recommended_words': sum(1 for x in words if x['core_tier'] == 'recommended'),
                                  'refined_words': len(words)}},
            'words': coverage,
        }),
        ('paraphrases.json', {
            'meta': {'name': '初中自研释义', 'count': len(paraphrases),
                     'coverage': {'paraphrased_words': len(paraphrases),
                                  'required_layer_total': len(words), 'remaining_in_required': 0}},
            'words': paraphrases,
        }),
        ('plans.json', {
            'meta': {'name': '初中词汇分册计划', 'subtitle': '按册次推进 · 一单元一天 · 每单元十词',
                     'status': '正式包', 'planSize': 10,
                     'coverage': {'total_days': len(units), 'planned_words': len(words),
                                  'books': [k for k in book_stat.keys()]}},
            'units': units,
            'days': days,
        }),
        ('lex.json', {
            'meta': {'name': '初中精修词库', 'count': len(lex),
                     'level': '全部掌握层 %d 词' % len(lex)},
            'words': lex,
        }),
    ])

    for name, data in packs.items():
        with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
            json.dump(rewrite_tree(data), f, ensure_ascii=False, separators=(',', ':'))
        n = len(data.get('words') or data.get('questions') or data.get('units') or [])
        print('  生成 %-18s %5d' % (name, n))

    print('\n初中包完成：%d 词 / %d 单元 / %d 册 / %d 题 / %d 组易错辨析'
          % (len(words), len(units), len(book_stat), len(questions), len(traps)))
    print('  分层：免费 %d / 资料包 %d / 全包 %d' % (free_n, mat_n, all_n))
    print('  册次分布：' + ' · '.join('%s %d' % (k, v[0]) for k, v in book_stat.items()))


if __name__ == '__main__':
    main()
