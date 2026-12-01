/* ============================================================
 * 拾词 · 文章化背词引擎
 * ------------------------------------------------------------
 * 把「一个词一道题」升级为「一篇短文串起 3–5 个待复习词」。
 * 链路：选词(FSRS) → 运行时大模型生成 → 通读 → 语境填词 →
 *       三档自评 → 回流现有 fsrs 卡片 → 下一篇推荐。
 * 无网 / 无模型 / JSON 非法时自动降级为词库例句拼成的离线语境包。
 * 不新增记忆系统、不新增付费点、不落库文章正文。
 * ============================================================ */
var Article = (function () {
  'use strict';

  /* 应用自管的 system 消息：不放任何用户输入，明确内容合规边界。 */
  var SYSTEM_PROMPT = [
    'You are an item writer for Chinese senior-high-school English exams.',
    'Write ORIGINAL simulated reading material only. Never reproduce or adapt any real exam passage, option or explanation.',
    'The passage must be 120-180 English words, suitable for gaokao reading comprehension, with varied sentence length.',
    'Each target word appears EXACTLY ONCE in the whole passage, and only at its blank position.',
    'Mark EVERY blank in the paragraphs with a unique token {{b1}}, {{b2}}, {{b3}} ... Each token appears EXACTLY ONCE.',
    'Each blank object MUST carry a "slot" field equal to its token (e.g. "b1"), plus "surface" = the exact word form used in the passage.',
    'The "no" field is only a display order and may differ from the slot number. Never infer slot from array order.',
    'Distractors must be the same part of speech and plausible in the same context; never use absurd options.',
    'Return ONLY one strict JSON object. No markdown fences, no commentary, no trailing text.'
  ].join(' ');

  var CACHE_PREFIX = 'shici_article_v1_';
  var RECENT_KEY = 'shici_article_recent_v1';
  var _memCache = {};   // 隐私模式 / 无 sessionStorage 时的同页缓存兜底
  var _recentMem = null; // 近期用词（localStorage 不可用时的同页兜底）
  var _startCount = 0;  // 本页生成次数，用于补足池的轮转偏移
  var state = {
    words: [], article: null, stage: 'idle',
    idx: 0, picked: [], rated: [], source: '', showZh: false
  };
  var _senseMap = null;
  var _bookMap = null;

  /* ── 基础工具 ── */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function uniq(arr) {
    var seen = {}, out = [];
    (arr || []).forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function cacheKey(words) { return CACHE_PREFIX + todayKey() + '_' + words.join(','); }
  function cacheGet(words) {
    var k = cacheKey(words);
    if (_memCache[k]) return _memCache[k];
    try {
      if (typeof sessionStorage === 'undefined') return null;
      var raw = sessionStorage.getItem(k);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      _memCache[k] = parsed;
      return parsed;
    } catch (e) { return null; }
  }
  function cacheSet(words, article) {
    var k = cacheKey(words);
    _memCache[k] = article;
    try {
      if (typeof sessionStorage === 'undefined') return;
      sessionStorage.setItem(k, JSON.stringify(article));
    } catch (e) { /* 隐私模式忽略 */ }
  }
  /* ── 近期用词轮转 ──
   * 记录最近若干篇用过的词，下一篇优先避开，避免「每次都是同一篇」。
   * 只记录词形，不记录文章正文，符合「不落库文章正文」的边界。 */
  function recentGet() {
    if (_recentMem) return _recentMem.slice();
    var arr = [];
    try {
      if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(RECENT_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed)) arr = parsed;
        }
      }
    } catch (e) { /* 隐私模式忽略 */ }
    _recentMem = arr.filter(function (x) { return typeof x === 'string'; }).slice(-40);
    return _recentMem.slice();
  }
  function recentSet(arr) {
    _recentMem = (arr || []).slice(-40);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(RECENT_KEY, JSON.stringify(_recentMem));
    } catch (e) { /* 隐私模式忽略 */ }
  }
  function recentMark(words) {
    var seen = recentGet();
    (words || []).forEach(function (w) {
      var at = seen.indexOf(w);
      if (at >= 0) seen.splice(at, 1);
      seen.push(w);
    });
    recentSet(seen);
  }
  function senseMap() {
    if (_senseMap) return _senseMap;
    _senseMap = {};
    (typeof LEX !== 'undefined' && LEX ? LEX : []).forEach(function (lw) {
      (lw.senses || []).forEach(function (s) {
        if (s && s.sense_id) _senseMap[s.sense_id] = { w: lw.w, text: s.text || '', ipa: lw.ipa || '' };
      });
    });
    return _senseMap;
  }
  function bookMap() {
    if (_bookMap) return _bookMap;
    _bookMap = {};
    var words = (typeof CTX_BOOK !== 'undefined' && CTX_BOOK && CTX_BOOK.words) ? CTX_BOOK.words : [];
    words.forEach(function (x) { if (x && x.headword) _bookMap[x.headword] = x; });
    return _bookMap;
  }
  function validSense(w, sid) {
    var hit = senseMap()[sid];
    return !!(hit && hit.w === w);
  }

  /* ── 空位身份协议 ──
   * 每个空在正文中写成 {{bN}}，blanks[].slot 指向同一个 N。
   * 渲染与回流一律按 slot 定位，不再依赖数组/出现顺序。 */
  function escapeReg(s) {
    return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  function inflections(w) {
    var lw = String(w || '').toLowerCase(), out = [lw];
    if (!lw) return out;
    out.push(lw + 's');
    if (/(s|x|z|ch|sh)$/.test(lw)) out.push(lw + 'es');
    if (/[^aeiou]y$/.test(lw)) out.push(lw.slice(0, -1) + 'ies');
    out.push(lw + 'ed');
    if (/e$/.test(lw)) out.push(lw + 'd');
    if (/[^aeiou][aeiou][^aeiouyxw]$/.test(lw)) {
      out.push(lw + lw.slice(-1) + 'ed', lw + lw.slice(-1) + 'ing');
    }
    out.push(lw + 'ing');
    if (/e$/.test(lw)) out.push(lw.slice(0, -1) + 'ing');
    return uniq(out);
  }
  function extractSlots(text) {
    var counts = {}, order = [], re = /\{\{\s*b(\d+)\s*\}\}/g, m;
    while ((m = re.exec(String(text || ''))) !== null) {
      var k = 'b' + m[1];
      counts[k] = (counts[k] || 0) + 1;
      if (order.indexOf(k) < 0) order.push(k);
    }
    return { counts: counts, order: order };
  }
  /* 旧数据兼容：把 ____ 按顺序升级为 {{bN}}，并回填 slot/surface/paragraph */
  function normalizeArticle(a) {
    var body = a.paragraphs.join(' ');
    if (/\{\{\s*b\d+\s*\}\}/.test(body)) return a;
    var n = 0;
    a.paragraphs = a.paragraphs.map(function (p, pi) {
      return p.replace(/_{3,}/g, function () {
        n++;
        var b = a.blanks[n - 1];
        if (b) {
          if (!b.slot) b.slot = 'b' + n;
          if (b.paragraph == null) b.paragraph = pi;
          if (!b.surface) b.surface = b.answer;
        }
        return '{{b' + n + '}}';
      });
    });
    a.blanks = a.blanks.map(function (b, i) {
      if (!b.slot) b.slot = 'b' + (i + 1);
      if (!b.surface) b.surface = b.answer;
      if (b.paragraph == null) b.paragraph = 0;
      return b;
    });
    a.compat = true;
    return a;
  }

  /* ── 选词：到期 → 高危 → 薄弱 → 精修高频兜底 ──
   * 新鲜度优先：近期用过的词排到队尾，兜底/补足池按轮转偏移取词，
   * 保证连续打开、生成下一篇时都换到新词，而不是永远 first-four。 */
  function pickWords(n) {
    n = n || 4;
    var st = Store.load(), now = Date.now(), scored = {};
    var recent = recentGet();
    function add(w, score) {
      if (!w) return;
      scored[w] = Math.max(scored[w] || 0, score);
    }
    function freshFirst(arr) {
      var fresh = [], used = [];
      (arr || []).forEach(function (w) {
        (recent.indexOf(w) >= 0 ? used : fresh).push(w);
      });
      return fresh.concat(used);
    }
    (function () {
      var cards = st.cards || {}, sm = senseMap();
      for (var sid in cards) {
        var c = cards[sid], hit = sm[sid];
        if (!c || !hit || c.state === 0) continue;         // state 0 = NEW，未学词不进文章
        var due = +c.due || 0;
        if (due <= now + 3 * 86400000) {
          add(hit.w, 1000 - Math.max(0, (due - now) / 86400000) + (+c.lapses || 0) * 10);
        }
      }
    })();
    (function () {
      var q = st.quickPractice || {};
      for (var w in q) {
        var m = +(q[w] && q[w].mastery) || 0;
        if (m < 65) add(w, 60 - m / 2);
      }
    })();
    var list = Object.keys(scored).sort(function (a, b) { return scored[b] - scored[a]; });
    if (list.length) {
      /* 有真实记忆状态时：新鲜（近期没用过）的到期词优先 */
      list = freshFirst(list);
    } else {
      /* 新用户兜底：从整个精修词库轮转，不再永远取 LEX 前 12 个 */
      var lex = (typeof LEX !== 'undefined' && LEX ? LEX : []).map(function (x) { return x.w; }).filter(Boolean);
      if (lex.length) {
        var off = ((_startCount % lex.length) + lex.length) % lex.length;
        list = lex.slice(off).concat(lex.slice(0, off));
      }
    }
    /* 同主题优先聚成一篇，读起来才是连贯短文而不是词表 */
    var bm = bookMap(), first = bm[list[0]], theme = first && first.theme;
    if (theme) {
      var same = list.filter(function (w) { return bm[w] && bm[w].theme === theme; });
      /* 只用「近期没用过」的同主题词聚类，避免把上一篇刚用过的词拉回，造成相邻重复 */
      var freshSame = same.filter(function (w) { return recent.indexOf(w) < 0; });
      if (freshSame.length >= 3) list = freshSame.concat(list.filter(function (w) { return freshSame.indexOf(w) < 0; }));
    }
    /* 补足到 3–5 词：先在「近期没用过」的全词库里按轮转偏移取，
     * 仍不够才放宽到全部词。补足词不写入记忆状态，只作语境同伴。 */
    if (list.length < n) {
      var pool = [];
      (typeof LEX !== 'undefined' && LEX ? LEX : []).forEach(function (x) { if (x && x.w) pool.push(x.w); });
      (typeof CTX_BOOK !== 'undefined' && CTX_BOOK && CTX_BOOK.words ? CTX_BOOK.words : []).forEach(function (x) {
        if (x && x.headword) pool.push(x.headword);
      });
      pool = uniq(pool);
      var freshPool = pool.filter(function (w) { return recent.indexOf(w) < 0 && list.indexOf(w) < 0; });
      var base = freshPool.length ? freshPool : pool;
      var off2 = ((_startCount * n) % (base.length || 1) + (base.length || 1)) % (base.length || 1);
      var rotated = base.slice(off2).concat(base.slice(0, off2));
      rotated.forEach(function (w) {
        if (list.length < n && w && list.indexOf(w) < 0) list.push(w);
      });
      /* 极端小库兜底：仍不足时从全词库顺序补齐 */
      if (list.length < n) {
        pool.forEach(function (w) {
          if (list.length < n && w && list.indexOf(w) < 0) list.push(w);
        });
      }
    }
    return uniq(list).slice(0, n);
  }

  /* ── 提示词：只传词形 / 义项 / 主题，不传任何用户身份信息 ── */
  function buildPrompt(words) {
    var bm = bookMap(), sm = senseMap();
    var lines = words.map(function (w, i) {
      var info = bm[w] || {}, anchors = [];
      ((info.senses || []).filter(function (s) { return s && s.is_trap; })).slice(0, 2)
        .forEach(function (s) { if (s.example) anchors.push(s.example); });
      if (!anchors.length) {
        var lw = (typeof LEX !== 'undefined' && LEX ? LEX : []).filter(function (x) { return x.w === w; })[0];
        if (lw && lw.senses && lw.senses[0] && lw.senses[0].example) anchors.push(lw.senses[0].example);
      }
      return (i + 1) + '. ' + w + ' | theme: ' + (info.theme || 'school life') +
        ' | sense: ' + (info.core_meaning || (sm && sm['s_' + w] ? sm['s_' + w].text : 'exam high-frequency meaning')) +
        (anchors.length ? ' | context anchor: ' + anchors[0] : '');
    });
    return [
      'Target words (each must appear exactly once, at its blank):',
      lines.join('\n'), '',
      'Return strict JSON with this exact shape:',
      '{"title":"...","theme":"...","paragraphs":["...{{b1}}...{{b2}}..."],"translation":"中文大意","blanks":[',
      '{"no":1,"slot":"b1","answer":"word1","surface":"word1","paragraph":0,"sense_id":"","meaning":"中文义项","options":["word1","a","b","c"],"reason":"中文解析"}]}',
      'Rules: 3-5 blanks; use {{b1}}, {{b2}} ... in paragraphs, each token EXACTLY ONCE; the slot field must match its token.',
      'The "no" field is display order only and NEED NOT equal the slot number. "surface" is the exact word form in the passage.',
      '4 options per blank including the answer; target words must NOT appear elsewhere in the passage (including inflected forms).',
      'all text in Chinese must be Simplified Chinese; sense_id may be left empty.'
    ].join('\n');
  }

  /* ── 流式收集：兼容 async iterable / 普通 iterable / Promise ── */
  function chunkText(chunk) {
    if (!chunk) return '';
    try {
      var c = chunk.choices && chunk.choices[0];
      if (c && c.delta && c.delta.content) return String(c.delta.content);
      if (c && c.message && c.message.content) return String(c.message.content);
      if (typeof chunk === 'string') return chunk;
    } catch (e) { /* 忽略异常分片 */ }
    return '';
  }
  function collect(stream) {
    return Promise.resolve(stream).then(function (iter) {
      var text = '';
      if (iter && typeof Symbol !== 'undefined' && iter[Symbol.asyncIterator]) {
        return (function () {
          var p = Promise.resolve();
          (function step() {
            p = p.then(function () {
              return iter[Symbol.asyncIterator]().next();
            }).then(function (r) {
              if (r.done) return null;
              text += chunkText(r.value);
              return step();
            });
          })();
          return p.then(function () { return text; });
        })();
      }
      if (iter && typeof Symbol !== 'undefined' && typeof iter[Symbol.iterator] === 'function') {
        for (var i = 0; i < iter.length; i++) text += chunkText(iter[i]);
        return text;
      }
      if (Array.isArray(iter)) {
        for (var j = 0; j < iter.length; j++) text += chunkText(iter[j]);
        return text;
      }
      return chunkText(iter);
    });
  }
  function cleanJson(text) {
    var s = String(text || '').trim();
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    var a = s.indexOf('{'), b = s.lastIndexOf('}');
    return (a >= 0 && b > a) ? s.slice(a, b + 1) : s;
  }

  /* ── 解析 + 硬校验：任何一项不过，整篇降级 ── */
  function parseArticle(text, words) {
    var obj;
    try { obj = JSON.parse(cleanJson(text)); } catch (e) { return null; }
    if (!obj || !Array.isArray(obj.paragraphs) || !obj.paragraphs.length || !Array.isArray(obj.blanks)) return null;
    if (obj.blanks.length < 3 || obj.blanks.length > 5) return null;
    var isNew = /\{\{\s*b\d+\s*\}\}/.test(obj.paragraphs.join(' '));
    var norm = normalizeArticle({
      paragraphs: obj.paragraphs.map(String),
      blanks: obj.blanks.map(function (b) { return Object.assign({}, b || {}); })
    });
    var body = norm.paragraphs.join(' ');
    var ex = extractSlots(body);
    var slotKeys = Object.keys(ex.counts);

    if (isNew) {
      /* 新协议：正文 slot 与 blanks[].slot 必须一一对应，且各出现一次 */
      var blankKeys = norm.blanks.map(function (b) { return String(b.slot || '').trim(); });
      if (blankKeys.some(function (k) { return !k; })) return null;
      if (uniq(blankKeys).length !== blankKeys.length) return null;
      if (slotKeys.length !== blankKeys.length) return null;
      for (var s = 0; s < slotKeys.length; s++) {
        if (ex.counts[slotKeys[s]] !== 1) return null;
        if (blankKeys.indexOf(slotKeys[s]) < 0) return null;
      }
    } else {
      /* 旧格式：按顺序映射，只做基础数量校验 */
      if (slotKeys.length < norm.blanks.length) return null;
    }

    var clean = [];
    for (var i = 0; i < norm.blanks.length; i++) {
      var b = norm.blanks[i];
      if (!b || typeof b.answer !== 'string' || !Array.isArray(b.options) || b.options.length !== 4) return null;
      var answer = b.answer.trim();
      if (!answer || b.options.map(String).indexOf(answer) < 0) return null;
      if (words && words.length && words.indexOf(answer.toLowerCase()) < 0) return null;
      var surface = String(b.surface || answer).trim() || answer;
      var sid = String(b.sense_id || '').trim();
      if (isNew && inflections(answer.toLowerCase()).indexOf(surface.toLowerCase()) < 0) return null;
      clean.push({
        no: i + 1,
        slot: String(b.slot || ('b' + (i + 1))),
        answer: answer,
        surface: surface,
        paragraph: Math.max(0, +b.paragraph || 0),
        sense_id: validSense(answer, sid) ? sid : '',
        meaning: String(b.meaning || '').trim() || '结合上下文判断',
        options: b.options.map(String),
        reason: String(b.reason || '').trim() || '根据上下文语义选择。',
        light: !validSense(answer, sid)
      });
    }

    if (isNew) {
      /* 防泄漏：移除空位标记后，正文不得出现任何目标词的常见词形 */
      var stripped = body.replace(/\{\{\s*b\d+\s*\}\}/g, ' ');
      for (var q = 0; q < clean.length; q++) {
        var forms = inflections(clean[q].answer.toLowerCase());
        for (var z = 0; z < forms.length; z++) {
          if (forms[z].length < 3) continue;
          if (new RegExp('\\b' + escapeReg(forms[z]) + '\\b', 'i').test(stripped)) return null;
        }
      }
    }

    return {
      title: String(obj.title || '语境微读').trim(),
      theme: String(obj.theme || '综合语境').trim(),
      paragraphs: norm.paragraphs,
      translation: String(obj.translation || '').trim(),
      blanks: clean, source: 'ai', compat: !!norm.compat
    };
  }

  /* ── 本地降级：用词库真实例句拼「微文章」 ── */
  var FALLBACK_POOL = ['access', 'address', 'assess', 'accuse', 'approach', 'approve',
    'assume', 'attach', 'attend', 'avoid', 'bear', 'become', 'believe', 'bring',
    'call', 'carry', 'cause', 'change', 'charge', 'check', 'claim', 'clear'];
  function makeOptions(answer, w, sense) {
    var pool = FALLBACK_POOL.slice();
    (typeof LEX !== 'undefined' && LEX ? LEX : []).forEach(function (x) {
      if (x.w && x.w[0] === answer[0]) pool.push(x.w);
    });
    var others = uniq(pool.filter(function (x) { return x.toLowerCase() !== answer.toLowerCase(); }));
    // 同首字母优先，保证干扰项有迷惑性
    others.sort(function (a, b) {
      var as = a[0] === answer[0] ? 0 : 1, bs = b[0] === answer[0] ? 0 : 1;
      return as - bs;
    });
    var opts = [answer].concat(others.slice(0, 3));
    while (opts.length < 4) opts.push('option' + opts.length);
    return opts.slice(0, 4).sort(function () { return Math.random() - 0.5; });
  }
  /* 返回 {text, surface}：支持词形变化挖空，并记录文中实际词形 */
  function maskSentence(sentence, word, slot) {
    var s = String(sentence || '');
    var forms = inflections(word).slice().sort(function (a, b) { return b.length - a.length; });
    var mark = '{{' + (slot || 'b1') + '}}';
    for (var i = 0; i < forms.length; i++) {
      var f = forms[i];
      if (f.length < 3) continue;
      var re = new RegExp('\\b' + escapeReg(f) + '\\b', 'i');
      var m = re.exec(s);
      if (m) {
        return {
          text: s.slice(0, m.index) + mark + s.slice(m.index + m[0].length),
          surface: m[0]
        };
      }
    }
    return null;
  }
  /* ── 离线语境包：多例句 + 多结构 ──
   * 不再一词一句拼凑。四种骨架轮换，例句按篇序在多义项间轮换，
   * 全部基于词库真实仿真例句，挖不到空时改试其它义项而非通用占位句。 */
  var FORMS = [
    { key: 'scene', name: '场景串联' },
    { key: 'contrast', name: '义项辨析' },
    { key: 'theme', name: '主题串讲' },
    { key: 'quick', name: '快问快答' }
  ];
  var CONNECTORS = [
    'Meanwhile,', 'However,', 'Later that day,', 'In another case,',
    'By contrast,', 'What is more,', 'As a result,', 'For example,'
  ];
  /* 引导句题库：每条骨架两句，句子语义通顺、答案明确。
   * b0 是真填词题，答案/选项/解析逐条写定，按篇序轮换。 */
  var INTRO_BANK = {
    scene: [
      { t: 'Read the passage and {{b0}} the best word for each blank.',
        a: 'choose', o: ['choose', 'make', 'take', 'give'], m: '选择；挑选',
        r: 'choose the best word 是阅读填空题的固定表达。' },
      { t: 'Before you start, {{b0}} the whole passage once.',
        a: 'scan', o: ['scan', 'write', 'draw', 'copy'], m: '快速浏览；扫读',
        r: '做题前先通读全文，scan the passage 指快速扫读。' }
    ],
    contrast: [
      { t: 'A careful reader will {{b0}} that one word has several meanings.',
        a: 'notice', o: ['notice', 'ignore', 'hide', 'forget'], m: '注意到；察觉',
        r: 'notice that 后接完整从句，表示察觉到某件事。' },
      { t: 'The same word may {{b0}} differently in another sentence.',
        a: 'read', o: ['read', 'write', 'draw', 'sing'], m: '理解；解读',
        r: 'read ... differently 表示以不同方式理解同一个词。' }
    ],
    theme: [
      { t: 'In this short text, several words {{b0}} to one common theme.',
        a: 'relate', o: ['relate', 'turn', 'lead', 'point'], m: '与……有关',
        r: 'relate to 表示与某事相关。' },
      { t: 'All these words are {{b0}} to the same topic.',
        a: 'related', o: ['related', 'separate', 'different', 'opposite'], m: '相关的',
        r: 'be related to 表示与……相关。' }
    ],
    quick: [
      { t: 'Read each line and {{b0}} the word that best fits.',
        a: 'select', o: ['select', 'reject', 'ignore', 'repeat'], m: '选择；挑选',
        r: 'select 表示从多个选项中挑出正确的一个。' },
      { t: 'For each question, {{b0}} one answer only.',
        a: 'mark', o: ['mark', 'erase', 'skip', 'guess'], m: '标记；选出',
        r: 'mark one answer 表示只标出一个答案。' }
    ]
  };
  function pickSenseExamples(info, w, rotate) {
    var senses = (info && info.senses || []).filter(function (s) {
      return s && s.example && maskSentence(s.example, w);
    });
    if (!senses.length) return [];
    var trap = senses.filter(function (s) { return s.is_trap; });
    var base = trap.length ? trap : senses;
    /* 从可挖空的例句里按篇序轮换起点，保证同一词不同篇出现不同义项 */
    var out = base.slice();
    var off = ((rotate % out.length) + out.length) % out.length;
    return out.slice(off).concat(out.slice(0, off));
  }
  function localFallback(words, rotate) {
    var bm = bookMap(), sm = senseMap(), blanks = [], themes = [];
    var form = FORMS[(((rotate || 0) % FORMS.length) + FORMS.length) % FORMS.length];
    var picks = [];
    words.forEach(function (w, i) {
      var slot = 'b' + (i + 1);
      var info = bm[w] || {};
      if (info.theme) themes.push(info.theme.replace(/^T-/, ''));
      var examples = pickSenseExamples(info, w, (rotate || 0) + i);
      var pick = examples[0] || null;
      var masked = pick ? maskSentence(pick.example, w, slot) : null;
      var surface = masked ? masked.surface : w;
      var text = masked ? masked.text : w + ' is a key word in this unit.';
      picks.push({ w: w, slot: slot, pick: pick, masked: masked, text: text,
        surface: surface, info: info });
    });
    /* 按骨架组织段落，slot 标记保持不变，渲染层按 slot 定位 */
    var paragraphs = [], intro = '', outro = '';
    var themeLabel = uniq(themes).join(' / ') || '综合语境';
    /* 引导句也挖一个空：用 b0 slot，句子/答案/解析逐条写定并轮换。 */
    var bank = INTRO_BANK[form.key] || INTRO_BANK.scene;
    /* 句子轮换用 Math.floor(rotate/4)，与骨架的 rotate%4 错开周期，
     * 否则同一骨架永远配到同一句，失去轮换意义。 */
    var qi = Math.floor((rotate || 0) / 4);
    var introQ = bank[((qi % bank.length) + bank.length) % bank.length];
    var introText = introQ.t;
    if (form.key === 'scene') {
      intro = introText;
      picks.forEach(function (p, i) {
        var lead = i === 0 ? '' : (CONNECTORS[(rotate + i) % CONNECTORS.length] + ' ');
        var bodyText = p.text.charAt(0).toLowerCase() + p.text.slice(1);
        paragraphs.push(lead ? lead + bodyText : p.text);
      });
      outro = 'The four words above are all high-frequency in gaokao reading.';
    } else if (form.key === 'contrast') {
      intro = introText;
      picks.forEach(function (p) {
        paragraphs.push(p.text);
        var alts = pickSenseExamples(p.info, p.w, (rotate || 0) + 1);
        var alt = alts.filter(function (s) { return s !== p.pick; })[0];
        if (alt) {
          paragraphs.push('（辨析：' + esc(p.w) + ' 还可表示「' + esc(alt.text || '') + '」，但本句语境取「' + esc(p.pick ? p.pick.text : '') + '」。）');
        }
      });
      outro = 'Same word, different sense — context decides.';
    } else if (form.key === 'theme') {
      intro = themeLabel + ' · ' + introText;
      picks.forEach(function (p) { paragraphs.push(p.text); });
      outro = 'Notice how each word takes a different role in its sentence.';
    } else {
      intro = introText;
      picks.forEach(function (p, i) {
        paragraphs.push('Q' + (i + 1) + '. ' + p.text);
      });
      outro = 'Check your choices against the meanings below.';
    }
    if (intro) paragraphs.unshift(intro);
    if (outro) paragraphs.push(outro);

    /* 引导句空位 b0：句子/答案/选项/解析逐条写定，按篇序轮换 */
    blanks.push({
      no: 1, slot: 'b0', answer: introQ.a,
      surface: introQ.a,
      paragraph: 0,
      sense_id: '',
      meaning: introQ.m,
      options: introQ.o.slice(),
      reason: introQ.r,
      source: 'offline',
      light: true, zh: ''
    });

    picks.forEach(function (p, i) {
      var sid = '';
      if (p.pick) {
        for (var k in sm) { if (sm[k].w === p.w && sm[k].text === p.pick.text) { sid = k; break; } }
      }
      var altMeaning = p.info.core_meaning || '核心义';
      /* 找到该 slot 实际所在段落，供 slotSentence 精确取句 */
      var paraAt = 0;
      for (var pi = 0; pi < paragraphs.length; pi++) {
        if (paragraphs[pi].indexOf(p.slot) >= 0) { paraAt = pi; break; }
      }
      blanks.push({
        no: i + 2, slot: p.slot, answer: p.w, surface: p.surface, paragraph: paraAt,
        sense_id: sid,
        meaning: p.pick ? p.pick.text : altMeaning,
        options: makeOptions(p.w, p.w, p.pick),
        reason: p.pick ? ('语境线索：' + p.pick.text + (p.pick.example_zh ? '（' + p.pick.example_zh + '）' : '')) : '根据上下文选择最恰当的词。',
        source: 'offline',
        light: !sid, zh: p.pick ? p.pick.example_zh : ''
      });
    });
    return {
      title: '语境微读 · ' + form.name + ' · ' + words.slice(0, 2).join(' & '),
      theme: themeLabel,
      form: form.key, formName: form.name,
      paragraphs: paragraphs,
      translation: blanks.map(function (b) { return b.zh; }).filter(Boolean).join(' '),
      blanks: blanks, source: 'offline', compat: false
    };
  }

  /* ── 生成入口：缓存 → 在线 → 降级 ── */
  function client() {
    try {
      return (typeof CloudStore !== 'undefined' && CloudStore && typeof CloudStore.getClient === 'function')
        ? CloudStore.getClient() : null;
    } catch (e) { return null; }
  }
  function generate(words, force) {
    if (!force) {
      var cached = cacheGet(words);
      if (cached) return Promise.resolve(cached);
    }
    var cl = client();
    if (!cl || !cl.llm || !cl.llm.models || !cl.llm.chat) return Promise.resolve(null);
    return Promise.resolve()
      .then(function () { return cl.llm.models.list(); })
      .then(function (models) {
        var arr = Array.isArray(models) ? models : ((models && models.data) || []);
        var m = arr.filter(function (x) { return x && x.disabled !== true && x.enabled !== false; })[0];
        if (!m) throw new Error('NO_MODEL');
        var modelId = m.id || m.name;
        return collect(cl.llm.chat.completions.create({
          model: modelId,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: buildPrompt(words) }
          ],
          stream: true,
          temperature: 0.7
        }));
      })
      .then(function (text) {
        var a = parseArticle(text, words);
        if (a) cacheSet(words, a);
        return a;
      })
      .catch(function () { return null; });
  }

  /* ── 页面渲染 ── */
  function body() { return document.getElementById('arBody'); }
  function setBar(done, total) {
    var bar = document.getElementById('arBar'), cnt = document.getElementById('arCnt');
    if (bar) bar.style.width = Math.round(total ? done / total * 100 : 0) + '%';
    if (cnt) cnt.textContent = total ? (done + '/' + total) : '';
  }
  /* 按 slot 身份渲染，彻底取代「按出现顺序替换」。
   * reading：全部还原为文中词形；answer：只高亮当前空，其余显示灰色答案；
   * result：全部还原为词典答案。 */
  function renderSlots(text, a, mode, focusSlot) {
    return String(text || '').replace(/\{\{\s*b(\d+)\s*\}\}/g, function (all, n) {
      var slot = 'b' + n, b = null;
      for (var i = 0; i < a.blanks.length; i++) {
        if (a.blanks[i].slot === slot) { b = a.blanks[i]; break; }
      }
      if (!b) return esc(all);
      if (mode === 'reading') return '<mark class="ar-hl">' + esc(b.surface || b.answer) + '</mark>';
      if (mode === 'answer') {
        return slot === focusSlot
          ? '<span class="ar-slot">____</span>'
          : '<span class="ar-locked">' + esc(b.surface || b.answer) + '</span>';
      }
      return '<mark class="ar-hl">' + esc(b.answer) + '</mark>';
    });
  }
  function textOf(a, mode, focusSlot) {
    return a.paragraphs.map(function (p) {
      return renderSlots(p, a, mode || 'reading', focusSlot);
    }).join('</p><p>');
  }
  /* 只截取包含指定 slot 的那一句，避免学生在整篇里找空 */
  function slotSentence(a, slot) {
    var b = null;
    for (var i = 0; i < a.blanks.length; i++) {
      if (a.blanks[i].slot === slot) { b = a.blanks[i]; break; }
    }
    var text = (b && a.paragraphs[b.paragraph]) || a.paragraphs.join(' ');
    var parts = String(text).match(/[^.!?。！？]+[.!?。！？]?/g) || [text];
    var re = new RegExp('\\{\\{\\s*' + escapeReg(slot) + '\\s*\\}\\}');
    for (var k = 0; k < parts.length; k++) {
      if (re.test(parts[k])) return parts[k].trim();
    }
    return String(text).trim();
  }
  function render() {
    var el = body(); if (!el) return;
    var a = state.article;
    if (state.stage === 'loading') {
      setBar(0, 1);
      el.innerHTML = '<div class="ar-card"><div class="ar-loading">' +
        '<div class="ar-spin"></div><b>正在生成你的专属语境短文…</b>' +
        '<p>把「' + esc(state.words.join(' / ')) + '」放进一篇连贯文章，大约几秒钟</p></div></div>';
      return;
    }
    if (!a) {
      el.innerHTML = '<div class="ar-card"><div class="ar-empty">暂时没有可用的语境内容，请稍后再试。</div></div>';
      return;
    }
    if (state.stage === 'reading') {
      setBar(0, a.blanks.length);
      el.innerHTML = '<div class="ar-card">' +
        '<div class="ar-kicker">' + esc(a.theme) + ' · ' + (a.source === 'ai' ? 'AI 生成语境' : '离线语境包' + (a.formName ? ' · ' + esc(a.formName) : '')) + '</div>' +
        '<h3 class="ar-title">' + esc(a.title) + '</h3>' +
        '<p class="ar-text">' + textOf(a, 'reading') + '</p>' +
        (a.translation ? '<div class="ar-zh' + (state.showZh ? ' on' : '') + '" onclick="Article.toggleZh()">' +
          '<b>中文大意 · ' + (state.showZh ? '点击收起' : '点击展开') + '</b>' +
          (state.showZh ? '<div>' + esc(a.translation) + '</div>' : '') + '</div>' : '') +
        '<div class="ar-tip">先通读一遍，注意加粗的目标词在句中怎么用。读完了再进入填词。</div>' +
        '<button class="btn btn-primary" style="width:100%" onclick="Article.toAnswer()">读完了 · 开始语境填词</button>' +
        '</div>';
      return;
    }
    if (state.stage === 'answer') {
      var idx = state.idx, b = a.blanks[idx], done = state.rated.length;
      setBar(done, a.blanks.length);
      var picked = state.picked[idx], rated = state.rated[idx];
      var opts = b.options.map(function (t, i) {
        var cls = '';
        if (picked != null) {
          if (t === b.answer) cls = ' right';
          else if (i === picked) cls = ' wrong';
        }
        return '<button class="ar-opt' + cls + '" onclick="Article.pick(' + i + ')"' + (rated ? ' disabled' : '') + '>' +
          '<span>' + 'ABCD'[i] + '</span>' + esc(t) + '</button>';
      }).join('');
      var fb = '';
      if (picked != null && !rated) {
        var ok = b.options[picked] === b.answer;
        fb = '<div class="ar-fb ' + (ok ? 'ok' : 'no') + '"><b>' + (ok ? '选对了' : '再想想') + '</b>' +
          '<p>' + esc(b.reason) + '</p>' +
          '<div class="ar-meaning">此处 <b>' + esc(b.answer) + '</b> = ' + esc(b.meaning) + '</div>' +
          '<div class="ar-rate-tip">刚才这道题，你真实的掌握情况是？</div>' +
          '<div class="ar-rate">' +
          '<button onclick="Article.rate(3)">认识<small>会拉长复习间隔</small></button>' +
          '<button onclick="Article.rate(2)">犹豫<small>按中等间隔复习</small></button>' +
          '<button onclick="Article.rate(1)">忘了<small>明天重点再见</small></button>' +
          '</div></div>';
      } else if (rated) {
        fb = '<div class="ar-next"><button class="btn btn-primary" style="width:100%" onclick="Article.next()">' +
          (idx + 1 < a.blanks.length ? '下一个空' : '查看本篇结果') + '</button></div>';
      }
      el.innerHTML = '<div class="ar-card">' +
        '<div class="ar-qhead">第 ' + (idx + 1) + ' / ' + a.blanks.length + ' 空 · 空位 ' + esc(b.slot) +
          (b.surface && b.surface.toLowerCase() !== b.answer.toLowerCase()
            ? '（文中词形：' + esc(b.surface) + '）' : '') + ' · 已评 ' + done + ' 题</div>' +
        '<p class="ar-text ar-sentence">' +
          renderSlots(slotSentence(a, b.slot), a, 'answer', b.slot) + '</p>' +
        '<div class="ar-opts">' + opts + '</div>' + fb + '</div>';
      return;
    }
    if (state.stage === 'result') {
      var right = 0;
      a.blanks.forEach(function (b, i) { if (state.picked[i] != null && b.options[state.picked[i]] === b.answer) right++; });
      var rows = a.blanks.map(function (b, i) {
        var meta = Store.studyMeta(b.answer);
        var due = meta && isFinite(meta.due) && meta.due !== Infinity
          ? Math.max(0, Math.ceil(meta.due)) + ' 天后复习' : '进入复习队列';
        var form = (b.surface && b.surface.toLowerCase() !== b.answer.toLowerCase())
          ? '文中 ' + esc(b.surface) + ' · ' : '';
        return '<div class="ar-row"><b>' + esc(b.answer) + '</b><span>' + esc(b.meaning) + '</span>' +
          '<em>' + esc(b.slot || ('b' + (i + 1))) + ' · ' + form +
          (state.rated[i] === 3 ? '认识' : (state.rated[i] === 2 ? '犹豫' : '忘了')) + ' · ' + due + '</em></div>';
      }).join('');
      setBar(a.blanks.length, a.blanks.length);
      el.innerHTML = '<div class="ar-card">' +
        '<div class="ar-kicker">本篇完成 · ' + (a.source === 'ai' ? 'AI 生成语境' : '离线语境包') + '</div>' +
        '<h3 class="ar-title">' + right + ' / ' + a.blanks.length + ' 空选对</h3>' +
        '<div class="ar-tip">自评结果已写回记忆算法，即使选对但点了「犹豫」，系统也会缩短复习间隔。</div>' +
        '<div class="ar-rows">' + rows + '</div>' +
        '<button class="btn btn-primary" style="width:100%" onclick="Article.nextArticle()">按最新记忆状态 · 生成下一篇</button>' +
        '<button class="btn btn-ghost" style="width:100%;margin-top:8px" onclick="go(\'s-study\')">回到词卡背词</button>' +
        '</div>';
    }
  }

  /* ── 交互动作 ── */
  function start(force) {
    state.toAnswerAt = null;
    state.words = pickWords(4);
    /* 本篇选词记为「近期已用」，下一篇自动避开；递增轮转偏移。 */
    recentMark(state.words);
    _startCount++;
    state.stage = 'loading'; state.idx = 0; state.picked = []; state.rated = [];
    state.showZh = false;
    render();
    var words = state.words.slice();
    return generate(words, !!force).then(function (a) {
      // 用户中途离开则不覆盖当前页面
      if (state.stage !== 'loading' || words.join() !== state.words.join()) return;
      state.article = a || localFallback(words, _startCount - 1);
      state.source = state.article.source;
      state.stage = 'reading';
      render();
    });
  }
  function open() { go('s-article'); start(false); }
  function nextArticle() { start(true); }
  function toAnswer() { if (state.stage === 'reading') { state.stage = 'answer'; render(); } }
  function toggleZh() { state.showZh = !state.showZh; render(); }
  function pick(i) {
    var a = state.article;
    if (!a || state.stage !== 'answer' || state.rated[state.idx] != null) return;
    state.picked[state.idx] = i;
    render();
  }
  function rate(r) {
    var a = state.article;
    if (!a || state.stage !== 'answer') return;
    var idx = state.idx, b = a.blanks[idx];
    if (state.rated[idx] != null) return;
    state.rated[idx] = r;
    applyFeedback(b, r);
    render();
  }
  function applyFeedback(b, rating) {
    var w = b.answer, sid = b.sense_id;
    try {
      if (sid && validSense(w, sid) && Store.isLexWord(w)) {
        Store.reviewSense(sid, rating, w);
      } else {
        Store.practiceQuick(w, rating);
      }
      Store.reviewFamily(w, rating, 'article');
      if (rating === 1 && typeof Store.noteDailyWrong === 'function') Store.noteDailyWrong(w);
      if (typeof syncStats === 'function') syncStats();
      if (typeof renderGrowth === 'function') renderGrowth(true);
    } catch (e) { /* 单题回流失败不影响整篇作答 */ }
  }
  function next() {
    var a = state.article; if (!a) return;
    if (state.idx + 1 < a.blanks.length) {
      state.idx++;
      render();
    } else {
      state.stage = 'result';
      render();
    }
  }

  return {
    open: open, start: start, nextArticle: nextArticle, toAnswer: toAnswer,
    toggleZh: toggleZh, pick: pick, rate: rate, next: next,
    pickWords: pickWords, buildPrompt: buildPrompt, parseArticle: parseArticle,
    localFallback: localFallback, generate: generate,
    normalizeArticle: normalizeArticle, extractSlots: extractSlots,
    inflections: inflections, renderSlots: renderSlots,
    slotSentence: slotSentence, textOf: textOf,
    state: function () { return state; },
    _render: render
  };
})();
