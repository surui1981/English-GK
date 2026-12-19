#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
版权入库门禁

仓库为 Public，未登录即可 raw 下载任何被跟踪的文件。因此「教材原件与含教材
释义原文的素材库」必须既不在索引里、也不能被 .gitignore 漏掉。

本脚本把这条红线做成可机器验收的硬规则：

  1. git 索引（git ls-files）里不得出现教材原件
     —— .doc / .docx / .xls / .xlsx 二进制原件，默写卡片目录，
        以及 data/ 下含教材释义原文的素材库
  2. .gitignore 必须逐条包含迁出规则
     —— 规则被注释掉等于没写，门禁要拦下这种「看起来有、其实没生效」
  3. 仓库可见性为 public 时额外提示：
     历史提交里仍可能残留这些文件，是否重写历史见 README「版权与合规红线」

用法：
    python3 tools/check_copyright_repo.py            # 常规检查
    python3 tools/check_copyright_repo.py --history  # 额外扫描历史提交
"""
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GITIGNORE = os.path.join(ROOT, ".gitignore")

PASS = 0
FAIL = 0


def ok(cond, label):
    global PASS, FAIL
    if cond:
        PASS += 1
        print("  PASS  " + label)
    else:
        FAIL += 1
        print("  FAIL  " + label)


def git(*args):
    """执行 git 命令，返回 stdout；不可用时返回 None"""
    try:
        r = subprocess.run(
            ("git",) + args,
            cwd=ROOT, capture_output=True, text=True, timeout=60,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if r.returncode != 0:
        return None
    return r.stdout


def gh(args):
    """执行 gh 命令，返回 stdout；gh 不可用或未登录时返回 None"""
    if shutil.which("gh") is None:
        return None
    try:
        r = subprocess.run(
            ("gh",) + tuple(args),
            cwd=ROOT, capture_output=True, text=True, timeout=60,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if r.returncode != 0:
        return None
    return r.stdout


# ── 规则定义 ──────────────────────────────────────────────────────────────

# 我们自己产出的交付件，允许入库（docs/ 下的变更说明 Word 版）
ALLOWED_TRACKED = {
    "docs/变更说明-小学词包与学段首页.docx",
}

# 教材原件与含教材释义原文的素材库：显式路径
FORBIDDEN_EXACT = {
    "data/_legacy_raw.txt",
    "data/_legacy_mark_raw.txt",
    "data/word_material.json",
    "data/textbook_lexicon.json",
    "data/legacy_lexicon.json",
    "新人教高中单词表全七册精装版.xls",
    "高中人教版必修1到5单词表（含重点黑体词汇）.doc",
    "高中人教版英语单词表（必修1至选修11）.doc",
    "高中英语动词短语强化记忆 .docx",
    "高中英语语法速记口诀大汇总 .docx",
}

# 按文件名/路径特征识别同类内容，避免换个文件名又混进来
FORBIDDEN_PATTERNS = [
    (re.compile(r"^新人教单词默写卡片/"), "默写卡片目录"),
    (re.compile(r"\.(doc|docx|xls|xlsx)$", re.I), "教材/教辅二进制原件"),
    (re.compile(r"(教科书|单词表|词汇表|默写|口诀)"), "文件名含教材/词表字样"),
]

# .gitignore 必须逐条包含的迁出规则（路径规则，不是通配）
REQUIRED_IGNORE_RULES = [
    "/data/_legacy_raw.txt",
    "/data/_legacy_mark_raw.txt",
    "/data/word_material.json",
    "/data/textbook_lexicon.json",
    "/data/legacy_lexicon.json",
    "/新人教单词默写卡片/",
]


def gitignore_active_rules(text):
    """取出 .gitignore 里真正生效的规则（去掉注释行与空行）"""
    out = []
    for line in text.splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        out.append(s)
    return out


def main():
    print("=== 版权入库门禁 ===\n")

    # ── 1. 索引里不得有教材原件 ──────────────────────────────
    print("1. git 索引不得包含教材原件")
    tracked_raw = git("ls-files")
    if tracked_raw is None:
        print("  FAIL  无法执行 git ls-files（不在 git 仓库内？）")
        ok(False, "可读取 git 索引")
        tracked = []
    else:
        tracked = [p for p in tracked_raw.splitlines() if p.strip()]
        ok(True, "读取索引：%d 个受控文件" % len(tracked))

    leaked = []
    for p in tracked:
        if p in ALLOWED_TRACKED:
            continue
        if p in FORBIDDEN_EXACT:
            leaked.append((p, "显式禁止清单"))
            continue
        for pat, why in FORBIDDEN_PATTERNS:
            if pat.search(p):
                leaked.append((p, why))
                break

    ok(not leaked, "索引无教材原件 / 素材库（发现 %d 个）" % len(leaked))
    for p, why in leaked:
        print("        %s  ← %s" % (p, why))

    # ── 2. .gitignore 规则必须生效 ──────────────────────────
    print("\n2. .gitignore 迁出规则必须生效")
    if not os.path.exists(GITIGNORE):
        ok(False, ".gitignore 存在")
    else:
        with open(GITIGNORE, encoding="utf-8") as f:
            gi_text = f.read()
        active = gitignore_active_rules(gi_text)
        for rule in REQUIRED_IGNORE_RULES:
            ok(rule in active, ".gitignore 含生效规则 %s" % rule)

    # ── 3. 可见性提示 ──────────────────────────────────────
    print("\n3. 仓库可见性")
    vis = None
    owner_repo = git("remote", "get-url", "origin")
    if owner_repo:
        m = re.search(r"[:/]([^/:]+/[^/]+?)(?:\.git)?$", owner_repo.strip())
        if m:
            out = gh(["api", "repos/" + m.group(1), "--jq", ".visibility"])
            if out:
                vis = out.strip()
    if vis is None:
        print("  SKIP  无法读取远端可见性（无 gh 凭据或无远端）")
    else:
        print("  INFO  远端可见性：" + vis)
        if vis == "public":
            print("        public 仓库未登录即可 raw 下载被跟踪文件，"
                  "历史重写与否见 README「版权与合规红线」")

    # ── 4. 历史扫描（可选） ─────────────────────────────────
    if "--history" in sys.argv:
        print("\n4. 历史提交扫描")
        out = git("log", "--all", "--pretty=format:%H", "--name-only")
        if out is None:
            print("  SKIP  无法扫描历史")
        else:
            hist = set()
            for line in out.splitlines():
                s = line.strip()
                if not s or re.fullmatch(r"[0-9a-f]{40}", s):
                    continue
                if s in ALLOWED_TRACKED:
                    continue
                if s in FORBIDDEN_EXACT:
                    hist.add(s)
                    continue
                for pat, _ in FORBIDDEN_PATTERNS:
                    if pat.search(s):
                        hist.add(s)
                        break
            print("  INFO  历史提交中仍残留 %d 个禁止文件" % len(hist))
            for p in sorted(hist)[:20]:
                print("        " + p)
            if len(hist) > 20:
                print("        …… 另有 %d 个" % (len(hist) - 20))

    print("\n结果：%d 通过 / %d 失败" % (PASS, FAIL))
    sys.exit(1 if FAIL else 0)


if __name__ == "__main__":
    main()
