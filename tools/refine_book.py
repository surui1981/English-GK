#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
《熟词僻义 100 题专项训练册》精修器

build_book.py 产出 data/product/shici_book.json 之后运行，做三件事：

1. 应用逐题校正（data/product/book_fixes.json）
   支持五类覆盖，全部锚在 headword 上（题号装配后会重排，只有词稳定）：
   题干重设（stem / stem_cn）、选项文本与理由、陷阱来源、义项切换（sense）、
   解析整体重写或串替换。源题库不动，校正独立可审计。

   题干重设专治「四个选项在该句里都成立」的题：这类题换干扰项只会再踩另一个
   真词，必须换语境让正确项成为唯一解（Q20 shift 即此例）。

   义项切换专治另一种无解题：目标义与近义词在句法上完全对等，换语境也排不掉
   （settle / resolve a dispute 都是固定块）。唯一出路是改考同一个词的另一个
   义项；题目、词表与答案速查表的 sense 必须一起改，否则学生查表会看到对不上
   的释义。

2. 解析去重
   原 explanation 是三段式：考场动作 / 为什么选 X / 其他选项。
   「其他选项」段与每题 distractor_reason 说的是同一件事，印出来读两遍。
   这里去掉该段，信息由结构化 distractor_reason 承载（还多带 E 码）。
   副产品：删掉该段后，解析里唯一残留的答案字母只剩「【为什么选 X】」，
   洗牌才不会把字母引用弄错位。

3. 答案均衡洗牌
   原分布 A34 / B21 / C25 / D20，不会就选 A 能拿 34 分。
   改为 4 题一组、组内 A/B/C/D 各一次、组内顺序随种子随机：
   全局每字母恰好 25 次，任意连续 4 题不重样，且相邻两题答案必不同。
   种子固定，重建结果可复现。

用法（顺序不可颠倒，见的「三步构建」）：
    python tools/build_book.py
    python tools/refine_book.py
    python tools/build_book_pdf.py
