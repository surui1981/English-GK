/* ============================================================
 * 拾词 · 启动编排（游客优先 + 登录增强）
 * ------------------------------------------------------------
 * 游客：直接用本机暂存数据渲染，全部学习功能开放，无登录墙。
 * 登录：拉取云端快照覆盖本机 → 迁移本地进度 → 注入同步钩子。
 * 需要账号的动作（购买/兑换/周报）走 requireLogin：暂存意图 →
 * 引导到「我的」页登录 → 登录成功后自动续做。
 * ============================================================ */
(function () {
  'use strict';

  function byId(id) { return document.getElementById(id); }
  function show(id, on) { var el = byId(id); if (el) el.style.display = on ? '' : 'none'; }
  function msg(text, isError) {
    var el = byId('loginMsg');
    if (!el) return;
    el.textContent = text || '';
    el.style.color = isError ? 'var(--danger)' : 'var(--accent-deep)';
  }
  function busy(on) {
    [byId('btnSendCode'), byId('btnLoginPhone'), byId('btnWechat'), byId('btnRedeem')]
      .forEach(function (b) { if (b) b.disabled = !!on; });
  }

  var PENDING_CODE = 'shici_pending_redeem';
  function rememberCode(code) {
    try { sessionStorage.setItem(PENDING_CODE, code); } catch (e) { /* 隐私模式忽略 */ }
  }
  function takeCode() {
    try {
      var c = sessionStorage.getItem(PENDING_CODE);
      if (c) sessionStorage.removeItem(PENDING_CODE);
      return c;
    } catch (e) { return null; }
  }

  /* 延后动作：登录后自动续做（购买 / 周报 / 兑换等） */
  var pendingAction = null;
  function requireLogin(action, hint) {
    if (CloudStore.getSession()) { if (action) action(); return true; }
    pendingAction = action || null;
    if (hint) msg(hint, false);
    if (typeof go === 'function') go('s-me');
    var card = byId('meLoginCard');
    if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    var p = byId('loginPhone');
    if (p && p.focus) setTimeout(function () { p.focus(); }, 120);
    return false;
  }
  window.__requireLogin = requireLogin;
  /* 供回归测试读取问候逻辑（只读，不改变渲染行为） */
  window.__greet = { word: greetWord, mask: maskPhone, render: renderGreeting };
  /* 供回归测试读取学段切换与文案（只读，不改变渲染行为） */
  window.__stage = {
    render: renderStageSwitch, copy: applyStageCopy,
    pickers: renderStagePickers, layout: applyHomeLayout, home: renderStageHome
  };
  /* 首页模块随学习记录变化刷新（app.js 的 syncStats 会调用） */
  window.renderStageHome = renderStageHome;
  window.applyHomeLayout = applyHomeLayout;

  /* 时段问候：凌晨/早上/下午/晚上自动切换 */
  function greetWord() {
    var h = new Date().getHours();
    if (h < 5) return '夜深了';
    if (h < 11) return '早上好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  }
  /* 手机号脱敏：保留前 3 后 4 位，中间星号，避免完整号码暴露 */
  function maskPhone(phone) {
    var s = String(phone || '').replace(/\D/g, '');
    if (s.length === 11) return s.slice(0, 3) + '****' + s.slice(7);
    if (s.length >= 7) return s.slice(0, 3) + '****' + s.slice(-4);
    return s;
  }
  /* 首页问候语：登录用户=时段问候+脱敏手机号；游客=通用问候 */
  function renderGreeting(session) {
    var el = byId('cdGreet');
    if (!el) return;
    var u = (session && session.user) || {};
    var phone = u.phone || u.phone_number || u.mobile || '';
    if (session && phone) {
      el.textContent = greetWord() + '，' + maskPhone(phone);
    } else {
      el.textContent = greetWord() + '，同学';
    }
  }

  function renderAuthUI(session) {
    var loggedIn = !!session;
    show('meLoginCard', !loggedIn);
    show('memberHead', loggedIn);
    show('btnSignOut', loggedIn);
    var u = (session && session.user) || {};
    var name = u.name || '同学';
    var n = byId('userName'); if (n) n.textContent = name;
    var av = byId('userAvatar'); if (av) av.textContent = (name || '同').slice(0, 1);
    var badge = byId('userTier');
    if (badge) badge.textContent = loggedIn ? (Store.hasAll() ? '全包用户' : '普通用户') : '游客';
    renderGreeting(session);
  }

  /* 展示当前账号绑定的兑换码（学号） */
  function refreshStudentId() {
    var box = byId('studentIdBox');
    if (!box) return;
    if (!CloudStore.getSession()) { box.innerHTML = ''; return; }
    CloudStore.myRedeemCode().then(function (r) {
      if (r && r.code) {
        box.innerHTML = '<div class="sid-card"><div class="lb">我的学号（兑换码）</div>' +
          '<div class="code">' + r.code + '</div>' +
          '<div class="mt">一码一号 · 终身绑定 · 绑定于 ' +
          new Date(r.bound_at).toLocaleDateString('zh-CN') + '</div></div>';
      } else { box.innerHTML = ''; }
    }).catch(function () { box.innerHTML = ''; });
  }

  /* 兑换 */
  var REDEEM_REASON = {
    INVALID: '兑换码不存在，请检查后重试', EXPIRED: '兑换码已过期',
    VOID: '兑换码已作废', TAKEN: '该兑换码已被其他账号使用'
  };
  function doRedeem(code) {
    return CloudStore.redeemCode(code).then(function (r) {
      if (!r || !r.ok) throw new Error((r && REDEEM_REASON[r.reason]) || '兑换失败，请稍后重试');
      var tier = (r && r.entitlement) || 'all';
      var label = tier === 'materials' ? '资料包' : '全包';
      return CloudStore.applyFullEntitlement(tier).then(function () {
        if (typeof clearPendingOrder === 'function') clearPendingOrder(tier);
        if (typeof recordRedeemOrder === 'function') recordRedeemOrder(r.code, tier);
        if (typeof refreshAppUI === 'function') refreshAppUI();
        renderAuthUI(CloudStore.getSession());
        if (typeof showReward === 'function') showReward('兑换成功', label + '已解锁 · 学号 ' + r.code, false);
      });
    });
  }
  function onRedeem() {
    var raw = ((byId('redeemInput') || {}).value || '').trim();
    var code = (typeof normalizeRedeemCode === 'function')
      ? normalizeRedeemCode(raw) : raw.toUpperCase();
    if (!code) { msg('请输入兑换码', true); return; }
    var input = byId('redeemInput'); if (input) input.value = code;
    if (!CloudStore.getSession()) {
      rememberCode(code);
      msg('兑换码已记录，请先登录，登录后将自动兑换。', false);
      var p = byId('loginPhone'); if (p && p.focus) p.focus();
      return;
    }
    msg('正在兑换…', false); busy(true);
    doRedeem(code).then(function () {
      busy(false); msg('兑换成功，全包已解锁！', false);
    }).catch(function (e) { busy(false); msg(e.message, true); });
  }
  function consumePendingCode() {
    var code = takeCode();
    if (!code) return Promise.resolve(false);
    return doRedeem(code).then(function () { return true; }).catch(function (e) {
      CloudStore.setStatus('自动兑换未完成：' + e.message, true);
      return false;
    });
  }

  /* 首登自举：管理员表为空时首位登录者自动成为管理员 */
  var bootstrapTried = false;
  function tryBootstrapAdmin() {
    if (bootstrapTried) return Promise.resolve(false);
    bootstrapTried = true;
    return CloudStore.bootstrapFirstAdmin().then(function (r) {
      if (r && r.ok && r.first) {
        if (typeof showReward === 'function') showReward('管理员已开通', '你是首个登录账号，已进入管理白名单', false);
        CloudStore.setStatus('已开通管理员权限', false);
        return true;
      }
      return false;
    }).catch(function () { return false; });
  }

  /* 游客本地暂存 + 云端快照合并：学习记录不因登录而丢失。
   * 冲突口径：练习次数/掌握度取大值，首次学会时间取早值，
   * FSRS 卡以复习次数多的一方为准，日志按内容去重后合并。 */
  function mergeCounter(a, b) {
    var out = {}, k;
    a = a || {}; b = b || {};
    for (k in a) out[k] = (+a[k] || 0);
    for (k in b) out[k] = (out[k] || 0) + (+b[k] || 0);
    return out;
  }
  function mergeStates(local, remote) {
    if (!remote || typeof remote !== 'object') return local;
    var out = JSON.parse(JSON.stringify(remote));
    var k, w;

    /* 词形/义项列表：并集 */
    var ls = local.wordSenses || {}, rs = out.wordSenses || {};
    for (w in ls) {
      if (!rs[w]) { rs[w] = (ls[w] || []).slice(); continue; }
      var seenS = {}, arrS = (rs[w] || []).concat(ls[w] || []);
      rs[w] = arrS.filter(function (s) { if (seenS[s]) return false; seenS[s] = 1; return true; });
    }
    out.wordSenses = rs;

    /* 覆盖词轻量记录：次数与熟练度取大值 */
    var lq = local.quickPractice || {}, rq = out.quickPractice || {};
    for (w in lq) {
      var a = lq[w] || {}, b = rq[w] || { count: 0, mastery: 0, lastAt: 0 };
      rq[w] = {
        count: Math.max(+a.count || 0, +b.count || 0),
        mastery: Math.max(+a.mastery || 0, +b.mastery || 0),
        lastAt: Math.max(+a.lastAt || 0, +b.lastAt || 0)
      };
    }
    out.quickPractice = rq;

    /* 红转绿时刻取最早，避免登录把已学词打回新词 */
    var ll = local.learnedAt || {}, rl = out.learnedAt || {};
    for (w in ll) {
      var lv = +ll[w] || 0, rv = +rl[w] || 0;
      if (lv) rl[w] = rv ? Math.min(lv, rv) : lv;
    }
    out.learnedAt = rl;

    /* FSRS 卡片：复习次数多的一方胜出，云端没有则直接带入 */
    ['cards', 'families'].forEach(function (key) {
      var lc = local[key] || {}, rc = out[key] || {};
      for (var id in lc) {
        if (!rc[id]) { rc[id] = lc[id]; continue; }
        var ln = (+lc[id].reps || 0) + (+lc[id].lapses || 0);
        var rn = (+rc[id].reps || 0) + (+rc[id].lapses || 0);
        if (ln > rn) rc[id] = lc[id];
      }
      out[key] = rc;
    });

    /* 日志：按内容去重，保留最近 2000 条 */
    ['log', 'familyLog'].forEach(function (key) {
      var arr = (out[key] || []).concat(local[key] || []);
      var seen = {}, uniq = [];
      for (var i = arr.length - 1; i >= 0; i--) {
        var sig = JSON.stringify(arr[i]);
        if (seen[sig]) continue;
        seen[sig] = 1; uniq.push(arr[i]);
      }
      out[key] = uniq.reverse().slice(-2000);
    });

    out.days = (out.days || []).concat(local.days || [])
      .filter(function (d, i, xs) { return xs.indexOf(d) === i; }).sort();
    out.seconds = Math.max(+out.seconds || 0, +local.seconds || 0);
    out.startedAt = out.startedAt || local.startedAt || null;

    var lz = local.quiz || {}, rz = out.quiz || {};
    out.quiz = {
      answered: (+rz.answered || 0) + (+lz.answered || 0),
      right: (+rz.right || 0) + (+lz.right || 0),
      wrong: (+rz.wrong || 0) + (+lz.wrong || 0),
      byModule: mergeCounter(rz.byModule, lz.byModule),
      byType: mergeCounter(rz.byType, lz.byType)
    };
    return out;
  }

  /* 登录后：合并游客暂存与云端快照，续做待办 */
  function enterApp(session) {
    return CloudStore.load().then(function (remote) {
      var local = Store.snapshot();
      var curStage = (typeof Store.stage === 'function') ? Store.stage() : 'gaokao';
      var remoteState = remote && remote.state;
      /* 云端快照带学段标记：不同学段不得互相合并，权益仍照常恢复 */
      var crossStage = !!(remoteState && remoteState._stage && remoteState._stage !== curStage);
      if (remoteState && !crossStage) {
        Store.hydrate(mergeStates(local.state, remoteState), remote.entitlements);
        CloudStore.push(); // 合并结果立即回写云端，游客进度完成上云
      } else {
        Store.hydrate(local.state,
          (remote && remote.entitlements) ? remote.entitlements : local.entitlements);
        CloudStore.push();
        if (crossStage) CloudStore.setStatus('当前资料包进度按本地保存', false);
      }
      Store.setSyncHook(CloudStore.schedulePush);
      CloudStore.markReady();
      if (typeof refreshAppUI === 'function') refreshAppUI();
      renderAuthUI(session);
      refreshStudentId();
      msg('', false);
      CloudStore.setStatus(remote ? '已从云端恢复进度' : '进度将保存到云端', false);
      return tryBootstrapAdmin()
        .then(function () { return consumePendingCode(); })
        .then(function () {
          if (pendingAction) { var a = pendingAction; pendingAction = null; try { a(); } catch (e) {} }
        });
    });
  }

  /* 游客启动：用本地暂存直接渲染，不弹登录墙 */
  function enterGuest(callbackMsg) {
    Store.setSyncHook(null);
    if (typeof refreshAppUI === 'function') refreshAppUI();
    renderAuthUI(null);
    refreshStudentId();
    if (callbackMsg) msg(callbackMsg, true);
    CloudStore.setStatus('游客模式 · 进度暂存在本机', false);
  }

  function onSendCode() {
    var phone = (byId('loginPhone') || {}).value || '';
    msg('正在发送验证码…', false); busy(true);
    CloudStore.sendPhoneCode(phone).then(function () {
      busy(false); msg('验证码已发送，请查收短信。', false);
    }).catch(function (e) { busy(false); msg(e.message || '发送失败，请稍后重试。', true); });
  }
  function onSubmitPhone() {
    var phone = (byId('loginPhone') || {}).value || '';
    var token = (byId('loginCode') || {}).value || '';
    msg('正在登录…', false); busy(true);
    CloudStore.submitPhoneLogin(phone, token).then(function (session) {
      busy(false); return enterApp(session);
    }).catch(function (e) { busy(false); msg(e.message || '登录失败，请重试。', true); });
  }
  function onWechat() {
    busy(true);
    CloudStore.signInWechat().catch(function (e) { busy(false); msg(e.message || '微信登录失败，请重试。', true); });
  }
  function onSignOut() {
    if (!confirm('退出后本机暂存进度仍会保留，确定退出？')) return;
    CloudStore.flush().then(function () { return CloudStore.signOut(); }).then(function (ok) {
      if (!ok) { CloudStore.setStatus(CloudStore.lastErrorMessage(), true); return; }
      Store.setSyncHook(null);
      location.reload();
    });
  }

  function wire() {
    var b;
    if ((b = byId('btnSendCode'))) b.addEventListener('click', onSendCode);
    if ((b = byId('btnLoginPhone'))) b.addEventListener('click', onSubmitPhone);
    if ((b = byId('btnWechat'))) b.addEventListener('click', onWechat);
    if ((b = byId('btnRedeem'))) b.addEventListener('click', onRedeem);
    if ((b = byId('redeemInput'))) b.addEventListener('input', function () {
      var el = this, v = el.value || '';
      var n = (typeof normalizeRedeemCode === 'function') ? normalizeRedeemCode(v) : '';
      if (n && n !== v) el.value = n;
    });
    if ((b = byId('btnSignOut'))) b.addEventListener('click', onSignOut);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && CloudStore.isReady()) CloudStore.flush();
    });
  }

  /* 资料页学段切换条：高考 / 初中可切换，小学未建包时显示筹备中 */
  function renderStageSwitch() {
    var box = byId('stageSwitch');
    if (!box || typeof Stage === 'undefined') return;
    var cur = Stage.current();
    var list = (typeof Stage.allStages === 'function') ? Stage.allStages() : Stage.options();
    var p = Stage.profile(), tiers = p.tiers || {};
    var note = (p.label || cur) + ' · ' + (p.totalWords || 0) + ' 词'
      + (cur === 'primary'
        ? ' · 掌握 ' + (tiers.materials || 0) + ' / 了解 ' + Math.max(0, (tiers.all || 0) - (tiers.materials || 0))
        : '');
    var html = '<span class="ss-label">学段资料</span>' +
      '<span class="ss-note">当前：' + escHtml(note) + '</span>' + list.map(function (s) {
      var avail = s.available !== false;
      return '<button class="ss-btn' + (s.id === cur ? ' on' : '') + (avail ? '' : ' off') + '"' +
        (avail ? ' onclick="Stage && Stage.switchTo(\'' + s.id + '\')"'
               : ' disabled title="资料筹备中，暂不可切换"') + '>' +
        escHtml(s.short || s.label) + (avail ? '' : ' · 筹备中') + '</button>';
    }).join('');
    box.innerHTML = html;
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* 应用当前学段的静态文案（倒计时标签 / 进度标签），供切换学段后刷新 */
  function applyStageCopy() {
    if (typeof Stage === 'undefined') return;
    var p = Stage.profile();
    var copy = p.copy || {};
    var set = function (id, v) {
      var el = byId(id);
      if (el && v) el.textContent = v;
    };
    set('cdLabel', copy.countdown);
    set('cdProgressLabel', copy.progressLabel);
    set('homeQuizTitle', copy.quizTitle);
  }

  /* ============================================================
   * 学段首页：一套结构、三套布局与配色
   * ------------------------------------------------------------
   * 学段来源只有一个（Stage.current()），这里只做三件事：
   *   1) 给 <html> 打 data-stage，CSS 换整套配色令牌
   *   2) 按学段布局表重排首页模块，并显隐学段专属卡片
   *   3) 填充阶段专属首屏（小学星星卡 / 初中单元卡 / 小学课本进度）
   * 切换入口在「我的 → 学习阶段」，首页只展示当前阶段。
   * ============================================================ */
  function applyHomeLayout() {
    if (typeof Stage === 'undefined' || !document.querySelector) return;
    var cur = Stage.current();
    /* 配色与布局同源：每次都按当前学段重打 data-stage，避免两处状态不一致 */
    if (Stage.chrome) Stage.chrome(cur);
    var ptop = document.querySelector('#s-home .ptop');
    if (!ptop) return;
    var order = Stage.homeOrder(cur);
    var listed = {};
    order.forEach(function (id) { listed[id] = 1; });

    /* 1) 显隐：布局表未列出的模块一律隐藏（小学因此没有倒计时卡）
     * 注意：今日任务卡的 display:block 是行内样式、且是布局前提（CSS 里是 flex），
     * 所以显隐必须「记住原始行内值再还原」，不能简单置空。 */
    var setHidden = function (el, hide) {
      if (!el || !el.style) return;
      /* 原始值存在元素自身上，避免依赖 DOM 属性 API（测试环境是精简桩） */
      if (el.__odisp === undefined) el.__odisp = el.style.display || '';
      el.style.display = hide ? 'none' : el.__odisp;
    };
    var mods = Stage.HOME_MODULES || [];
    for (var i = 0; i < mods.length; i++) {
      var m = byId(mods[i]);
      if (m) setHidden(m, !listed[mods[i]]);
    }
    /* 1b) 兜底：带 data-only 的额外模块按学段显隐 */
    var onlys = ptop.querySelectorAll ? ptop.querySelectorAll('[data-only]') : [];
    for (var k = 0; k < onlys.length; k++) {
      var el = onlys[k];
      setHidden(el, el.getAttribute('data-only') !== cur);
    }
    /* 2) 顺序：按布局表依次追加，未列出的模块（学段标识条）保持原位 */
    for (var j = 0; j < order.length; j++) {
      var node = byId(order[j]);
      if (node && node.parentNode === ptop && ptop.appendChild) ptop.appendChild(node);
    }
    /* 3) 被隐藏的模块统一沉到末尾，保证可见区顺序稳定 */
    for (var n = 0; n < mods.length; n++) {
      if (listed[mods[n]]) continue;
      var hid = byId(mods[n]);
      if (hid && hid.parentNode === ptop && ptop.appendChild) ptop.appendChild(hid);
    }
    /* 4) 版权行固定在最底部：隐藏模块沉到末尾后，再把版权行压到最后 */
    var legal = byId('homeLegal');
    if (legal && legal.parentNode === ptop && ptop.appendChild) ptop.appendChild(legal);
    /* 5) 标识条：说明当前首页是哪套布局 */
    var meta = Stage.layoutMeta(cur);
    var p = Stage.profile(cur) || {}, tiers = p.tiers || {};
    var chip = byId('hsChip'), text = byId('hsText'), count = byId('hsCount');
    if (chip) chip.textContent = meta.chip;
    if (text) text.textContent = meta.text;
    if (count) {
      var s = (p.totalWords || 0) + ' 词';
      if (cur === 'primary') s += ' · 掌握 ' + (tiers.materials || 0) +
        ' / 了解 ' + Math.max(0, (tiers.all || 0) - (tiers.materials || 0));
      count.textContent = s;
    }
  }

  /* 「我的」页学习阶段选择：三张卡，当前阶段高亮 */
  function renderStagePickers() {
    var box = byId('stageCards');
    if (!box || typeof Stage === 'undefined') return;
    var cur = Stage.current();
    var list = (typeof Stage.allStages === 'function') ? Stage.allStages() : Stage.options();
    box.innerHTML = list.map(function (s) {
      var p = Stage.profile(s.id) || {};
      var avail = s.available !== false;
      var n = p.totalWords || 0;
      var desc = s.id === 'primary' ? ('外研版 ' + n + ' 词 · 按册推进')
        : s.id === 'junior' ? ('词库 ' + n + ' 词 · 单元同步')
        : ('词库 ' + n + ' 词 · 倒计时冲刺');
      return '<button class="stage-card' + (s.id === cur ? ' on' : '') + '" data-stage="' + escHtml(s.id) + '"' +
        (avail ? ' onclick="Stage.switchTo(\'' + s.id + '\')"' : ' disabled') + '>' +
        '<span class="dot">' + escHtml(String(s.short || s.label || '').charAt(0)) + '</span>' +
        '<span class="tx"><b>' + escHtml(s.label || s.id) + '</b><span>' + escHtml(desc) + '</span></span>' +
        (s.id === cur ? '<span class="tag">当前</span>'
          : (avail ? '<span class="tag">切换</span>' : '<span class="tag">筹备中</span>')) +
        '</button>';
    }).join('');
    var hint = byId('stagePickHint');
    if (hint) {
      var p0 = Stage.profile(cur) || {};
      hint.textContent = '当前 · ' + (p0.shortLabel || p0.label || cur);
    }
  }

  function stateSafe() {
    try { return (typeof Store !== 'undefined' && Store.load) ? Store.load() : {}; } catch (e) { return {}; }
  }
  function learnedMap() {
    var la = stateSafe().learnedAt || {}, m = {};
    for (var k in la) if (la[k]) m[String(k).toLowerCase()] = 1;
    return m;
  }
  function wordKey(w) { return String((w && (w.headword || w.w)) || '').toLowerCase(); }
  function packWords() {
    try {
      return (typeof CTX_BOOK !== 'undefined' && CTX_BOOK && CTX_BOOK.words) || [];
    } catch (e) { return []; }
  }

  /* 小学：星星卡 + 按册课本进度 */
  function renderPrimaryHome(learn) {
    var today = 0, streak = 0, goal = 20;
    try { today = Store.newWordsToday(); streak = Store.streak(); goal = Store.DAILY_TOTAL || 20; } catch (e) { }
    var ratio = goal ? Math.min(1, today / goal) : 0;
    var stars = byId('hkStars');
    if (stars) {
      var lit = Math.round(ratio * 10), html = '';
      for (var i = 0; i < 10; i++) html += '<span class="' + (i < lit ? 'on' : '') + '">★</span>';
      stars.innerHTML = html;
    }
    var set = function (id, v) { var el = byId(id); if (el) el.textContent = v; };
    set('hkDone', today);
    set('hkGoal', goal);
    var title = today === 0 ? '今天还没开始，先认 3 个词热热身'
      : today >= goal ? '今天的目标达成啦，星星全亮！'
      : '已经认了 ' + today + ' 个，再点亮 ' + Math.max(0, goal - today) + ' 个就到目标';
    set('hkTitle', title);
    set('hkSub', '连续打卡 ' + streak + ' 天 · 已认 ' + Object.keys(learn).length + ' 词');

    /* 课本进度：按 firstBook 统计已学/总数（三年级起点八册） */
    var order = ['三上', '三下', '四上', '四下', '五上', '五下', '六上', '六下'];
    var stat = {}, tot = 0, got = 0;
    order.forEach(function (b) { stat[b] = { t: 0, l: 0 }; });
    packWords().forEach(function (w) {
      /* 只统计三起教材的词：了解层（仅一起）的 firstBook 可能与三起同册名重合，
       * 混在一起会让「课本进度」的分母虚高、进度失真。 */
      var eds = w.editions || [];
      if (eds.indexOf('3q') < 0) return;
      var b = w.firstBook || (w.books && w.books[0]);
      if (!b || !stat[b]) return;
      stat[b].t++; tot++;
      if (learn[wordKey(w)]) { stat[b].l++; got++; }
    });
    var box = byId('bpList');
    if (box) {
      box.innerHTML = order.map(function (b) {
        var s = stat[b], pct = s.t ? Math.round(s.l / s.t * 100) : 0;
        return '<div class="bp-row"><span class="bk">' + b + '</span>' +
          '<span class="tr"><i style="width:' + pct + '%"></i></span>' +
          '<span class="vv">' + s.l + '/' + s.t + '</span></div>';
      }).join('');
    }
    var sum = byId('bpTotal');
    if (sum) sum.textContent = '三起 8 册 · 已学 ' + got + ' / ' + tot + ' 词';
  }

  /* 初中：课本单元同步卡 */
  function renderJuniorHome(learn) {
    var units = [];
    try { units = (CTX_PLAN && CTX_PLAN.units) || []; } catch (e) { units = []; }
    var cur = null, idx = 0, total = packWords().length, got = 0;
    packWords().forEach(function (w) { if (learn[wordKey(w)]) got++; });
    for (var i = 0; i < units.length; i++) {
      var ws = units[i].words || [];
      var un = ws.filter(function (x) { return !learn[String(x).toLowerCase()]; }).length;
      if (un > 0) { cur = units[i]; idx = i; break; }
    }
    if (!cur && units.length) { cur = units[units.length - 1]; idx = units.length - 1; }
    var set = function (id, v) { var el = byId(id); if (el) el.textContent = v; };
    /* 单元文案优先用计划自带的册次与主题（初中包 plans.units 带 bookLabel/unit/theme）；
     * 缺字段时退回自编号，避免显示成「Unit 1 · 词汇同步」这种空文案。 */
    var unitName = function (u, fallback) {
      if (!u) return fallback;
      var n = (u.unit != null) ? u.unit : (u.day || 0);
      var t = u.theme || u.title || '词汇同步';
      return (u.bookLabel ? u.bookLabel + ' · ' : '') + '第 ' + n + ' 单元 · ' + t;
    };
    if (cur) {
      var ws = cur.words || [];
      var doneN = ws.filter(function (x) { return learn[String(x).toLowerCase()]; }).length;
      var pct = ws.length ? Math.round(doneN / ws.length * 100) : 0;
      set('hjUnit', unitName(cur, '词汇同步'));
      var bar = byId('hjBar'); if (bar) bar.style.width = pct + '%';
      set('hjLearned', doneN + ' / ' + ws.length + ' 词');
      var nxt = units[idx + 1];
      set('hjNext', nxt ? ('下一单元 · ' + unitName(nxt, '')) : '已是最后一个单元');
    } else {
      set('hjUnit', '初中词库 · 共 ' + total + ' 词');
      var bar2 = byId('hjBar'); if (bar2) bar2.style.width = (total ? Math.round(got / total * 100) : 0) + '%';
      set('hjLearned', got + ' / ' + total + ' 词');
      set('hjNext', '按单元顺序推进');
    }
  }

  function renderStageHome() {
    if (typeof Stage === 'undefined') return;
    var cur = Stage.current();
    if (cur !== 'primary' && cur !== 'junior') return;
    try {
      var learn = learnedMap();
      if (cur === 'primary') renderPrimaryHome(learn);
      else renderJuniorHome(learn);
    } catch (e) { /* 数据异常不阻塞首页渲染 */ }
  }

  function start() {
    /* 多学段：先按当前学段重绑定 CTX_*、渲染切换条与静态文案，再走原有启动流程 */
    if (typeof Stage !== 'undefined') {
      Stage.init();
      Stage.chrome();
      renderStageSwitch();
      renderStagePickers();
      applyStageCopy();
      applyHomeLayout();
      renderStageHome();
    }
    wire();
    /* 学段切换后重载，恢复原先所在页面（从资料页切换仍回到资料页） */
    try {
      var ret = sessionStorage.getItem('shici_stage_return');
      if (ret) {
        sessionStorage.removeItem('shici_stage_return');
        if (typeof go === 'function' && byId(ret)) go(ret);
      }
    } catch (e) { /* 隐私模式忽略 */ }
    CloudStore.restoreAuth().then(function (res) {
      if (!res.session) {
        enterGuest(res.callback ? (CloudStore.lastErrorMessage() || '登录未完成，请重试。') : null);
        return;
      }
      return enterApp(res.session);
    }).catch(function (e) {
      enterGuest('云端连接失败：' + (e && e.message ? e.message : '请稍后重试'));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
