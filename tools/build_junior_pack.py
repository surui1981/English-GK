#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""拾词 · 初中样例包生成器

产出一份最小可用、结构完整的初中英语样例资料包，用于验证多学段解耦流程。
数据为教学仿真编写，不照搬任何教材原句。后续可用同结构扩充到全量词表。

用法：python tools/build_junior_pack.py
输出：data/packs/junior/*.json
"""
import os
import json
from collections import OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'packs', 'junior')

# 词表：(词, 音标, 义项列表[(中文义, 英文例句, 中文翻译, 是否陷阱)])
WORDS = [
    ('achieve', '/əˈtʃiːv/', [('达到；实现', 'She worked hard to achieve her goal.', '她努力实现了目标。', False)]),
    ('afford', '/əˈfɔːd/', [('负担得起', 'We cannot afford a new car this year.', '今年我们买不起新车。', False)]),
    ('agree', '/əˈɡriː/', [('同意', 'I agree with your opinion about the plan.', '我同意你对这个计划的看法。', False)]),
    ('borrow', '/ˈbɒrəʊ/', [('借入', 'Can I borrow your dictionary for a moment?', '我能借你的词典用一下吗？', True)]),
    ('bring', '/brɪŋ/', [('带来', 'Please bring your homework to school tomorrow.', '明天请把作业带到学校。', False)]),
    ('choose', '/tʃuːz/', [('选择', 'You can choose one book from the shelf.', '你可以从书架上选一本书。', False)]),
    ('collect', '/kəˈlekt/', [('收集', 'He likes to collect stamps in his free time.', '他喜欢在空闲时间集邮。', False)]),
    ('compare', '/kəmˈpeə/', [('比较', 'Compare the two pictures and find the differences.', '比较两幅图并找出不同。', False)]),
    ('decide', '/dɪˈsaɪd/', [('决定', 'We decided to visit the museum on Sunday.', '我们决定周日去参观博物馆。', False)]),
    ('develop', '/dɪˈveləp/', [('发展；培养', 'Reading helps develop your imagination.', '阅读有助于培养想象力。', False)]),
    ('discuss', '/dɪˈskʌs/', [('讨论', 'We discussed the problem in groups.', '我们分组讨论了这个问题。', False)]),
    ('encourage', '/ɪnˈkʌrɪdʒ/', [('鼓励', 'My teacher encouraged me to speak English.', '老师鼓励我说英语。', False)]),
    ('expect', '/ɪkˈspekt/', [('期待；预料', 'We expect to win the match.', '我们期待赢得比赛。', False)]),
    ('finish', '/ˈfɪnɪʃ/', [('完成', 'Have you finished your homework?', '你完成作业了吗？', False)]),
    ('improve', '/ɪmˈpruːv/', [('改进；提高', 'She practices every day to improve her English.', '她每天练习以提高英语。', False)]),
    ('lend', '/lend/', [('借出', 'Could you lend me your pen?', '你能把笔借给我吗？', True)]),
    ('notice', '/ˈnəʊtɪs/', [('注意到', 'Did you notice the change on the board?', '你注意到黑板上的变化了吗？', False)]),
    ('practice', '/ˈpræktɪs/', [('练习', 'Practice makes perfect.', '熟能生巧。', False)]),
    ('realize', '/ˈriːəlaɪz/', [('意识到；实现', 'I realized my mistake after the lesson.', '下课后我意识到了自己的错误。', True)]),
    ('suggest', '/səˈdʒest/', [('建议', 'I suggest going there by bus.', '我建议坐公交去那里。', False)]),
]

THEME = 'T-校园学习与生活'


def senses_for(w, ipa, entries):
    out = []
    for i, (text, ex, ex_zh, is_trap) in enumerate(entries):
        out.append(OrderedDict([
            ('text', text),
            ('sense_level', 'S2' if is_trap else 'S1'),
            ('is_trap', is_trap),
            ('error_mech', ['E1'] if is_trap else []),
            ('example', ex),
            ('example_zh', ex_zh),
            ('source', '教学仿真例句 · 初中校园话题'),
            ('carrier', 'C%d' % (i + 1)),
            ('collocations', []),
        ]))
    return out


def main():
    words = []
    traps = []
    collocs = []
    quizzes = []
    for i, (w, ipa, entries) in enumerate(WORDS):
        words.append(OrderedDict([
            ('w', w), ('headword', w), ('ipa', ipa), ('ipa_source', '教学标注'),
            ('level', '初中'), ('core_tier', 'required'), ('theme', THEME),
            ('trap_focus', entries[0][0]), ('core_meaning', entries[0][0]),
            ('note', '初中样例包 · 教学仿真内容'),
            ('senses', senses_for(w, ipa, entries)), ('layer', 'L1-仿真语境'),
        ]))
        for e in entries:
            if e[3]:
                traps.append(OrderedDict([
                    ('no', len(traps) + 1), ('w', w), ('headword', w), ('ipa', ipa),
                    ('level', '初中'), ('layer', 'L1-仿真语境'),
                    ('featured', True), ('source_basis', '初中易错义项教学仿真'),
                    ('sense_id', ''), ('sense_text', e[0]), ('sense_level', 'S2'),
                    ('common_senses', []), ('answer_form', w),
                    ('example', e[1]), ('example_zh', e[2]),
                ]))
        collocs.append(OrderedDict([
            ('w', w), ('headword', w), ('ipa', ipa), ('level', '初中'),
            ('core_tier', 'required'), ('note', '常用搭配'),
            ('groups', [OrderedDict([
                ('sense', entries[0][0]), ('is_trap', entries[0][3]),
                ('collocations', [OrderedDict([
                    ('text', w), ('type', '核心词'),
                    ('example', entries[0][1]), ('example_zh', entries[0][2]),
                    ('source', '教学仿真例句 · 初中校园话题'),
                    ('example_method', '教学仿真'),
                ])]),
            ])]),
            ('colloc_count', 1), ('layer', 'L1-仿真语境'),
        ]))
        quizzes.append(OrderedDict([
            ('no', i + 1), ('w', w), ('headword', w),
            ('stem', entries[0][1]), ('stem_cn', entries[0][2]),
            ('carrier', 'C1'), ('difficulty', '基础'), ('module', '词义理解'),
            ('options', [w, 'choose', 'decide', 'expect'][:1] + [x for x in ['choose', 'decide', 'expect'] if x != w][:3]),
            ('answer', w), ('answer_text', entries[0][0]),
            ('sense_text', entries[0][0]), ('sense_level', 'S2' if entries[0][3] else 'S1'),
        ]))

    # 精修词库 LEX 的学段版本：字段与 prototype/src/lex.js 对齐，
    # 使背词页/词形发散/FSRS 在初中包下取到真正的初中词，而非高考 100 词。
    lex = []
    for w, ipa, entries in WORDS:
        senses = []
        for j, (text, ex, ex_zh, is_trap) in enumerate(entries):
            sid = 's_junior_%s_%d' % (w, j + 1)
            senses.append(OrderedDict([
                ('sense_id', sid), ('text', text),
                ('sense_level', 'S2' if is_trap else 'S1'),
                ('error_mech', ['E1'] if is_trap else []),
                ('is_trap', is_trap), ('trap_of', []),
                ('example', OrderedDict([
                    ('en', ex), ('zh', ex_zh),
                    ('source', '教学仿真例句 · 初中校园话题'),
                    ('carrier', 'C%d' % (j + 1)),
                ])),
                ('collocations', []),
            ]))
        lex.append(OrderedDict([
            ('w', w), ('ipa', ipa), ('pos', 'v.'),
            ('tag', '初中易错' if any(e[3] for e in entries) else '初中核心'),
            ('tagc', 'b'), ('note', entries[0][0] + ' · 初中样例包教学仿真'),
            ('root', '初中校园话题 · 教学仿真'), ('origin', '教学仿真'),
            ('focus', senses[0]['sense_id']), ('senses', senses),
            ('word_family', []), ('confusable', []), ('carriers', ['C1']),
            ('level', 'T1'), ('trap_count', sum(1 for e in entries if e[3])),
        ]))

    packs = {
        'lex.json': {'meta': {'name': '初中精修词库 · 样例', 'count': len(lex)}, 'words': lex},
        'words.json': {
            'meta': {
                'name': '初中英语核心词 · 样例包', 'subtitle': '校园学习与生活 · 教学仿真',
                'status': '样例包', 'description': '20 个初中核心词，用于验证多学段资料导入与切换流程。',
                'coverage': {'current_words': len(words), 'current_senses': len(words),
                             'example_sentences': len(words), 'by_layer': {}},
                'copyright': '全部释义与例句为教学仿真编写，不照搬教材原文。',
            },
            'words': words},
        'traps.json': {
            'meta': {'name': '初中易错义项 · 样例', 'count': len(traps),
                     'coverage': {'total_words': len(traps), 'featured_words': len(traps)}},
            'words': traps},
        'collocations.json': {
            'meta': {'name': '初中常用搭配 · 样例', 'count': len(collocs),
                     'coverage': {'current_words': len(collocs), 'current_collocations': len(collocs),
                                  'examples_by_method': {'教学仿真': len(collocs), '手工精修': 0}}},
            'words': collocs},
        'quizzes.json': {
            'meta': {'name': '初中词义专项 · 样例', 'count': len(quizzes),
                     'coverage': {'total_questions': len(quizzes)}},
            'questions': quizzes},
        'highfreq.json': {'meta': {'name': '初中高频词 · 样例', 'count': len(words), 'total': len(words)}, 'words': [
            OrderedDict([('no', i + 1), ('freq', i + 1), ('w', w), ('headword', w),
                         ('ipa', ipa), ('cn_raw', entries[0][0]), ('senses', [entries[0][0]])])
            for i, (w, ipa, entries) in enumerate(WORDS)
        ]},
        'coverage.json': {
            'meta': {'name': '初中覆盖词 · 样例', 'count': len(words),
                     'coverage': {'total_words': len(words), 'required_words': len(words),
                                  'refined_words': len(words)}},
            'words': [
            OrderedDict([('w', w), ('ipa', ipa), ('pos', 'v.'), ('theme', THEME),
                         ('tier', 'required'), ('deep', True), ('sense_count', 1), ('is_phrase', False)])
            for w, ipa, _ in WORDS
        ]},
        'paraphrases.json': {
            'meta': {'name': '初中自研释义 · 样例', 'count': len(words),
                     'coverage': {'paraphrased_words': len(words),
                                  'required_layer_total': len(words), 'remaining_in_required': 0}},
            'words': [
            OrderedDict([('w', w), ('senses', [{'pos': 'v.', 'meaning': entries[0][0], 'collocation': ''}]),
                         ('source', '教学仿真')])
            for w, _, entries in WORDS
        ]},
        'plans.json': {'meta': {'name': '初中样例包学习计划'}, 'units': [
            OrderedDict([('day', 1), ('words', [w for w, _, _ in WORDS[:5]])]),
            OrderedDict([('day', 2), ('words', [w for w, _, _ in WORDS[5:10]])]),
            OrderedDict([('day', 3), ('words', [w for w, _, _ in WORDS[10:15]])]),
            OrderedDict([('day', 4), ('words', [w for w, _, _ in WORDS[15:]])]),
        ]},
    }
    for name, data in packs.items():
        with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
        print('  生成 %s (%d)' % (name, len(data.get('words') or data.get('questions') or data.get('units') or [])))
    print('初中样例包完成：%d 词' % len(WORDS))


if __name__ == '__main__':
    main()
