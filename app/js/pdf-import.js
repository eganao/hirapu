/* =========================================================
   PDFの取り込み（1ページを1枚のスライドにする）
   ・ページはそれぞれ1枚の画像にして、スライドいっぱい（縦横の比はそのまま）に置く
   ・スライドは「デザインを使わない」（見出し・目次・ページ番号などを重ねない）
   ・ページの文字は、画像の説明（画面の読み上げ用）に入れる
   PDF を読むのは PDF.js（lib/pdfjs/、Apache License 2.0）。使うときにはじめて読み込む。
   フォントを埋め込んでいない日本語の PDF（Word で作ったものなど）も読めるように、文字の対応表（cmaps）と標準のフォント（standard_fonts）も使う
   ========================================================= */
(function () {
  'use strict';
  var Pdf = SA.pdfImport = {};
  var libP = null, BASE = 'lib/pdfjs/';

  function loadLib() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (libP) return libP;
    libP = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = BASE + 'pdf.min.js';
      s.onload = function () {
        if (!window.pdfjsLib) { libP = null; reject(new Error('PDFを読むプログラムを読み込めませんでした')); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = BASE + 'pdf.worker.min.js';
        resolve(window.pdfjsLib);
      };
      s.onerror = function () { libP = null; reject(new Error('PDFを読むプログラム（lib/pdfjs/pdf.min.js）を読み込めませんでした')); };
      document.head.appendChild(s);
    });
    return libP;
  }

  /* ページの文字（画像の説明に入れる）。行の終わりで改行し、長すぎるときは切る */
  function pageText(page) {
    return page.getTextContent().then(function (tc) {
      var out = '';
      tc.items.forEach(function (it) {
        if (typeof it.str !== 'string') return;
        out += it.str;
        if (it.hasEOL) out += '\n';
      });
      out = out.replace(/[ \t　]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
      return out.length > 1500 ? out.slice(0, 1500) + '…' : out;
    }).catch(function () { return ''; });
  }

  /* 1ページを画像にする：スライドに収まる大きさの2倍の細かさで描く（投影しても文字がつぶれないように）。
     描き終えたら（失敗しても）描いた領域を空にして、メモリーを返す */
  function pageImage(page) {
    var v1 = page.getViewport({ scale: 1 });
    var fit = Math.min(SA.W / v1.width, SA.H / v1.height);
    var vp = page.getViewport({ scale: fit * 2 });
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(vp.width));
    cv.height = Math.max(1, Math.round(vp.height));
    var g = cv.getContext('2d');
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, cv.width, cv.height);
    var free = function () { cv.width = cv.height = 0; };
    return page.render({ canvasContext: g, viewport: vp }).promise.then(function () {
      return new Promise(function (resolve, reject) {
        cv.toBlob(function (b) { if (b) resolve(b); else reject(new Error('ページを画像にできませんでした')); }, 'image/jpeg', 0.92);
      });
    }).then(function (blob) {
      free();
      return { blob: blob, w: Math.round(v1.width * fit), h: Math.round(v1.height * fit) };
    }, function (e) { free(); throw e; });
  }

  /* PDF を開く。返すもの：{ pages: ページ数, close() }（close で PDF.js の読み込みを終える。何度呼んでもよい）
     開けなかったときも、読み込みの処理は終えてから断る */
  Pdf.open = function (file) {
    return loadLib().then(function (pdfjs) {
      return file.arrayBuffer().then(function (buf) {
        // 対応表・フォントの場所は、ページの場所からの完全な URL にする（PDF.js の作業用スレッドから見た場所で探すと見つからない）
        var abs = function (p) { return new URL(BASE + p, location.href).href; };
        var task = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, cMapUrl: abs('cmaps/'), cMapPacked: true, standardFontDataUrl: abs('standard_fonts/') });
        var closed = false;
        var close = function () {
          if (closed) return Promise.resolve();
          closed = true;
          try { return Promise.resolve(task.destroy()).catch(function () { /* 無視 */ }); } catch (e) { return Promise.resolve(); }
        };
        return task.promise.then(function (pdf) {
          if (!pdf.numPages) { close(); throw new Error('ページがありません'); }
          return { pdf: pdf, pages: pdf.numPages, close: close };
        }, function (e) {
          close();
          if (e && e.name === 'PasswordException') throw new Error('パスワードのかかったPDFは取り込めません');
          if (e && e.name === 'InvalidPDFException') throw new Error('PDFファイルとして読めませんでした');
          throw e;
        });
      });
    });
  };

  /* 開いた PDF（Pdf.open の結果）を、1ページずつスライドにする。
     opts.put(ファイル名, 画像)：ページの画像を1枚ずつ渡す（Promise を返す。渡し終えるまで次のページに進まない）。
       全ページの画像を手元に持ったままにしないので、ページの多い PDF でもブラウザーが抱えるデータが増えない
     opts.onProgress(いま, ぜんぶ)：進み具合
     返すもの：{ project, slides, notes }。終わったら（失敗しても）PDF を閉じる */
  Pdf.build = function (doc, name, opts) {
    opts = opts || {};
    var pdf = doc.pdf, n = doc.pages;
    var project = SA.newProject({});
    project.slides = [];
    project.meta.title = String(name || '');
    // 画像のファイル名：ページ番号を切り詰めない（1000ページをこえても、ほかのページと同じ名前にならない）
    var stamp = Date.now().toString(36), digits = Math.max(3, String(n).length), withText = 0;
    var num = function (k) { var t = String(k); while (t.length < digits) t = '0' + t; return t; };
    var chain = Promise.resolve();
    for (var i = 1; i <= n; i++) {
      (function (k) {
        chain = chain.then(function () {
          if (opts.onProgress) opts.onProgress(k, n);
          return pdf.getPage(k).then(function (page) {
            var done = function () { try { page.cleanup(); } catch (e) { /* 無視 */ } };
            return Promise.all([pageImage(page), pageText(page)]).then(function (r) {
              var img = r[0], text = r[1];
              var fname = 'pdf_' + stamp + '_' + num(k) + '.jpg';
              return Promise.resolve(opts.put ? opts.put(fname, img.blob) : null).then(function () {
                var slide = SA.newSlide('body', project, { empty: true });
                slide.bare = true;        // デザイン（見出し・目次・ページ番号など）を使わない
                slide.focus = false;
                var el = SA.newElement('image', { x: Math.round((SA.W - img.w) / 2), y: Math.round((SA.H - img.h) / 2), w: img.w, h: img.h, src: 'assets/' + fname });
                el.alt = text ? 'PDFの' + k + 'ページ：' + text : 'PDFの' + k + 'ページ';
                if (text) withText++;
                slide.elements.push(el);
                project.slides.push(slide);
              });
            }).then(done, function (e) {
              done();
              throw new Error(k + 'ページ目を取り込めませんでした（' + (e && e.message || e) + '）');
            });
          });
        });
      })(i);
    }
    return chain.then(function () {
      doc.close();
      var notes = [
        'PDFの1ページを、1枚のスライド（ページ全体の画像）にしました。文字は書き換えられません（上に文字の枠や図形を重ねることはできます）。',
        'これらのスライドは「デザインを使わない」にしています（見出し・目次・ページ番号を重ねません）。右のパネルで変えられます。',
        withText ? 'ページの文字は、画像の説明（画面の読み上げ用）に入れました。' : 'ページから文字を読み取れませんでした（スキャンしたPDFなど）。画像の説明は「PDFの○ページ」だけです。'
      ];
      return { project: project, slides: n, notes: notes };
    }, function (e) { doc.close(); throw e; });
  };
})();
