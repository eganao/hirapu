/* ひらぷ：クイズ・問題演習（穴埋め・4択クイズ・記述・投票）
   （1）このファイル：穴埋めの取り出し、受け付けの開始・締め切りと採点（答えは発表者のパソコンだけが持つ）、記録（CSV）の行
   （2）編集画面：右のパネルと「問題の編集」ダイアログ → quiz-edit.js
   （3）発表中：クイズのスライドの上のボタンと表示、ランキング、左下の「🎯」の一覧 → quiz-present.js */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui;
  var Q = SA.quiz = {};
  var L = SA.live;
  /* クイズは、役割ごとにファイルを分けている（quiz.js・quiz-edit.js・quiz-present.js）。
     ファイルどうしで使い合うものは QI に入れる */
  var QI = Q.internal = {};

  function norm(s) { return SA.normAnswer(s); }   // 表記ゆれをそろえて比べる（core.js）
  Q.norm = norm;
  var shuffle = SA.shuffle;

  /* =========================================================
     スライドの穴埋めを取り出す（4択クイズを作るとき・穴埋めの採点で使う）
     ========================================================= */
  /* 穴埋め1つ1つを見分ける鍵：表示の番号（中表紙ごとに①から振り直す）は重なることがあるので、
     穴埋めのID を使う（「同じ番号にする」でつないだ穴埋めは、つなぎ先のID） */
  function blankKeys(ctx) {
    var rec = {}, pos = {};
    (ctx.blankOrder || []).forEach(function (r, i) { if (!rec[r.bid]) { rec[r.bid] = r; pos[r.bid] = i; } });
    function canon(bid) {
      var r = rec[bid], k = 0;
      while (r && r.link && rec[r.link] && rec[r.link].n === r.n && rec[r.link] !== r && k++ < 30) { bid = r.link; r = rec[bid]; }
      return bid;
    }
    return { canon: canon, pos: function (bid) { return pos[bid] == null ? 1e9 : pos[bid]; } };
  }
  Q.blankItems = function (p, only) {
    var ctx = SA.computeContext(p), out = [], seen = {}, K = blankKeys(ctx);
    p.slides.forEach(function (s, idx) {
      if (only ? only.indexOf(idx) < 0 : s.hidden) return;
      var nums = {};
      (ctx.slideBlanks[idx] || []).forEach(function (b) { nums[b.bid] = b.n; });
      function scan(html) {
        if (!html || html.indexOf('sa-blank') < 0) return;
        var box = document.createElement('div');
        box.innerHTML = html;
        // 穴埋めごとに、いちばん内側の段落（表のセルで段落がないときはセル全体）を問題文にする
        box.querySelectorAll('.sa-blank').forEach(function (b) {
          var para = b.parentElement ? b.parentElement.closest('p, li, td, div') : null;
          if (!para || !box.contains(para)) para = box;
          (function () {
            var bid = b.getAttribute('data-bid'), n = nums[bid], key = K.canon(bid);
            // 番号を付与しない穴埋め（n が 0）は、問題にしない
            if (!n || seen[key]) return;
            seen[key] = true;
            var ans = b.textContent;
            var c = para.cloneNode(true);
            c.querySelectorAll('.sa-blank').forEach(function (x) { x.textContent = x.getAttribute('data-bid') === bid ? '（　　）' : x.textContent; });
            out.push({ n: n, key: key, pos: K.pos(bid), answer: ans, text: (c.textContent || '').replace(/\s+/g, ' ').trim(), heading: s.heading || '', idx: idx });
          })();
        });
      }
      s.elements.forEach(function (el) {
        if (el.type === 'table') el.rows.forEach(function (r) { r.forEach(function (cell) { scan(cell.html); }); });
        else scan(el.html);
      });
    });
    // スライドに出てくる順に並べ、問題の通し番号（1, 2, 3…）を付ける。穴埋めクイズではこの番号を使う
    out.sort(function (a, b) { return a.pos - b.pos; });
    out.forEach(function (it, i) { it.k = i + 1; });
    return out;
  };
  /* 穴埋めクイズで使う番号：穴埋めのID → 通し番号 */
  function fillNumbers(p, ctx, items) {
    var K = blankKeys(ctx), kOf = {};
    items.forEach(function (it) { kOf[it.key] = it.k; });
    return function (bid) { return kOf[K.canon(bid)]; };
  }
  /* 穴埋め：このファイルの中で問題にするスライドの範囲（番号の並び） */
  Q.rangeIdx = function (p, q) {
    var a = -1, b = -1;
    p.slides.forEach(function (s, i) { if (s.id === q.fromId) a = i; if (s.id === q.toId) b = i; });
    if (a < 0 || b < 0) return [];
    if (a > b) { var t = a; a = b; b = t; }
    var out = [];
    for (var i = a; i <= b; i++) if (p.slides[i].type === 'body') out.push(i);
    return out;
  };
  Q.inFillRange = function (p, id) {
    for (var i = 0; i < p.slides.length; i++) {
      var s = p.slides[i];
      if (s.type !== 'quiz' || !s.quiz || s.quiz.kind !== 'fill' || s.quiz.src !== 'self') continue;
      var r = Q.rangeIdx(p, s.quiz);
      for (var k = 0; k < r.length; k++) if (p.slides[r[k]].id === id) return true;
    }
    return false;
  };
  /* 穴埋めのもとになるスライドをそろえる（範囲のスライドは、非表示でも使う） */
  /* 問題がない（作り方が決まっていない）ことによる失敗の印。読み込みの失敗とは区別する */
  function noItems(msg) { var e = new Error(msg); e.noItems = true; return e; }
  Q.fillSource = function (q, project, assetBase) {
    if (q.src === 'file') {
      if (!q.source) return Promise.reject(noItems('もとにするファイルが選ばれていません'));
      return SA.api.load(q.source).then(function (p) {
        p = SA.upgradeProject(p);
        var idxs = [];
        p.slides.forEach(function (s, i) { if (!s.hidden && s.type === 'body') idxs.push(i); });
        return { p: p, idxs: idxs, base: SA.api.assetBase(q.source), prefix: q.source + '/' };
      });
    }
    var p = SA.clone(project), idxs = Q.rangeIdx(p, q);
    if (!idxs.length) return Promise.reject(noItems('問題にするスライドの範囲が決まっていません'));
    idxs.forEach(function (i) { p.slides[i].hidden = false; });
    return Promise.resolve({ p: p, idxs: idxs, base: assetBase || '', prefix: '' });
  };
  function slideLabel(p, ctx, i) {
    var s = p.slides[i], bl = (ctx.slideBlanks[i] || []).filter(function (b) { return !b.box && !b.nonum; }).length;
    return (s.hidden ? '（非表示）' : ctx.pageOf[i] + '枚目') + '：' + (s.type === 'body' ? (s.heading || '（見出しなし）') : s.type === 'quiz' ? 'クイズ' : s.type === 'section' ? '中表紙 ' + (s.sectionTitle || '') : '表紙') + (bl ? '（穴埋め ' + bl + '）' : '');
  }

  /* 穴埋めから4択の問題を作る（ほかの穴埋めの語句をまちがいの選択肢にする） */
  Q.questionsFromBlanks = function (items) {
    var answers = [];
    items.forEach(function (it) { if (answers.indexOf(it.answer) < 0) answers.push(it.answer); });
    return items.filter(function (it) { return it.answer && it.text; }).map(function (it) {
      var others = shuffle(answers.filter(function (a) { return a !== it.answer; }))
        .sort(function (a, b) { return Math.abs(a.length - it.answer.length) - Math.abs(b.length - it.answer.length); }).slice(0, 3);
      var choices = shuffle([it.answer].concat(others));
      return { id: SA.uid('q'), text: (it.heading ? '【' + it.heading + '】' : '') + it.text, choices: choices, answer: choices.indexOf(it.answer) };
    });
  };

  /* 4択の問題で、受講生が答えられないもの（正解の選択肢が空欄など）。戻り値：[{ i: 何問目（0から）, empty: 全部空欄か, msg }]
     受講生の画面では空欄の選択肢を出さないので、正解が空欄だと、どれを押しても正解にならない */
  Q.choiceProblems = function (questions) {
    var out = [];
    (questions || []).forEach(function (x, i) {
      var ch = (x.choices || []).map(function (c) { return String(c == null ? '' : c).trim(); });
      var filled = ch.filter(Boolean).length, text = String(x.text || '').trim(), msg = [];
      if (!text && !filled) msg.push('問題文と選択肢が空欄です');
      else {
        if (!text) msg.push('問題文が空欄です');
        if (filled < 2) msg.push('選択肢を2つ以上入れてください');
        if (!(x.answer >= 0 && x.answer < ch.length && ch[x.answer])) msg.push('正解（○）にした選択肢が空欄です');
      }
      if (msg.length) out.push({ i: i, empty: !text && !filled, msg: msg.join('・') });
    });
    return out;
  };
  function choiceOk(x) { return !Q.choiceProblems([x]).length; }
  function problemText(list) { return list.map(function (pr) { return '第' + (pr.i + 1) + '問（' + pr.msg + '）'; }).join('、'); }

  /* =========================================================
     受け付けと採点（スライドの位置とは関係なく、クイズごとに受け付けのオン・オフができる）
     ・受け付け中のクイズは、発表していないとき（編集画面）でも採点を続ける
     ========================================================= */
  var engines = {};   // qid → 受け付け・採点の状態
  function engineOf(qid) { return engines[qid]; }
  var nicks = {}, nickOff = null;
  function fb() { return SA.fbLoad(); }
  function roomPath(F, p, room) { return F.D.ref(F.db, 'rooms/' + (room || L.room) + (p ? '/' + p : '')); }
  /* 採点の処理は、その処理を始めたときの部屋（r.room）だけに読み書きする（授業を切り替えても、前の授業の結果が次の部屋に入らないように） */
  function rp(F, r, p) { return roomPath(F, p, r.room); }
  /* 授業を終えた・切り替えたあとに戻ってきた処理は捨てる */
  function alive(r) { return !!r && !r.dead; }
  /* 書き込みに授業の固有の番号（rid）も入れる。部屋番号が別の授業で使い回されていたら、ルールで書き込めない */
  /* 以前の版で作った授業（rid なし）は、部屋を作った時刻（ルールで変えられない）を入れて同じ授業か確かめる */
  function withRid(r, up) { if (r && r.rid) up['info/rid'] = r.rid; else if (r && r.cat) up['info/createdAt'] = r.cat; return up; }
  /* この画面で始めた（開いた）授業の印（live.js の L.ident）。同じ番号の別の授業の情報（L.info）では上書きされない */
  function curRid() { return L.ident ? L.ident.rid || null : (L.info && L.info.rid) || null; }
  function curCat() { return L.ident ? (!L.ident.rid && L.ident.cat) || null : (!curRid() && L.info && L.info.createdAt) || null; }
  /* 授業を終える処理のあいだ（live.js が { room, id } を入れる）：締め切りの書き込みに、その処理の「終えているところ」の印の番号を入れる。
     ほかのタブ・窓で受け付けが元に戻されていたら（印がなければ）、ルールで締め切れない（あとから始まったクイズを締め切らない） */
  Q.endGuard = null;
  function guardUp(room, up, pre) { if (Q.endGuard && Q.endGuard.room === room) up[(pre || '') + 'info/ending/id'] = Q.endGuard.id; return up; }
  function nickOf(uid, r) { return (r && r.nicks && r.nicks[uid]) || nicks[uid] || (L.att && L.att.nicks && L.att.nicks[uid]) || ''; }
  function esc(t) { return SA.esc(String(t == null ? '' : t)); }
  function E() { return SA.editor; }
  /* 開いている教材が、いまの授業（部屋）の教材のときだけ、そのクイズを扱う */
  function roomEditor() { var e = E(); return e && e.p && (!L.room || L.isRoomProject(e.name)) ? e : null; }
  function quizSlides() { var e = roomEditor(); return e ? e.p.slides.filter(function (s) { return s.type === 'quiz'; }) : []; }
  function defOf(qid) { var e = roomEditor(); if (!e) return null; for (var i = 0; i < e.p.slides.length; i++) if (e.p.slides[i].id === qid && e.p.slides[i].type === 'quiz') return e.p.slides[i]; return null; }
  Q.state = function (qid) { var r = engines[qid]; return r ? r.state : 'none'; };
  Q.list = function () {
    return quizSlides().map(function (s) { var q = SA.normalizeQuiz(s.quiz), r = engines[s.id]; return { qid: s.id, kind: q.kind, title: q.title || SA.quizKindName(q.kind), state: Q.state(s.id), hidden: s.hidden, failed: !!(r && r.state === 'closing' && r.gradeFailed && !r.finishing) }; });
  };
  var listeners = [];
  Q.onChange = function (fn) { listeners.push(fn); return function () { listeners = listeners.filter(function (f) { return f !== fn; }); }; };
  function notify(qid) {
    listeners.slice().forEach(function (f) { try { f(qid); } catch (e) { console.warn(e); } });
    QI.redrawPresent(qid);
  }
  function watchNicks(F) {
    if (nickOff) return;
    nickOff = F.D.onValue(roomPath(F, 'members'), function (s) { var nk = {}; s.forEach(function (c) { nk[c.key] = (c.val() || {}).nick || ''; }); nicks = nk; });
  }

  /* 穴埋め：問題のスライドを答えを隠して送る準備をする */
  function prepareFill(q, proj, base, room, own) {
    var e = E();
    return Promise.all([Q.fillSource(q, proj || e.p, base != null ? base : e.assetBase), fb()]).then(function (r) {
      var src = r[0], p = src.p, F = r[1], ctx = SA.computeContext(p);
      // 問題の番号は、このクイズの中の通し番号（中表紙ごとに①から振り直していても重ならないように）
      var items = Q.blankItems(p, src.idxs), answers = {}, kOf = fillNumbers(p, ctx, items);
      items.forEach(function (it) { answers[it.k] = it.answer; });
      var slides = [], jobs = [], used = {};
      src.idxs.forEach(function (idx) {
        var s = p.slides[idx];
        var bl = (ctx.slideBlanks[idx] || []).filter(function (b) { return !b.nonum; });
        if (!bl.length) return;
        SA.stripNoNumBlanks(s);   // 番号なしの穴埋めは問題ではないので、ふつうの文字で見せる
        var inputs = [], nums = {};
        bl.forEach(function (b) {
          var k = kOf(b.bid);
          if (k == null) return;
          nums[b.bid] = k;
          if (answers[k] != null && !used[k]) { used[k] = true; inputs.push(k); }
        });
        jobs.push(L._prepareSlide(s, {}, src.base, F, src.prefix, room, own).then(function (ps) {
          slides.push({ o: idx, slide: ps, page: ctx.pageOf[idx] || 0, sec: ctx.sectionOf[idx], blankNums: nums, inputs: inputs });
        }));
      });
      return Promise.all(jobs).then(function () {
        if (!Object.keys(answers).length) throw noItems('問題にする穴埋めがありません');
        slides.sort(function (a, b) { return a.o - b.o; });
        return {
          answers: answers,
          fill: {
            deck: SA.clone({ design: p.design, bullets: p.bullets, meta: p.meta, anim: p.anim || null, options: p.options, toc: ctx.toc, total: ctx.total }),
            slides: slides.map(function (x) { return { slide: x.slide, page: x.page, sec: x.sec, blankNums: x.blankNums, inputs: x.inputs, o: x.o }; }),
            nums: Object.keys(answers).map(Number).sort(function (a, b) { return a - b; })
          }
        };
      });
    });
  }
  /* 記述：解答画面に出すスライドを送る準備（穴埋めは答えを開いた状態。画像は授業の部屋に送る） */
  function prepareEssaySlides(q, own) {
    var e = E(), ids = (q.showSlides || []).filter(Boolean);
    if (!e || !ids.length) return Promise.resolve(null);
    var p = SA.clone(e.p), ctx = SA.computeContext(p);
    return fb().then(function (F) {
      var slides = [], jobs = [];
      ids.forEach(function (id) {
        var idx = -1;
        p.slides.forEach(function (x, i) { if (x.id === id) idx = i; });
        if (idx < 0 || p.slides[idx].type === 'quiz') return;   // 消したスライドは出さない
        var rev = {}, nums = {};
        (ctx.slideBlanks[idx] || []).forEach(function (b) { rev[b.bid] = true; nums[b.bid] = b.n; });
        jobs.push(L._prepareSlide(p.slides[idx], rev, e.assetBase, F, '', undefined, own).then(function (ps) {
          slides.push({ slide: ps, page: ctx.pageOf[idx] || 0, sec: ctx.sectionOf[idx], blankNums: nums, o: idx, rev: 1 });
        }));
      });
      return Promise.all(jobs).then(function () {
        if (!slides.length) return null;
        slides.sort(function (a, b) { return a.o - b.o; });
        return { deck: SA.clone({ design: p.design, bullets: p.bullets, meta: p.meta, anim: null, options: p.options, toc: ctx.toc, total: ctx.total }), slides: slides };
      });
    });
  }
  /* 授業のあとの復習用：答えつきの問題（受講生のスマホで採点する練習用） */
  /* own：その公開の印（live.js の publishReview）。読み込めなかった穴埋め練習のもとの教材を own.missSrc に集める */
  Q.practiceData = function (p, base, room, own) {
    var out = {}, jobs = [];
    p.slides.forEach(function (s, i) {
      if (s.type !== 'quiz') return;
      var q = SA.normalizeQuiz(s.quiz), title = q.title || SA.quizKindName(q.kind);
      var okQs = q.kind === 'choice' ? q.questions.filter(choiceOk) : [];   // 答えられない問題は練習に出さない
      if (q.kind === 'choice' && okQs.length) {
        out[s.id] = { kind: 'choice', title: title, order: i, limit: q.limit, shuffle: !!q.shuffle, n: okQs.length,
          questions: okQs.map(function (x) { return { text: x.text, choices: x.choices.slice(), answer: x.answer }; }) };
      } else if (q.kind === 'fill') {
        jobs.push(prepareFill(q, p, base, room, own).then(function (pd) { out[s.id] = { kind: 'fill', title: title, order: i, fill: pd.fill, answers: pd.answers, n: pd.fill.nums.length }; }).catch(function (e) {
          if (e && e.noItems) return;   // 問題がないものは出さない
          // もとの教材を読み込めなかった：告知なしに抜かず、公開する側に知らせる（ルールで断られたときは、そのまま公開を止める）
          if (own && !/permission/i.test((e && (e.code || e.message)) || '')) { (own.missSrc || (own.missSrc = [])).push('「' + title + '」' + (q.src === 'file' ? '（もとの資料「' + q.source + '」）' : '')); return; }
          if (own) throw e;
        }));
      }
    });
    return Promise.all(jobs).then(function () { return out; });
  };

  /* HTML書き出し用：答えつきの問題（書き出したHTMLの中で、自分で解いて答え合わせする。得点は保存しない）
     戻り値：{ quiz: { スライドのID: 問題 }, images: { 画像のキー: 読み込むURL }, problems: [入れられなかったクイズ] }
     images は、穴埋めのもとがほかの教材のときのその教材の画像（この教材の画像は、書き出しの画像といっしょに入る） */
  Q.exportData = function (p, base) {
    var out = {}, images = {}, problems = [], jobs = [];
    p.slides.forEach(function (s) {
      if (s.type !== 'quiz') return;
      var q = SA.normalizeQuiz(s.quiz), title = q.title || SA.quizKindName(q.kind);
      if (q.kind === 'choice') {
        // 答えられない問題（正解の選択肢が空欄など）は入れずに、書き出したあとで知らせる（何も書いていない問題は黙って除く）
        var qs = q.questions.filter(choiceOk), bad = Q.choiceProblems(q.questions).filter(function (x) { return !x.empty; });
        if (qs.length) out[s.id] = { kind: 'choice', title: title, limit: q.limit || 10, shuffle: !!q.shuffle, questions: qs.map(function (x) { return { text: x.text, choices: x.choices.slice(), answer: x.answer }; }) };
        if (!qs.length) problems.push('「' + title + '」（答えられる問題がありません' + (bad.length ? '：' + problemText(bad) : '') + '）');
        else if (bad.length) problems.push('「' + title + '」の ' + problemText(bad) + ' は入れていません（ほかの問題は解けます）');
      } else if (q.kind === 'essay') {
        out[s.id] = { kind: 'essay', title: title, prompt: q.prompt || '', maxLen: q.maxLen || 400 };
      } else if (q.kind === 'fill') {
        jobs.push(exportFill(q, p, base, images).then(function (pd) {
          out[s.id] = { kind: 'fill', title: title, fill: pd.fill, answers: pd.answers, n: pd.fill.nums.length };
        }).catch(function (e) {
          problems.push('「' + title + '」（' + ((e && e.noItems && e.message) || ('もとの資料「' + (q.source || '') + '」を読み込めませんでした')) + '）');
        }));
      }
    });
    return Promise.all(jobs).then(function () { return { quiz: out, images: images, problems: problems }; });
  };
  function exportFill(q, proj, base, images) {
    return Q.fillSource(q, proj, base).then(function (src) {
      var p = src.p, ctx = SA.computeContext(p);
      var items = Q.blankItems(p, src.idxs), answers = {}, kOf = fillNumbers(p, ctx, items);
      items.forEach(function (it) { answers[it.k] = it.answer; });
      if (!Object.keys(answers).length) throw noItems('問題にする穴埋めがありません');
      var mask = L._maskHtml || function (x) { return x; };
      var slides = [], used = {};
      src.idxs.forEach(function (idx) {
        var bl = (ctx.slideBlanks[idx] || []).filter(function (b) { return !b.nonum; });
        if (!bl.length) return;
        var inputs = [], nums = {};
        bl.forEach(function (b) {
          var k = kOf(b.bid);
          if (k == null) return;
          nums[b.bid] = k;
          if (answers[k] != null && !used[k]) { used[k] = true; inputs.push(k); }
        });
        var sl = SA.stripNoNumBlanks(SA.clone(p.slides[idx]));
        sl.notes = '';
        sl.elements.forEach(function (el) {
          // 穴埋めの語句は、枠の幅だけ残して隠す（スライドの絵に答えが出ないように）
          if (el.type === 'table') el.rows.forEach(function (r) { r.forEach(function (c) { c.html = mask(c.html); }); });
          else if (el.html) el.html = mask(el.html);
          // ほかの教材の画像：この教材の画像と名前が重ならないキーにする
          if (src.prefix && el.type === 'image' && el.src && !/^(data:|https?:)/.test(el.src)) {
            var key = 'qz:' + src.prefix + el.src;
            images[key] = src.base + el.src;
            el.src = key;
          }
        });
        slides.push({ slide: sl, page: ctx.pageOf[idx] || 0, sec: ctx.sectionOf[idx], blankNums: nums, inputs: inputs, o: idx });
      });
      return {
        answers: answers,
        fill: {
          deck: SA.clone({ design: p.design, bullets: p.bullets, meta: p.meta, anim: null, options: p.options, toc: ctx.toc, total: ctx.total }),
          slides: slides,
          nums: Object.keys(answers).map(Number).sort(function (a, b) { return a - b; })
        }
      };
    });
  }

  /* 穴埋めの答えだけを求める（アプリを開き直したときなど） */
  function fillAnswersOnly(q, p, base) {
    var e = E();
    return Q.fillSource(q, p || e.p, p ? base : e.assetBase).then(function (src) {
      var answers = {};
      Q.blankItems(src.p, src.idxs).forEach(function (it) { answers[it.k] = it.answer; });
      return answers;
    });
  }

  /* 受け付けを始める */
  /* opts.allowMissing：穴埋めの問題の画像が読み込めなくても、その画像を除いて受け付けを始める（発表者が選んだとき） */
  Q.open = function (qid, opts) {
    if (!L.canPresent()) { UI.toast('「📱 参加者とつなぐ」で報告を始めてから使えます'); return Promise.resolve(false); }
    if (E() && E().name && !L.isRoomProject(E().name)) { UI.toast('いまの報告は「' + L.roomProject() + '」で始めたものなので、ほかの資料のクイズは受け付けられません', 6000); return Promise.resolve(false); }
    var s = defOf(qid);
    if (!s) return Promise.resolve(false);
    var q = SA.normalizeQuiz(s.quiz);
    if (Q.blocked) { UI.toast('報告を終えているところなので、受け付けは始められません', 5000); return Promise.resolve(false); }
    var r = engines[qid];
    if (!r || r.dead || r.room !== L.room) { r = { qid: qid, unsub: [], room: L.room, rid: curRid(), cat: curCat() }; }
    engines[qid] = r;
    // 受け付けを始めたときの授業。問題の画像は、この授業にだけ送る（準備のあいだに授業が切り替わっても、次の授業には送らない）
    var cls = { room: L.room, id: { rid: curRid(), cat: curCat() }, miss: [], missKeys: {}, allowMissing: !!(opts && opts.allowMissing) };
    var prevQ = r.q, prevFill = r.fillAnswers, prevKeyed = r.keyed;
    r.state = 'opening'; r.final = false;
    notify(qid);
    var key = null;
    return r.opening = fb().then(function (F) {
      return Promise.all([F.D.get(rp(F, r, 'qkey/' + qid)), F.D.get(rp(F, r, 'info'))]).then(function (sn) {
        var info = sn[1].val() || {};
        // ほかのタブ・窓でこの授業を終えているところ（または終えた）なら、受け付けは始めない
        if (info.ending || info.active === false) throw new Error('この報告は終えているところか、すでに終わっています');
        key = sn[0].val(); return F;
      });
    }).then(function (F) {
      if (key && key.q) {
        // 2回目以降の受け付け：最初に受け付けたときの内容で再開する（受け付けた答えの点数が変わらないように）
        applyKey(r, key);
        if (stableStr(gradingPart(q)) !== stableStr(gradingPart(r.q)) || q.kind !== r.q.kind) UI.toast('資料のクイズは直してありますが、この報告ではすでに答えを受け付けているので、最初に受け付けたときの内容で再開します', 8000);
        q = r.q;
      } else {
        r.q = q; r.keyed = false;
      }
      var meta = { kind: q.kind, title: q.title || '', state: 'open', openedAt: F.D.serverTimestamp(), closedAt: null, answers: null, graded: null };
      var ready;
      if (q.kind === 'choice') {
        if (!q.questions.length) throw new Error('問題がありません（「問題を編集…」で作ってください）');
        // 答えられない問題があれば始めない（受講生がどれを押しても正解にならないため）。すでに答えを受け付けたクイズの再開は除く
        var bad = key && key.q ? [] : Q.choiceProblems(q.questions);
        if (bad.length) throw new Error('答えられない問題があるため、受け付けは始めていません：' + problemText(bad) + '。「問題を編集…」で直してください');
        var qs = q.questions.map(function (x) { return { text: x.text, choices: x.choices.slice() }; });
        meta.questions = qs; meta.n = qs.length; meta.limit = q.limit; meta.topN = q.topN; meta.shuffle = !!q.shuffle;
        meta.nl = 1;   // この発表者アプリは「時間制限なし」の挑戦を採点できる（受講生のページは、これがあるときだけ選べるようにする）
        ready = Promise.resolve();
      } else if (q.kind === 'essay') {
        meta.prompt = q.prompt || ''; meta.maxLen = q.maxLen || 400; meta.showNames = !!q.showNames;
        // 解答画面に出すスライド：画像も送る。読み込めない画像があれば、穴埋めと同じように発表者に選んでもらう
        ready = prepareEssaySlides(q, cls).then(function (es) {
          if (cls.miss.length && !cls.allowMissing) {
            var names = cls.miss.filter(function (x, i, a) { return a.indexOf(x) === i; }).map(function (x) { return String(x).split('/').pop(); });
            var me = new Error('解答画面に出すスライドの次の画像を読み込めなかったため、受け付けは始めていません：' + names.slice(0, 5).join('、') + (names.length > 5 ? ' ほか' + (names.length - 5) + '件' : ''));
            me.missing = names;
            throw me;
          }
          meta.essay = es;
        });
      } else if (q.kind === 'vote') {
        var its = (q.items || []).map(function (x) { return String(x || '').trim(); });
        if (its.filter(Boolean).length < 2) throw new Error('選択肢が2つ以上ありません（「投票の内容を編集…」で入れてください）');
        if (its.some(function (x) { return !x; }) && !(key && key.q)) throw new Error('空欄の選択肢があります（「投票の内容を編集…」で直してください）');
        meta.prompt = q.prompt || ''; meta.items = its; meta.multi = !!q.multi; meta.showStudents = !!q.showStudents; meta.tally = null;
        ready = Promise.resolve();
      } else if (key && key.q) {
        // 穴埋め：受講生に送った問題（スライド）はそのまま使う
        meta.n = Object.keys(r.fillAnswers || {}).length;
        ready = Promise.resolve();
      } else {
        ready = prepareFill(q, null, null, undefined, cls).then(function (pd) {
          // 読み込めない画像があれば、受け付けは始めない（画像が欠けたまま問題を作らない）。発表者に知らせて選んでもらう
          if (cls.miss.length && !cls.allowMissing) {
            var names = cls.miss.filter(function (x, i, a) { return a.indexOf(x) === i; }).map(function (x) { return String(x).split('/').pop(); });
            var me = new Error('問題の次の画像を読み込めなかったため、受け付けは始めていません：' + names.slice(0, 5).join('、') + (names.length > 5 ? ' ほか' + (names.length - 5) + '件' : ''));
            me.missing = names;
            throw me;
          }
          r.fillAnswers = pd.answers; meta.fill = pd.fill; meta.n = pd.fill.nums.length;
        });
      }
      return ready.then(function () {
        if (!alive(r) || r.room !== L.room || L._identKey({ rid: curRid(), cat: curCat() }) !== L._identKey(cls.id)) throw new Error('報告が切り替わりました');
        var e = E(), up = {};
        Object.keys(meta).forEach(function (k) { up['quiz/' + qid + '/' + k] = meta[k]; });
        if (!(key && key.q)) up['qkey/' + qid] = keyOf(r);
        // no：同じ種類の中で何番目か（受講生のスマホのボタンに「穴埋め②」のように出す。スライドの右上と同じ）
        up['quizList/' + qid] = { kind: q.kind, title: q.title || SA.quizKindName(q.kind), state: 'open', order: e.p.slides.indexOf(s), no: SA.quizNo(e.p, e.p.slides.indexOf(s)) || null, nl: q.kind === 'choice' ? 1 : null, t: F.D.serverTimestamp() };
        return F.D.update(rp(F, r), withRid(r, up)).then(function () {
          r.state = 'open'; r.openedAt = Date.now(); r.resumed = true;
          watchNicks(F);
          listen(F, r);
          notify(qid);
          return true;
        });
      });
    }).catch(function (e) {
      if (!key) { r.q = prevQ || r.q; r.fillAnswers = prevFill; r.keyed = prevKeyed; }
      r.state = r.wasOpen ? 'closed' : 'none';
      notify(qid);
      var denied = /permission/i.test((e && (e.code || e.message)) || '');
      if (e && e.missing && !cls.allowMissing && L.room === cls.room) {
        // 読み込めない画像がある：やり直すか、その画像を除いて始めるかを選んでもらう
        return UI.confirm(e.message + '。\n\n画像を確かめてから、もう一度「受け付けを始める」を押してください。このまま、読み込めない画像を除いて受け付けを始めることもできます。除いて始めますか？', '除いて始める').then(function (ok) {
          return ok && L.room === cls.room ? Q.open(qid, { allowMissing: true }) : false;
        });
      }
      UI.toast('受け付けを始められませんでした：' + (denied ? 'この報告は終えているところか、すでに終わっています' : e.message), 6000);
      return false;
    });
  };
  /* ---------- 出題時の内容（正解・採点の設定を含む） ----------
     受け付けを始めたときに rooms/{部屋}/qkey/{クイズ} に保存する（発表者だけが読める）。
     採点の再開・締め切りのあとの採点・受け付けの再開では、教材ではなくこの内容を使う
     （授業の途中で教材を直しても、すでに受け付けた答えの点数が変わらないように） */
  function plainMap(v) { var o = {}; if (v) Object.keys(v).forEach(function (k) { if (v[k] != null) o[k] = v[k]; }); return o; }
  function keyOf(r) { var k = { q: SA.clone(r.q), t: Date.now() }; if (r.q.kind === 'fill') k.fillAnswers = SA.clone(r.fillAnswers || {}); return k; }
  function applyKey(r, k) {
    var q = SA.clone(k.q);
    if (q.questions) q.questions = (Array.isArray(q.questions) ? q.questions : Object.keys(q.questions).sort(function (a, b) { return a - b; }).map(function (i) { return q.questions[i]; }))
      .filter(Boolean).map(function (x) { x.choices = Array.isArray(x.choices) ? x.choices : Object.keys(x.choices || {}).sort(function (a, b) { return a - b; }).map(function (i) { return x.choices[i]; }); return x; });
    r.q = SA.normalizeQuiz(q);
    if (r.q.kind === 'fill') r.fillAnswers = plainMap(k.fillAnswers);
    r.keyed = true;
  }
  function stableStr(o) {
    if (Array.isArray(o)) return '[' + o.map(stableStr).join(',') + ']';
    if (o && typeof o === 'object') return '{' + Object.keys(o).sort().map(function (k) { return JSON.stringify(k) + ':' + stableStr(o[k]); }).join(',') + '}';
    return JSON.stringify(o === undefined ? null : o);
  }
  function gradingPart(q) {
    if (q.kind === 'choice') return { qs: (q.questions || []).map(function (x) { return [x.text, x.choices, x.answer]; }), limit: q.limit };
    if (q.kind === 'vote') return { items: q.items, multi: !!q.multi };
    return { kind: q.kind };
  }

  /* 締め切る。締め切ったあと、受け付けた答えをすべて読み直して採点し、最後の順位を記録する */
  Q.close = function (qid) {
    var r = engines[qid];
    if (!r) return Promise.resolve(true);
    if (r.state === 'closing' && r.finishing) return r.finishing;
    if (r.state !== 'open') return Promise.resolve(r.state === 'closed');
    r.state = 'closing';
    notify(qid);
    return fb().then(function (F) {
      var guarded = !!(Q.endGuard && Q.endGuard.room === r.room);
      return F.D.update(rp(F, r), guardUp(r.room, withRid(r, closeUpdate(F, r)))).then(function () {
        // ここから先は受講生は答えを書き込めない（ルールで受け付け中のときだけ書ける）
        stopListen(r);
        r.wasOpen = true;
        return finishGrade(F, r);
      }, function (e) {
        r.state = 'open';
        notify(qid);
        // 授業を終える処理のあいだに断られたときは、その処理が理由を伝える
        if (!guarded) UI.toast('締め切れませんでした：' + e.message, 6000);
        return false;
      });
    }).catch(function (e) { console.warn(e); return false; });
  };
  function closeUpdate(F, r) {
    var up = {}, q = r.q, qid = r.qid;
    up['quiz/' + qid + '/state'] = 'closed';
    up['quiz/' + qid + '/closedAt'] = F.D.serverTimestamp();
    up['quiz/' + qid + '/graded'] = q.kind === 'essay';   // 締め切ったあとの採点（投票は集計）が済んだら true にする
    // 締め切ったら、答えを受講生に見せる
    if (q.kind === 'choice') up['quiz/' + qid + '/answers'] = q.questions.map(function (x) { return x.answer; });
    if (q.kind === 'fill' && r.fillAnswers) up['quiz/' + qid + '/answers'] = r.fillAnswers;
    up['quizList/' + qid + '/state'] = 'closed';
    return up;
  }
  /* 締め切ったあとの採点：受け付けた答えをすべて読み直して採点し、最後の順位を記録する。
     全部記録できてから「締め切り」にする。うまくいかなければ「採点中」のまま、少しあとで自動でやり直す
     （「もう一度採点する」で今すぐやり直すこともできる）。戻り値：Promise（true＝済んだ） */
  function finishGrade(F, r) {
    if (r.finishing) return r.finishing;
    clearTimeout(r.finalT);
    r.state = 'closing';
    notify(r.qid);
    r.finishing = finalGrade(F, r).then(function (ok) {
      if (!alive(r)) throw new Error('報告が切り替わったため、採点を止めました');
      if (!ok) throw new Error('採点の結果の一部を記録できませんでした');
      // 採点が済んだ印と、採点に使った正解を一緒に記録する（保留からの採点でも、CSVの正解欄が空にならないように）
      var up = {};
      up['quiz/' + r.qid + '/graded'] = true;
      if (r.q.kind === 'choice') up['quiz/' + r.qid + '/answers'] = r.q.questions.map(function (x) { return x.answer; });
      if (r.q.kind === 'fill' && r.fillAnswers) up['quiz/' + r.qid + '/answers'] = r.fillAnswers;
      return F.D.update(rp(F, r), withRid(r, up));
    }).then(function () {
      r.finishing = null; r.gradeFailed = false;
      r.state = 'closed';
      notify(r.qid);
      return true;
    }, function (e) {
      console.warn('締め切ったあとの採点', e);
      r.finishing = null;
      if (!alive(r)) return false;
      r.gradeFailed = true;
      if (r.noRetry) return false;   // 「記録」からの採点は、その場で結果を知らせる
      notify(r.qid);
      UI.toast('締め切ったあとの採点を終えられませんでした（' + (e.message || e) + '）。少しあとで自動でもう一度試します', 7000);
      r.finalT = setTimeout(function () { if (alive(r) && r.state === 'closing') finishGrade(F, r); }, 8000);
      return false;
    });
    return r.finishing;
  }
  Q.retryGrade = function (qid) {
    var r = engines[qid];
    if (!r || r.state !== 'closing' || r.finishing) return Promise.resolve(false);
    return fb().then(function (F) { return finishGrade(F, r); });
  };
  function ensureState(r) {
    ['shown', 'ans', 'res', 'best', 'tries', 'qbSent', 'subs', 'fillRes', 'essays', 'votes'].forEach(function (k) { r[k] = r[k] || {}; });
  }
  function finalGrade(F, r) {
    var D = F.D, qid = r.qid;
    ensureState(r);
    if (r.q.kind === 'choice') {
      return Promise.all([D.get(rp(F, r, 'qs/' + qid)), D.get(rp(F, r, 'qa/' + qid))]).then(function (sn) {
        var S = sn[0].val() || {}, A = sn[1].val() || {};
        Object.keys(A).forEach(function (uid) { r.ans[uid] = A[uid] || {}; r.shown[uid] = S[uid] || r.shown[uid] || {}; });
        return Promise.all(Object.keys(A).map(function (uid) { return gradeUser(F, r, uid); }));
      }).then(function (oks) {
        clearTimeout(r.rankT); r.rankT = null;
        r.rankSent = null;   // 最後の順位は必ず書き直す
        return writeRank(F, r).then(function (ok) { return ok && oks.indexOf(false) < 0; });
      });
    }
    if (r.q.kind === 'vote') {
      // 投票：すべての票を読み直して集計し、受講生に見せる設定なら結果を記録する
      return D.get(rp(F, r, 'vo/' + qid)).then(function (sn) {
        var v = sn.val() || {};
        r.votes = {};
        Object.keys(v).forEach(function (uid) { r.votes[uid] = v[uid]; });
        notify(qid);
        if (!r.q.showStudents) return true;
        var up = {}; up['quiz/' + qid + '/tally'] = Q.tally(r.q, r.votes);
        return F.D.update(rp(F, r), withRid(r, up)).then(function () { return true; });
      });
    }
    if (r.q.kind === 'fill') {
      if (!r.fillAnswers) return Promise.reject(new Error('穴埋めの答えが分かりません'));
      return D.get(rp(F, r, 'fa/' + qid)).then(function (sn) {
        var v = sn.val() || {};
        return Promise.all(Object.keys(v).map(function (uid) { r.subs[uid] = v[uid]; return gradeFill(F, r, uid); }));
      }).then(function (oks) { return oks.indexOf(false) < 0; });
    }
    return Promise.resolve(true);
  }
  /* 授業を終えるとき：受け付け中のクイズをすべて締め切り、採点が済んでいないものも採点する。
     教材が開いていなくても、授業の教材を読み込んで採点する。戻り値：Promise（true＝すべて済んだ） */
  Q.finishAll = function () {
    if (!L.canPresent()) return Promise.resolve(true);
    var room = L.room, rid = curRid(), cat = curCat();
    // 受け付けを始めている途中のクイズがあれば、それが済んでから（締め切りの対象に入れるため）
    var opening = Object.keys(engines).map(function (k) { return engines[k]; }).filter(function (r) { return r.state === 'opening' && r.opening; }).map(function (r) { return r.opening.catch(function () {}); });
    return Promise.all(opening).then(fb).then(function (F) {
      return F.D.get(roomPath(F, 'quiz', room)).then(function (sn) {
        var v = sn.val() || {};
        var need = Object.keys(v).filter(function (qid) { var x = v[qid] || {}; return x.state === 'open' || x.graded === false || (engines[qid] && engines[qid].room === room && engines[qid].state === 'closing'); });
        if (!need.length) return true;
        var defs = null;   // 教材は、出題時の内容が保存されていないクイズがあるときだけ読む
        function getDefs() {
          if (!defs) defs = roomDefs().catch(function (e) { console.warn('資料を読み込めませんでした', e); return null; });
          return defs;
        }
        return Promise.all(need.map(function (qid) {
          var r = engines[qid] && engines[qid].room === room && !engines[qid].dead ? engines[qid] : null, st = (v[qid] || {}).state;
          var prep = r ? Promise.resolve(r) : F.D.get(roomPath(F, 'qkey/' + qid, room)).then(function (ks) {
            var key = ks.val();
            var nr = { qid: qid, room: room, rid: rid, cat: cat, unsub: [], wasOpen: true, resumed: true, state: st === 'open' ? 'open' : 'closing' };
            if (key && key.q) { applyKey(nr, key); return nr; }
            return getDefs().then(function (d) {
              var s = d && d.slides.filter(function (x) { return x.id === qid && x.type === 'quiz'; })[0];
              if (!s) return null;
              nr.q = SA.normalizeQuiz(s.quiz);
              return (nr.q.kind === 'fill' ? fillAnswersOnly(nr.q, d.p, d.base).then(function (a) { nr.fillAnswers = a; }) : Promise.resolve()).then(function () { return nr; });
            });
          });
          return prep.then(function (rr) {
            if (!rr) return holdGrading(F, qid, v[qid] || {}, room);
            if (L.room !== room) return false;
            if (!engines[qid] || engines[qid].room !== room || engines[qid].dead) engines[qid] = rr;
            r = engines[qid];
            ensureState(r);
            if (r.state === 'open') return Q.close(qid);
            if (r.finishing) return r.finishing;
            return finishGrade(F, r);
          });
        })).then(function (oks) { return oks.indexOf(false) < 0; });
      });
    });
  };
  /* 「記録」タブから：終わった授業で、採点が保留・未完了のクイズを採点する。
     出題時の内容（qkey）があればそれで、なければ授業の教材（projectName）を読み込んで採点する。
     戻り値：Promise（{ done: 採点できた数, left: できなかった数 }） */
  Q.regradeRoom = function (code, projectName, expectRid) {
    return fb().then(function (F) {
      // 授業の印（rid と作った時刻）は、部屋の情報の1回の読み込みから取り、そのあとでクイズと参加者を読む
      // （あいだに部屋番号が使い回されても、書き込みにはこの印を入れるので、別の授業には書き込めない）
      return F.D.get(roomPath(F, 'info', code)).then(function (is) {
        return Promise.all([F.D.get(roomPath(F, 'quiz', code)), F.D.get(roomPath(F, 'members', code))]).then(function (x) { return [x[0], x[1], is]; });
      }).then(function (sn) {
        var v = sn[0].val() || {}, mem = sn[1].val() || {}, nk = {}, inf = sn[2].val() || {}, rid = inf.rid || null, cat = rid ? null : inf.createdAt || null;
        if (!rid && !cat) throw new Error('この報告の記録は見つかりません（削除されたようです）。一覧を開き直してください');
        // expectRid が null のときは「rid のない以前の版の授業」（あとから作られた授業には rid がある）
        if (expectRid !== undefined && rid !== (expectRid || null)) throw new Error('この番号の報告は、あとから別の報告として作り直されています。一覧を開き直してください');
        // 一覧の印の書き込みにも、部屋の印（rid、以前の版は作った時刻）を入れる。別の授業になっていれば書き込めない
        function idxUp(val) { var u = {}; u['index/' + code + '/pendingGrade'] = val; L._identUp(u, code, { rid: rid, cat: cat }); return F.D.update(F.D.ref(F.db), u); }
        Object.keys(mem).forEach(function (u) { nk[u] = (mem[u] || {}).nick || ''; });
        var need = Object.keys(v).filter(function (qid) { var g = (v[qid] || {}).graded; return g === 'pending' || g === false; });
        if (!need.length) return idxUp(null).then(function () { return { done: 0, left: 0 }; });
        var defs = null;
        function getDefs() {
          if (!defs) defs = (projectName ? SA.api.load(projectName).then(function (p) { p = SA.upgradeProject(p); return { p: p, slides: p.slides, base: SA.api.assetBase(projectName) }; }) : Promise.reject(new Error('資料が分かりません'))).catch(function (e) { console.warn(e); return null; });
          return defs;
        }
        return Promise.all(need.map(function (qid) {
          var r = { qid: qid, room: code, rid: rid, cat: cat, unsub: [], wasOpen: true, resumed: true, state: 'closing', nicks: nk, noRetry: true };
          return F.D.get(roomPath(F, 'qkey/' + qid, code)).then(function (ks) {
            var key = ks.val();
            if (key && key.q) { applyKey(r, key); return r; }
            return getDefs().then(function (d) {
              var s = d && d.slides.filter(function (x) { return x.id === qid && x.type === 'quiz'; })[0];
              if (!s) return null;
              r.q = SA.normalizeQuiz(s.quiz);
              return (r.q.kind === 'fill' ? fillAnswersOnly(r.q, d.p, d.base).then(function (a) { r.fillAnswers = a; }) : Promise.resolve()).then(function () { return r; });
            });
          }).then(function (rr) {
            if (!rr) return false;
            ensureState(rr);
            return finishGrade(F, rr).then(function (ok) { rr.dead = true; return ok; });   // 終わったら、やり直しの予約も止める
          }).catch(function (e) { console.warn(e); r.dead = true; return false; });
        })).then(function (oks) {
          var done = oks.filter(Boolean).length, left = oks.length - done;
          return (left ? Promise.resolve() : idxUp(null)).then(function () { return { done: done, left: left }; });
        });
      });
    });
  };
  /* 採点に使う内容が分からないクイズ（教材を読み込めない・教材から消された）は、
     受け付けだけを止めて、受講生の答えはそのまま残す（採点は保留。記録のCSVには答えが入る） */
  function holdGrading(F, qid, x, room) {
    // 採点の保留と、「記録」タブで あとから採点するための印を、一度の書き込みで保存する
    var up = {}, pre = 'rooms/' + room + '/';
    up[pre + 'quiz/' + qid + '/state'] = 'closed';
    up[pre + 'quiz/' + qid + '/closedAt'] = F.D.serverTimestamp();
    up[pre + 'quiz/' + qid + '/graded'] = 'pending';
    up[pre + 'quizList/' + qid + '/state'] = 'closed';
    up['index/' + room + '/pendingGrade'] = true;
    if (curRid() && room === L.room) { up[pre + 'info/rid'] = curRid(); up['index/' + room + '/rid'] = curRid(); }
    else if (curCat() && room === L.room) up[pre + 'info/createdAt'] = curCat();
    guardUp(room, up, pre);
    return F.D.update(F.D.ref(F.db), up).then(function () {
      UI.toast('「' + (x.title || 'クイズ') + '」は採点に使う内容が分からなかったため、受け付けだけ止めました（参加者の答えは残っています。採点は保留です）', 9000);
      return true;
    }, function (e) { console.warn(e); return false; });
  }
  /* 授業の教材のスライド（開いていれば編集中のもの、開いていなければ読み込む） */
  function roomDefs() {
    var e = roomEditor();
    if (e) return Promise.resolve({ p: e.p, slides: e.p.slides, base: e.assetBase });
    var name = L.roomProject();
    if (!name) return Promise.resolve({ p: null, slides: [], base: '' });
    return SA.api.load(name).then(function (p) { p = SA.upgradeProject(p); return { p: p, slides: p.slides, base: SA.api.assetBase(name) }; });
  }
  Q.toggle = function (qid) {
    var st = Q.state(qid);
    if (st === 'closing') return Q.retryGrade(qid);   // 採点を記録できていないときは、もう一度採点する
    if (st === 'opening') return Promise.resolve();
    return st === 'open' ? Q.close(qid) : Q.open(qid);
  };

  /* アプリを開き直したとき：受け付け中のクイズの採点を再開する */
  /* 続いている授業の受け付けと採点を再開する。教材が開いていなくても、出題時の内容（qkey）で再開する。
     クイズごとの確認がすべて済んでから「再開済み」にし、失敗したら少しあとで自動でやり直す */
  Q.resume = function () {
    if (!L.canPresent() || Q._resumed === L.room || Q._resuming === L.room) return;
    var room = L.room;
    Q._resuming = room;
    clearTimeout(Q._resumeT);
    fb().then(function (F) {
      return F.D.get(roomPath(F, 'quizList', room)).then(function (sn) {
        var v = sn.val() || {};
        return Promise.all(Object.keys(v).map(function (qid) { return resumeOne(F, qid, v[qid] || {}, room); }));
      }).then(function (res) {
        if (L.room !== room) return;
        // 以前の版で受け付けたクイズで、教材がまだ開かれていないものがあれば、教材を開いたときにもう一度
        if (res.indexOf('wait') < 0) Q._resumed = room;
        notify();
      });
    }).catch(function (e) {
      console.warn('採点の再開', e);
      if (L.room === room) {
        UI.toast('クイズの受け付け・採点の再開を確かめられませんでした。少しあとで自動でもう一度試します', 6000);
        Q._resumeT = setTimeout(function () { Q.resume(); }, 8000);
      }
    }).then(function () { if (Q._resuming === room) Q._resuming = null; });
  };
  function resumeOne(F, qid, it, room) {
    var cur = engines[qid];
    if (cur && cur.room === room && !cur.dead && (cur.resumed || cur.state === 'opening' || cur.state === 'closing')) return Promise.resolve('ok');
    return Promise.all([F.D.get(roomPath(F, 'qkey/' + qid, room)), F.D.get(roomPath(F, 'quiz/' + qid + '/graded', room))]).then(function (sn) {
      var key = sn[0].val(), graded = sn[1].val();
      var r = engines[qid] && engines[qid].room === room && !engines[qid].dead ? engines[qid] : { qid: qid, unsub: [], room: room, rid: curRid(), cat: curCat() }, pre;
      if (key && key.q) { applyKey(r, key); pre = Promise.resolve(); }
      else {
        // 以前の版で受け付けたクイズ（出題時の内容が保存されていない）は、教材から読む
        var s = defOf(qid);
        if (!s) return 'wait';
        r.q = SA.normalizeQuiz(s.quiz);
        pre = r.q.kind === 'fill' ? fillAnswersOnly(r.q).then(function (a) { r.fillAnswers = a; }) : Promise.resolve();
      }
      return pre.then(function () {
        if (L.room !== room) return 'stale';   // 確かめているあいだに授業が切り替わった
        if (engines[qid] && engines[qid] !== r && engines[qid].resumed) return 'ok';
        if (engines[qid] && engines[qid] !== r) { engines[qid].dead = true; stopListen(engines[qid]); }
        engines[qid] = r;
        r.wasOpen = true;
        ensureState(r);
        if (it.state === 'open') {
          r.state = 'open'; r.openedAt = Date.now();
          watchNicks(F);
          listen(F, r);
        } else if (graded === false) {
          finishGrade(F, r);   // 締め切ったあとの採点が済んでいない
        } else {
          r.state = 'closed';
          loadResults(F, r);
        }
        r.resumed = true;
        notify(qid);
        return 'ok';
      });
    });
  }
  /* 採点が済んだクイズの結果（順位・穴埋めの成績・記述）を、発表者の画面に表示するために読み込む */
  function loadResults(F, r, tries) {
    var D = F.D, qid = r.qid, kind = r.q.kind, job;
    if (!alive(r)) return Promise.resolve();
    if (r.room === L.room) watchNicks(F);
    if (kind === 'choice') {
      job = Promise.all([D.get(rp(F, r, 'rank/' + qid)), D.get(rp(F, r, 'qb/' + qid))]).then(function (sn) {
        var rank = sn[0].val(), qb = sn[1].val() || {};
        Object.keys(qb).forEach(function (uid) { if (qb[uid]) { r.best[uid] = qb[uid].best || 0; r.tries[uid] = qb[uid].tries || 0; r.qbSent[uid] = qbOf(qb[uid]); } });
        if (rank) { if (rank.top && !Array.isArray(rank.top)) rank.top = Object.keys(rank.top).map(function (k) { return rank.top[k]; }); r.rank = rank; r.rankSent = JSON.stringify(rank); }
      });
    } else if (kind === 'fill') {
      job = Promise.all([D.get(rp(F, r, 'fa/' + qid)), D.get(rp(F, r, 'fr/' + qid))]).then(function (sn) {
        var fa = sn[0].val() || {}, fr = sn[1].val() || {};
        Object.keys(fa).forEach(function (uid) { r.subs[uid] = fa[uid]; });
        // 採点の結果は、いちばん新しい提出（時刻 t が同じ）のものだけを使う（古い提出の採点を集計に入れない）
        Object.keys(fr).forEach(function (uid) {
          var x = fr[uid];
          if (!x || (x.t != null && fa[uid] && fa[uid].t != null && x.t !== fa[uid].t)) return;
          r.fillRes[uid] = { score: x.score || 0, n: x.n || 0, ok: plainMap(x.ok), done: x.done === true, t: x.t };
        });
      });
    } else if (kind === 'vote') {
      job = D.get(rp(F, r, 'vo/' + qid)).then(function (sn) { var v = sn.val() || {}; r.votes = r.votes || {}; Object.keys(v).forEach(function (uid) { r.votes[uid] = v[uid]; }); });
    } else {
      job = D.get(rp(F, r, 'es/' + qid)).then(function (sn) { var v = sn.val() || {}; Object.keys(v).forEach(function (uid) { r.essays[uid] = v[uid]; }); });
    }
    return job.then(function () { notify(qid); }, function (e) {
      console.warn('結果の読み込み', e);
      if ((tries || 0) < 5) setTimeout(function () { if (alive(r)) loadResults(F, r, (tries || 0) + 1); }, 5000);
    });
  }
  /* 投票の集計：選択肢ごとの人数と、投票した人数。票は「0,2」のような選んだ番号（0から）の並び */
  Q.voteChoices = function (v, nItems, multi) {
    var out = [];
    String((v && v.c) || '').split(',').forEach(function (x) { var i = parseInt(x, 10); if (i >= 0 && i < nItems && out.indexOf(i) < 0) out.push(i); });
    out.sort(function (a, b) { return a - b; });
    return multi ? out : out.slice(0, 1);
  };
  Q.tally = function (q, votes) {
    var n = (q.items || []).length, counts = (q.items || []).map(function () { return 0; }), voters = 0;
    Object.keys(votes || {}).forEach(function (u) {
      var cs = Q.voteChoices(votes[u], n, q.multi);
      if (!cs.length) return;
      voters++;
      cs.forEach(function (i) { counts[i]++; });
    });
    return { counts: counts, n: voters };
  };
  Q._engine = function (qid) { return engines[qid]; };   // 動作確認用
  Q.reset = function () {
    Object.keys(engines).forEach(function (k) {
      var r = engines[k];
      r.dead = true;   // このあとに戻ってきた処理は捨てる
      stopListen(r);
      clearTimeout(r.finalT);
      Object.keys(r.retryT || {}).forEach(function (u) { clearTimeout(r.retryT[u]); });
    });
    clearTimeout(Q._resumeT);
    engines = {}; Q._resumed = null; Q._resuming = null; if (nickOff) { nickOff(); nickOff = null; } notify(); };
  function stopListen(r) { (r.unsub || []).forEach(function (u) { try { u(); } catch (e) { /* 無視 */ } }); r.unsub = []; clearTimeout(r.rankT); r.rankT = null; }

  /* ---------- 受講生の答えを受け取り、採点する ---------- */
  function listen(F, r) {
    stopListen(r);
    var q = r.q, D = F.D, qid = r.qid;
    if (q.kind === 'choice') {
      // 採点結果は 受講生 → 挑戦 → 問題 の順に持つ（1人分の集計で、ほかの人の結果まで見なくてすむように）
      r.shown = {}; r.ans = {}; r.res = r.res || {}; r.best = r.best || {}; r.tries = r.tries || {}; r.qbSent = r.qbSent || {};
      D.get(rp(F, r, 'qr/' + qid)).then(function (s) {
        if (!alive(r) || r.state !== 'open') return;   // 読み込みのあいだに締め切った・授業を終えた
        var v = s.val() || {};
        Object.keys(v).forEach(function (uid) {
          var U = r.res[uid] || (r.res[uid] = {});
          Object.keys(v[uid] || {}).forEach(function (att) {
            var A = v[uid][att];
            if (!A) return;
            Object.keys(A).forEach(function (qi) { if (A[qi]) (U[att] || (U[att] = {}))[qi] = A[qi]; });
          });
          r.qbSent[uid] = qbOf(recomputeBest(r, uid));
        });
        var onShown = function (s) { r.shown[s.key] = s.val() || {}; gradeUser(F, r, s.key); };
        var onAns = function (s) { r.ans[s.key] = s.val() || {}; gradeUser(F, r, s.key); };
        r.unsub.push(D.onChildAdded(rp(F, r, 'qs/' + qid), onShown));
        r.unsub.push(D.onChildChanged(rp(F, r, 'qs/' + qid), onShown));
        r.unsub.push(D.onChildAdded(rp(F, r, 'qa/' + qid), onAns));
        r.unsub.push(D.onChildChanged(rp(F, r, 'qa/' + qid), onAns));
        scheduleRank(F, r);
      }).catch(function (e) {
        console.warn('採点の準備', e);
        setTimeout(function () { if (alive(r) && r.state === 'open' && !r.unsub.length) listen(F, r); }, 5000);
      });
    } else if (q.kind === 'fill') {
      r.subs = r.subs || {}; r.fillRes = r.fillRes || {};
      var onFill = function (s) { r.subs[s.key] = s.val(); gradeFill(F, r, s.key); };
      r.unsub.push(D.onChildAdded(rp(F, r, 'fa/' + qid), onFill));
      r.unsub.push(D.onChildChanged(rp(F, r, 'fa/' + qid), onFill));
    } else if (q.kind === 'vote') {
      r.votes = r.votes || {};
      var onVote = function (s) { r.votes[s.key] = s.val(); notify(qid); };
      r.unsub.push(D.onChildAdded(rp(F, r, 'vo/' + qid), onVote));
      r.unsub.push(D.onChildChanged(rp(F, r, 'vo/' + qid), onVote));
    } else {
      r.essays = r.essays || {};
      var onEs = function (s) { r.essays[s.key] = s.val(); notify(qid); };
      r.unsub.push(D.onChildAdded(rp(F, r, 'es/' + qid), onEs));
      r.unsub.push(D.onChildChanged(rp(F, r, 'es/' + qid), onEs));
    }
  }
  /* 4択の「時間制限なし」（画面の読み上げを使う人向け）：受講生のページは、この挑戦の番号を 9001 から付ける。
     時間を問わず、正解なら100点（速さ・連続正解のボーナスなし）。最高得点とランキングには入れず、別に記録する（qb の nlBest＝最高の正解数、nlTries＝挑戦回数） */
  var NL_ATT = 9000;
  function isNl(att) { return +att > NL_ATT; }
  /* 4択：1人分の答えを、答えた順に採点しなおす（連続正解のボーナスのため） */
  /* 1人分の答えを、答えた順に採点しなおす（連続正解のボーナスのため）。
     書き込みが成功してから、手元の記録（送った結果・最高点）を確定する。失敗したら少しあとでやり直す。
     戻り値：Promise（true＝記録できた／変わりなし、false＝記録できなかった） */
  function calcUser(r, uid) {
    var q = r.q, limit = (q.limit || 10) * 1000, A = r.ans[uid] || {}, S = r.shown[uid] || {}, out = {};
    Object.keys(A).forEach(function (att) {
      var list = [], Aa = A[att] || {}, Sa = S[att] || {};
      Object.keys(Aa).forEach(function (qi) {
        var a = Aa[qi], sh = Sa[qi];
        if (!a || !sh) return; // 出題の記録がまだ届いていない
        list.push({ qi: String(qi), c: a.c, t: a.t, el: Math.max(0, a.t - sh.t) });
      });
      list.sort(function (x, y) { return x.t - y.t; });
      var streak = 0, nl = isNl(att);
      list.forEach(function (x) {
        var qq = q.questions[+x.qi];
        var ok = !!qq && x.c === qq.answer && (nl || x.el <= limit + 2000);
        if (nl) { (out[att] || (out[att] = {}))[x.qi] = { ok: ok, p: ok ? 100 : 0, a: qq ? qq.answer : -1, s: 0, nl: true }; return; }
        streak = ok ? streak + 1 : 0;
        var p = ok ? 100 + Math.round(100 * Math.max(0, 1 - x.el / limit)) + Math.min(50, 10 * (streak - 1)) : 0;
        (out[att] || (out[att] = {}))[x.qi] = { ok: ok, p: p, a: qq ? qq.answer : -1, s: streak };
      });
    });
    return out;
  }
  function bestOf(U) {
    var best = 0, tries = 0, nlBest = 0, nlTries = 0;
    Object.keys(U).forEach(function (att) {
      var R = U[att] || {}, keys = Object.keys(R).filter(function (k) { return R[k]; }), sum = 0, okN = 0;
      if (!keys.length) return;
      keys.forEach(function (qi) { sum += R[qi].p || 0; if (R[qi].ok) okN++; });
      if (isNl(att)) { nlTries++; nlBest = Math.max(nlBest, okN); return; }
      tries++;
      best = Math.max(best, sum);
    });
    return { best: best, tries: tries, nlBest: nlBest, nlTries: nlTries };
  }
  /* qb に書く内容（時間制限なしの挑戦があるときだけ、その記録も入れる） */
  function qbOf(b) { var o = { best: b.best || 0, tries: b.tries || 0 }; if (b.nlTries) { o.nlBest = b.nlBest || 0; o.nlTries = b.nlTries; } return o; }
  function sameQb(a, b) { return !!a && !!b && a.best === b.best && a.tries === b.tries && (a.nlBest || 0) === (b.nlBest || 0) && (a.nlTries || 0) === (b.nlTries || 0); }
  function sameRes(a, b) { return !!a && !!b && a.p === b.p && a.ok === b.ok && a.s === b.s && a.a === b.a && !!a.nl === !!b.nl; }
  function gradeUser(F, r, uid) {
    var calc = calcUser(r, uid), U = r.res[uid] || {}, up = {}, merged = {};
    Object.keys(U).forEach(function (att) { merged[att] = Object.assign({}, U[att]); });
    Object.keys(calc).forEach(function (att) {
      Object.keys(calc[att]).forEach(function (qi) {
        var res = calc[att][qi];
        (merged[att] || (merged[att] = {}))[qi] = res;
        if (!sameRes((U[att] || {})[qi], res)) up['qr/' + r.qid + '/' + uid + '/' + att + '/' + qi] = res;
      });
    });
    var b = bestOf(merged), prev = r.qbSent[uid], qb = qbOf(b);
    if (!sameQb(prev, qb)) up['qb/' + r.qid + '/' + uid] = qb;
    if (!Object.keys(up).length) { r.best[uid] = b.best; r.tries[uid] = b.tries; return Promise.resolve(true); }
    if (!alive(r)) return Promise.resolve(false);
    return F.D.update(rp(F, r), withRid(r, up)).then(function () {
      r.res[uid] = merged;
      r.qbSent[uid] = qb;
      r.best[uid] = b.best; r.tries[uid] = b.tries;
      r.failed && delete r.failed[uid];
      scheduleRank(F, r);
      return true;
    }, function (e) {
      console.warn('採点結果を記録できませんでした', e);
      (r.failed || (r.failed = {}))[uid] = true;
      clearTimeout((r.retryT || (r.retryT = {}))[uid]);
      r.retryT[uid] = setTimeout(function () { if (alive(r)) gradeUser(F, r, uid); }, 4000);
      return false;
    });
  }
  /* 読み込んだ記録から、1人分の最高点と挑戦回数を出す */
  function recomputeBest(r, uid) {
    var b = bestOf(r.res[uid] || {});
    r.best[uid] = b.best; r.tries[uid] = b.tries;
    return b;
  }
  /* 順位を書き込む（同じ内容なら書かない）。失敗したら少しあとでやり直す */
  function writeRank(F, r) {
    if (!alive(r)) return Promise.resolve(false);
    var rank = rankData(r), js = JSON.stringify(rank);
    r.rank = rank;
    notify(r.qid);
    if (js === r.rankSent) return Promise.resolve(true);
    var ru = {}; ru['rank/' + r.qid] = rank;
    return F.D.update(rp(F, r), withRid(r, ru)).then(function () { r.rankSent = js; return true; }, function (e) {
      console.warn('順位を記録できませんでした', e);
      r.rankSent = null;
      setTimeout(function () { if (alive(r)) scheduleRank(F, r); }, 4000);
      return false;
    });
  }
  function scheduleRank(F, r) {
    if (r.rankT) return;
    r.rankT = setTimeout(function () { r.rankT = null; if (alive(r)) writeRank(F, r); }, 700);
  }
  function rankData(r) {
    // 時間制限なしの挑戦だけの人（ふつうの挑戦がない人）は、ランキングに入れない
    var arr = Object.keys(r.best || {}).filter(function (uid) { return (r.tries || {})[uid] > 0; }).map(function (uid) { return { uid: uid, score: r.best[uid] }; }).sort(function (a, b) { return b.score - a.score; });
    var topN = r.q.topN == null ? 3 : r.q.topN, tries = 0;
    Object.keys(r.tries || {}).forEach(function (u) { tries += r.tries[u]; });
    return {
      top: arr.slice(0, Math.max(topN, 0)).map(function (x) { return { nick: nickOf(x.uid, r) || '（名前なし）', score: x.score }; }),
      scores: arr.map(function (x) { return x.score; }),
      players: arr.length, tries: tries, topN: topN
    };
  }
  /* 穴埋め：提出された答えを採点する。
     受講生が「解答を終了」したとき（done）は、まちがえた番号の正解（c）もその受講生にだけ送る
     （終了したあとは、ルールで答えを出し直せないので、正解を見てから直すことはできない） */
  function gradeFill(F, r, uid) {
    if (!r.fillAnswers) return Promise.resolve(true);
    var sub = r.subs[uid] || {}, a = sub.a || {}, ok = {}, score = 0, n = 0, c = {}, done = sub.done === true;
    Object.keys(r.fillAnswers).forEach(function (k) {
      n++;
      var good = norm(a[k]) !== '' && norm(a[k]) === norm(r.fillAnswers[k]);
      ok[k] = good;
      if (good) score++;
      else if (done && r.fillAnswers[k] != null) c[k] = String(r.fillAnswers[k]);
    });
    var res = { score: score, n: n, ok: ok, t: sub.t || 0 };
    if (done) { res.done = true; if (Object.keys(c).length) res.c = c; }
    if (!alive(r)) return Promise.resolve(false);
    // この画面で、もっと新しい提出をすでに採点していれば書かない（古い採点で上書きしない）
    var prev = r.fillRes[uid];
    if (prev && prev.t != null && prev.t > res.t) return Promise.resolve(false);
    var fu = {}; fu['fr/' + r.qid + '/' + uid] = res;
    // ほかのタブ・窓がもっと新しい提出を採点して書いていれば、ルールで断られる（採点した提出の時刻 t が前より古い書き込みは通さない）
    return F.D.update(rp(F, r), withRid(r, fu)).then(function () {
      var cur = r.fillRes[uid];
      if (!(cur && cur.t != null && cur.t > res.t)) r.fillRes[uid] = { score: score, n: n, ok: ok, done: done, t: res.t };
      notify(r.qid);
      return true;
    }, function (e) {
      // 断られたのが「もっと新しい採点がすでにある」ためなら、やり直さない（その採点を画面の集計に使う）
      return F.D.get(rp(F, r, 'fr/' + r.qid + '/' + uid)).then(function (sn) { return sn.val(); }, function () { return null; }).then(function (cur) {
        if (cur && cur.t != null && cur.t > res.t) {
          var sub2 = r.subs[uid];
          if (sub2 && sub2.t === cur.t) { r.fillRes[uid] = { score: cur.score || 0, n: cur.n || 0, ok: plainMap(cur.ok), done: cur.done === true, t: cur.t }; notify(r.qid); }
          return false;
        }
        console.warn('採点の結果を記録できませんでした', e);
        clearTimeout((r.retryT || (r.retryT = {}))[uid]);
        r.retryT[uid] = setTimeout(function () { if (alive(r)) gradeFill(F, r, uid); }, 4000);
        return false;
      });
    });
  }

  /* =========================================================
     記録（CSV）の行を作る：room は部屋のデータ全体
     ========================================================= */
  Q.exportRows = function (room, members, stamp) {
    if (!room || !room.quiz) return [];
    var files = [];
    function sid(u) { return (members[u] || {}).sid || ''; }
    function nk(u) { return (members[u] || {}).nick || ''; }
    var lab = room.sidLabel || '学籍番号';   // 番号の列の名前（部屋の「番号の名前」）
    // 同じ題名のクイズがあっても上書きしないように、ファイル名が重なったら（2）（3）…を付ける（受け付けを始めた順）
    var used = {};
    function uniq(name) { var n = name, k = 1; while (used[n]) n = name + '（' + (++k) + '）'; used[n] = true; return n; }
    Object.keys(room.quiz).sort(function (a, b) { return ((room.quiz[a] || {}).openedAt || 0) - ((room.quiz[b] || {}).openedAt || 0); }).forEach(function (qid, qi) {
      var qz = room.quiz[qid] || {}, title = (qz.title || 'クイズ' + (qi + 1)).replace(/[\\/:*?"<>|]/g, '_');
      if (qz.kind === 'choice') {
        var qb = (room.qb || {})[qid] || {};
        // 時間制限なし（画面の読み上げを使う人向け）で解いた人がいるときは、その記録の列を足す。順位は、ふつうの挑戦をした人だけでつける
        var hasNl = Object.keys(qb).some(function (u) { return qb[u] && qb[u].nlTries; });
        var nQ = qz.n || (Array.isArray(qz.questions) ? qz.questions.length : Object.keys(qz.questions || {}).length);
        var uids = Object.keys(qb).filter(function (u) { return qb[u]; }).sort(function (a, b) {
          var ta = (qb[a].tries || 0) > 0, tb = (qb[b].tries || 0) > 0;
          if (ta !== tb) return ta ? -1 : 1;
          return (qb[b].best || 0) - (qb[a].best || 0);
        });
        var rows = [['順位', lab, 'ニックネーム', '最高得点', '挑戦回数'].concat(hasNl ? ['時間制限なし：最高の正解数（全' + nQ + '問）', '時間制限なし：挑戦回数'] : [])];
        var prev = null, rank = 0;
        uids.forEach(function (u, i) {
          var x = qb[u], timed = (x.tries || 0) > 0;
          if (timed && x.best !== prev) { rank = i + 1; prev = x.best; }
          var row = [timed ? rank : '', sid(u), nk(u), timed ? (x.best || 0) : '', x.tries || 0];
          if (hasNl) row.push(x.nlTries ? (x.nlBest || 0) : '', x.nlTries || '');
          rows.push(row);
        });
        files.push([uniq('クイズ_' + title), rows]);
        // 採点が済んでいないときは、受講生の答えそのものも書き出す（あとで採点・確認できるように）
        if (qz.graded !== true && room.qa && room.qa[qid]) {
          var qa = room.qa[qid], rowsA = [[lab, 'ニックネーム', '挑戦', '問題', '選んだ答え（番号）', '答えた時刻', '状態']];
          Object.keys(qa).sort(function (a, b) { return String(sid(a)).localeCompare(String(sid(b))); }).forEach(function (u) {
            var A = qa[u] || {};
            Object.keys(A).sort(function (a, b) { return a - b; }).forEach(function (att) {
              var R = A[att] || {};
              Object.keys(R).sort(function (a, b) { return a - b; }).forEach(function (qi) {
                var x = R[qi];
                if (!x) return;
                rowsA.push([sid(u), nk(u), isNl(att) ? '時間制限なし' + (att - NL_ATT) : att, +qi + 1, x.c != null && x.c >= 0 ? x.c + 1 : '（時間切れ）', SA.fmtTime(x.t, true), qz.graded === 'pending' ? '採点保留' : '未採点']);
              });
            });
          });
          files.push([uniq('クイズの答え_' + title), rowsA]);
        }
      } else if (qz.kind === 'fill') {
        var fa = (room.fa || {})[qid] || {}, fr = (room.fr || {})[qid] || {};
        var nums = ((qz.fill || {}).nums || []).slice();
        var ans = qz.answers || {};
        var head = [lab, 'ニックネーム', '採点', '正解数', '問題数', '提出した時刻', '解答の終了'].concat(nums.map(function (n) { return SA.circled(n) + '（正解：' + (ans[n] != null && ans[n] !== '' ? ans[n] : '未記録') + '）'; }));
        var rows2 = [head];
        var hasAns = nums.length && nums.every(function (n) { return ans[n] != null && ans[n] !== ''; });
        Object.keys(fa).sort(function (a, b) { return String(sid(a)).localeCompare(String(sid(b))); }).forEach(function (u) {
          // 採点の結果は、最後に提出した答え（時刻 t が同じ）を採点したものだけを使う（古い提出の採点で ○・× を付けない）。
          // 結果がまだない・古いときは、正解がわかっていれば（締め切ったあと）ここで採点し、わからなければ「採点待ち」にする
          var sub = fa[u] || {}, a = sub.a || {}, r = fr[u];
          var match = r && (r.t == null || sub.t == null || r.t === sub.t), state, score = '', okMap = null;
          if (match) { state = '済み'; score = r.score; okMap = r.ok || {}; }
          else if (hasAns) {
            okMap = {}; score = 0;
            nums.forEach(function (n) { var g = norm(a[n]) !== '' && norm(a[n]) === norm(ans[n]); okMap[n] = g; if (g) score++; });
            state = '済み';
          } else state = r ? '採点待ち（出し直した答え）' : (qz.graded === 'pending' ? '採点保留' : '未採点');
          rows2.push([sid(u), nk(u), state, okMap ? score : '', match && r.n != null ? r.n : nums.length, SA.fmtTime(sub.t, true), sub.done === true ? '終了' : ''].concat(nums.map(function (n) {
            var t = a[n] || '';
            if (!okMap || !t) return t;
            return t + (okMap[n] ? ' ○' : ' ×');
          })));
        });
        files.push([uniq('穴埋め_' + title), rows2]);
      } else if (qz.kind === 'vote') {
        var vo = (room.vo || {})[qid] || {}, its = Array.isArray(qz.items) ? qz.items : Object.keys(qz.items || {}).sort(function (a, b) { return a - b; }).map(function (k) { return qz.items[k]; });
        var vq = { items: its, multi: !!qz.multi };
        var rows4 = [[lab, 'ニックネーム', '選んだ選択肢', '投票した時刻']];
        Object.keys(vo).sort(function (a, b) { return String(sid(a)).localeCompare(String(sid(b))); }).forEach(function (u) {
          var cs = Q.voteChoices(vo[u], its.length, vq.multi);
          rows4.push([sid(u), nk(u), cs.map(function (i) { return (i + 1) + '. ' + its[i]; }).join(' ／ '), SA.fmtTime((vo[u] || {}).t, true)]);
        });
        var tl = Q.tally(vq, vo);
        rows4.push([]);
        rows4.push(['集計', '', '投票した人 ' + tl.n + '人' + (vq.multi ? '（複数選択）' : '')]);
        rows4.push(['選択肢', '人数', '割合（投票した人に対する）']);
        its.forEach(function (x, i) { rows4.push([(i + 1) + '. ' + x, tl.counts[i] || 0, tl.n ? Math.round((tl.counts[i] || 0) / tl.n * 1000) / 10 + '%' : '']); });
        files.push([uniq('投票_' + title), rows4]);
      } else if (qz.kind === 'essay') {
        var es = (room.es || {})[qid] || {};
        var rows3 = [[lab, 'ニックネーム', '回答', '時刻']];
        Object.keys(es).sort(function (a, b) { return String(sid(a)).localeCompare(String(sid(b))); }).forEach(function (u) { rows3.push([sid(u), nk(u), (es[u] || {}).text || '', SA.fmtTime((es[u] || {}).t, true)]); });
        files.push([uniq('記述_' + title), rows3]);
      }
    });
    return files;
  };

  /* 新しいクイズのスライドを入れたら、すぐに問題の編集を開く */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-add="quiz"],[data-add="vote"]');
    if (!b) return;
    setTimeout(function () { var E = SA.editor; var s = E && E.p && E.p.slides[E.cur]; if (s && s.type === 'quiz') Q.edit(s); }, 60);
  });

  /* クイズのほかのファイル（quiz-*.js）から使うもの */
  QI.slideLabel = slideLabel;
  QI.engineOf = engineOf;
  QI.nickOf = nickOf;
  QI.esc = esc;
  QI.defOf = defOf;
  QI.rankData = rankData;
})();
