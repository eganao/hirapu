/* ひらぷ：編集画面（1）開く・閉じる・保存、元に戻す・やり直し、全体の描画、左のスライド一覧
   （2）キャンバス・要素の追加と削除・発表 → editor-canvas.js ／（3）表 → editor-table.js ／
   （4）表紙・見出しなどの直接編集 → editor-fields.js ／（5）文字の編集 → editor-text.js ／
   （6）書式バーと右の設定パネル → editor-panel.js ／（7）マウス・キーボードの操作の登録 → editor-events.js */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var E = SA.editor = {
    name: null, p: null, ctx: null, cur: 0, sel: [], editing: null, editCell: null,
    hist: [], hpos: -1, hideBlanks: false, scale: 1, clip: null, area: 'canvas', curBlank: null, savedRange: null
  };
  /* 編集画面は、役割ごとにファイルを分けている（editor.js・editor-canvas.js・editor-table.js・editor-fields.js・
     editor-text.js・editor-panel.js・editor-events.js）。ファイルどうしで使い合う関数は EI（E.internal）に入れる。
     ほかの画面（main.js など）からは、これまでどおり E（SA.editor）の関数を使う */
  var EI = E.internal = {};
  var CLIP_MARK = '[[jugyo-slide-elements]]';
  var SLIDE_MARK = '[[jugyo-slide-slides]]';   // スライドをまるごとコピーしたときに、クリップボードに入れる印

  function $(id) { return document.getElementById(id); }
  function slide() { return E.p.slides[E.cur]; }
  function elById(id) { var s = slide(); for (var i = 0; i < s.elements.length; i++) if (s.elements[i].id === id) return s.elements[i]; return null; }
  function selEls() { return E.sel.map(elById).filter(Boolean); }
  E.slide = slide; E.elById = elById; E.selEls = selEls;

  /* =========================================================
     開く・閉じる・保存
     ========================================================= */
  E.open = function (name, project, opts) {
    // ほかのタブで開かれてお休みしていたタブで開き直すときは、お休みをやめる
    E.locked = false;
    endClaim();
    if (E.lockBox) { E.lockBox.remove(); E.lockBox = null; }
    if (E.reloadBox) { E.reloadBox.remove(); E.reloadBox = null; }
    if (E.dirBox) { E.dirBox.remove(); E.dirBox = null; }
    // この教材を読み込んだ保存フォルダを、このタブの保存フォルダにする（保存フォルダが変わったあとは、ここからは保存しない）
    SA.api.bindDir(project);
    E.name = name;
    E.p = SA.upgradeProject(project);
    SA.fixDuplicateBlankIds(E.p);
    E.cur = 0; E.sel = []; E.editing = null; E.editCell = null; E.selField = null; E.editField = null;
    E.slideSel = []; E.slideAnchor = null;
    E.hist = []; E.hpos = -1;
    clearTimeout(saveT); pendingSave = false;   // 読み込んだ内容は保存されている内容と同じ
    E.assetBase = SA.api.assetBase(name);
    E.ctx = SA.computeContext(E.p);
    pushHistory();
    $('start').classList.add('hidden');
    $('editor').classList.remove('hidden');
    $('tbTitle').textContent = name;
    document.title = name + ' - ひらぷ';
    setSaveState('保存済み');
    E.renderAll();
    setTimeout(EI.fitCanvas, 0);
    // 続いている授業の教材を開いたときは、受け付け中のクイズの採点を再開する
    if (SA.live && SA.live.canPresentFor(name) && SA.quiz) SA.quiz.resume();
    // ほかのタブで同じスライドを開いていたら、そちらの変更を保存してもらってから、そちらの編集はお休みにしてもらう
    if (!(opts && opts.noClaim)) claimTab();
  };

  E.close = function () {
    if (E.closing) return E.closing;
    EI.exitEdit();
    if (E.editField) EI.commitFieldEdit();
    // 保存が終わるまで、画面をおおって編集できないようにする（途中で加えた編集が失われないように）
    var importing = E.imports.length;
    var cover = h('div', { class: 'modal-bg save-cover' }, [h('div', { class: 'modal', style: { padding: '18px 26px', fontSize: '15px' }, text: importing ? '画像を取り込んでいます…（終わったら保存して一覧に戻ります）' : '保存しています…' })]);
    document.body.appendChild(cover);
    // 保存のあいだに変更があれば、それも保存してから閉じる
    function saveAll(n) { return E.saveNow().then(function (ok) { return ok && pendingSave && E.p && n < 5 ? saveAll(n + 1) : ok && !pendingSave; }); }
    // 画像の取り込みの途中なら、それが終わってから保存する
    E.closing = Promise.all(E.imports.slice()).then(function () { return saveAll(0); }).then(function (ok) {
      cover.remove();
      E.closing = null;
      if (ok === false || !E.p) {
        // 保存できなかったときは編集画面のまま残す（編集中の内容を失わないように）
        if (!E.p) return true;
        UI.modal('保存できませんでした', h('div', { class: 'note', style: { fontSize: '14px', color: '#1f2633', lineHeight: '1.7', whiteSpace: 'pre-line' },
          text: 'スライドを保存できなかったため、一覧には戻らずに編集画面のままにしています。\nひらぷが終了していないか確かめてから「もう一度保存して一覧へ」を押してください。' }), [
          { label: '編集を続ける' },
          { label: 'もう一度保存して一覧へ', primary: true, onClick: function () { pendingSave = true; E.close(); } }
        ]);
        return false;
      }
      E.p = null; E.name = null; E.locked = false;
      endClaim();
      if (E.lockBox) { E.lockBox.remove(); E.lockBox = null; }
      if (E.reloadBox) { E.reloadBox.remove(); E.reloadBox = null; }
      if (E.dirBox) { E.dirBox.remove(); E.dirBox = null; }
      $('editor').classList.add('hidden');
      document.title = 'ひらぷ';
      SA.main.showStart();
      return true;
    });
    return E.closing;
  };

  var saveT = null, saving = null, pendingSave = false, lastSaveOk = true, flushing = false;
  function setSaveState(t, err) {
    var s = $('saveState');
    s.textContent = t;
    s.classList.toggle('err', !!err);
  }
  /* 入力した時点で「未保存」にする（本文の取り込みや再描画は少し遅らせても、タブを閉じるときの確認は出るように） */
  E.markDirty = function () {
    if (!pendingSave) { pendingSave = true; setSaveState('未保存の変更あり'); }
  };
  E.scheduleSave = function () {
    pendingSave = true;
    setSaveState('未保存の変更あり');
    clearTimeout(saveT);
    saveT = setTimeout(E.saveNow, 1200);
  };
  /* 保存する。結果は true（保存できた）／ false（保存できなかった）で返す */
  E.saveNow = function () {
    clearTimeout(saveT);
    if (!E.p) return Promise.resolve(true);
    // ほかのタブで開かれて、編集をお休みしているとき：保存しない（あちらの内容を上書きしないように）。お休みにする前に保存は済ませてある
    // （ほかのタブの保存を待っているあいだ（claim）は、変更の印を残しておき、待ち終わってから保存する）
    if (E.locked && !flushing) { if (!claim) pendingSave = false; return saving || Promise.resolve(true); }
    // 見出し・表紙などの文字を直している途中なら、その内容も入れる（書き換えは続けたまま。
    // 前はここで書き換えを終えていたので、自動保存のあとの貼り付けが文字の最後に入ったり、Backspace で消せなくなったりしていた）
    if (E.editField) EI.syncFieldEdit();
    if (!pendingSave) return saving || Promise.resolve(lastSaveOk);
    if (E.editing) EI.syncEditing();
    pendingSave = false;
    var name = E.name, data = E.p;
    setSaveState('保存中…');
    // 前の保存が終わってから次を書く（書き込みの順番が入れ替わらないように）
    var prev = saving || Promise.resolve();
    var cur = saving = prev.then(function () { return SA.api.save(name, data); }).then(function () {
      lastSaveOk = true;
      // 保存しているあいだに、さらに直したところがあれば「保存済み」にはしない
      // （まだ保存していない変更がある／次の保存が控えている）
      if (E.p && E.name === name && pendingSave) setSaveState('未保存の変更あり');
      else if (saving !== cur) setSaveState('保存中…');
      else {
        var d = new Date();
        setSaveState('保存済み ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2));
      }
      return true;
    }).catch(function (e) {
      pendingSave = true; lastSaveOk = false;
      if (e && e.dirChanged) { setSaveState('保存できません（保存フォルダが変わりました）', true); return false; }   // 案内は dirChangedLock で出す
      setSaveState('保存できませんでした', true);
      UI.toast('保存できませんでした：' + e.message + (e && e.missing ? '' : '（ひらぷが終了していないか確認してください）'), 6000);
      return false;
    }).then(function (ok) { if (saving === cur) saving = null; return ok; });
    return cur;
  };
  window.addEventListener('beforeunload', function (e) {
    // 未保存の変更があるとき、または保存の途中のときは、閉じる前に確かめる
    if (pendingSave || saving) { if (pendingSave) E.saveNow(); e.preventDefault(); e.returnValue = ''; }
  });

  /* ---------- 同じスライドを2つのタブ（ウィンドウ）で開いたとき ----------
     両方で直すと、あとから保存したほうが前の内容で上書きしてしまう。そこで、あとから開いたタブで編集する：
     ・あとから開いたタブは、前のタブから返事（ack）があれば、前のタブの保存が終わるまで編集を待つ。
       保存が終わったら（released・ok）、保存された内容を読み直してから編集できるようにする
     ・前から開いていたタブは、まだ保存していない変更を保存してから、編集をお休みにする（発表中なら、発表はそのまま続く）。
       保存できなかったときは、お休みにせず「保存し直す」を出す（あとのタブは、それまで待つ） */
  var tabId = SA.uid('tab'), chan = null, claim = null;
  try { if (window.BroadcastChannel) chan = new BroadcastChannel('sa-editor'); } catch (er) { chan = null; }
  E.locked = false;
  function post(m) { m.tab = tabId; try { chan.postMessage(m); } catch (er) { /* 送れなくても続ける */ } }
  function flushSaves(n) { return E.saveNow().then(function (ok) { return ok && pendingSave && E.p && n < 5 ? flushSaves(n + 1) : ok && !pendingSave; }); }
  function reopenFromServer(opts) {
    var name = E.name, cur = E.cur;
    return SA.api.load(name).then(function (p) {
      if (E.name !== name) return;
      E.open(name, p, opts);
      if (cur > 0) E.go(Math.min(cur, E.p.slides.length - 1));
    });
  }
  /* 引き継いだタブ：最新の内容を読み直してから編集する。読み直せなかったときは、編集も保存も止めたままにして
     「もう一度読み込む」を出す（古い内容のまま編集を始めて、ほかのタブで保存した変更を上書きしないように） */
  function reopenOrHold(opts) {
    E.locked = true;
    return reopenFromServer(opts).then(function () {
      if (E.reloadBox) { E.reloadBox.remove(); E.reloadBox = null; }
    }).catch(function (e) { holdReload(e, opts); });
  }
  function holdReload(e, opts) {
    var name = E.name;
    if (!E.p || !name) return;
    E.locked = true;
    clearTimeout(saveT);
    pendingSave = false;
    if (E.reloadBox) E.reloadBox.remove();
    var msg = h('div', { style: { lineHeight: '1.7', whiteSpace: 'pre-line' }, text:
      'ほかのタブで保存した「' + name + '」の最新の内容を、読み込めませんでした。\n' +
      '古い内容のまま編集すると、ほかのタブでの変更を消してしまうので、読み込めるまで、このタブでは編集・保存を止めています。\n' +
      'ひらぷが終了していないか確かめてから「もう一度読み込む」を押してください。' });
    var why = h('div', { style: { marginTop: '8px', fontSize: '12px', color: '#a33' }, text: '（' + ((e && e.message) || e || '読み込めませんでした') + '）' });
    var retry = h('button', { class: 'btn primary', text: 'もう一度読み込む', onclick: function () {
      retry.disabled = true; retry.textContent = '読み込んでいます…';
      reopenFromServer(opts).then(function () {
        if (E.reloadBox === box) { box.remove(); E.reloadBox = null; }
      }).catch(function (e2) {
        retry.disabled = false; retry.textContent = 'もう一度読み込む';
        why.textContent = '（まだ読み込めません：' + ((e2 && e2.message) || e2) + '）';
      });
    } });
    var box = h('div', { class: 'modal-bg tab-lock reload-lock' }, [h('div', { class: 'modal', style: { maxWidth: '480px', padding: '20px 26px' } }, [
      h('h2', { text: '最新の内容を読み込めませんでした' }), msg, why,
      h('div', { class: 'btns', style: { marginTop: '16px', justifyContent: 'flex-end' } }, [
        h('button', { class: 'btn', text: '一覧に戻る', onclick: function () { box.remove(); E.reloadBox = null; E.locked = false; E.close(); } }),
        retry
      ])
    ])]);
    document.body.appendChild(box);
    E.reloadBox = box;
  }
  /* あとから開いたタブ：前のタブの保存を待つ */
  function claimTab() {
    endClaim();
    if (!chan || !E.name) return;
    // 返事を待つあいだは、画面をおおって編集できないようにする（はじめは透明。前のタブから返事があったら、案内を出す）
    var box = h('div', { class: 'modal-bg tab-wait', style: { background: 'transparent' } });
    document.body.appendChild(box);
    claim = { name: E.name, box: box, ackers: {}, saved: false, timer: null, slow: null };
    E.locked = true;   // 待っているあいだは保存しない
    post({ type: 'claim', name: E.name });
    claim.timer = setTimeout(function () { if (claim && !Object.keys(claim.ackers).length) endClaim(true); }, 700);
  }
  function endClaim(unlock) {
    if (!claim) return;
    clearTimeout(claim.timer); clearTimeout(claim.slow);
    claim.box.remove();
    claim = null;
    if (unlock) E.locked = false;
  }
  function claimMessage(text, buttons) {
    if (!claim) return;
    var box = claim.box;
    box.style.background = '';
    box.innerHTML = '';
    box.appendChild(h('div', { class: 'modal', style: { maxWidth: '480px', padding: '20px 26px' } }, [
      h('h2', { text: 'ほかのタブで開いています' }),
      h('div', { style: { lineHeight: '1.7', whiteSpace: 'pre-line' }, text: text }),
      buttons && buttons.length ? h('div', { class: 'btns', style: { marginTop: '16px', justifyContent: 'flex-end' } }, buttons) : null
    ]));
  }
  function claimButtons(force) {
    return [
      h('button', { class: 'btn', text: '一覧に戻る', onclick: function () { endClaim(); E.locked = false; E.close(); } }),
      h('button', { class: 'btn' + (force ? ' danger' : ' primary'), text: force ? '前のタブの変更を捨てて、ここで編集する' : '待たずに、ここで編集する', onclick: function () {
        // 前のタブはお休みのまま。保存されている内容を読み直してから編集する
        endClaim();
        reopenOrHold({ noClaim: true });
      } })
    ];
  }
  function claimDone() {
    if (!claim) return;
    var pend = Object.keys(claim.ackers).filter(function (k) { return claim.ackers[k] !== 'ok'; });
    if (pend.length) return;
    endClaim();
    // 前のタブの保存が終わったら、いつも保存されている内容を読み直してから編集する（読み直すまでは保存しない）。
    // こちらが読み込んだあと、引き継ぎの知らせが届く前に、前のタブの保存が終わっていることがある（そのときは saved が付かない）
    reopenOrHold({ noClaim: true });
  }
  /* 前から開いていたタブ：お休みにする（保存できなかったときは「保存し直す」を出す） */
  function lockTab(failed) {
    var name = E.name;
    if (E.lockBox) E.lockBox.remove();
    var msg = failed
      ? '「' + name + '」を、ほかのタブ（ウィンドウ）で開きましたが、こちらのタブの変更を保存できませんでした。\nひらぷが終了していないか確かめてから「保存し直す」を押してください。保存できるまで、ほかのタブは編集を待っています。'
      : '「' + name + '」を、ほかのタブ（ウィンドウ）で開いたので、こちらのタブでの編集はお休みにしました（ここまでの変更は保存してあります）。';
    var btns = failed ? [
      h('button', { class: 'btn', text: 'このタブで編集を続ける', onclick: function () {
        // 保存できていない変更があるので、読み直さずに、このタブで続ける（ほかのタブは、まだ何も直していないので、お休みになる）
        box.remove(); E.lockBox = null; E.locked = false; pendingSave = true; claimTab();
      } }),
      h('button', { class: 'btn primary', text: '保存し直す', onclick: function () {
        flushing = true; pendingSave = true;
        flushSaves(0).then(function (ok) {
          flushing = false;
          if (E.name !== name) return;
          if (ok) { lockTab(false); post({ type: 'released', name: name, saved: true, ok: true }); }
          else UI.toast('まだ保存できません。ひらぷが終了していないか確かめてください。', 6000);
        });
      } })
    ] : [
      h('button', { class: 'btn', text: '一覧に戻る', onclick: function () { box.remove(); E.lockBox = null; E.close(); } }),
      h('button', { class: 'btn primary', text: 'このタブで編集を続ける', onclick: function () {
        // ほかのタブで直した内容を読み直してから、こちらで編集する（ほかのタブは、保存してからお休みになる）
        reopenFromServer().catch(function (e) { UI.toast('開き直せませんでした：' + (e && e.message || e), 5000); });
      } })
    ];
    var box = h('div', { class: 'modal-bg tab-lock' }, [h('div', { class: 'modal', style: { maxWidth: '470px', padding: '20px 26px' } }, [
      h('h2', { text: failed ? '保存できませんでした' : 'ほかのタブで開かれました' }),
      h('div', { style: { lineHeight: '1.7', whiteSpace: 'pre-line' }, text: msg }),
      h('div', { class: 'btns', style: { marginTop: '16px', justifyContent: 'flex-end' } }, btns)
    ])]);
    document.body.appendChild(box);
    E.lockBox = box;
  }
  /* 保存フォルダが変わった（ほかのタブで変えた、または別のブラウザで変えた）：前の保存フォルダから開いた教材は保存しない */
  function dirChangedLock(dir) {
    if (!E.p || E.dirBox) return;
    var name = E.name;
    E.locked = true;
    clearTimeout(saveT);
    var box = h('div', { class: 'modal-bg tab-lock dir-lock' }, [h('div', { class: 'modal', style: { maxWidth: '500px', padding: '20px 26px' } }, [
      h('h2', { text: '保存フォルダが変わりました' }),
      h('div', { style: { lineHeight: '1.7', whiteSpace: 'pre-line' }, text:
        '保存フォルダが' + (dir ? '「' + dir + '」' : 'ほかのフォルダ') + 'に変わりました。\n' +
        'このタブの「' + name + '」は前の保存フォルダから開いたものなので、ここでの変更は保存しません（新しい保存フォルダにある資料を上書きしないため）。\n' +
        '一覧に戻ってから、開き直してください。' }),
      h('div', { class: 'btns', style: { marginTop: '16px', justifyContent: 'flex-end' } }, [
        h('button', { class: 'btn primary', text: '一覧に戻る', onclick: function () { box.remove(); E.dirBox = null; E.close(); } })
      ])
    ])]);
    document.body.appendChild(box);
    E.dirBox = box;
  }
  window.addEventListener('sa-dirchanged', function (ev) {
    if (E.p && !$('editor').classList.contains('hidden')) dirChangedLock(ev.detail && ev.detail.dir);
  });
  if (chan) chan.onmessage = function (ev) {
    var m = ev.data || {};
    // 一覧画面の「使っていない画像・動画を片付ける」から：いま開いている教材を知らせる（開いている教材は片付けない）
    if (m.type === 'who') { if (E.p && E.name) post({ type: 'here', name: E.name }); return; }
    if (!E.p || m.name !== E.name || m.tab === tabId) return;
    if (m.type === 'claim') {
      if (claim) {
        // こちらも待っているところ（まだ何も直していない）：すぐに譲って、お休みにする
        post({ type: 'ack', name: m.name, to: m.tab });
        endClaim();
        lockTab(false);
        post({ type: 'released', name: m.name, to: m.tab, saved: false, ok: true });
        return;
      }
      if (E.locked && !flushing) return;   // もうお休みしている
      post({ type: 'ack', name: m.name, to: m.tab });
      if (flushing) return;                 // 保存の途中：終わったら released を送る
      // 書きかけの文字を確定して、まだ保存していない変更を保存してから、編集をお休みにする
      EI.exitEdit();
      if (E.editField) EI.commitFieldEdit();
      var had = pendingSave || !!saving;
      E.locked = true; flushing = true;
      (had ? flushSaves(0) : Promise.resolve(true)).then(function (ok) {
        flushing = false;
        if (E.name !== m.name) return;
        lockTab(!ok);
        post({ type: 'released', name: m.name, saved: had && ok, ok: !!ok });
      });
    } else if (m.type === 'ack' && claim && m.to === tabId) {
      if (!claim.ackers[m.tab]) claim.ackers[m.tab] = 'wait';
      claimMessage('「' + E.name + '」は、ほかのタブ（ウィンドウ）でも開いています。\nそちらの変更を保存してから、こちらで編集できるようにします。少しお待ちください…');
      clearTimeout(claim.slow);
      claim.slow = setTimeout(function () {
        claimMessage('ほかのタブの保存に時間がかかっています。\nしばらく待っても進まないときは、そのタブを確かめてください。', claimButtons(false));
      }, 20000);
    } else if (m.type === 'released' && claim && (!m.to || m.to === tabId) && claim.ackers[m.tab]) {
      if (m.saved) claim.saved = true;
      if (m.ok) { claim.ackers[m.tab] = 'ok'; claimDone(); }
      else {
        claim.ackers[m.tab] = 'fail';
        clearTimeout(claim.slow);
        claimMessage('ほかのタブ（ウィンドウ）で、まだ保存できていない変更があります。\nそのタブで「保存し直す」を押すと、保存された内容をこちらで読み直して、編集できるようになります。', claimButtons(true));
      }
    }
  };

  /* =========================================================
     履歴（元に戻す・やり直し）
     ========================================================= */
  /* 履歴の1つ分：教材の全体設定（スライド以外）と、スライド1枚ずつの JSON に分けて持つ。
     1つ前の履歴と同じスライドは、同じ文字列をそのまま使う（変わったスライドの分だけ新しく持つ）。
     （前は、変更のたびに教材全体の JSON を持っていたので、61枚の教材で150回直すと約13MBになっていた） */
  function snapshot() {
    var p = E.p, prev = E.hpos >= 0 ? E.hist[E.hpos] : null, old = {};
    if (prev) prev.ids.forEach(function (id, k) { old[id] = prev.slides[k]; });
    var rest = {};
    Object.keys(p).forEach(function (k) { if (k !== 'slides') rest[k] = p[k]; });
    var meta = JSON.stringify(rest);
    if (prev && prev.meta === meta) meta = prev.meta;
    var ids = [], slides = [];
    p.slides.forEach(function (x) { var t = JSON.stringify(x), o = old[x.id]; ids.push(x.id); slides.push(o === t ? o : t); });
    return { meta: meta, ids: ids, slides: slides, cur: E.cur };
  }
  // 中身が同じなら同じ履歴（開いているスライドが違うだけでは、履歴を増やさない。増やすと、元に戻すでスライドが移るだけになる）
  function sameSnap(a, b) {
    if (!a || !b || a.meta !== b.meta || a.slides.length !== b.slides.length) return false;
    for (var i = 0; i < a.slides.length; i++) if (a.slides[i] !== b.slides[i]) return false;
    return true;
  }
  E.histBytes = function () {   // 動作確認用：履歴が持っている文字の量（同じ文字列は1回だけ数える）
    var seen = new Set(), n = 0;
    E.hist.forEach(function (x) { [x.meta].concat(x.slides).forEach(function (t) { if (!seen.has(t)) { seen.add(t); n += t.length; } }); });
    return n;
  };
  function pushHistory() {
    var s = snapshot();
    if (E.hpos >= 0 && sameSnap(E.hist[E.hpos], s)) return;
    E.hist = E.hist.slice(0, E.hpos + 1);
    E.hist.push(s);
    if (E.hist.length > 150) E.hist.shift();
    E.hpos = E.hist.length - 1;
    updateUndoButtons();
  }
  /* 2つの履歴のあいだで変わったスライド（変わった・増えた・消えた） */
  function changedIds(a, b) {
    var m = {}, inB = {}, out = [];
    a.ids.forEach(function (id, k) { m[id] = a.slides[k]; });
    b.ids.forEach(function (id, k) { inB[id] = true; if (m[id] !== b.slides[k]) out.push(id); });
    a.ids.forEach(function (id) { if (!inB[id]) out.push(id); });
    return out;
  }
  /* 履歴に戻す。from＝いまの履歴（元に戻す・やり直しで取り消す・やり直す変更）。
     表示するスライドは、その変更があったスライド（いま開いているスライドの変更なら、そのまま）。
     前は、戻した先の履歴を記録したときに開いていたスライドに移っていたので、
     別のスライドで直したあとでボックスを動かして元に戻すと、そのスライドに飛んでいた */
  function restore(snap, from) {
    var curSlide = E.p.slides[E.cur], curId = curSlide && curSlide.id, keepSel = E.sel.slice();
    var p = JSON.parse(snap.meta);
    p.slides = snap.slides.map(function (t) { return JSON.parse(t); });
    var at = function (id) { return snap.ids.indexOf(id); }, target = -1;
    if (from) {
      var ch = changedIds(from, snap);
      if (curId && ch.indexOf(curId) >= 0 && at(curId) >= 0) target = at(curId);
      for (var i = 0; i < ch.length && target < 0; i++) if (at(ch[i]) >= 0) target = at(ch[i]);
    }
    if (target < 0 && curId && at(curId) >= 0) target = at(curId);
    if (target < 0) target = Math.min(E.cur, p.slides.length - 1);
    E.p = p; E.cur = Math.max(0, target);
    // 同じスライドのままなら、選んでいた枠（まだあれば）を選んだままにする
    var now = E.p.slides[E.cur];
    E.sel = now && now.id === curId ? keepSel.filter(function (id) { return now.elements.some(function (e) { return e.id === id; }); }) : [];
    E.editing = null; E.editCell = null; E.selField = null; E.editField = null;
    E.ctx = SA.computeContext(E.p);
    E.renderAll();
    E.scheduleSave();
  }
  E.undo = function () {
    if (E.editField) EI.commitFieldEdit(true);
    if (E.editing) EI.exitEdit();
    if (E.hpos <= 0) return;
    var from = E.hist[E.hpos];
    E.hpos--; restore(E.hist[E.hpos], from); updateUndoButtons();
  };
  E.redo = function () {
    if (E.editing) EI.exitEdit();
    if (E.hpos >= E.hist.length - 1) return;
    var from = E.hist[E.hpos];
    E.hpos++; restore(E.hist[E.hpos], from); updateUndoButtons();
  };
  function updateUndoButtons() {
    $('tbUndo').disabled = E.hpos <= 0;
    $('tbRedo').disabled = E.hpos >= E.hist.length - 1;
  }

  /* 変更を確定する（再描画・保存・履歴） */
  E.commit = function (opts) {
    opts = opts || {};
    E.ctx = SA.computeContext(E.p);
    pushHistory();
    E.scheduleSave();
    if (!opts.noCanvas) EI.renderCanvas();
    renderThumbsSoon();
    if (!opts.noProps) EI.renderProps();
    EI.renderFmtbar();
  };

  /* =========================================================
     全体の描画
     ========================================================= */
  E.renderAll = function () {
    SA.render.applyBulletCss(E.p);
    E.ctx = SA.computeContext(E.p);
    renderThumbs();
    EI.renderCanvas();
    EI.renderProps();
    EI.renderFmtbar();
    updateUndoButtons();
  };

  /* ---------- スライド一覧 ---------- */
  var thumbT = null, thumbCache = {};
  function renderThumbsSoon() { clearTimeout(thumbT); thumbT = setTimeout(renderThumbs, 250); }
  E.thumbStats = { drawn: 0, reused: 0 };
  /* 縮小画像は、描画に関わる内容（スライド本体・ページ番号・穴埋め番号・目次・デザインなど）が
     変わったものだけ描き直す。同じなら前に描いたものをそのまま使う。
     一覧の行（.sthumb）も、スライドごとに作ったものを使い回す（並べ替え・追加・削除のときは、行を動かすだけ）。
     クリック・右クリック・ドラッグは一覧でまとめて受ける（行の data-i で、何枚目かを調べる） */
  function thumbIndex(item) { var i = parseInt(item.getAttribute('data-i'), 10); return isNaN(i) || !E.p || !E.p.slides[i] ? -1 : i; }
  function initThumbEvents(list) {
    function itemOf(e) { var t = e.target.closest && e.target.closest('.sthumb'); return t && list.contains(t) ? t : null; }
    list.addEventListener('click', function (e) { var it = itemOf(e), i = it ? thumbIndex(it) : -1; if (i < 0) return; E.area = 'list'; slideClick(i, e); });
    list.addEventListener('contextmenu', function (e) {
      var it = itemOf(e), i = it ? thumbIndex(it) : -1;
      if (i < 0) return;
      e.preventDefault(); E.area = 'list';
      // 複数選んだスライドの上で右クリック：まとめて削除・非表示
      if (multiSel() && E.slideSel.indexOf(E.p.slides[i].id) >= 0) { multiMenu(e.clientX, e.clientY); return; }
      E.go(i); slideMenu(e.clientX, e.clientY, i);
    });
    list.addEventListener('dragstart', function (e) { var it = itemOf(e), i = it ? thumbIndex(it) : -1; if (i < 0) return; e.dataTransfer.setData('text/x-slide', String(i)); e.dataTransfer.effectAllowed = 'move'; });
    list.addEventListener('dragover', function (e) {
      var it = itemOf(e);
      if (!it || !e.dataTransfer.types.includes('text/x-slide')) return;
      e.preventDefault();
      var r = it.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
      it.classList.toggle('drop-after', after); it.classList.toggle('drop-before', !after);
    });
    list.addEventListener('dragleave', function (e) { var it = itemOf(e); if (it) it.classList.remove('drop-after', 'drop-before'); });
    list.addEventListener('drop', function (e) {
      var it = itemOf(e), i = it ? thumbIndex(it) : -1;
      if (i < 0) return;
      var from = parseInt(e.dataTransfer.getData('text/x-slide'), 10);
      it.classList.remove('drop-after', 'drop-before');
      if (isNaN(from)) return;
      e.preventDefault();
      var r = it.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
      moveSlide(from, i + (after ? 1 : 0));
    });
  }
  /* 穴埋めクイズ（このファイルから出題）の出題範囲に入っている本文スライドの id（一覧を作るたびに1回だけ調べる） */
  function fillRangeIds(p) {
    var out = {};
    if (!SA.quiz) return out;
    p.slides.forEach(function (s) {
      if (s.type !== 'quiz' || !s.quiz || s.quiz.kind !== 'fill' || s.quiz.src !== 'self') return;
      SA.quiz.rangeIdx(p, s.quiz).forEach(function (k) { out[p.slides[k].id] = 1; });
    });
    return out;
  }
  function renderThumbs() {
    if (!E.p) return;
    clearTimeout(thumbT);
    var list = $('slideList');
    if (!list.saDeleg) { list.saDeleg = true; initThumbEvents(list); }
    var scroll = list.scrollTop;
    var ctx = E.ctx, p = E.p;
    var common = JSON.stringify([p.design, p.bullets, p.meta, p.anim, p.options, ctx.toc, ctx.total, E.assetBase]);
    var next = {}, inRangeIds = fillRangeIds(p), secOf = {}, order = null;
    ctx.toc.forEach(function (t) { secOf[t.slideIndex] = t.n; });
    // 複数選択：もうないスライドは選択から外す
    var ids = {};
    p.slides.forEach(function (x) { ids[x.id] = 1; });
    E.slideSel = (E.slideSel || []).filter(function (id) { return ids[id]; });
    var multi = E.slideSel.length >= 2, msel = {};
    E.slideSel.forEach(function (id) { msel[id] = 1; });
    p.slides.forEach(function (s, i) {
      var secNo = secOf[i] != null ? secOf[i] : null;
      var bl = ctx.slideBlanks[i] || [];
      var inRange = s.type === 'body' && !!inRangeIds[s.id];
      // クイズのスライドは、スライドの並びが変わると表示（出題範囲の番号など）が変わるので、並びも比べる
      if (s.type === 'quiz' && order == null) order = p.slides.map(function (x) { return x.id; }).join(',');
      var sig = common + JSON.stringify([s, ctx.pageOf[i], ctx.sectionOf[i], secNo, bl.map(function (b) { return [b.bid, b.n, b.nonum ? 1 : 0]; }), inRange,
        s.type === 'quiz' ? order : 0]);
      var old = thumbCache[s.id], frame, item;
      if (old && !old.used) {
        old.used = true; item = old.item;
        if (old.sig === sig) { frame = old.frame; E.thumbStats.reused++; }
      }
      if (!frame) {
        E.thumbStats.drawn++;
        frame = h('div', { class: 'frame' });
        frame.appendChild(SA.render.slide(p, i, { mode: 'thumb', ctx: ctx, assetBase: E.assetBase }));
        if (s.type !== 'body') frame.appendChild(h('span', { class: 'type', text: s.type === 'cover' ? '表紙' : s.type === 'quiz' ? ((s.quiz || {}).kind === 'vote' ? '投票' : 'クイズ') : '中表紙' }));
        else if (inRange) frame.appendChild(h('span', { class: 'type qrange', text: '穴埋め問題', title: '穴埋めクイズの問題に使うスライド' }));
        if (bl.length) {
          var ns = bl.filter(function (b) { return !b.nonum; }).map(function (b) { return b.n; });
          var lo = Math.min.apply(null, ns), hi = Math.max.apply(null, ns);
          frame.appendChild(h('span', { class: 'badge', text: !ns.length ? '穴埋め' : lo === hi ? SA.circled(lo) : SA.circled(lo) + '〜' + SA.circled(hi) }));
        }
        if (s.hidden) frame.appendChild(h('span', { class: 'badge', style: { left: '3px', right: 'auto' }, text: '非表示' }));
      }
      if (!item) { item = h('div', { class: 'sthumb', draggable: 'true' }, [h('div', { class: 'no' })]); }
      item.className = 'sthumb' + (i === E.cur ? ' cur' : '') + (s.hidden ? ' hid' : '') + (multi && msel[s.id] ? ' msel' : '');
      item.setAttribute('data-i', i);
      var noHtml = (s.hidden ? '－' : ctx.pageOf[i]) + (secNo != null ? '<span class="sec">§' + secNo + '</span>' : '');
      var no = item.firstChild;
      if (no.saHtml !== noHtml) { no.innerHTML = noHtml; no.saHtml = noHtml; }
      if (no.nextSibling !== frame) { if (no.nextSibling) item.replaceChild(frame, no.nextSibling); else item.appendChild(frame); }
      next[s.id] = { sig: sig, frame: frame, item: item };
      // 並び順どおりに置く（同じ場所にあれば動かさない）
      var at = list.children[i];
      if (at !== item) list.insertBefore(item, at || null);
    });
    // もうないスライドの行を外す（範囲選択の枠など、行でないものは残す）
    var rows = list.querySelectorAll(':scope > .sthumb');
    for (var r = p.slides.length; r < rows.length; r++) rows[r].remove();
    thumbCache = next;
    renderSelBar();
    markIns();
    list.scrollTop = scroll;
    var cur = list.querySelector('.sthumb.cur');
    if (cur) {
      var lr = list.getBoundingClientRect(), cr = cur.getBoundingClientRect();
      if (cr.top < lr.top || cr.bottom > lr.bottom) cur.scrollIntoView({ block: 'nearest' });
    }
  }
  E.renderThumbs = renderThumbs;

  function moveSlide(from, to) {
    if (to > from) to--;
    if (from === to) return;
    var s = E.p.slides.splice(from, 1)[0];
    E.p.slides.splice(to, 0, s);
    E.cur = to; E.sel = []; E.slideSel = [];
    E.commit();
  }

  /* ---------- スライド一覧の複数選択（Ctrl＋クリック・Shift＋クリック・何もない所からの範囲ドラッグ）→ まとめて削除など ---------- */
  function slideSelIdx() {
    var ids = E.slideSel || [], out = [];
    E.p.slides.forEach(function (s, i) { if (ids.indexOf(s.id) >= 0) out.push(i); });
    return out;
  }
  function multiSel() { return slideSelIdx().length >= 2; }
  function markSlideSel(noBar) {
    var multi = multiSel(), ids = E.slideSel || [];
    $('slideList').querySelectorAll('.sthumb').forEach(function (t, k) { var s = E.p.slides[k]; t.classList.toggle('msel', multi && !!s && ids.indexOf(s.id) >= 0); });
    if (!noBar) renderSelBar();   // 範囲ドラッグの途中は、上の帯を出し入れしない（一覧が上下にずれないように）
  }
  function clearSlideSel() { E.slideSel = []; markSlideSel(); }

  /* ---------- スライドとスライドの間（スライドを入れる位置） ----------
     一覧のすき間（スライドとスライドのあいだ・いちばん下）をクリックすると、そこに線が出る。
     そのあとの「＋本文」などの追加と、スライドの貼り付けは、その位置に入る。
     スライドをクリックしたとき・編集の画面をクリックしたとき・Esc でやめる */
  E.insAt = null;
  function markIns() {
    var list = $('slideList'), n = E.p ? E.p.slides.length : 0;
    if (!list) return;
    list.classList.toggle('has-ins', E.insAt != null);
    list.querySelectorAll('.sthumb').forEach(function (t, k) {
      t.classList.toggle('ins-before', E.insAt === k);
      t.classList.toggle('ins-after', E.insAt === n && k === n - 1);
    });
  }
  function setIns(at) {
    E.insAt = at;
    if (at != null) { E.slideSel = []; markSlideSel(); }
    markIns();
    EI.updateHint();
  }
  E.setIns = setIns;
  function insPos() { return E.insAt != null && E.p ? Math.max(0, Math.min(E.p.slides.length, E.insAt)) : null; }
  /* 一覧の上の帯：「◯枚を選択中　削除　解除」 */
  function renderSelBar() {
    var bar = $('slideSelBar');
    if (!bar) return;
    var idx = E.p ? slideSelIdx() : [];
    bar.innerHTML = '';
    if (idx.length < 2) { bar.style.display = 'none'; return; }
    bar.style.display = '';
    bar.appendChild(h('span', { class: 'n', text: idx.length + '枚を選択中' }));
    bar.appendChild(h('button', { class: 'btn small danger', text: '削除', title: '選んだスライドをまとめて削除します（Delete キーでも）', onclick: function () { E.deleteSlides(slideSelIdx()); } }));
    bar.appendChild(h('button', { class: 'btn small', text: '解除', title: '選択を解除します（Esc キーでも）', onclick: clearSlideSel }));
  }
  /* 選んだまま、そのスライドを表示する */
  function goKeep(i) {
    var keep = E.slideSel, anchor = E.slideAnchor;
    E.go(i);
    E.slideSel = keep; E.slideAnchor = anchor;
    markSlideSel();
  }
  function selectRange(i) {
    var a = E.p.slides.findIndex(function (x) { return x.id === E.slideAnchor; });
    if (a < 0) { a = E.cur; E.slideAnchor = E.p.slides[a].id; }
    var lo = Math.min(a, i), hi = Math.max(a, i);
    E.slideSel = E.p.slides.slice(lo, hi + 1).map(function (x) { return x.id; });
    goKeep(i);
  }
  function slideClick(i, e) {
    var s = E.p.slides[i];
    if (!s) return;
    if (e.shiftKey) { selectRange(i); return; }   // Shift＋クリック：前に選んだスライドからここまで
    if (e.ctrlKey || e.metaKey) {                   // Ctrl＋クリック：1枚ずつ足す・外す
      var ids = (E.slideSel || []).slice();
      if (!ids.length) ids = [E.p.slides[E.cur].id];
      var k = ids.indexOf(s.id);
      if (k >= 0) {
        ids.splice(k, 1);
        E.slideSel = ids;
        if (i === E.cur && ids.length) goKeep(E.p.slides.findIndex(function (x) { return x.id === ids[ids.length - 1]; }));
        else markSlideSel();
      } else {
        ids.push(s.id);
        E.slideSel = ids; E.slideAnchor = s.id;
        goKeep(i);
      }
      return;
    }
    E.go(i);
  }
  function multiMenu(x, y) {
    var idx = slideSelIdx(), n = idx.length, allHidden = idx.every(function (k) { return E.p.slides[k].hidden; });
    UI.menu(x, y, [
      { label: '選んだ' + n + '枚を削除', onClick: function () { E.deleteSlides(idx); } },
      { label: '選んだ' + n + '枚を' + (allHidden ? '発表で表示する' : '発表で非表示にする'), onClick: function () { idx.forEach(function (k) { E.p.slides[k].hidden = !allHidden; }); E.commit(); } },
      '-',
      { label: '選択を解除', onClick: clearSlideSel }
    ]);
  }
  /* 選んだスライドをまとめて削除（1回の Ctrl+Z で元に戻る） */
  E.deleteSlides = function (idx) {
    idx = (idx || []).slice().sort(function (a, b) { return a - b; });
    if (!idx.length) return;
    if (idx.length === 1) { E.slideSel = []; E.deleteSlide(idx[0]); return; }
    if (idx.length >= E.p.slides.length) { UI.toast('すべてのスライドは削除できません（1枚は残してください）'); return; }
    EI.exitEdit();
    if (E.editField) EI.commitFieldEdit();
    for (var k = idx.length - 1; k >= 0; k--) E.p.slides.splice(idx[k], 1);
    E.cur = Math.min(idx[0], E.p.slides.length - 1); E.sel = []; E.slideSel = [];
    E.commit();
    UI.toast(idx.length + '枚のスライドを削除しました（Ctrl+Z で元に戻せます）');
  };

  E.go = function (i) {
    if (i < 0 || i >= E.p.slides.length) return;
    EI.exitEdit();
    if (E.editField) EI.commitFieldEdit();
    if (E.drawMode) EI.endDrawMode();
    E.cur = i; E.sel = []; E.curBlank = null; E.selField = null; E.insAt = null;
    E.slideSel = []; E.slideAnchor = E.p.slides[i].id;   // 複数選択は解除（選んだまま移るときは goKeep）
    EI.renderCanvas();
    EI.renderProps();
    EI.renderFmtbar();
    $('slideList').querySelectorAll('.sthumb').forEach(function (t, k) { t.classList.toggle('cur', k === i); t.classList.remove('msel'); });
    renderSelBar();
    markIns();
    var cur = $('slideList').querySelector('.sthumb.cur');
    if (cur) cur.scrollIntoView({ block: 'nearest' });
  };

  E.addSlide = function (type, at) {
    EI.exitEdit();
    var opts = {};
    // 投票：クイズのスライドの1つ（種類が「投票」）として入れる
    if (type === 'vote') { type = 'quiz'; opts.quiz = { kind: 'vote', title: '投票', items: ['', '', ''] }; }
    // 入れる位置：スライドの間を選んでいればそこ、なければ今のスライドのあと
    var ip = at == null ? insPos() : null;
    var pos = at != null ? at : ip != null ? ip : E.cur + 1;
    E.insAt = null;
    if (type === 'body') {
      // 直前の本文スライドの見出しの番号を1つ進める（例：振り返り① → 振り返り②）
      var prev = E.p.slides[pos - 1];
      if (prev && prev.type === 'body' && prev.heading) {
        var m = prev.heading.match(/^(.*?)([①-⑳㉑-㉟])$/);
        if (m) opts.heading = m[1] + SA.circled(SA.parseCircled(m[2]) + 1);
        else opts.heading = '';
      }
    }
    var s = SA.newSlide(type, E.p, opts);
    E.p.slides.splice(pos, 0, s);
    E.cur = pos; E.sel = [];
    E.commit();
    if (type === 'section') setTimeout(function () { var i = $('props').querySelector('[data-focus=sectionTitle]'); if (i) { i.focus(); i.select(); } }, 50);
    if (type === 'body') setTimeout(function () { var i = $('props').querySelector('[data-focus=heading]'); if (i) { i.focus(); i.select(); } }, 50);
  };
  E.duplicateSlide = function (i) {
    var s = SA.clone(E.p.slides[i]);
    s.id = SA.uid('s');
    s.elements.forEach(function (el) { el.id = SA.uid('e'); });
    E.p.slides.splice(i + 1, 0, s);
    SA.fixDuplicateBlankIds(E.p);
    E.cur = i + 1; E.sel = [];
    E.commit();
  };
  /* ---------- スライドのコピー・切り取り・貼り付け（一覧で Ctrl+C・Ctrl+X・Ctrl+V） ----------
     ・選んでいるスライド（複数選んでいれば、そのすべて）を覚える。ほかのタブ・ほかの教材にも貼り付けられるように、ブラウザーにも残す
     ・貼り付けは、スライドの間を選んでいればそこへ、なければ今のスライド（複数なら、選んだいちばん後ろ）のあとへ
     ・切り取ったスライドをはじめて貼り付けるときは「移動」として扱い、スライドの id をそのまま使う（クイズの結果などがつながったまま）
     ・ほかの教材のスライドを貼り付けるときは、使っている画像・動画もこの教材のフォルダに写す */
  E.copySlides = function (cut) {
    if (!E.p) return false;
    EI.exitEdit();
    if (E.editField) EI.commitFieldEdit();
    var idx = multiSel() ? slideSelIdx() : [E.cur];
    if (cut && idx.length >= E.p.slides.length) { UI.toast('すべてのスライドは切り取れません（1枚は残してください）'); return false; }
    var clip = { stamp: Date.now() + '-' + SA.uid('c'), from: E.name, base: E.assetBase, cut: !!cut, slides: idx.map(function (i) { return SA.clone(E.p.slides[i]); }) };
    saveSlideClip(clip);
    if (cut) {
      for (var k = idx.length - 1; k >= 0; k--) E.p.slides.splice(idx[k], 1);
      E.cur = Math.min(idx[0], E.p.slides.length - 1); E.sel = []; E.slideSel = []; E.insAt = null;
      E.commit();
      UI.toast(idx.length + '枚のスライドを切り取りました（スライドの間をクリックして Ctrl+V で貼り付け）', 4000);
    } else UI.toast(idx.length + '枚のスライドをコピーしました', 2000);
    return true;
  };
  /* コピーしたスライドは、このタブの中（E.slideClip）と、ブラウザー（ほかのタブ・ほかの教材用）の両方に残す。
     新しいほう（stamp が後のもの）を使う。ブラウザーに入りきらない大きさのときは、ブラウザーの古いものを消しておく
     （前は、ブラウザーに残った古いコピーが先に使われて、直前に切り取ったスライドが戻らないことがあった） */
  function readSlideClip() {
    var c = null, m = E.slideClip;
    try { c = JSON.parse(localStorage.getItem('sa-slide-clip') || 'null'); } catch (er) { c = null; }
    if (!(c && c.slides && c.slides.length)) return m;
    if (!m) return c;
    return String(c.stamp || '') > String(m.stamp || '') ? c : m;
  }
  function saveSlideClip(c) {
    E.slideClip = c;
    try { localStorage.setItem('sa-slide-clip', JSON.stringify(c)); }
    catch (er) { try { localStorage.removeItem('sa-slide-clip'); } catch (er2) { /* 使えないときは、このタブの中だけ */ } }
  }
  /* ほかの教材のスライドで使っている画像・動画を、この教材のフォルダに写す。{ map: src → 新しい src, failed: [写せなかった src] } を返す。
     同じパソコンの中なので、まずサーバーにファイルを直接写してもらう（同じファイルがもう写してあれば、それを使う）。
     古いサーバー（起動し直していない）のときは、ブラウザーで読み込んでからアップロードする */
  function copyAssets(slides, from, base) {
    var srcs = {};
    slides.forEach(function (s) { s.elements.forEach(function (el) { if ((el.type === 'image' || el.type === 'video') && /^assets\//.test(el.src || '')) srcs[el.src] = 1; }); });
    var list = Object.keys(srcs), map = {}, failed = [], name = E.name, direct = !!SA.api.copyAsset;
    if (!list.length) return Promise.resolve({ map: map, failed: failed });
    UI.toast('画像・動画を写しています…', 3000);
    function viaBrowser(src) {
      return fetch(base + src, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
        // 同じ名前のファイルがこの教材にもあるかもしれない（PowerPointから取り込んだ画像など）ので、上書きしないように別の名前で入れる
        .then(function (b) { return SA.api.upload(name, b, SA.uid('c') + '-' + src.replace(/^assets\//, '')); });
    }
    return list.reduce(function (pr, src) {
      return pr.then(function () {
        var file = src.replace(/^assets\//, '');
        var job = direct ? SA.api.copyAsset(from, name, file).catch(function (e) {
          // サーバーが写す機能を持っていない（404）ときだけ、ブラウザーを通して写す
          if (e && e.status === 404) { direct = false; return viaBrowser(src); }
          throw e;
        }) : viaBrowser(src);
        return job.then(function (r) { if (r && r.src) map[src] = r.src; else failed.push(src); })
          .catch(function () { failed.push(src); });
      });
    }, Promise.resolve()).then(function () { return { map: map, failed: failed }; });
  }
  /* 貼り付けたクイズが参照しているスライド（穴埋めの出題範囲・記述の解答画面に出すスライド）を、貼り付けたあとの id に直す。
     いっしょにコピーしたスライドは新しい id に、この教材にないスライドは外す。直せなかったクイズの数を返す */
  function fixQuizRefs(slides, idMap) {
    var have = {}, bad = 0;
    E.p.slides.forEach(function (x) { have[x.id] = 1; });
    function to(id) { var n = idMap[id] || id; return have[n] ? n : ''; }
    slides.forEach(function (s) {
      var q = s.type === 'quiz' && s.quiz;
      if (!q) return;
      var ng = false;
      if (q.kind === 'fill' && q.src === 'self' && (q.fromId || q.toId)) {
        var f = to(q.fromId), t = to(q.toId);
        if (f && t) { q.fromId = f; q.toId = t; } else ng = true;
      }
      if (q.showSlides && q.showSlides.length) {
        var n0 = q.showSlides.length;
        q.showSlides = q.showSlides.map(to).filter(Boolean);
        if (q.showSlides.length < n0) ng = true;
      }
      if (ng) bad++;
    });
    return bad;
  }
  E.pasteSlides = function () {
    var clip = readSlideClip();
    if (!E.p || !clip || !clip.slides || !clip.slides.length) return Promise.resolve();
    EI.exitEdit();
    var name = E.name, other = clip.from !== name;
    var at = insPos();
    if (at == null) { var sel = multiSel() ? slideSelIdx() : [E.cur]; at = Math.max.apply(null, sel) + 1; }
    return (other ? copyAssets(clip.slides, clip.from, clip.base || '') : Promise.resolve({ map: {}, failed: [] })).then(function (res) {
      if (E.name !== name || !E.p) return;
      if (!res.failed.length) return place(res.map, []);
      // 写せなかった画像・動画があるとき：そのまま貼り付けると、表示されない画像・動画が残るので、確かめる
      // （切り取ったスライドは、貼り付けるまで残しておくので、もとの教材に貼り付けて戻すこともできる）
      return new Promise(function (resolve) {
        UI.modal('画像・動画を写せませんでした', h('div', { class: 'note', style: { fontSize: '14px', color: '#1f2633', lineHeight: '1.7', whiteSpace: 'pre-line' },
          text: '貼り付けるスライドで使っている画像・動画のうち ' + res.failed.length + ' 件を、この資料に写せませんでした。\n' +
            'もとの資料「' + clip.from + '」の画像・動画が残っているか、ひらぷが終了していないかを確かめて、もう一度貼り付けてください。' +
            (clip.cut ? '\n切り取ったスライドは、まだ残っています（もとの資料に貼り付けて戻すこともできます）。' : '') }), [
          { label: '貼り付けない', onClick: function () { resolve(); } },
          { label: '画像・動画なしで貼り付ける', onClick: function () { resolve(E.name === name && E.p ? place(res.map, res.failed) : null); } }
        ], { onClose: function () { resolve(); } });
      });
    });
    function place(map, failed) {
      var have = {}, idMap = {};
      E.p.slides.forEach(function (x) { have[x.id] = 1; });
      var move = clip.cut;
      var slides = clip.slides.map(function (s1) {
        var s = SA.clone(s1);
        if (!(move && !have[s.id])) { s.id = SA.uid('s'); s.elements.forEach(function (el) { el.id = SA.uid('e'); }); idMap[s1.id] = s.id; }
        s.elements.forEach(function (el) {
          if (map[el.src]) el.src = map[el.src];
          else if (failed.indexOf(el.src) >= 0) el.src = '';   // 写せなかったもの：空の枠にする（あとで画像を入れ直せる）
        });
        return s;
      });
      // 貼り付けるあいだに、ほかのスライドを選んだときも、はじめに決めた位置に入れる
      at = Math.max(0, Math.min(E.p.slides.length, at));
      Array.prototype.splice.apply(E.p.slides, [at, 0].concat(slides));
      var bad = fixQuizRefs(slides, idMap);
      SA.fixDuplicateBlankIds(E.p);
      E.cur = at; E.sel = []; E.insAt = null;
      E.slideSel = slides.length > 1 ? slides.map(function (x) { return x.id; }) : [];
      E.area = 'list';
      E.commit();
      // 切り取ったものは、2回目からはコピーとして貼り付ける
      if (clip.cut) { clip.cut = false; saveSlideClip(clip); }
      var note = failed.length ? '（写せなかった画像・動画 ' + failed.length + ' 件は空の枠にしました）' : '';
      if (bad) note += '（クイズ ' + bad + ' 件は、出題に使うスライドがこの資料にないので、設定し直してください）';
      UI.toast(slides.length + '枚のスライドを貼り付けました' + note, note ? 7000 : 2500);
    }
  };

  E.deleteSlide = function (i) {
    if (E.p.slides.length <= 1) { UI.toast('最後の1枚は削除できません'); return; }
    E.p.slides.splice(i, 1);
    E.cur = Math.min(i, E.p.slides.length - 1); E.sel = []; E.slideSel = [];
    E.commit();
    UI.toast('スライドを削除しました（Ctrl+Z で元に戻せます）');
  };
  function slideMenu(x, y, i) {
    var s = E.p.slides[i];
    UI.menu(x, y, [
      { label: 'このスライドを複製', onClick: function () { E.duplicateSlide(i); } },
      { label: s.hidden ? '発表で表示する' : '発表で非表示にする', onClick: function () { s.hidden = !s.hidden; E.commit(); } },
      { label: s.blankRestart ? '穴埋め番号の振り直しをやめる' : 'ここから穴埋め番号を①に戻す', onClick: function () { s.blankRestart = !s.blankRestart; E.commit(); } },
      '-',
      { label: '種類を「本文」にする', onClick: function () { s.type = 'body'; E.commit(); } },
      { label: '種類を「中表紙」にする', onClick: function () { s.type = 'section'; if (!s.sectionTitle) s.sectionTitle = s.heading || ''; E.commit(); } },
      { label: '種類を「表紙」にする', onClick: function () { s.type = 'cover'; E.commit(); } },
      '-',
      { label: '▶ このスライドから発表', onClick: function () { E.play(i); } },
      { label: 'このスライドを削除', onClick: function () { E.deleteSlide(i); } }
    ]);
  }

  /* 編集画面のほかのファイル（editor-*.js）から使うもの */
  EI.CLIP_MARK = CLIP_MARK;
  EI.SLIDE_MARK = SLIDE_MARK;
  EI.$ = $;
  EI.slide = slide;
  EI.elById = elById;
  EI.selEls = selEls;
  EI.pushHistory = pushHistory;
  EI.renderThumbsSoon = renderThumbsSoon;
  EI.slideSelIdx = slideSelIdx;
  EI.multiSel = multiSel;
  EI.markSlideSel = markSlideSel;
  EI.clearSlideSel = clearSlideSel;
  EI.setIns = setIns;
  EI.goKeep = goKeep;
  EI.selectRange = selectRange;
  EI.copyAssets = copyAssets;
})();
