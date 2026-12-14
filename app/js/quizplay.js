/* ひらぷ：書き出したHTMLで、クイズに自分で答える（練習用）
   ・クイズのスライドに「解答する」ボタンを出し、押すとスライドの上に問題の画面を重ねる
   ・得点や答えはどこにも保存しない（このページを開いているあいだだけ、自己ベストと入力を覚えておく） */
(function () {
  'use strict';
  var SA = window.SA;
  var QP = SA.quizPlay = {};
  var MARKS = ['①', '②', '③', '④'];
  var mem = {};   // クイズのID → { best, tries, draft, essay }（ページを閉じると消える）
  var cur = null; // いま開いているクイズの画面

  function memOf(id) { return mem[id] || (mem[id] = { best: null, tries: 0, draft: {}, essay: '' }); }
  function div(cls, html) { var e = document.createElement('div'); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function btn(label, cls, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener('click', function (e) { e.stopPropagation(); fn(e); });
    return b;
  }
  /* 答え合わせ：表記ゆれ（全角半角・空白・大文字小文字・中点・漢数字とアラビア数字）は区別しない（授業中の採点と同じ） */
  function norm(x) { return SA.normAnswer(x); }
  var shuffle = SA.shuffle;

  /* クイズのスライドの「スマホで答えてください」を「解答する」ボタンにする */
  QP.decorate = function (pr, slide, dom, quiz, assets) {
    if (!slide || slide.type !== 'quiz') return;
    var how = dom.querySelector('.sa-quizcard .qc-how');
    if (!how) return;
    var d = quiz && quiz[slide.id];
    if (!d) { how.style.display = 'none'; return; }   // 書き出せなかったクイズ（問題がないなど）
    // 書き出したHTMLでは得点を記録しないので、4択クイズの説明から「記録されます」を外す
    var sub = dom.querySelector('.sa-quizcard .qc-sub');
    if (sub && d.kind === 'choice') sub.textContent = d.questions.length + '問 ／ 1問' + (d.limit || 10) + '秒 ／ 何度でも挑戦できます';
    how.className = 'qc-how qp-how';
    how.innerHTML = '';
    var b = btn('✏️ 解答する', 'qp-go', function () { QP.open(pr, d, slide.id, assets); });
    b.setAttribute('data-noadvance', '');
    how.appendChild(b);
    how.appendChild(div('qp-hownote', '自分で解いて答え合わせができます（得点は保存されません）'));
  };

  /* クイズの画面を開く（発表の画面の上に重ねる） */
  QP.open = function (pr, d, id, assets) {
    QP.close();
    var ov = div('qp-ov kind-' + d.kind);
    ov.setAttribute('data-noadvance', '');
    ov.tabIndex = -1;
    ov.innerHTML = '<div class="qp-top"><span class="qp-badge"></span><span class="qp-title"></span><span class="qp-self">練習（得点は保存されません）</span></div><div class="qp-main"></div><div class="qp-foot"></div>';
    ov.querySelector('.qp-badge').textContent = SA.quizIcon(d.kind) + ' ' + SA.quizKindName(d.kind);
    ov.querySelector('.qp-title').textContent = d.title || '';
    ov.querySelector('.qp-top').appendChild(btn('✕ スライドにもどる', 'qp-x', function () { QP.close(); }));
    pr.ov.appendChild(ov);
    var st = cur = { pr: pr, ov: ov, d: d, id: id, assets: assets || {}, main: ov.querySelector('.qp-main'), foot: ov.querySelector('.qp-foot'), onKey: null };
    st.keyH = function (e) {
      if (cur !== st) return;
      if (e.key === 'Escape') { e.preventDefault(); QP.close(); return; }
      if (st.onKey) st.onKey(e);
    };
    st.resizeH = function () { if (cur === st) fitAll(st); };
    window.addEventListener('keydown', st.keyH);
    window.addEventListener('resize', st.resizeH);
    if (d.kind === 'choice') choiceHome(st);
    else if (d.kind === 'fill') fillView(st);
    else essayView(st);
    setTimeout(function () { if (cur === st && !ov.contains(document.activeElement)) ov.focus(); }, 0);
    return st;
  };
  QP.close = function () {
    var st = cur;
    if (!st) return;
    cur = null;
    stopGame(st);
    window.removeEventListener('keydown', st.keyH);
    window.removeEventListener('resize', st.resizeH);
    st.ov.remove();
    // 穴埋めのもとがほかの教材のとき、その教材の箇条書きの形に変えていたので、発表している教材の形に戻す
    if (st.bulletsChanged) SA.render.applyBulletCss(st.pr.p);
    try { st.pr.ov.focus(); } catch (e) { /* 無視 */ }
  };
  QP._cur = function () { return cur; };   // 動作確認用

  /* =========================================================
     4択クイズ（スコアアタック）
     ========================================================= */
  function myInfo(M) {
    if (M.best == null) return '<span>まだ挑戦していません</span>';
    return '<span>自己ベスト <b>' + M.best + '</b>点</span><span>挑戦 ' + M.tries + '回</span>';
  }
  function choiceHome(st) {
    stopGame(st);
    var d = st.d, M = memOf(st.id);
    st.foot.innerHTML = '';
    st.main.innerHTML = '<div class="qp-home"><div class="qp-big">' + SA.quizIcon('choice') + '</div>' +
      '<div class="qp-rule">全' + d.questions.length + '問 ／ 1問' + (d.limit || 10) + '秒<br><small>正解＋速さ＋連続正解で得点アップ。何度でも挑戦できます。</small></div>' +
      '<div class="qp-my">' + myInfo(M) + '</div><div class="qp-btns"></div>' +
      '<div class="qp-keys">キーボードの 1〜4 でも答えられます（Esc でスライドにもどる）</div></div>';
    var b = btn('スタート', 'qp-start', function () { startGame(st); });
    st.main.querySelector('.qp-btns').appendChild(b);
    st.onKey = function (e) { if (e.key === 'Enter') { e.preventDefault(); startGame(st); } };
  }
  function stopGame(st) {
    var g = st.game;
    if (!g) return;
    g.running = false;
    clearInterval(g.cdT); clearTimeout(g.timer); clearTimeout(g.nextT);
  }
  function startGame(st) {
    stopGame(st);
    var d = st.d, order = d.questions.map(function (q, i) { return i; });
    if (d.shuffle) shuffle(order);
    var g = st.game = { order: order, pos: -1, total: 0, streak: 0, results: [], running: true, limit: (d.limit || 10) * 1000, prevBest: memOf(st.id).best };
    st.onKey = null;
    st.main.innerHTML = '<div class="qp-count"><span>3</span></div>';
    var n = 3;
    g.cdT = setInterval(function () {
      if (st.game !== g || !g.running) { clearInterval(g.cdT); return; }
      n--;
      var e = st.main.querySelector('.qp-count span');
      if (!e) { clearInterval(g.cdT); return; }
      if (n > 0) { e.textContent = n; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; }
      else if (n === 0) { e.textContent = 'GO!'; e.className = 'go'; }
      else { clearInterval(g.cdT); nextQ(st); }
    }, 750);
  }
  function nextQ(st) {
    var g = st.game;
    if (!g || !g.running || cur !== st) return;
    g.pos++;
    if (g.pos >= g.order.length) { finish(st); return; }
    var qi = g.order[g.pos], q = st.d.questions[qi] || {};
    var choices = (q.choices || []).map(function (c, i) { return { c: c, i: i }; }).filter(function (x) { return String(x.c || '').trim() !== ''; });
    if (st.d.shuffle) shuffle(choices);
    g.qi = qi; g.answered = false;
    st.main.innerHTML = '<div class="qp-game">' +
      '<div class="qp-gtop"><span>' + (g.pos + 1) + ' / ' + g.order.length + '</span><span class="qp-streak"></span><span class="qp-score"><b>' + g.total + '</b>点</span></div>' +
      '<div class="qp-timer"><i></i></div><div class="qp-q"></div><div class="qp-choices"></div><div class="qp-fb"></div></div>';
    st.main.querySelector('.qp-q').textContent = q.text || '';
    streakShow(st);
    var box = st.main.querySelector('.qp-choices'), btns = [];
    choices.forEach(function (x, k) {
      var b = btn('', 'qp-ch c' + k, function () { answer(st, x.i, b); });
      b.innerHTML = '<span class="mk">' + MARKS[k] + '</span><span class="tx"></span>';
      b.querySelector('.tx').textContent = x.c;
      b.setAttribute('data-i', x.i);
      box.appendChild(b);
      btns.push(b);
    });
    st.onKey = function (e) {
      var k = parseInt(e.key, 10);
      if (k >= 1 && k <= btns.length && !btns[k - 1].disabled) { e.preventDefault(); btns[k - 1].click(); }
    };
    g.shownAt = Date.now();
    var bar = st.main.querySelector('.qp-timer i');
    bar.style.transition = 'none'; bar.style.width = '100%'; void bar.offsetWidth;
    bar.style.transition = 'width ' + (g.limit / 1000) + 's linear'; bar.style.width = '0%';
    g.timer = setTimeout(function () { if (st.game === g && g.running && !g.answered) answer(st, -1, null); }, g.limit);
  }
  /* 2問以上続けて正解したとき：「2 combo!」を大きく出す（続くほど大きく・5問からは色を変える） */
  function comboPop(st, n) {
    var game = st.main.querySelector('.qp-game');
    if (!game || n < 2) return;
    var old = game.querySelector('.qp-combo');
    if (old) old.remove();
    var e = div('qp-combo' + (n >= 5 ? ' hot' : ''));
    e.setAttribute('aria-hidden', 'true');
    e.style.setProperty('--cz', String(Math.min(1.5, 1 + (n - 2) * 0.08)));
    e.innerHTML = '<b></b><span>combo!</span>';
    e.querySelector('b').textContent = n;
    game.appendChild(e);
    setTimeout(function () { if (e.parentNode) e.remove(); }, 1300);
  }
  function streakShow(st) {
    var e = st.main.querySelector('.qp-streak');
    if (e) e.textContent = st.game.streak >= 2 ? '🔥' + st.game.streak + '連続！' : '';
  }
  function answer(st, c, b) {
    var g = st.game;
    if (!g || g.answered || !g.running) return;
    g.answered = true;
    clearTimeout(g.timer);
    var bar = st.main.querySelector('.qp-timer i');
    if (bar) { var w = getComputedStyle(bar).width; bar.style.transition = 'none'; bar.style.width = w; }
    st.main.querySelectorAll('.qp-ch').forEach(function (x) { x.disabled = true; if (x !== b) x.classList.add('dim'); });
    if (b) b.classList.add('picked');
    var q = st.d.questions[g.qi] || {}, el = Date.now() - g.shownAt;
    var ok = c === q.answer && el <= g.limit + 500, streak = ok ? g.streak + 1 : 0;
    var p = ok ? 100 + Math.round(100 * Math.max(0, 1 - el / g.limit)) + Math.min(50, 10 * (streak - 1)) : 0;
    st.main.querySelectorAll('.qp-ch').forEach(function (x) { if (+x.getAttribute('data-i') === q.answer) x.classList.add('right'); });
    var fb = st.main.querySelector('.qp-fb');
    if (ok) {
      g.total += p; g.streak = streak;
      fb.className = 'qp-fb ok';
      fb.innerHTML = '<span class="big">⭕</span><span class="pt">+' + p + '</span>';
      burst(fb);
      comboPop(st, streak);
    } else {
      g.streak = 0;
      fb.className = 'qp-fb ng';
      fb.innerHTML = '<span class="big">' + (c === -1 ? '⏰' : '❌') + '</span><span class="pt">' + (c === -1 ? '時間切れ' : 'ざんねん') + '</span>';
      if (b) b.classList.add('wrong');
    }
    g.results.push({ qi: g.qi, c: c, ok: ok, p: p });
    var sc = st.main.querySelector('.qp-score b');
    if (sc) sc.textContent = g.total;
    streakShow(st);
    st.onKey = null;
    g.nextT = setTimeout(function () { if (st.game === g && g.running) nextQ(st); }, ok ? 1100 : 1700);
  }
  function finish(st) {
    var g = st.game;
    g.running = false;
    clearTimeout(g.timer);
    var M = memOf(st.id), newBest = (g.prevBest == null || g.total > g.prevBest) && g.total > 0;
    M.tries++;
    if (M.best == null || g.total > M.best) M.best = g.total;
    var okN = g.results.filter(function (r) { return r.ok; }).length;
    st.main.innerHTML = '<div class="qp-result"><div class="qp-rlabel">おつかれさま！</div>' +
      '<div class="qp-total"><b>0</b>点</div><div class="qp-sub2">' + okN + ' / ' + g.results.length + ' 問 正解</div>' +
      (newBest ? '<div class="qp-newbest">🎉 自己ベスト更新！</div>' : '') +
      '<div class="qp-my">' + myInfo(M) + '</div><div class="qp-btns"></div>' +
      '<div class="qp-rtitle">ふりかえり</div><div class="qp-review"></div></div>';
    var bx = st.main.querySelector('.qp-btns');
    bx.appendChild(btn('もう一度挑戦', 'qp-start', function () { startGame(st); }));
    bx.appendChild(btn('解答を終了', 'qp-end', function () { QP.close(); }));
    // ふりかえり：答えた順に、正解と自分の答え
    var rv = st.main.querySelector('.qp-review');
    g.results.forEach(function (r, i) {
      var q = st.d.questions[r.qi] || {}, row = div('qp-rv ' + (r.ok ? 'ok' : 'ng'));
      row.innerHTML = '<span class="mk"></span><div class="tx"><div class="q"></div><div class="a"></div></div>';
      row.querySelector('.mk').textContent = r.ok ? '⭕' : (r.c === -1 ? '⏰' : '❌');
      row.querySelector('.q').textContent = (i + 1) + '. ' + (q.text || '');
      var a = '正解：' + ((q.choices || [])[q.answer] || '');
      if (!r.ok) a += r.c === -1 ? '（時間切れ）' : ' ／ あなたの答え：' + ((q.choices || [])[r.c] || '');
      row.querySelector('.a').textContent = a;
      rv.appendChild(row);
    });
    var tot = st.main.querySelector('.qp-total b'), t0 = Date.now();
    (function step() { var k = Math.min(1, (Date.now() - t0) / 900); if (tot) tot.textContent = Math.round(g.total * (1 - Math.pow(1 - k, 3))); if (k < 1 && cur === st) requestAnimationFrame(step); })();
    if (newBest) setTimeout(function () { if (cur === st) confetti(st); }, 500);
    st.onKey = function (e) { if (e.key === 'Enter') { e.preventDefault(); startGame(st); } };
  }
  function burst(el) {
    var box = div('qp-burst');
    for (var i = 0; i < 14; i++) {
      var s = document.createElement('i'), a = (i / 14) * Math.PI * 2, d = 60 + Math.random() * 40;
      s.style.setProperty('--x', Math.cos(a) * d + 'px'); s.style.setProperty('--y', Math.sin(a) * d + 'px');
      s.style.background = ['#FFD166', '#06D6A0', '#EF476F', '#118AB2'][i % 4];
      box.appendChild(s);
    }
    el.appendChild(box);
    setTimeout(function () { box.remove(); }, 900);
  }
  function confetti(st) {
    var box = div('qp-confetti');
    for (var i = 0; i < 80; i++) {
      var c = document.createElement('i');
      c.style.cssText = 'left:' + (Math.random() * 100) + '%;background:' + ['#FFD166', '#EF476F', '#06D6A0', '#118AB2', '#C77DFF'][i % 5] + ';animation-delay:' + (Math.random() * 0.8).toFixed(2) + 's;animation-duration:' + (1.8 + Math.random() * 1.5).toFixed(2) + 's;';
      box.appendChild(c);
    }
    st.ov.appendChild(box);
    setTimeout(function () { box.remove(); }, 4000);
  }

  /* =========================================================
     穴埋め：スライドを見ながら番号の語句を入れて答え合わせ
     「答え合わせ」→「出し直す」「解答を終了」→（間違えた問題の正解が出る）→「もう一度練習する」
     ========================================================= */
  function fillView(st) {
    var d = st.d, f = d.fill || {}, M = memOf(st.id);
    st.f = { sent: false, done: false, showAns: false, res: null, at: null };
    st.main.innerHTML = '<div class="qp-fill"><div class="qp-note"></div><div class="qp-flist"></div></div>';
    st.foot.innerHTML = '<div class="qp-fillbar"><span class="qp-stat"></span><div class="qp-fbtns"></div></div>';
    var deck = f.deck || {};
    var deckP = SA.upgradeProject({ design: SA.clone(deck.design || {}), bullets: SA.clone(deck.bullets || {}), meta: SA.clone(deck.meta || {}), options: SA.clone(deck.options || {}), anim: null, slides: [] });
    if (SA.render.bulletCss(deckP) !== SA.render.bulletCss(st.pr.p)) st.bulletsChanged = true;
    SA.render.applyBulletCss(deckP);
    var list = st.main.querySelector('.qp-flist');
    (f.slides || []).forEach(function (pg) {
      var wrap = div('qp-fslide'), holder = div('qp-fimg');
      wrap.appendChild(holder);
      list.appendChild(wrap);
      renderStatic(holder, deckP, deck, pg, st.assets);
      (pg.inputs || []).forEach(function (n) {
        var row = document.createElement('label');
        row.className = 'qp-in';
        row.setAttribute('data-n', n);
        row.innerHTML = '<span class="n">' + SA.circled(+n) + '</span><input type="text" maxlength="40" autocomplete="off" enterkeyhint="next"><span class="mk"></span><span class="ans"></span>';
        var inp = row.querySelector('input');
        inp.value = M.draft[n] || '';
        inp.addEventListener('input', function () { M.draft[n] = inp.value; fillMarks(st); });
        inp.addEventListener('keydown', function (e) {
          if (e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault();
          var all = [].slice.call(st.main.querySelectorAll('.qp-in input:not(:disabled)')), i = all.indexOf(inp);
          if (all[i + 1]) all[i + 1].focus();
        });
        wrap.appendChild(row);
      });
    });
    fillUI(st);
    setTimeout(function () { fitAll(st); }, 30);
  }
  function renderStatic(holder, p, deck, pg, assets) {
    var slide = SA.upgradeProject({ design: p.design, bullets: p.bullets, meta: p.meta, options: p.options, anim: null, slides: [SA.clone(pg.slide)] }).slides[0];
    var proj = { design: p.design, bullets: p.bullets, meta: p.meta, options: p.options, anim: null, slides: [slide] };
    var toc = (deck.toc || []).map(function (it) { return { n: it.n, title: it.title, slideIndex: it.slideIndex === pg.o ? 0 : -1 }; });
    var ctx = { toc: toc, sectionOf: [pg.sec == null ? -1 : pg.sec], pageOf: [pg.page || 0], total: deck.total || 0, visible: [0], blankNums: pg.blankNums || {}, slideBlanks: [[]] };
    var dom = SA.render.slide(proj, 0, { mode: 'present', ctx: ctx, state: { focus: null, revealed: {}, all: true }, assetMap: assets, liveVideo: false, videoLink: true });
    holder.innerHTML = '';
    holder.appendChild(dom);
    holder._dom = dom;
    fit(holder);
  }
  function fit(holder) {
    var dom = holder._dom;
    if (!dom) return;
    var w = holder.clientWidth || 320, s = w / SA.W;
    holder.style.height = SA.H * s + 'px';
    dom.style.transform = 'scale(' + s + ')';
  }
  function fitAll(st) { st.ov.querySelectorAll('.qp-fimg').forEach(fit); }
  function fillAnswers(st) {
    var a = {}, M = memOf(st.id);
    ((st.d.fill || {}).nums || []).forEach(function (n) { var v = String(M.draft[n] || '').trim(); if (v) a[n] = v.slice(0, 40); });
    return a;
  }
  function fillCheck(st, end) {
    var a = fillAnswers(st), ans = st.d.answers || {}, ok = {}, sc = 0, n = 0;
    Object.keys(ans).forEach(function (k) { if (ans[k] == null) return; n++; ok[k] = norm(a[k]) !== '' && norm(a[k]) === norm(ans[k]); if (ok[k]) sc++; });
    var F = st.f;
    F.res = { score: sc, n: n, ok: ok }; F.at = a; F.sent = true;
    if (end) { F.done = true; F.showAns = false; }
    fillUI(st);
    flashStat(st);
  }
  function fillAgain(st) {
    var M = memOf(st.id);
    M.draft = {};
    st.f = { sent: false, done: false, showAns: false, res: null, at: null };
    st.main.querySelectorAll('.qp-in input').forEach(function (i) { i.value = ''; });
    fillUI(st);
    st.main.scrollTop = 0;
  }
  function fillUI(st) {
    var F = st.f, ph = F.done ? 'done' : F.sent ? 'sent' : 'open';
    st.main.querySelectorAll('.qp-in input').forEach(function (i) { i.disabled = ph === 'done'; });
    var note = st.main.querySelector('.qp-note');
    note.textContent = ph === 'done' ? '解答を終了しました。間違えた問題には正解を表示しています。「もう一度練習する」で初めからやり直せます。'
      : '番号の語句を入力して「答え合わせ」を押してください。「正解を見る」で正解も確かめられます。' + (ph === 'sent' ? '直して「出し直す」か、「解答を終了」で間違えた問題の正解を見ましょう。' : '');
    var bx = st.foot.querySelector('.qp-fbtns'), list = [];
    bx.innerHTML = '';
    if (ph === 'done') {
      list.push(btn('もう一度練習する', 'ghost', function () { fillAgain(st); }));
      list.push(btn('スライドにもどる', '', function () { QP.close(); }));
    } else {
      list.push(btn(F.showAns ? '正解を隠す' : '正解を見る', 'ghost', function () { F.showAns = !F.showAns; fillUI(st); }));
      if (ph === 'open') list.push(btn('答え合わせ', '', function () { fillCheck(st, false); }));
      else {
        list.push(btn('出し直す', '', function () { fillCheck(st, false); }));
        list.push(btn('解答を終了', 'end', function () { fillCheck(st, true); }));
      }
    }
    list.forEach(function (b) { bx.appendChild(b); });
    fillMarks(st);
  }
  function fillMarks(st) {
    var F = st.f, r = F.res, ans = st.d.answers || {}, at = F.at || {};
    st.main.querySelectorAll('.qp-in').forEach(function (row) {
      var n = row.getAttribute('data-n'), mk = row.querySelector('.mk'), an = row.querySelector('.ans');
      row.classList.remove('ok', 'ng');
      mk.textContent = '';
      var marked = false;
      if (r && r.ok[n] != null && row.querySelector('input').value.trim() === String(at[n] == null ? '' : at[n]).trim()) {
        marked = true;
        row.classList.add(r.ok[n] ? 'ok' : 'ng');
        mk.textContent = r.ok[n] ? '⭕' : '❌';
      }
      var show = ans[n] != null && (F.showAns || (F.done && marked && !r.ok[n]));
      an.textContent = show ? '正解：' + ans[n] : '';
    });
    var stat = st.foot.querySelector('.qp-stat'), nums = (st.d.fill || {}).nums || [], M = memOf(st.id), filled = 0;
    nums.forEach(function (n) { if (String(M.draft[n] || '').trim()) filled++; });
    if (stat) stat.innerHTML = (r ? '<b class="sc">' + r.score + ' / ' + r.n + ' 問正解</b>' : '') + '<span>入力 ' + filled + ' / ' + nums.length + '</span>';
  }
  function flashStat(st) {
    var b = st.foot.querySelector('.qp-stat .sc');
    if (!b) return;
    b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  }

  /* =========================================================
     記述：問題文を見て書いてみる（保存はしない）
     ========================================================= */
  function essayView(st) {
    var d = st.d, M = memOf(st.id), max = d.maxLen || 400;
    st.foot.innerHTML = '';
    st.main.innerHTML = '<div class="qp-essay"><div class="qp-prompt"></div><textarea></textarea>' +
      '<div class="qp-essaybar"><span class="cnt"></span><span>書いた内容は保存されません（このページを閉じると消えます）</span></div><div class="qp-btns"></div></div>';
    st.main.querySelector('.qp-prompt').textContent = d.prompt || '';
    var ta = st.main.querySelector('textarea'), cnt = st.main.querySelector('.cnt');
    ta.maxLength = max;
    ta.placeholder = 'ここに書いてみましょう（' + max + '字まで）';
    ta.value = M.essay || '';
    function upd() { M.essay = ta.value; cnt.textContent = ta.value.length + ' / ' + max + '字'; }
    ta.addEventListener('input', upd);
    upd();
    var bx = st.main.querySelector('.qp-btns');
    bx.appendChild(btn('書いた内容をコピー', 'qp-end', function (e) {
      var b = e.currentTarget;
      var done = function () { b.textContent = 'コピーしました'; setTimeout(function () { b.textContent = '書いた内容をコピー'; }, 1500); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(done, function () { ta.select(); });
      else { ta.select(); }
    }));
    bx.appendChild(btn('解答を終了', 'qp-start', function () { QP.close(); }));
    setTimeout(function () { if (cur === st) ta.focus(); }, 50);
  }
})();
