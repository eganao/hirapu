/* ひらぷ：受講生とつなぐ（3）「受講生とつなぐ」の画面（編集画面から開く） */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var L = SA.live, LI = L.internal;

  /* =========================================================
     「受講生とつなぐ」の画面（編集画面から開く）
     ========================================================= */
  /* アップロードされている受講生ページの版を確かめる：見えない枠で「?vercheck=1」をつけて開き、版を知らせてもらう
     （その枠の中では、受講生ページは Firebase につながずに版だけを知らせる。sandbox で、こちらの画面には何もできないようにしておく）
     結果：{ state: 'ok', version } ／ { state: 'unknown' }（答えがない＝古い版か、開けなかった）／ { state: 'nourl' } */
  var verCache = {};
  L.checkStudentVersion = function (url, fresh) {
    url = String(url || '').trim();
    if (!/^https?:\/\//i.test(url)) return Promise.resolve({ state: 'nourl' });
    var c = verCache[url];
    if (c && !fresh && Date.now() - c.t < 10 * 60 * 1000) return c.p;
    var p = new Promise(function (resolve) {
      var fr = document.createElement('iframe'), done = false, timer = null;
      fr.setAttribute('sandbox', 'allow-scripts');
      fr.setAttribute('aria-hidden', 'true');
      fr.tabIndex = -1;
      fr.style.cssText = 'position:fixed;left:-10000px;top:-10000px;width:10px;height:10px;border:0;visibility:hidden;';
      function finish(r) {
        if (done) return;
        done = true; clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        fr.remove();
        resolve(r);
      }
      function onMsg(e) {
        if (e.source === fr.contentWindow && e.data && e.data.type === 'sa-student-version') finish({ state: 'ok', version: String(e.data.version || '') });
      }
      window.addEventListener('message', onMsg);
      timer = setTimeout(function () { finish({ state: 'unknown' }); }, 15000);
      fr.src = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'vercheck=1&t=' + Date.now();
      document.body.appendChild(fr);
    });
    verCache[url] = { t: Date.now(), p: p };
    p.then(function (r) { if (r.state !== 'ok') delete verCache[url]; });   // 確かめられなかったときは、次に開いたときにもう一度
    return p;
  };
  /* 受講生ページの版の知らせ（古いとき・確かめられなかったときだけ出す。showOk なら、合っているときも出す） */
  function studentVersionNote(showOk) {
    var box = h('div');
    var url = (L.settings && L.settings.studentUrl) || '';
    if (!url) return box;
    var want = SA.STUDENT_VERSION;
    L.checkStudentVersion(url).then(function (r) {
      if (!box.isConnected) return;
      if (r.state === 'ok' && r.version >= want) {
        if (showOk) box.appendChild(h('div', { class: 'note', text: 'アップロードされている参加者ページ：' + r.version + ' 版（このアプリに合う版です）' }));
      } else if (r.state === 'ok') {
        box.appendChild(h('div', { class: 'note warn', text: 'アップロードされている参加者ページが古い版です（アップロード：' + r.version + ' 版／このアプリに合う版：' + want + ' 版）。「受講生ページ（アップロード用）」の index.html をアップロードし直してください。' }));
      } else if (r.state === 'unknown') {
        box.appendChild(h('div', { class: 'note warn', text: '参加者ページの版を確かめられませんでした。「受講生ページ（アップロード用）」の index.html（' + want + ' 版）をアップロードしてあるか確かめてください（それより前の版の参加者ページでは、いつもこのように出ます）。' }));
      }
    });
    return box;
  }

  L.open = function () {
    var E = SA.editor;
    var body = h('div', { class: 'live-panel' });
    var tabs = h('div', { class: 'tabs' }), pane = h('div');
    body.appendChild(tabs); body.appendChild(pane);
    var tab = 0, names = ['報告', 'チャットの表示', '記録', '設定'];
    var m = UI.modal('参加者とつなぐ（チャット・リアクション・スライドの同期）', body, [{ label: '閉じる', primary: true }], { wide: true, focus: false, onClose: function () { if (L._watch) L._watch(); if (L._recentOff) { L._recentOff(); L._recentOff = null; } L.onChange = null; L.updateButton(); } });
    function drawTabs() {
      tabs.innerHTML = '';
      names.forEach(function (n, i) { tabs.appendChild(h('button', { class: i === tab ? 'on' : '', text: n, onclick: function () { tab = i; draw(); } })); });
    }
    function draw() {
      drawTabs();
      pane.innerHTML = '';
      if (tab === 0) drawRoom(); else if (tab === 1) drawChat(); else if (tab === 2) drawHistory(); else drawSettings();
    }
    L.onChange = function () { if (tab === 0) draw(); };
    if (!L.configured()) {
      // Firebase の設定がまだ：準備の手順を案内する（スライドの作成・発表は、設定しなくても使える）
      tabs.style.display = 'none';
      pane.appendChild(h('div', { class: 'note', style: { fontSize: '14px', color: '#1f2633', lineHeight: '1.8', whiteSpace: 'pre-line' }, text:
        '参加者のスマホとつなぐ機能（スライドの同期・チャット・リアクション・クイズ・出席の記録）を使うには、最初に1回だけ準備が必要です。\n' +
        '「受講生とつなぐ準備」フォルダの「準備の手順.txt」のとおりに、Firebase（Google の無料から使えるサービス）の準備をして、\n' +
        'app\\js\\firebase-config.js に設定を貼り付けてから、アプリを開き直してください。\n\n' +
        'スライドの作成・発表・PDF や PowerPoint への書き出しは、この準備をしなくても使えます。' }));
      return;
    }
    pane.appendChild(h('div', { class: 'note', text: 'Firebase に接続しています…' }));
    var redrawRoom = function () {
      // 「終えているところ」の印が、描いたときと変わっていたら、注意と「元に戻す」ボタンを出し直すため全体を描き直す
      var en = !!(L.info && L.info.ending && L.endingNow !== L.room);
      if (tab === 0 && en !== !!L._drawnEnding) { draw(); return; }
      if (tab === 0 && !document.activeElement.closest('.live-panel input[type=text]')) drawInfoOnly();
    };
    L.init().then(function () { return L.room ? null : L.resume(); }).then(function () { if (L.room) { L.watchRoom(redrawRoom); if (SA.quiz) SA.quiz.resume(); } draw(); })
      .catch(function (e) { pane.innerHTML = ''; pane.appendChild(h('div', { class: 'note warn', text: 'Firebase に接続できませんでした。インターネットにつながっているか確認してください。（' + e.message + '）' })); });

    function drawRoom() {
      if (!L.user) {
        pane.appendChild(h('div', { class: 'note', style: { fontSize: '14px', color: '#1f2633' }, text: '参加者とつなぐには、発表者のGoogleアカウントでログインします（最初の1回だけ）。最初にログインしたアカウントが「発表者」として登録され、ほかの人は部屋を作れなくなります。' }));
        pane.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn primary', text: 'Googleでログイン', onclick: function () {
          L.signIn().then(draw).catch(function (e) { UI.toast('ログインできませんでした：' + e.message, 6000); });
        } })]));
        return;
      }
      if (!L.isAdmin) {
        pane.appendChild(h('div', { class: 'note warn', text: 'このGoogleアカウント（' + (L.user.email || '') + '）は発表者として登録されていません。発表者として登録したアカウントでログインし直してください。' }));
        pane.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn', text: 'ログアウト', onclick: function () { L.signOut().then(draw); } })]));
        return;
      }
      if (!L.settings.studentUrl) pane.appendChild(h('div', { class: 'note warn', text: '「設定」で参加者ページのURLを入れてください。' }));
      else pane.appendChild(studentVersionNote(false));
      if (!L.room) {
        var ent = L.settings.entry || (L.settings.entry = { sid: true, nick: true, pw: false, pwText: '' });
        var NEW_LABEL = '＋ 新しい部屋を作成する';
        pane.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn primary', text: L._newing ? '部屋を作っています…' : NEW_LABEL, disabled: !!L._newing, onclick: function () {
          // 作り終わるまでボタンを押せないようにする（続けて押しても、授業は1つだけ）
          var btn = this;
          if (L._newing) return;
          var pw = ent.pw ? String(ent.pwText || '').trim() : '';
          if (ent.pw && !LI.PW_RE.test(pw)) { UI.toast('パスワードを、半角の英数字（16文字まで）で入れてください', 5000); return; }
          btn.disabled = true; btn.textContent = '部屋を作っています…';
          L.newRoom(E.p, E.name, { sid: ent.sid !== false, sidLabel: ent.sidLabel, nick: ent.nick !== false, pw: pw }).then(function () { L.watchRoom(redrawRoom); draw(); }).catch(function (e) { btn.disabled = false; btn.textContent = NEW_LABEL; UI.toast('部屋を作れませんでした：' + e.message, 6000); draw(); });
        } })]));
        // 入室で受講生に入れてもらうもの（作る部屋に反映する。選び方は次のために覚えておく）
        var saveEnt = function () { L.saveSettings(); };
        // 番号の名前（ふつうは「学籍番号」。書き換えると、参加者の画面の欄の名前と、記録の列の名前になる）
        var labIn = UI.text(LI.sidLabelOf({ sidLabel: ent.sidLabel }), function (v) { ent.sidLabel = LI.sidLabelOf({ sidLabel: v }); labIn.value = ent.sidLabel; saveEnt(); }, { placeholder: '学籍番号' });
        labIn.maxLength = 12;
        labIn.disabled = ent.sid === false;
        labIn.addEventListener('input', function () { ent.sidLabel = labIn.value.trim(); });
        var entBox = h('div', { class: 'live-entry' }, [
          h('div', { class: 'live-sid' }, [
            UI.check(ent.sid !== false, '入室に番号を記入させる', function (v) { ent.sid = v; labIn.disabled = !v; saveEnt(); }),
            h('label', { class: 'lb', text: '番号の名前' }), labIn
          ]),
          UI.check(ent.nick !== false, '入室にニックネームを記入させる', function (v) { ent.nick = v; saveEnt(); }),
          UI.check(!!ent.pw, '入室にパスワードを入力させる', function (v) {
            ent.pw = v;
            // はじめて選んだときは、4桁の数字を入れておく（書き換えられる）
            if (v && !ent.pwText) ent.pwText = String(1000 + Math.floor(Math.random() * 9000));
            saveEnt(); draw();
          })
        ]);
        if (ent.pw) {
          var pwIn = UI.text(ent.pwText, function (v) { ent.pwText = String(v || '').trim(); saveEnt(); }, { placeholder: '半角の英数字（16文字まで）' });
          pwIn.maxLength = 16; pwIn.autocomplete = 'off'; pwIn.spellcheck = false;
          pwIn.addEventListener('input', function () { ent.pwText = pwIn.value.trim(); });
          entBox.appendChild(h('div', { class: 'live-pw' }, [h('label', { text: 'パスワード' }), pwIn]));
        }
        pane.appendChild(entBox);
        pane.appendChild(h('div', { class: 'note', text: 'ログイン中：' + (L.user.email || '') }));
        return;
      }
      var url = L.link();
      var info = L.info || {};
      L._roomInfoBox = null;
      var left = h('div', { class: 'live-qr' });
      var qrImg = h('div', { class: 'img', title: 'ダブルクリックで大きく表示', html: L.qrSvg(url, 5) });
      qrImg.addEventListener('dblclick', function () { L.qrFloat(document.body, true, null, 'big'); });
      left.appendChild(qrImg);
      left.appendChild(h('div', { class: 'note', style: { textAlign: 'center' }, text: 'ダブルクリックで大きく表示' }));
      var right = h('div', { class: 'live-info' });
      right.appendChild(h('div', { class: 'live-code', html: '部屋番号 <b>' + L.room + '</b>' }));
      right.appendChild(h('div', { class: 'note', text: url }));
      right.appendChild(LI.entryNote(info));
      var cntEl = h('div', { class: 'live-count', text: '参加している人：' + L.members + '人' });
      L._roomInfoBox = cntEl;
      right.appendChild(cntEl);
      right.appendChild(h('div', { class: 'btns' }, [
        h('button', { class: 'btn primary', text: '▶ 参加者とつないで発表を始める', onclick: function () { m.close(); E.play(E.cur); } }),
        h('button', { class: 'btn', text: 'QRコードを大きく表示', onclick: function () { if (!document.querySelector('body > .sa-qrfloat')) L.qrFloat(document.body, true, null, 'big'); } }),
        h('button', { class: 'btn', text: 'URLをコピー', onclick: function () { navigator.clipboard.writeText(url).then(function () { UI.toast('コピーしました'); }); } })
      ]));
      right.appendChild(UI.check(info.joinOn !== false, '参加を受け付ける（外すと、まだ参加していない人は参加できません）', function (v) { L.setInfo('joinOn', v); }));
      right.appendChild(UI.check(info.chatOn !== false, '参加者のチャットを受け付ける', function (v) { L.setInfo('chatOn', v); }));
      right.appendChild(UI.check(info.likesOn !== false, 'コメントへの👍を受け付ける', function (v) { L.setInfo('likesOn', v); }));
      right.appendChild(UI.check(info.reactionsOn !== false, 'リアクション（👍❓💡）を受け付ける', function (v) { L.setInfo('reactionsOn', v); }));
      right.appendChild(UI.check(!!info.namesOn, '参加者のスマホのチャット履歴に、ニックネームを表示する', function (v) { L.setInfo('namesOn', v); }));
      right.appendChild(UI.check(!!info.previewOn, '参加者が、まだ映していないスライドも先に見られるようにする（穴埋めの答えは隠したまま）', function (v) { L.setInfo('previewOn', v); }));
      right.appendChild(h('div', { class: 'note', text: '発表中は Q キー（または画面左下の📱）で参加用のQRコードを大きく表示、C キー（💬）でチャットの表示方法を切り替えられます。QRコードはダブルクリックするとQRコードだけの表示になり、ドラッグで動かしたり、端をドラッグして大きさを変えたりできます。遅れて来た人のために、発表中は Shift＋Q（または左下の小さなQRのボタン）で小さなQRコードを隅に出したままにできます。' }));
      right.appendChild(h('div', { class: 'btns', style: { marginTop: '14px' } }, [h('button', { class: 'btn danger', text: 'この報告を終える', onclick: function () {
        var finish = function (review) {
          UI.toast('受け付け中のクイズを締め切って採点し、' + (review ? '復習用に公開しています…' : '報告を終えています…'), 5000);
          L.endRoom(review).then(function (res) {
            if (L._watch) L._watch();
            draw();
            if (res === 'review-failed') UI.toast('報告は終えましたが、復習用の公開ができませんでした（' + ((L.lastReviewError || {}).message || '') + '）。「記録」タブのこの報告の「復習用に公開」から、もう一度公開できます', 10000);
            else UI.toast(review ? '報告を終え、復習用に公開しました（同じURL・QRコードで見られます）' : '報告を終えました', 5000);
          }).catch(function (e) { if (!L.room) { draw(); } UI.toast('うまくいきませんでした：' + e.message, 7000); });
        };
        UI.modal('この報告を終える', h('div', null, [
          h('div', { class: 'note', style: { fontSize: '14px', color: '#1f2633' }, text: '報告（部屋 ' + L.room + '）を終えると、チャット・リアクション・クイズの受け付けは止まります。出席・チャット・クイズなどの記録は「記録」から保存できます。' }),
          h('div', { class: 'note', style: { fontSize: '14px', color: '#1f2633' }, text: '「復習用に公開する」を選ぶと、参加者は報告のあとも同じURL（QRコード）でスライドを見返し、穴埋めや4択クイズに何度でも挑戦できます（練習用。答えはスマホで採点し、記録やランキングには入りません）。公開は「記録」タブでいつでもやめられます。' })
        ]), [
          { label: 'キャンセル' },
          { label: '公開せずに終える', onClick: function () { finish(false); } },
          { label: '復習用に公開して終える', primary: true, onClick: function () { finish(true); } }
        ]);
      } })]));
      pane.appendChild(h('div', { class: 'live-room' }, [left, right]));
      // 「終えているところ」の印が残っている（終える処理が途中で止まった）とき：受講生の答えを受け付けていない
      L._drawnEnding = !!(L.info && L.info.ending && L.endingNow !== L.room);
      if (L._drawnEnding) {
        pane.appendChild(h('div', { class: 'note warn', style: { marginTop: '12px', whiteSpace: 'pre-line' }, text: '報告を終える処理が途中で止まったため、いまは参加者のクイズの答えを受け付けていません。\n報告を続けるときは「答えの受け付けを元に戻す」を、終えるときは「この報告を終える」をもう一度押してください。' }));
        var shown = L.endingInfo();
        pane.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn small primary', text: '答えの受け付けを元に戻す', onclick: function () {
          var go = function () { L.clearEnding(L.room, { id: shown && shown.id }).then(function (ok) {
            if (ok === 'other') { UI.toast('ほかのタブ・窓で、新しく報告を終える処理が始まっているため、受け付けは元に戻していません', 7000); draw(); }
            else if (ok === true) { UI.toast('参加者の答えの受け付けを元に戻しました', 4000); draw(); }
          }); };
          // 付いたばかりの印は、ほかのタブ・窓で授業を終えているところかもしれない
          if (shown && shown.age < 60000) {
            UI.modal('答えの受け付けを元に戻しますか', h('div', { class: 'note', style: { fontSize: '14px', color: '#1f2633', lineHeight: '1.7' }, text: 'この印は' + Math.max(1, Math.round(shown.age / 1000)) + '秒前に付いたものです。ほかのタブや窓で「この報告を終える」を押したところかもしれません。その場合は、終わるまで待ってください。' }), [
              { label: 'やめる' }, { label: '元に戻す', primary: true, onClick: go }
            ]);
          } else go();
        } })]));
      }
      // 開いている教材が、この授業の教材と違うとき
      var curName = SA.editor && SA.editor.name;
      if (curName && !L.isRoomProject(curName)) {
        pane.appendChild(h('div', { class: 'note warn', style: { marginTop: '12px', whiteSpace: 'pre-line' }, text: 'この報告（部屋 ' + L.room + '）は「' + L.roomProject() + '」で始めたものです。\nいま開いている「' + curName + '」のスライドやクイズは、この部屋には送りません（参加者の画面が別の資料に入れ替わらないように）。\n「' + curName + '」で報告をするときは、下の「この報告を終える」で終えてから、新しい報告を始めてください。' }));
      }
      // クイズ・問題演習の受け付け（発表していなくても、先に受け付けておける）
      if (SA.quiz && SA.quiz.list().length) {
        pane.appendChild(h('h3', { text: 'クイズ・問題演習の受け付け（発表を始める前でも、先に受け付けておけます）', style: { fontSize: '13px', color: '#215F9A', margin: '16px 0 4px' } }));
        var qbox = h('div', { class: 'live-quizlist' });
        pane.appendChild(qbox);
        var drawQ = function () {
          if (!document.body.contains(qbox)) { if (L._qOff) { L._qOff(); L._qOff = null; } return; }
          qbox.innerHTML = '';
          SA.quiz.list().forEach(function (it) {
            var on = it.state === 'open';
            qbox.appendChild(h('div', { class: 'it' + (on ? ' on' : '') }, [
              h('span', { class: 'ic', text: SA.quizIcon(it.kind) }),
              h('span', { class: 'tt', text: it.title + (it.hidden ? '（非表示のスライド）' : '') }),
              h('span', { class: 'st', text: on ? '受付中' : it.state === 'closed' ? '締め切り' : it.state === 'opening' ? '準備中…' : it.failed ? '⚠ 採点を記録できていません' : it.state === 'closing' ? '採点中…' : '未実施' }),
              h('button', { class: 'btn small' + (on || it.failed ? ' danger' : ' primary'), text: on ? '締め切る' : it.failed ? 'もう一度採点する' : (it.state === 'closed' ? '再開する' : '受け付けを始める'), disabled: it.state === 'opening' || (it.state === 'closing' && !it.failed), onclick: function () { SA.quiz.toggle(it.qid); } })
            ]));
          });
        };
        if (L._qOff) L._qOff();
        L._qOff = SA.quiz.onChange(drawQ);
        drawQ();
      }
      // 最近のコメント（ふさわしくないものはここで消せる）
      pane.appendChild(h('h3', { text: '最近のコメント（ふさわしくないものは「消す」で参加者の画面からも消えます）', style: { fontSize: '13px', color: '#2F5597', margin: '16px 0 4px' } }));
      var box = h('div', { class: 'live-chatlist' });
      pane.appendChild(box);
      if (L._recentOff) L._recentOff();
      L._recentOff = L.recentChat(function (list) {
        if (!document.body.contains(box)) { if (L._recentOff) { L._recentOff(); L._recentOff = null; } return; }
        box.innerHTML = '';
        if (!list.length) { box.appendChild(h('div', { class: 'note', text: 'まだコメントはありません。' })); return; }
        list.forEach(function (c) {
          box.appendChild(h('div', { class: 'it' }, [
            h('span', { class: 'tm', text: SA.fmtTime(c.t) }), h('span', { class: 'nm', text: (L.memberNicks || {})[c.uid] || c.nick || '' }), h('span', { class: 'tx', text: c.text }),
            h('button', { class: 'btn small', text: '消す', onclick: function () { L.deleteChat(c.id); } })
          ]));
        });
      });
    }

    // 人数などが変わったときは、画面全体を描き直さずに数字だけ変える
    function drawInfoOnly() {
      if (L._roomInfoBox && document.body.contains(L._roomInfoBox)) L._roomInfoBox.textContent = '参加している人：' + L.members + '人';
      else if (tab === 0) draw();
    }

    function drawChat() {
      var c = L.settings.chat;
      function save() { L.saveSettings(); L.applyChatStyle(); }
      function radio(v, label, desc) {
        var r = h('input', { type: 'radio', name: 'chatmode' });
        r.checked = c.mode === v;
        r.addEventListener('change', function () { c.mode = v; save(); draw(); });
        pane.appendChild(h('div', { class: 'row check' }, [h('label', { class: 'c' }, [r, h('b', { text: label })])]));
        pane.appendChild(h('div', { class: 'note', style: { margin: '-2px 0 6px 24px' }, text: desc }));
      }
      var cols = h('div', { class: 'design-wrap' });
      var a = h('div', { class: 'design-form' }), b = h('div', { class: 'design-form' });
      cols.appendChild(a); cols.appendChild(b);
      pane.appendChild(h('div', { class: 'note', text: '発表画面にチャットをどう出すかを決めます。発表中も C キーで切り替えられます。' }));
      var keep = pane; pane = a;
      radio('bubble', '吹き出しコメント', '画面の下・上・左・右のどれかに吹き出しが出て、しばらくすると消えます。');
      radio('side', 'チャット欄コメント', 'スライドの横の欄にコメントが下から積み上がります。目次が右のデザインでは、目次の下に出ます。');
      radio('off', '表示しない', 'コメントは受け付けますが、発表画面には出しません（記録には残ります）。');
      pane.appendChild(UI.check(L.settings.reactOn !== false, 'リアクションを発表画面に表示する', function (v) { L.settings.reactOn = v; save(); }));
      pane.appendChild(UI.row('リアクションの大きさ', UI.num(L.settings.reactPt || 24, function (v) { L.settings.reactPt = v; save(); }), 'pt'));
      pane = b;
      function num(label, k, unit, step) { pane.appendChild(UI.row(label, UI.num(c[k], function (v) { c[k] = v; save(); }, { step: step || 1 }), unit)); }
      function col(label, k) { pane.appendChild(UI.row(label, UI.color(c[k], function (v) { c[k] = v; save(); }))); }
      function chk(label, k) { pane.appendChild(UI.check(c[k], label, function (v) { c[k] = v; save(); })); }
      function sec(mode, title, first) { pane.appendChild(h('h3', { text: (c.mode === mode ? '● ' : '') + title + (c.mode === mode ? '（いま使っている表示）' : ''), style: { fontSize: '13px', color: c.mode === mode ? '#C55A11' : '#2F5597', margin: first ? '4px 0' : '12px 0 4px' } })); }
      sec('bubble', '吹き出しコメントの設定');
      pane.appendChild(UI.row('出す場所', UI.select(c.bubPos, [['bottom', '画面の下'], ['top', '画面の上'], ['left', '画面の左'], ['right', '画面の右']], function (v) { c.bubPos = v; save(); draw(); })));
      var side = LI.isSidePos(c.bubPos);
      pane.appendChild(UI.row('並べ方', UI.select(c.bubLayout, [['overlap', side ? '縦に1列に並べる（入りきらないときは重ねる）' : '1行に並べる（入りきらないときは重ねる）'], ['wrap', side ? '入りきらないときは複数列に並べる' : '入りきらないときは複数行に並べる']], function (v) { c.bubLayout = v; save(); draw(); })));
      if (c.bubLayout !== 'wrap') num(side ? '重ねたときの左右のずれ' : '重ねたときの上下のずれ', 'bubShift', 'px（0＝ずらさない）');
      num('文字の大きさ', 'bubSize', 'px');
      num('吹き出しの幅の上限（画面の上・下）', 'bubMaxW', 'px（長いコメントは折り返す）', 10);
      num('吹き出しの幅の上限（画面の左・右）', 'bubMaxWSide', 'px（長いコメントは折り返す）', 10);
      col('吹き出しの色', 'bubbleBg'); col('吹き出しの文字', 'bubbleColor');
      pane.appendChild(UI.row('吹き出しの形', UI.select(c.bubbleShape, [['round', '角丸'], ['pill', 'まるい'], ['square', '四角']], function (v) { c.bubbleShape = v; save(); })));
      num('不透明度', 'bubOpacity', '（0〜1）', 0.05);
      num('表示時間', 'life', '秒', 0.5);
      num('一度に出す最大数', 'max', '個（古いものから消えます）');
      chk('ニックネームも表示する', 'bubName');
      sec('side', 'チャット欄コメント（横の欄）の設定');
      num('文字の大きさ', 'sideSize', 'px'); col('背景の色', 'sideBg'); col('文字の色', 'sideColor');
      num('背景の不透明度', 'sideOpacity', '（0〜1）', 0.05);
      chk('ニックネームも表示する', 'sideName');
      pane.appendChild(UI.check(c.sideAuto, '位置はデザインに合わせて自動で決める', function (v) { c.sideAuto = v; save(); draw(); }));
      pane.appendChild(h('div', { class: 'note', text: '発表中に横の欄をドラッグすると動かせ、端をドラッグすると大きさを変えられます。' }));
      if (!c.sideAuto) ['x', 'y', 'w', 'h'].forEach(function (k, i) {
        pane.appendChild(UI.row(['左', '上', '幅', '高さ'][i], UI.num(c.side[k], function (v) { c.side[k] = v; save(); }), 'px'));
      });
      pane = keep;
      pane.appendChild(cols);
    }

    /* 記録を保存したあとの知らせ */
    function savedModal(files, dir, extra) {
      var items = files.map(function (f) { return h('div', { class: 'note', text: f }); });
      if (dir) items.unshift(h('div', { class: 'note', style: { color: '#1f2633' }, text: '選んだフォルダ「' + (dir.name || '') + '」に、次のファイルを保存しました。' }));
      if (extra) items.push(h('div', { class: 'note', text: extra }));
      UI.modal('保存しました', h('div', null, items), dir ? [{ label: '閉じる', primary: true }] : [{ label: 'フォルダを開く', onClick: function () { SA.api.openFolder(E.name); } }, { label: '閉じる', primary: true }]);
    }
    function saveFailed(e) {
      if (e && e.name === 'AbortError') { UI.toast('保存をやめました'); return; }
      UI.toast('保存できませんでした：' + ((e && e.message) || e), 6000);
    }
    function drawHistory() {
      if (!L.user || !L.isAdmin) { pane.appendChild(h('div', { class: 'note', text: '「報告」のタブで、発表者のGoogleアカウントでログインしてください。' })); return; }
      pane.appendChild(h('div', { class: 'note', text: L.canPickDir() ? '報告ごとの記録を、CSVファイル（Excelで開けます）に保存します。保存のたびに、保存するフォルダを選べます（次からは前に選んだフォルダから開きます）。' : '報告ごとの記録を、CSVファイル（Excelで開けます）に保存します。保存先は、いま開いているスライドのフォルダです（Microsoft Edge か Google Chrome で開くと、保存するフォルダを選べます）。' }));
      var kinds = { attend: true, chat: true, react: true, quiz: true };
      pane.appendChild(h('div', { class: 'btns' }, [
        UI.check(true, '出席（' + LI.sidLabelOf(L.settings && L.settings.entry) + '・ニックネーム）', function (v) { kinds.attend = v; }),
        UI.check(true, 'チャット', function (v) { kinds.chat = v; }),
        UI.check(true, 'リアクション', function (v) { kinds.react = v; }),
        UI.check(true, 'クイズ・問題演習', function (v) { kinds.quiz = v; })
      ]));
      var list = h('div', { class: 'note', text: '読み込み中…' });
      pane.appendChild(list);
      L.listRooms().then(function (rooms) {
        list.innerHTML = '';
        if (!rooms.length) { list.textContent = 'まだ記録はありません。'; return; }
        var courses = [];
        rooms.forEach(function (r) { var c = r.course || r.project; if (c && courses.indexOf(c) < 0) courses.push(c); });
        var cur = (E.p.meta.course && courses.indexOf(E.p.meta.course) >= 0) ? E.p.meta.course : courses[0];
        var sel = UI.select(cur, courses.map(function (c) { return [c, c]; }), function (v) { cur = v; });
        list.appendChild(h('div', { class: 'live-course' }, [
          h('b', { text: '全回分の出席表：' }), sel,
          h('button', { class: 'btn small primary', text: '出席表をCSVで保存', onclick: function () {
            // 保存するフォルダを選ぶ画面は、押した直後に開く（ブラウザの決まりで、あとからは開けない）
            L.pickRecordDir().then(function (dir) {
              UI.toast('保存しています…', 2000);
              return L.exportCourse(cur, rooms, E.name, dir).then(function (files) { savedModal(files, dir, LI.sidLabelOf(L.settings && L.settings.entry) + 'ごとに、各回の出席（○）・出席回数・コメント数・リアクション数をまとめています。'); });
            }).catch(saveFailed);
          } })
        ]));
        var t = h('table', { class: 'bullet-table' });
        t.appendChild(h('tr', null, ['日時', '部屋', '報告', '状態', ''].map(function (x) { return h('th', { text: x }); })));
        rooms.forEach(function (r) {
          var ops = h('div', { class: 'btns', style: { margin: 0 } }, [
            h('button', { class: 'btn small primary', text: 'CSVで保存', onclick: function () {
              L.pickRecordDir().then(function (dir) {
                UI.toast('保存しています…', 2000);
                return L.exportRoom(r.code, kinds, E.name, dir).then(function (files) { savedModal(files, dir); });
              }).catch(saveFailed);
            } }),
            h('button', { class: 'btn small danger', text: '削除', onclick: function () {
              UI.confirm('部屋 ' + r.code + '（' + (r.title || '') + '）の記録をすべて削除しますか？元に戻せません。', '削除').then(function (ok) { if (ok) L.deleteRoom(r.code, r.rid || null).then(function () { UI.toast('部屋 ' + r.code + ' の記録を削除しました', 4000); draw(); }, function (e) { UI.toast('削除できませんでした（' + e.message + '）。記録はそのまま残っています', 7000); draw(); }); });
            } })
          ]);
          if (!r.active && r.pendingGrade) ops.insertBefore(h('button', { class: 'btn small danger', text: '⚠ 保留中の採点をする', title: '報告を終えたときに採点できなかったクイズを採点します（出題時の内容、なければ報告の資料を使います）', onclick: function () {
            UI.toast('採点しています…', 4000);
            SA.quiz.regradeRoom(r.code, r.project, r.rid || null).then(function (res) {
              UI.toast(res.left ? res.done + '件を採点しました。' + res.left + '件は採点できませんでした（報告の資料「' + (r.project || '') + '」を開けるか確かめてください）' : '保留中の採点が済みました（' + res.done + '件）', 8000);
              draw();
            }).catch(function (e) { UI.toast('うまくいきませんでした：' + e.message, 6000); });
          } }), ops.firstChild);
          if (!r.active) ops.insertBefore(h('button', { class: 'btn small' + (r.review ? '' : ''), text: r.review ? '復習の公開をやめる' : '復習用に公開', title: '報告のあとも、参加者が同じURLでスライドを見返し、穴埋めや4択クイズに何度でも挑戦できるようにします', onclick: function () {
            UI.toast(r.review ? '公開をやめています…' : '復習用に公開しています…', 4000);
            var done = function () { UI.toast(r.review ? '復習の公開をやめました' : '復習用に公開しました：' + L.link(r.code), 6000); draw(); };
            (r.review ? L.stopReview(r.code, r.rid || null) : L.publishReview(r.code, r.project || E.name, r.rid || null)).then(done)
              .catch(function (e) {
                if (!e || !e.missing) { UI.toast('うまくいきませんでした：' + e.message, 6000); return; }
                // 読み込めない画像がある：知らせて、やり直すか、その画像を除いて公開するかを選んでもらう
                UI.confirm(e.message + '\n\nこのまま、読み込めないもの（画像・穴埋め練習）を除いて公開することもできます（あとで資料を直して、公開をやめてから公開し直せます）。除いて公開しますか？', '除いて公開').then(function (ok) {
                  if (!ok) return;
                  UI.toast('復習用に公開しています…', 4000);
                  L.publishReview(r.code, r.project || E.name, r.rid || null, { allowMissing: true }).then(done, function (e2) { UI.toast('うまくいきませんでした：' + e2.message, 6000); });
                });
              });
          } }), ops.firstChild);
          t.appendChild(h('tr', null, [h('td', { text: SA.fmtTime(r.createdAt, true) }), h('td', { text: r.code }), h('td', { text: r.title || '' }), h('td', { text: r.active ? '報告中' : r.review ? '終了・復習公開中' : '終了' }), h('td', null, [ops])]));
        });
        list.appendChild(t);
      }).catch(function (e) { list.textContent = '読み込めませんでした：' + e.message; });
    }

    function drawSettings() {
      pane.appendChild(UI.row('参加者ページのURL', UI.text(L.settings.studentUrl, function (v) { L.settings.studentUrl = v.trim(); L.saveSettings(); verBox.replaceWith(verBox = studentVersionNote(true)); })));
      var verBox = studentVersionNote(true);
      pane.appendChild(verBox);
      pane.appendChild(h('div', { class: 'note', text: 'ひらぷのフォルダの「受講生ページ（アップロード用）」の index.html と firebase-config.js を、ウェブサーバー（大学や自分のウェブサイトなど）に置いた場所のURLです。QRコードはこのURLに部屋番号を付けて作ります。' }));
      if (L.user) {
        pane.appendChild(h('div', { class: 'note', text: 'ログイン中：' + (L.user.email || '') + (L.isAdmin ? '（発表者として登録済み）' : '') }));
        pane.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn small', text: 'ログアウト', onclick: function () { L.signOut().then(function () { tab = 0; draw(); }); } })]));
      }
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(L.autoResume, 500); });
  else setTimeout(L.autoResume, 500);
})();
