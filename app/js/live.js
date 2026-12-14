/* ひらぷ：受講生とつなぐ（1）設定・Firebase とログイン・部屋（授業）・復習用の公開・記録の出力（CSV）
   （2）発表中：スライドを受講生に送り、チャット・リアクション・QRコードを表示 → live-present.js
   （3）「受講生とつなぐ」の画面 → live-dialog.js */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var L = SA.live = { user: null, isAdmin: false, room: null, info: null, settings: null, att: null, offset: 0, members: 0 };
  /* 受講生とつなぐ機能は、役割ごとにファイルを分けている（live.js・live-present.js・live-dialog.js）。
     ファイルどうしで使い合うものは LI に入れる */
  var LI = L.internal = {};

  /* ---------- 設定（発表者のパソコンに保存。プリセットと同じファイル） ---------- */
  L.defaults = function () {
    return {
      studentUrl: '',
      // チャットの表示：流れるコメント・吹き出しコメント・チャット欄コメントで、それぞれ別に設定する
      chat: {
        mode: 'bubble',   // 既定は「教育行政学 第08回」で使った設定（吹き出し・小さめの文字・長めの表示時間）
        // 流れるコメント
        nicoSize: 40, nicoColor: '#FFFFFF', nicoOutline: '#1A1A1A', nicoOpacity: 0.92, nicoName: false, speed: 7,
        // 吹き出しコメント（bubLayout：overlap＝1列に並べ、入りきらないときは重ねる／wrap＝入りきらないときは複数列）
        // bubPos：bottom・top（画面の下・上に横に並べる）／left・right（画面の左・右に縦に並べる）
        // 幅の上限：bubMaxW＝画面の上・下に出すとき、bubMaxWSide＝画面の左・右に出すとき
        bubSize: 18, bubbleBg: '#FFFFFF', bubbleColor: '#1A1A1A', bubbleShape: 'round', bubOpacity: 0.8, bubName: false, life: 120, max: 8,
        bubLayout: 'overlap', bubShift: 10, bubMaxW: 560, bubMaxWSide: 360, bubPos: 'bottom',
        // チャット欄コメント（横の欄）
        sideBg: '#1F2D4D', sideColor: '#FFFFFF', sideSize: 20, sideOpacity: 0.85, sideName: false, sideAuto: true, side: { x: 950, y: 120, w: 310, h: 540 }
      },
      reactPt: 24, reactOn: true, qrFloat: null, qrSmall: null,
      // 新しい部屋の入室で、受講生に入れてもらうもの（前に部屋を作ったときの選び方を覚えておく）
      entry: { sid: true, nick: true, pw: false, pwText: '' }
    };
  };
  L.loadSettings = function () {
    return SA.dialogs.loadPresets().then(function (ps) {
      var raw = ((ps.live || {}).chat) || {};
      L.settings = SA.merge(L.defaults(), ps.live || {});
      migrateChat(L.settings.chat, raw);
      // この版にない表示のモード（公開版で外した表示など）は、吹き出しにする
      if (!LI.CHAT_MODES.some(function (x) { return x[0] === L.settings.chat.mode; })) L.settings.chat.mode = 'bubble';
      return L.settings;
    });
  };
  /* 以前の版の設定（流れるコメントと吹き出しで共通だった文字の大きさ・色など）を、それぞれの設定に写す */
  function migrateChat(c, raw) {
    function from(nk, ok, f) { if (raw[nk] === undefined && raw[ok] !== undefined) c[nk] = f ? f(raw[ok]) : raw[ok]; }
    from('nicoSize', 'size'); from('nicoColor', 'color'); from('nicoOutline', 'outline'); from('nicoOpacity', 'opacity');
    from('bubSize', 'size', function (v) { return Math.round(v * 0.8); }); from('bubOpacity', 'opacity');
    from('nicoName', 'showName'); from('bubName', 'showName'); from('sideName', 'showName');
    ['size', 'color', 'outline', 'opacity', 'showName'].forEach(function (k) { delete c[k]; });
  }
  L._migrateChat = migrateChat;
  L.saveSettings = function () {
    return SA.dialogs.updatePresets(function (cur) { cur.live = L.settings; });
  };

  /* ---------- Firebase とログイン ---------- */
  function fb() { return SA.fbLoad(); }
  L.init = function () {
    if (L._init) return L._init;
    L._init = Promise.all([fb(), L.loadSettings()]).then(function (r) {
      var F = r[0];
      F.D.onValue(F.D.ref(F.db, '.info/serverTimeOffset'), function (s) { L.offset = s.val() || 0; });
      return new Promise(function (res) {
        var first = true;
        F.AU.onAuthStateChanged(F.auth, function (u) {
          L.user = u && !u.isAnonymous ? u : null;
          if (!L.user) L.isAdmin = false;
          var p = L.user ? L.checkAdmin() : Promise.resolve();
          p.then(function () { if (first) { first = false; res(F); } if (L.onChange) L.onChange(); });
        });
      });
    }).catch(function (e) { L._init = null; throw e; });
    return L._init;
  };
  L.now = function () { return Date.now() + L.offset; };
  /* Firebase の設定（app/js/firebase-config.js）が入っているか。公開版は、使う人が自分の Firebase の設定を入れる */
  L.configured = function () {
    var c = (window.SA_FIREBASE || {}).config || {};
    return !!(c.apiKey && c.projectId && c.databaseURL && !/ここに/.test(c.apiKey + c.projectId + c.databaseURL));
  };
  L.signIn = function () {
    return fb().then(function (F) {
      if (F.emu && L._testCred) return F.AU.signInWithCredential(F.auth, F.AU.GoogleAuthProvider.credential(L._testCred));
      return F.AU.signInWithPopup(F.auth, new F.AU.GoogleAuthProvider());
    }).then(function (r) { L.user = r.user; return L.checkAdmin(); });
  };
  L.signOut = function () { return fb().then(function (F) { if (L._idOff) L._idOff(); L.room = null; L.ident = null; L._adminCheck = null; L.isAdmin = false; L.updateButton(); return F.AU.signOut(F.auth); }); };
  /* 最初にログインしたGoogleアカウントを「発表者」として登録する（2人目からは登録できない） */
  L.checkAdmin = function () {
    var uid = L.user && L.user.uid;
    if (!uid) return Promise.resolve();
    if (L._adminCheck && L._adminCheck.uid === uid) return L._adminCheck.p;
    var p = fb().then(function (F) {
      var r = F.D.ref(F.db, 'admin');
      function read() { return F.D.get(r).then(function (s) { return s.val(); }); }
      return read().then(function (v) {
        if (v) return v;
        return F.D.set(r, uid).then(function () { return uid; }, function () { return read(); });
      }).then(function (v) { L.isAdmin = v === uid; });
    }).catch(function () { L.isAdmin = false; L._adminCheck = null; });
    L._adminCheck = { uid: uid, p: p };
    return p;
  };

  /* ---------- 部屋（1回の授業） ---------- */
  function roomRef(F, path) { return F.D.ref(F.db, 'rooms/' + L.room + (path ? '/' + path : '')); }
  /* 発表中の送信は、発表を始めたときの部屋（att.room）だけに送る。授業を終えた・切り替えたあとに戻ってきた処理は捨てる */
  function attOk(att) { return !!att && L.att === att && L.room === att.room; }
  L.link = function (code) {
    var u = (L.settings && L.settings.studentUrl) || '';
    return u + (u.indexOf('?') >= 0 ? '&' : '?') + 'r=' + (code || L.room);
  };
  L.qrSvg = function (text, cell, margin) {
    var q = window.qrcode(0, 'M');
    q.addData(text);
    q.make();
    return q.createSvgTag({ cellSize: cell || 6, margin: margin == null ? 2 : margin, scalable: true });
  };
  function newRid() { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  /* 部屋の固有の番号を読む（以前の版で作った部屋にはないので null） */
  L.roomRid = function (code) {
    if (code === L.room && L.info && L.info.rid) return Promise.resolve(L.info.rid);
    return fb().then(function (F) { return F.D.get(F.D.ref(F.db, 'rooms/' + code + '/info/rid')); }).then(function (s) { return s.val() || null; });
  };
  /* 授業を見分ける印をサーバーから読む：{ rid: 授業の固有の番号, cat: 部屋を作った時刻 }。
     以前の版で作った授業には rid がないので、作った時刻（ルールで変えられない）で見分ける。
     部屋がもうなければ、どちらも null */
  L.roomIdent = function (code) {
    // rid と作った時刻は、同じ1回の読み込みから取る（別々に読むと、あいだに部屋番号が使い回されたとき、
    // 前の授業の「rid なし」と新しい授業の作成時刻が組み合わさってしまう）
    return fb().then(function (F) { return F.D.get(F.D.ref(F.db, 'rooms/' + code + '/info')); }).then(function (s) { return identOf(s.val()); });
  };
  /* 部屋の情報（info）から授業の印を作る。rev は、復習の公開・公開停止の順番（最後に公開・停止した時刻） */
  function identOf(i) {
    if (!i) return { rid: null, cat: null, rev: 0, info: null };
    return { rid: i.rid || null, cat: i.rid ? null : i.createdAt || null, rev: typeof i.revAt === 'number' ? i.revAt : 0, info: i };
  }
  function identKey(id) { return !id ? '' : id.rid || (id.cat ? 'c' + id.cat : ''); }
  L._identOf = identOf;
  L._identKey = identKey;
  /* 書き込みに授業の印を入れる。印が変わっていれば（別の授業になっていれば）、ルールで書き込めない */
  function identUp(up, code, id) {
    if (!id) return up;
    if (id.rid) { up['rooms/' + code + '/info/rid'] = id.rid; up['index/' + code + '/rid'] = id.rid; }
    else if (id.cat) up['rooms/' + code + '/info/createdAt'] = id.cat;
    return up;
  }
  L._identUp = identUp;
  /* 発表中の書き込み（スライド・画像・目次など）にも授業の印を入れる。送ったあとで通信が遅れ、そのあいだに
     この授業が削除されて同じ番号で別の授業が作られても、遅れて届いた書き込みはルールで断られる */
  /* 発表中に送った画像の覚えは、部屋番号と授業の印ごと（同じ番号の別の授業に「送った」覚えを持ち越さない） */
  function assetKey() { return L.room ? L.room + ':' + identKey(L.ident) : null; }
  function roomIdUp(up, code, id, live) {
    if (id && id.rid) up['rooms/' + code + '/info/rid'] = id.rid;
    else if (id && id.cat) up['rooms/' + code + '/info/createdAt'] = id.cat;
    // 発表中の書き込み：届いた時点で授業中のときだけ書ける（ルールで、終わった授業を授業中には戻せない）。
    // 送ったあとで通信が遅れ、そのあいだにほかのタブ・窓で授業が終わり復習が公開されても、復習のスライドを上書きしない
    if (live) up['rooms/' + code + '/info/active'] = true;
    return up;
  }
  /* 一覧を開いたときの授業と同じか（expectRid が undefined のときは確かめない。null は「rid のない以前の版の授業」） */
  function sameClass(id, expectRid) {
    if (!id.rid && !id.cat) throw new Error('この報告の記録は見つかりません（削除されたようです）。一覧を開き直してください');
    if (expectRid !== undefined && (id.rid || null) !== (expectRid || null)) throw new Error('この番号の報告は、あとから別の報告として作り直されています。一覧を開き直してください');
  }
  /* 「新しい授業を始める」を続けて押されても、授業は1つだけ作る（作っている途中なら、その作成を待つ） */
  /* opts：入室で受講生に入れてもらうもの { sid: 番号, sidLabel: 番号の名前（ふつうは学籍番号）, nick: ニックネーム, pw: パスワード（入れてもらわないときは ''）} */
  L.newRoom = function (project, name, opts) {
    if (L._newing) return L._newing;
    if (L.room) return Promise.reject(new Error('この画面では、すでに部屋 ' + L.room + ' の報告を進めています'));
    opts = opts || {};
    if (opts.pw && !PW_RE.test(opts.pw)) return Promise.reject(new Error('パスワードは、半角の英数字16文字までにしてください'));
    var pr = newRoom0(project, name, opts);
    L._newing = pr.then(function (x) { L._newing = null; return x; }, function (e) { L._newing = null; throw e; });
    return L._newing;
  };
  var PW_RE = /^[A-Za-z0-9]{1,16}$/;
  L.PW_RE = PW_RE;
  function newRoom0(project, name, opts) {
    return fb().then(function (F) {
      var tries = 0;
      function pick() {
        var code = String(1000 + Math.floor(Math.random() * 9000));
        return F.D.get(F.D.ref(F.db, 'rooms/' + code + '/owner')).then(function (s) {
          if (s.exists() && ++tries < 20) return pick();
          return code;
        });
      }
      function create(n) { return pick().then(function (code) { return createWith(code).catch(function (e) {
        // 同じ番号を同時に別の授業が使った（ルールで上書きできない）：別の番号でやり直す
        if (n < 3 && /permission/i.test((e && (e.code || e.message)) || '')) { tries = 0; return create(n + 1); }
        throw e;
      }); }); }
      return create(0);
      function createWith(code) {
        var title = [project.meta.course, project.meta.session, project.meta.title].filter(Boolean).join(' ').replace(/\s*\n\s*/g, ' ') || name;
        var course = project.meta.course || name;
        // 授業ごとの固有の番号（rid）。4桁の部屋番号は、削除したあとに別の授業で使い回されることがあるため、
        // 書き込むときはこの番号も一緒に書き、違う授業には書き込めないようにする（ルールで rid は変えられない）
        var rid = newRid();
        var info = { title: title, course: course, session: project.meta.session || '', project: name, createdAt: F.D.serverTimestamp(), active: true, joinOn: true, chatOn: true, likesOn: true, reactionsOn: true, namesOn: false, previewOn: false, rid: rid,
          // 入室で入れてもらうもの。パスワードそのものは、発表者だけが読める場所（secret）に置く（ルールが、受講生の入れたものと比べる）
          askSid: opts.sid !== false, askNick: opts.nick !== false, askPw: !!opts.pw };
        // 番号の名前（「学籍番号」のほかに、「社員番号」「受付番号」なども）。参加者の画面の欄の名前・記録の列の名前に使う
        if (opts.sid !== false) info.sidLabel = sidLabelOf({ sidLabel: opts.sidLabel });
        var up = {};
        up['rooms/' + code + '/owner'] = L.user.uid;
        up['rooms/' + code + '/info'] = info;
        if (opts.pw) up['rooms/' + code + '/secret'] = { pw: opts.pw };
        up['index/' + code] = { title: title, course: course, session: project.meta.session || '', project: name, createdAt: F.D.serverTimestamp(), active: true, rid: rid };
        return F.D.update(F.D.ref(F.db), up).then(function () {
          if (SA.quiz) SA.quiz.reset();
          L.room = code;
          L.info = Object.assign({}, info, { createdAt: Date.now() });
          L._pw = { code: code, pw: opts.pw || '' };
          // この画面で始めた授業の印。あとでサーバーの部屋がこの授業でなくなったら（削除・作り直し）、この画面からは操作しない
          L.ident = { rid: rid, cat: null };
          try { localStorage.setItem('sa-live-room', JSON.stringify({ code: code, project: name, rid: rid })); } catch (e) { /* 無視 */ }
          watchIdent(F, code);
          L.updateButton();
          return code;
        });
      }
    });
  };
  /* 前に開いた部屋がまだ続いていれば使う */
  L.resume = function () {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('sa-live-room') || 'null'); } catch (e) { /* 無視 */ }
    if (!saved || !L.isAdmin) return Promise.resolve(null);
    return fb().then(function (F) {
      return F.D.get(F.D.ref(F.db, 'rooms/' + saved.code + '/info')).then(function (s) {
        var i = s.val();
        // 覚えていた授業と同じときだけ続ける。rid を覚えていないとき（以前の版で覚えたもの）は、部屋にも rid がない
        // 以前の版の授業のときだけ（いまの版で作る授業には必ず rid があるので、rid のある部屋は、覚えていた授業とは限らない）
        var same = !!i && (saved.rid ? i.rid === saved.rid : !i.rid);
        if (i && !same) {
          // 覚えていた授業ではない：覚えを消す（あいだにほかのタブ・窓が新しい授業を覚えていたら、そちらは残す）
          try { var sv = JSON.parse(localStorage.getItem('sa-live-room') || 'null'); if (sv && sv.code === saved.code && (sv.rid || null) === (saved.rid || null)) localStorage.removeItem('sa-live-room'); } catch (e) { /* 無視 */ }
          return null;
        }
        if (i && i.active && same) {
          L.room = saved.code; L.info = i;
          var id = identOf(i); L.ident = { rid: id.rid, cat: id.cat };
          watchIdent(F, saved.code);
          // 前に「終えているところ」で止まったままの印が残っていたら外す（3分より前のもの）
          var en = L.info.ending;
          if (en && L.now() - endingTime(en) > 180000) { L.clearEnding(saved.code, { id: endingId(en) }); }
          return saved.code;
        }
        return null;
      });
    }).catch(function () { return null; });
  };
  L.setInfo = function (k, v) {
    var id = L.ident;
    return fb().then(function (F) {
      var o = {}; o[k] = v;
      // この画面の授業のときだけ書ける（同じ番号の別の授業の設定は変えない）
      if (id && id.rid) o.rid = id.rid; else if (id && id.cat) o.createdAt = id.cat;
      return F.D.update(roomRef(F, 'info'), o);
    });
  };
  /* サーバーの部屋の情報が、この画面の授業のままか確かめる。違えば（削除された・同じ番号で別の授業になった・
     ほかのタブ・窓で終えられた）、この画面からはその部屋を操作しないようにする。戻り値：true＝この画面の授業のまま */
  function checkInfo(code, i) {
    if (L.room !== code || L._deleting === code) return L.room === code;
    if (!i) { L.roomGone(code, 'deleted'); return false; }
    if (L.ident && identKey(identOf(i)) !== identKey(L.ident)) { L.roomGone(code, 'replaced'); return false; }
    if (!i.active && L.endingNow !== code) { L.roomGone(code, 'ended'); return false; }
    return true;
  }
  /* 授業のあいだ（発表中でも）ずっと、部屋の情報を見張る */
  function watchIdent(F, code) {
    if (L._idOff) L._idOff();
    var off = F.D.onValue(F.D.ref(F.db, 'rooms/' + code + '/info'), function (s) { checkInfo(code, s.val()); });
    L._idOff = function () { try { off(); } catch (e) { /* 無視 */ } L._idOff = null; };
  }
  function stopIdent() { if (L._idOff) L._idOff(); }
  /* 覚えている部屋（次に開いたときに続ける部屋）が、この授業のときだけ消す（ほかのタブ・窓で同じ番号の新しい授業を始めていたら、そちらは残す） */
  function forgetSaved(code, rid) {
    try { var sv = JSON.parse(localStorage.getItem('sa-live-room') || 'null'); if (sv && sv.code === code && (!sv.rid || !rid || sv.rid === rid)) localStorage.removeItem('sa-live-room'); } catch (e) { /* 無視 */ }
  }
  L.roomGone = function (code, why, quiet) {
    if (L.room !== code) return;
    var id = L.ident;
    stopIdent();
    if (L._watch) L._watch();
    L.room = null; L.info = null; L.ident = null;
    // 覚えている部屋が、この授業のときだけ消す（ほかのタブ・窓で同じ番号の新しい授業を始めていたら、そちらは残す）
    forgetSaved(code, id && id.rid);
    if (SA.quiz) { SA.quiz.reset(); SA.quiz.blocked = false; SA.quiz.endGuard = null; }
    L.updateButton();
    if (!quiet) UI.toast(why === 'ended' ? '部屋 ' + code + ' の報告は、ほかのタブ・窓で終えられました。この画面からは、もうこの報告を操作しません（記録は「記録」タブにあります）'
      : '部屋 ' + code + ' の報告の記録は、ほかのタブ・窓で削除されました。' + (why === 'replaced' ? '同じ番号で始まった別の報告は、この画面からは操作しません。' : ''), 10000);
    if (L.onChange) L.onChange();
  };
  L.watchRoom = function (cb) {
    // 部屋の情報と参加人数を見張る（ダイアログ表示用）
    if (L._watch) L._watch();
    if (!L.room) return;
    fb().then(function (F) {
      var code = L.room;
      var u1 = F.D.onValue(roomRef(F, 'info'), function (s) {
        if (!checkInfo(code, s.val())) return;   // この画面の授業ではなくなった：前の授業の情報のままにする（新しい授業の情報で上書きしない）
        L.info = s.val(); cb();
      });
      var u2 = F.D.onValue(roomRef(F, 'members'), function (s) {
        L.members = s.size || 0;
        var nk = {};
        s.forEach(function (c) { nk[c.key] = (c.val() || {}).nick || ''; });
        L.memberNicks = nk;
        cb();
      });
      L._watch = function () { u1(); u2(); L._watch = null; };
    });
  };
  /* 授業のあとの復習用に公開する：全部のスライド（穴埋めは答えつき）と、練習用の問題（答えつき）を送る */
  /* opts.allowMissing：読み込めない画像があっても、その画像を除いて公開する（発表者が確かめたうえで選んだとき） */
  L.publishReview = function (code, projectName, expectRid, opts) {
    return Promise.all([fb(), SA.api.load(projectName), L.roomIdent(code)]).then(function (r) {
      var F = r[0], p = SA.upgradeProject(r[1]), ctx = SA.computeContext(p), base = SA.api.assetBase(projectName), id = r[2], rid = id.rid;
      // 一覧を開いたあとで、この番号の授業が作り直されていたら公開しない
      sameClass(id, expectRid);
      if (L.deleted && L.deleted[rid || code]) throw new Error('この報告の記録は削除されています');
      // 公開を始めたときの授業の印（画像を送るときにも使う）。以前の版の授業（rid なし）は作った時刻で見分ける
      (L._idFor || (L._idFor = {}))[code] = id;
      // 読み込めなかった画像を集める（あとで、欠けたまま公開しないようにする）
      id.miss = []; id.missKeys = {}; id.missSrc = []; id.allowMissing = !!(opts && opts.allowMissing);
      var up = {}, jobs = [], pre = 'rooms/' + code + '/';
      ctx.visible.forEach(function (idx, k) {
        var all = {};
        (ctx.slideBlanks[idx] || []).forEach(function (b) { all[b.bid] = true; });
        var nums = {};
        (ctx.slideBlanks[idx] || []).forEach(function (b) { nums[b.bid] = b.n; });
        jobs.push(LI.prepareSlide(p.slides[idx], all, base, F, '', code, id).then(function (ps) {
          up[pre + 'pages/' + idx] = { slide: ps, page: ctx.pageOf[idx] || 0, sec: ctx.sectionOf[idx], blankNums: nums, v: 'r' + Date.now() + '-' + k };
        }));
      });
      return Promise.all(jobs).then(function () {
        return SA.quiz ? SA.quiz.practiceData(p, base, code, id) : {};
      }).then(function (prac) {
        // 読み込めない画像や、穴埋め練習のもとの教材があれば、公開しない（欠けたまま・告知なしに公開しない）。
        // 発表者に知らせて、やり直せるようにする
        var srcs = (id.missSrc || []).filter(function (x, i, a) { return a.indexOf(x) === i; });
        if ((id.miss.length || srcs.length) && !id.allowMissing) {
          var names = id.miss.filter(function (x, i, a) { return a.indexOf(x) === i; }).map(function (x) { return String(x).split('/').pop(); });
          var parts = [];
          if (names.length) parts.push('画像：' + names.slice(0, 5).join('、') + (names.length > 5 ? ' ほか' + (names.length - 5) + '件' : ''));
          if (srcs.length) parts.push('穴埋め練習：' + srcs.join('、'));
          var me = new Error('次のものを読み込めなかったため、復習用の公開はしていません（' + parts.join('／') + '）。資料を確かめてから、もう一度公開してください');
          me.missing = names.concat(srcs);
          throw me;
        }
        up[pre + 'deck'] = SA.clone({ design: p.design, bullets: p.bullets, meta: p.meta, anim: p.anim || null, options: p.options, toc: ctx.toc, total: ctx.total, vis: ctx.visible, pv: 2 });
        up[pre + 'practice'] = Object.keys(prac).length ? SA.clone(prac) : null;
        up[pre + 'info/review'] = true;
        up['index/' + code + '/review'] = true;
        // 同じ授業にだけ書き込む（ルールで、ちがう rid・ちがう作成時刻の部屋には書き込めない）
        identUp(up, code, id);
        // 公開・公開停止の順番：始めたときの revAt（id.rev）を revBase に入れる。あいだにほかのタブ・窓で公開や停止が
        // 済んでいたら、ルールで書き込めない（遅れて届いた公開が、あとからの公開停止を上書きしない）
        up[pre + 'info/revAt'] = F.D.serverTimestamp();
        up[pre + 'info/revBase'] = id.rev;
        // この公開の番号。あとで画像の覚えを移すとき、「最後に済んだのがこの公開か」を確かめるのに使う
        var tok = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        up[pre + 'info/revBy'] = tok;
        // 準備のあいだに記録が削除されていたら書き込まない（サーバーのルールでも、削除された部屋は作り直せない）
        if (L.deleted && L.deleted[rid || code]) throw new Error('この報告の記録は削除されています');
        return F.D.update(F.D.ref(F.db), up).then(function () { return rekeyCache(F, code, id, tok); });
      }).catch(function (e) {
        // 画像を送る書き込みや最後の書き込みが、ルールで断られた：理由を調べて伝える
        if (/permission/i.test((e && (e.code || e.message)) || '')) return refusedMsg(code, id).then(function (m) { throw new Error(m); });
        throw e;
      });
    });
  };
  /* 書き込みがルールで断られたときの理由（記録の削除・別の授業・ほかのタブ・窓での公開や停止） */
  function refusedMsg(code, id) {
    return L.roomIdent(code).then(function (now) {
      if (!now.info) return 'この報告の記録は削除されています';
      if (identKey(now) !== identKey(id)) return 'この番号の報告は、あとから別の報告として作り直されています。一覧を開き直してください';
      if (now.rev !== id.rev) return 'ほかのタブ・窓で、復習の公開または公開の停止が先に済んだため、この操作はやめました。一覧を開き直して、いまの状態を確かめてください';
      return 'サーバーに書き込みを断られました。一覧を開き直してください';
    }, function () { return 'この報告の記録は削除されたか、同じ番号で別の報告が作られています'; });
  }
  /* 復習用の画像を「送った」覚えは、授業と公開の順番（revAt）ごとに分ける。ほかのタブ・窓で公開を止めて画像が
     消えたあとに、この画面の古い覚えで「送った」ことにしない。自分の公開が済んだら、新しい revAt に覚えを移す */
  function revCacheKey(code, id) { return ((id && id.rid) || code) + ':' + ((id && id.rev) || 0); }
  function rekeyCache(F, code, id, tok) {
    var k0 = revCacheKey(code, id), old = (L._revCache || {})[k0];
    if (!old) return;
    delete L._revCache[k0];   // 自分の公開で revAt が変わったので、前の revAt の覚えは使わない
    return F.D.get(F.D.ref(F.db, 'rooms/' + code + '/info')).then(function (s) {
      var now = identOf(s.val());
      // 最後に済んだのがこの公開のときだけ、覚えを移す（そのあとでほかのタブ・窓が公開を止めていたら、画像は消えているので移さない）
      if (identKey(now) === identKey(id) && now.info && now.info.review === true && now.info.revBy === tok) L._revCache[revCacheKey(code, now)] = old;
    }).catch(function () { /* 次の公開で送り直すだけ */ });
  }
  /* 復習用の公開をやめる（スライドと画像も消す） */
  L.stopReview = function (code, expectRid) {
    return Promise.all([fb(), L.roomIdent(code)]).then(function (r) {
      var F = r[0], id = r[1], rid = id.rid;
      sameClass(id, expectRid);
      var up = {}, pre = 'rooms/' + code + '/';
      ['pages', 'deck', 'assets', 'practice', 'seen', 'live'].forEach(function (k) { up[pre + k] = null; });
      up[pre + 'info/review'] = false;
      up['index/' + code + '/review'] = false;
      identUp(up, code, id);
      // 公開・公開停止の順番（publishReview と同じ）
      up[pre + 'info/revAt'] = F.D.serverTimestamp();
      up[pre + 'info/revBase'] = id.rev;
      up[pre + 'info/revBy'] = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      return F.D.update(F.D.ref(F.db), up).then(function () { forgetAssets(code, rid); }, function (e) {
        if (/permission/i.test((e && (e.code || e.message)) || '')) return refusedMsg(code, id).then(function (m) { throw new Error(m); });
        throw e;
      });
    });
  };
  /* 部屋の画像を消したら、「送った」という覚えも消す（次に公開するときに送り直すように） */
  function forgetAssets(code, rid) {
    if (L._revCache) Object.keys(L._revCache).forEach(function (k) { var b = k.split(':')[0]; if (b === code || (rid && b === rid)) delete L._revCache[k]; });
    if (L.assetRoom && L.assetRoom.split(':')[0] === code) { L.assetCache = {}; L.assetRoom = null; }
  }
  L.endRoom = function (review) {
    var code = L.room;
    if (!code) return Promise.reject(new Error('この報告は、すでに終えられたか、記録が削除されています'));
    // この画面で始めた（開いた）授業の印。サーバーの部屋がこの授業のときだけ終える
    var id0 = L.ident || { rid: (L.info && L.info.rid) || null, cat: null };
    var rid0 = id0.rid || null;
    var project = (L.info && L.info.project) || (SA.editor && SA.editor.name);
    // 受け付け中のクイズを締め切り、採点と最後の順位の記録が済んでから授業を終える。
    // 終える処理のあいだは、新しく受け付けを始められないようにする
    var Q = SA.quiz;
    if (Q) Q.blocked = true;
    var endingSet = false;
    // この終える処理だけの番号。印にこの番号を入れ、外すときも同じ番号の印だけを外す
    // （前に失敗した処理のやり直しが、ほかのタブ・窓で進んでいる終える処理の印を消さないように）
    var token = 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    L.endingNow = code;
    function unblock() {
      if (Q) { Q.blocked = false; if (Q.endGuard && Q.endGuard.id === token) Q.endGuard = null; }
      if (L.endingNow === code) L.endingNow = null;
      // 終えられなかったときは「終えているところ」の印を外す（受講生がまた答えられるように）。外せなければ、つながるまでやり直す
      if (endingSet) L.clearEnding(code, { id: token });
    }
    // この処理の「終えているところ」の印がまだサーバーにあるか確かめる。ほかのタブ・窓で受け付けが元に戻された
    // （または別の終える処理に替わった）ときは、ここで終えるのをやめる（あとから始まったクイズや答えを締め切らない）
    function stillMine() {
      return fb().then(function (F) { return F.D.get(F.D.ref(F.db, 'rooms/' + code + '/info/ending')); }).then(function (sn) {
        if (endingId(sn.val()) !== token) {
          endingSet = false;   // 自分の印ではない：外さない
          var e = new Error('ほかのタブ・窓で答えの受け付けが元に戻されたため、報告を終えるのをやめました（報告は続いています）');
          e.aborted = true;
          throw e;
        }
      });
    }
    function finishLoop(n) {
      if (!Q || !Q.finishAll) return stillMine().then(function () { return true; });
      return stillMine().then(function () { return Q.finishAll(); }).then(function (ok) {
        if (!ok) return stillMine().then(function () { return false; });
        // 確かめているあいだに受け付けが始まったものがないか、もう一度確かめる
        return fb().then(function (F) { return F.D.get(F.D.ref(F.db, 'rooms/' + code + '/quiz')); }).then(function (sn) {
          var v = sn.val() || {};
          var left = Object.keys(v).filter(function (k) { return v[k] && (v[k].state === 'open' || v[k].graded === false); });
          if (!left.length) return true;
          return n < 3 ? finishLoop(n + 1) : false;
        });
      });
    }
    // まず「この授業を終えているところ」の印をサーバーに付ける。ほかのタブ・窓からも受け付けを始められなくなり、
    // 受講生の新しい答えもルールで受け付けなくなる（そのあとで、受け付けた答えをすべて採点してから閉じる）
    // 部屋の情報から、終えられない理由を調べる（この画面の授業でない・もう終わっている）。理由があれば Error、なければ null
    function notMine(i) {
      if (!i || identKey(identOf(i)) !== identKey(id0)) {
        L.roomGone(code, i ? 'replaced' : 'deleted', true);
        return new Error('この報告の記録は、ほかのタブ・窓で削除されています。' + (i ? '同じ番号で始まった別の報告は、この画面からは終えません。' : ''));
      }
      if (!i.active) {
        L.roomGone(code, 'ended', true);
        return new Error('この報告は、ほかのタブ・窓ですでに終えられています（もう一度終える必要はありません。復習の公開・公開の停止は「記録」タブからできます）');
      }
      return null;
    }
    return fb().then(function (F) {
      // 始める前に：サーバーの部屋が、この画面で始めた授業のままで、まだ終わっていないか確かめる
      return F.D.get(F.D.ref(F.db, 'rooms/' + code + '/info')).then(function (s) { var e = notMine(s.val()); if (e) throw e; return F; });
    }).then(function (F) {
      // 印は、ほかの終える処理の印がないとき（または3分より前に止まったままの古い印のとき）だけ付ける。
      // 同じ授業の終える処理は1つだけにする（ほかのタブ・窓の処理の印を上書きしない）
      endingSet = true;   // 書き込みが届いたかどうか分からないときも、外すほうに倒す（外すのは自分の番号の印だけ）
      // 印には授業の印（rid、以前の版は作った時刻）も入れる。ルールが、部屋の授業と同じで、まだ終わっていないときだけ通す
      // （確かめたあとで同じ番号の別の授業になっていても、その授業には印を付けられない）
      var mine = { t: L.now(), id: token }, other = null;
      if (rid0) mine.rid = rid0; else mine.cat = id0.cat;
      return F.D.runTransaction(F.D.ref(F.db, 'rooms/' + code + '/info/ending'), function (cur) {
        other = null;
        if (cur === null) return mine;
        if (endingId(cur) === token) return cur;
        if (L.now() - endingTime(cur) > 180000) return mine;   // 止まったままの古い印は引き継ぐ
        other = cur;
        return;   // ほかの終える処理が進んでいる：付けない
      }).then(function (res) {
        if (!res.committed || other) {
          endingSet = false;
          var e = new Error('ほかのタブ・窓で、この報告を終えているところです。そちらが終わるまで待ってください');
          e.busy = true;
          throw e;
        }
        // クイズを締め切る書き込みには、この印の番号も入れる（印がなくなっていれば、ルールで締め切れない）
        if (Q) Q.endGuard = { room: code, id: token };
      }, function (e) {
        if (!/permission/i.test((e && (e.code || e.message)) || '')) throw e;
        endingSet = false;   // ルールで断られた：印は付いていない
        return F.D.get(F.D.ref(F.db, 'rooms/' + code + '/info')).then(function (s) {
          throw notMine(s.val()) || e;
        });
      });
    }).then(function () { return finishLoop(0); }).then(function (ok) {
      if (!ok) throw new Error('クイズの採点を記録できなかったため、報告はまだ終えていません。インターネットにつながっているか確かめて、もう一度「この報告を終える」を押してください');
      return stillMine().then(fb).then(function (F) {
        // 最後にもう一度：ほかのタブで受け付けが始まっていても（印のあとは答えは入らない）、締め切りの状態にしておく
        return F.D.get(F.D.ref(F.db, 'rooms/' + code + '/quiz')).then(function (sn) { return { F: F, qz: sn.val() || {} }; });
      });
    }).catch(function (e) { unblock(); throw e; }).then(function (o) {
      var F = o.F, up = {};
      Object.keys(o.qz).forEach(function (k) {
        if (o.qz[k] && o.qz[k].state === 'open') { up['rooms/' + code + '/quiz/' + k + '/state'] = 'closed'; up['rooms/' + code + '/quiz/' + k + '/closedAt'] = F.D.serverTimestamp(); }
      });
      up['rooms/' + code + '/info/ending'] = null;
      // 「この番号の終える処理で閉じる」。ルールが、閉じる瞬間にこの番号の印が残っているときだけ通す
      // （確かめたあとで、ほかのタブ・窓で受け付けが元に戻されていたら、授業は閉じない）
      up['rooms/' + code + '/info/endedBy'] = token;
      if (rid0) { up['rooms/' + code + '/info/rid'] = rid0; up['index/' + code + '/rid'] = rid0; }   // 同じ授業のときだけ
      up['rooms/' + code + '/info/active'] = false;
      up['rooms/' + code + '/live'] = null;
      up['rooms/' + code + '/seen'] = null;
      up['rooms/' + code + '/quizNow'] = null;
      up['rooms/' + code + '/quizList'] = null;
      if (!review) {
        up['rooms/' + code + '/deck'] = null;
        up['rooms/' + code + '/assets'] = null;
        up['rooms/' + code + '/pages'] = null;
      }
      up['index/' + code + '/active'] = false;
      return F.D.update(F.D.ref(F.db), up).catch(function (e) {
        // ルールで断られたときは、印がまだ自分のものか確かめて、理由を伝える
        var denied = /permission/i.test((e && (e.code || e.message)) || '');
        return (denied ? stillMine() : Promise.resolve()).then(function () { throw e; }, function (e2) { throw e2; });
      }).catch(function (e) { unblock(); throw e; }).then(function () {
        // ここで授業の終了は確定。アプリの画面もすぐに「終わった」状態にする
        if (!review) forgetAssets(code);
        if (L.endingNow === code) L.endingNow = null;
        if (L.room === code) { stopIdent(); L.room = null; L.ident = null; }
        if (SA.quiz) { SA.quiz.reset(); SA.quiz.blocked = false; SA.quiz.endGuard = null; }
        forgetSaved(code, rid0);
        L.updateButton();
        if (!review) return 'ended';
        // 復習用の公開は別に行う。失敗しても授業は終わっているので、「記録」タブからやり直せる
        return L.publishReview(code, project, rid0).then(function () { return 'review'; }, function (e) {
          console.warn('復習用の公開', e);
          L.lastReviewError = { code: code, message: e.message || String(e) };
          return 'review-failed';
        });
      });
    });
  };
  /* 「終えているところ」の印は { t: 付けた時刻, id: 終える処理の番号 }（以前の版は時刻だけ） */
  function endingTime(en) { return en && typeof en === 'object' ? en.t || 0 : en || 0; }
  function endingId(en) { return en && typeof en === 'object' ? en.id || null : null; }
  L.endingInfo = function () { var en = L.info && L.info.ending; return en ? { t: endingTime(en), id: endingId(en), age: L.now() - endingTime(en) } : null; };
  /* 「終えているところ」の印を外す。opt.id と同じ番号の印だけを外す（ほかの終える処理が付けた印は外さない）。
     うまくいかなければ、少しずつ間をあけて外せるまでやり直す。戻り値：Promise（true＝外した、または外すものがなかった） */
  L.clearEnding = function (code, opt, n) {
    opt = opt || {}; n = n || 0;
    var key = code + '/' + (opt.id || '');
    clearTimeout((L._clearT || (L._clearT = {}))[key]);
    var mine = opt.id || null, other = false;
    return fb().then(function (F) {
      return F.D.runTransaction(F.D.ref(F.db, 'rooms/' + code + '/info/ending'), function (cur) {
        other = false;
        if (cur === null) return null;                 // まだ分からない・もうない：サーバーの値でもう一度呼ばれる
        if (endingId(cur) !== mine) { other = true; return; }   // ほかの終える処理の印：そのままにする
        return null;
      });
    }).then(function (res) {
      if (other) return 'other';   // ほかのタブ・窓で新しく終える処理が始まっている：受け付けは戻っていない
      if (L.info && L.room === code && L.info.ending && endingId(L.info.ending) === mine) delete L.info.ending;
      return true;
    }, function (e) {
      console.warn('「終えているところ」の印を外せませんでした', e);
      if (n === 0) UI.toast('参加者の答えの受け付けを元に戻せていません。つながったら自動で戻します（「参加者とつなぐ」画面から戻すこともできます）', 8000);
      L._clearT[key] = setTimeout(function () { L.clearEnding(code, opt, n + 1); }, Math.min(30000, 2000 * Math.pow(2, n)));
      return false;
    });
  };
  L.listRooms = function () {
    return fb().then(function (F) {
      return F.D.get(F.D.ref(F.db, 'index')).then(function (s) {
        var out = [];
        s.forEach(function (c) { var v = c.val(); v.code = c.key; out.push(v); });
        return out.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      });
    });
  };
  L.deleteRoom = function (code, expectRid) {
    // 削除しているあいだと削除したあとは、あとから戻ってきた処理（復習の公開など）をこの授業に書き込まない。
    // 印は授業の固有の番号（rid）で付ける（同じ部屋番号で新しく作った授業は止めない）
    var del = L.deleted || (L.deleted = {}), key = null;
    return Promise.all([L.roomIdent(code), fb().then(function (F) { return F.D.get(F.D.ref(F.db, 'index/' + code + '/rid')); })]).then(function (a) {
      var id = a[0], irid = a[1].val() || null, rid = id.rid;
      if (!id.rid && !id.cat) {
        // 部屋の中身がなく、一覧の項目だけが残っているとき：一覧の項目の rid で確かめて消す
        if (expectRid !== undefined && irid !== (expectRid || null)) throw new Error('この番号の報告は、あとから別の報告として作り直されています。一覧を開き直してください');
        rid = irid;
      } else sameClass(id, expectRid);
      key = rid || code;
      del[key] = true;
      return fb().then(function (F) {
        var up = {};
        up['rooms/' + code] = null;
        up['index/' + code] = null;
        // 「この授業（rid）を消す」という届けを同じ書き込みに入れる。サーバーのルールが、消す瞬間の部屋の rid と
        // 同じときだけ削除を通す（確かめてから届くまでのあいだに、同じ番号で別の授業が作られていても、その授業は消えない）
        if (rid) up['delReq/' + code] = rid;
        L._deleting = code;   // 自分で消すあいだは、見張りが「ほかのタブで削除された」と知らせないように
        return F.D.update(F.D.ref(F.db), up).catch(function (e) {
          if (L._deleting === code) L._deleting = null;
          if (/permission/i.test((e && (e.code || e.message)) || '')) throw new Error('この番号の報告は、あとから別の報告として作り直されています。一覧を開き直してください');
          throw e;
        });
      }).then(function () {
        forgetAssets(code, rid);
        if (L.room === code && identKey(L.ident) === identKey(id)) { stopIdent(); L.room = null; L.ident = null; forgetSaved(code, rid); L.updateButton(); }
        if (L._deleting === code) L._deleting = null;
      });
    }).catch(function (e) {
      // 削除できなかったときは、印を戻す（部屋と記録は残っているので、復習の公開などをまた使えるように）
      if (key) delete del[key];
      throw e;
    });
  };
  L.canPresent = function () { return !!(L.room && L.isAdmin && L.user); };
  /* 入室で入れてもらう番号の名前（部屋ごと。決めていない部屋・以前の部屋は「学籍番号」） */
  function sidLabelOf(info) {
    var s = String((info && info.sidLabel) || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12);
    return s || '学籍番号';
  }
  L.sidLabelOf = sidLabelOf;
  /* 授業のタブに出す「入室で入れてもらうもの」（パスワードは、この画面で作った部屋のものか、サーバーから読む） */
  function entryNote(info) {
    var items = [];
    if (info.askSid !== false) items.push(sidLabelOf(info));
    if (info.askNick !== false) items.push('ニックネーム');
    if (info.askPw) items.push('パスワード');
    var box = h('div', { class: 'live-entry-note' }, [h('span', { text: '入室で記入すること：' + (items.length ? items.join('・') : 'なし（「参加する」を押すだけ）') })]);
    if (info.askPw) {
      var known = L._pw && L._pw.code === L.room ? L._pw.pw : '';
      var pwEl = h('b', { class: 'live-pwshow', text: known || '…' });
      box.appendChild(h('span', { text: '　パスワード ' }));
      box.appendChild(pwEl);
      if (!known && L.room) {
        var code = L.room;
        fb().then(function (F) { return F.D.get(F.D.ref(F.db, 'rooms/' + code + '/secret/pw')); }).then(function (s) {
          if (L.room !== code) return;
          L._pw = { code: code, pw: s.val() || '' };
          pwEl.textContent = L._pw.pw || '（読めませんでした）';
        }).catch(function () { pwEl.textContent = '（読めませんでした）'; });
      }
    }
    return box;
  }
  /* 部屋（授業）を始めたときの教材。ほかの教材のスライドやクイズをこの部屋に送らないために使う */
  L.roomProject = function () {
    if (!L.room) return null;
    if (L.info && L.info.project) return L.info.project;
    try { var sv = JSON.parse(localStorage.getItem('sa-live-room') || 'null'); if (sv && sv.code === L.room && sv.project) return sv.project; } catch (e) { /* 無視 */ }
    return null;
  };
  L.isRoomProject = function (name) { var rp = L.roomProject(); return !rp || rp === name; };
  L.canPresentFor = function (name) { return L.canPresent() && L.isRoomProject(name); };
  /* 教材の名前を変えたとき、続いている授業の教材名も変える */
  L.renameProject = function (from, to) {
    if (!L.canPresent() || L.roomProject() !== from) return Promise.resolve();
    if (L.info) L.info.project = to;
    try { localStorage.setItem('sa-live-room', JSON.stringify({ code: L.room, project: to, rid: (L.ident && L.ident.rid) || null })); } catch (e) { /* 無視 */ }
    return fb().then(function (F) {
      var up = {};
      up['rooms/' + L.room + '/info/project'] = to;
      up['index/' + L.room + '/project'] = to;
      identUp(up, L.room, L.ident);   // この画面の授業のときだけ
      return F.D.update(F.D.ref(F.db), up);
    }).catch(function (e) { console.warn(e); });
  };
  L.updateButton = function () {
    var b = document.getElementById('tbLive');
    if (!b) return;
    var on = L.canPresent();
    b.classList.toggle('on', on);
    b.textContent = on ? '📱 参加者とつないでいます（部屋 ' + L.room + '）' : '📱 参加者とつなぐ';
  };
  /* アプリを開き直したとき、続いている授業があれば自動でつなぎ直す */
  L.autoResume = function () {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('sa-live-room') || 'null'); } catch (e) { /* 無視 */ }
    if (!saved) return;
    L.init().then(function () { return L.resume(); }).then(function () { L.updateButton(); if (SA.quiz) SA.quiz.resume(); }).catch(function () { /* つながらないときは何もしない */ });
  };
  L.deleteChat = function (id) {
    var code = L.room, rid = L.ident;
    return fb().then(function (F) { var up = {}; up['rooms/' + code + '/chat/' + id] = null; return F.D.update(F.D.ref(F.db), roomIdUp(up, code, rid)); });
  };
  L.recentChat = function (cb) {
    var off = function () {};
    fb().then(function (F) {
      off = F.D.onValue(F.D.query(roomRef(F, 'chat'), F.D.limitToLast(30)), function (s) {
        var out = [];
        s.forEach(function (c) { var v = c.val(); v.id = c.key; out.push(v); });
        cb(out.reverse());
      });
    });
    return function () { off(); };
  };

  /* ---------- 記録の出力（CSV） ---------- */
  function csv(rows) {
    return '﻿' + rows.map(function (r) {
      return r.map(function (v) { v = v == null ? '' : String(v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',');
    }).join('\r\n') + '\r\n';
  }
  /* 記録の保存先：保存のたびに保存するフォルダを選んでもらう（前回のフォルダから開く）。
     選べないブラウザでは null（これまでどおり教材のフォルダに保存する）。キャンセルしたら AbortError */
  L.canPickDir = function () { return typeof window.showDirectoryPicker === 'function'; };
  L.pickRecordDir = function () {
    if (!L.canPickDir()) return Promise.resolve(null);
    return window.showDirectoryPicker({ id: 'sa-records', mode: 'readwrite', startIn: 'documents' });
  };
  /* 1つのファイルを書く：dir（選んだフォルダ）があればそこへ、なければ教材のフォルダへ */
  function writeRecord(dir, projectName, name, text) {
    if (!dir) return SA.api.writeFile(projectName, name, text).then(function (res) { return res.path || name; });
    return dir.getFileHandle(name, { create: true }).then(function (fh) { return fh.createWritable(); }).then(function (w) {
      return w.write(new Blob([text], { type: 'text/csv' })).then(function () { return w.close(); });
    }).then(function () { return (dir.name ? dir.name + '\\' : '') + name; });
  }
  L._writeRecord = writeRecord;
  L.exportRoom = function (code, kinds, projectName, dir) {
    return fb().then(function (F) {
      var base = 'rooms/' + code + '/';
      // 選んだ記録に必要なところだけを読む（スライドや画像、クイズの途中経過などは読まない）
      var need = ['info', 'members'];
      if (kinds.chat) need.push('chat', 'likes');
      if (kinds.react) need.push('reactions');
      if (kinds.quiz) need.push('quiz', 'qb', 'fa', 'fr', 'es', 'vo');
      return Promise.all(need.map(function (k) { return F.D.get(F.D.ref(F.db, base + k)); })).then(function (snaps) {
        var V = {};
        need.forEach(function (k, i) { V[k] = snaps[i].val() || {}; });
        // 採点が済んでいない4択があれば、その答えだけを読む
        var pend = kinds.quiz ? Object.keys(V.quiz || {}).filter(function (q) { var z = V.quiz[q] || {}; return z.kind === 'choice' && z.graded !== true; }) : [];
        if (!pend.length) return V;
        V.qa = {};
        return Promise.all(pend.map(function (q) { return F.D.get(F.D.ref(F.db, base + 'qa/' + q)).then(function (sn) { V.qa[q] = sn.val() || {}; }); })).then(function () { return V; });
      }).then(function (V) {
        var info = V.info, members = V.members, chat = V.chat || {}, likes = V.likes || {}, reacts = V.reactions || {};
        var d = new Date(info.createdAt || Date.now()), z = function (n) { return ('0' + n).slice(-2); };
        var stamp = d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate());
        var files = [];
        function sidOf(uid) { return (members[uid] || {}).sid || ''; }
        function nickOf(uid) { return (members[uid] || {}).nick || ''; }
        var lab = sidLabelOf(info);   // 番号の列の名前（ふつうは学籍番号）
        if (kinds.attend) {
          var rows = [[lab, 'ニックネーム', '参加した時刻']];
          // 番号・ニックネームを入れてもらわなかった部屋では、その欄は空になる
          Object.keys(members).map(function (u) { return members[u]; }).sort(function (a, b) { return String(a.sid || '').localeCompare(String(b.sid || '')) || String(a.nick || '').localeCompare(String(b.nick || '')); })
            .forEach(function (m) { rows.push([m.sid || '', m.nick || '', SA.fmtTime(m.t, true)]); });
          files.push(['出席', rows]);
        }
        if (kinds.chat) {
          var rc = [['時刻', lab, 'ニックネーム', 'コメント', '👍の数', 'スライド']];
          Object.keys(chat).map(function (k) { var c = chat[k]; c.id = k; return c; }).sort(function (a, b) { return a.t - b.t; })
            .forEach(function (c) { rc.push([SA.fmtTime(c.t, true), sidOf(c.uid), nickOf(c.uid) || c.nick || '', c.text, Object.keys(likes[c.id] || {}).length, c.page || '']); });
          files.push(['チャット', rc]);
        }
        if (kinds.react) {
          var rr = [['時刻', lab, 'ニックネーム', 'リアクション', 'スライド']];
          Object.keys(reacts).map(function (k) { return reacts[k]; }).sort(function (a, b) { return a.t - b.t; })
            .forEach(function (x) { rr.push([SA.fmtTime(x.t, true), sidOf(x.uid), nickOf(x.uid), SA.reactionEmoji(x.k) + ' ' + SA.reactionLabel(x.k), x.page || '']); });
          files.push(['リアクション', rr]);
        }
        var target = projectName || (SA.editor && SA.editor.name);
        if (kinds.quiz && SA.quiz) files = files.concat(SA.quiz.exportRows({ quiz: V.quiz, qb: V.qb, fa: V.fa, fr: V.fr, es: V.es, vo: V.vo, qa: V.qa, sidLabel: lab }, members, stamp));
        var chain = Promise.resolve(), saved = [];
        files.forEach(function (f) {
          var name = '記録_' + stamp + '_' + code + '_' + f[0] + '.csv';
          chain = chain.then(function () { return writeRecord(dir, target, name, csv(f[1])).then(function (p) { saved.push(p); }); });
        });
        return chain.then(function () { return saved; });
      });
    });
  };

  /* 受講生とつなぐ機能のほかのファイル（live-*.js）から使うもの */
  LI.fb = fb;
  LI.roomRef = roomRef;
  LI.attOk = attOk;
  LI.identKey = identKey;
  LI.assetKey = assetKey;
  LI.roomIdUp = roomIdUp;
  LI.PW_RE = PW_RE;
  LI.revCacheKey = revCacheKey;
  LI.sidLabelOf = sidLabelOf;
  LI.entryNote = entryNote;
  LI.csv = csv;
  LI.writeRecord = writeRecord;
})();
