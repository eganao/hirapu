/* 授業用スライドアプリ：受講生ページ（スマホで開くページ）
   （1）このファイル：入室・授業の画面・復習・スライドの表示と拡大・チャット・リアクション
   （2）クイズ・問題演習 → student-quiz.js（組み立てるときに、この順に1つにまとめる） */
(function () {
  'use strict';
  var SA = window.SA;
  var VERSION = SA.STUDENT_VERSION;   // 版は core.js で決める（発表者のアプリと同じ値）
  // 発表者のアプリが「アップロードされている受講生ページの版」を確かめるとき（見えない枠の中で、?vercheck=1 をつけて開かれる）：
  // 版だけを知らせて、ほかのこと（Firebase へのつなぎなど）はしない
  if (/[?&]vercheck=1(&|$)/.test(location.search) && window.parent !== window) {
    try { window.parent.postMessage({ type: 'sa-student-version', version: VERSION }, '*'); } catch (e) { /* 無視 */ }
    return;
  }
  /* 受講生ページは、役割ごとにファイルを分けている（student.js・student-quiz.js。組み立てるときに1つにまとめる）。
     ファイルどうしで使い合うものは SI に入れる（版を確かめるだけのとき（上）は作らないので、ほかのファイルも何もしない） */
  var SI = SA.studentParts = {};
  var BLANK_IMG = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var S = {
    F: null, room: '', uid: '', me: null, info: null, deck: null, proj: null, live: null, seen: {},
    view: -1, follow: true, pages: {}, pageSub: null, dom: null, renderedKey: '',
    assets: {}, loading: {}, likes: {}, lastSend: 0, unsub: [], slideUnsub: [], slidesOn: true, hinted: false
  };
  function $(id) { return document.getElementById(id); }
  function show(id) {
    ['vLoad', 'vRoom', 'vJoin', 'vMain', 'vEnd'].forEach(function (v) { $(v).classList.toggle('on', v === id); });
    if (id === 'vMain') setTimeout(fit, 0);
  }
  function err(id, msg) { var e = $(id); e.textContent = msg || ''; e.style.display = msg ? 'block' : 'none'; }
  function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* 無視 */ } }
  function load(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function ref(path) { return S.F.D.ref(S.F.db, 'rooms/' + S.room + (path ? '/' + path : '')); }
  function toHalf(s) { return String(s || '').replace(/[！-～]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/[\s　]/g, ''); }

  /* ---------- 画面の読み上げ（VoiceOver・TalkBack などのスクリーンリーダー）向け ---------- */
  var srT = null;
  /* 読み上げで知らせる（画面には出さない） */
  function announce(msg) {
    var el = $('srLive');
    if (!el || !msg) return;
    el.textContent = '';
    clearTimeout(srT);
    srT = setTimeout(function () { el.textContent = msg; }, 80);
  }
  function srSpan(text) { var e = document.createElement('span'); e.className = 'sr-only'; e.textContent = text; return e; }
  /* スライドを読み上げやすくする：見出しは見出しとして読む、目次や飾りは読まない、穴埋めは「（空欄①）」と読む */
  function a11ySlide(dom, st, ans) {
    if (!dom) return;
    dom.querySelectorAll('.sa-toc,.sa-side-label,.sa-progress,.qc-bg,.qc-icon,.sa-cover-line,.sa-cover-band').forEach(function (e) { e.setAttribute('aria-hidden', 'true'); });
    dom.querySelectorAll('.sa-heading,.sa-sec,.sa-cover-title,.qc-title').forEach(function (e) {
      if (!(e.textContent || '').trim()) return;
      e.setAttribute('role', 'heading'); e.setAttribute('aria-level', '2');
    });
    a11yBlanks(dom, st, ans);
  }
  /* 穴埋め：閉じているときは「（空欄①）」、開いたら「（①：答え）」と読む（画面の ＿＿ や枠の番号は読まない） */
  function a11yBlanks(dom, st, ans) {
    if (!dom) return;
    var rev = (st && st.revealed) || {};
    ans = ans || {};
    dom.querySelectorAll('.sa-blank').forEach(function (b) {
      var bid = b.getAttribute('data-bid'), n = b.getAttribute('data-num') || '';
      var open = !!rev[bid] && typeof ans[bid] === 'string';
      var txt = open ? '（' + n + '：' + ans[bid] + '）' : '（空欄' + n + '）';
      b.setAttribute('aria-hidden', 'true');
      var sr = b.nextSibling;
      if (!(sr && sr.nodeType === 1 && sr.classList.contains('sa-srb'))) { sr = srSpan(''); sr.classList.add('sa-srb'); b.parentNode.insertBefore(sr, b.nextSibling); }
      if (sr.textContent !== txt) sr.textContent = txt;
    });
    dom.querySelectorAll('.sa-boxblank').forEach(function (b) {
      var lab = b.querySelector('.sa-boxblank-num');
      if (rev[b.getAttribute('data-bid')]) { b.setAttribute('aria-hidden', 'true'); b.removeAttribute('role'); b.removeAttribute('aria-label'); }
      else { b.removeAttribute('aria-hidden'); b.setAttribute('role', 'img'); b.setAttribute('aria-label', '図の空欄' + (lab ? lab.textContent : '')); }
    });
  }
  /* スライドが変わったら読み上げで知らせる（はじめて表示したとき・クイズの画面を開いているときは知らせない） */
  function a11yNewSlide(pg, dom, st) {
    var k = S.view + '|' + (pg.page || 0);
    S.srRev = {};
    Object.keys((st && st.revealed) || {}).forEach(function (b) { S.srRev[b] = true; });
    if (S.srKey === k) return;
    var first = S.srKey == null;
    S.srKey = k;
    if (first || document.body.classList.contains('qz-on')) return;
    var hd = dom.querySelector('[role="heading"]');
    announce('スライド ' + (pg.page || '') + (S.deck && S.deck.total ? '（全' + S.deck.total + '枚）' : '') + (hd ? '：' + hd.textContent.trim() : ''));
  }
  /* 発表者が穴埋めを開いたら、その答えを読み上げで知らせる */
  function a11yReveal(st, ans) {
    var rev = (st && st.revealed) || {}, said = [];
    S.srRev = S.srRev || {};
    Object.keys(rev).forEach(function (b) {
      if (S.srRev[b]) return;
      S.srRev[b] = true;
      if (typeof (ans || {})[b] !== 'string') return;
      var el = S.dom && S.dom.querySelector('.sa-blank[data-bid="' + b + '"]');
      var t = (el ? el.getAttribute('data-num') || '' : '') + '：' + ans[b];
      if (said.indexOf(t) < 0) said.push(t);
    });
    if (said.length && !document.body.classList.contains('qz-on')) announce('穴埋めが開きました。' + said.join('、'));
  }
  /* 4択クイズを時間制限なしで解く設定（参加の画面のチェック。この端末に覚える） */
  /* 4択クイズを時間制限なしで答えるか（クイズのスタートボタンの下のチェック。スマホに覚えておく）
     ・前は参加の画面で選んでいたが、まちがえて入れる人がいたので、クイズを始めるところで選ぶようにした（覚えておく名前も変え、前の選択は使わない） */
  function nlPref() { return load('sa-nl2') === '1'; }
  function nlCheck(onChange) {
    var lb = document.createElement('label'), cb = document.createElement('input'), tx = document.createElement('span');
    lb.className = 'qz-nlchk';
    cb.type = 'checkbox'; cb.checked = nlPref();
    tx.textContent = '時間制限なしで答える（※ランキングには入りません）';
    cb.addEventListener('change', function () {
      store('sa-nl2', cb.checked ? '1' : null);
      document.querySelectorAll('.qz-nlchk input').forEach(function (x) { if (x !== cb) x.checked = cb.checked; });
      if (onChange) onChange(cb.checked);
    });
    lb.appendChild(cb); lb.appendChild(tx);
    return lb;
  }

  /* ---------- 始める ---------- */
  /* 混み合っているときなどのメッセージ */
  var BUSY_MSG = '参加の受け付けが混み合っています（同じWi-Fiから短い時間にたくさんの人が参加すると、こうなることがあります）。\nWi-Fiをオフにしてモバイルデータ通信で開き直すか、少し待ってください。自動でもう一度試します。';
  var NET_MSG = 'サーバーにつながりません。電波の弱いところにいるか、同時に使っている人が多くて混み合っている可能性があります。\n電波のよいところに移るか、Wi-Fiとモバイルデータ通信を切り替えてみてください。つながると自動で続きます。';
  function start(retry) {
    var m = location.search.match(/[?&]r=(\d{4})/);
    S.room = m ? m[1] : '';
    $('loadSpin').style.display = '';
    if (!retry) $('loadMsg').textContent = '接続しています…';
    SA.fbLoad().then(function (F) {
      S.F = F;
      watchConnection(F);
      if (F.auth.currentUser) return { user: F.auth.currentUser };
      return F.AU.signInAnonymously(F.auth);
    }).then(function (r) {
      S.uid = r.user.uid;
      if (S.room) openRoom(S.room); else { $('inRoom').value = ''; show('vRoom'); }
    }).catch(function (e) {
      var code = e.code || e.message || '';
      var busy = /too-many-requests|quota/i.test(code), net = /network/i.test(code);
      var wait = busy ? 60 : 20;
      $('loadSpin').style.display = 'none';
      var msg = busy ? BUSY_MSG : net ? NET_MSG : '接続できませんでした。電波のよいところで、ページを読み込み直してください。';
      // 少し待ってから自動でもう一度試す
      var left = wait;
      var tick = function () {
        $('loadMsg').textContent = msg + '\n（' + left + '秒後にもう一度試します）\n［' + code + '］';
        if (left-- <= 0) { clearInterval(tm); start(true); }
      };
      var tm = setInterval(tick, 1000);
      tick();
    });
  }
  /* つながっているかを見張り、しばらくつながらないときは知らせる（同時接続の上限に達したときなど） */
  function watchConnection(F) {
    if (S.connWatch) return;
    S.connWatch = true;
    var timer = null, banner = $('netBanner');
    F.D.onValue(F.D.ref(F.db, '.info/connected'), function (s) {
      clearTimeout(timer);
      if (s.val() === true) { banner.classList.remove('on'); S.connected = true; return; }
      S.connected = false;
      timer = setTimeout(function () { banner.textContent = NET_MSG; banner.classList.add('on'); }, S.everConnected ? 8000 : 10000);
    });
    F.D.onValue(F.D.ref(F.db, '.info/connected'), function (s) { if (s.val() === true) S.everConnected = true; });
  }

  /* 授業を見分ける印：授業の固有の番号（rid）。以前の版の授業は、部屋を作った時刻。
     部屋番号は、授業を削除したあとに別の授業で使い回されることがあるので、開いたときの授業と同じかをこれで確かめる */
  function identOf(i) { return i ? (i.rid || (i.createdAt ? 'c' + i.createdAt : '')) : ''; }
  function sameClass(i) { return !!i && (!S.ident || identOf(i) === S.ident); }
  function endCard(t, p) {
    var card = document.querySelector('#vEnd .card');
    if (card) { card.querySelector('h1').textContent = t; card.querySelector('p').textContent = p; }
  }
  /* 開いていた授業の記録が削除され、同じ部屋番号で別の授業が始まった・公開された：その授業には自動で移らない */
  function replaced() {
    if (S.revWatch) { var w = S.revWatch; S.revWatch = null; try { w(); } catch (e) { /* 無視 */ } }
    if (S.revOff) { var o = S.revOff; S.revOff = null; try { o(); } catch (e) { /* 無視 */ } }
    if (S.review) { SI.qzStopGame(); SI.qzSelect(''); SI.QZ.practice = false; S.practice = {}; S.review = false; S.pracSeq = (S.pracSeq || 0) + 1; document.body.classList.remove('review'); }
    stopAll();
    endCard('この報告の記録は削除されました', 'この部屋番号は、いまは別の報告に使われています。そのチャットルームに参加するときは、QRコードやURLから開き直してください。');
    show('vEnd');
  }
  /* 入室で入れてもらうもの（以前の版の部屋は、学籍番号とニックネーム）。label：番号の名前（部屋で決める。ふつうは「学籍番号」） */
  function asks(i) {
    i = i || S.info || {};
    var lab = String(i.sidLabel || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12) || '学籍番号';
    return { sid: i.askSid !== false, nick: i.askNick !== false, pw: !!i.askPw, label: lab };
  }
  /* 参加の画面：部屋の設定に合わせて、入れる欄を出す（changing：ニックネームなどの変更のとき。パスワードは聞かない） */
  function joinForm(info, changing) {
    var a = asks(info);
    $('fSid').style.display = a.sid ? '' : 'none';
    $('fNick').style.display = a.nick ? '' : 'none';
    $('fPw').style.display = a.pw && !changing ? '' : 'none';
    $('inPw').value = '';
    $('lbSid').textContent = a.label;
    var note = a.sid && a.nick ? a.label + 'はホストだけが確認できます。ほかの参加者やスクリーンには、ニックネームだけが表示されます。'
      : a.sid ? a.label + 'はホストだけが確認できます。'
      : a.nick ? 'ほかの参加者やスクリーンには、ニックネームが表示されることがあります。'
      : a.pw ? '' : '「参加する」を押すと、チャットルームに参加できます。';
    $('joinNote').textContent = note;
    $('joinNote').style.display = note ? '' : 'none';
  }
  /* パスワードのある部屋の復習は、授業に参加した人だけが見られる（ルールで、参加していない人はスライドを読めない） */
  function reviewOrEnd(info) {
    if (!asks(info).pw || S.me) { enterReview(info); return; }
    S.F.D.get(ref('members/' + S.uid)).then(function (ms) {
      if (ms.exists()) { S.me = ms.val(); enterReview(info); return; }
      stopAll();
      endCard('報告は終わりました', 'この報告の復習は、チャットルームに参加した人だけが見られます。');
      show('vEnd');
    }).catch(function () { onEnded(); });
  }
  function openRoom(code) {
    S.room = code;
    err('errRoom', '');
    show('vLoad');
    S.F.D.get(ref('info')).then(function (s) {
      var info = s.val();
      if (!info) { show('vRoom'); err('errRoom', '部屋番号 ' + code + ' の報告が見つかりません。番号を確かめてください。'); return; }
      S.ident = identOf(info);
      // 参加の登録には、この授業の印を入れる（ルールが、部屋の授業と同じときだけ登録を通す）
      S.idRid = info.rid || null; S.idCat = info.rid ? null : info.createdAt || null;
      if (!info.active) { if (info.review) reviewOrEnd(info); else onEnded(); return; }
      S.info = info;
      if (history.replaceState) history.replaceState(null, '', location.pathname + '?r=' + code + (/[?&]emu=1/.test(location.search) ? '&emu=1' : ''));
      return S.F.D.get(ref('members/' + S.uid)).then(function (ms) {
        if (ms.exists()) { S.me = ms.val(); enter(); return; }
        $('joinTitle').textContent = info.title || 'チャットルームに参加';
        // 部屋番号はもう決まっている（QRコードやURLから開いた）ことを見せて、学籍番号の欄に部屋番号を入れないようにする
        $('joinRoom').style.display = '';   // 参加の画面の説明は、学籍番号とニックネームの1文だけにする
        $('joinRoomNo').textContent = code;
        $('inSid').value = load('sa-sid');
        $('inNick').value = load('sa-nick');
        joinForm(info, false);
        show('vJoin');
        err('errJoin', info.joinOn === false ? 'いまは参加の受け付けをしていません。' : '');
      });
    }).catch(function (e) {
      var c = e.code || e.message || '';
      show('vRoom');
      err('errRoom', (/offline|network|unavailable/i.test(c) ? NET_MSG.replace('\n', ' ') : 'この報告を開けませんでした。') + '（' + c + '）');
    });
  }

  /* 参加する（学籍番号とニックネームを登録する）。
     ・通信が切れているときは、つながるのを待つ（そのあいだも画面に知らせる）。何度押しても、送るのは1回だけ
     ・登録が済んでいたのに返事が届かなかったとき（電波が弱い・アプリを切り替えたなど）は、登録を読み直してそのまま入る
       （登録の時刻は書き換えられないルールなので、もう一度送ると断られる。以前はここで「参加できませんでした」のままになった） */
  function join() {
    if (S.joining) return;
    var a = asks(), changing = !!S.me;
    var sid = a.sid ? toHalf($('inSid').value).toUpperCase() : '';
    var nick = a.nick ? $('inNick').value.trim().replace(/[\r\n]/g, '') : '';
    var pw = a.pw && !changing ? toHalf($('inPw').value).trim() : '';
    if (a.sid && !/^[A-Za-z0-9-]{3,16}$/.test(sid)) { err('errJoin', a.label + 'を正しく入れてください（半角の英数字3〜16文字。アルファベットも入れられます）。'); return; }
    if (a.sid && S.room && sid === S.room && !S.me) { err('errJoin', '「' + sid + '」は部屋番号です。' + a.label + 'を入れてください。'); return; }
    if (a.nick && !nick) { err('errJoin', 'ニックネームを入れてください。'); return; }
    if (a.nick && nick.length > 16) { err('errJoin', 'ニックネームは16文字までです。'); return; }
    if (a.pw && !changing && !pw) { err('errJoin', 'パスワードを入れてください。'); return; }
    S.joining = true;
    $('btnJoin').disabled = true;
    err('errJoin', '');
    var rec = { t: changing ? S.me.t : S.F.D.serverTimestamp() };
    if (a.sid) rec.sid = sid;
    if (a.nick) rec.nick = nick;
    if (pw) rec.pw = pw;   // ルールが、発表者の決めたパスワードと同じときだけ参加を通す
    // 参加フォームを開いたときの授業の印。そのあいだに部屋番号が別の授業で使われていたら、ルールで登録できない
    if (S.idRid) rec.rid = S.idRid; else if (S.idCat) rec.cat = S.idCat;
    // つながっていなければ、つなぎ直しを急がせて、待っていることを知らせる
    var waitT = null;
    var waitMsg = function () { joinStatus('サーバーにつながるのを待っています…（電波のよいところで、そのままお待ちください）'); nudge(); };
    if (S.connected === false) waitMsg();
    else waitT = setTimeout(waitMsg, 4000);
    var slowT = setTimeout(function () { joinStatus('時間がかかっています。このまま待つか、ページを読み込み直してください（登録が済んでいれば、読み込み直すとそのまま入れます）。'); nudge(); }, 15000);
    var finish = function () { clearTimeout(waitT); clearTimeout(slowT); S.joining = false; $('btnJoin').disabled = false; joinStatus(''); };
    S.F.D.set(ref('members/' + S.uid), rec).then(function () {
      finish();
      if (a.sid) store('sa-sid', sid);
      if (a.nick) store('sa-nick', nick);
      // 登録した内容（時刻はサーバーの時刻）は、このあと見張りで受け取る。ここでは待たずに入る
      var mine = { rid: rec.rid, cat: rec.cat };
      if (a.sid) mine.sid = sid;
      if (a.nick) mine.nick = nick;
      S.me = SA.merge(S.me || {}, mine);
      if (!changing) enter(); else { show('vMain'); updateMe(); }
    }).catch(function (e) {
      // 断られたとき：すでに登録が済んでいないか（返事が届かなかった前の送信）を読み直す
      var code = (e && (e.code || e.message)) || '';
      S.F.D.get(ref('members/' + S.uid)).then(function (ms) {
        var cur = ms.val();
        if (cur && cur.t && !changing) {
          finish();
          S.me = cur;
          if (cur.sid) store('sa-sid', cur.sid);
          if (cur.nick) store('sa-nick', cur.nick);
          enter();
          return;
        }
        finish();
        if (/permission/i.test(code)) {
          // 開いたときの授業がなくなっていないか確かめる（記録が削除され、同じ番号で別の授業になっている）
          return S.F.D.get(ref('info')).then(function (s) {
            var i = s.val();
            if (!i || !sameClass(i)) { if (i) replaced(); else { show('vRoom'); err('errRoom', 'この報告の記録は削除されました。部屋番号を確かめてください。'); } return; }
            if (!i.active) { onEnded(); return; }
            if (i.joinOn === false && !S.me) { err('errJoin', 'いまは参加の受け付けをしていません。'); return; }
            // パスワードのある部屋：パスワードが違うと、ルールで断られる
            if (asks(i).pw && !changing) { err('errJoin', 'パスワードが違います。報告者から聞いたパスワードを確かめて、もう一度入れてください。'); $('inPw').select(); return; }
            err('errJoin', '参加できませんでした。もう一度「' + $('btnJoin').textContent + '」を押してください。（' + code + '）');
          });
        }
        err('errJoin', (/network|offline|unavailable|disconnect/i.test(code) ? '通信が途切れたため、参加できませんでした。電波のよいところで、もう一度「' + $('btnJoin').textContent + '」を押してください。' : '参加できませんでした。もう一度「' + $('btnJoin').textContent + '」を押してください。') + '（' + code + '）');
      }, function () {
        finish();
        err('errJoin', '通信が途切れたため、参加できたか確かめられませんでした。電波のよいところで、ページを読み込み直してください。（' + code + '）');
      });
    });
  }
  function joinStatus(t) { var e = $('joinWait'); if (!e) return; e.textContent = t || ''; e.style.display = t ? 'block' : 'none'; }
  /* つなぎ直しを急がせる（スマホでほかのアプリから戻ってきたときなど、再接続を待たずにすぐつなぐ） */
  function nudge() {
    if (!S.F || S.connected !== false) return;
    try { S.F.D.goOffline(S.F.db); S.F.D.goOnline(S.F.db); } catch (e) { /* 無視 */ }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') setTimeout(nudge, 300); });

  /* ---------- 授業の画面 ---------- */
  function enter() {
    show('vMain');
    updateMe();
    var D = S.F.D;
    // 自分の登録（ニックネームの変更や、登録の時刻）を見張る
    S.unsub.push(D.onValue(ref('members/' + S.uid), function (s) { var v = s.val(); if (v) { S.me = v; updateMe(); } }));
    S.unsub.push(D.onValue(ref('info'), function (s) {
      var info = s.val();
      if (info && !sameClass(info)) { replaced(); return; }
      if (!info || !info.active) { onEnded(); return; }
      var namesChanged = !S.info || !!S.info.namesOn !== !!info.namesOn;
      var endingChanged = !!(S.info && S.info.ending) !== !!info.ending;
      S.info = info;
      // 発表者が授業を終えているところ：クイズの答えは受け付けないので、挑戦を止めて知らせる
      if (endingChanged) { SI.qzBar([]); if (SI.QZ.qid && !SI.QZ.practice) SI.qzRender(); }
      $('mTitle').textContent = info.title || '';
      document.title = (info.title || '報告') + '｜チャットルームに参加';
      $('reactBar').style.display = info.reactionsOn === false ? 'none' : '';
      var off = info.chatOn === false;
      $('inChat').disabled = off;
      $('inChat').placeholder = off ? 'いまはコメントを受け付けていません' : 'コメントを書く（140字まで）';
      document.body.classList.toggle('no-likes', info.likesOn === false);
      document.body.classList.toggle('no-names', !info.namesOn);
      if (namesChanged) repaintNames();
      updateNav();
    }));
    var q = D.query(ref('chat'), D.limitToLast(100));
    S.unsub.push(D.onChildAdded(q, function (s) { addMsg(s.key, s.val()); }));
    S.unsub.push(D.onChildRemoved(q, function (s) { var el = document.querySelector('[data-mid="' + s.key + '"]'); if (el) el.remove(); }));
    S.unsub.push(D.onValue(ref('likes'), function (s) { S.likes = s.val() || {}; updateLikes(); }));
    S.unsub.push(D.onValue(ref('quizList'), function (s) { SI.onQuizList(s.val()); }));
    setSlides(load('sa-slides-off') !== '1');
  }
  /* 授業が終わったとき：復習用に公開されたら、そのまま復習の画面にする */
  function onEnded() {
    stopAll();
    show('vEnd');
    if (S.revOff) return;
    S.revOff = S.F.D.onValue(ref('info'), function (s) {
      var i = s.val();
      if (i && !sameClass(i)) { replaced(); return; }
      if (i && !i.active && i.review) { var off = S.revOff; S.revOff = null; if (off) off(); reviewOrEnd(i); }
    });
  }
  /* ---------- 授業のあとの復習（スライドを自由に見返し、穴埋めや4択クイズに何度でも挑戦） ---------- */
  function enterReview(info) {
    S.review = true; S.info = info; S.follow = false; S.live = null; S.view = -1;
    document.body.classList.add('review');
    show('vMain');
    $('mTitle').textContent = (info.title || '') + '（復習）';
    document.title = (info.title || '報告') + '｜復習';
    $('revNote').innerHTML = '<b>報告のあとの復習ページです。</b><br>「戻る」「進む」でスライドを見返し、「答えを隠す」で穴埋めの答えを隠して確かめられます。下の問題には何度でも挑戦できます（練習なので、記録やランキングには入りません）。';
    setSlides(load('sa-slides-off') !== '1');
    // 練習問題の読み込みには番号を付け、いちばん新しい読み込みの結果だけを使う
    // （公開を止める前に始まった読み込みが、また公開されたあとの読み込みより遅れて届いても、古い問題に戻さない）
    var seq = S.pracSeq = (S.pracSeq || 0) + 1;
    S.F.D.get(ref('practice')).then(function (sn) { if (S.review && seq === S.pracSeq) { S.practice = sn.val() || {}; qzBarPractice(); } }).catch(function () { if (S.review && seq === S.pracSeq) { S.practice = {}; qzBarPractice(); } });
    // 発表者が復習の公開を止めた（または記録を消した）ら、練習のボタンと進めている練習を閉じる
    if (S.revWatch) S.revWatch();
    S.revWatch = S.F.D.onValue(ref('info'), function (sn) {
      var i = sn.val();
      if (!S.review) return;
      if (i && !sameClass(i)) { replaced(); return; }
      if (!i || !i.review) leaveReview();
    });
  }
  function leaveReview() {
    if (S.revWatch) { var w = S.revWatch; S.revWatch = null; try { w(); } catch (e) { /* 無視 */ } }
    SI.qzStopGame();
    SI.qzSelect('');
    SI.QZ.practice = false;
    S.practice = {};
    S.review = false;
    S.pracSeq = (S.pracSeq || 0) + 1;   // 読み込み中の練習問題は使わない
    stopAll();
    document.body.classList.remove('review');
    endCard('復習の公開は終わりました', '発表者が復習用の公開を止めました。また公開されたら、この画面のまま復習に戻ります。');
    show('vEnd');
    // また復習用に公開されたら、開き直さなくても復習の画面に戻る
    if (S.revOff) { try { S.revOff(); } catch (e) { /* 無視 */ } S.revOff = null; }
    S.revOff = S.F.D.onValue(ref('info'), function (sn) {
      var i = sn.val();
      // 同じ授業がまた公開されたときだけ戻る（記録が削除され、同じ部屋番号で別の授業が公開されても、そちらには移らない）
      if (i && !sameClass(i)) { replaced(); return; }
      if (i && !i.active && i.review) { var off = S.revOff; S.revOff = null; if (off) off(); reviewOrEnd(i); }
    });
  }
  function qzBarPractice() {
    var bar = SI.qzEl('qzBar'), P = S.practice || {};
    var keys = Object.keys(P).sort(function (a, b) { return (P[a].order || 0) - (P[b].order || 0); });
    bar.innerHTML = '';
    keys.forEach(function (k) {
      var it = P[k], b = document.createElement('button');
      b.type = 'button';
      b.className = 'qz-go kind-' + it.kind;
      var best = load('sa-pbest-' + k);
      b.innerHTML = '<span class="ic"></span><span class="tx"><b></b><small></small></span><span class="st">練習する ▶</span>';
      b.querySelector('.ic').textContent = SI.QZ_ICON[it.kind] || '❓';
      b.querySelector('b').textContent = it.title || '問題演習';
      b.querySelector('small').textContent = (SI.QZ_KIND[it.kind] || '問題演習') + '・' + (it.n || 0) + '問' + (best !== '' ? '・自己ベスト ' + best + (it.kind === 'fill' ? '問正解' : '点') : '');
      b.addEventListener('click', function () { qzLaunchPractice(k); });
      bar.appendChild(b);
    });
    bar.style.display = keys.length ? '' : 'none';
  }
  function qzLaunchPractice(qid) {
    if (!S.review || !S.practice || !S.practice[qid]) return;   // 復習の公開が止まっていたら始めない
    SI.qzSelect('');
    var d = S.practice[qid];
    if (!d) return;
    SI.QZ.practice = true; SI.QZ.qid = qid; SI.QZ.showAns = false;
    SI.QZ.data = SA.clone(d); SI.QZ.data.state = 'open';
    var pb = load('sa-pbest-' + qid);
    SI.QZ.best = pb !== '' ? +pb : null; SI.QZ.tries = +(load('sa-ptries-' + qid) || 0);
    SI.QZ.autoStart = false;   // 4択クイズも、はじめの画面（スタートと時間制限なしのチェック）から
    SI.QZ.fillRes = null;
    SI.qzShow(true);
    SI.qzRender();
  }
  function stopAll() {
    S.unsub.concat(S.slideUnsub).forEach(function (u) { try { u(); } catch (e) { /* 無視 */ } });
    S.unsub = []; S.slideUnsub = [];
    SI.qzStop(); document.body.classList.remove('qz-on'); SI.qzEl('qzBar').style.display = 'none';
    if (S.pageSub) { S.pageSub.off(); S.pageSub = null; }
  }
  function updateMe() {
    var a = asks(), me = S.me || {};
    // 学籍番号もニックネームも入れてもらわない部屋では、変更するものがないので出さない
    $('btnMe').style.display = a.sid || a.nick ? '' : 'none';
    var what = a.nick ? 'ニックネーム' : a.label, now = (a.nick ? me.nick : me.sid) || '';
    $('btnMe').textContent = '👤 ' + now;
    $('btnMe').title = what + 'の変更';
    $('btnMe').setAttribute('aria-label', what + 'の変更（いまの' + what + '：' + now + '）');
  }

  /* スライドを表示する／しない（しないときは、スライドのデータを受け取らないので通信量が減る） */
  function setSlides(on) {
    S.slidesOn = on;
    store('sa-slides-off', on ? null : '1');
    document.body.classList.toggle('slides-off', !on);
    $('btnSlides').textContent = on ? 'スライドを隠す' : 'スライドを表示';
    S.slideUnsub.forEach(function (u) { try { u(); } catch (e) { /* 無視 */ } });
    S.slideUnsub = [];
    if (S.pageSub) { S.pageSub.off(); S.pageSub = null; }
    if (!on) { $('slideBox').innerHTML = ''; S.dom = null; S.renderedKey = ''; return; }
    var D = S.F.D;
    S.slideUnsub.push(D.onValue(ref('deck'), function (s) {
      S.deck = s.val(); S.proj = null; S.renderedKey = '';
      if (S.review && S.deck && S.view < 0) { var v = toArr(S.deck.vis); if (v.length) { showIdx(+v[0]); return; } }
      render(); updateNav();
    }));
    if (S.review) { if (S.view >= 0) showIdx(S.view); return; }
    S.slideUnsub.push(D.onValue(ref('seen'), function (s) { S.seen = s.val() || {}; updateNav(); }));
    S.slideUnsub.push(D.onValue(ref('live'), function (s) {
      S.live = s.val();
      if (S.follow && S.live) showIdx(S.live.idx); else render();
      updateNav();
    }));
  }

  /* ---------- 自分でスライドを動かす ---------- */
  function navList() {
    var list = [];
    if ((S.review || (S.info && S.info.previewOn)) && S.deck && S.deck.vis) list = toArr(S.deck.vis).map(Number);
    else list = Object.keys(S.seen || {}).map(Number);
    if (S.live && list.indexOf(S.live.idx) < 0) list.push(S.live.idx);
    return list.sort(function (a, b) { return a - b; });
  }
  function step(dir) {
    var list = navList(), cur = S.view, to = null;
    for (var i = 0; i < list.length; i++) {
      if (dir > 0 && list[i] > cur) { to = list[i]; break; }
      if (dir < 0 && list[i] < cur) to = list[i];
    }
    if (to == null) return;
    S.follow = !!(S.live && to === S.live.idx);
    showIdx(to);
    // 同じ向きのとなりのスライドを先に読んでおく（続けて「戻る」「進む」を押したとき、待たずに表示できるように）
    var nb = null;
    for (i = 0; i < list.length; i++) {
      if (dir > 0 && list[i] > to) { nb = list[i]; break; }
      if (dir < 0 && list[i] < to) nb = list[i];
    }
    prefetchPage(nb);
  }
  function prefetchPage(idx) {
    if (idx == null || S.pages[idx] || (S.prefetching || (S.prefetching = {}))[idx]) return;
    if (S.live && S.live.idx === idx) return;
    S.prefetching[idx] = true;
    S.F.D.get(ref('pages/' + idx)).then(function (sn) {
      delete S.prefetching[idx];
      if (sn.val() && !S.pages[idx]) { S.pages[idx] = sn.val(); if (S.view === idx) render(); }
    }, function () { delete S.prefetching[idx]; });
  }
  function sync() {
    if (S.review) { S.hideAns = !S.hideAns; S.renderedKey = ''; render(); updateNav(); return; }
    S.follow = true;
    if (S.live) showIdx(S.live.idx);
  }
  function updateNav() {
    var list = navList(), cur = S.view;
    $('btnPrev').disabled = !list.some(function (i) { return i < cur; });
    $('btnNext').disabled = !list.some(function (i) { return i > cur; });
    var b = $('btnSync'), off = !S.follow && !!S.live;
    if (S.review) {
      b.classList.toggle('off', !!S.hideAns);
      b.querySelector('.e').textContent = S.hideAns ? '👁' : '🙈';
      b.querySelector('.l').textContent = S.hideAns ? '答えを見る' : '答えを隠す';
      b.title = S.hideAns ? '穴埋めの答えを表示する' : '穴埋めの答えを隠して、自分で確かめる';
      return;
    }
    b.classList.toggle('off', off);
    b.title = off ? '発表者が映しているスライドにもどる' : '発表者と同じスライドを表示中';
    document.body.classList.toggle('browsing', off);
  }
  /* 発表者と同じ画面を見ているときは live だけで表示し、自分で見返すときだけ pages を読む */
  function liveSynced() { return !!(S.follow && S.live && S.live.idx === S.view && S.live.slide); }
  function showIdx(idx) {
    if (idx == null) return;
    S.view = idx;
    if (liveSynced()) {
      if (S.pageSub) { S.pageSub.off(); S.pageSub = null; }
    } else if (!S.pageSub || S.pageSub.idx !== idx) {
      if (S.pageSub) S.pageSub.off();
      S.pageErr = false;
      var off = S.F.D.onValue(ref('pages/' + idx), function (s) {
        if (s.val()) { S.pages[idx] = s.val(); if (S.view === idx) render(); }
      }, function () {
        S.pageErr = true;
        if (S.view === idx) render();
      });
      S.pageSub = { idx: idx, off: off };
    }
    render();
    updateNav();
  }
  function currentPage() {
    if (liveSynced()) { var lv = S.live; return { slide: lv.slide, v: 'live-' + lv.v, sec: lv.sec, page: lv.page, blankNums: lv.blankNums, answers: lv.answers }; }
    return S.pages[S.view];
  }

  /* ---------- スライドを描く ---------- */
  function buildProject() {
    var d = S.deck;
    if (!d) return null;
    var p = SA.upgradeProject({ design: SA.clone(d.design || {}), bullets: SA.clone(d.bullets || {}), meta: SA.clone(d.meta || {}), anim: d.anim ? SA.clone(d.anim) : null, options: SA.clone(d.options || {}), slides: [] });
    SA.render.applyBulletCss(p);
    return p;
  }
  /* 発表者と同じ画面のときは発表者の手順どおり、自分で見ているときは開いた穴埋めをすべて見せる */
  function stateFor(pg) {
    var synced = S.follow && S.live && S.live.idx === S.view;
    var ans = synced ? (S.live.answers || {}) : (pg.answers || {});
    var rev = {};
    Object.keys(ans).forEach(function (b) { rev[b] = true; });
    if (synced) return { st: { focus: S.live.focus == null ? null : S.live.focus, revealed: rev, all: !!S.live.all }, ans: ans };
    if (S.review) { rev = {}; if (!S.hideAns) Object.keys(pg.blankNums || {}).forEach(function (b) { rev[b] = true; }); }
    return { st: { focus: null, revealed: rev, all: true }, ans: ans };
  }
  function fillAnswers(root, ans) {
    root.querySelectorAll('.sa-blank').forEach(function (b) {
      var a = ans[b.getAttribute('data-bid')];
      if (typeof a === 'string' && b.textContent !== a) b.textContent = a;
    });
  }
  /* 画像を読む。まだ届いていない（発表者のパソコンが送っている途中など）ときは、届いた時点で cb を呼ぶ */
  function watchAsset(k, cb) {
    if (S.assets['asset:' + k]) { if (cb) cb(); return; }
    S.assetCbs = S.assetCbs || {};
    // 同じ知らせ先は1回だけ登録する（待っているあいだに何度表示を更新しても、届いたときの描き直しは1回）
    if (S.assetCbs[k]) { if (cb && S.assetCbs[k].indexOf(cb) < 0) S.assetCbs[k].push(cb); return; }
    S.assetCbs[k] = cb ? [cb] : [];
    var off = null, done = false;
    off = S.F.D.onValue(ref('assets/' + k), function (sn) {
      if (done || !sn.val()) return;   // まだない：届いたらもう一度呼ばれる
      done = true;
      S.assets['asset:' + k] = sn.val();
      var list = S.assetCbs[k] || [];
      delete S.assetCbs[k];
      setTimeout(function () { if (off) off(); }, 0);
      list.forEach(function (f) { try { f(); } catch (e) { /* 無視 */ } });
    }, function () { delete S.assetCbs[k]; /* 読めなかったときは、次に表示するときにやり直す */ });
  }
  /* 画像が届いたら、少しだけ待って1回だけ描き直す（いくつも同時に届いたときもまとめる） */
  function assetArrived() {
    if (S.assetRT) return;
    S.assetRT = setTimeout(function () { S.assetRT = null; S.renderedKey = ''; render(); }, 40);
  }
  function needAssets(slide) {
    var keys = [];
    (slide.elements || []).forEach(function (el) {
      if (el && el.type === 'image' && /^asset:/.test(el.src || '')) { var k = el.src.slice(6); if (!S.assets[el.src]) keys.push(k); }
    });
    return keys;
  }
  function render() {
    if (!S.slidesOn) return;
    var area = $('slideArea'), pg = currentPage();
    if (!S.deck || !pg || !pg.slide) {
      // まだ読み込んでいないスライド（授業の途中から入って前のスライドにもどったときなど）：
      // 枠の大きさはそのまま（チャット欄が上下しないように）。前に表示していたスライドがあれば、薄くして「読み込んでいます」を重ねる
      var loading = !!S.deck && S.view >= 0 && !S.pageErr;
      area.classList.toggle('loading', loading && !!S.dom && !!$('slideBox').firstChild);
      area.classList.toggle('empty', !area.classList.contains('loading'));
      area.setAttribute('aria-busy', loading ? 'true' : 'false');
      area.querySelector('.waiting').textContent = S.pageErr && S.view >= 0
        ? 'このスライドを読み込めませんでした。「同期」を押してください。（発表者へ：Firebaseのルールが新しくなっているか確認してください）'
        : loading ? 'スライドを読み込んでいます…' : '発表者がスライドを映すと、ここに表示されます';
      fit();
      return;
    }
    area.classList.remove('empty'); area.classList.remove('loading'); area.setAttribute('aria-busy', 'false');
    if (!S.proj) S.proj = buildProject();
    var p = S.proj;
    var keys = needAssets(pg.slide);
    keys.forEach(function (k) { watchAsset(k, assetArrived); });
    var sf = stateFor(pg), st = sf.st;
    var key = S.view + '|' + pg.v;
    if (S.dom && S.renderedKey === key) {
      // 同じスライドの中で手順だけが進んだ
      fillAnswers(S.dom, sf.ans);
      S.dom.querySelectorAll('.sa-blank,.sa-boxblank').forEach(function (b) { b.classList.toggle('sa-rev', !!st.revealed[b.getAttribute('data-bid')]); });
      SA.render.applyFocus(S.dom, p, p.slides[0], st);
      a11yBlanks(S.dom, st, sf.ans);
      a11yReveal(st, sf.ans);
      return;
    }
    var slide = SA.upgradeProject({ design: p.design, bullets: p.bullets, meta: p.meta, options: p.options, anim: p.anim, slides: [SA.clone(pg.slide)] }).slides[0];
    p.slides = [slide];
    var toc = toArr(S.deck.toc).map(function (it) { return { n: it.n, title: it.title, slideIndex: it.slideIndex === S.view ? 0 : -1 }; });
    var ctx = { toc: toc, sectionOf: [pg.sec == null ? -1 : pg.sec], pageOf: [pg.page || 0], total: S.deck.total || 0, visible: [0], blankNums: pg.blankNums || {}, slideBlanks: [[]] };
    var amap = {};
    Object.keys(S.assets).forEach(function (k) { amap[k] = S.assets[k]; });
    keys.forEach(function (k) { amap['asset:' + k] = BLANK_IMG; });
    var dom = SA.render.slide(p, 0, { mode: 'present', ctx: ctx, state: st, assetMap: amap, liveVideo: false, videoLink: true });
    fillAnswers(dom, sf.ans);
    a11ySlide(dom, st, sf.ans);
    var box = $('slideBox');
    box.innerHTML = '';
    box.appendChild(dom);
    S.dom = dom;
    // ちがうスライドになったら、拡大は元にもどす（同じスライドの描き直しでは、そのまま）
    if (box._zPage !== S.view) { box._zPage = S.view; var zs = zoomState(box); zs.z = 1; zs.u = 0.5; zs.v = 0.5; }
    a11yNewSlide(pg, dom, st);
    S.renderedKey = keys.length ? '' : key;
    fit();
    if (!S.hinted) { S.hinted = true; setTimeout(function () { $('slideArea').classList.add('hinted'); }, 5000); }
  }
  function toArr(o) { if (!o) return []; if (Array.isArray(o)) return o.filter(function (x) { return x != null; }); return Object.keys(o).sort(function (a, b) { return a - b; }).map(function (k) { return o[k]; }); }
  function fit() {
    var area = $('slideArea'), box = $('slideBox');
    if (!area || !box) return;
    var zoom = area.classList.contains('zoom');
    // 全画面で、スマホがたて向きのとき：スライドを90度まわして横向きに出す（画面の向きを横に固定できたときは、まわさない）
    var rot = zoom && window.innerHeight > window.innerWidth;
    area.classList.toggle('rot', rot);
    if (rot) {
      area.style.width = window.innerHeight + 'px';
      area.style.transform = 'translate(' + window.innerWidth + 'px,0) rotate(90deg)';
    } else { area.style.width = ''; area.style.transform = ''; }
    var w = zoom ? (rot ? window.innerHeight : window.innerWidth) : area.clientWidth;
    var hh = zoom ? (rot ? window.innerWidth : window.innerHeight) : Infinity;
    var s = Math.min(w / SA.W, hh / SA.H);
    // 全画面のときは、枠を画面いっぱいにする（拡大すると、スライドの枠をこえて画面いっぱいまで大きくなる）
    box.style.width = (zoom ? w : SA.W * s) + 'px';
    box.style.height = (zoom ? hh : SA.H * s) + 'px';
    if (!zoom) area.style.height = SA.H * s + 'px'; else area.style.height = rot ? window.innerWidth + 'px' : '';
    document.body.classList.toggle('slide-full', zoom);
    // 全画面のときは、戻る・同期・進むをスライドの左下へ（まわしたときも、いっしょにまわる）
    var nav = $('navBar'), cb = $('ctrlBar');
    if (nav && cb) {
      if (zoom && nav.parentNode !== area) area.appendChild(nav);
      else if (!zoom && nav.parentNode !== cb) cb.insertBefore(nav, cb.firstChild);
    }
    box._zBase = s;
    zoomApply(box);
  }

  /* ---------- スライドの拡大 ----------
     ・2本の指で広げると、その場所が大きくなる（スライドの枠の大きさはそのまま）。縮めると元にもどる
     ・大きくしているあいだは、1本の指で動かすと、映っている場所が動く
     ・「元の大きさ」ボタンでもどす。スライドの画面と、穴埋めの問題のスライドで使う
     ・大きさは枠に対する割合で覚えておくので、全画面にしたり、スマホを横にしたりしても、同じ場所が映る */
  var ZOOM_MAX = 5;
  // 大きさ z と、枠のまん中に来ているスライドの場所（u, v：スライドの幅・高さに対する割合）を覚えておく
  function zoomState(f) { return f._zs || (f._zs = { z: 1, u: 0.5, v: 0.5 }); }
  function zoomGeom(f) {
    var s = f._zBase || 1, st = zoomState(f);
    return { s: s, fw: f.clientWidth, fh: f.clientHeight, cw: SA.W * s * st.z, ch: SA.H * s * st.z };
  }
  // スライドが枠より小さい向きはまん中に、大きい向きは枠からはみ出さない範囲で動かす
  function zoomClamp(t, fsz, csz) { return csz <= fsz ? (fsz - csz) / 2 : Math.min(0, Math.max(fsz - csz, t)); }
  function zoomPos(f) {
    var g = zoomGeom(f), st = zoomState(f);
    return { x: zoomClamp(g.fw / 2 - st.u * g.cw, g.fw, g.cw), y: zoomClamp(g.fh / 2 - st.v * g.ch, g.fh, g.ch), g: g };
  }
  function zoomSetPos(f, x, y) {
    var g = zoomGeom(f), st = zoomState(f);
    if (!g.cw || !g.ch) return;
    x = zoomClamp(x, g.fw, g.cw); y = zoomClamp(y, g.fh, g.ch);
    st.u = (g.fw / 2 - x) / g.cw; st.v = (g.fh / 2 - y) / g.ch;
  }
  function zoomApply(f) {
    var dom = f.firstChild, st = zoomState(f);
    if (st.z < 1) st.z = 1;
    var p = zoomPos(f), g = p.g, on = st.z > 1.001;
    if (dom && dom.style) {
      if (!g.fw || !g.cw) dom.style.transform = 'scale(' + g.s + ')';
      else { zoomSetPos(f, p.x, p.y); dom.style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px) scale(' + (g.s * st.z) + ')'; }
    }
    f.classList.toggle('zoomed', on);
    if (f._zBtn) f._zBtn.hidden = !on;
  }
  function zoomReset(f) { var st = zoomState(f); st.z = 1; st.u = 0.5; st.v = 0.5; zoomApply(f); }
  /* スライドの全画面
     ・Android などでは、ブラウザの全画面にして画面の向きを横に固定する（たて向きで見ていても、自然と横向きになる）
     ・それができないスマホ（iPhone など）でたて向きのときは、スライドを90度まわして横向きに出す（fit でまわす）
     ・はじめから横向きのときは、そのまま大きくする */
  // ブラウザーの全画面・横向きの固定をやめる
  function leaveRealFull() {
    S.realFull = false;
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (er) { /* 無視 */ }
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
  }
  function setFull(on) {
    var a = $('slideArea');
    a.classList.toggle('zoom', on);
    fit();
    var de = document.documentElement;
    // 全画面にする途中で（ブラウザーが全画面にし終える前に）やめたときに、あとから全画面・横向きにならないよう、
    // 全画面になった時点で、まだ全画面のままにしたいか（スライドが大きく出ているか）を確かめる
    function stale() { return !a.classList.contains('zoom'); }
    if (on) {
      if (de.requestFullscreen && !document.fullscreenElement && window.matchMedia && matchMedia('(pointer:coarse)').matches) {
        de.requestFullscreen({ navigationUI: 'hide' }).then(function () {
          if (stale()) { leaveRealFull(); return null; }
          S.realFull = true;
          var so = screen.orientation;
          return so && so.lock ? so.lock('landscape').catch(function () {}) : null;
        }).then(function () {
          if (stale()) { if (S.realFull || document.fullscreenElement) leaveRealFull(); return; }
          setTimeout(fit, 250);
        }, function () { /* 全画面にできなければ、まわして出す */ });
      }
    } else {
      leaveRealFull();
      setTimeout(fit, 250);
    }
  }
  function zoomable(f, btnParent) {
    if (f._zOn) return;
    f._zOn = true;
    var g = null;
    function pts(e) {
      var r = f.getBoundingClientRect(), rot = !!f.closest('.rot');
      // 90度まわしているときは、画面の位置をスライドの向きの位置になおす
      return Array.prototype.map.call(e.touches, function (t) { return rot ? { x: t.clientY - r.top, y: r.right - t.clientX } : { x: t.clientX - r.left, y: t.clientY - r.top }; });
    }
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y) || 1; }
    function panFrom(p, moved) { var q = zoomPos(f); return { kind: 'pan', x0: p.x, y0: p.y, px: q.x, py: q.y, moved: !!moved }; }
    f.addEventListener('touchstart', function (e) {
      var p = pts(e), st = zoomState(f);
      if (p.length >= 2) {
        var mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2, q = zoomPos(f);
        // 指のあいだの点が、スライドのどこにあたるか（大きくしても、その点が指のあいだに来るように）
        g = { kind: 'pinch', d0: dist(p[0], p[1]), z0: st.z, pu: (mx - q.x) / (q.g.cw || 1), pv: (my - q.y) / (q.g.ch || 1) };
        e.preventDefault();
      } else if (p.length === 1 && st.z > 1.001) g = panFrom(p[0]);
      else g = null;
    }, { passive: false });
    f.addEventListener('touchmove', function (e) {
      if (!g) return;
      var p = pts(e), st = zoomState(f);
      if (g.kind === 'pinch' && p.length >= 2) {
        var mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2;
        st.z = Math.max(1, Math.min(ZOOM_MAX, g.z0 * dist(p[0], p[1]) / g.d0));
        var gg = zoomGeom(f);
        zoomSetPos(f, mx - g.pu * gg.cw, my - g.pv * gg.ch);
      } else if (g.kind === 'pan' && p.length === 1) {
        var dx = p[0].x - g.x0, dy = p[0].y - g.y0;
        if (!g.moved && Math.abs(dx) + Math.abs(dy) < 6) return;   // 少しのずれはタップのまま
        g.moved = true;
        zoomSetPos(f, g.px + dx, g.py + dy);
      } else return;
      e.preventDefault();
      f._zMoved = Date.now();
      zoomApply(f);
    }, { passive: false });
    f.addEventListener('touchend', function (e) {
      if (!g) return;
      if (g.kind === 'pinch') f._zMoved = Date.now();
      // 2本のうち1本を離したら、そのまま残りの1本で動かせる
      if (e.touches.length === 1 && zoomState(f).z > 1.001) { g = panFrom(pts(e)[0], true); return; }
      if (!e.touches.length) { if (zoomState(f).z < 1.08) zoomReset(f); g = null; }
    });
    f.addEventListener('touchcancel', function () { g = null; });
    // iPhone の Safari：2本の指の操作で、ページ全体が拡大されないようにする
    ['gesturestart', 'gesturechange'].forEach(function (t) { f.addEventListener(t, function (e) { e.preventDefault(); }); });
    if (btnParent) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'zoomreset'; b.textContent = '元の大きさ'; b.hidden = true;
      b.setAttribute('aria-hidden', 'true'); b.tabIndex = -1;
      b.addEventListener('click', function (e) { e.stopPropagation(); zoomReset(f); });
      btnParent.appendChild(b);
      f._zBtn = b;
    }
  }
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', function () { setTimeout(fit, 300); });

  /* ---------- チャット ---------- */
  function atBottom() { var l = $('chatList'); return l.scrollHeight - l.scrollTop - l.clientHeight < 60; }
  function nameFor(m) {
    if (m.uid === S.uid) return 'あなた';
    return (S.info && S.info.namesOn) ? (m.nick || '') : '';
  }
  function addMsg(id, m) {
    if (!m || document.querySelector('[data-mid="' + id + '"]')) return;
    var list = $('chatList');
    var stick = atBottom();
    var row = document.createElement('div');
    row.className = 'msg' + (m.uid === S.uid ? ' mine' : '');
    row.setAttribute('data-mid', id);
    row._m = m;
    var head = document.createElement('div');
    head.className = 'hd';
    var nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = nameFor(m);
    var tm = document.createElement('span'); tm.className = 'tm'; tm.textContent = SA.fmtTime(m.t).slice(0, 5);
    head.appendChild(nm); head.appendChild(tm);
    var tx = document.createElement('div'); tx.className = 'tx'; tx.textContent = m.text || '';
    var lk = document.createElement('button'); lk.className = 'lk'; lk.type = 'button';
    lk.addEventListener('click', function () { toggleLike(id); });
    row.appendChild(head); row.appendChild(tx); row.appendChild(lk);
    list.appendChild(row);
    while (list.children.length > 150) list.removeChild(list.firstChild);
    paintLike(row, id);
    $('chatEmpty').style.display = 'none';
    if (stick || m.uid === S.uid) list.scrollTop = list.scrollHeight;
  }
  function repaintNames() { document.querySelectorAll('#chatList .msg').forEach(function (r) { if (r._m) r.querySelector('.nm').textContent = nameFor(r._m); }); }
  function paintLike(row, id) {
    var l = S.likes[id] || {}, n = Object.keys(l).length, mine = !!l[S.uid];
    var b = row.querySelector('.lk');
    b.textContent = '👍' + (n ? ' ' + n : '');
    b.classList.toggle('on', mine);
  }
  function updateLikes() { document.querySelectorAll('#chatList .msg').forEach(function (r) { paintLike(r, r.getAttribute('data-mid')); }); }
  function toggleLike(id) {
    if (S.info && S.info.likesOn === false) return;
    var mine = !!(S.likes[id] || {})[S.uid];
    S.F.D.set(ref('likes/' + id + '/' + S.uid), mine ? null : true).catch(function () { /* 消されたコメントなど */ });
  }
  function send(e) {
    e.preventDefault();
    var inp = $('inChat'), text = inp.value.trim().replace(/[\r\n]+/g, ' ');
    if (!text) return;
    if (text.length > 140) { note('140字までにしてください'); return; }
    var wait = 3200 - (Date.now() - S.lastSend);
    if (wait > 0) { note('少し待ってから送ってください（3秒に1回まで）'); return; }
    var D = S.F.D, key = D.push(ref('chat')).key, up = {};
    var msg = { uid: S.uid, text: text, t: D.serverTimestamp(), page: (S.live && S.live.page) || 0 };
    // ニックネームは、発表者が「表示する」にしているときだけ付ける（ほかの受講生に名前が届かないように）
    if (S.info && S.info.namesOn && S.me.nick) msg.nick = S.me.nick;
    up['chat/' + key] = msg;
    up['last/' + S.uid] = D.serverTimestamp();
    S.lastSend = Date.now();
    $('btnSend').disabled = true;
    D.update(ref(), up).then(function () {
      inp.value = '';
      cooldown();
    }).catch(function () {
      $('btnSend').disabled = false;
      if (S.info && S.info.chatOn === false) note('いまはコメントを受け付けていません');
      else note('送れませんでした。少し待ってからもう一度送ってください');
    });
  }
  function cooldown() {
    var b = $('btnSend'), left = 3;
    b.disabled = true;
    b.textContent = left;
    var t = setInterval(function () {
      left--;
      if (left <= 0) { clearInterval(t); b.disabled = false; b.textContent = '送信'; } else b.textContent = left;
    }, 1000);
  }
  var noteT = null;
  function note(msg) {
    var n = $('note');
    announce(msg);
    n.textContent = msg;
    n.classList.add('on');
    clearTimeout(noteT);
    noteT = setTimeout(function () { n.classList.remove('on'); }, 2400);
  }

  /* ---------- リアクション ---------- */
  var lastReact = 0;
  function react(k, btn) {
    if (Date.now() - lastReact < 900) return;
    lastReact = Date.now();
    var D = S.F.D, id = D.push(ref('reactions')).key, up = {};
    up['reactions/' + id] = { uid: S.uid, k: k, t: D.serverTimestamp(), page: (S.live && S.live.page) || 0 };
    up['lastR/' + S.uid] = D.serverTimestamp();
    btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
    var fly = document.createElement('span');
    fly.className = 'fly';
    fly.textContent = SA.reactionEmoji(k);
    btn.appendChild(fly);
    setTimeout(function () { fly.remove(); }, 900);
    D.update(ref(), up).catch(function () { /* 連打などで受け付けられなかったときは何もしない */ });
  }

  /* ---------- ボタンなど ---------- */
  function setup() {
    document.querySelectorAll('.ver').forEach(function (e) { e.textContent = '参加者ページ ' + VERSION + ' 版'; });
    $('btnRoom').addEventListener('click', function () {
      var c = toHalf($('inRoom').value);
      if (!/^\d{4}$/.test(c)) { err('errRoom', '4けたの部屋番号を入れてください。'); return; }
      openRoom(c);
    });
    $('inRoom').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('btnRoom').click(); });
    $('btnJoin').addEventListener('click', join);
    // 日本語の変換を確定するための Enter では参加しない
    ['inSid', 'inNick', 'inPw'].forEach(function (k) {
      $(k).addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); join(); } });
    });
    $('btnBack').addEventListener('click', function () { if (S.me) show('vMain'); else show('vRoom'); });
    $('chatForm').addEventListener('submit', send);
    $('btnMe').addEventListener('click', function () {
      $('inSid').value = S.me.sid || ''; $('inNick').value = S.me.nick || '';
      joinForm(S.info, true);
      $('joinTitle').textContent = asks().nick ? 'ニックネームの変更' : asks().label + 'の変更';
      $('joinRoom').style.display = 'none';
      $('btnJoin').textContent = '変更する';
      $('btnBack').style.display = '';
      err('errJoin', '');
      show('vJoin');
    });
    $('btnSlides').addEventListener('click', function () { setSlides(!S.slidesOn); setTimeout(fit, 0); });
    $('btnPrev').addEventListener('click', function () { step(-1); });
    $('btnNext').addEventListener('click', function () { step(1); });
    $('btnSync').addEventListener('click', sync);
    $('qzClose').addEventListener('click', function () {
      if (SI.QZ.game && SI.QZ.game.running && !window.confirm('クイズをやめますか？\nこの回の挑戦はここで終わり、次は初めからになります。')) return;
      SI.qzExit();
    });
    var bar = $('reactBar');
    SA.REACTION_KEYS.forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'rb';
      b.title = SA.reactionLabel(k);
      b.innerHTML = '<span class="e" aria-hidden="true">' + SA.reactionEmoji(k) + '</span><span class="l">' + SA.reactionLabel(k) + '</span>';
      b.addEventListener('click', function () { react(k, b); });
      bar.appendChild(b);
    });
    zoomable($('slideBox'), $('slideArea'));
    $('slideArea').addEventListener('click', function (e) {
      if (e.target.closest('a') || e.target.closest('#navBar') || e.target.closest('.zoomreset')) return;
      if (Date.now() - ($('slideBox')._zMoved || 0) < 500) return;   // 2本の指で広げた・動かしたあとはタップにしない
      var a = $('slideArea');
      if (a.classList.contains('empty')) return;
      setFull(!a.classList.contains('zoom'));
    });
    // ブラウザの全画面を「戻る」などで終えたら、こちらの全画面も終える
    document.addEventListener('fullscreenchange', function () {
      if (!document.fullscreenElement && $('slideArea').classList.contains('zoom') && S.realFull) { S.realFull = false; setFull(false); }
    });
    start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup); else setup();

  /* 受講生ページのほかのファイル（student-quiz.js）から使うもの */
  SI.BLANK_IMG = BLANK_IMG;
  SI.S = S;
  SI.$ = $;
  SI.store = store;
  SI.load = load;
  SI.ref = ref;
  SI.srSpan = srSpan;
  SI.a11ySlide = a11ySlide;
  SI.nlPref = nlPref;
  SI.nlCheck = nlCheck;
  SI.qzBarPractice = qzBarPractice;
  SI.watchAsset = watchAsset;
  SI.needAssets = needAssets;
  SI.toArr = toArr;
  SI.zoomApply = zoomApply;
  SI.zoomable = zoomable;
  SI.note = note;
})();
