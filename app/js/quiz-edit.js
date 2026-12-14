/* ひらぷ：クイズ（2）編集画面：右のパネルと「問題の編集」ダイアログ */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var Q = SA.quiz, QI = Q.internal;

  /* =========================================================
     編集画面：右のパネル
     ========================================================= */
  Q.panel = function (P, s) {
    var E = SA.editor, q = s.quiz = SA.normalizeQuiz(s.quiz);
    P.appendChild(h('div', { class: 'note', style: { fontWeight: 'bold', color: q.kind === 'vote' ? '#1d6f8a' : '#215F9A' }, text: q.kind === 'vote' ? '投票のスライド' : 'クイズ・問題演習のスライド' }));
    P.appendChild(UI.row('種類', UI.select(q.kind, SA.QUIZ_KINDS, function (v) { q.kind = v; E.commit(); })));
    P.appendChild(UI.row('タイトル', UI.text(q.title, function (v) { q.title = v; E.commit({ noProps: true }); }, { placeholder: '例：確認クイズ' })));
    var info = q.kind === 'vote' ? (q.prompt ? '質問：' + q.prompt.slice(0, 40) + (q.prompt.length > 40 ? '…' : '') + ' ／ ' : '') + '選択肢：' + q.items.filter(function (x) { return x.trim(); }).length + '個（' + (q.multi ? 'いくつでも選べる' : '1つだけ選ぶ') + '）'
      : q.kind === 'choice' ? '問題：' + q.questions.length + '問（1問' + q.limit + '秒）'
      : q.kind === 'fill' ? (q.src === 'file' ? (q.source ? 'もとにするファイル：' + q.source : 'もとにするファイルが選ばれていません')
        : (function () {
          var r = Q.rangeIdx(E.p, q);
          if (!r.length) return '問題にするスライドの範囲が決まっていません';
          var hd = function (i) { return '「' + (E.p.slides[i].heading || '見出しなし') + '」'; };
          return 'このファイルのスライド' + r.length + '枚（' + hd(r[0]) + (r.length > 1 ? '〜' + hd(r[r.length - 1]) : '') + '）の穴埋めが問題になります';
        })())
        : (q.prompt ? '問題文：' + q.prompt.slice(0, 40) + (q.prompt.length > 40 ? '…' : '') : '問題文がまだありません') + (q.kind === 'essay' && q.showSlides.length ? '（解答画面にスライド' + q.showSlides.length + '枚を出します）' : '');
    P.appendChild(h('div', { class: 'note', text: info }));
    P.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn primary', text: q.kind === 'vote' ? '投票の内容を編集…' : '問題を編集…', onclick: function () { Q.edit(s); } })]));
    P.appendChild(UI.check(s.hidden, 'このスライドを発表で使わない（非表示）', function (v) { s.hidden = v; E.commit(); }));
  };

  /* =========================================================
     編集画面：問題の編集ダイアログ
     ========================================================= */
  Q.edit = function (s) {
    var E = SA.editor;
    var q = SA.clone(SA.normalizeQuiz(s.quiz));
    var body = h('div', { class: 'quiz-edit' });
    var m = UI.modal(q.kind === 'vote' ? '投票の編集' : '問題の編集', body, [
      { label: 'キャンセル' },
      { label: 'これで決定', primary: true, onClick: function (close) {
        if (q.kind === 'vote') {
          // 空欄の選択肢は消す。2つ未満なら決定しない
          var its = q.items.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
          if (its.length < 2) { UI.toast('選択肢を2つ以上入れてください', 5000); return false; }
          q.items = its;
        }
        if (q.kind === 'choice') {
          // 何も書いていない問題は消す。答えられない問題があれば、直すか、このまま保存するかを選んでもらう
          q.questions = q.questions.filter(function (x) { var pr = Q.choiceProblems([x]); return !(pr.length && pr[0].empty); });
          var pr = Q.choiceProblems(q.questions);
          if (pr.length) {
            draw();
            var first = body.querySelectorAll('.qq')[pr[0].i];
            if (first) first.scrollIntoView({ block: 'center' });
            UI.modal('答えられない問題があります', h('div', { class: 'note', style: { fontSize: '14px', color: '#1f2633', lineHeight: '1.7', whiteSpace: 'pre-line' },
              text: '次の問題は、このままでは参加者が正解を選べません（空欄の選択肢はスマホに出ないため）。\n・' + pr.map(function (x) { return '第' + (x.i + 1) + '問：' + x.msg; }).join('\n・') + '\n\nこのまま保存すると、直すまでこのクイズの受け付けは始められません（HTML書き出しでは、その問題を除きます）。' }), [
              { label: 'このまま保存する', onClick: function () { s.quiz = SA.normalizeQuiz(q); E.commit(); close(); } },
              { label: '直す', primary: true }
            ]);
            return false;
          }
        }
        s.quiz = SA.normalizeQuiz(q); E.commit();
      } }
    ], { wide: true, focus: false });
    function draw() {
      // 描き直しても、見ていた位置（問題の一覧と画面のスクロール）はそのままにする
      // （問題を消したり並べかえたりしたときに、上まで戻らないように）
      var ol = body.querySelector('.qq-list'), lsc = ol ? ol.scrollTop : 0, bsc = m && m.body ? m.body.scrollTop : 0;
      draw0();
      var nl = body.querySelector('.qq-list');
      if (nl) nl.scrollTop = lsc;
      if (m && m.body) m.body.scrollTop = bsc;
    }
    function draw0() {
      body.innerHTML = '';
      var kinds = h('div', { class: 'tabs' });
      SA.QUIZ_KINDS.forEach(function (k) { kinds.appendChild(h('button', { class: q.kind === k[0] ? 'on' : '', text: k[1], onclick: function () { q.kind = k[0]; if (!q.title || ['確認クイズ', '穴埋め問題', '考えてみよう', '前回の振り返り', '投票'].indexOf(q.title) >= 0) q.title = k[0] === 'fill' ? '穴埋め問題' : k[0] === 'choice' ? '確認クイズ' : k[0] === 'vote' ? '投票' : '考えてみよう'; draw(); } })); });
      body.appendChild(kinds);
      body.appendChild(UI.row('タイトル', UI.text(q.title, function (v) { q.title = v; }, { placeholder: '画面とスマホに出る名前' })));
      if (q.kind === 'fill') drawFill(); else if (q.kind === 'choice') drawChoice(); else if (q.kind === 'vote') drawVote(); else drawEssay();
    }
    function drawFill() {
      var srcRow = h('div', { class: 'quiz-src' });
      [['self', 'このファイルのスライドを問題にする（範囲を指定）'], ['file', 'ほかのファイル（前回の報告など）の穴埋めを問題にする']].forEach(function (o) {
        var r = h('input', { type: 'radio', name: 'fillsrc' });
        r.checked = q.src === o[0];
        r.addEventListener('change', function () { q.src = o[0]; draw(); });
        srcRow.appendChild(h('label', { class: 'c' }, [r, h('span', { text: o[1] })]));
      });
      body.appendChild(srcRow);
      var stat = h('div', { class: 'note', text: '' });
      if (q.src === 'self') {
        var p = E.p, ctx = SA.computeContext(p), qi = p.slides.indexOf(s);
        var opts = p.slides.map(function (x, i) { return [x.id, QI.slideLabel(p, ctx, i)]; }).filter(function (o, i) { return p.slides[i].type === 'body'; });
        if (!q.fromId || !q.toId) { var nx = p.slides.slice(qi + 1).filter(function (x) { return x.type === 'body'; })[0]; if (nx) { q.fromId = q.fromId || nx.id; q.toId = q.toId || nx.id; } }
        var upd = function () {
          var cp = SA.clone(p); var r = Q.rangeIdx(cp, q); r.forEach(function (i) { cp.slides[i].hidden = false; });
          var items = Q.blankItems(cp, r);
          stat.textContent = !r.length ? '範囲を選んでください。' : items.length ? '問題になる穴埋め：' + items.length + 'か所（参加者には ①〜' + SA.circled(items.length) + ' の通し番号で出ます）／ スライド ' + r.length + '枚' : '範囲のスライドに、文字の穴埋めがまだありません。';
        };
        if (opts.length) {
          body.appendChild(UI.row('最初のスライド', UI.select(q.fromId, opts, function (v) { q.fromId = v; upd(); })));
          body.appendChild(UI.row('最後のスライド', UI.select(q.toId, opts, function (v) { q.toId = v; upd(); })));
        }
        body.appendChild(stat);
        upd();
      } else {
        var sel = h('select', { style: { minWidth: '320px' } });
        body.appendChild(UI.row('もとにするファイル', sel));
        body.appendChild(stat);
        SA.api.list().then(function (res) {
          var list = (res.projects || res || []).map(function (x) { return typeof x === 'string' ? x : x.name; }).filter(function (n) { return n !== E.name; });
          sel.appendChild(h('option', { value: '', text: '（選んでください）' }));
          list.forEach(function (n) { var o = h('option', { value: n, text: n }); if (n === q.source) o.selected = true; sel.appendChild(o); });
          if (q.source) check(q.source);
        });
        sel.addEventListener('change', function () { q.source = sel.value; check(sel.value); });
        var check = function (name) {
          if (!name) { stat.textContent = ''; return; }
          stat.textContent = '読み込み中…';
          SA.api.load(name).then(function (p) {
            p = SA.upgradeProject(p);
            var items = Q.blankItems(p);
            stat.textContent = items.length ? '穴埋め（文字）：' + items.length + 'か所（参加者には ①〜' + SA.circled(items.length) + ' の通し番号で出ます）。穴埋めのあるスライドだけを参加者に送ります。' : 'このファイルには文字の穴埋めがありません。';
          }).catch(function (e) { stat.textContent = '読み込めませんでした：' + e.message; });
        };
      }
    }
    function drawChoice() {
      var top = h('div', { class: 'quiz-opts' });
      top.appendChild(UI.row('1問の制限時間', UI.select(String(q.limit), [['5', '5秒'], ['8', '8秒'], ['10', '10秒'], ['15', '15秒'], ['20', '20秒'], ['30', '30秒']], function (v) { q.limit = +v; })));
      top.appendChild(UI.row('名前を出す順位', UI.select(String(q.topN), [['0', '名前は出さない'], ['3', '3位まで'], ['5', '5位まで'], ['10', '10位まで']], function (v) { q.topN = +v; })));
      top.appendChild(UI.check(q.shuffle, '問題の順番と選択肢の並びを、挑戦するたびに入れかえる', function (v) { q.shuffle = v; }));
      body.appendChild(top);
      body.appendChild(h('div', { class: 'note', text: '得点：正解で100点＋速さのボーナス（最大100点）＋連続正解のボーナス。何度でも挑戦でき、最も高い得点がランキングに載ります。ランキングでは、上位の人だけニックネームが出て、ほかの人は得点だけが出ます。' }));
      var btns = h('div', { class: 'btns' }, [
        h('button', { class: 'btn', text: '＋ 問題を追加', onclick: function () { q.questions.push({ id: SA.uid('q'), text: '', choices: ['', '', '', ''], answer: 0 }); draw(); setTimeout(function () { var t = body.querySelectorAll('.qq textarea'); if (t.length) t[t.length - 1].focus(); }, 30); } }),
        h('button', { class: 'btn', text: 'スライドの穴埋めから問題を作る…', onclick: fromBlanks })
      ]);
      body.appendChild(btns);
      var list = h('div', { class: 'qq-list' });
      body.appendChild(list);
      if (!q.questions.length) list.appendChild(h('div', { class: 'note', text: 'まだ問題がありません。「＋ 問題を追加」か「スライドの穴埋めから問題を作る…」で作ってください。' }));
      q.questions.forEach(function (x, i) {
        var card = h('div', { class: 'qq' });
        var head = h('div', { class: 'qq-h' }, [h('b', { text: '第' + (i + 1) + '問' }),
          h('button', { class: 'btn small', text: '↑', title: '上へ', onclick: function () { if (i > 0) { q.questions.splice(i - 1, 0, q.questions.splice(i, 1)[0]); draw(); } } }),
          h('button', { class: 'btn small', text: '↓', title: '下へ', onclick: function () { if (i < q.questions.length - 1) { q.questions.splice(i + 1, 0, q.questions.splice(i, 1)[0]); draw(); } } }),
          h('button', { class: 'btn small', text: '問題を複製する', title: 'この問題のすぐ下に、同じ問題と選択肢のコピーを作る', onclick: function () {
            var cp = SA.clone(x); cp.id = SA.uid('q');
            q.questions.splice(i + 1, 0, cp);
            draw();
            // 作ったコピーを見えるところに出して、少しのあいだ色を付ける
            setTimeout(function () {
              var cards = body.querySelectorAll('.qq'), nc = cards[i + 1];
              if (!nc) return;
              nc.scrollIntoView({ block: 'nearest' });
              nc.classList.add('qq-new');
              setTimeout(function () { nc.classList.remove('qq-new'); }, 1500);
            }, 30);
          } }),
          h('button', { class: 'btn small danger', text: '削除', onclick: function () { q.questions.splice(i, 1); draw(); } })]);
        card.appendChild(head);
        var ta = h('textarea', { rows: 2, placeholder: '問題文' });
        ta.value = x.text;
        ta.addEventListener('input', function () { x.text = ta.value; });
        card.appendChild(ta);
        var cs = h('div', { class: 'qq-c' });
        x.choices.forEach(function (c, ci) {
          var r = h('input', { type: 'radio', name: 'ans-' + x.id, title: 'これが正解' });
          r.checked = x.answer === ci;
          r.addEventListener('change', function () { x.answer = ci; });
          var inp = h('input', { type: 'text', placeholder: '選択肢' + (ci + 1) + (ci === x.answer ? '（正解）' : '') });
          inp.value = c;
          inp.addEventListener('input', function () { x.choices[ci] = inp.value; });
          cs.appendChild(h('label', { class: 'qq-o' + (ci === x.answer ? ' ok' : '') }, [r, h('span', { class: 'mk', text: ['①', '②', '③', '④'][ci] }), inp]));
          r.addEventListener('change', function () { cs.querySelectorAll('.qq-o').forEach(function (l, k) { l.classList.toggle('ok', k === ci); }); });
        });
        card.appendChild(cs);
        card.appendChild(h('div', { class: 'note', text: '○ を付けた選択肢が正解です。選択肢は2〜4個（空欄の選択肢は出しません）。' }));
        // 答えられない問題（正解の選択肢が空欄など）は、その場で赤く知らせる（何も書いていない新しい問題は知らせない）
        var warn = h('div', { class: 'qq-warn' });
        card.appendChild(warn);
        var chk = function () { var pr = Q.choiceProblems([x]); var bad = pr.length && !pr[0].empty; warn.textContent = bad ? '⚠ ' + pr[0].msg : ''; card.classList.toggle('bad', !!bad); };
        card.addEventListener('input', chk);
        card.addEventListener('change', chk);
        chk();
        list.appendChild(card);
      });
    }
    function fromBlanks() {
      SA.api.list().then(function (res) {
        var list = (res.projects || res || []).map(function (x) { return typeof x === 'string' ? x : x.name; });
        if (list.indexOf(E.name) < 0) list.unshift(E.name);
        var sel = h('select', { style: { minWidth: '320px' } });
        list.forEach(function (n) { var o = h('option', { value: n, text: n === E.name ? n + '（このファイル）' : n }); if (n === (q.source || E.name)) o.selected = true; sel.appendChild(o); });
        var replace = { v: false };
        // 問題にするスライドの範囲（穴埋め問題と同じように、最初と最後のスライドを選ぶ）
        var rng = { p: null, from: null, to: null };
        var fromSel = h('select', { style: { minWidth: '320px' } }), toSel = h('select', { style: { minWidth: '320px' } });
        var stat = h('div', { class: 'note', text: '読み込み中…' });
        function idxs() {
          var p = rng.p; if (!p) return [];
          var a = -1, b = -1;
          p.slides.forEach(function (s, i) { if (s.id === rng.from) a = i; if (s.id === rng.to) b = i; });
          if (a < 0 || b < 0) return [];
          if (a > b) { var t = a; a = b; b = t; }
          var out = [];
          for (var i = a; i <= b; i++) if (p.slides[i].type === 'body') out.push(i);
          return out;
        }
        function items() {
          var r = idxs(); if (!r.length) return [];
          var cp = SA.clone(rng.p); r.forEach(function (i) { cp.slides[i].hidden = false; });   // 範囲のスライドは、非表示でも使う
          return Q.blankItems(cp, r);
        }
        function upd() {
          var r = idxs(), it = items();
          stat.textContent = !rng.p ? '読み込み中…' : !r.length ? '範囲を選んでください。' : it.length ? '問題になる穴埋め：' + it.length + 'か所 → ' + it.length + '問（スライド ' + r.length + '枚）' : '範囲のスライドに、文字の穴埋めがありません。';
        }
        function fill(selEl, value) {
          selEl.innerHTML = '';
          var p = rng.p, ctx = SA.computeContext(p);
          p.slides.forEach(function (s, i) { if (s.type !== 'body') return; var o = h('option', { value: s.id, text: QI.slideLabel(p, ctx, i) }); if (s.id === value) o.selected = true; selEl.appendChild(o); });
        }
        function loadFile(name) {
          rng.p = null; upd();
          (name === E.name ? Promise.resolve(SA.clone(E.p)) : SA.api.load(name).then(SA.upgradeProject)).then(function (p) {
            if (sel.value !== name) return;
            rng.p = p;
            // はじめは、文字の穴埋めのある最初の本文スライドから最後の本文スライドまで
            var ctx = SA.computeContext(p), withB = [];
            p.slides.forEach(function (s, i) { if (s.type === 'body' && (ctx.slideBlanks[i] || []).some(function (x) { return !x.box && !x.nonum; })) withB.push(s.id); });
            var bodies = p.slides.filter(function (s) { return s.type === 'body'; }).map(function (s) { return s.id; });
            rng.from = withB[0] || bodies[0] || null; rng.to = withB[withB.length - 1] || bodies[bodies.length - 1] || null;
            fill(fromSel, rng.from); fill(toSel, rng.to);
            upd();
          }).catch(function (e) { stat.textContent = '読み込めませんでした：' + e.message; });
        }
        fromSel.addEventListener('change', function () { rng.from = fromSel.value; upd(); });
        toSel.addEventListener('change', function () { rng.to = toSel.value; upd(); });
        sel.addEventListener('change', function () { loadFile(sel.value); });
        var bx = h('div', null, [
          h('div', { class: 'note', text: '選んだスライドの穴埋め（文字）を1つずつ問題にします。穴埋めの語句が正解で、ほかの穴埋めの語句がまちがいの選択肢になります。作ったあとで直したり消したりできます。' }),
          UI.row('もとにするファイル', sel),
          UI.row('最初のスライド', fromSel),
          UI.row('最後のスライド', toSel),
          stat,
          UI.check(false, 'いまある問題を消して作り直す', function (v) { replace.v = v; })
        ]);
        loadFile(sel.value);
        UI.modal('スライドの穴埋めから問題を作る', bx, [{ label: 'キャンセル' }, { label: '作る', primary: true, onClick: function () {
          if (!rng.p) { UI.toast('ファイルを読み込んでいるところです。少し待ってから、もう一度押してください'); return false; }
          var made = Q.questionsFromBlanks(items());
          if (!made.length) { UI.toast('選んだ範囲に、文字の穴埋めが見つかりませんでした'); return false; }
          q.questions = (replace.v ? [] : q.questions).concat(made);
          draw();
          UI.toast(made.length + '問を作りました');
        } }]);
      });
    }
    function drawEssay() {
      var ta = h('textarea', { rows: 4, placeholder: '例：今日の内容で、いちばん大切だと思ったことは何ですか。理由も書いてください。', style: { width: '100%' } });
      ta.value = q.prompt;
      ta.addEventListener('input', function () { q.prompt = ta.value; });
      body.appendChild(UI.row('問題文', ta));
      body.appendChild(UI.row('文字数の上限', UI.select(String(q.maxLen), [['100', '100字'], ['200', '200字'], ['400', '400字'], ['800', '800字']], function (v) { q.maxLen = +v; })));
      body.appendChild(UI.check(q.showNames, '回答結果一覧にニックネームも表示する', function (v) { q.showNames = v; }));
      // 解答画面に出すスライド（画像やグラフを見ながら書けるように）
      var pj = E.p, cx = SA.computeContext(pj), chosen = {};
      q.showSlides.forEach(function (id) { chosen[id] = true; });
      var cnt = h('span', { class: 'qe-cnt' });
      var updCnt = function () { var n = q.showSlides.length; cnt.textContent = n ? '（' + n + '枚を選んでいます）' : '（選んでいません）'; };
      var listBox = h('div', { class: 'qe-slides' });
      pj.slides.forEach(function (sl, i) {
        if (sl.type === 'quiz') return;
        var cb = h('input', { type: 'checkbox' });
        cb.checked = !!chosen[sl.id];
        cb.addEventListener('change', function () {
          chosen[sl.id] = cb.checked;
          // スライドの順に並べておく
          q.showSlides = pj.slides.filter(function (x) { return chosen[x.id]; }).map(function (x) { return x.id; });
          updCnt();
        });
        listBox.appendChild(h('label', { class: 'c' }, [cb, h('span', { text: QI.slideLabel(pj, cx, i) })]));
      });
      updCnt();
      body.appendChild(h('h3', { style: { fontSize: '13px', color: '#1d6f8a', margin: '12px 0 4px' } }, [h('span', { text: '解答画面に出すスライド' }), cnt]));
      body.appendChild(listBox);
    }
    /* 投票：質問・選択肢（いくつでも）・1つだけ選ぶ／いくつでも選ぶ・結果の見せ方 */
    function drawVote() {
      var ta = h('textarea', { rows: 2, placeholder: '例：今日の内容で、いちばん印象に残ったのはどれですか。', style: { width: '100%' } });
      ta.value = q.prompt;
      ta.addEventListener('input', function () { q.prompt = ta.value; });
      body.appendChild(UI.row('質問', ta));
      var how = h('div', { class: 'quiz-src' });
      [[false, '1つだけ選ぶ（択一）'], [true, 'いくつでも選べる（複数選択）']].forEach(function (o) {
        var r = h('input', { type: 'radio', name: 'votemulti' });
        r.checked = !!q.multi === o[0];
        r.addEventListener('change', function () { q.multi = o[0]; });
        how.appendChild(h('label', { class: 'c' }, [r, h('span', { text: o[1] })]));
      });
      body.appendChild(UI.row('選び方', how));
      body.appendChild(h('h3', { text: '選択肢（' + q.items.length + '個）', style: { fontSize: '13px', color: '#1d6f8a', margin: '12px 0 4px' } }));
      var list = h('div', { class: 'vote-items' });
      q.items.forEach(function (x, i) {
        var inp = h('input', { type: 'text', value: x, maxlength: 60, placeholder: '選択肢 ' + (i + 1) });
        inp.addEventListener('input', function () { q.items[i] = inp.value; });
        inp.addEventListener('keydown', function (e) {
          if (e.key !== 'Enter' || e.isComposing) return;
          e.preventDefault();
          // Enter で次の選択肢へ（最後なら1つ足す）
          if (i === q.items.length - 1 && q.items.length < 20) { q.items.push(''); draw(); }
          var all = body.querySelectorAll('.vote-items input');
          if (all[i + 1]) all[i + 1].focus();
        });
        var row = h('div', { class: 'vote-item' }, [
          h('span', { class: 'n', text: (i + 1) + '.' }), inp,
          h('button', { class: 'btn small', text: '↑', title: '上へ', disabled: i === 0, onclick: function () { var t = q.items[i - 1]; q.items[i - 1] = q.items[i]; q.items[i] = t; draw(); } }),
          h('button', { class: 'btn small', text: '↓', title: '下へ', disabled: i === q.items.length - 1, onclick: function () { var t = q.items[i + 1]; q.items[i + 1] = q.items[i]; q.items[i] = t; draw(); } }),
          h('button', { class: 'btn small danger', text: '削除', disabled: q.items.length <= 2, onclick: function () { q.items.splice(i, 1); draw(); } })
        ]);
        list.appendChild(row);
      });
      body.appendChild(list);
      body.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn', text: '＋ 選択肢を追加', disabled: q.items.length >= 20, onclick: function () { q.items.push(''); draw(); var all = body.querySelectorAll('.vote-items input'); if (all.length) all[all.length - 1].focus(); } })]));
      body.appendChild(h('div', { class: 'note', text: '選択肢は20個まで入れられます（空欄の選択肢は、決定のときに消します）。' }));
      body.appendChild(h('h3', { text: '結果の見せ方', style: { fontSize: '13px', color: '#1d6f8a', margin: '12px 0 4px' } }));
      body.appendChild(UI.check(q.showLive, '受け付け中も、発表画面に結果のグラフを出す（オフにすると、締め切るまで人数だけを出します）', function (v) { q.showLive = v; }));
      body.appendChild(UI.check(q.showStudents, '締め切ったら、参加者のスマホにも結果（人数と割合）を出す', function (v) { q.showStudents = v; }));
      body.appendChild(h('div', { class: 'note', text: '参加者は、締め切るまで何度でも選び直せます。スクリーンやほかの参加者には人数と割合だけが出ます。だれが何を選んだかは、記録（CSV）にだけ残ります。' }));
    }
    draw();
    return m;
  };
})();
