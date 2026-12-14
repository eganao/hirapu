/* ひらぷ：クイズ（3）発表画面：クイズのスライドの上のボタンと表示、左下の「🎯」の一覧 */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var Q = SA.quiz, L = SA.live, QI = Q.internal;

  /* =========================================================
     発表画面：クイズのスライドの上のボタンと表示、左下の「🎯」の一覧
     ========================================================= */
  var view = null;    // 発表画面で、いま見ているクイズのスライド
  /* 受け付けの状態が変わったとき：発表画面のクイズの表示と、左下「🎯」の一覧を描き直す */
  function redrawPresent(qid) {
    if (view && (!qid || view.qid === qid)) drawView();
    drawPanel();
  }
  Q.onStep = function (pr, idx) {
    var s = pr.p.slides[idx];
    if (!s || s.type !== 'quiz') { Q.hideView(); return; }
    if (view && view.qid === s.id && view.pr === pr) return;
    Q.hideView();
    view = { pr: pr, qid: s.id, idx: idx, el: null, final: false };
    drawView();
    if (!tickT) tickT = setInterval(tickTime, 1000);
  };
  Q.hideView = function () { if (view && view.el) view.el.remove(); view = null; clearInterval(tickT); tickT = null; };
  Q.attach = function (pr) {
    var hud = pr.hud;
    if (!hud || hud.querySelector('[data-live="quizzes"]')) return;
    var b = h('button', { 'data-live': 'quizzes', title: 'クイズ等の受付', text: '🎯' });
    b.addEventListener('click', function (e) { e.stopPropagation(); Q.togglePanel(pr); });
    hud.insertBefore(b, hud.querySelector('.sa-live-count') ? hud.querySelector('.sa-live-count').nextSibling : hud.firstChild);
    Q.resume();
  };
  Q.detach = function () { Q.hideView(); if (panel) { panel.el.remove(); panel = null; } };

  function mmss(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  /* クイズのスライド（受講生が参加する場面：受け付け前・受け付け中）では、右上に参加用のQRコードをいつも出す
     （遅れて来た人がすぐ参加できるように。締め切ったあとの結果の画面には出さない） */
  function joinQr(o) {
    if (!L.room || !L.link || !L.qrSvg) return;
    var card = h('div', { class: 'ql-joinqr' });
    card.innerHTML = '<div class="t">スマホで参加</div>' + L.qrSvg(L.link(), 6) + '<div class="rn">部屋番号 <b></b></div>';
    card.querySelector('b').textContent = L.room;
    o.appendChild(card);
    o.classList.add('has-qr');
  }
  function ctrlButtons(qid, st) {
    var box = h('div', { class: 'ql-ctrl', 'data-noadvance': '' });
    if (st === 'open') box.appendChild(h('button', { class: 'stop', text: '⏹ 締め切る', onclick: function (e) { e.stopPropagation(); Q.close(qid); } }));
    else if (st === 'opening') box.appendChild(h('button', { class: 'start', text: '準備中…', disabled: true }));
    else if (st === 'closing') {
      var rr = QI.engineOf(qid);
      if (rr && rr.gradeFailed && !rr.finishing) box.appendChild(h('button', { class: 'stop', text: '⚠ 採点を記録できていません：もう一度採点する', onclick: function (e) { e.stopPropagation(); Q.retryGrade(qid); } }));
      else box.appendChild(h('button', { class: 'stop', text: '締め切って採点しています…', disabled: true }));
    }
    else {
      box.appendChild(h('button', { class: 'start', text: st === 'closed' ? '▶ 受け付けを再開' : '▶ 受け付けを始める', onclick: function (e) { e.stopPropagation(); Q.open(qid); } }));
    }
    var r = QI.engineOf(qid);
    if (st === 'closed' && r && r.q.kind === 'choice' && view && !view.final) box.appendChild(h('button', { class: 'show', text: '🏆 結果発表', onclick: function (e) { e.stopPropagation(); view.final = true; drawView(); } }));
    if (st === 'open' && r && r.q.kind === 'choice' && view && !view.final) box.appendChild(h('button', { class: 'show', text: '🏆 途中の結果発表', onclick: function (e) { e.stopPropagation(); view.final = true; drawView(); } }));
    if (view && view.final) box.appendChild(h('button', { class: 'show', text: 'ランキングにもどる', onclick: function (e) { e.stopPropagation(); view.final = false; drawView(); } }));
    return box;
  }
  function drawView() {
    if (!view) return;
    var pr = view.pr, ly = pr.liveLayer, qid = view.qid, st = Q.state(qid), r = QI.engineOf(qid);
    if (!ly) return;
    var s = QI.defOf(qid) || pr.p.slides[view.idx];
    var q = r ? r.q : SA.normalizeQuiz(s && s.quiz);
    // 記述の回答のカード：描き直しても、読んでいた位置・大きく表示したカードはそのまま（新しい回答が届くたびに先頭へ戻らないように）
    var oldWall = view.el && view.el.querySelector('.ql-wall'), oldBig = oldWall && oldWall.querySelector('.ql-card.big');
    var keepWall = oldWall ? { top: oldWall.scrollTop, big: oldBig ? oldBig.getAttribute('data-u') : null } : null;
    if (view.el) view.el.remove();
    var o;
    if (st === 'none' || st === 'opening' || !r) {
      // まだ受け付けていない：スライドの表紙の上にボタンだけを出す
      o = h('div', { class: 'sa-quizlayer bare' });
      o.appendChild(ctrlButtons(qid, st));
      ly.appendChild(o);
      view.el = o;
      joinQr(o);
      return;
    }
    o = h('div', { class: 'sa-quizlayer kind-' + q.kind + (st === 'closed' ? ' final' : '') });
    o.innerHTML = '<div class="ql-bg"></div><div class="ql-head"><span class="ql-badge"></span><span class="ql-title"></span><span class="ql-time"></span></div><div class="ql-body"></div><div class="ql-foot"></div>';
    o.querySelector('.ql-badge').textContent = st === 'open' ? (SA.quizIcon(q.kind) + ' ' + ({ choice: '挑戦中', vote: '投票受付中' }[q.kind] || '回答中')) : '🏁 締め切り';
    o.querySelector('.ql-title').textContent = q.title || '';
    o.querySelector('.ql-time').textContent = st === 'open' && r.openedAt ? '⏱ ' + mmss(Date.now() - r.openedAt) : '';
    o.appendChild(ctrlButtons(qid, st));
    ly.appendChild(o);
    view.el = o;
    if (st === 'open') joinQr(o);
    var body = o.querySelector('.ql-body'), foot = o.querySelector('.ql-foot'), members = L.members || 0;
    if (q.kind === 'choice') {
      var rk = r.rank || QI.rankData(r);
      if (view.final) { podium(o, body, foot, rk); return; }
      foot.textContent = '挑戦した人 ' + rk.players + '人 ／ のべ ' + rk.tries + '回' + (st === 'open' ? ' ／ 何度でも挑戦できます' : '');
      if (!rk.players) { body.innerHTML = '<div class="ql-wait"><div class="ql-pulse">📱</div>' + (st === 'open' ? 'スマホの「スタート」で挑戦できます<br><small>何度でも挑戦でき、最も高い得点がランキングに載ります</small>' : 'まだ挑戦した人はいません') + '</div>'; return; }
      var board = h('div', { class: 'ql-board' });
      rk.scores.slice(0, 10).forEach(function (sc, i) {
        var named = i < rk.top.length;
        var row = h('div', { class: 'ql-row r' + (i + 1) + (named ? ' named' : '') });
        row.innerHTML = '<span class="rk">' + (i < 3 ? ['🥇', '🥈', '🥉'][i] : (i + 1) + '位') + '</span><span class="nm">' + (named ? QI.esc(rk.top[i].nick) : '') + '</span><span class="sc">' + sc + '<small>点</small></span>';
        board.appendChild(row);
      });
      body.appendChild(board);
    } else if (q.kind === 'fill') {
      var subs = r.fillRes || {}, uids = Object.keys(subs), total = 0, n = 0, per = {}, doneN = 0;
      uids.forEach(function (u) { total += subs[u].score; n = subs[u].n; if (subs[u].done) doneN++; Object.keys(subs[u].ok).forEach(function (k) { per[k] = (per[k] || 0) + (subs[u].ok[k] ? 1 : 0); }); });
      foot.textContent = st === 'open' ? '「解答を終了」した人には間違えた番号の正解が、締め切ると全員に正解が出ます' : '参加者のスマホに正解を表示しています';
      var avg = uids.length ? (total / uids.length) : 0;
      body.innerHTML = '<div class="ql-stats"><div class="st"><b>' + uids.length + '</b><span>提出した人' + (members ? '（参加 ' + members + '人）' : '') + '</span></div><div class="st"><b>' + (uids.length ? avg.toFixed(1) : '－') + '<small> / ' + (n || (r.fillAnswers ? Object.keys(r.fillAnswers).length : 0)) + '</small></b><span>平均の正解数</span></div>' + (uids.length ? '<div class="st"><b>' + doneN + '</b><span>解答を終了した人</span></div>' : '') + '</div>';
      if (uids.length && r.fillAnswers) {
        var bars = h('div', { class: 'ql-bars' });
        Object.keys(r.fillAnswers).map(Number).sort(function (a, b) { return a - b; }).forEach(function (k) {
          var rate = (per[k] || 0) / uids.length;
          bars.appendChild(h('div', { class: 'bar' + (rate < 0.5 ? ' low' : '') }, [h('span', { class: 'n', text: SA.circled(k) }), h('span', { class: 'b' }, [h('i', { style: { height: Math.round(rate * 100) + '%' } })]), h('span', { class: 'p', text: Math.round(rate * 100) + '%' })]));
        });
        body.appendChild(h('div', { class: 'ql-barttl', text: '番号ごとの正解率' }));
        body.appendChild(bars);
      }
    } else if (q.kind === 'vote') {
      drawVoteView(o, body, foot, q, r, st, members);
    } else {
      var es = r.essays || {}, eu = Object.keys(es).filter(function (u) { return es[u] && es[u].text; }).sort(function (a, b) { return (es[a].t || 0) - (es[b].t || 0); });
      if (st === 'open' && !view.showCards) {
        foot.textContent = '「回答を見る」で、いまある回答をカードで表示します';
        body.innerHTML = '<div class="ql-prompt"></div><div class="ql-stats"><div class="st"><b>' + eu.length + '</b><span>回答した人' + (members ? '（参加 ' + members + '人）' : '') + '</span></div></div>';
        body.querySelector('.ql-prompt').textContent = q.prompt || '';
        o.querySelector('.ql-ctrl').appendChild(h('button', { class: 'show', text: '📝 回答を見る', onclick: function (e) { e.stopPropagation(); view.showCards = true; drawView(); } }));
        return;
      }
      if (st === 'open') o.querySelector('.ql-ctrl').appendChild(h('button', { class: 'show', text: '人数の表示にもどる', onclick: function (e) { e.stopPropagation(); view.showCards = false; drawView(); } }));
      body.appendChild(h('div', { class: 'ql-prompt small', text: q.prompt || '' }));
      var wall = h('div', { class: 'ql-wall', 'data-noadvance': '' });
      if (!eu.length) wall.appendChild(h('div', { class: 'ql-wait', text: 'まだ回答はありません' }));
      var seen = view.seenCards || (view.seenCards = {}), fresh = 0;
      eu.forEach(function (u, i) {
        // 前から出ていたカードは、出てくる動きをくり返さない（新しく届いた回答だけ動かす）
        var isNew = !seen[u];
        var card = h('div', { class: 'ql-card' + (isNew ? '' : ' still'), 'data-u': u, style: isNew ? { animationDelay: Math.min(fresh++, 30) * 40 + 'ms' } : {} });
        seen[u] = 1;
        card.appendChild(h('div', { class: 'tx', text: es[u].text }));
        if (q.showNames && QI.nickOf(u)) card.appendChild(h('div', { class: 'nm', text: QI.nickOf(u) }));
        if (keepWall && keepWall.big === u) card.classList.add('big');
        card.addEventListener('click', function (e) { e.stopPropagation(); card.classList.toggle('big'); wall.classList.toggle('has-big', !!wall.querySelector('.big')); wall.querySelectorAll('.big').forEach(function (b) { if (b !== card) b.classList.remove('big'); }); });
        wall.appendChild(card);
      });
      if (wall.querySelector('.big')) wall.classList.add('has-big');
      body.appendChild(wall);
      var more = h('div', { class: 'ql-more', 'data-noadvance': '', text: '▼ 続きの回答' });
      more.addEventListener('click', function (e) { e.stopPropagation(); wallPage(wall, 1); });
      body.appendChild(more);
      if (keepWall) wall.scrollTop = keepWall.top;
      var pageInfo = function () {
        // ページの数え方は、キーで送る幅（wallPage）とそろえる
        var max = wall.scrollHeight - wall.clientHeight, step = wallStep(wall);
        var pages = max > 2 ? 1 + Math.ceil((max - 2) / step) : 1;
        var at = wall.scrollTop >= max - 2 ? pages : Math.min(pages, 1 + Math.round(wall.scrollTop / step));
        var scrollable = wall.scrollHeight > wall.clientHeight + 2;
        foot.textContent = (eu.length ? '回答 ' + eu.length + '件' : '') + (scrollable ? '（' + at + ' / ' + pages + 'ページ）　↓・PageDown・ホイールで続き' : '') + (eu.length ? '　／　カードをクリックで大きく表示' : '');
        more.classList.toggle('on', scrollable && wall.scrollTop + wall.clientHeight < wall.scrollHeight - 2);
      };
      wall.addEventListener('scroll', pageInfo);
      pageInfo();
    }
  }
  function wallStep(wall) { return Math.max(60, Math.round(wall.clientHeight * 0.9)); }
  /* 記述の回答のカードを、1画面分ずつ送る（dir：1 で下へ、-1 で上へ）。送れたら true */
  function wallPage(wall, dir) {
    var max = wall.scrollHeight - wall.clientHeight;
    if (max <= 2) return false;
    if (dir > 0 && wall.scrollTop >= max - 2) return false;
    if (dir < 0 && wall.scrollTop <= 2) return false;
    // カードの行の頭にそろえて送る（下へ：見切れている行を先頭に／上へ：いま先頭の行が下の端に来るように）
    var wr = wall.getBoundingClientRect(), top0 = wall.scrollTop, ch = wall.clientHeight, rows = [];
    Array.prototype.forEach.call(wall.querySelectorAll('.ql-card:not(.big)'), function (c) {
      var r = c.getBoundingClientRect(), t = Math.round(r.top - wr.top + top0), b = Math.round(r.bottom - wr.top + top0);
      var last = rows[rows.length - 1];
      if (last && Math.abs(last.t - t) < 4) last.b = Math.max(last.b, b); else rows.push({ t: t, b: b });
    });
    var target = top0 + dir * wallStep(wall);
    if (rows.length) {
      if (dir > 0) { var cut = rows.filter(function (q) { return q.b > top0 + ch + 1; })[0]; if (cut && cut.t > top0 + 8) target = cut.t - 8; }
      else { var from = rows.filter(function (q) { return q.t >= top0 - ch + 8; })[0]; if (from && from.t < top0) target = from.t - 8; }
    }
    wall.scrollTo({ top: Math.max(0, Math.min(max, target)), behavior: 'smooth' });
    return true;
  }
  /* 発表中のキー（↓・PageDown・→・Space・Enter など）：記述の回答のカードが画面に入りきらないときは、まず続きのカードを見せる。
     いちばん下（上）まで見たら、ふだんどおり次（前）のスライドへ進む。大きく表示したカードがあれば、まず元に戻す */
  Q.scrollView = function (pr, dir) {
    if (!view || view.pr !== pr || !view.el) return false;
    var wall = view.el.querySelector('.ql-wall');
    if (!wall) return false;
    var big = wall.querySelector('.ql-card.big');
    if (big) { big.classList.remove('big'); wall.classList.remove('has-big'); return true; }
    return wallPage(wall, dir);
  };
  /* 投票：選択肢ごとの人数と割合を横棒のグラフで出す（受け付け中に隠す設定なら、締め切るか「結果を見る」まで人数だけ） */
  function drawVoteView(o, body, foot, q, r, st, members) {
    var t = Q.tally(q, r.votes || {}), hide = st === 'open' && !q.showLive && !view.reveal;
    foot.textContent = '投票した人 ' + t.n + '人' + (members ? '（参加 ' + members + '人）' : '') + ' ／ ' + (q.multi ? 'いくつでも選べます（割合は投票した人に対するもの）' : '1つだけ選びます') + (st === 'open' ? ' ／ 締め切るまで選び直せます' : '');
    body.appendChild(h('div', { class: 'ql-prompt small', text: q.prompt || '' }));
    if (st === 'open' && !q.showLive) o.querySelector('.ql-ctrl').appendChild(h('button', { class: 'show', text: view.reveal ? '結果をかくす' : '📊 途中の結果を見る', onclick: function (e) { e.stopPropagation(); view.reveal = !view.reveal; drawView(); } }));
    if (hide) {
      body.appendChild(h('div', { class: 'ql-stats' }, [h('div', { class: 'st' }, [h('b', { text: String(t.n) }), h('span', { text: '投票した人' + (members ? '（参加 ' + members + '人）' : '') })])]));
      body.appendChild(h('div', { class: 'ql-wait', text: '結果は締め切ってから表示します' }));
      return;
    }
    var max = Math.max.apply(null, t.counts.concat([1]));
    var box = h('div', { class: 'ql-vbars' });
    (q.items || []).forEach(function (x, i) {
      var c = t.counts[i] || 0, pct = t.n ? Math.round(c / t.n * 100) : 0;
      var row = h('div', { class: 'vrow' + (c === max && c > 0 ? ' top' : '') }, [
        h('span', { class: 'lb', text: (i + 1) + '. ' + x }),
        h('span', { class: 'bar' }, [h('i', { style: { width: (t.n ? c / max * 100 : 0) + '%' } })]),
        h('span', { class: 'ct', html: c + '<small>人</small>' }),
        h('span', { class: 'pc', text: pct + '%' })
      ]);
      box.appendChild(row);
    });
    body.appendChild(box);
  }
  /* 結果発表（3位→2位→1位、紙吹雪） */
  function podium(o, body, foot, rk) {
    foot.textContent = '挑戦した人 ' + rk.players + '人 ／ のべ ' + rk.tries + '回';
    body.innerHTML = '<div class="ql-drum">結果発表！</div>';
    var pd = h('div', { class: 'ql-podium' });
    [1, 0, 2].forEach(function (i) { // 左から2位・1位・3位
      var named = i < rk.top.length, sc = rk.scores[i];
      var col = h('div', { class: 'pd p' + (i + 1) + (sc == null ? ' empty' : '') });
      col.innerHTML = '<div class="who">' + (sc == null ? '' : (named ? QI.esc(rk.top[i].nick) : '？')) + '</div><div class="sc">' + (sc == null ? '' : sc + '<small>点</small>') + '</div><div class="stand"><span>' + ['🥇', '🥈', '🥉'][i] + '</span></div>';
      pd.appendChild(col);
    });
    var my = view;
    setTimeout(function () {
      if (view !== my || !my.final || !o.parentNode) return;
      body.innerHTML = '';
      body.appendChild(pd);
      [2, 1, 0].forEach(function (i, k) { setTimeout(function () { var el = pd.querySelector('.p' + (i + 1)); if (el) el.classList.add('show'); if (i === 0 && o.parentNode) confetti(o); }, 700 + k * 1300); });
      if (rk.scores.length > 3) {
        var rest = h('div', { class: 'ql-rest' });
        rk.scores.slice(3, 10).forEach(function (sc, j) { rest.appendChild(h('span', { html: (j + 4) + '位 <b>' + sc + '</b>点' + (j + 3 < rk.top.length ? ' ' + QI.esc(rk.top[j + 3].nick) : '') })); });
        setTimeout(function () { if (o.parentNode) body.appendChild(rest); }, 4400);
      }
    }, 1400);
  }
  // 発表中にクイズのスライドを見ているあいだは、ランキングの「経過時間」を1秒ごとに更新する
  var tickT = null;
  function tickTime() {
    if (!view || !view.el || Q.state(view.qid) !== 'open' || view.final) return;
    var t = view.el.querySelector('.ql-time'), r = QI.engineOf(view.qid);
    if (t && r && r.openedAt) t.textContent = '⏱ ' + mmss(Date.now() - r.openedAt);
  }

  /* 左下「🎯」：全部のクイズの受け付けを、どのスライドからでもオン・オフ */
  var panel = null;
  Q.togglePanel = function (pr) {
    if (panel) { panel.el.remove(); panel = null; return; }
    var el = h('div', { class: 'sa-qpanel', 'data-noadvance': '' });
    pr.ov.appendChild(el);
    panel = { pr: pr, el: el };
    drawPanel();
  };
  function drawPanel() {
    if (!panel) return;
    var el = panel.el, pr = panel.pr;
    el.innerHTML = '';
    var head = h('div', { class: 'hd' }, [h('b', { text: '🎯 クイズ等の受付' }), h('button', { class: 'x', text: '×', onclick: function (e) { e.stopPropagation(); Q.togglePanel(pr); } })]);
    el.appendChild(head);
    var list = Q.list();
    if (!list.length) el.appendChild(h('div', { class: 'none', text: 'このスライドには、クイズのスライドがありません（編集画面の「＋ クイズ」で作れます）' }));
    list.forEach(function (it) {
      var on = it.state === 'open';
      var sw = h('button', { class: 'sw' + (on ? ' on' : ''), title: on ? '締め切る' : '受け付けを始める', onclick: function (e) { e.stopPropagation(); Q.toggle(it.qid); } }, [h('i')]);
      var go = h('button', { class: 'go', text: '表示', title: 'このクイズのスライドを映す', onclick: function (e) {
        e.stopPropagation();
        var idx = pr.p.slides.findIndex(function (s) { return s.id === it.qid; }), vi = pr.vis.indexOf(idx);
        if (vi >= 0) pr.go(vi, 'start');
        else UI.toast('このクイズのスライドは「非表示」になっています');
      } });
      el.appendChild(h('div', { class: 'row' + (on ? ' on' : '') }, [
        h('span', { class: 'ic', text: SA.quizIcon(it.kind) }),
        h('span', { class: 'tt', text: (it.no ? SA.quizLabel(it.kind, it.no) + '　' : '') + it.title }),
        h('span', { class: 'stt', text: on ? '受付中' : it.state === 'closed' ? '締め切り' : it.state === 'opening' ? '準備中' : it.failed ? '⚠ 採点未記録' : it.state === 'closing' ? '採点中' : '未実施' }),
        go, sw
      ]));
    });
    el.appendChild(h('div', { class: 'ft', text: '受け付け中のクイズは、参加者がスマホの「問題演習」からいつでも挑戦できます（いくつでも同時に受け付けられます）。' }));
  }

  function confetti(o) {
    var box = h('div', { class: 'ql-confetti' });
    var colors = ['#FFD166', '#EF476F', '#06D6A0', '#118AB2', '#F78C6B', '#FFFFFF', '#C77DFF'];
    for (var i = 0; i < 140; i++) {
      var c = document.createElement('i');
      c.style.cssText = 'left:' + (Math.random() * 100) + '%;background:' + colors[i % colors.length] + ';animation-delay:' + (Math.random() * 1.2).toFixed(2) + 's;animation-duration:' + (2.4 + Math.random() * 2).toFixed(2) + 's;transform:rotate(' + Math.round(Math.random() * 360) + 'deg);width:' + (8 + Math.random() * 8) + 'px;height:' + (10 + Math.random() * 12) + 'px;';
      box.appendChild(c);
    }
    o.appendChild(box);
    setTimeout(function () { box.remove(); }, 7000);
  }

  /* ほかのファイルから使うもの */
  QI.redrawPresent = redrawPresent;
})();
