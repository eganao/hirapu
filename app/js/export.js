/* ひらぷ：HTML書き出しとPDF（印刷） */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var X = SA.exporter = {};

  function fetchText(url) { return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(url); return r.text(); }); }
  /* 書き出したHTMLに入れるファイル（発表の画面に使うものだけ。この順に入れる）。発表の画面のファイルを増やしたら、ここにも入れる */
  var EXPORT_CSS = ['css/slide.css', 'css/present.css', 'css/quizplay.css'];
  var EXPORT_JS = ['js/core.js', 'js/render.js', 'js/present.js', 'js/present-tools.js', 'js/present-subtitle.js', 'js/quizplay.js'];
  function fetchTexts(list) { return Promise.all(list.map(fetchText)); }
  function blobToDataUrl(b) {
    return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = rej; fr.readAsDataURL(b); });
  }

  /* 使っている画像をすべて data: URL にする */
  /* 読み込めなかった画像は missing に入れて、書き出したあとで知らせる */
  function collectAssets(p, base, missing) {
    var urls = {};
    p.slides.forEach(function (s) { s.elements.forEach(function (el) { if (el.type === 'image' && el.src && !/^(data:|https?:)/.test(el.src)) urls[el.src] = base + el.src; }); });
    return fetchImages(urls, missing);
  }
  /* キー → URL の画像を読み込んで、キー → data: URL にする */
  function fetchImages(urls, missing) {
    var map = {};
    return Promise.all(Object.keys(urls).map(function (src) {
      return fetch(urls[src], { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error(String(r.status));
        return r.blob();
      }).then(function (b) {
        if (!b.size || (b.type && !/^image\//.test(b.type))) throw new Error('画像ではありません');
        return blobToDataUrl(b);
      }).then(function (d) { map[src] = d; }).catch(function () { if (missing) missing.push(src); });
    })).then(function () { return map; });
  }

  /* パソコンの中の動画：書き出すファイルに入れる。大きすぎる動画・読み込めなかった動画は入れずに、
     そのスライドには「入っていません」の印を出し、書き出したあとで知らせる（videoInfo.omitted） */
  var VIDEO_MAX = 50 * 1024 * 1024, VIDEO_TOTAL = 100 * 1024 * 1024;
  function mb(n) { return Math.round(n / 1024 / 1024) + 'MB'; }
  function videoSize(url) {
    // ファイル全体を読む前に、大きさだけを確かめる（先頭の1バイトだけを頼む）
    return fetch(url, { cache: 'no-store', headers: { Range: 'bytes=0-0' } }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      var m = (r.headers.get('Content-Range') || '').match(/\/(\d+)\s*$/);
      var n = m ? +m[1] : (r.status === 200 ? +(r.headers.get('Content-Length') || 0) : 0);
      try { if (r.body && r.body.cancel) r.body.cancel(); } catch (e) { /* 読み捨て */ }
      return n;
    });
  }
  function collectVideos(p, base, info) {
    var els = {}, map = {}, total = 0;
    info.omitted = []; info.count = 0; info.skipped = 0;
    p.slides.forEach(function (s) { s.elements.forEach(function (el) {
      if (el.type === 'video' && el.src && !/^(data:|https?:|blob:)/.test(el.src)) (els[el.src] = els[el.src] || []).push(el);
    }); });
    function omit(src, reason) {
      info.omitted.push({ src: src, name: els[src][0].name || src, reason: reason });
      els[src].forEach(function (el) { el.src = ''; el.omitted = true; });
    }
    // 「動画は入れない」を選んだとき：どの動画も入れず、そのスライドには「入っていません」の枠を出す
    if (info.embed === false) {
      Object.keys(els).forEach(function (src) { info.skipped++; els[src].forEach(function (el) { el.src = ''; el.omitted = true; }); });
      return Promise.resolve(map);
    }
    // 1本ずつ読む（大きなファイルを同時に読んで、メモリーが足りなくならないように）
    return Object.keys(els).reduce(function (pr, src) {
      return pr.then(function () {
        return videoSize(base + src).then(function (n) {
          if (!n) throw new Error('大きさが分かりません');
          if (n > VIDEO_MAX) { omit(src, '大きすぎるため（' + mb(n) + '。1本 ' + mb(VIDEO_MAX) + ' まで）'); return; }
          if (total + n > VIDEO_TOTAL) { omit(src, '動画の合計が大きすぎるため（合計 ' + mb(VIDEO_TOTAL) + ' まで）'); return; }
          return fetch(base + src, { cache: 'no-store' }).then(function (r) {
            if (!r.ok) throw new Error(String(r.status));
            return r.blob();
          }).then(function (b) {
            if (!b.size) throw new Error('空のファイル');
            if (b.type && !/^(video\/|application\/octet-stream)/.test(b.type)) throw new Error('動画ではありません');
            return blobToDataUrl(b);
          }).then(function (d) { total += n; map[src] = d; info.count++; });
        }).catch(function () { if (!map[src] && !els[src][0].omitted) omit(src, '読み込めなかったため'); });
      });
    }, Promise.resolve()).then(function () { return map; });
  }

  /* クイズ：書き出したHTMLの中で自分で解けるように、答えつきの問題を入れる（quizInfo.problems に入れられなかったクイズ） */
  /* できあがるのは、HTMLを順に並べた文字列の配列（動画が大きいときに、1つの長い文字列にしないため） */
  X.buildHtml = function (p, base, missing, quizInfo, videoInfo) {
    videoInfo = videoInfo || {};
    var qd = SA.quiz && SA.quiz.exportData ? SA.quiz.exportData(p, base).catch(function (e) { return { quiz: {}, images: {}, problems: ['クイズ（' + e.message + '）'] }; }) : Promise.resolve({ quiz: {}, images: {}, problems: [] });
    return Promise.all([
      fetchTexts(EXPORT_CSS), fetchTexts(EXPORT_JS),
      collectAssets(p, base, missing),
      qd.then(function (q) { return fetchImages(q.images, missing).then(function (m) { q.map = m; return q; }); }),
      collectVideos(p, base, videoInfo)
    ]).then(function (r) {
      var css = r[0].join('\n'), js = r[1].join('\n'), amap = r[2], q = r[3], vmap = r[4];
      var title = [p.meta.course, p.meta.session, p.meta.title].filter(Boolean).join(' ').replace(/\s*\n\s*/g, ' ') || 'ひらぷ';
      Object.keys(q.map || {}).forEach(function (k) { amap[k] = q.map[k]; });
      if (quizInfo) { quizInfo.problems = q.problems || []; quizInfo.count = Object.keys(q.quiz || {}).length; }
      var data = JSON.stringify(p).replace(/</g, '\\u003c');
      var assets = JSON.stringify(amap).replace(/</g, '\\u003c');
      // 字幕は見た目の設定だけを入れる（「発表を始めたら、字幕も始める」は入れない。見る人が S キーなどで始める）
      var subtitleLook = function () { var c = SA.clone(SA.getSubtitlePref()); delete c.auto; delete c.micId; delete c.micLabel; return c; };
      var quiz = JSON.stringify(q.quiz || {}).replace(/</g, '\\u003c');
      var startCss = '#sa-start{position:fixed;inset:0;background:#1f2d4d;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;font-family:"Yu Gothic UI","Meiryo UI",system-ui,sans-serif;}' +
        '#sa-start h1{font-size:30px;margin:0;font-weight:bold;text-align:center;padding:0 20px;}#sa-start p{margin:0;opacity:.8;font-size:14px;text-align:center;line-height:1.7;padding:0 20px;}' +
        '#sa-start .b{display:flex;gap:12px;}#sa-start button{font-size:17px;padding:12px 26px;border-radius:10px;border:0;cursor:pointer;}' +
        '#sa-start .go-full{background:#F4B183;color:#1f2d4d;font-weight:bold;}#sa-start .go-win{background:rgba(255,255,255,.15);color:#fff;}body{margin:0;background:#000;}';
      // 動画は、1本ずつ別の <script> で SA_ASSETS に足す
      var vparts = [];
      Object.keys(vmap).forEach(function (src) {
        vparts.push('<script>window.SA_ASSETS[' + JSON.stringify(src).replace(/</g, '\\u003c') + ']="', vmap[src], '";<\/script>\n');
      });
      return ['<!DOCTYPE html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="referrer" content="strict-origin-when-cross-origin">\n' +
        '<title>' + SA.esc(title) + '</title>\n<style>\n' + css + '\n' + startCss + '\n</style>\n</head>\n<body>\n' +
        '<div id="sa-start"><h1>' + SA.esc(title) + '</h1><p>→・Space・クリックで次へ ／ ← で戻る ／ G で一覧 ／ F で全画面</p><div class="b"><button class="go-full">▶ 全画面で始める</button><button class="go-win">ウィンドウで見る</button></div></div>\n' +
        '<script>window.SA_PROJECT=' + data + ';window.SA_ASSETS=' + assets + ';window.SA_QUIZ=' + quiz + ';window.SA_CURSOR=' + JSON.stringify(SA.getCursorPref ? SA.getCursorPref() : {}).replace(/</g, '\\u003c') + ';window.SA_SUBTITLE=' + JSON.stringify(SA.getSubtitlePref ? subtitleLook() : {}).replace(/</g, '\\u003c') + ';<\/script>\n']
        .concat(vparts, ['<script>\n' + js + '\nSA.startStandalone();\n<\/script>\n</body>\n</html>\n']);
    });
  };

  /* HTML書き出し：保存先（フォルダとファイル名）を選んで保存する。
     選べないブラウザ（保存の画面を開けない）では、これまでどおり教材のフォルダに保存する */
  X.canPick = function () { return typeof window.showSaveFilePicker === 'function'; };
  /* パソコンの中の動画の数（同じ動画は1本と数える） */
  function localVideos(p) {
    var seen = {};
    p.slides.forEach(function (s) { s.elements.forEach(function (el) { if (el.type === 'video' && el.src && !/^(data:|https?:|blob:)/.test(el.src)) seen[el.src] = 1; }); });
    return Object.keys(seen).length;
  }
  /* HTML書き出し：動画が入っているときは、動画も入れるかどうかを先に選ぶ */
  X.exportHtml = function () {
    var E = SA.editor;
    var nv = E.p ? localVideos(E.p) : 0;
    if (!nv) { start(null); return; }
    UI.modal('HTMLに書き出す', h('div', { style: { maxWidth: '440px' } }, [
      h('div', { text: 'この資料には動画が' + nv + '本入っています。書き出すHTMLファイルに、動画も入れますか？' }),
      h('div', { class: 'note', text: '動画を入れると、HTMLファイル1つで動画も再生できますが、ファイルが大きくなります（1本' + mb(VIDEO_MAX) + '・合計' + mb(VIDEO_TOTAL) + 'まで。超える動画は入りません）。入れないときは、動画のところに「入っていません」の枠が出ます。' })
    ]), [
      { label: 'キャンセル' },
      { label: '動画は入れない', onClick: function () { start(false); } },
      { label: '動画も入れる', primary: true, onClick: function () { start(true); } }
    ]);
  };
  function start(embed) {
    var E = SA.editor;
    E.saveNow();
    // 書き出しを始めたときの教材と保存先を最後まで使う（途中で別の教材を開いても、その教材のファイルを上書きしないように）
    var name = E.name, p = SA.clone(E.p), base = E.assetBase;
    var file = SA.safeName(name) + '.html';
    // 保存の画面は、押した直後に開く（ブラウザの決まりで、あとからは開けない）
    var pick = X.canPick() ? window.showSaveFilePicker({ suggestedName: file, id: 'sa-html-export', startIn: 'documents', types: [{ description: 'HTMLファイル', accept: { 'text/html': ['.html'] } }] }) : Promise.resolve(null);
    pick.then(function (handle) {
      UI.toast('HTMLにまとめています…', 1500);
      var missing = [], qi = {}, vi = { embed: embed !== false };
      return X.buildHtml(p, base, missing, qi, vi).then(function (parts) {
        var blob = new Blob(parts, { type: 'text/html' });
        parts = null;
        if (handle) {
          return handle.createWritable().then(function (w) {
            return w.write(blob).then(function () { return w.close(); });
          }).then(function () { return { picked: true, file: handle.name }; });
        }
        return SA.api.writeFile(name, file, blob).then(function (r) { return { picked: false, path: r.path || file }; });
      }).then(function (res) { done(name, p, res, missing, qi, vi); });
    }, function (e) {
      if (e && e.name === 'AbortError') { UI.toast('HTMLの書き出しをやめました'); return; }
      throw e;
    }).catch(function (e) { UI.toast('書き出しできませんでした：' + (e && e.message || e), 5000); });
  }
  function done(name, p, res, missing, qi, vi) {
    vi = vi || { omitted: [], count: 0 };
    var vpages = function (o) { var pages = []; p.slides.forEach(function (s, i) { if (s.elements.some(function (el) { return el.type === 'video' && el.omitted && el.name === o.name; })) pages.push(i + 1); }); return pages.length ? '（' + pages.join('・') + '枚目）' : ''; };
    var where = res.picked ? '保存したファイル：<b>' + SA.esc(res.file) + '</b>（選んだフォルダ）' : '保存先：<b>' + SA.esc(res.path) + '</b>';
    var lack = missing.length && vi.omitted.length ? '（入っていない画像・動画があります）' : missing.length ? '（入っていない画像があります）' : vi.omitted.length ? '（入っていない動画があります）' : '';
    UI.modal('「' + name + '」をHTMLに書き出しました' + lack, h('div', null, [
      h('div', { class: 'note', style: { color: '#1f2633', fontSize: '13px' }, html: where }),
      res.picked ? null : h('div', { class: 'note warn', text: 'このブラウザでは保存先を選べないため、資料のフォルダに保存しました。Microsoft Edge か Google Chrome でこのアプリを開くと、保存先を選べます。' }),
      missing.length ? h('div', { class: 'note warn', style: { whiteSpace: 'pre-line' }, text: '次の画像は読み込めなかったため、書き出したファイルには入っていません（そのスライドでは画像が表示されません）。画像を入れ直してから、もう一度書き出してください。\n・' + missing.map(function (m) { var pages = []; p.slides.forEach(function (s, i) { if (s.elements.some(function (el) { return el.type === 'image' && el.src === m; })) pages.push(i + 1); }); return (/^qz:/.test(m) ? 'クイズの問題の画像 ' + m.slice(3) : m) + (pages.length ? '（' + pages.join('・') + '枚目）' : ''); }).join('\n・') }) : null,
      vi.skipped ? h('div', { class: 'note', text: '動画（' + vi.skipped + '本）は入れずに書き出しました。動画のところには「入っていません」の枠が出ます。動画は、このアプリから発表すると再生できます。' }) : null,
      vi.omitted.length ? h('div', { class: 'note warn', style: { whiteSpace: 'pre-line' }, text: '次の動画は、書き出したファイルには入っていません（そのスライドでは「入っていません」の枠が出ます）。動画は、このアプリから発表すると再生できます。\n・' + vi.omitted.map(function (o) { return o.name + vpages(o) + '：' + o.reason; }).join('\n・') }) : null,
      h('div', { class: 'note', text: 'このファイル1つに、スライドと画像' + (vi.count ? '・動画' : '') + 'がすべて入っています。ダブルクリックでブラウザが開き、そのまま発表できます。' }),
      qi.count ? h('div', { class: 'note', text: 'クイズのスライドには「解答する」ボタンが出て、自分で解いて答え合わせができます（得点はどこにも保存されません）。' }) : null,
      (qi.problems || []).length ? h('div', { class: 'note warn', style: { whiteSpace: 'pre-line' }, text: '次のクイズ・問題は、答えられない（問題がない、正解の選択肢が空欄など）か、もとの資料を読み込めなかったため、書き出したファイルには入れていません。\n・' + qi.problems.join('\n・') }) : null,
      h('div', { class: 'note warn', text: 'ファイルを直接開いた場合、YouTube動画はスライドの中では再生できず「YouTubeで開く」ボタンになります（YouTube側の制限のため）。スライドの中で再生するには、このアプリから発表するか、ウェブサーバーに置いて開いてください。' })
    ]), res.picked ? [{ label: '閉じる', primary: true }] : [
      { label: 'フォルダを開く', onClick: function () { SA.api.openFolder(name); } },
      { label: '閉じる', primary: true }
    ]);
  }

  /* PDF：印刷用のページを作って印刷画面を開く */
  X.print = function (mode) {
    var E = SA.editor, p = E.p;
    var area = document.getElementById('print-area');
    area.innerHTML = '';
    SA.render.applyBulletCss(p);
    var ctx = SA.computeContext(p);
    var imgs = [];
    ctx.visible.forEach(function (i) {
      var page = h('div', { class: 'print-page' });
      var dom = SA.render.slide(p, i, { mode: mode, ctx: ctx, assetBase: E.assetBase, liveVideo: false });
      page.appendChild(dom);
      area.appendChild(page);
      dom.querySelectorAll('img').forEach(function (im) { imgs.push(im); });
    });
    var prevTitle = document.title;
    document.title = E.name + (mode === 'print-answer' ? '（穴抜き無）' : '');
    // 画像の読み込みを待ってから印刷
    Promise.all(imgs.map(function (im) { return im.complete ? null : new Promise(function (r) { im.onload = im.onerror = r; }); })).then(function () {
      setTimeout(function () {
        window.addEventListener('afterprint', function done() {
          window.removeEventListener('afterprint', done);
          document.title = prevTitle;
          area.innerHTML = '';
        });
        window.print();
      }, 150);
    });
  };
})();
