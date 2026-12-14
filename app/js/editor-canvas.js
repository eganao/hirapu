/* ひらぷ：編集画面（2）キャンバス（編集中のスライド）・要素の追加と削除・発表 */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var E = SA.editor, EI = E.internal;
  var $ = EI.$, slide = EI.slide, selEls = EI.selEls;

  /* =========================================================
     キャンバス（編集中のスライド）
     ========================================================= */
  function fitCanvas() {
    var wrap = $('canvasWrap');
    if (!wrap || !E.p) return;
    var w = wrap.clientWidth - 48, hh = wrap.clientHeight - 48;
    var s = Math.max(0.2, Math.min(w / SA.W, hh / SA.H));
    E.scale = s;
    var box = $('canvasBox');
    box.style.width = SA.W * s + 'px';
    box.style.height = SA.H * s + 'px';
    var sl = box.querySelector('.sa-slide');
    if (sl) sl.style.transform = 'scale(' + s + ')';
    drawOverlay();
  }
  window.addEventListener('resize', function () { if (E.p) fitCanvas(); });

  function renderCanvas() {
    if (!E.p) return;
    if (E.editing) return; // 文字の編集中は描き直さない
    var box = $('canvasBox');
    box.innerHTML = '';
    var dom = SA.render.slide(E.p, E.cur, { mode: 'edit', ctx: E.ctx, assetBase: E.assetBase });
    if (E.hideBlanks) dom.classList.add('hide-blanks');
    dom.style.transform = 'scale(' + E.scale + ')';
    box.appendChild(dom);
    var ov = h('div', { id: 'overlay' });
    ov.style.width = SA.W * E.scale + 'px';
    ov.style.height = SA.H * E.scale + 'px';
    box.appendChild(ov);
    E.dom = dom;
    fitCanvas();
    EI.updateHint();
  }
  E.renderCanvas = renderCanvas;

  function drawOverlay(guides) {
    var ov = $('overlay');
    if (!ov) return;
    ov.style.width = SA.W * E.scale + 'px';
    ov.style.height = SA.H * E.scale + 'px';
    ov.innerHTML = '';
    var s = E.scale, els = selEls();
    if (E.cropId && !(els.length === 1 && els[0].id === E.cropId)) E.cropId = null;
    els.forEach(function (el) {
      if (E.cropId === el.id) { drawCropUI(ov, el, s); return; }
      if (SA.isLine(el)) {
        // 線・矢印は、始点と終点のつまみだけを出す
        var ends = SA.lineEnds(el);
        var ns = 'http://www.w3.org/2000/svg';
        var svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('class', 'linesel');
        svg.setAttribute('width', SA.W * s); svg.setAttribute('height', SA.H * s);
        var ln = document.createElementNS(ns, 'line');
        ln.setAttribute('x1', ends[0].x * s); ln.setAttribute('y1', ends[0].y * s); ln.setAttribute('x2', ends[1].x * s); ln.setAttribute('y2', ends[1].y * s);
        ln.setAttribute('stroke', '#1a73e8'); ln.setAttribute('stroke-width', '1'); ln.setAttribute('stroke-dasharray', '4 3');
        svg.appendChild(ln);
        ov.appendChild(svg);
        if (els.length === 1) ends.forEach(function (pt, i) {
          var hd = h('div', { class: 'handle pt', title: i === 0 ? '始点（ドラッグで動かす。Shiftで45度ずつ）' : '終点（ドラッグで動かす。Shiftで45度ずつ）' });
          hd.style.left = (pt.x * s - 6.5) + 'px'; hd.style.top = (pt.y * s - 6.5) + 'px';
          hd.addEventListener('pointerdown', function (e) { EI.startEndpointDrag(e, el, i); });
          ov.appendChild(hd);
        });
        return;
      }
      var b = h('div', { class: 'selbox' + (els.length > 1 ? ' multi' : '') + (E.editing === el.id ? ' editing' : '') });
      b.style.left = el.x * s + 'px'; b.style.top = el.y * s + 'px';
      b.style.width = el.w * s + 'px'; b.style.height = el.h * s + 'px';
      if (el.rot && SA.canRotate(el)) b.style.transform = 'rotate(' + el.rot + 'deg)';
      if (els.length === 1 && E.editing !== el.id && SA.canRotate(el)) {
        // 回転のつまみ（上の丸）
        var stem = h('div', { class: 'rotstem' });
        stem.style.left = (el.w * s / 2 - 0.5) + 'px';
        var rh = h('div', { class: 'handle rot', title: 'ドラッグで回転（Shiftを押しながらだと15度ずつ）' });
        rh.style.left = (el.w * s / 2 - 6) + 'px';
        rh.addEventListener('pointerdown', function (e) { EI.startRotate(e, el); });
        b.appendChild(stem); b.appendChild(rh);
      }
      // 枠の線の上では移動・選択、四隅と辺のつまみでは大きさを変えられる
      // （文字を書いている途中・選んでいる文字の枠と図形・選んでいる表。線の外側 5px・内側 6px）
      if (els.length === 1 && (E.editing === el.id || el.type === 'table' || EI.edgeKind(el))) {
        var zi = Math.max(2, Math.min(EI.EDGE_IN, el.w * s / 4, el.h * s / 4)), zw = EI.EDGE_OUT + zi;
        ['t', 'r', 'b', 'l'].forEach(function (k) {
          var z = h('div', { class: 'edgezone', 'data-e': k, title: 'ドラッグで枠を動かす（クリックで枠を選ぶ）' });
          if (k === 't' || k === 'b') { z.style.left = -EI.EDGE_OUT + 'px'; z.style.width = (el.w * s + EI.EDGE_OUT * 2) + 'px'; z.style.height = zw + 'px'; z.style.top = (k === 't' ? -EI.EDGE_OUT : el.h * s - zi) + 'px'; }
          else { z.style.top = -EI.EDGE_OUT + 'px'; z.style.height = (el.h * s + EI.EDGE_OUT * 2) + 'px'; z.style.width = zw + 'px'; z.style.left = (k === 'l' ? -EI.EDGE_OUT : el.w * s - zi) + 'px'; }
          z.addEventListener('pointerdown', function (e) { edgeDown(e, el); });
          b.appendChild(z);
        });
      }
      if (els.length === 1 && el.type === 'table') EI.tableOverlay(b, el);
      if (els.length === 1) {
        ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(function (k) {
          var hd = h('div', { class: 'handle', 'data-h': k });
          var hx = k.indexOf('w') >= 0 ? -5 : k.indexOf('e') >= 0 ? el.w * s - 5 : el.w * s / 2 - 5;
          var hy = k.indexOf('n') >= 0 ? -5 : k.indexOf('s') >= 0 ? el.h * s - 5 : el.h * s / 2 - 5;
          if (k === 'n' || k === 's') hx = el.w * s / 2 - 5;
          if (k === 'e' || k === 'w') hy = el.h * s / 2 - 5;
          hd.style.left = hx + 'px'; hd.style.top = hy + 'px';
          hd.addEventListener('pointerdown', function (e) { if (E.editing) EI.exitEdit(); EI.startResize(e, el, k); });
          b.appendChild(hd);
        });
      }
      ov.appendChild(b);
    });
    if (E.selField) {
      var fd = EI.fieldDom(E.selField);
      if (fd) {
        var br = $('canvasBox').getBoundingClientRect(), fr = fd.getBoundingClientRect();
        var fb = h('div', { class: 'selbox' + (E.editField ? ' editing' : '') });
        fb.style.left = (fr.left - br.left - 4) + 'px'; fb.style.top = (fr.top - br.top - 4) + 'px';
        fb.style.width = (fr.width + 8) + 'px'; fb.style.height = (fr.height + 8) + 'px';
        ov.appendChild(fb);
      }
    }
    (guides || []).forEach(function (g) {
      var d = h('div', { class: 'guide' });
      if (g.x != null) { d.style.left = g.x * s + 'px'; d.style.top = 0; d.style.width = '1px'; d.style.height = SA.H * s + 'px'; }
      else { d.style.top = g.y * s + 'px'; d.style.left = 0; d.style.height = '1px'; d.style.width = SA.W * s + 'px'; }
      ov.appendChild(d);
    });
  }
  E.drawOverlay = drawOverlay;

  /* ---------- 画像のトリミング ----------
     元の画像全体を薄く出し、切り取る範囲（今の枠）の四隅・四辺のつまみで、上下左右の好きなところまで切り取る */
  function cropFull(el) {
    var c = el.crop || {}, l = c.l || 0, t = c.t || 0, r = c.r || 0, b = c.b || 0;
    var fw = el.w / Math.max(0.02, 1 - l - r), fh = el.h / Math.max(0.02, 1 - t - b);
    return { x: el.x - l * fw, y: el.y - t * fh, w: fw, h: fh };
  }
  function drawCropUI(ov, el, s) {
    var F = cropFull(el);
    var g = h('img', { class: 'cropghost', src: SA.render.assetUrl(el.src, { assetBase: E.assetBase }) });
    g.style.left = F.x * s + 'px'; g.style.top = F.y * s + 'px'; g.style.width = F.w * s + 'px'; g.style.height = F.h * s + 'px';
    ov.appendChild(g);
    var b = h('div', { class: 'selbox cropbox' });
    b.style.left = el.x * s + 'px'; b.style.top = el.y * s + 'px';
    b.style.width = el.w * s + 'px'; b.style.height = el.h * s + 'px';
    ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(function (k) {
      var hd = h('div', { class: 'handle crop', 'data-h': k });
      var hx = k.indexOf('w') >= 0 ? -6 : k.indexOf('e') >= 0 ? el.w * s - 6 : el.w * s / 2 - 6;
      var hy = k.indexOf('n') >= 0 ? -6 : k.indexOf('s') >= 0 ? el.h * s - 6 : el.h * s / 2 - 6;
      hd.style.left = hx + 'px'; hd.style.top = hy + 'px';
      hd.addEventListener('pointerdown', function (e) { startCropDrag(e, el, k, F); });
      b.appendChild(hd);
    });
    ov.appendChild(b);
  }
  function startCropDrag(e, el, k, F) {
    e.preventDefault(); e.stopPropagation();
    var start = EI.slidePoint(e), o = { x: el.x, y: el.y, w: el.w, h: el.h };
    function mv(ev) {
      var p = EI.slidePoint(ev), dx = p.x - start.x, dy = p.y - start.y;
      var x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
      if (k.indexOf('w') >= 0) x0 = Math.min(x1 - 10, Math.max(F.x, o.x + dx));
      if (k.indexOf('e') >= 0) x1 = Math.max(x0 + 10, Math.min(F.x + F.w, o.x + o.w + dx));
      if (k.indexOf('n') >= 0) y0 = Math.min(y1 - 10, Math.max(F.y, o.y + dy));
      if (k.indexOf('s') >= 0) y1 = Math.max(y0 + 10, Math.min(F.y + F.h, o.y + o.h + dy));
      el.x = Math.round(x0); el.y = Math.round(y0); el.w = Math.round(x1 - x0); el.h = Math.round(y1 - y0);
      var f4 = function (v) { return Math.max(0, Math.min(0.98, Math.round(v * 10000) / 10000)); };
      el.crop = { l: f4((el.x - F.x) / F.w), t: f4((el.y - F.y) / F.h), r: f4((F.x + F.w - el.x - el.w) / F.w), b: f4((F.y + F.h - el.y - el.h) / F.h) };
      var d = $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"]');
      if (d) d.replaceWith(SA.render.renderElement(E.p, el, E.ctx, { mode: 'edit', project: E.p, assetBase: E.assetBase }));
      drawOverlay();
    }
    function up() {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      var c = el.crop;
      if (c && !(c.l || c.t || c.r || c.b)) delete el.crop;
      E.commit();
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }
  E.startCrop = function (el) {
    if (el.rot) { UI.toast('回転している画像はトリミングできません。回転を0度にしてから使ってください'); return; }
    EI.exitEdit();
    E.sel = [el.id];
    E.cropId = el.id;
    drawOverlay(); EI.renderProps(); EI.updateHint();
  };
  E.endCrop = function () { if (!E.cropId) return; E.cropId = null; drawOverlay(); EI.renderProps(); EI.updateHint(); };
  // 縦横比の固定を入れたとき：枠の縦横比を、画像（トリミングしたところ）の縦横比にもどす
  function fitToNatural(el) {
    var d = $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"] ' + (el.type === 'video' ? 'video' : 'img'));
    var nw = d ? (d.naturalWidth || d.videoWidth) : 0, nh = d ? (d.naturalHeight || d.videoHeight) : 0;
    if (!nw || !nh) return;
    var c = el.crop || {}, rw = nw * (1 - (c.l || 0) - (c.r || 0)), rh = nh * (1 - (c.t || 0) - (c.b || 0));
    if (rw > 0 && rh > 0) el.h = Math.max(10, Math.round(el.w * rh / rw));
  }

  /* 枠の線（編集中の文字の枠・図形、選んでいる表）を押したとき：枠を選んで、そのままドラッグで動かす */
  function edgeDown(e, el) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    E.area = 'canvas';
    if (E.editing) EI.exitEdit();
    E.cellSel = null;
    E.sel = [el.id];
    drawOverlay(); EI.renderProps(); EI.renderFmtbar(); EI.updateHint();
    EI.startMove(e, null);
  }

  /* =========================================================
     要素の追加・削除など
     ========================================================= */
  function placeIn(w, hh) {
    var a = SA.bodyArea(E.p.design, slide().type);
    return { x: Math.round(a.x + (a.w - w) / 2), y: Math.round(a.y + (a.h - hh) / 2), w: w, h: hh };
  }
  E.addElement = function (el, edit) {
    EI.exitEdit();
    slide().elements.push(el);
    E.sel = [el.id];
    E.commit();
    if (edit) setTimeout(function () { E.startEdit(el.id, 'all'); }, 30);
  };
  E.insert = function (kind, opt) {
    var a = SA.bodyArea(E.p.design, slide().type);
    if (kind === 'bullets') {
      var bw = a.w - 80, bh = Math.min(a.h - 60, 360);
      var be = SA.newElement('text', { x: Math.round(a.x + 40), y: Math.round(a.y + 24), w: Math.round(bw), h: Math.round(bh), html: '<p class="lv1">箇条書きを入力</p>' });
      be.kind = 'bullets';   // 箇条書きの枠：行ごとにアニメーションをつける
      E.addElement(be, true);
    } else if (kind === 'text') {
      var r = placeIn(Math.min(760, a.w - 80), 120);
      var te = SA.newElement('text', { x: r.x, y: r.y, w: r.w, h: r.h, html: '<p class="lv0">文字を入力</p>' });
      te.kind = 'text';   // 文字の枠：中の行にはアニメーションをつけない（枠全体には「アニメーションを設定する」でつけられる）
      E.addElement(te, true);
    } else if (kind === 'image') {
      $('imgFile').value = '';
      $('imgFile').click();
    } else if (kind === 'table') {
      SA.dialogs.insertTable(function (rows, cols) {
        var w = Math.min(a.w - 60, cols * 260), hh = Math.min(a.h - 40, rows * 56);
        var r2 = placeIn(w, hh);
        var el = SA.newElement('table', { x: r2.x, y: r2.y, w: r2.w, h: r2.h, rows: rows, cols: cols });
        el.style.headerBg = E.p.design.colors.main;
        E.addElement(el);
      });
    } else if (kind === 'shape' && (opt === 'line' || opt === 'arrow')) {
      E.startDrawLine(opt);
    } else if (kind === 'shape') {
      var sh = opt || 'rect';
      var w2 = sh === 'line' || sh === 'arrow' ? 300 : 280, h2 = sh === 'line' || sh === 'arrow' ? 30 : sh === 'barrow' ? 120 : 140;
      var r3 = placeIn(w2, h2);
      var el2 = SA.newElement('shape', { x: r3.x, y: r3.y, w: r3.w, h: r3.h, shape: sh });
      el2.style.stroke = E.p.design.colors.main;
      if (sh === 'barrow') { el2.style.fill = E.p.design.colors.main; el2.style.strokeW = 0; }
      E.addElement(el2);
    } else if (kind === 'boxblank') {
      var r4 = placeIn(220, 56);
      E.addElement(SA.newElement('shape', { x: r4.x, y: r4.y, w: r4.w, h: r4.h, shape: 'rect', blank: true }));
    } else if (kind === 'youtube') {
      UI.prompt('YouTube動画を入れる', 'YouTubeのURLを貼り付けてください（例：https://www.youtube.com/watch?v=… ／ 途中から再生するときは &t=90 のように秒数を付けられます）', '').then(function (url) {
        if (url == null) return;
        var id = SA.youtubeId(url);
        if (!id) { UI.toast('YouTubeのURLとして読み取れませんでした'); return; }
        var w3 = Math.min(a.w - 80, 880), h3 = Math.round(w3 * 9 / 16);
        if (h3 > a.h - 30) { h3 = a.h - 30; w3 = Math.round(h3 * 16 / 9); }
        var r5 = placeIn(w3, h3);
        E.addElement(SA.newElement('youtube', { x: r5.x, y: r5.y, w: r5.w, h: r5.h, videoId: id, start: SA.youtubeStart(url) }));
      });
    }
  };

  /* 画像の取り込み（ファイル選択・ドラッグ・貼り付け） */
  function isVideoFile(f) { return /^video\//.test(f.type || '') || /\.(mp4|m4v|webm|mov|ogv)$/i.test(f.name || ''); }
  E.addImages = function (files, at, replaceEl) {
    var list = Array.prototype.filter.call(files, function (f) { return f.type.indexOf('image') === 0 || (!replaceEl && isVideoFile(f)); });
    if (!list.length) return;
    UI.toast(list.some(isVideoFile) ? '取り込んでいます…（動画は大きいので、少し時間がかかります）' : '画像を取り込んでいます…', 2500);
    // 取り込みを始めたときの教材とスライドに入れる（読み込みの途中で別のスライドや教材に移っても、移った先に入らないように）
    var p0 = E.p, name0 = E.name, sid0 = slide().id, added = 0, lost = false, failed = [];
    function target() {
      if (E.p !== p0) return null;
      for (var i = 0; i < p0.slides.length; i++) if (p0.slides[i].id === sid0) return p0.slides[i];
      return null;
    }
    var chain = Promise.resolve();
    list.forEach(function (f, k) {
      chain = chain.then(function () {
        var vid = isVideoFile(f);
        var ext = vid ? ((f.name && f.name.match(/\.(mp4|m4v|webm|mov|ogv)$/i) || [])[1] || (f.type.split('/')[1] || 'mp4').replace('quicktime', 'mov'))
          : ((f.name && f.name.match(/\.(png|jpe?g|gif|webp|svg|bmp)$/i) || [])[1] || (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg'));
        var fname = (vid ? 'vid-' : 'img-') + SA.uid('') + '.' + ext.toLowerCase();
        return Promise.all([SA.api.upload(name0, f, fname), vid ? videoSize(f) : imageSize(f)]).then(function (res) {
          var src = res[0].src, sz = res[1], ts = target();
          if (!ts) { lost = true; return; }
          if (replaceEl) {
            if (!ts.elements.some(function (x) { return x === replaceEl; })) { lost = true; return; }
            // 差し替えたら、前の画像の切り取り（トリミング）はやめて、新しい画像全体を出す
            replaceEl.src = src;
            delete replaceEl.crop;
            if (E.cropId === replaceEl.id) E.cropId = null;
            // 縦横比を固定しているときは、新しい画像の縦横比に枠を合わせる（固定していないときは、枠の大きさはそのまま）
            if (replaceEl.lockRatio !== false) replaceEl.h = Math.max(10, Math.round(replaceEl.w * sz.h / sz.w));
            added++; E.markDirty(); return;
          }
          var a = SA.bodyArea(p0.design, ts.type);
          var maxW = a.w * 0.8, maxH = a.h * 0.85;
          var sc = Math.min(1, maxW / sz.w, maxH / sz.h);
          var w = Math.round(sz.w * sc), hh = Math.round(sz.h * sc);
          var x = at ? at.x - w / 2 + k * 24 : a.x + (a.w - w) / 2 + k * 24;
          var y = at ? at.y - hh / 2 + k * 24 : a.y + (a.h - hh) / 2 + k * 24;
          var el = vid ? SA.newElement('video', { x: Math.round(x), y: Math.round(y), w: w, h: hh, src: src, name: f.name || '' })
            : SA.newElement('image', { x: Math.round(x), y: Math.round(y), w: w, h: hh, src: src });
          ts.elements.push(el);
          if (slide() === ts) E.sel = [el.id];
          added++;
          E.markDirty();   // 入った時点で「未保存」にする（取り込みの途中で閉じても保存されるように）
        }).catch(function (e) {
          // 1枚がうまくいかなくても、ほかの画像は続けて取り込む（入った画像は最後に確定して保存する）
          failed.push((f.name || (isVideoFile(f) ? '動画' : '画像')) + '（' + (e.message || e) + '）');
        });
      });
    });
    var job = chain.then(function () {
      if (E.p === p0 && added) E.commit();
      var msgs = [];
      if (failed.length) msgs.push((added ? added + '枚は入れましたが、' : '') + '次の画像は取り込めませんでした：' + failed.join('、'));
      if (lost) msgs.push(E.p !== p0 ? '画像の取り込み中に別の資料を開いたため、画像は入れませんでした' : '画像を入れるスライド（または画像）が見つからなかったため、入れませんでした');
      else if (E.p === p0 && slide().id !== sid0 && added) msgs.push('画像は、取り込みを始めたスライド（' + (p0.slides.findIndex(function (x) { return x.id === sid0; }) + 1) + '枚目）に入れました');
      if (msgs.length) UI.toast(msgs.join('／'), failed.length ? 8000 : 5000);
    });
    // 一覧へ戻るときは、取り込みが終わるのを待ってから保存する
    E.imports.push(job);
    job.then(function () { E.imports = E.imports.filter(function (x) { return x !== job; }); });
  };
  E.imports = [];
  function videoSize(file) {
    return new Promise(function (res) {
      var url = URL.createObjectURL(file), v = document.createElement('video'), done = false;
      function fin(sz) { if (done) return; done = true; res(sz); try { URL.revokeObjectURL(url); } catch (er) { /* 無視 */ } }
      v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = function () { fin({ w: v.videoWidth || 640, h: v.videoHeight || 360 }); };
      v.onerror = function () { fin({ w: 640, h: 360 }); };
      setTimeout(function () { fin({ w: 640, h: 360 }); }, 6000);
      v.src = url;
    });
  }
  function imageSize(file) {
    return new Promise(function (res) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { res({ w: img.naturalWidth || 400, h: img.naturalHeight || 300 }); URL.revokeObjectURL(url); };
      img.onerror = function () { res({ w: 400, h: 300 }); };
      img.src = url;
    });
  }

  E.deleteSelected = function () {
    if (!E.sel.length) return;
    var s = slide();
    s.elements = s.elements.filter(function (el) { return E.sel.indexOf(el.id) < 0; });
    E.sel = [];
    E.commit();
  };
  E.duplicateSelected = function () {
    var els = selEls();
    if (!els.length) return;
    var copies = els.map(function (el) { var c = SA.clone(el); c.id = SA.uid('e'); c.x += 20; c.y += 20; return c; });
    copies.forEach(function (c) { slide().elements.push(c); });
    SA.fixDuplicateBlankIds(E.p);
    E.sel = copies.map(function (c) { return c.id; });
    E.commit();
  };
  E.copySelected = function () { var els = selEls(); if (els.length) { E.clip = SA.clone(els); E.clipFrom = { name: E.name, base: E.assetBase }; } };
  E.pasteClip = function () {
    if (!E.clip || !E.clip.length) return;
    // ほかの教材でコピーした画像・動画：この教材のフォルダに写してから貼り付ける（写さないと表示されない）
    var from = E.clipFrom || {}, els = E.clip;
    var media = els.some(function (el) { return (el.type === 'image' || el.type === 'video') && /^assets\//.test(el.src || ''); });
    if (from.name && from.name !== E.name && media) {
      var p0 = E.p, sid0 = slide().id;
      return EI.copyAssets([{ elements: els }], from.name, from.base || '').then(function (res) {
        if (!EI.backToSlide(p0, sid0)) return;
        var list = SA.clone(els);
        list.forEach(function (el) { if (res.map[el.src]) el.src = res.map[el.src]; else if (res.failed.indexOf(el.src) >= 0) el.src = ''; });
        placeClip(list);
        if (res.failed.length) UI.toast('写せなかった画像・動画 ' + res.failed.length + ' 件は空の枠にしました（もとの資料の画像・動画が残っているか確かめてください）', 6000);
      });
    }
    placeClip(els);
  };
  function placeClip(clip) {
    // コピー元と同じ位置に貼り付ける。貼り付け先の同じ位置に同じ形のものがすでにある（同じスライドに貼る、続けて貼るなど）ときは、
    // 重ならないように右下へ少しずつずらす
    var s = slide(), k = 0;
    function taken(d) {
      return clip.some(function (c) {
        return s.elements.some(function (el) { return el.type === c.type && el.x === c.x + d && el.y === c.y + d && el.w === c.w && el.h === c.h; });
      });
    }
    while (k < 30 && taken(k * 20)) k++;
    var copies = clip.map(function (el) { var c = SA.clone(el); c.id = SA.uid('e'); c.x += k * 20; c.y += k * 20; return c; });
    copies.forEach(function (c) { s.elements.push(c); });
    SA.fixDuplicateBlankIds(E.p);
    E.sel = copies.map(function (c) { return c.id; });
    E.commit();
  }
  E.order = function (dir) {
    var s = slide(), ids = E.sel;
    if (!ids.length) return;
    var picked = s.elements.filter(function (el) { return ids.indexOf(el.id) >= 0; });
    var rest = s.elements.filter(function (el) { return ids.indexOf(el.id) < 0; });
    if (dir === 'front') s.elements = rest.concat(picked);
    else if (dir === 'back') s.elements = picked.concat(rest);
    else {
      var i = s.elements.indexOf(picked[0]), j = dir === 'up' ? i + 1 : i - 1;
      if (j < 0 || j >= s.elements.length) return;
      var t = s.elements[i]; s.elements[i] = s.elements[j]; s.elements[j] = t;
    }
    E.commit();
  };
  E.align = function (how) {
    var els = selEls();
    if (!els.length) return;
    var bb = els.length > 1 ? EI.bbox(els) : SA.bodyArea(E.p.design, slide().type);
    els.forEach(function (el) {
      if (how === 'left') el.x = bb.x;
      if (how === 'center') el.x = Math.round(bb.x + (bb.w - el.w) / 2);
      if (how === 'right') el.x = bb.x + bb.w - el.w;
      if (how === 'top') el.y = bb.y;
      if (how === 'middle') el.y = Math.round(bb.y + (bb.h - el.h) / 2);
      if (how === 'bottom') el.y = bb.y + bb.h - el.h;
    });
    E.commit();
  };
  E.nudge = function (dx, dy) {
    selEls().forEach(function (el) { el.x += dx; el.y += dy; });
    clearTimeout(E.nudgeT);
    renderCanvas(); drawOverlay();
    E.markDirty();
    E.nudgeT = setTimeout(function () { E.commit({ noCanvas: true }); }, 400);
  };

  /* =========================================================
     発表
     ========================================================= */
  E.play = function (from) {
    if (E.editField) EI.commitFieldEdit();
    EI.exitEdit();
    E.saveNow();
    var L = SA.live;
    function start(live) {
      new SA.Presenter(E.p, {
        startIndex: from == null ? E.cur : from, assetBase: E.assetBase, exitOnFullscreenEnd: true,
        live: live,
        onExit: function (idx) { E.go(idx); }
      });
    }
    if (L && L.canPresent() && !L.isRoomProject(E.name)) {
      // 授業（部屋）を始めた教材と違う教材は、その部屋に送らない
      UI.modal('参加者とはつながずに発表します', h('div', { class: 'note', style: { fontSize: '14px', color: '#1f2633', lineHeight: '1.7', whiteSpace: 'pre-line' },
        text: 'いまの報告（部屋 ' + L.room + '）は「' + L.roomProject() + '」で始めたものです。\n開いている「' + E.name + '」をこの部屋に送ると、参加者の画面が別の資料に入れ替わってしまうため、この発表は参加者とつなぎません。\n\n「' + E.name + '」で報告をするときは、「📱 参加者とつなぐ」から今の報告を終えて、新しい報告を始めてください。' }), [
        { label: 'やめる' },
        { label: 'つながずに発表する', primary: true, onClick: function () { start(null); } }
      ]);
      return;
    }
    start(L && L.canPresent() ? L : null);
  };
  E.toggleHideBlanks = function () {
    E.hideBlanks = !E.hideBlanks;
    EI.exitEdit();
    renderCanvas();
    EI.renderFmtbar();
  };

  /* ほかのファイルから使うもの */
  EI.fitCanvas = fitCanvas;
  EI.renderCanvas = renderCanvas;
  EI.drawOverlay = drawOverlay;
  EI.cropFull = cropFull;
  EI.fitToNatural = fitToNatural;
})();
