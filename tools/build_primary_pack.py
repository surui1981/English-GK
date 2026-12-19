#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""拾词 · 小学英语资料包生成器（外研版语料）

语料来源与处理链路：
  1) tools/extract_fltrp_corpus.py 把外研版（三起 8 册 + 一起 12 册）教材词表
     归一化为 data/corpus/fltrp_primary.json（单词、音标、版本、册次）。
  2) 教研侧在 data/corpus/senses/*.txt 重新撰写释义与例句，格式：
        单词|词性|中文义项|英文例句|例句中文|主题
  3) 本脚本合并两者，生成 data/packs/primary/*.json。

分层规则：
  · required（掌握）：出现在三年级起点教材的词，小学毕业需会认会用
  · recommended（了解）：仅出现在一年级起点教材的词，认读理解即可

词表顺序：按教材首次出现的册次排（三上 → 六下），一年级起点独有词排在最后，
这样生成的每日计划与教材教学进度一致。

用法：python tools/build_primary_pack.py
输出：data/packs/primary/*.json + profile.json
"""
import os
import re
import json
import glob
from collections import OrderedDict

# 版权红线：教材释义改写（去掉教材编纂体例，措辞换成自己的）
from definition_rewrite import rewrite_tree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CORPUS = os.path.join(ROOT, 'data', 'corpus', 'fltrp_primary.json')
SENSES = os.path.join(ROOT, 'data', 'corpus', 'senses')
OUT = os.path.join(ROOT, 'data', 'packs', 'primary')

PLAN_SIZE = 10          # 每日计划词数
QUIZ_TARGET = 200       # 词义题数量上限

# 易混词对：小学阶段高频混淆点，两侧任一词在词料中存在即生成辨析条目
TRAP_PAIRS = [
    ('borrow', 'lend', '借入', '借出'),
    ('look', 'see', '看（动作）', '看见（结果）'),
    ('listen', 'hear', '听（动作）', '听见（结果）'),
    ('say', 'speak', '说（内容）', '说（语言）'),
    ('bring', 'take', '带来', '带走'),
    ('home', 'house', '家（概念）', '房子（建筑）'),
    ('family', 'home', '家人', '家（地点）'),
    ('tall', 'high', '人/物高', '位置高'),
    ('nice', 'good', '友好的', '好的'),
    ('learn', 'study', '学习（获得知识）', '学习（研读过程）'),
    ('watch', 'see', '观看（持续）', '看见（瞬间）'),
    ('much', 'many', '多（不可数）', '多（可数）'),
]

EDITION_LABEL = OrderedDict([('3q', '三年级起点'), ('1q', '一年级起点')])

# 教材词表对短语、缩写、专名不给单独音标。这里补两部分：
#   1) 构词音标补充表：短语拼接时会用到、但词料里没有单独成词的成分
#   2) 整条覆盖表：拼接结果不对或本来就不是「单词拼接」的条目
IPA_SUPPLEMENT = {
    'bit': 'bɪt', 'lot': 'lɒt', 'lots': 'lɒts', 'off': 'ɒf', 'course': 'kɔːs',
    'trick': 'trɪk', 'treat': 'triːt', 'rope': 'rəʊp', 'skipping': 'ˈskɪpɪŋ',
    'store': 'stɔː', 'department': 'dɪˈpɑːtmənt', 'pictures': 'ˈpɪktʃəz',
    'has': 'hæz', 'haven\'t': 'ˈhævnt', 'hasn\'t': 'ˈhæznt', 'you\'re': 'jɔː',
    'that\'s': 'ðæts', 'what\'s': 'wɒts', 'ok': 'əʊˈkeɪ', 'o\'clock': 'əˈklɒk',
    'watches': 'ˈwɒtʃɪz', 'five-stones': 'faɪv stəʊnz', 'day': 'deɪ',
    'new': 'njuː', 'year': 'jɪə', 'merry': 'ˈmeri', 'christmas': 'ˈkrɪsməs',
    'father\'s': 'ˈfɑːðəz', 'mother\'s': 'ˈmʌðəz', 'parents\'': 'ˈpeərənts',
    'children\'s': 'ˈtʃɪldrənz', 'national': 'ˈnæʃnəl', 'flag': 'flæɡ',
    'thanksgiving': 'ˌθæŋksˈɡɪvɪŋ', 'happy': 'ˈhæpi',
}

# 整条覆盖：拼接法对这些条目会产生错误音标（缩写、连读、专名），直接给定
IPA_OVERRIDE = {
    'that\'s ok': 'ðæts əʊˈkeɪ',
    'watch tv': 'wɒtʃ ˌtiː ˈviː',
    'pe': 'ˌpiː ˈiː',
    'tv': 'ˌtiː ˈviː',
    'cd': 'ˌsiː ˈdiː',
    'dvd': 'ˌdiː viː ˈdiː',
    'pm': 'ˌpiː ˈem',
    'e-book': 'ˈiː bʊk',
    'e-card': 'ˈiː kɑːd',
    't-shirt': 'ˈtiː ʃɜːt',
    'mr': 'ˈmɪstə',
    'ms': 'mɪz',
    'mrs': 'ˈmɪsɪz',
    # 缩写形式：读音是缩合后的整体，不能按成分拼
    'can\'t': 'kɑːnt', 'don\'t': 'dəʊnt', 'he\'s': 'hiːz', 'here\'s': 'hɪəz',
    'i\'m': 'aɪm', 'isn\'t': 'ˈɪznt', 'it\'s': 'ɪts', 'she\'s': 'ʃiːz',
    'where\'s': 'weəz', 'doesn\'t': 'ˈdʌznt', 'let\'s': 'lets', 'they\'re': 'ðeə',
    'wasn\'t': 'ˈwɒznt', 'weren\'t': 'wɜːnt', 'won\'t': 'wəʊnt', 'didn\'t': 'ˈdɪdnt',
    'couldn\'t': 'ˈkʊdnt', 'aren\'t': 'ɑːnt', 'you\'ll': 'juːl',
    'wouldn\'t': 'ˈwʊdnt', 'shouldn\'t': 'ˈʃʊdnt',
    # 含连读或成分不在词料里的短语
    'sales assistant': 'ˈseɪlz əˈsɪstənt',
    'member state': 'ˈmembə steɪt',
    'the mid-autumn festival': 'ðə ˌmɪd ˈɔːtəm ˈfestɪvl',
    'be careful': 'biː ˈkeəfl',
    'best wishes': 'best ˈwɪʃɪz',
    'make mistakes': 'meɪk mɪˈsteɪks',
    'role model': 'ˈrəʊl ˈmɒdl',
    'clapping game': 'ˈklæpɪŋ ɡeɪm',
    'make friends': 'meɪk frendz',
    'be able to': 'biː ˈeɪbl tə',
    'once upon a time': 'wʌns əˈpɒn ə taɪm',
    'be interested in': 'biː ˈɪntrəstɪd ɪn',
    'i\'d love to': 'aɪd lʌv tə',
    'five-stones': 'faɪv stəʊnz',
}


def fill_ipa(words):
    """给缺音标的条目补音标：单词查补充表，短语按成分拼接，缩写与专名走整条覆盖。"""
    single = {w['key']: w['ipa'] for w in words if w['ipa']}
    pool = dict(IPA_SUPPLEMENT)
    pool.update({k: v.strip('/') for k, v in single.items()})
    filled = 0
    for w in words:
        if w['ipa']:
            continue
        key = w['key']
        if key in IPA_OVERRIDE:
            w['ipa'] = '/' + IPA_OVERRIDE[key].strip('/') + '/'
            w['ipaSource'] = '整条标注'
            filled += 1
            continue
        tokens = re.findall(r"[A-Za-z']+", w['w'])
        parts = [pool.get(t.lower()) for t in tokens]
        if tokens and all(parts):
            w['ipa'] = '/' + ' '.join(p.strip('/') for p in parts) + '/'
            w['ipaSource'] = '短语组合'
            filled += 1
        else:
            w['ipaSource'] = '待标注'
    return filled


def load_corpus():
    if not os.path.exists(CORPUS):
        raise SystemExit('缺少词料文件 %s，请先运行 tools/extract_fltrp_corpus.py' % CORPUS)
    with open(CORPUS, encoding='utf-8') as f:
        return json.load(f)


def load_senses():
    files = sorted(glob.glob(os.path.join(SENSES, '*.txt')))
    if not files:
        raise SystemExit('缺少教研词条目录 %s/*.txt' % SENSES)
    senses = OrderedDict()
    problems = []
    for fp in files:
        for ln, line in enumerate(open(fp, encoding='utf-8'), 1):
            line = line.rstrip('\n')
            if not line.strip():
                continue
            parts = line.split('|')
            if len(parts) != 6:
                problems.append('%s:%d 字段数 %d（应为 6）' % (os.path.basename(fp), ln, len(parts)))
                continue
            w, pos, cn, ex, zh, theme = [p.strip() for p in parts]
            key = w.lower()
            if key in senses:
                problems.append('%s:%d 重复词条 %s' % (os.path.basename(fp), ln, w))
                continue
            senses[key] = dict(pos=pos, cn=cn, ex=ex, zh=zh, theme=theme)
    if problems:
        raise SystemExit('教研词条有误：\n  ' + '\n  '.join(problems[:20]))
    return senses


def merge(corpus, senses):
    """把词料与教研内容对齐，缺一条都视为错误。"""
    words = []
    missing = []
    for rec in corpus['words']:
        s = senses.get(rec['key'])
        if not s:
            missing.append(rec['w'])
            continue
        words.append(OrderedDict([
            ('w', rec['w']), ('key', rec['key']), ('ipa', rec['ipa']),
            ('pos', s['pos']), ('cn', s['cn']), ('ex', s['ex']), ('zh', s['zh']),
            ('theme', s['theme']), ('type', rec['type']), ('tier', rec['tier']),
            ('editions', rec['editions']), ('books', rec['books']),
            ('firstEdition', rec['firstEdition']), ('firstBook', rec['firstBook']),
        ]))
    if missing:
        raise SystemExit('以下 %d 个词料词条缺少教研内容：\n  %s' % (len(missing), ' '.join(missing)))
    extra = [k for k in senses if k not in {r['key'] for r in corpus['words']}]
    if extra:
        raise SystemExit('教研内容里有词料中不存在的词条：\n  ' + ' '.join(extra[:30]))
    return words


def book_rank(w):
    """教材顺序：三起 8 册在前，一起独有词在后，同册内保持词料原序。"""
    order3 = ['三上', '三下', '四上', '四下', '五上', '五下', '六上', '六下']
    order1 = ['一上', '一下', '二上', '二下', '三上', '三下', '四上', '四下', '五上', '五下', '六上', '六下']
    if w['firstEdition'] == '3q':
        return (0, order3.index(w['firstBook']))
    return (1, order1.index(w['firstBook']))


def sense_block(w, source):
    return OrderedDict([
        ('text', w['cn']), ('sense_level', 'S1'), ('is_trap', False),
        ('error_mech', []), ('example', w['ex']), ('example_zh', w['zh']),
        ('source', source), ('carrier', 'C1'), ('collocations', []),
    ])


def build_quizzes(words):
    """词义选择题：干扰项取「同词性、不同主题」的词。

    刻意避开同主题取词：同主题里常有近义词（hello / hi、look / see），
    挖空后两个选项都能填通，题目就有歧义。异主题同词性可保证答案唯一。
    """
    by_pos = {}
    for w in words:
        by_pos.setdefault(w['pos'], []).append(w)

    def clean_stem(w):
        """把例句中的目标词挖空；词形变化（复数、过去式）一并处理。"""
        ex = w['ex']
        base = w['w']
        forms = {base, base.capitalize(), base.lower()}
        # 常见词形变化：复数、三单、过去式、现在分词
        forms |= {base + 's', base + 'es', base + 'ed', base + 'ing'}
        if base.endswith('e'):
            forms |= {base[:-1] + 'ing', base + 'd'}
        if base.endswith('y'):
            forms |= {base[:-1] + 'ies', base[:-1] + 'ied'}
        stem = ex
        hit = False
        for f in sorted(forms, key=len, reverse=True):
            if re.search(r'\b' + re.escape(f) + r'\b', stem):
                stem = re.sub(r'\b' + re.escape(f) + r'\b', '____', stem, count=1)
                hit = True
                break
        return stem if hit else None

    pool = [w for w in words if ' ' not in w['w'] and "'" not in w['w']]
    questions = []
    for w in pool:
        if len(questions) >= QUIZ_TARGET:
            break
        stem = clean_stem(w)
        if not stem:
            continue
        distract = []
        candidates = by_pos.get(w['pos'], [])

        def too_close(cand):
            """中文义项有 2 字以上重叠（好的 / 好的；健康的）就算近义，不做干扰项。"""
            a, b = w['cn'], cand['cn']
            return any(a[i:i + 2] in b for i in range(len(a) - 1))

        for cand in candidates + pool:
            if cand['key'] == w['key'] or cand['w'] in distract:
                continue
            if cand['pos'] != w['pos'] or cand['theme'] == w['theme']:
                continue
            if too_close(cand):
                continue
            distract.append(cand['w'])
            if len(distract) == 3:
                break
        if len(distract) < 3:
            continue
        questions.append(OrderedDict([
            ('no', len(questions) + 1), ('w', w['w']), ('headword', w['w']),
            ('stem', stem), ('stem_cn', w['zh']), ('carrier', 'C1'),
            ('difficulty', '基础'), ('module', '词义理解'),
            ('options', [w['w']] + distract), ('answer', w['w']),
            ('answer_text', w['cn']), ('sense_text', w['cn']), ('sense_level', 'S1'),
        ]))
    return questions


def build_traps(words):
    by_key = {w['key']: w for w in words}
    traps = []
    for a, b, cn_a, cn_b in TRAP_PAIRS:
        for w, mine, other in ((a, cn_a, cn_b), (b, cn_b, cn_a)):
            item = by_key.get(w)
            if not item:
                continue
            traps.append(OrderedDict([
                ('no', len(traps) + 1), ('w', item['w']), ('headword', item['w']),
                ('ipa', item['ipa']), ('level', '小学'), ('layer', 'L1-仿真语境'),
                ('featured', True), ('source_basis', '小学常见用法辨析'),
                ('sense_id', 's_primary_' + item['key']), ('sense_text', mine),
                ('sense_level', 'S1'), ('common_senses', [other]),
                ('answer_form', item['w']), ('example', item['ex']), ('example_zh', item['zh']),
            ]))
    return traps


def main():
    corpus = load_corpus()
    senses = load_senses()
    words = merge(corpus, senses)
    words.sort(key=lambda w: book_rank(w))
    filled = fill_ipa(words)
    print('  补齐音标 %d 条（短语组合 / 整条标注）' % filled)

    required = [w for w in words if w['tier'] == 'required']
    recommended = [w for w in words if w['tier'] == 'recommended']
    total = len(words)
    print('词料合并完成：共 %d 词（掌握 %d / 了解 %d）' % (total, len(required), len(recommended)))

    missing_ipa = [w['w'] for w in words if not w['ipa']]
    if missing_ipa:
        print('  注意：%d 个词缺音标，标记为待标注：%s' % (len(missing_ipa), ' '.join(missing_ipa[:15])))

    word_rows = []
    for w in words:
        word_rows.append(OrderedDict([
            ('w', w['w']), ('headword', w['w']), ('ipa', w['ipa']),
            ('ipa_source', w.get('ipaSource') or ('教材词表' if w['ipa'] else '待标注')),
            ('level', '小学'), ('theme', w['theme']),
            ('core_tier', w['tier']), ('trap_focus', w['cn']), ('core_meaning', w['cn']),
            ('note', '%s · %s' % (w['theme'], EDITION_LABEL[w['firstEdition']])),
            ('type', w['type']), ('editions', w['editions']), ('books', w['books']),
            ('firstBook', w['firstBook']),
            ('senses', [sense_block(w, '外研版教材语境 · 教研自研例句')]),
            ('layer', 'L1-仿真语境'),
        ]))

    lex = []
    for w in words:
        sid = 's_primary_' + re.sub(r'[^a-z0-9]', '_', w['key'])
        lex.append(OrderedDict([
            ('w', w['w']), ('ipa', w['ipa']), ('pos', w['pos']),
            ('tag', '小学掌握' if w['tier'] == 'required' else '小学了解'),
            ('tagc', 'b'), ('note', w['cn'] + ' · ' + w['theme']),
            ('root', w['theme'] + ' · 外研版教材'),
            ('origin', EDITION_LABEL[w['firstEdition']]),
            ('focus', sid),
            ('senses', [OrderedDict([
                ('sense_id', sid), ('text', w['cn']), ('sense_level', 'S1'),
                ('error_mech', []), ('is_trap', False), ('trap_of', []),
                ('example', OrderedDict([
                    ('en', w['ex']), ('zh', w['zh']),
                    ('source', '外研版教材语境 · 教研自研例句'), ('carrier', 'C1'),
                ])),
                ('collocations', []),
            ])]),
            ('word_family', []), ('confusable', []), ('carriers', ['C1']),
            ('level', 'T1' if w['tier'] == 'required' else 'T2'), ('trap_count', 0),
        ]))

    collocs = [OrderedDict([
        ('w', w['w']), ('headword', w['w']), ('ipa', w['ipa']), ('level', '小学'),
        ('core_tier', w['tier']), ('note', w['theme']),
        ('groups', [OrderedDict([
            ('sense', w['cn']), ('is_trap', False),
            ('collocations', [OrderedDict([
                ('text', w['w']), ('type', '核心词'),
                ('example', w['ex']), ('example_zh', w['zh']),
                ('source', '外研版教材语境 · 教研自研例句'),
                ('example_method', '教学仿真'),
            ])]),
        ])]),
        ('colloc_count', 1), ('layer', 'L1-仿真语境'),
    ]) for w in words]

    coverage = [OrderedDict([
        ('w', w['w']), ('ipa', w['ipa']), ('pos', w['pos']), ('theme', w['theme']),
        ('tier', w['tier']), ('deep', True), ('sense_count', 1),
        ('is_phrase', ' ' in w['w']), ('type', w['type']),
        ('editions', w['editions']), ('firstBook', w['firstBook']),
    ]) for w in words]

    # 高频排序：跨册复现次数越多越靠前，同次数按教材顺序
    ranked = sorted(words, key=lambda w: (-len(w['books']), book_rank(w)))
    highfreq = [OrderedDict([
        ('no', i + 1), ('freq', len(w['books']) * 100 + (total - i)),
        ('w', w['w']), ('headword', w['w']), ('ipa', w['ipa']),
        ('cn_raw', w['cn']), ('senses', [w['cn']]),
    ]) for i, w in enumerate(ranked)]

    paraphrases = [OrderedDict([
        ('w', w['w']),
        ('senses', [OrderedDict([('pos', w['pos']), ('meaning', w['cn']),
                                 ('collocation', w['w'])])]),
        ('source', '教研自研'),
    ]) for w in words]

    units = []
    for i in range(0, total, PLAN_SIZE):
        units.append(OrderedDict([
            ('day', i // PLAN_SIZE + 1), ('words', [w['w'] for w in words[i:i + PLAN_SIZE]]),
        ]))

    quizzes = build_quizzes(words)
    traps = build_traps(words)

    packs = OrderedDict([
        ('lex.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学精修词库'),
                                  ('count', len(lex)),
                                  ('level', '掌握 %d / 了解 %d' % (len(required), len(recommended)))])),
            ('words', lex)])),
        ('words.json', OrderedDict([
            ('meta', OrderedDict([
                ('name', '外研版小学英语核心词'),
                ('subtitle', '外研版教材 · 三起 / 一起 · 掌握 / 了解分层'),
                ('status', '正式包'),
                ('description', '按外研版（新标准）教材册次组织的核心词，掌握层需会认会用，了解层以认读理解为主。'),
                ('source', '外研版（新标准）三年级起点 8 册 + 一年级起点 12 册教材词表'),
                ('coverage', OrderedDict([
                    ('current_words', total), ('current_senses', total),
                    ('example_sentences', total),
                    ('by_layer', OrderedDict([('掌握', len(required)), ('了解', len(recommended))])),
                ])),
                ('copyright', '单词拼写、音标与教材册次属事实性信息；释义与例句均为教研自研，不照搬教材原文与词典释义。'),
            ])), ('words', word_rows)])),
        ('traps.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学常见用法辨析'), ('count', len(traps)),
                                  ('coverage', OrderedDict([('total_words', len(traps)),
                                                            ('featured_words', len(traps))]))])),
            ('words', traps)])),
        ('collocations.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学主题搭配'), ('count', len(collocs)),
                                  ('coverage', OrderedDict([
                                      ('current_words', len(collocs)),
                                      ('current_collocations', len(collocs)),
                                      ('examples_by_method', OrderedDict([('教学仿真', len(collocs)), ('手工精修', 0)])),
                                  ]))])),
            ('words', collocs)])),
        ('quizzes.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学词义专项'), ('count', len(quizzes)),
                                  ('coverage', OrderedDict([('total_questions', len(quizzes))]))])),
            ('questions', quizzes)])),
        ('highfreq.json', OrderedDict([
            ('meta', OrderedDict([('name', '外研版高频复现词'), ('count', len(highfreq)),
                                  ('total', len(highfreq))])), ('words', highfreq)])),
        ('coverage.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学词汇覆盖层'), ('count', total),
                                  ('coverage', OrderedDict([
                                      ('total_words', total), ('required_words', len(required)),
                                      ('recommended_words', len(recommended)),
                                  ]))])),
            ('words', coverage)])),
        ('paraphrases.json', OrderedDict([
            ('meta', OrderedDict([('name', '小学自研释义'), ('count', len(paraphrases)),
                                  ('coverage', OrderedDict([
                                      ('paraphrased_words', len(paraphrases)),
                                      ('required_layer_total', len(required)),
                                      ('remaining_in_required', 0),
                                  ]))])),
            ('words', paraphrases)])),
        ('plans.json', OrderedDict([
            ('meta', OrderedDict([('name', '外研版小学词汇分阶计划'),
                                  ('subtitle', '按教材册次推进 · 掌握层优先'),
                                  ('status', '正式包'),
                                  ('planSize', PLAN_SIZE)])),
            ('units', units)])),
    ])

    for name, data in packs.items():
        with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
            json.dump(rewrite_tree(data), f, ensure_ascii=False, separators=(',', ':'))
        print('  生成 %s（%d 条）' % (name, len(data.get('words') or data.get('questions') or data.get('units') or [])))

    profile = OrderedDict([
        ('stage', 'primary'), ('label', '小学英语'), ('shortLabel', '小学'),
        ('examDate', '2027-06-30'), ('totalWords', total),
        ('tiers', OrderedDict([
            ('free', min(60, len(required))),
            ('materials', len(required)),
            ('all', total),
        ])),
        ('themePrefix', 'T-'),
        ('copy', OrderedDict([
            ('countdown', '距小学毕业'), ('progressLabel', '小学词库掌握进度'),
            ('homeTitle', '首页 · 今日任务'),
            ('progressLine', '红=新词 · 绿=已学完 · 掌握 %d / 了解 %d' % (len(required), len(recommended))),
            ('quizTitle', '小学词义辨析'),
        ])),
        ('source', OrderedDict([
            ('textbook', '外研版（新标准）'),
            ('editions', EDITION_LABEL),
            ('books', len({b for w in words for b in w['books']})),
        ])),
        ('dataFiles', OrderedDict([(k[:-5], k) for k in packs.keys()])),
    ])
    with open(os.path.join(OUT, 'profile.json'), 'w', encoding='utf-8') as f:
        json.dump(rewrite_tree(profile), f, ensure_ascii=False, indent=2)
    print('小学资料包完成：掌握 %d / 了解 %d / 共 %d 词，计划 %d 天' % (
        len(required), len(recommended), total, len(units)))


if __name__ == '__main__':
    main()