"""
import json
import os
import random
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOOK = os.path.join(ROOT, "data", "product", "shici_book.json")
FIXES = os.path.join(ROOT, "data", "product", "book_fixes.json")

SEED = 20261205
KEYS = "ABCD"


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def apply_fixes(book, qs, fixes):
    """按 headword 应用校正：题干重设 / 选项 / 干扰理由 / 陷阱来源 / 解析。

    不用 book_no 定位——装配时题号会随单元结构与难度排序重排，
    校正层必须锚在不会变的东西上。100 词一书内唯一，word 够用。

    rule 支持以下键（都可选，按实现顺序生效）：
      stem / stem_cn                        题干整体重写，必须成对给
      options[{old,text,distractor_reason}] 按原选项文本定位，换词或只改理由
      trap_note                             陷阱来源整段重写
      sense{sense_id,sense_text,sense_level,collocations}
                                            换考同词另一义项，题目/词表/速查表同步
      explanation                           解析整段重写，与 explanation_replaces 互斥
      explanation_replaces[[旧串,新串]]     解析局部替换，用于清理旧词残留
    """
    word_to_no = {a["word"].lower(): a["book_no"] for a in book["answers"]}
    by_no = {q["book_no"]: q for q in qs}
    applied = []
    for word, rule in fixes.get("by_word", {}).items():
        no = word_to_no.get(word.lower())
        if no is None:
            raise SystemExit(f"校正指向书里没有的词：{word}")
        q = by_no[no]

        # ── 题干重设 ────────────────────────────────────────────────
        # 只给 stem 不给 stem_cn 就等于中文还指着旧语境，学生对着译文做不出题，
        # 所以两者必须成对；真要只改英文，就把 stem_cn 也照原样抄一遍。
        if rule.get("stem") is not None:
            if not rule.get("stem_cn"):
                raise SystemExit(
                    f"第 {no} 题（{word}）重设了题干却没给 stem_cn：中英会脱节")
            q["stem"] = rule["stem"]
            q["stem_cn"] = rule["stem_cn"]
            applied.append(f"Q{no} {word} 题干重设")

        for patch in rule.get("options") or []:
            # 按原选项文本匹配，不按 A/B/C/D：选项键在洗牌后会变，
            # 校正层必须能在「洗牌前」和「洗牌后」两种状态下都找对目标。
            old_text = patch["old"]
            hit = [o for o in q["options"] if o["text"].lower() == old_text.lower()]
            if not hit:
                raise SystemExit(f"第 {no} 题（{word}）没有选项 {old_text}")
            if len(hit) > 1:
                raise SystemExit(f"第 {no} 题（{word}）选项 {old_text} 重复")
            o = hit[0]
            if patch["text"] == old_text:
                # 只改干扰理由、不换词：语法/搭配本来就排得掉，只是原说明写得
                # 太像「也说得通」，需要改成明确的排除依据。
                applied.append(f"Q{no} {word}.{o['key']} {old_text}（仅改干扰理由）")
            else:
                applied.append(f"Q{no} {word}.{o['key']} {old_text} → {patch['text']}")
            o["text"] = patch["text"]
            if "distractor_reason" in patch:
                o["distractor_reason"] = patch["distractor_reason"]

        if rule.get("trap_note"):
            q["trap_note"] = rule["trap_note"]

        # ── 义项切换 ────────────────────────────────────────────────
        # 有一类「四个选项都成立」不是干扰项选得不好，而是目标义在句法上与近义词
        # 完全对等（settle a dispute / resolve a dispute 都是固定块），换语境也救不
        # 回来，只能改考同词的另一个义项。义项一改，词表与答案速查表必须同步，
        # 否则学生翻速查表会看到跟题目对不上的释义。
        if rule.get("sense"):
            sn = rule["sense"]
            sid, stext = sn.get("sense_id"), sn.get("sense_text")
            if not sid or not stext:
                raise SystemExit(
                    f"第 {no} 题（{word}）换义项必须同时给 sense_id 与 sense_text："
                    f"只改 id 会留下旧释义，只改释义则 id 对不上词表")
            root = q.get("word_id", "w_%s" % word).replace("w_", "", 1).lower()
            if not sid.lower().startswith("s_%s_" % root):
                raise SystemExit(
                    f"第 {no} 题（{word}）的 sense_id {sid} 与词根 {root} 不匹配")
            lv = sn.get("sense_level")
            if lv and lv not in ("S1", "S2", "S3", "S4"):
                raise SystemExit(f"第 {no} 题（{word}）的 sense_level {lv} 非法")
            q["sense_id"] = sid
            q["sense_text"] = stext
            if lv:
                q["sense_level"] = lv
            for holder in book.get("wordlist") or []:
                if holder.get("book_no") == no:
                    holder["sense_id"] = sid
                    holder["sense_text"] = stext
                    if lv:
                        holder["sense_level"] = lv
                    if sn.get("collocations"):
                        holder["collocations"] = list(sn["collocations"])
            for a in book.get("answers") or []:
                if a.get("book_no") == no:
                    a["sense_text"] = stext
                    if lv:
                        a["sense_level"] = lv
            applied.append(f"Q{no} {word} 义项 → {sid}")

        # ── 解析 ────────────────────────────────────────────────────
        # 整体覆盖与串替换互斥：先覆盖再替换，等于去一段已经不存在的原文里找串。
        if rule.get("explanation") and rule.get("explanation_replaces"):
            raise SystemExit(
                f"第 {no} 题（{word}）解析既要整体覆盖又要串替换，二者只取其一")
        if rule.get("explanation"):
            exp = rule["explanation"]
            # 必须留一段「【为什么选 X】」给 retitle_explanation 按洗牌后的答案键
            # 改写；字母写 A–D 里哪个都行，最终以 answer_key 为准。
            if not re.search(r"【为什么选 [A-D]】", exp):
                raise SystemExit(
                    f"第 {no} 题（{word}）覆盖的解析缺少「【为什么选 X】」段"
                    f"（X 用 A–D 占位，洗牌后会重写）")
            q["explanation"] = exp
            applied.append(f"Q{no} {word} 解析重写")
        for old_s, new_s in rule.get("explanation_replaces") or []:
            if old_s not in q["explanation"]:
                raise SystemExit(f"第 {no} 题（{word}）解析里找不到待替换串：{old_s}")
            q["explanation"] = q["explanation"].replace(old_s, new_s)

        ans = [o for o in q["options"] if o["correct"]]
        if len(ans) != 1:
            raise SystemExit(f"第 {no} 题正确答案数 {len(ans)} ≠ 1")
        q["answer_text"] = ans[0]["text"]

        # 题干重设后做一次终态检查：选项原文不能出现在题干里。正确答案出现在
        # 题干里等于直接给答案，干扰项出现等于提前提示，两种都要拦。
        # 只在重设题上检查，避免词形辨析类题（选项与题干同词根）被误伤。
        if rule.get("stem") is not None:
            leak = [o["text"] for o in q["options"]
                    if re.search(r"\b%s\b" % re.escape(o["text"]), q["stem"], re.I)]
            if leak:
                raise SystemExit(
                    f"第 {no} 题（{word}）新题干里出现了选项原文 {leak}："
                    f"会把答案或干扰项直接印给考生")
    return applied


def strip_other_options(qs):
    """删掉 explanation 的「【其他选项】」段。返回被删的题数。"""
    n = 0
    for q in qs:
        exp = q["explanation"]
        i = exp.find("【其他选项】")
        if i >= 0:
            q["explanation"] = exp[:i].rstrip()
            n += 1
    return n


def assign_keys(n, rng):
    """把 n 题分到 A/B/C/D，每字母恰好 n/4 次，且相邻两题答案必不同。

    用「剩余配额最多者优先」的贪心：每一步在「不等于上一题答案」的候选里，
    选当前剩余次数最多的字母（并列时随机）。这样既保证总量均衡，又不会
    出现「每 4 题一循环」的周期——周期规律比偏 A 更容易被考生摸出来。
    末尾若出现死局就重来一次，种子不变，结果仍可复现。
    """
    if n % 4:
        raise SystemExit(f"题数 {n} 不是 4 的倍数，无法均分四个答案位")
    for _ in range(200):
        cnt = {k: n // 4 for k in KEYS}
        out = []
        dead = False
        for i in range(n):
            cands = [k for k in KEYS if cnt[k] > 0 and (i == 0 or k != out[-1])]
            if not cands:
                dead = True
                break
            mx = max(cnt[k] for k in cands)
            out.append(rng.choice([k for k in cands if cnt[k] == mx]))
            cnt[out[-1]] -= 1
        if not dead and len(out) == n:
            return out
    raise SystemExit("答案洗牌 200 次仍无解，检查题数与约束")


def shuffle_options(qs, rng):
    """把每题的正确答案摆到分配好的位置，干扰项按种子顺序填其余槽位。"""
    keys = assign_keys(len(qs), rng)
    for q, target in zip(qs, keys):
        correct = [o for o in q["options"] if o["correct"]]
        if len(correct) != 1:
            raise SystemExit(f"第 {q['book_no']} 题正确答案数 {len(correct)} ≠ 1")
        correct = correct[0]
        wrong = [o for o in q["options"] if not o["correct"]]
        if len(wrong) != 3:
            raise SystemExit(f"第 {q['book_no']} 题干扰项 {len(wrong)} ≠ 3")
        rng.shuffle(wrong)

        new_opts, wi = [], 0
        for k in KEYS:
            if k == target:
                o = dict(correct, key=k)
            else:
                o = dict(wrong[wi], key=k)
                wi += 1
            new_opts.append(o)
        q["options"] = new_opts
        q["answer_key"] = target
        q["answer_text"] = correct["text"]


def retitle_explanation(qs):
    """洗牌后把「【为什么选 X】」的字母改成新答案键。

    原数据里第 49、65 题这一步本来就是错的（选项重排过但标题没跟），
    这里统一以 answer_key 为准重写，顺带修掉这两处。
    """
    fixed = 0
    for q in qs:
        exp = q["explanation"]
        m = re.search(r"【为什么选 ([A-D])】", exp)
        if not m:
            raise SystemExit(f"第 {q['book_no']} 题解析缺少「【为什么选 X】」段")
        if m.group(1) != q["answer_key"]:
            fixed += 1
        q["explanation"] = re.sub(
            r"【为什么选 [A-D]】", "【为什么选 %s】" % q["answer_key"], exp, count=1)
    return fixed


def rebuild_derived(book, qs):
    """答案速查表、义项速查表、单元内嵌题目跟着洗牌更新。

    注意 units[].questions：json 落盘会把对象拆成两份，精修进程重新 load 后
    单元里那份是装配时的旧快照。只改顶层 questions 的话，PDF 正文（按单元
    渲染）会印旧选项，而答案速查表印新答案键——印刷级不一致。这里按
    question_nos 把单元里的引用指回顶层对象，保证一份数据只有一个真相。
    """
    by_no = {q["book_no"]: q for q in qs}
    for a in book["answers"]:
        q = by_no[a["book_no"]]
        a["answer"] = q["answer_key"]
        a["answer_text"] = q["answer_text"]
    for w in book["wordlist"]:
        q = by_no.get(w["book_no"])
        if q:
            w["answer"] = q["answer_key"]
    for u in book.get("units", []):
        nos = u.get("question_nos") or [q["book_no"] for q in u.get("questions", [])]
        u["questions"] = [by_no[n] for n in nos if n in by_no]


def verify(qs, book):
    errs = []
    from collections import Counter
    wl = {w["book_no"]: w for w in book.get("wordlist", [])}
    dist = Counter(q["answer_key"] for q in qs)
    if set(dist.values()) != {len(qs) // 4}:
        errs.append(f"答案分布不均衡：{dict(dist)}")
    for i in range(len(qs) - 1):
        if qs[i]["answer_key"] == qs[i + 1]["answer_key"]:
            errs.append(f"第 {qs[i]['book_no']}/{qs[i+1]['book_no']} 题答案相邻重复")
    for q in qs:
        if [o["key"] for o in q["options"]] != list(KEYS):
            errs.append(f"第 {q['book_no']} 题选项键不是 ABCD 顺序")
        if sum(1 for o in q["options"] if o["correct"]) != 1:
            errs.append(f"第 {q['book_no']} 题正确答案数不为 1")
        if "【其他选项】" in q["explanation"]:
            errs.append(f"第 {q['book_no']} 题解析仍含重复段")
        if "【为什么选 %s】" % q["answer_key"] not in q["explanation"]:
            errs.append(f"第 {q['book_no']} 题解析标题与答案键不一致")
        # 换过义项的题必须与词表、速查表三处一致，否则学生查表对不上题
        w = wl.get(q["book_no"])
        if w and q.get("sense_id") and w.get("sense_id") != q["sense_id"]:
            errs.append(f"第 {q['book_no']} 题义项与词表不一致"
                        f"（{q['sense_id']} vs {w['sense_id']}）")
    return errs, dist


def main():
    force = "--force" in sys.argv
    book = load(BOOK)
    if book["meta"].get("refined") and not force:
        print("⚠️  已经是精修过的产物；重新装配请先跑 build_book.py，或加 --force 重洗")
        sys.exit(1)

    qs = book["questions"]
    fixes = load(FIXES)

    applied = apply_fixes(book, qs, fixes)
    print("逐题校正：")
    for a in applied:
        print("  " + a)

    stripped = strip_other_options(qs)
    print(f"解析去重：{stripped} 题删掉「【其他选项】」段")

    rng = random.Random(SEED)
    # 洗牌前先记下「解析标题字母与原答案键不符」的题——这是真 bug，不是洗牌副作用。
    # 原数据里确有 2 题（选项重排过而解析没跟），洗牌后统一重写。
    pre_bad = [q["book_no"] for q in qs
               if "【为什么选 %s】" % q["answer_key"] not in q["explanation"]]
    shuffle_options(qs, rng)
    retitle_explanation(qs)
    print(f"答案洗牌：种子 {SEED}")
    if pre_bad:
        print(f"  洗牌前发现 {len(pre_bad)} 处解析标题与原答案键不符：{pre_bad}（已按原答案键重写）")

    # 样张锚定：把修过的题标出来，排版时优先取用
    word_to_no = {a["word"].lower(): a["book_no"] for a in book["answers"]}
    for word in fixes.get("sample", []):
        no = word_to_no.get(word.lower())
        hit = [q for q in qs if q["book_no"] == no]
        if hit:
            hit[0]["sample"] = True

    rebuild_derived(book, qs)
    book["meta"]["refined"] = True
    book["meta"]["refine_note"] = (
        "refine_book.py 加工：干扰项校正 + 解析去重 + 答案均衡洗牌（种子 %d）" % SEED)

    errs, dist = verify(qs, book)
    if errs:
        print("❌ 校验未通过：")
        for e in errs[:20]:
            print("  " + e)
        sys.exit(1)

    with open(BOOK, "w", encoding="utf-8") as f:
        json.dump(book, f, ensure_ascii=False, indent=1)

    print(f"✅ 精修完成 → data/product/shici_book.json")
    print(f"   答案分布 {dict(sorted(dist.items()))}（原 A34/B21/C25/D20）")
    print(f"   解析段落 3 → 2 段（考场动作 + 为什么选），干扰项说明改由结构化字段承载")


if __name__ == "__main__":
    main()
