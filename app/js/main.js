/* ひらぷ：一覧画面と起動 */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var M = SA.main = {};
  /* アプリの名前と版（一覧画面の右上と「使い方」に出す） */
  SA.APP_NAME = 'ひらぷ';
  SA.APP_VERSION = '1.0.1';
  var projects = [];

  function $(id) { return document.getElementById(id); }
  function fmtDate(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }

  M.showStart = function () {
    $('editor').classList.add('hidden');
    $('start').classList.remove('hidden');
    history.replaceState(null, '', location.pathname);
    M.refresh();
  };

  /* ---------- 一覧の表紙：表紙を描くのに要るところだけを覚えておく ----------
     スライドの更新時刻が同じなら読み直さない（アプリを開き直しても使えるように、ブラウザにも保存する） */
  var covers = null;
  function loadCovers() {
    if (covers) return covers;
    try { covers = JSON.parse(localStorage.getItem('sa-covers') || '{}') || {}; } catch (e) { covers = {}; }
    return covers;
  }
  function saveCovers(list) {
    var c = loadCovers(), keep = {};
    list.forEach(function (pr) { if (c[pr.name] && c[pr.name].mtime === pr.mtime) keep[pr.name] = c[pr.name]; });
    covers = keep;
    clearTimeout(saveCovers.t);
    saveCovers.t = setTimeout(function () {
      try { var js = JSON.stringify(covers); if (js.length < 1500000) localStorage.setItem('sa-covers', js); } catch (e) { /* 保存できなくても困らない */ }
    }, 1500);
  }
  function coverOf(pr) {
    var c = loadCovers()[pr.name];
    if (c && c.mtime === pr.mtime && c.p) return Promise.resolve(c.p);
    return SA.api.load(pr.name).then(function (p) {
      p = SA.upgradeProject(p);
      // 1枚目はそのまま、ほかのスライドはページ番号や目次の計算に要るところだけ
      var lite = { design: p.design, bullets: p.bullets, meta: p.meta, anim: p.anim, options: p.options,
        slides: p.slides.map(function (s, i) { return i === 0 ? s : { id: s.id, type: s.type, hidden: !!s.hidden, sectionTitle: s.sectionTitle || '', elements: [] }; }) };
      covers[pr.name] = { mtime: pr.mtime, p: lite };
      saveCovers(projects);
      return lite;
    });
  }

  M.refresh = function () {
    var list = $('projList');
    list.innerHTML = '<div class="note">読み込み中…</div>';
    return SA.api.list().then(function (arr) {
      // この一覧を読んだ保存フォルダを、このタブの保存フォルダにする（名前の変更・削除なども、この保存フォルダのときだけ）
      SA.api.bindDir(arr);
      projects = (arr || []).sort(function (a, b) { return b.mtime - a.mtime; });
      list.innerHTML = '';
      if (!projects.length) {
        list.appendChild(h('div', { class: 'empty-note', html: 'まだスライドがありません。<br>「＋ 新しいスライドを作る」か「PDF・PPTXを取り込む」から始めてください。' }));
        return;
      }
      projects.forEach(function (pr) {
        var thumb = h('div', { class: 'thumb', title: '開く' });
        thumb.addEventListener('click', function () { M.openProject(pr.name); });
        var card = h('div', { class: 'proj' }, [
          thumb,
          h('div', { class: 'info' }, [h('div', { class: 'name', text: pr.name }), h('div', { class: 'meta', text: (pr.slides != null ? pr.slides + '枚・' : '') + '更新 ' + fmtDate(pr.mtime) })]),
          h('div', { class: 'ops' }, [
            h('button', { class: 'btn small primary', text: '開く', onclick: function () { M.openProject(pr.name); } }),
            h('button', { class: 'btn small', text: '名前を変更', onclick: function () { M.rename(pr.name); } }),
            h('button', { class: 'btn small', text: '複製', onclick: function () { M.duplicate(pr.name); } }),
            h('button', { class: 'btn small', text: '📁', title: 'フォルダを開く', onclick: function () { SA.api.openFolder(pr.name); } }),
            h('button', { class: 'btn small danger', text: '削除', onclick: function () { M.remove(pr.name); } })
          ])
        ]);
        list.appendChild(card);
        // 表紙の見本（前に読んだときから変わっていなければ、覚えておいた表紙のデータを使う）
        coverOf(pr).then(function (p) {
          SA.render.applyBulletCss(p);
          var dom = SA.render.slide(p, 0, { mode: 'thumb', assetBase: SA.api.assetBase(pr.name) });
          thumb.appendChild(dom);
        }).catch(function () { thumb.appendChild(h('div', { class: 'note', style: { padding: '10px' }, text: '読み込めませんでした' })); });
      });
      saveCovers(projects);
    }).catch(function (e) {
      list.innerHTML = '';
      if (e && e.status === 503) {
        // 選んだ保存フォルダが見つからない（Google ドライブなどのアプリが起動していない・ネットワークのドライブがつながっていない）
        list.appendChild(h('div', { class: 'empty-note' }, [
          h('div', { text: e.message }),
          h('div', { style: { marginTop: '6px' }, text: 'Google ドライブ・OneDrive などのアプリが起動しているか確かめてから、「もう一度読み込む」を押してください。' }),
          h('div', { class: 'btns', style: { justifyContent: 'center', marginTop: '12px' } }, [
            h('button', { class: 'btn primary', text: 'もう一度読み込む', onclick: function () { M.refresh(); } }),
            h('button', { class: 'btn', text: '保存フォルダを変更する', onclick: function () { M.changeDataDir(false); } })
          ])
        ]));
        return;
      }
      list.appendChild(h('div', { class: 'empty-note', html: '保存用のサーバーにつながりません。<br>「ひらぷ」を起動し直してください。<br><small>' + SA.esc(e.message) + '</small>' }));
    });
  };

  M.openProject = function (name) {
    return SA.api.load(name).then(function (p) {
      SA.editor.open(name, p);
      history.replaceState(null, '', '#' + encodeURIComponent(name));
    }).catch(function (e) { UI.toast('開けませんでした：' + e.message, 5000); });
  };

  M.newProject = function () {
    SA.dialogs.newProject(projects).then(function (r) {
      if (!r) return;
      var make;
      if (r.base && r.copyMode === 'all') {
        make = SA.api.duplicate(r.base, r.name).then(function () { return SA.api.load(r.name); }).then(function (p) {
          p.meta = r.meta;
          return SA.api.save(r.name, p);
        });
      } else if (r.base) {
        make = SA.api.load(r.base).then(function (bp) {
          var p = SA.newProject({ course: r.meta.course, session: r.meta.session, title: r.meta.title, subtitle: r.meta.subtitle, design: bp.design, bullets: bp.bullets, anim: bp.anim || null });
          p.options = SA.clone(bp.options || p.options);
          p.options.tocStart = 1;   // 章番号は、もとの資料が 0 から始まっていても 1 から（デザインの設定で変えられる）
          return SA.api.create(r.name, p);
        });
      } else {
        var p = SA.newProject({ course: r.meta.course, session: r.meta.session, title: r.meta.title, subtitle: r.meta.subtitle, design: SA.clone(r.design), bullets: SA.clone(r.bullets) });
        make = SA.dialogs.loadPresets().then(function (ps) {
          if (ps.anim) p.anim = SA.normalizeAnim(ps.anim);
          return SA.api.create(r.name, p);
        });
      }
      make.then(function () { return M.openProject(r.name); }).catch(function (e) { UI.toast('作れませんでした：' + e.message, 5000); });
    });
  };

  M.rename = function (name) {
    UI.prompt('名前を変更', '新しい名前', name).then(function (n) {
      n = SA.safeName(n || '');
      if (!n || n === name) return;
      SA.api.rename(name, n).then(function () { if (SA.live && SA.live.renameProject) SA.live.renameProject(name, n); return M.refresh(); }).catch(function (e) { UI.toast(e.message, 5000); });
    });
  };
  M.duplicate = function (name) {
    UI.prompt('複製', '複製したものの名前', name + ' のコピー').then(function (n) {
      n = SA.safeName(n || '');
      if (!n) return;
      SA.api.duplicate(name, n).then(M.refresh).catch(function (e) { UI.toast(e.message, 5000); });
    });
  };
  M.remove = function (name) {
    UI.confirm('「' + name + '」を削除しますか？\n（完全には消さず、保存フォルダの「_削除済み」フォルダに移します）', '削除').then(function (ok) {
      if (!ok) return;
      SA.api.remove(name).then(M.refresh).catch(function (e) { UI.toast(e.message, 5000); });
    });
  };

  /* PDF か PowerPoint（.pptx）を取り込む（ファイルの種類で分ける） */
  M.importFile = function (file) {
    var isPdf = /\.pdf$/i.test(file.name || '') || file.type === 'application/pdf';
    if (!isPdf && !/\.pptx$/i.test(file.name || '')) { UI.toast('取り込めるのは、PDF（.pdf）と PowerPoint（.pptx）のファイルです', 5000); return; }
    return isPdf ? M.importPdf(file) : M.importPptx(file);
  };
  /* 読み込み中の表示（画面全体をおおって、ほかの操作をさせない） */
  function progressCover(text) {
    var msg = h('div', { class: 'modal', style: { padding: '18px 26px', fontSize: '15px' }, text: text });
    var cover = h('div', { class: 'modal-bg save-cover' }, [msg]);
    document.body.appendChild(cover);
    return { set: function (t) { msg.textContent = t; }, close: function () { cover.remove(); } };
  }
  /* PDF：1ページを1枚のスライド（ページの画像）にする。
     先にページ数を調べて名前を決めてもらい、そのあと1ページずつ画像にして、すぐに一時フォルダへ送る
     （全ページの画像をブラウザーにためない）。途中で失敗したら、一時フォルダを消して、スライドは作らない */
  M.importPdf = function (file) {
    var base = file.name.replace(/\.pdf$/i, '');
    var cv = progressCover('PDFを読み込んでいます…');
    var doc = null;
    return SA.pdfImport.open(file).then(function (d) {
      doc = d;
      cv.close();
      return askImportName(base, 'PDFから取り込む', d.pages + 'ページのPDFです（1ページを1枚のスライドにします）。保存する名前を決めてください。');
    }, function (e) { cv.close(); throw e; }).then(function (name) {
      if (!name) { doc.close(); return; }
      var cv2 = progressCover('PDFを取り込んでいます…');
      return importInto(name, function (token) {
        return SA.pdfImport.build(doc, base, {
          onProgress: function (k, n) { cv2.set('PDFを取り込んでいます…（' + k + ' / ' + n + ' ページ）'); },
          put: function (fname, blob) {
            return SA.api.importAsset(token, blob, fname).catch(function (e) { throw new Error('画像を保存できませんでした：' + e.message); });
          }
        });
      }, '取り込みました', cv2);
    }).catch(function (e) {
      if (doc) doc.close();
      UI.toast('取り込めませんでした：' + e.message, 6000); console.error(e);
    });
  };
  M.importPptx = function (file) {
    UI.toast('PowerPointを読み込んでいます…', 2500);
    SA.pptxImport.fromFile(file).then(function (res) {
      return M._importDone(file.name.replace(/\.pptx$/i, ''), res, 'PowerPointから取り込む', res.slides + '枚のスライドを読み込みました（穴埋め ' + res.blanks + '個）。保存する名前を決めてください。', '文字・画像・表・穴埋めを読み込みました。次の点を確認してください。');
    }).catch(function (e) { UI.toast('取り込めませんでした：' + e.message, 6000); console.error(e); });
  };
  /* 取り込む教材の名前を決めてもらう（やめたときは null）。同じ名前のスライドがあれば断る */
  function askImportName(baseName, title, question) {
    return UI.prompt(title, question, SA.safeName(baseName)).then(function (name) {
      name = SA.safeName(name || '');
      if (!name) return null;
      return SA.api.list().then(function (arr) {
        var low = name.toLowerCase();
        if ((arr || []).some(function (x) { return String(x.name).toLowerCase() === low; })) throw new Error('「' + name + '」という名前のスライドがすでにあります。別の名前にしてください');
        return name;
      });
    });
  }
  /* 取り込み：画像は取り込みごとの一時フォルダに集め（fill(token) が入れて、{ project, notes } を返す）、
     そろってから、サーバーが名前を確かめて一度に教材にする。
     途中で失敗しても一覧には作りかけの教材が出ず、同じ名前でやり直せる。同じ名前で同時に取り込んでも上書きしない。
     cover（読み込み中の表示）を渡したときは、保存して開き終わるまで表示を残し、いま何をしているかを出す
     （ページの多い PDF は、取り込んだあと開くまでに時間がかかるため） */
  function importInto(name, fill, doneText, cover) {
    var token = Array.from(crypto.getRandomValues(new Uint8Array(12))).map(function (x) { return (x % 36).toString(36); }).join('');
    var notes = [];
    var stage = function (t) { if (cover) cover.set(t); };
    return Promise.resolve().then(function () { return fill(token); }).catch(function (e) {
      throw new Error(e.message + '。スライドはまだ作っていないので、同じ名前でもう一度取り込めます');
    }).then(function (r) {
      notes = r.notes || [];
      stage('取り込みが終わりました。スライドを保存しています…');
      return SA.api.importCommit(token, name, r.project);
    }).catch(function (e) {
      SA.api.importCancel(token).catch(function () { /* 一時フォルダが残っても一覧には出ない */ });
      throw e;
    }).then(function () {
      stage('取り込みが終わりました。ファイルを開いています…（ページが多いと、少し時間がかかります）');
      return cover ? nextPaint() : null;   // 案内を画面に出してから開く（開く処理のあいだは、画面の書きかえが止まるため）
    }).then(function () {
      return M.openProject(name);
    }).then(function () {
      // 開いたスライドの画像が出るまで待つ（長くても15秒）
      return cover ? imagesReady(document.getElementById('canvasBox'), 15000) : null;
    }).then(function () {
      if (cover) cover.close();
      SA.ui.modal('取り込みました', h('div', null, [
        h('div', { class: 'note', style: { color: '#1f2633' }, text: doneText }),
        h('ul', { class: 'note' }, notes.map(function (n) { return h('li', { text: n }); }))
      ]), [{ label: '閉じる', primary: true }], { wide: false });
    }, function (e) { if (cover) cover.close(); throw e; });
  }
  /* 画面の書きかえを1回待つ（タブが裏にあって書きかえが来ないときも、少し待てば進む） */
  function nextPaint() {
    return new Promise(function (resolve) {
      var done = false, go = function () { if (!done) { done = true; resolve(); } };
      requestAnimationFrame(function () { setTimeout(go, 0); });
      setTimeout(go, 120);
    });
  }
  /* root の中の画像が読み終わるのを待つ（読めなかった画像も「終わり」。ms を過ぎたら待たない） */
  function imagesReady(root, ms) {
    var imgs = root ? Array.prototype.filter.call(root.querySelectorAll('img'), function (im) { return !im.complete; }) : [];
    if (!imgs.length) return Promise.resolve();
    return Promise.race([
      Promise.all(imgs.map(function (im) { return new Promise(function (r) { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); }); })),
      new Promise(function (r) { setTimeout(r, ms); })
    ]);
  }
  /* PowerPoint：読み込んだ内容（画像はまとめて手元にある）を、名前を決めて保存し、開く */
  M._importDone = function (baseName, res, title, question, doneText) {
    return askImportName(baseName, title, question).then(function (name) {
      if (!name) return;
      return importInto(name, function (token) {
        var chain = Promise.resolve();
        res.assets.forEach(function (a) { chain = chain.then(function () { return SA.api.importAsset(token, a.blob, a.file); }); });
        return chain.catch(function (e) { throw new Error('画像を保存できませんでした（' + e.message + '）'); }).then(function () { return res; });
      }, doneText);
    });
  };

  /* ---------- 使っていない画像・動画を片付ける（一覧画面のボタン） ----------
     削除した・差し替えた画像や動画のファイルは、教材のフォルダに残り続けるので、ときどき片付ける。
     ・今の内容にも、少し前の状態（バックアップ）にも使っていないもの、加えてから1時間以上たったものだけ（サーバーが調べる）
     ・ほかのタブで開いている教材は、今回は片付けない（元に戻す操作で使うかもしれないため）
     ・すぐには消さず「スライド\_削除済み\使っていない画像・動画」に移す */
  /* ---------- 保存フォルダを変更する ----------
     ・Google ドライブ・OneDrive・Dropbox のパソコン用アプリで同期しているフォルダを選ぶと、ほかのパソコンからも同じスライドを使える
       （ネットにつながっていないときは、パソコンの中のファイルで使える）
     ・いまのスライドは一式（削除済み・プリセットも）写してから切り替え、前のフォルダは名前を変えて残す
     ・移す先にスライドがあるとき（ほかのパソコンから使っているフォルダ）は、そのまま使うか、いまのスライドも移すかを選ぶ
     ・はじめて起動したとき（見本しかないとき）は、保存先を選んでもらう */
  function busy(text) {
    var msg = h('div', { style: { lineHeight: '1.8', whiteSpace: 'pre-line' }, text: text });
    var bg = h('div', { class: 'modal-bg' }, [h('div', { class: 'modal', style: { maxWidth: '460px', padding: '22px 26px' } }, [h('div', { class: 'dd-busy' }), msg])]);
    document.body.appendChild(bg);
    return { close: function () { bg.remove(); } };
  }
  /* 一覧を出しているときに、保存フォルダが変わっていた（ほかのタブ・ほかのブラウザで変えた）：一覧を読み直す */
  window.addEventListener('sa-dirchanged', function () {
    if ($('start').classList.contains('hidden')) return;
    UI.toast('保存フォルダが変わっていたので、一覧を読み込み直しました。もう一度操作してください。', 6000);
    M.refresh();
  });
  M.changeDataDir = function (first) {
    return openNames().then(function (open) {
      var names = Object.keys(open);
      if (names.length) {
        UI.modal('保存フォルダを変更する', h('div', { text: 'ほかのタブで「' + names.join('」「') + '」を開いています。そのタブで一覧に戻るか、タブを閉じてから、もう一度押してください。' }));
        return;
      }
      return SA.api.dataDir(true).then(function (info) { chooseDataDir(info, first); });
    }).catch(function (e) { UI.toast('保存フォルダを調べられませんでした：' + e.message, 6000); });
  };
  function chooseDataDir(info, first) {
    var body = h('div', { class: 'datadir' });
    var m = null;
    if (first) body.appendChild(h('div', { style: { marginBottom: '8px' }, text: 'はじめに、作ったスライドを保存する場所を選んでください（あとで一覧画面の「保存フォルダを変更する」から変えられます）。' }));
    else body.appendChild(h('div', { class: 'dd-now' }, [h('span', { text: 'いまの保存フォルダ：' }), h('b', { text: info.dir }), h('span', { text: '（スライド ' + info.projects + ' 件）' })]));
    var opts = h('div', { class: 'dd-opts', style: { marginTop: '10px' } });
    var icon = { google: '☁️', onedrive: '☁️', dropbox: '☁️', local: '💻' };
    (info.candidates || []).forEach(function (c) {
      if (c.path === info.dir) return;
      opts.appendChild(h('button', { class: 'dd-opt', onclick: function () { m.close(); pickDataDir(c.path, info, first); } }, [
        h('span', { class: 'dd-ic', text: icon[c.kind] || '📁' }),
        h('span', { class: 'dd-tx' }, [h('b', { text: c.label + 'に保存する' }), h('small', { text: c.path })])
      ]));
    });
    opts.appendChild(h('button', { class: 'dd-opt', onclick: function () {
      var b = busy('フォルダを選ぶ画面を開いています…（画面が見つからないときは、タスクバーを確かめてください）');
      SA.api.pickFolder().then(function (r) {
        b.close();
        if (r && r.path) { m.close(); pickDataDir(r.path, info, first); }
      }).catch(function (e) { b.close(); UI.toast('フォルダを選ぶ画面を開けませんでした（' + e.message + '）。下の「フォルダの場所を入力する」から選んでください', 8000); });
    } }, [h('span', { class: 'dd-ic', text: '📁' }), h('span', { class: 'dd-tx' }, [h('b', { text: 'フォルダを選ぶ…' }), h('small', { text: 'ほかの場所（USB メモリ・ネットワークのフォルダなど）' })])]));
    body.appendChild(opts);
    // フォルダを選ぶ画面が出ないときのために、場所を文字で入れることもできる（エクスプローラーのアドレス欄からコピーして貼り付ける）
    body.appendChild(h('button', { class: 'btn small dd-type', style: { marginTop: '8px' }, text: 'フォルダの場所を入力する…', onclick: function () {
      UI.prompt('フォルダの場所を入力する', 'エクスプローラーでフォルダを開き、上のアドレス欄の場所をコピーして貼り付けてください（例：G:\\マイドライブ\\ひらぷ）。', '').then(function (v) {
        v = String(v || '').trim().replace(/^"(.*)"$/, '$1');
        if (v) { m.close(); pickDataDir(v, info, first); }
      });
    } }));
    body.appendChild(h('div', { class: 'note', style: { marginTop: '10px' }, text: '同じスライドを2台のパソコンで同時に開かないでください（同期で、片方の変更が消えることがあります）。' }));
    var buttons = first
      ? [{ label: 'このパソコンの中に保存する', onClick: function () { SA.api.setDataDir('', 'keep').then(function () { M.refresh(); }).catch(function (e) { UI.toast(e.message, 5000); }); } }]
      : [{ label: 'やめる' }];
    m = UI.modal(first ? 'スライドの保存先を選んでください' : '保存フォルダを変更する', body, buttons, { wide: true });
  }
  function pickDataDir(path, info, first) {
    var b = busy('フォルダを確かめています…');
    SA.api.checkDataDir(path).then(function (c) { b.close(); confirmDataDir(c, info, first); })
      .catch(function (e) { b.close(); UI.modal('このフォルダは選べません', h('div', { text: e.message })); });
  }
  function confirmDataDir(c, info, first) {
    var t = c.target, items = [], buttons = [{ label: 'やめる' }];
    var size = c.srcBytes ? '（約 ' + fmtBytes(c.srcBytes) + '）' : '';
    var keepNote = '移し終わったら、前の保存フォルダは「移動前の…」という名前を付けて残します。新しいフォルダで問題なく使えることを確かめたら、削除してかまいません。' +
      'ほかのパソコンでも前の保存フォルダを使っていたときは、そのパソコンでも「保存フォルダを変更する」で新しいフォルダを選んでください（「このフォルダのスライドを使う」）。';
    items.push(h('div', { class: 'dd-now' }, [h('span', { text: '新しい保存フォルダ：' }), h('b', { text: t })]));
    if (!c.srcExists) {
      items.push(h('div', { text: 'いまの保存フォルダが見つからないので、スライドは移さずに、保存フォルダをこのフォルダに変えます。' }));
      buttons.push({ label: '変更する', primary: true, onClick: function () { runDataDir(t, 'use'); } });
    } else if (c.hasData) {
      items.push(h('div', { text: 'このフォルダには、すでにスライドが ' + c.projects + ' 件あります（ほかのパソコンから使っているフォルダかもしれません）。' }));
      items.push(h('ul', { class: 'dd-ul' }, [
        h('li', { text: '「このフォルダのスライドを使う」：いまのスライド（' + c.srcProjects + ' 件）は移さず、前の保存フォルダにそのまま残します。' }),
        c.srcProjects ? h('li', { text: '「いまのスライドも移す」：いまのスライドを、このフォルダに移して、いっしょに使います' + (c.conflicts && c.conflicts.length ? '（同じ名前の ' + c.conflicts.length + ' 件は、名前に「（移動）」を付けます）' : '') + '。' + keepNote }) : null
      ]));
      if (c.srcProjects && !(first && info.samplesOnly)) buttons.push({ label: 'いまのスライドも移す', onClick: function () { runDataDir(t, 'move', true); } });
      buttons.push({ label: 'このフォルダのスライドを使う', primary: true, onClick: function () { runDataDir(t, 'use'); } });
    } else {
      items.push(h('div', { text: c.srcProjects ? 'いまのスライド ' + c.srcProjects + ' 件' + size + 'を、削除したものやプリセットも含めて、このフォルダに移します。' : 'このフォルダを保存フォルダにします（いまのプリセットなども移します）。' }));
      items.push(h('div', { class: 'note', style: { marginTop: '6px' }, text: keepNote }));
      buttons.push({ label: '移す', primary: true, onClick: function () { runDataDir(t, 'move'); } });
    }
    UI.modal(first ? 'スライドの保存先' : '保存フォルダを変更する', h('div', { class: 'datadir' }, items), buttons, { wide: true });
  }
  /* プリセットを合わせる（移す先にもプリセットがあるとき）：移す先にないデザイン・箇条書きを足す。
     同じ名前で中身が違うものは「（移動）」を付けて足す。中身が同じものは足さない。そのほかの設定は、移す先にないものだけ足す */
  function mergePresets(dst, src) {
    var changed = false;
    function sig(o) { var c = SA.clone(o); c.name = ''; return JSON.stringify(c); }
    ['designs', 'bullets'].forEach(function (k) {
      var a = Array.isArray(dst[k]) ? dst[k] : (dst[k] = []);
      (Array.isArray(src[k]) ? src[k] : []).forEach(function (x) {
        if (!x || typeof x !== 'object') return;
        var sx = sig(x);
        if (a.some(function (z) { return z && sig(z) === sx; })) return;
        var y = SA.clone(x), base = String(x.name || ''), nm = base, i = 1;
        while (a.some(function (z) { return z && z.name === nm; })) { nm = base + (i === 1 ? '（移動）' : '（移動' + i + '）'); i++; }
        y.name = nm;
        a.push(y); changed = true;
      });
    });
    Object.keys(src).forEach(function (k) {
      if (k === 'designs' || k === 'bullets') return;
      if (dst[k] == null && src[k] != null) { dst[k] = SA.clone(src[k]); changed = true; }
    });
    return changed;
  }
  function runDataDir(target, mode, merge) {
    // 確かめる画面を出しているあいだに、ほかのタブで教材を開いていないか、変える直前にもう一度確かめる
    openNames().then(function (open) {
      var names = Object.keys(open);
      if (names.length) {
        UI.modal('保存フォルダを変更する', h('div', { text: 'ほかのタブで「' + names.join('」「') + '」を開いています。そのタブで一覧に戻るか、タブを閉じてから、もう一度押してください。' }));
        return;
      }
      runDataDir2(target, mode, merge);
    });
  }
  function runDataDir2(target, mode, merge) {
    var b = busy(mode === 'move' ? 'スライドを移しています…\nファイルが多いと、数分かかることがあります。終わるまで、この画面のままお待ちください。' : '保存フォルダを変えています…');
    // 移す先にもスライド（プリセット）があるときは、いまのプリセットを先に読んでおき、移したあとで合わせる
    var srcPresets = merge ? SA.api.presets().catch(function () { return null; }) : Promise.resolve(null);
    var result = null;
    srcPresets.then(function (sp) {
      return SA.api.setDataDir(target, mode).then(function (r) {
        result = r;
        if (!sp) return null;
        return SA.api.presets().then(function (dp) {
          // 新しい保存フォルダに書き込む（このタブの保存フォルダを、新しいフォルダにしてから）
          SA.api.bindDir(dp);
          dp = SA.clone(dp || {});
          return mergePresets(dp, sp) ? SA.api.savePresets(dp) : null;
        }).catch(function () { return 'presets'; });
      });
    }).then(function (pr) {
      var r = result;
      b.close();
      var items = [h('div', { text: '保存フォルダを「' + r.dir + '」にしました。' })];
      if (r.renamed && r.renamed.length) {
        items.push(h('div', { style: { marginTop: '8px' }, text: '新しい保存フォルダに同じ名前の資料があったので、次の資料は名前を変えて移しました（クイズでほかの資料を使っているところも、新しい名前に直しました）。' }));
        items.push(h('ul', { class: 'dd-ul' }, r.renamed.map(function (x) { return h('li', { text: '「' + x.from + '」→「' + x.to + '」' }); })));
      }
      if (mode === 'move' && r.kept && r.kept !== r.dir) items.push(h('div', { class: 'note', style: { marginTop: '6px' }, text: '前の保存フォルダは「' + r.kept + '」として残してあります。新しいフォルダで問題なく使えることを確かめたら、削除してかまいません。' }));
      if (r.warning) items.push(h('div', { class: 'note warn', text: r.warning }));
      if (pr === 'presets') items.push(h('div', { class: 'note warn', text: 'プリセット（デザイン・箇条書き）を合わせられませんでした。前の保存フォルダのプリセットは、残してあるフォルダの中にあります。' }));
      UI.modal('保存フォルダを変更しました', h('div', null, items));
      M.refresh();
    }).catch(function (e) {
      b.close();
      UI.modal('保存フォルダを変更できませんでした', h('div', { text: e.message }));
      M.refresh();
    });
  }
  function fmtBytes(n) { return n >= 1024 * 1024 ? (Math.round(n / 1024 / 1024 * 10) / 10) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function openNames() {
    // ほかのタブで開いている教材の名前を集める（0.5秒だけ待つ）
    return new Promise(function (resolve) {
      var names = {}, ch = null;
      try { if (window.BroadcastChannel) ch = new BroadcastChannel('sa-editor'); } catch (e) { ch = null; }
      if (!ch) { resolve(names); return; }
      ch.onmessage = function (ev) { var m = ev.data || {}; if (m.type === 'here' && m.name) names[m.name] = 1; };
      ch.postMessage({ type: 'who' });
      setTimeout(function () { ch.close(); resolve(names); }, 500);
    });
  }
  /* コピー（切り取り）してまだ貼り付けていないスライドが使っている画像・動画：{ 教材の名前: { ファイル名: 1 } }。
     切り取ったスライドの画像・動画を、貼り付ける前に片付けてしまわないように残す */
  function clipAssets() {
    var out = {}, clips = [SA.editor.slideClip];
    try { clips.push(JSON.parse(localStorage.getItem('sa-slide-clip') || 'null')); } catch (e) { /* 読めなければ、このタブの分だけ */ }
    clips.forEach(function (c) {
      if (!c || !c.from || !c.slides) return;
      var o = out[c.from] || (out[c.from] = {});
      c.slides.forEach(function (s) { (s.elements || []).forEach(function (el) { var m = /^assets\/(.+)$/.exec(el.src || ''); if (m) o[m[1]] = 1; }); });
    });
    return out;
  }
  function withoutClip(list) {
    var keep = clipAssets();
    return list.map(function (x) {
      var k = keep[x.name];
      if (!k) return x;
      var files = x.files.filter(function (f) { return !k[f.file]; });
      return { name: x.name, files: files, bytes: files.reduce(function (t, f) { return t + (f.size || 0); }, 0) };
    }).filter(function (x) { return x.files.length; });
  }
  M.cleanAssets = function () {
    var btn = $('btnCleanAssets');
    if (btn.disabled) return;
    btn.disabled = true;
    var label = btn.textContent;
    btn.textContent = '調べています…';
    Promise.all([SA.api.unusedAssets(), openNames()]).then(function (r) {
      var all = r[0] || [], open = r[1];
      var list = withoutClip(all.filter(function (x) { return !open[x.name]; })), skipped = all.filter(function (x) { return open[x.name]; });
      var count = 0, bytes = 0;
      list.forEach(function (x) { count += x.files.length; bytes += x.bytes; });
      var body = h('div', { style: { maxWidth: '560px' } });
      if (!count) {
        body.appendChild(h('div', { text: '使っていない画像・動画はありませんでした。' }));
      } else {
        body.appendChild(h('div', { style: { fontSize: '15px', marginBottom: '8px' }, text: '使っていない画像・動画が ' + count + ' 個（合計 ' + fmtBytes(bytes) + '）あります。' }));
        var box = h('div', { class: 'clean-list' });
        list.forEach(function (x) {
          box.appendChild(h('details', null, [
            h('summary', { text: x.name + '（' + x.files.length + ' 個・' + fmtBytes(x.bytes) + '）' }),
            h('ul', null, x.files.map(function (f) { return h('li', { text: f.file + '（' + fmtBytes(f.size) + '）' }); }))
          ]));
        });
        body.appendChild(box);
        body.appendChild(h('div', { class: 'note', text: '片付けると、保存フォルダの「_削除済み\\使っていない画像・動画」フォルダに移します（すぐには消えません）。パソコンやOneDriveの容量を空けるには、そのあとでそのフォルダを削除してください。今の内容や少し前の状態（バックアップ）で使っているもの、1時間以内に加えたものは残します。' }));
      }
      if (skipped.length) body.appendChild(h('div', { class: 'note', text: 'ほかのタブで開いている資料（' + skipped.map(function (x) { return x.name; }).join('、') + '）は、今回は片付けません。' }));
      var buttons = count ? [{ label: 'キャンセル' }, { label: '片付ける', primary: true, onClick: function () { doClean(list); } }] : [{ label: '閉じる' }];
      UI.modal('使っていない画像・動画を片付ける', body, buttons);
    }).catch(function (e) { UI.toast('調べられませんでした：' + (e && e.message || e), 5000); })
      .then(function () { btn.disabled = false; btn.textContent = label; });
  };
  function doClean(list) {
    var moved = 0, bytes = 0, failed = [], skipped = [];
    var d = new Date(), z = function (n) { return ('0' + n).slice(-2); };
    var stamp = d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds());
    // 確かめる画面を出しているあいだに、ほかのタブで開いた教材は片付けない（片付ける直前に、もう一度確かめる）
    openNames().then(function (open) {
      skipped = list.filter(function (x) { return open[x.name]; }).map(function (x) { return x.name; });
      var go = withoutClip(list.filter(function (x) { return !open[x.name]; }));
      return go.reduce(function (pr, x) {
        return pr.then(function () {
          return SA.api.cleanAssets(x.name, x.files.map(function (f) { return f.file; }), stamp).then(function (r) { moved += r.moved || 0; bytes += r.bytes || 0; })
            .catch(function () { failed.push(x.name); });
        });
      }, Promise.resolve());
    }).then(function () {
      UI.modal('片付けました', h('div', null, [
        h('div', { text: moved + ' 個（' + fmtBytes(bytes) + '）を、保存フォルダの「_削除済み\\使っていない画像・動画\\' + stamp + '」フォルダに移しました。' }),
        skipped.length ? h('div', { class: 'note', text: 'ほかのタブで開いた資料（' + skipped.join('、') + '）は、片付けませんでした。' }) : null,
        failed.length ? h('div', { class: 'note warn', text: '片付けられなかった資料：' + failed.join('、') }) : null
      ]));
      M.showStart();
    });
  }

  function init() {
    SA.editor.init();
    $('btnNew').addEventListener('click', M.newProject);
    $('btnImport').addEventListener('click', function () { $('importFile').value = ''; $('importFile').click(); });
    $('importFile').addEventListener('change', function () { var f = this.files[0]; this.value = ''; if (f) M.importFile(f); });
    $('btnOpenRoot').addEventListener('click', function () { SA.api.openFolder(); });
    $('btnDataDir').addEventListener('click', function () { M.changeDataDir(false); });
    $('btnCleanAssets').addEventListener('click', M.cleanAssets);
    $('btnHelp').addEventListener('click', SA.dialogs.help);
    $('appVer').textContent = 'ver' + SA.APP_VERSION;
    var hash = decodeURIComponent((location.hash || '').slice(1));
    if (hash) {
      SA.api.load(hash).then(function (p) { SA.editor.open(hash, p); }).catch(function () { M.showStart(); });
    } else {
      M.showStart();
      // はじめて起動したとき（保存先をまだ決めていなくて、見本のスライドしかない）は、保存先を選んでもらう
      SA.api.dataDir().then(function (d) { if (!d.configured && d.samplesOnly && d.exists) M.changeDataDir(true); }).catch(function () { /* 古いサーバーのときは出さない */ });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
