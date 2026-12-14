/* 授業用スライドアプリ：受講生ページ（2）クイズ・問題演習（4択クイズ・穴埋め・記述・投票） */
(function () {
  'use strict';
  var SA = window.SA, SI = SA.studentParts;
  if (!SI) return;   // 版を確かめるだけのとき（student.js の最初を見る）
  var $ = SI.$, S = SI.S, toArr = SI.toArr, store = SI.store, load = SI.load, ref = SI.ref, note = SI.note, srSpan = SI.srSpan;

  /* =========================================================
     クイズ・問題演習（穴埋め・4択クイズ・記述）
     ========================================================= */
  var QZ = { list: {}, started: false, qid: '', data: null, unsub: [], view: '', game: null, best: null, tries: 0, rank: null, fillRes: null, draft: {}, hidden: true };
  var QZ_ICON = SA.QUIZ_ICONS;   // クイズの種類の絵文字・名前は、発表者のアプリと同じもの（core.js）を使う
  function qzEl(id) { return document.getElementById(id); }
  function qzMain() { return qzEl('qzMain'); }
  function qzKeys() { return Object.keys(QZ.list || {}).sort(function (a, b) { return ((QZ.list[a] || {}).order || 0) - ((QZ.list[b] || {}).order || 0); }); }
  function qzShow(on) {
    var was = document.body.classList.contains('qz-on');
    QZ.hidden = !on;
    document.body.classList.toggle('qz-on', !!on && !!QZ.qid);
    // 読み上げ：クイズの画面を開いたら題名へ、閉じたらスライドの画面のボタンへ（4択の挑戦中は問題へ移すので、ここでは移さない）
    if (on && QZ.qid) setTimeout(function () { if (!QZ.hidden && QZ.view !== 'game') { var t = qzEl('qzTitle'); if (t) t.focus(); } }, 60);
    else if (!on && was) setTimeout(function () { var t = document.querySelector('#qzBar button') || $('btnSync'); if (t && !document.body.classList.contains('qz-on')) t.focus(); }, 60);
  }
  function qzStop() { QZ.unsub.forEach(function (u) { try { u(); } catch (e) { /* 無視 */ } }); QZ.unsub = []; }
  /* 発表者が受け付けているクイズの一覧：スライドの画面に「スタート」ボタンを出す（全画面にはしない） */
  function onQuizList(v) {
    var prev = QZ.list || {};
    QZ.list = v || {};
    var keys = qzKeys();
    var opened = keys.filter(function (k) { return QZ.list[k].state === 'open' && !(prev[k] && prev[k].state === 'open'); });
    if (QZ.qid && !QZ.list[QZ.qid]) qzExit();
    qzBar(QZ.started ? opened : []);
    if (QZ.started && opened.length) { var lk = opened[opened.length - 1]; note(qzLabel(lk) + '「' + (QZ.list[lk].title || '問題演習') + '」の受け付けが始まりました'); }
    QZ.started = true;
    if (QZ.qid) { qzHead(); qzRender(); }
  }
  /* スライドの画面の「スタート」ボタン（受け付け中）と、締め切った問題の結果を見るボタン */
  var QZ_KIND = {}; SA.QUIZ_KINDS.forEach(function (k) { QZ_KIND[k[0]] = k[1]; });
  /* 一覧の呼び名：穴埋め① ・ 4択② ・ 記述③ ・ 投票①（発表者のスライドの右上と同じ番号。以前の発表者アプリでは、一覧の順で数える） */
  function qzLabel(k) {
    var it = QZ.list[k] || {}, no = it.no;
    if (!no) { no = 0; qzKeys().some(function (x) { if ((QZ.list[x] || {}).kind === it.kind) no++; return x === k; }); }
    return (SA.QUIZ_SHORT[it.kind] || '問題') + SA.circled(no);
  }
  function qzBar(fresh) {
    var bar = qzEl('qzBar'), keys = qzKeys();
    bar.innerHTML = '';
    var ending = qzEnding();
    var open = ending ? [] : keys.filter(function (k) { return QZ.list[k].state === 'open'; });
    var closed = keys.filter(function (k) { return ending || QZ.list[k].state !== 'open'; });
    if (ending && keys.length) {
      var note = document.createElement('div');
      note.className = 'qz-endnote';
      note.textContent = '発表者が報告を終えているところです。クイズの答えはもう受け付けていません。';
      bar.appendChild(note);
    }
    // 受け付け中の問題：小さなボタンを1行に3つずつ並べる（いくつ受け付けても、チャットの欄が埋まらないように）
    if (open.length) {
      var grid = document.createElement('div');
      grid.className = 'qz-grid';
      open.forEach(function (k) {
        var it = QZ.list[k], b = document.createElement('button');
        var fin = it.kind === 'fill' && load('sa-filldone-' + k + '-' + S.uid) === '1';
        var voted = it.kind === 'vote' && load('sa-voted-' + k + '-' + S.uid) === '1';
        b.type = 'button';
        b.className = 'qz-chip kind-' + it.kind + ((fresh || []).indexOf(k) >= 0 ? ' fresh' : '') + (fin || voted ? ' done' : '');
        b.title = it.title || '';
        b.innerHTML = '<b><span class="ic"></span><span class="lb"></span></b><small></small>';
        b.querySelector('.ic').textContent = QZ_ICON[it.kind] || '❓';
        b.querySelector('.lb').textContent = qzLabel(k);
        b.querySelector('small').textContent = fin ? '解答ずみ' : voted ? '投票ずみ' : it.kind === 'vote' ? '投票する ▶' : 'スタート ▶';
        b.setAttribute('aria-label', qzLabel(k) + (it.title ? '「' + it.title + '」' : '') + '：' + (fin ? '解答ずみ' : voted ? '投票ずみ' : it.kind === 'vote' ? '投票する' : 'スタート'));
        // 4択クイズは、はじめの画面（スタートボタンと、その下の「時間制限なしで答える」のチェック）を開く
        b.addEventListener('click', function () { qzLaunch(k, it.kind !== 'choice'); });
        grid.appendChild(b);
      });
      bar.appendChild(grid);
    }
    if (closed.length) {
      var row = document.createElement('div');
      row.className = 'qz-done';
      row.appendChild(Object.assign(document.createElement('span'), { textContent: '締め切った問題：' }));
      closed.slice(-6).forEach(function (k) {
        var c = document.createElement('button');
        c.type = 'button';
        c.title = QZ.list[k].title || '';
        c.textContent = (QZ_ICON[QZ.list[k].kind] || '') + ' ' + qzLabel(k);
        c.addEventListener('click', function () { qzLaunch(k, false); });
        row.appendChild(c);
      });
      bar.appendChild(row);
    }
    bar.style.display = open.length || closed.length ? '' : 'none';
  }
  /* 問題を開く（4択クイズはそのまま挑戦を始める） */
  function qzLaunch(qid, start, nl) {
    qzSelect(qid);
    QZ.autoStart = !!start;
    QZ.nlStart = !!nl;
    qzShow(true);
    if (QZ.data) qzRender();
  }
  /* 「クイズをやめる」：挑戦を終わらせて、スライドの画面にもどる（次は初めから） */
  /* 挑戦を止める：この挑戦のタイマーをすべて止める（前の挑戦のタイマーが次の挑戦を進めないように） */
  function qzStopGame() {
    var g = QZ.game;
    if (!g) return;
    g.running = false;
    clearTimeout(g.timer); clearInterval(g.cdT); clearTimeout(g.nextT); clearTimeout(g.waitT);
    if (g.off) { try { g.off(); } catch (e) { /* 無視 */ } g.off = null; }
  }
  /* この挑戦がまだ続いていれば、少しあとで次の問題へ */
  function qzNextLater(g, ms) {
    clearTimeout(g.nextT);
    g.nextT = setTimeout(function () { if (QZ.game === g && g.running) qzNext(); }, ms);
  }
  function qzExit() {
    qzStopGame();
    qzSelect('');
    qzShow(false);
  }
  /* クイズを選ぶ（'' のときは閉じる） */
  function qzSelect(qid) {
    if (qid && qid === QZ.qid) return;
    qzStop();
    qzStopGame();
    QZ.qid = qid; QZ.data = null; QZ.game = null; QZ.best = null; QZ.tries = 0; QZ.rank = null; QZ.fillRes = null; QZ.view = ''; QZ.essayQid = null; QZ.essaySent = false; QZ.essays = null; QZ.autoStart = false; QZ.nlStart = false; QZ.nlBest = null; QZ.nlTries = 0; QZ.practice = false; QZ.fillSub = null; QZ.fillBusy = false; QZ.pSent = false; QZ.pDone = false; QZ.pAt = null; QZ.lastFillT = null; QZ.myVote = null; QZ.voteSel = null; QZ.voteBusy = false;
    if (!qid) { qzMain().innerHTML = ''; return; }
    var D = S.F.D;
    qzMain().innerHTML = '<div class="qz-note">読み込み中…</div>';
    QZ.unsub.push(D.onValue(ref('quiz/' + qid), function (s) { if (QZ.qid !== qid) return; QZ.data = s.val(); qzRender(); }));
    QZ.unsub.push(D.onValue(ref('qb/' + qid + '/' + S.uid), function (s) {
      if (QZ.qid !== qid) return;
      var b = s.val() || {};
      // 最高得点・挑戦回数は時間制限ありの挑戦だけ。時間制限なしの挑戦は nlBest（最高の正解数）・nlTries に別に入る
      QZ.best = b.tries ? (b.best != null ? b.best : null) : null; QZ.tries = b.tries || 0;
      QZ.nlBest = b.nlTries ? b.nlBest || 0 : null; QZ.nlTries = b.nlTries || 0;
      qzRefreshInfo();
    }));
    QZ.unsub.push(D.onValue(ref('rank/' + qid), function (s) { if (QZ.qid !== qid) return; QZ.rank = s.val(); qzRefreshInfo(); }));
    QZ.unsub.push(D.onValue(ref('fr/' + qid + '/' + S.uid), function (s) { if (QZ.qid !== qid) return; QZ.fillRes = s.val(); if (QZ.view === 'fill') qzFill(); }));
    // 投票：自分の票（締め切るまで選び直せる）
    QZ.unsub.push(D.onValue(ref('vo/' + qid + '/' + S.uid), function (s) {
      if (QZ.qid !== qid) return;
      QZ.myVote = s.val();
      if (QZ.myVote) store('sa-voted-' + qid + '-' + S.uid, '1');
      if (QZ.view === 'vote') qzVote();
    }, function () { /* 以前のルールでは読めない */ }));
    // 穴埋め：自分が出した答え（「解答を終了」したかどうかも、ここで分かる）
    QZ.unsub.push(D.onValue(ref('fa/' + qid + '/' + S.uid), function (s) {
      if (QZ.qid !== qid) return;
      QZ.fillSub = s.val();
      if (QZ.fillSub && QZ.fillSub.done) store('sa-filldone-' + qid + '-' + S.uid, '1');
      if (QZ.view === 'fill') qzFill();
    }));
    qzHead();
  }
  function qzEnding() { return !!(S.info && S.info.ending); }
  function qzOpen() { if (QZ.practice) return true; return !qzEnding() && !!(QZ.data && QZ.data.state === 'open' && QZ.list[QZ.qid] && QZ.list[QZ.qid].state === 'open'); }
  function qzHead() {
    var d = QZ.data || QZ.list[QZ.qid] || {};
    qzEl('qzBadge').textContent = (QZ_ICON[d.kind] || '') + ' ' + (QZ.list[QZ.qid] && !QZ.practice ? qzLabel(QZ.qid) : (QZ_KIND[d.kind] || '問題演習'));
    qzEl('qzTitle').textContent = d.title || '';
    document.getElementById('vQuiz').className = 'qz kind-' + (d.kind || '') + (qzOpen() ? '' : ' closed') + (QZ.practice ? ' practice' : '');
    qzEl('qzClose').textContent = d.kind === 'vote' ? '閉じる' : 'クイズをやめる';
    if (QZ.practice) qzEl('qzBadge').textContent = '📖 練習';
  }
  function qzRender() {
    if (!QZ.data || !QZ.qid) return;
    qzHead();
    var d = QZ.data;
    if (d.kind === 'choice') {
      if (QZ.game && QZ.game.running && qzOpen()) return; // 挑戦中は画面をそのままにする
      if (QZ.game && QZ.game.running && !qzOpen()) { qzFinish(); return; }
      if (QZ.view === 'result') { if (!qzOpen()) { var rb = qzEl('qzRetry'); if (rb) rb.remove(); } return; }
      // スライドの画面の「スタート」から来たときは、すぐに挑戦を始める（時間制限なしを選んでいれば、時間制限なしで）
      if (QZ.autoStart && qzOpen()) {
        var wantNl = QZ.nlStart || SI.nlPref();
        QZ.autoStart = false; QZ.nlStart = false;
        if (!wantNl) { qzStartGame(); return; }
        if (qzNlOk()) { qzStartGame(true); return; }
        QZ.nlWarn = true;   // 発表者のアプリが古く、時間制限なしを採点できない：はじめの画面で知らせる
      }
      QZ.autoStart = false;
      qzChoiceHome();
    } else if (d.kind === 'fill') qzFill();
    else if (d.kind === 'vote') qzVote();
    else qzEssay();
  }
  function rankOf(score) {
    var r = QZ.rank;
    if (!r || score == null) return null;
    var sc = toArr(r.scores), higher = 0;
    sc.forEach(function (x) { if (x > score) higher++; });
    return { rank: higher + 1, players: r.players || sc.length };
  }
  function qzRefreshInfo() {
    var el = qzEl('qzMyInfo');
    if (el) el.innerHTML = qzMyInfoHtml();
    var rl = qzEl('qzRankList');
    if (rl) qzRankList(rl);
  }
  function qzMyInfoHtml() {
    var nlTxt = QZ.nlTries ? '<span>時間制限なし：最高 <b>' + (QZ.nlBest || 0) + '</b>問正解（' + QZ.nlTries + '回）</span>' : '';
    if (QZ.best == null) return (nlTxt || '<span>まだ挑戦していません</span>');
    var r = rankOf(QZ.best);
    return '<span>自己ベスト <b>' + QZ.best + '</b>点</span>' + (r ? '<span>いま <b>' + r.rank + '</b>位 ／ ' + r.players + '人中</span>' : '') + '<span>挑戦 ' + QZ.tries + '回</span>' + nlTxt;
  }
  function qzRankList(box) {
    var r = QZ.rank;
    box.innerHTML = '';
    if (!r || !r.players) { box.innerHTML = '<div class="qz-note">まだランキングはありません</div>'; return; }
    var sc = toArr(r.scores), top = toArr(r.top), mine = QZ.best != null ? sc.indexOf(QZ.best) : -1;
    var shown = {};
    function row(i) {
      if (shown[i] || i < 0 || i >= sc.length) return;
      shown[i] = true;
      var higher = 0;
      sc.forEach(function (x) { if (x > sc[i]) higher++; });
      var div = document.createElement('div');
      div.className = 'qz-rrow' + (i === mine ? ' me' : '') + (i < top.length ? ' named' : '');
      var nm = i < top.length ? top[i].nick : (i === mine ? 'あなた' : '');
      if (i === mine && i < top.length) nm += '（あなた）';
      div.innerHTML = '<span class="rk">' + (higher < 3 ? ['🥇', '🥈', '🥉'][higher] : (higher + 1) + '位') + '</span><span class="nm"></span><span class="sc">' + sc[i] + '<small>点</small></span>';
      div.querySelector('.nm').textContent = nm;
      box.appendChild(div);
    }
    for (var i = 0; i < Math.min(10, sc.length); i++) row(i);
    if (mine >= 10) { var gap = document.createElement('div'); gap.className = 'qz-gap'; gap.textContent = '⋮'; box.appendChild(gap); row(mine - 1); row(mine); row(mine + 1); }
  }

  /* ---------- 4択クイズ ---------- */
  function qzChoiceHome() {
    var d = QZ.data, m = qzMain(), open = qzOpen();
    QZ.view = 'home';
    m.innerHTML = '<div class="qz-home">' +
      '<div class="qz-big">' + SA.quizIcon('choice') + '</div>' +
      '<div class="qz-rule">全' + (d.n || 0) + '問 ／ 1問' + (d.limit || 10) + '秒<br><small>正解＋速さ＋連続正解で得点アップ。<br>何度でも挑戦でき、最も高い得点がランキングに載ります。</small></div>' +
      '<div class="qz-my" id="qzMyInfo"></div>' +
      (QZ.nlWarn ? '<div class="qz-note">「時間制限なし」は、いまは使えません（発表者のアプリが新しくなると使えます）。</div>' : '') +
      (open ? '<button class="qz-start" id="qzStart">スタート</button>' : '<div class="qz-closedmsg">クイズは締め切られました</div>') +
      '<div class="qz-rtitle">ランキング</div><div class="qz-rank" id="qzRankList"></div></div>';
    QZ.nlWarn = false;
    qzRefreshInfo();
    if (open) {
      var sb = qzEl('qzStart');
      sb.addEventListener('click', function () { qzStartGame(qzNlOk() && SI.nlPref()); });
      if (qzNlOk()) sb.parentNode.insertBefore(SI.nlCheck(), sb.nextSibling);
    }
  }
  /* 時間制限なしで解けるか（発表者のアプリが採点できるか。練習はスマホの中で答え合わせするので、いつでも） */
  function qzNlOk() { return !!(QZ.practice || (QZ.data && QZ.data.nl) || (QZ.list[QZ.qid] && QZ.list[QZ.qid].nl)); }
  /* 時間制限なしの挑戦は、番号を 9001 から付ける（発表者のアプリは、この番号で時間制限なしの挑戦だと分かる） */
  var NL_ATT = 9000;
  function qzStartGame(nl) {
    nl = nl === true;
    var d = QZ.data, key = 'sa-att' + (nl ? 'nl' : '') + '-' + QZ.qid + '-' + S.uid;
    var k = Math.max(+(load(key) || 0), (nl ? QZ.nlTries : QZ.tries) || 0) + 1;
    store(key, String(k));
    var att = nl ? NL_ATT + k : k;
    var order = toArr(d.questions).map(function (q, i) { return i; });
    if (d.shuffle) order = qzShuffle(order);
    qzStopGame();
    var g = QZ.game = { id: Date.now() + '-' + att, att: att, nl: nl, okN: 0, order: order, pos: -1, total: 0, streak: 0, results: {}, running: true, prevBest: QZ.best, limit: (d.limit || 10) * 1000 };
    QZ.view = 'game';
    if (nl) { qzNext(); return; }   // 時間制限なし：「3・2・1」の合図は出さずに、すぐ1問目へ
    var m = qzMain();
    m.innerHTML = '<div class="qz-count"><span id="qzCnt">3</span></div>';
    var n = 3;
    g.cdT = setInterval(function () {
      // この挑戦がもう終わっていれば（やめた・始め直した）何もしない
      if (QZ.game !== g || !g.running) { clearInterval(g.cdT); return; }
      n--;
      var el = qzEl('qzCnt');
      if (!el) { clearInterval(g.cdT); return; }
      if (n > 0) { el.textContent = n; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
      else if (n === 0) { el.textContent = 'GO!'; el.className = 'go'; }
      else { clearInterval(g.cdT); qzNext(); }
    }, 750);
  }
  function qzShuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  var QZ_MARKS = ['①', '②', '③', '④'];
  function qzNext() {
    var g = QZ.game;
    if (!g || !g.running) return;
    if (!qzOpen()) { qzFinish(); return; }
    g.pos++;
    if (g.pos >= g.order.length) { qzFinish(); return; }
    var qi = g.order[g.pos], q = toArr(QZ.data.questions)[qi] || {}, D = S.F.D;
    var choices = toArr(q.choices).map(function (c, i) { return { c: c, i: i }; }).filter(function (x) { return String(x.c || '').trim() !== ''; });
    if (QZ.data.shuffle) choices = qzShuffle(choices);
    g.qi = qi; g.answered = false;
    var m = qzMain();
    if (g.nl) {
      // 時間制限なし：時間の帯・自動で進む動きはなし。問題は見出しとして読み、答えたら「次の問題へ」で進む
      m.innerHTML = '<div class="qz-game nl">' +
        '<div class="qz-gtop" aria-hidden="true"><span>' + (g.pos + 1) + ' / ' + g.order.length + '</span><span class="qz-nlmark">時間制限なし</span><span class="qz-score"><b id="qzScore">' + g.okN + '</b>問正解</span></div>' +
        '<h2 class="qz-q" id="qzQ" tabindex="-1"></h2>' +
        '<div class="qz-choices" id="qzChoices" role="group" aria-label="選択肢"></div>' +
        '<div class="qz-fb" id="qzFb" tabindex="-1"></div>' +
        '<div class="qz-nlnext" id="qzNlNext"></div></div>';
      qzEl('qzQ').appendChild(srSpan('第' + (g.pos + 1) + '問（全' + g.order.length + '問）：'));
      qzEl('qzQ').appendChild(document.createTextNode(q.text || ''));
    } else {
      m.innerHTML = '<div class="qz-game">' +
        '<div class="qz-gtop"><span>' + (g.pos + 1) + ' / ' + g.order.length + '</span><span class="qz-streak" id="qzStreak"></span><span class="qz-score"><b id="qzScore">' + g.total + '</b>点</span></div>' +
        '<div class="qz-timer"><i id="qzTimer"></i></div>' +
        '<div class="qz-q" id="qzQ"></div>' +
        '<div class="qz-choices" id="qzChoices"></div>' +
        '<div class="qz-fb" id="qzFb"></div></div>';
      qzEl('qzQ').textContent = q.text || '';
      qzStreakShow();
    }
    var box = qzEl('qzChoices');
    choices.forEach(function (x, k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'qz-ch c' + k;
      b.innerHTML = '<span class="mk" aria-hidden="true">' + QZ_MARKS[k] + '</span><span class="tx"></span>';
      if (g.nl) b.insertBefore(srSpan('選択肢' + (k + 1) + '：'), b.lastChild);
      b.querySelector('.tx').textContent = x.c;
      b.setAttribute('data-i', x.i);
      b.addEventListener('click', function () { qzAnswer(x.i, b); });
      box.appendChild(b);
    });
    // 出題の記録（サーバーの時刻で、答えるまでの時間をはかる）
    g.shownAt = Date.now();
    if (!QZ.practice) {
      var path = QZ.qid + '/' + S.uid + '/' + g.att + '/' + qi;
      g.shownWrite = D.set(ref('qs/' + path), { t: D.serverTimestamp() });
      g.shownWrite.catch(function () { /* 同じ番号の挑戦がほかの端末であったときなど */ });
    }
    if (g.nl) { setTimeout(function () { var e = qzEl('qzQ'); if (e && QZ.game === g) e.focus(); }, 50); return; }
    var bar = qzEl('qzTimer');
    bar.style.transition = 'none'; bar.style.width = '100%'; void bar.offsetWidth;
    bar.style.transition = 'width ' + (g.limit / 1000) + 's linear'; bar.style.width = '0%';
    g.timer = setTimeout(function () { if (QZ.game === g && g.running && !g.answered) qzAnswer(-1, null); }, g.limit);
  }
  /* 時間制限なし：答え（判定）のあとに「次の問題へ」を出し、判定の文を読み上げる */
  function qzNlNext(g) {
    var box = qzEl('qzNlNext');
    if (!box || QZ.game !== g) return;
    var last = g.pos + 1 >= g.order.length;
    box.innerHTML = '';
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'qz-start nl'; b.id = 'qzNlNextBtn';
    b.textContent = last ? '結果を見る' : '次の問題へ';
    b.addEventListener('click', function () { if (QZ.game === g && g.running) qzNext(); });
    box.appendChild(b);
    setTimeout(function () { var fb = qzEl('qzFb'); if (fb && QZ.game === g) fb.focus(); }, 30);
  }
  /* 2問以上続けて正解したとき：「2 combo!」を大きく出す（続くほど大きく・5問からは色を変える） */
  function qzCombo(n) {
    var game = document.querySelector('.qz-game');
    if (!game || n < 2) return;
    var old = game.querySelector('.qz-combo');
    if (old) old.remove();
    var e = document.createElement('div');
    e.className = 'qz-combo' + (n >= 5 ? ' hot' : '');
    e.setAttribute('aria-hidden', 'true');
    e.style.setProperty('--cz', String(Math.min(1.5, 1 + (n - 2) * 0.08)));
    e.innerHTML = '<b></b><span>combo!</span>';
    e.querySelector('b').textContent = n;
    game.appendChild(e);
    setTimeout(function () { if (e.parentNode) e.remove(); }, 1300);
  }
  function qzStreakShow() {
    var g = QZ.game, el = qzEl('qzStreak');
    if (!el) return;
    el.textContent = g.streak >= 2 ? '🔥' + g.streak + '連続！' : '';
  }
  function qzAnswer(c, btn) {
    var g = QZ.game;
    if (!g || g.answered || !g.running) return;
    g.answered = true;
    clearTimeout(g.timer);
    var bar = qzEl('qzTimer');
    if (bar) { var w = getComputedStyle(bar).width; bar.style.transition = 'none'; bar.style.width = w; }
    document.querySelectorAll('.qz-ch').forEach(function (b) { b.disabled = true; if (b !== btn) b.classList.add('dim'); });
    if (btn) btn.classList.add('picked');
    var fb = qzEl('qzFb');
    fb.className = 'qz-fb wait'; fb.innerHTML = '<span class="dots">判定中<i>.</i><i>.</i><i>.</i></span>';
    var D = S.F.D, qi = g.qi, path = QZ.qid + '/' + S.uid + '/' + g.att + '/' + qi, done = false;
    var my = g;
    var off = null;
    function show(r) {
      if (done || QZ.game !== my || !my.running) return;
      done = true;
      if (off) off();
      my.off = null;
      clearTimeout(wait);
      var choicesEl = document.querySelectorAll('.qz-ch');
      choicesEl.forEach(function (b) { if (+b.getAttribute('data-i') === r.a) b.classList.add('right'); });
      if (my.nl) {
        // 時間制限なし：正解・不正解と正しい答えを文で示す（読み上げで分かるように）。自動では進まない
        var right = toArr((toArr(QZ.data.questions)[qi] || {}).choices)[r.a];
        if (r.ok) { my.okN++; fb.className = 'qz-fb ok nl'; fb.innerHTML = '<span class="big" aria-hidden="true">⭕</span><span class="pt">正解です</span>'; }
        else {
          fb.className = 'qz-fb ng nl'; fb.innerHTML = '<span class="big" aria-hidden="true">❌</span><span class="pt"></span>';
          fb.querySelector('.pt').textContent = '不正解です。' + (right != null && String(right).trim() ? '正解は「' + right + '」です。' : '');
          if (btn) btn.classList.add('wrong');
        }
        g.results[qi] = r;
        var sc0 = qzEl('qzScore'); if (sc0) sc0.textContent = my.okN;
        qzNlNext(my);
        return;
      }
      if (r.ok) {
        g.total += r.p; g.streak = r.s || g.streak + 1;
        fb.className = 'qz-fb ok';
        fb.innerHTML = '<span class="big">⭕</span><span class="pt">+' + r.p + '</span>';
        qzBurst(fb);
        qzCombo(g.streak);
      } else {
        g.streak = 0;
        fb.className = 'qz-fb ng';
        fb.innerHTML = '<span class="big">' + (c === -1 ? '⏰' : '❌') + '</span><span class="pt">' + (c === -1 ? '時間切れ' : 'ざんねん') + '</span>';
        if (btn) btn.classList.add('wrong');
      }
      g.results[qi] = r;
      var sc = qzEl('qzScore'); if (sc) sc.textContent = g.total;
      qzStreakShow();
      qzNextLater(my, r.ok ? 1100 : 1500);
    }
    // 答えの判定は発表者のパソコンが行う。届くまで少し待つ
    var wait = my.waitT = setTimeout(function () {
      if (done || QZ.game !== my || !my.running) return;
      done = true; if (off) off();
      fb.className = 'qz-fb wait'; fb.textContent = '判定が届きません（あとで得点に入ります）';
      if (my.nl) qzNlNext(my); else qzNextLater(my, 900);
    }, 5000);
    if (QZ.practice) {
      // 練習：答えはスマホの中で確かめる
      var qq = toArr(QZ.data.questions)[qi] || {}, el2 = Date.now() - (g.shownAt || Date.now());
      var ok2 = c === qq.answer && (g.nl || el2 <= g.limit + 500), st2 = ok2 && !g.nl ? g.streak + 1 : 0;
      var p2 = !ok2 ? 0 : g.nl ? 100 : 100 + Math.round(100 * Math.max(0, 1 - el2 / g.limit)) + Math.min(50, 10 * (st2 - 1));
      my.nextT = setTimeout(function () { show({ ok: ok2, p: p2, a: qq.answer, s: st2 }); }, 300);
      return;
    }
    (g.shownWrite || Promise.resolve()).then(function () {
      return D.set(ref('qa/' + path), { c: c, t: D.serverTimestamp() });
    }).then(function () {
      if (done || QZ.game !== my || !my.running) return;
      off = my.off = D.onValue(ref('qr/' + path), function (s) { if (s.val()) show(s.val()); });
    }).catch(function () {
      if (done || QZ.game !== my || !my.running) return;
      done = true; clearTimeout(wait);
      fb.className = 'qz-fb wait'; fb.textContent = qzOpen() ? '送れませんでした' : 'クイズは締め切られました';
      if (my.nl) qzNlNext(my); else qzNextLater(my, 900);
    });
  }
  function qzBurst(el) {
    var box = document.createElement('div');
    box.className = 'qz-burst';
    for (var i = 0; i < 14; i++) {
      var s = document.createElement('i');
      var a = (i / 14) * Math.PI * 2, d = 60 + Math.random() * 40;
      s.style.setProperty('--x', Math.cos(a) * d + 'px'); s.style.setProperty('--y', Math.sin(a) * d + 'px');
      s.style.background = ['#FFD166', '#06D6A0', '#EF476F', '#118AB2'][i % 4];
      box.appendChild(s);
    }
    el.appendChild(box);
    setTimeout(function () { box.remove(); }, 900);
  }
  function qzFinish() {
    var g = QZ.game;
    if (!g) return;
    g.running = false;
    clearTimeout(g.timer);
    QZ.view = 'result';
    var m = qzMain(), newBest = g.prevBest == null || g.total > g.prevBest;
    if (g.nl) {
      // 時間制限なし：正解の数だけを示す（ランキングには入らない）
      m.innerHTML = '<div class="qz-result nl">' +
        '<h2 class="qz-rlabel" id="qzResHead" tabindex="-1">' + (qzOpen() ? 'おつかれさまでした' : 'クイズは締め切られました') + '</h2>' +
        '<div class="qz-total"><b>' + g.okN + '</b>問正解<small>（全' + g.order.length + '問）</small></div>' +
        '<div class="qz-sub2">時間制限なしで解きました（この結果はランキングには入りません）</div>' +
        (qzOpen() ? '<button class="qz-start" id="qzRetry">もう一度挑戦</button>' : '') +
        '<button class="qz-endbtn" id="qzEndBtn" type="button">解答を終了</button>' +
        '<div class="qz-rtitle">ランキング（時間制限ありで解いた人）</div><div class="qz-rank" id="qzRankList"></div></div>';
      qzEl('qzEndBtn').addEventListener('click', qzExit);
      var rb0 = qzEl('qzRetry');
      if (rb0) { rb0.addEventListener('click', function () { qzStartGame(SI.nlPref()); }); rb0.parentNode.insertBefore(SI.nlCheck(), rb0.nextSibling); }
      qzRefreshInfo();
      setTimeout(function () { var hd = qzEl('qzResHead'); if (hd) hd.focus(); }, 50);
      return;
    }
    if (QZ.practice) {
      QZ.tries++; store('sa-ptries-' + QZ.qid, String(QZ.tries));
      if (QZ.best == null || g.total > QZ.best) { QZ.best = g.total; store('sa-pbest-' + QZ.qid, String(g.total)); }
      SI.qzBarPractice();
    }
    var answered = Object.keys(g.results).length, okN = 0;
    Object.keys(g.results).forEach(function (k) { if (g.results[k].ok) okN++; });
    m.innerHTML = '<div class="qz-result">' +
      '<div class="qz-rlabel">' + (qzOpen() ? 'おつかれさま！' : 'クイズは締め切られました') + '</div>' +
      '<div class="qz-total"><b id="qzTotal">0</b>点</div>' +
      '<div class="qz-sub2">' + okN + ' / ' + answered + ' 問 正解</div>' +
      (newBest && g.total > 0 ? '<div class="qz-newbest">🎉 自己ベスト更新！</div>' : '') +
      '<div class="qz-my" id="qzMyInfo"></div>' +
      (qzOpen() ? '<button class="qz-start" id="qzRetry">もう一度挑戦</button>' : '') +
      '<button class="qz-endbtn" id="qzEndBtn" type="button">解答を終了</button>' +
      '<div class="qz-rtitle">ランキング</div><div class="qz-rank" id="qzRankList"></div></div>';
    qzEl('qzEndBtn').addEventListener('click', qzExit);   // スライドとチャットの画面にもどる
    var el = qzEl('qzTotal'), t0 = Date.now(), dur = 900;
    (function step() { var k = Math.min(1, (Date.now() - t0) / dur); if (el) el.textContent = Math.round(g.total * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); })();
    if (newBest && g.total > 0) setTimeout(function () { qzConfetti(); }, 500);
    qzRefreshInfo();
    var rb = qzEl('qzRetry');
    if (rb) {
      rb.addEventListener('click', function () { qzStartGame(qzNlOk() && SI.nlPref()); });
      if (qzNlOk()) rb.parentNode.insertBefore(SI.nlCheck(), rb.nextSibling);
    }
  }
  function qzConfetti() {
    var box = document.createElement('div');
    box.className = 'qz-confetti';
    for (var i = 0; i < 80; i++) {
      var c = document.createElement('i');
      c.style.cssText = 'left:' + (Math.random() * 100) + '%;background:' + ['#FFD166', '#EF476F', '#06D6A0', '#118AB2', '#C77DFF'][i % 5] + ';animation-delay:' + (Math.random() * 0.8).toFixed(2) + 's;animation-duration:' + (1.8 + Math.random() * 1.5).toFixed(2) + 's;';
      box.appendChild(c);
    }
    document.getElementById('vQuiz').appendChild(box);
    setTimeout(function () { box.remove(); }, 4000);
  }

  /* ---------- 穴埋め ---------- */
  /* いまの段階：'closed'＝締め切り／'done'＝解答を終了した／'sent'＝提出した／'open'＝まだ提出していない */
  function qzFillPhase() {
    if (!qzOpen()) return 'closed';
    if (QZ.practice) return QZ.pDone ? 'done' : QZ.pSent ? 'sent' : 'open';
    var sub = QZ.fillSub;
    return sub && sub.done === true ? 'done' : sub ? 'sent' : 'open';
  }
  /* 採点の結果が、いちばん新しく出した答えのものか（出し直したあと、前の結果で ⭕❌ を付けないように） */
  function qzFillGraded() {
    var r = QZ.fillRes;
    if (!r) return false;
    if (QZ.practice) return true;
    return !!QZ.fillSub && r.t === QZ.fillSub.t;
  }
  /* 採点の結果が付いている答え（⭕❌ は、入力がこの答えのままの番号にだけ付ける） */
  function qzFillBase() {
    if (!qzFillGraded()) return null;
    if (QZ.practice) return QZ.pAt || {};
    return (QZ.fillSub && QZ.fillSub.a) || {};
  }
  function qzFill() {
    var d = QZ.data, f = d.fill || {}, m = qzMain(), open = qzOpen();
    if (QZ.view === 'fill' && QZ.fillState === (open ? 'open' : 'closed')) { qzFillUI(); return; }
    QZ.view = 'fill'; QZ.fillState = open ? 'open' : 'closed';
    var dkey = 'sa-fill-' + QZ.qid + '-' + S.uid;
    try { QZ.draft = JSON.parse(load(dkey) || '{}'); } catch (e) { QZ.draft = {}; }
    m.innerHTML = '<div class="qz-fill"><div class="qz-note" id="qzFillNote"></div><div id="qzFillList"></div>' +
      '<div class="qz-fillbar" id="qzFillBar"><span id="qzFillStat"></span><div class="qz-fillbtns" id="qzFillBtns"></div></div></div>';
    var list = qzEl('qzFillList');
    var deckP = SA.upgradeProject({ design: SA.clone((f.deck || {}).design || {}), bullets: SA.clone((f.deck || {}).bullets || {}), meta: SA.clone((f.deck || {}).meta || {}), options: SA.clone((f.deck || {}).options || {}), anim: null, slides: [] });
    SA.render.applyBulletCss(deckP);
    toArr(f.slides).forEach(function (pg) {
      var wrap = document.createElement('div');
      wrap.className = 'qz-fslide';
      var holder = document.createElement('div');
      holder.className = 'qz-fimg';
      wrap.appendChild(holder);
      list.appendChild(wrap);
      SI.zoomable(holder, wrap);
      qzRenderStatic(holder, deckP, f.deck || {}, pg);
      toArr(pg.inputs).forEach(function (n) {
        var row = document.createElement('label');
        row.className = 'qz-in';
        row.setAttribute('data-n', n);
        row.innerHTML = '<span class="n" aria-hidden="true">' + SA.circled(+n) + '</span><input type="text" maxlength="40" autocomplete="off" enterkeyhint="next"><span class="mk" aria-hidden="true"></span><span class="ans"></span>';
        var inp = row.querySelector('input');
        inp.setAttribute('aria-label', '空欄' + SA.circled(+n) + 'の答え');
        inp.value = QZ.draft[n] || '';
        inp.addEventListener('input', function () { QZ.draft[n] = inp.value; store(dkey, JSON.stringify(QZ.draft)); qzFillMarks(); });
        wrap.appendChild(row);
      });
    });
    QZ.fillSig = '';
    qzFillUI();
  }
  /* 段階に合わせて、説明・入力欄・下のボタン・⭕❌・正解の表示を整える（スライドの絵は描き直さない） */
  function qzFillUI() {
    var ph = qzFillPhase(), btns = qzEl('qzFillBtns'), noteEl = qzEl('qzFillNote');
    if (!btns) return;
    var r = QZ.fillRes, graded = qzFillGraded();
    if (ph === 'done' && !QZ.practice) {
      // 解答を終了したあとは、最後に出した答えを入れておく（直せない）
      var fa = (QZ.fillSub && QZ.fillSub.a) || {}, dkey = 'sa-fill-' + QZ.qid + '-' + S.uid, ch = false;
      document.querySelectorAll('.qz-in').forEach(function (row) {
        var n = row.getAttribute('data-n'), v = fa[n] != null ? String(fa[n]) : '';
        if (String(QZ.draft[n] || '') !== v) { QZ.draft[n] = v; ch = true; }
        var inp = row.querySelector('input');
        if (inp.value !== v) inp.value = v;
      });
      if (ch) store(dkey, JSON.stringify(QZ.draft));
    }
    document.querySelectorAll('.qz-in input').forEach(function (inp) { inp.disabled = ph === 'closed' || ph === 'done'; });
    var txt;
    if (ph === 'closed') txt = '締め切りました。正解を確かめましょう。';
    else if (ph === 'done') {
      if (QZ.practice) txt = '解答を終了しました。間違えた問題には正解を表示しています。「もう一度練習する」で初めからやり直せます。';
      else if (!graded) txt = '解答を終了しました。採点と正解が届くのを待っています…';
      else if (r && r.done) txt = '解答を終了しました。間違えた問題には正解を表示しています。';
      else txt = '解答を終了しました。正解は、発表者が締め切ったあとに表示されます。';
    } else if (QZ.practice) txt = '練習です。番号の語句を入力して「答え合わせ」を押してください。「正解を見る」で正解も確かめられます。' + (ph === 'sent' ? '直して「出し直す」か、「解答を終了」で間違えた問題の正解を見ましょう。' : '');
    else if (ph === 'sent') txt = '提出しました。間違えたところを直して「出し直す」ことができます。「解答を終了」を押すと、間違えた問題の正解が表示されます（そのあとは直せません）。';
    else txt = '';   // はじめの説明は出さない
    if (noteEl) { noteEl.textContent = txt; noteEl.hidden = !txt; }
    // 下のボタン（同じ内容なら作り直さない）
    var sig = ph + '|' + (QZ.practice ? 'p' : '') + '|' + (QZ.showAns ? 'a' : '') + '|' + (QZ.fillBusy ? 'b' : '');
    if (QZ.fillSig !== sig) {
      QZ.fillSig = sig;
      btns.innerHTML = '';
      var list = [];
      if (ph === 'closed') list.push(['スライドにもどる', 'back', qzExit]);
      else if (ph === 'done') {
        if (QZ.practice) list.push(['もう一度練習する', 'ghost', qzFillAgain, 'qzFillAgain']);
        list.push(['スライドにもどる', 'back', qzExit, 'qzFillBack']);
      } else {
        if (QZ.practice) list.push([QZ.showAns ? '正解を隠す' : '正解を見る', 'ghost', function () { QZ.showAns = !QZ.showAns; qzFillUI(); }, 'qzShowAns']);
        if (ph === 'open') list.push([QZ.practice ? '答え合わせ' : '提出する', '', function () { qzFillSend(false); }, 'qzFillSend']);
        else {
          list.push(['出し直す', '', function () { qzFillSend(false); }, 'qzFillSend']);
          list.push(['解答を終了', 'end', function () { qzFillSend(true); }, 'qzFillEnd']);
        }
      }
      list.forEach(function (x) {
        var b = document.createElement('button');
        b.type = 'button'; b.textContent = x[0];
        if (x[1]) b.className = x[1];
        if (x[3]) b.id = x[3];
        b.disabled = !!QZ.fillBusy && x[1] !== 'back';
        b.addEventListener('click', x[2]);
        btns.appendChild(b);
      });
      var bar = qzEl('qzFillBar');
      if (bar) bar.classList.toggle('multi', list.length >= 2);
    }
    qzFillMarks();
  }
  function qzFillAnswers() {
    var f = (QZ.data || {}).fill || {}, a = {};
    toArr(f.nums).forEach(function (n) { var v = String(QZ.draft[n] || '').trim(); if (v) a[n] = v.slice(0, 40); });
    return a;
  }
  /* 「提出する」「出し直す」（end＝false）と「解答を終了」（end＝true） */
  function qzFillSend(end) {
    var a = qzFillAnswers(), qid = QZ.qid;
    if (QZ.practice) {
      // 練習：スマホの中で答え合わせ（表記ゆれ：全角半角・空白・大文字小文字・中点・漢数字とアラビア数字は区別しない。授業中の採点と同じ）
      var nm = SA.normAnswer;
      var ok = {}, sc = 0, n = 0, ans = QZ.data.answers || {};
      Object.keys(ans).forEach(function (k) { if (ans[k] == null) return; n++; ok[k] = nm(a[k]) !== '' && nm(a[k]) === nm(ans[k]); if (ok[k]) sc++; });
      QZ.fillRes = { score: sc, n: n, ok: ok, t: Date.now() };
      QZ.pAt = a; QZ.pSent = true;
      if (end) { QZ.pDone = true; QZ.showAns = false; }
      var pb = load('sa-pbest-' + QZ.qid);
      if (pb === '' || sc > +pb) store('sa-pbest-' + QZ.qid, String(sc));
      qzFillUI(); SI.qzBarPractice();
      return;
    }
    if (!end && !Object.keys(a).length) { note('答えを1つ以上入力してください'); return; }
    if (end && !window.confirm('解答を終了しますか？\nいま入力している答えで提出し、このあとは直せなくなります。\n間違えた問題には正解が表示されます。')) return;
    var v = { t: S.F.D.serverTimestamp() };
    if (Object.keys(a).length) v.a = a;
    if (end) v.done = true;
    QZ.fillBusy = true; qzFillUI();
    S.F.D.set(ref('fa/' + qid + '/' + S.uid), v).then(function () {
      if (QZ.qid !== qid) return;
      QZ.fillBusy = false; qzFillUI();
      note(end ? '解答を終了しました。採点を待っています…' : '提出しました。採点を待っています…');
    }).catch(function () {
      if (QZ.qid !== qid) return;
      QZ.fillBusy = false; qzFillUI();
      note(!qzOpen() ? '締め切られました' : end ? '解答を終了できませんでした' : '提出できませんでした');
    });
  }
  /* 練習：初めからやり直す */
  function qzFillAgain() {
    QZ.pSent = false; QZ.pDone = false; QZ.pAt = null; QZ.fillRes = null; QZ.showAns = false; QZ.lastFillT = null;
    QZ.draft = {};
    store('sa-fill-' + QZ.qid + '-' + S.uid, null);
    document.querySelectorAll('.qz-in input').forEach(function (inp) { inp.value = ''; });
    qzFillUI();
    var m = qzMain(); if (m) m.scrollTop = 0;
  }
  function qzFillCount() {
    var f = (QZ.data || {}).fill || {}, nums = toArr(f.nums), filled = 0;
    nums.forEach(function (n) { if (String(QZ.draft[n] || '').trim()) filled++; });
    var st = qzEl('qzFillStat');
    if (!st) return;
    var r = QZ.fillRes, ph = qzFillPhase(), graded = qzFillGraded();
    var head = graded ? '<b class="sc">' + r.score + ' / ' + r.n + ' 問正解</b>' : (!QZ.practice && QZ.fillSub && ph !== 'closed' ? '<b class="sc wait">採点中…</b>' : '');
    st.innerHTML = head + '<span>入力 ' + filled + ' / ' + nums.length + '</span>';
  }
  function qzFillMarks() {
    var r = QZ.fillRes, pub = (QZ.data || {}).answers || null, ph = qzFillPhase(), base = qzFillBase();
    var ok = (r && r.ok) || {}, c = (r && r.c) || {};
    document.querySelectorAll('.qz-in').forEach(function (row) {
      var n = row.getAttribute('data-n'), mk = row.querySelector('.mk'), an = row.querySelector('.ans');
      row.classList.remove('ok', 'ng');
      mk.textContent = '';
      var marked = false;
      if (base && ok[n] != null && row.querySelector('input').value.trim() === String(base[n] == null ? '' : base[n]).trim()) {
        marked = true;
        row.classList.add(ok[n] ? 'ok' : 'ng');
        mk.textContent = ok[n] ? '⭕' : '❌';
      }
      var srm = row.querySelector('.sa-srm');
      if (!srm) { srm = srSpan(''); srm.classList.add('sa-srm'); row.appendChild(srm); }
      srm.textContent = marked ? (ok[n] ? '正解' : '不正解') : '';
      var wrong = marked && !ok[n], show = null;
      if (QZ.practice) {
        if (pub && pub[n] != null && (QZ.showAns || (ph === 'done' && wrong))) show = pub[n];
      } else if (ph === 'closed') {
        if (pub && pub[n] != null) show = pub[n];
      } else if (ph === 'done' && wrong && c[n] != null) show = c[n];
      an.textContent = show != null ? '正解：' + show : '';
    });
    qzFillCount();
    if (r && qzFillGraded() && QZ.lastFillT !== r.t) { if (QZ.lastFillT != null || r.t) note(r.score + ' / ' + r.n + ' 問正解でした'); QZ.lastFillT = r.t; }
  }
  function qzRenderStatic(holder, p, deck, pg) {
    var slide = SA.upgradeProject({ design: p.design, bullets: p.bullets, meta: p.meta, options: p.options, anim: null, slides: [SA.clone(pg.slide)] }).slides[0];
    var proj = { design: p.design, bullets: p.bullets, meta: p.meta, options: p.options, anim: p.anim, slides: [slide] };
    var toc = toArr(deck.toc).map(function (it) { return { n: it.n, title: it.title, slideIndex: it.slideIndex === pg.o ? 0 : -1 }; });
    var ctx = { toc: toc, sectionOf: [pg.sec == null ? -1 : pg.sec], pageOf: [pg.page || 0], total: deck.total || 0, visible: [0], blankNums: pg.blankNums || {}, slideBlanks: [[]] };
    var keys = SI.needAssets(slide), amap = {};
    Object.keys(S.assets).forEach(function (k) { amap[k] = S.assets[k]; });
    keys.forEach(function (k) {
      amap['asset:' + k] = SI.BLANK_IMG;
      // 表示の場所ごとに知らせ先を1つにし、届いたときは最後に表示した内容で1回だけ描き直す
      holder._qzArgs = [p, deck, pg];
      if (!holder._qzAsset) holder._qzAsset = function () {
        if (holder._qzT) return;
        holder._qzT = setTimeout(function () { holder._qzT = null; if (document.body.contains(holder) && holder._qzArgs) qzRenderStatic.apply(null, [holder].concat(holder._qzArgs)); }, 40);
      };
      SI.watchAsset(k, holder._qzAsset);
    });
    var dom = SA.render.slide(proj, 0, { mode: 'present', ctx: ctx, state: { focus: null, revealed: {}, all: true }, assetMap: amap, liveVideo: false, videoLink: true });
    // 記述の解答画面のスライド：穴埋めは答えを開いた状態で出す
    var rev = {}, rans = {};
    if (pg.rev) dom.querySelectorAll('.sa-blank,.sa-boxblank').forEach(function (b) { var bid = b.getAttribute('data-bid'); b.classList.add('sa-rev'); rev[bid] = true; rans[bid] = b.textContent; });
    SI.a11ySlide(dom, { revealed: rev }, rans);
    holder.innerHTML = '';
    holder.appendChild(dom);
    var fitIt = function () { var w = holder.clientWidth || 320, s = w / SA.W; holder.style.height = SA.H * s + 'px'; holder._zBase = s; SI.zoomApply(holder); };
    fitIt();
    setTimeout(fitIt, 50);
  }

  /* ---------- 記述 ---------- */
  // 自分の回答を送信すると、みんなの回答（提出済みのもの）が見られる。新しい回答はその場で増える
  /* ---------- 投票 ---------- */
  function qzVoteChoices(v, n, multi) {
    var out = [];
    String((v && v.c) || '').split(',').forEach(function (x) { var i = parseInt(x, 10); if (i >= 0 && i < n && out.indexOf(i) < 0) out.push(i); });
    out.sort(function (a, b) { return a - b; });
    return multi ? out : out.slice(0, 1);
  }
  function qzVote() {
    var d = QZ.data, m = qzMain(), open = qzOpen(), items = toArr(d.items).map(function (x) { return String(x == null ? '' : x); }), multi = !!d.multi;
    var mine = qzVoteChoices(QZ.myVote, items.length, multi);
    if (QZ.voteSel == null || !open) QZ.voteSel = mine.slice();
    var sig = [open ? 'o' : 'c', JSON.stringify(mine), JSON.stringify(QZ.voteSel), QZ.voteBusy ? 'b' : '', JSON.stringify(d.tally || null), items.length].join('|');
    if (QZ.view === 'vote' && QZ.voteSig === sig) return;
    QZ.view = 'vote'; QZ.voteSig = sig;
    var tally = !open && d.tally ? d.tally : null, counts = tally ? toArr(tally.counts) : [], voters = tally ? tally.n || 0 : 0;
    m.innerHTML = '<div class="qz-vote"><div class="qz-prompt" id="qzVPrompt"></div><div class="qz-vhow" id="qzVHow"></div><div class="qz-vlist" id="qzVList"></div><div class="qz-vbar" id="qzVBar"></div><div class="qz-note" id="qzVMsg"></div></div>';
    qzEl('qzVPrompt').textContent = d.prompt || '';
    qzEl('qzVHow').textContent = !open ? '締め切りました' : multi ? 'あてはまるものを、いくつでも選んでください' : '1つ選んでください';
    var list = qzEl('qzVList');
    items.forEach(function (x, i) {
      var b = document.createElement('button');
      var on = QZ.voteSel.indexOf(i) >= 0, mineOn = mine.indexOf(i) >= 0;
      b.type = 'button';
      b.className = 'qz-vopt' + (on ? ' on' : '') + (multi ? ' multi' : '') + (tally ? ' result' : '') + (!open && mineOn ? ' mine' : '');
      b.disabled = !open || QZ.voteBusy;
      b.innerHTML = '<span class="mk"></span><span class="tx"></span>' + (tally ? '<span class="rs"><i></i><b></b></span>' : '');
      b.querySelector('.mk').textContent = multi ? (on ? '☑' : '☐') : (on ? '●' : '○');
      b.querySelector('.mk').setAttribute('aria-hidden', 'true');
      if (open) b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.querySelector('.tx').textContent = x;
      if (tally) {
        var c = counts[i] || 0, pct = voters ? Math.round(c / voters * 100) : 0;
        b.querySelector('.rs i').style.width = pct + '%';
        b.querySelector('.rs b').textContent = c + '人（' + pct + '%）';
      }
      b.addEventListener('click', function () {
        if (!qzOpen()) return;
        var at = QZ.voteSel.indexOf(i);
        if (multi) { if (at >= 0) QZ.voteSel.splice(at, 1); else QZ.voteSel.push(i); }
        else QZ.voteSel = [i];
        QZ.voteSel.sort(function (a, b2) { return a - b2; });
        qzVote();
      });
      list.appendChild(b);
    });
    var bar = qzEl('qzVBar'), msg = qzEl('qzVMsg');
    if (open) {
      var same = JSON.stringify(QZ.voteSel) === JSON.stringify(mine);
      var send = document.createElement('button');
      send.type = 'button'; send.id = 'qzVoteSend';
      send.textContent = QZ.voteBusy ? '送っています…' : mine.length ? (same ? '投票しました ✓' : '選び直して投票する') : '投票する';
      send.disabled = QZ.voteBusy || !QZ.voteSel.length || (mine.length > 0 && same);
      send.addEventListener('click', qzVoteSend);
      bar.appendChild(send);
      msg.textContent = mine.length ? '投票しました。締め切るまでは選び直せます。' : (QZ.voteSel.length ? '「投票する」を押すと送られます。' : '');
    } else {
      msg.textContent = tally ? '結果：投票した人 ' + voters + '人' + (multi ? '（いくつでも選べる投票なので、割合の合計は100%をこえることがあります）' : '') + (mine.length ? '。あなたが選んだものに印を付けています。' : '') : (mine.length ? 'あなたが選んだものに印を付けています。結果はスクリーンで見てください。' : '締め切りました。');
    }
  }
  function qzVoteSend() {
    var qid = QZ.qid, sel = (QZ.voteSel || []).slice();
    if (!sel.length || !qzOpen()) return;
    QZ.voteBusy = true; qzVote();
    S.F.D.set(ref('vo/' + qid + '/' + S.uid), { c: sel.join(','), t: S.F.D.serverTimestamp() }).then(function () {
      if (QZ.qid !== qid) return;
      QZ.voteBusy = false;
      store('sa-voted-' + qid + '-' + S.uid, '1');
      note('投票しました');
      qzVote();
    }).catch(function () {
      if (QZ.qid !== qid) return;
      QZ.voteBusy = false; qzVote();
      note(qzOpen() ? '投票できませんでした。もう一度押してください' : '締め切られました');
    });
  }
  function qzEssay() {
    var d = QZ.data, m = qzMain(), open = qzOpen();
    if (QZ.view === 'essay' && QZ.essayState === (open ? 'open' : 'closed')) { qzEssayTabs(); return; }
    QZ.view = 'essay'; QZ.essayState = open ? 'open' : 'closed';
    if (QZ.essayTab !== 'all') QZ.essayTab = 'mine';
    var max = d.maxLen || 400, dkey = 'sa-essay-' + QZ.qid + '-' + S.uid;
    m.innerHTML = '<div class="qz-essay"><div class="qz-prompt" id="qzPrompt"></div><div class="qz-eslides" id="qzESlides"></div>' +
      '<div class="qz-etabs" id="qzETabs"><button type="button" data-t="mine">自分の回答</button><button type="button" data-t="all" id="qzEAll">みんなの回答</button></div>' +
      '<div id="qzEMine"><textarea id="qzEssayTx" maxlength="' + max + '" placeholder="ここに書いてください" aria-label="あなたの回答"></textarea>' +
      '<div class="qz-essaybar"><span id="qzEssayCnt"></span>' + (open ? '<button id="qzEssaySend" type="button">送信する</button>' : '') + '</div>' +
      '<div class="qz-note" id="qzEssayMsg">' + (open ? '送信すると、みんなの回答が見られるようになります。<br>締め切りまで何度でも書き直せます。' : '締め切りました。') + '</div>' +
      '<button type="button" class="qz-eview" id="qzEView" style="display:none">他の回答を見る</button></div>' +
      '<div id="qzEOthers" style="display:none"><div class="qz-ecount" id="qzECount"></div><div class="qz-elist" id="qzEList"></div></div></div>';
    qzEl('qzPrompt').textContent = d.prompt || '';
    qzEssaySlides(d);
    var tx = qzEl('qzEssayTx');
    tx.value = load(dkey);
    tx.disabled = !open;
    var cnt = function () { qzEl('qzEssayCnt').textContent = tx.value.length + ' / ' + max + '字'; };
    noPaste(tx);
    tx.addEventListener('input', function () { store(dkey, tx.value); cnt(); });
    cnt();
    qzEl('qzETabs').addEventListener('click', function (e) {
      var t = e.target.closest('button');
      if (!t || t.disabled) return;
      QZ.essayTab = t.getAttribute('data-t');
      qzEssayTabs();
    });
    qzEl('qzEView').addEventListener('click', function () { QZ.essayTab = 'all'; qzEssayTabs(); });
    var b = qzEl('qzEssaySend');
    if (b) b.addEventListener('click', function () {
      var v = tx.value.trim();
      if (!v) { note('何か書いてから送信してください'); return; }
      b.disabled = true;
      var rec = { text: v.slice(0, max), t: S.F.D.serverTimestamp() };
      if (d.showNames && S.me && S.me.nick) rec.nick = S.me.nick;
      S.F.D.set(ref('es/' + QZ.qid + '/' + S.uid), rec).then(function () {
        b.disabled = false; b.textContent = '送り直す';
        qzEl('qzEssayMsg').textContent = '送信しました（' + SA.fmtTime(Date.now()).slice(0, 5) + '）。締め切りまで書き直せます。';
        qzEssayWatch();
      }).catch(function () { b.disabled = false; note(qzOpen() ? '送信できませんでした' : '締め切られました'); });
    });
    // 前に送信していれば、すぐにみんなの回答を見られるようにする
    if (QZ.essayQid !== QZ.qid) {
      QZ.essayQid = QZ.qid; QZ.essaySent = false; QZ.essays = null;
      S.F.D.get(ref('es/' + QZ.qid + '/' + S.uid)).then(function (sn) { if (sn.exists()) qzEssayWatch(); }).catch(function () { /* 無視 */ });
    }
    qzEssayTabs();
  }
  /* 記述の回答欄：貼り付け・ドラッグでの差し込みをさせない（AIの答えをそのまま貼り付けないように、自分で入力してもらう）
     ・Ctrl+V・右クリックや長押しの「貼り付け」・ドラッグ＆ドロップは止める
     ・スマホのキーボードのクリップボード（候補に出る、コピーした文）からの差し込みは「貼り付け」として届かないので、
       一度に30字以上ふえたら貼り付けとみなして元に戻す（ふつうの入力・変換・予測変換では、一度にこれほどはふえない） */
  var PASTE_MAX = 30;
  function noPaste(tx) {
    var pre = null, warned = 0;
    function warn() {
      var now = Date.now();
      if (now - warned > 1500) { warned = now; note('貼り付けはできません。自分で入力してください'); }
    }
    function block(e) { e.preventDefault(); warn(); }
    tx.addEventListener('paste', block);
    tx.addEventListener('drop', block);
    tx.addEventListener('dragover', function (e) { e.preventDefault(); });
    tx.addEventListener('beforeinput', function (e) {
      if (/^insertFrom(Paste|Drop|Yank)/.test(e.inputType || '')) { block(e); return; }
      pre = { v: tx.value, s: tx.selectionStart, e: tx.selectionEnd };
    });
    var last = tx.value;
    tx.addEventListener('input', function (e) {
      var t = e.inputType || '', base = pre || { v: last, s: last.length, e: last.length };
      pre = null;
      if (!/^(history|delete)/.test(t)) {
        // 一度にふえた字数（選んでいた文字を置きかえたときは、その分も足す）
        var grow = tx.value.length - base.v.length + (e.isComposing ? 0 : Math.max(0, (base.e || 0) - (base.s || 0)));
        if (grow >= PASTE_MAX) {
          e.stopImmediatePropagation();
          tx.value = base.v;
          try { tx.setSelectionRange(base.s, base.e); } catch (er) { /* 無視 */ }
          last = tx.value;
          warn();
          return;
        }
      }
      last = tx.value;
    });
  }
  /* 記述：発表者が選んだスライドを、問題文の下に出す（2本の指で拡大できる。穴埋めは答えを開いた状態） */
  function qzEssaySlides(d) {
    var box = qzEl('qzESlides'), es = d.essay || null, pages = es ? toArr(es.slides) : [];
    if (!box) return;
    box.innerHTML = '';
    if (!pages.length) { box.style.display = 'none'; return; }
    box.style.display = '';
    var deck = es.deck || {};
    var deckP = SA.upgradeProject({ design: SA.clone(deck.design || {}), bullets: SA.clone(deck.bullets || {}), meta: SA.clone(deck.meta || {}), options: SA.clone(deck.options || {}), anim: null, slides: [] });
    SA.render.applyBulletCss(deckP);
    pages.forEach(function (pg) {
      var wrap = document.createElement('div');
      wrap.className = 'qz-fslide qz-eslide';
      var holder = document.createElement('div');
      holder.className = 'qz-fimg';
      wrap.appendChild(holder);
      box.appendChild(wrap);
      SI.zoomable(holder, wrap);
      qzRenderStatic(holder, deckP, deck, pg);
    });
  }
  function qzEssayWatch() {
    QZ.essaySent = true;
    if (QZ.essayOff && QZ.essayOffQid === QZ.qid) { qzEssayTabs(); return; }
    if (QZ.essayOff) QZ.essayOff();
    QZ.essayOffQid = QZ.qid;
    var qid = QZ.qid;
    QZ.essayOff = S.F.D.onValue(ref('es/' + qid), function (sn) {
      if (QZ.qid !== qid) return;
      QZ.essays = sn.val() || {};
      qzEssayList();
    }, function () { /* まだ読めない（送信直後など） */ });
    QZ.unsub.push(function () { if (QZ.essayOff) { QZ.essayOff(); QZ.essayOff = null; } });
    if (!QZ.essayFirstShown) { QZ.essayFirstShown = true; }
    qzEssayTabs();
  }
  function qzEssayTabs() {
    var tabs = qzEl('qzETabs');
    if (!tabs) return;
    var sent = !!QZ.essaySent;
    if (!sent) QZ.essayTab = 'mine';
    tabs.style.display = sent ? '' : 'none';
    tabs.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-t') === QZ.essayTab); });
    qzEl('qzEMine').style.display = QZ.essayTab === 'mine' ? '' : 'none';
    qzEl('qzEOthers').style.display = QZ.essayTab === 'all' ? '' : 'none';
    qzEl('qzEView').style.display = sent && QZ.essayTab === 'mine' ? '' : 'none';
    qzEssayList();
  }
  function qzEssayList() {
    var es = QZ.essays || {}, uids = Object.keys(es).filter(function (u) { return es[u] && es[u].text; });
    var n = uids.length;
    var all = qzEl('qzEAll'), view = qzEl('qzEView');
    if (all) all.textContent = 'みんなの回答（' + n + '）';
    if (view) view.textContent = '他の回答を見る（' + n + '件）';
    var list = qzEl('qzEList'), cnt = qzEl('qzECount');
    if (!list) return;
    cnt.textContent = '提出された回答 ' + n + '件（新しい回答はここに自動で増えます）';
    uids.sort(function (a, b) { return (es[b].t || 0) - (es[a].t || 0); });
    var seen = QZ.essaySeen || (QZ.essaySeen = {});
    list.innerHTML = '';
    uids.forEach(function (u) {
      var e = es[u], card = document.createElement('div');
      var key = u + ':' + e.t;
      card.className = 'qz-ecard' + (u === S.uid ? ' mine' : '') + (seen[key] ? '' : ' new');
      seen[key] = true;
      var who = u === S.uid ? 'あなた' : (QZ.data && QZ.data.showNames && e.nick ? e.nick : '');
      card.innerHTML = '<div class="tx"></div><div class="ft"><span class="nm"></span><span class="tm"></span></div>';
      card.querySelector('.tx').textContent = e.text;
      card.querySelector('.nm').textContent = who;
      card.querySelector('.tm').textContent = e.t ? SA.fmtTime(e.t).slice(0, 5) : '';
      list.appendChild(card);
    });
  }

  /* ほかのファイルから使うもの */
  SI.QZ = QZ;
  SI.QZ_ICON = QZ_ICON;
  SI.qzEl = qzEl;
  SI.qzShow = qzShow;
  SI.qzStop = qzStop;
  SI.onQuizList = onQuizList;
  SI.QZ_KIND = QZ_KIND;
  SI.qzBar = qzBar;
  SI.qzStopGame = qzStopGame;
  SI.qzExit = qzExit;
  SI.qzSelect = qzSelect;
  SI.qzRender = qzRender;
})();
