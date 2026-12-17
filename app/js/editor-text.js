/* ひらぷ：編集画面（5）文字の編集（枠の中の文字・表のセル・貼り付け・穴埋め） */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var E = SA.editor, EI = E.internal;
  var $ = EI.$, slide = EI.slide, elById = EI.elById, selEls = EI.selEls;

  /* =========================================================
     文字の編集
     ========================================================= */
  function editRoot() {
    if (!E.editing) return null;
    var d = $('canvasBox').querySelector('.sa-el[data-id="' + E.editing + '"]');
    if (!d) return null;
    if (E.editCell) return d.querySelector('td[data-r="' + E.editCell.r + '"][data-c="' + E.editCell.c + '"] .sa-cell');
    return d.querySelector('.sa-tb');
  }
  E.editRoot = editRoot;

  E.startEdit = function (id, e, cell) {
    var el = elById(id);
    if (!el) return;
    if (el.type === 'shape' && el.blank && !el.html) { UI.toast('穴埋め枠には文字を入れられません'); return; }
    if (SA.isLine(el)) return;
    if (['text', 'table', 'shape'].indexOf(el.type) < 0) return;
    if (el.type === 'shape' && !el.html) {
      el.html = '<p class="lv0"><br></p>';
      E.editing = null; EI.renderCanvas();
    }
    E.sel = [id];
    E.cellSel = null;
    E.editing = id;
    E.editCell = cell || null;
    var dom = $('canvasBox').querySelector('.sa-el[data-id="' + id + '"]');
    dom.classList.add('is-editing');
    var root = editRoot();
    if (!root) { E.editing = null; return; }
    // 編集の邪魔になる表示用の印を外す
    root.querySelectorAll('.sa-dim,.sa-on').forEach(function (p) { p.classList.remove('sa-dim', 'sa-on'); });
    root.contentEditable = 'true';
    root.spellcheck = false;
    if (el.type === 'text' && !root.innerHTML.trim()) root.innerHTML = '<p class="lv0"><br></p>';
    root.focus();
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); document.execCommand('styleWithCSS', false, true); } catch (err) { /* 無視 */ }
    var range = null;
    if (e && document.caretRangeFromPoint) range = document.caretRangeFromPoint(e.clientX, e.clientY);
    var sel = window.getSelection();
    if (range && root.contains(range.startContainer)) { sel.removeAllRanges(); sel.addRange(range); }
    else if (e === 'all') {
      // 段落が1つだけなら、その段落の中身を選ぶ（打ち込んだときに箇条書きのレベルが消えないように）
      var only = root.children.length === 1 && root.children[0].tagName === 'P' ? root.children[0] : root;
      var r2 = document.createRange(); r2.selectNodeContents(only); sel.removeAllRanges(); sel.addRange(r2);
    }
    else { var r3 = document.createRange(); r3.selectNodeContents(root); r3.collapse(false); sel.removeAllRanges(); sel.addRange(r3); }
    root.addEventListener('input', onEditInput);
    root.addEventListener('keydown', onEditKey);
    root.addEventListener('paste', onEditPaste);
    EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); EI.updateHint();
  };

  function switchCell(r, c, e) {
    var id = E.editing;
    syncEditing();
    detachEditRoot();
    E.editing = null; E.editCell = null;
    E.ctx = SA.computeContext(E.p);
    EI.renderCanvas();
    E.startEdit(id, e || 'all', { r: r, c: c });
  }

  function detachEditRoot() {
    var root = editRoot();
    if (!root) return;
    root.removeEventListener('input', onEditInput);
    root.removeEventListener('keydown', onEditKey);
    root.removeEventListener('paste', onEditPaste);
    root.contentEditable = 'false';
  }

  var inputT = null;
  function onEditInput() {
    E.markDirty();
    var root = editRoot();
    if (root && root.classList.contains('sa-tb')) { SA.render.markEmptyParagraphs(root); dedupeNumStart(root); }
    clearTimeout(inputT);
    inputT = setTimeout(function () {
      syncEditing();
      E.ctx = SA.computeContext(E.p);
      refreshBlankNumbers();
      E.scheduleSave();
      EI.renderThumbsSoon();
    }, 400);
  }

  function onEditKey(e) {
    var el = elById(E.editing);
    if (!el) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); exitEdit(); return; }
    if (e.key === 'F2') { e.preventDefault(); E.toggleBlank(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); E.insertLink(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (el.type === 'table') {
        var r = E.editCell.r, c = E.editCell.c, R = el.rows.length, C = el.rows[0].length, tcov = SA.tableCover(el);
        // 結合して隠れているセルは飛ばす
        do {
          if (e.shiftKey) { c--; if (c < 0) { c = C - 1; r--; } } else { c++; if (c >= C) { c = 0; r++; } }
        } while (r >= 0 && r < R && tcov[r][c]);
        if (r < 0) { r = 0; c = 0; }
        if (r >= R) { el.rows.push(el.rows[0].map(function () { return { html: '' }; })); if (el.rowH) el.rowH.push(el.rowH[el.rowH.length - 1] || 1); c = 0; }
        switchCell(r, c);
        return;
      }
      E.changeLevel(e.shiftKey ? -1 : 1);
    }
  }

  function onEditPaste(e) {
    var dt = e.clipboardData;
    if (!dt) return;
    var hasImg = Array.prototype.some.call(dt.items || [], function (it) { return it.kind === 'file' && it.type.indexOf('image') === 0; });
    e.preventDefault();
    var text = dt.getData('text/plain') || '';
    if (text === EI.SLIDE_MARK) { UI.toast('スライドは、文字の編集を終えてから貼り付けてください'); return; }
    // Office からコピーした文字には画像もいっしょに入っていることがある：文字があれば文字を貼り付ける
    if (hasImg && !text.trim()) { UI.toast('画像は、文字の編集を終えてから貼り付けてください'); return; }
    if (text === EI.CLIP_MARK) return;
    text = text.replace(/\r\n?/g, '\n');
    var el = elById(E.editing);
    if (el && el.type === 'table') { document.execCommand('insertText', false, text.replace(/\n+/g, ' ')); return; }
    var lines = text.split('\n');
    lines.forEach(function (line, i) {
      if (i > 0) document.execCommand('insertParagraph');
      if (line) document.execCommand('insertText', false, line.replace(/\t/g, '　'));
    });
  }

  /* 編集中の内容をデータに書き戻す */
  function syncEditing() {
    var el = elById(E.editing);
    var root = editRoot();
    if (!el || !root) return;
    var html = cleanHtml(root, el.type !== 'table');
    if (el.type === 'table') el.rows[E.editCell.r][E.editCell.c].html = html;
    else el.html = html;
  }
  E.syncEditing = syncEditing;

  function exitEdit() {
    if (!E.editing) return;
    syncEditing();
    detachEditRoot();
    var id = E.editing;
    E.editing = null; E.editCell = null; E.curBlank = null; E.savedRange = null;
    var sel = window.getSelection(); if (sel) sel.removeAllRanges();
    E.sel = elById(id) ? [id] : [];
    E.commit();
  }
  E.exitEdit = exitEdit;

  function refreshBlankNumbers() {
    var box = $('canvasBox');
    var style = E.p.design.blank.numStyle;
    box.querySelectorAll('.sa-blank').forEach(function (s) {
      var n = E.ctx.blankNums[s.getAttribute('data-bid')];
      s.setAttribute('data-num', s.hasAttribute('data-nonum') ? '' : n ? SA.circled(n, style) : '?');
    });
  }

  /* ---------- HTMLの整理（余計な装飾を落とす） ---------- */
  var OK_TAGS = { P: 1, SPAN: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, S: 1, SUB: 1, SUP: 1, BR: 1, A: 1 };
  var OK_STYLE = ['color', 'background-color', 'font-size', 'font-family', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'text-align', 'vertical-align'];
  function cleanStyle(el) {
    var st = el.style, out = [];
    OK_STYLE.forEach(function (k) {
      var v = st.getPropertyValue(k);
      if (!v) return;
      if (k === 'font-size' && /(x+-)?large|medium|small/.test(v)) return;
      if (k === 'background-color' && (v === 'transparent' || v === 'rgba(0, 0, 0, 0)')) return;
      out.push(k + ':' + v);
    });
    if (out.length) el.setAttribute('style', out.join(';')); else el.removeAttribute('style');
  }
  function cleanInline(node) {
    Array.prototype.slice.call(node.childNodes).forEach(function (c) {
      if (c.nodeType === 3) return;
      if (c.nodeType !== 1) { c.remove(); return; }
      var tag = c.tagName;
      if (tag === 'FONT') {
        var sp = document.createElement('span');
        if (c.getAttribute('color')) sp.style.color = c.getAttribute('color');
        if (c.getAttribute('face')) sp.style.fontFamily = c.getAttribute('face');
        while (c.firstChild) sp.appendChild(c.firstChild);
        c.replaceWith(sp); c = sp; tag = 'SPAN';
      }
      if (tag === 'DIV' || tag === 'P') {
        // 行内に紛れ込んだ段落は改行に置き換える
        var frag = document.createDocumentFragment();
        while (c.firstChild) frag.appendChild(c.firstChild);
        frag.appendChild(document.createElement('br'));
        var kids = Array.prototype.slice.call(frag.childNodes);
        c.replaceWith(frag);
        kids.forEach(function (k) { if (k.nodeType === 1) cleanInline(k.parentNode || node); });
        return;
      }
      if (!OK_TAGS[tag]) {
        var parent = c.parentNode, kids2 = Array.prototype.slice.call(c.childNodes);
        kids2.forEach(function (k) { parent.insertBefore(k, c); });
        c.remove();
        cleanInline(parent);
        return;
      }
      var isBlank = c.classList && c.classList.contains('sa-blank');
      // リンク：リンク先（http・https・mailto）だけを残す。リンク先がなければ、ふつうの文字にする
      if (tag === 'A') {
        var href = (c.getAttribute('href') || '').trim();
        if (!/^(https?:|mailto:)/i.test(href) || !c.textContent) {
          var pa = c.parentNode, ka = Array.prototype.slice.call(c.childNodes);
          ka.forEach(function (k) { pa.insertBefore(k, c); });
          c.remove();
          cleanInline(pa);
          return;
        }
        Array.prototype.slice.call(c.attributes).forEach(function (a) { if (a.name !== 'href' && a.name !== 'style') c.removeAttribute(a.name); });
        cleanStyle(c);
        cleanInline(c);
        return;
      }
      // 属性の整理
      Array.prototype.slice.call(c.attributes).forEach(function (a) {
        if (a.name === 'style') return;
        if (isBlank && (a.name === 'class' || a.name === 'data-bid' || a.name === 'data-link' || a.name === 'data-nonum')) return;
        c.removeAttribute(a.name);
      });
      if (isBlank) {
        c.className = 'sa-blank';
        if (!c.getAttribute('data-link')) c.removeAttribute('data-link');
        if (c.hasAttribute('data-nonum')) { c.setAttribute('data-nonum', '1'); c.removeAttribute('data-link'); }
        // 穴埋めの中の穴埋めは外す
        c.querySelectorAll('.sa-blank').forEach(function (inner) { while (inner.firstChild) inner.parentNode.insertBefore(inner.firstChild, inner); inner.remove(); });
        if (!c.textContent.replace(/[\s ]/g, '')) { var t = c.textContent; c.replaceWith(document.createTextNode(t)); return; }
      }
      cleanStyle(c);
      if (tag === 'SPAN' && !isBlank && !c.getAttribute('style')) {
        var pr = c.parentNode, kd = Array.prototype.slice.call(c.childNodes);
        kd.forEach(function (k) { pr.insertBefore(k, c); });
        c.remove();
        kd.forEach(function (k) { if (k.nodeType === 1) cleanInline(k.parentNode); });
        return;
      }
      cleanInline(c);
    });
  }
  /* 行（段落）ごとの設定を写す：揃え・行間・前の行との間隔・記号の大きさと位置（--ss・--sy）・この行だけの記号（data-sym） */
  function copyParaAttrs(src, dst) {
    var st = src.style;
    if (st) {
      if (st.textAlign) dst.style.textAlign = st.textAlign;
      var lh = parseFloat(st.lineHeight);
      if (lh > 0.3 && lh < 6 && !/px|%/.test(st.lineHeight)) dst.style.lineHeight = String(Math.round(lh * 100) / 100);
      var mt = parseFloat(st.marginTop);
      if (!isNaN(mt) && /px$/.test(st.marginTop)) dst.style.marginTop = Math.max(0, Math.min(300, Math.round(mt))) + 'px';
      var ss = parseFloat(st.getPropertyValue('--ss'));
      if (ss > 0.1 && ss < 5) dst.style.setProperty('--ss', String(Math.round(ss * 100) / 100));
      var sy = parseFloat(st.getPropertyValue('--sy'));
      if (!isNaN(sy) && sy >= -3 && sy <= 3 && sy !== 0) dst.style.setProperty('--sy', String(Math.round(sy * 100) / 100));
    }
    if (src.hasAttribute && src.hasAttribute('data-sym')) dst.setAttribute('data-sym', String(src.getAttribute('data-sym')).slice(0, 4));
    // 箇条書きの番号（data-nf＝番号の形、data-ns と --ns＝この行の番号）
    if (src.hasAttribute && src.hasAttribute('data-nf') && SA.numFormat(src.getAttribute('data-nf'))) {
      dst.setAttribute('data-nf', src.getAttribute('data-nf'));
      var ns = st ? parseInt(st.getPropertyValue('--ns'), 10) : NaN;
      if (src.hasAttribute('data-ns') && !isNaN(ns) && ns >= 0 && ns <= 9999) { dst.setAttribute('data-ns', ''); dst.style.setProperty('--ns', String(ns)); }
    }
  }
  function cleanHtml(root, paragraphs) {
    var box = root.cloneNode(true);
    box.removeAttribute('contenteditable');
    box.querySelectorAll('[data-num]').forEach(function (n) { n.removeAttribute('data-num'); });
    if (!paragraphs) {
      cleanInline(box);
      var s = box.innerHTML.replace(/(<br>)+$/, '');
      return s;
    }
    var out = document.createElement('div');
    var curP = null, lastLv = 'lv0';
    Array.prototype.slice.call(box.childNodes).forEach(function (n) {
      if (n.nodeType === 1 && (n.tagName === 'P' || n.tagName === 'DIV' || n.tagName === 'LI' || /^H\d$/.test(n.tagName))) {
        var m = (n.className || '').match(/lv\d/);
        var lv = m ? m[0] : lastLv;
        var p = document.createElement('p');
        p.className = lv;
        copyParaAttrs(n, p);
        while (n.firstChild) p.appendChild(n.firstChild);
        out.appendChild(p);
        lastLv = lv; curP = null;
      } else if (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')) {
        n.querySelectorAll('li').forEach(function (li) {
          var p = document.createElement('p'); p.className = 'lv1';
          while (li.firstChild) p.appendChild(li.firstChild);
          out.appendChild(p);
        });
        curP = null;
      } else {
        if (n.nodeType === 3 && !n.textContent.trim() && !curP) return;
        if (!curP) { curP = document.createElement('p'); curP.className = lastLv; out.appendChild(curP); }
        curP.appendChild(n);
      }
    });
    Array.prototype.forEach.call(out.children, function (p) {
      cleanInline(p);
      if (!p.innerHTML) p.innerHTML = '<br>';
    });
    if (!out.children.length) return '<p class="lv0"><br></p>';
    return out.innerHTML;
  }
  E.cleanHtml = cleanHtml;

  /* ---------- PowerPoint・Word・Excel（とウェブ）からの貼り付け：表は表に、テキストボックスはテキストボックスに ----------
     Office からコピーすると、クリップボードには「HTML（表や書式つきの文字）」「ただの文字」「画像」がいっしょに入る。
     前は画像を優先していたので、表やテキストボックスが画像として貼られていた。
     HTML は見えない枠（スクリプトは動かさない）に入れて、色・太さ・揃え・列の幅などを読み取る */
  var paste = {};
  paste.isOffice = function (html) { return /urn:schemas-microsoft-com:office|<meta[^>]+(?:ProgId|Generator)[^>]+(?:PowerPoint|Word|Excel|Microsoft)/i.test(html || ''); };
  paste.kind = function (html) { var m = String(html || '').match(/<meta[^>]+(?:ProgId|Generator)[^>]+?(PowerPoint|Word|Excel)/i); return m ? m[1].toLowerCase() : ''; };
  paste.render = function (html) {
    return new Promise(function (resolve) {
      var fr = document.createElement('iframe'), done = false;
      fr.setAttribute('sandbox', 'allow-same-origin');   // スクリプトは動かさない（形を調べるだけ）
      fr.setAttribute('aria-hidden', 'true');
      fr.tabIndex = -1;
      fr.style.cssText = 'position:fixed;left:-20000px;top:0;width:1400px;height:900px;border:0;visibility:hidden;';
      function fin() { if (done) return; done = true; resolve({ doc: fr.contentDocument, win: fr.contentWindow, close: function () { fr.remove(); } }); }
      fr.onload = fin;
      // 画像や外のファイルは読まない（パソコンの中の一時ファイルを指していて、待たされることがある）
      fr.srcdoc = String(html).replace(/<img\b[^>]*>/gi, '').replace(/<(?:link|script|iframe|object|embed|meta)\b[^>]*>/gi, '');
      document.body.appendChild(fr);
      setTimeout(fin, 4000);
    });
  };
  function rgbOf(v) { var m = String(v || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/); if (!m || (m[4] !== undefined && +m[4] < 0.1)) return null; return [+m[1], +m[2], +m[3]]; }
  function hexOf(rgb) { return rgb ? '#' + rgb.map(function (x) { return ('0' + x.toString(16)).slice(-2); }).join('').toUpperCase() : ''; }
  function nearWhite(rgb) { return !!rgb && rgb[0] >= 242 && rgb[1] >= 242 && rgb[2] >= 242; }
  function nearBlack(rgb) { return !!rgb && rgb[0] <= 45 && rgb[1] <= 45 && rgb[2] <= 45; }
  /* 貼り付けた文字（ノードの並び）を、文字の枠・表のセルで使う形（行の中の HTML）にする
     ・フォントは外す（デザインのフォントを使う）。文字の大きさは keepSize のときだけ残す（PowerPoint のテキストボックス）
     ・黒い文字の色は外す（デザインの文字の色を使う）。白い文字は、背景の色がないときは外す（見えなくなるので）
     ・Office の箇条書きの記号（mso-special-format:bullet）は外して、opt.bullet に印をつける */
  paste.inline = function (nodes, opt) {
    opt = opt || {};
    var wrap = document.createElement('div');
    nodes.forEach(function (n) { wrap.appendChild(document.importNode(n, true)); });
    wrap.querySelectorAll('style, script, title, xml').forEach(function (n) { n.remove(); });
    wrap.querySelectorAll('[style]').forEach(function (n) {
      if (/mso-special-format\s*:\s*bullet/i.test(n.getAttribute('style') || '')) { opt.bullet = true; n.remove(); }
    });
    // HTML の書き方の都合で入った改行は、日本語どうしのあいだなら消し、それ以外は空白にする
    (function fixText(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (c) {
        if (c.nodeType === 3) c.nodeValue = c.nodeValue.replace(/([^\x00-\x7F]?)[ \t]*[\r\n]+[ \t]*([^\x00-\x7F]?)/g, function (m, a, b) { return a + (a && b ? '' : ' ') + b; });
        else if (c.nodeType === 1) fixText(c);
      });
    })(wrap);
    var html = cleanHtml(wrap, false);
    var box = document.createElement('div');
    box.innerHTML = html;
    box.querySelectorAll('[style]').forEach(function (n) {
      var st = n.style;
      st.removeProperty('font-family');
      st.removeProperty('text-align');
      st.removeProperty('background-color');
      if (!opt.keepSize) st.removeProperty('font-size');
      if (st.color) {
        // 色の名前（white・windowtext など）も、数字の色にして調べる
        var probe = document.createElement('span'); probe.style.color = st.color; document.body.appendChild(probe);
        var c = rgbOf(getComputedStyle(probe).color); probe.remove();
        if (nearBlack(c) || (nearWhite(c) && !opt.darkBg)) st.removeProperty('color');
      }
      if (!n.getAttribute('style')) n.removeAttribute('style');
    });
    // 書式のなくなった span は外す
    box.querySelectorAll('span:not([style]):not(.sa-blank)').forEach(function (n) { while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n); n.remove(); });
    return box.innerHTML.replace(/[ \t]*<br>[ \t]*/g, '<br>').replace(/^(\s|&nbsp;|<br>)+|(\s|&nbsp;|<br>)+$/g, '');
  };
  function blockAlign(win, el) {
    var a = win.getComputedStyle(el).textAlign || '';
    return /center/.test(a) ? 'center' : /right|end/.test(a) ? 'right' : '';
  }

  /* 表（いちばん大きな表）を、このアプリの表にする。表のほかに文字がたくさんあるときは null（テキストボックスにする） */
  paste.table = function (doc, win, kind) {
    var tables = Array.prototype.filter.call(doc.querySelectorAll('table'), function (t) { return !t.parentElement || !t.parentElement.closest('table'); });
    if (!tables.length) return null;
    var tb = tables.reduce(function (a, t) { return t.querySelectorAll('td,th').length > a.querySelectorAll('td,th').length ? t : a; });
    // 表のほかの文字（<style> などの中身は数えない）
    var bc = doc.body.cloneNode(true);
    bc.querySelectorAll('style, script, title').forEach(function (n) { n.remove(); });
    var all = (bc.textContent || '').replace(/\s+/g, ''), inT = (tb.textContent || '').replace(/\s+/g, '');
    if (!inT || all.length - inT.length > Math.max(20, inT.length * 0.2)) return null;
    var trs = Array.prototype.filter.call(tb.rows, function (tr) { return win.getComputedStyle(tr).display !== 'none'; });
    var MAXR = 60, MAXC = 20, cut = trs.length > MAXR;
    trs = trs.slice(0, MAXR);
    var occ = [], placed = [], C = 0;
    trs.forEach(function (tr, ri) {
      occ[ri] = occ[ri] || [];
      var ci = 0;
      Array.prototype.forEach.call(tr.cells, function (td) {
        while (occ[ri][ci]) ci++;
        var rs = Math.max(1, Math.min(trs.length - ri, td.rowSpan || 1)), cs = Math.max(1, Math.min(MAXC, td.colSpan || 1));
        for (var a = ri; a < ri + rs; a++) { occ[a] = occ[a] || []; for (var b = ci; b < ci + cs; b++) occ[a][b] = true; }
        placed.push({ td: td, r: ri, c: ci, rs: rs, cs: cs });
        ci += cs;
      });
    });
    occ.forEach(function (r) { if (r.length > C) C = r.length; });
    if (C > MAXC) { cut = true; C = MAXC; }
    var R = trs.length;
    if (!R || !C) return null;
    var rows = [];
    for (var i = 0; i < R; i++) { var row = []; for (var j = 0; j < C; j++) row.push({ html: '' }); rows.push(row); }
    var anyBg = false, widths = [];
    placed.forEach(function (p) {
      if (p.c >= C) return;
      var cs = win.getComputedStyle(p.td), bg = rgbOf(cs.backgroundColor);
      var hasBg = !!bg && !nearWhite(bg);
      var cell = rows[p.r][p.c];
      if (hasBg) { cell.bg = hexOf(bg); anyBg = true; }
      var opt = { darkBg: hasBg && (bg[0] * 0.3 + bg[1] * 0.59 + bg[2] * 0.11) < 140 };
      var html = paste.inline(Array.prototype.slice.call(p.td.childNodes), opt);
      // セル全体の書式（Excel は、太字や文字の色をセルにつける）
      if (html && parseInt(cs.fontWeight, 10) >= 600 && !/<(b|strong)\b/i.test(html)) html = '<b>' + html + '</b>';
      var col = rgbOf(cs.color);
      if (html && col && !nearBlack(col) && !(nearWhite(col) && !opt.darkBg) && !/color:/i.test(html)) html = '<span style="color:' + hexOf(col) + '">' + html + '</span>';
      cell.html = html;
      // 揃え：セルの中の最初の段落、なければセル
      var firstBlock = p.td.querySelector('p,div,h1,h2,h3,h4,h5,h6,li');
      var al = blockAlign(win, firstBlock && firstBlock.textContent.trim() ? firstBlock : p.td);
      if (al) cell.align = al;
      var cs2 = Math.min(p.cs, C - p.c);
      if (cs2 > 1) cell.cs = cs2;
      if (p.rs > 1) cell.rs = p.rs;
      if (cs2 === 1) { var wpx = p.td.getBoundingClientRect().width; if (wpx > (widths[p.c] || 0)) widths[p.c] = wpx; }
    });
    var avg = widths.filter(Boolean).reduce(function (a, b) { return a + b; }, 0) / (widths.filter(Boolean).length || 1) || 1;
    var colW = [];
    for (var k = 0; k < C; k++) colW.push(Math.max(0.2, Math.round((widths[k] || avg) / avg * 100) / 100));
    return { rows: rows, colW: colW, R: R, C: C, anyBg: anyBg, cut: cut };
  };

  /* テキストボックス（段落の並び）にする */
  paste.paras = function (doc, win, kind) {
    var body = doc.body, out = [];
    function isBlock(n) { if (n.nodeType !== 1) return false; var d = win.getComputedStyle(n).display; return d !== 'inline' && d !== 'inline-block' && d !== 'none' && n.tagName !== 'BR'; }
    function hasText(n) { return !!(n.textContent || '').replace(/[\s\u00a0]/g, ''); }
    function addPara(nodes, blockEl) {
      if (!nodes.some(hasText)) return;
      var opt = { keepSize: kind === 'powerpoint' };
      var html = paste.inline(nodes, opt);
      if (!html) return;
      var isLi = blockEl && (blockEl.tagName === 'LI' || win.getComputedStyle(blockEl).display === 'list-item');
      out.push({ html: html, lv: opt.bullet || isLi ? 'lv1' : 'lv0', align: blockEl ? blockAlign(win, blockEl) : '' });
    }
    (function walk(n) {
      var kids = Array.prototype.slice.call(n.childNodes);
      if (!kids.some(function (k) { return isBlock(k) && hasText(k); })) { if (n !== body || hasText(n)) addPara(kids, n === body ? null : n); return; }
      var run = [];
      kids.forEach(function (k) {
        if (isBlock(k) && hasText(k)) { addPara(run, null); run = []; walk(k); }
        else if (k.nodeType === 1 && /^(STYLE|SCRIPT|TITLE)$/.test(k.tagName)) { /* 飛ばす */ }
        else run.push(k);
      });
      addPara(run, null);
    })(body);
    return out;
  };

  /* 時間のかかる貼り付け（表の変換など）のあと：はじめに選んでいた教材のスライドに戻る（教材が変わった・スライドがなくなったら false）
     （前は、変換を待つあいだにスライドを切り替えると、切り替えた先のスライドに入っていた） */
  function backToSlide(p0, sid0) {
    if (!E.p || E.p !== p0) return false;
    for (var i = 0; i < E.p.slides.length; i++) if (E.p.slides[i].id === sid0) { if (i !== E.cur) E.go(i); return true; }
    return false;
  }
  /* 貼り付けた表・テキストボックスを、画像として貼り付け直す（クリップボードに画像も入っていたとき）。
     ボタンを押したときに別のスライドを見ていても、表・テキストボックスを貼り付けたスライドで入れ替える */
  function offerImageInstead(el, files, msg) {
    if (!files || !files.length) { UI.toast(msg, 3000); return; }
    var p0 = E.p;
    UI.toast(msg, 9000, { label: '画像として貼り付ける', onClick: function () {
      if (E.p !== p0) return;
      var si = -1;
      p0.slides.forEach(function (x, k) { if (x.elements.some(function (y) { return y.id === el.id; })) si = k; });
      if (si >= 0) {
        if (si !== E.cur) E.go(si);
        exitEdit();
        var s = slide(), i = s.elements.findIndex(function (x) { return x.id === el.id; });
        s.elements.splice(i, 1); E.sel = []; E.commit();
      }
      E.addImages(files);
    } });
  }
  /* 貼り付け：表 → 表、Office の文字 → テキストボックス。できなければ false（ほかの方法で貼り付ける） */
  E.pasteRich = function (html, text, files) {
    var kind = paste.kind(html), office = paste.isOffice(html);
    var p0 = E.p, sid0 = slide().id;   // 貼り付けを始めたときの教材とスライドに入れる
    return paste.render(html).then(function (r) {
      try {
        if (!backToSlide(p0, sid0)) { UI.toast('貼り付け先のスライドがなくなったため、貼り付けませんでした', 4000); return true; }
        var a = SA.bodyArea(E.p.design, slide().type);
        var t = /<table[\s>]/i.test(html) ? paste.table(r.doc, r.win, kind) : null;
        if (t) {
          var size = Math.max(11, Math.min(22, Math.floor(((a.h - 20) / t.R - 14) / 1.45)));
          var style = { size: size };
          if (t.anyBg) { style.header = false; style.bandBg = '#FFFFFF'; style.bg = '#FFFFFF'; style.border = t.rows.some(function (row) { return row.some(function (c) { return !c.bg; }); }) ? '#BFBFBF' : '#FFFFFF'; }
          var tel = SA.newElement('table', { x: a.x + 30, y: a.y + 10, w: a.w - 60, h: Math.min(a.h - 20, Math.round(t.R * (size * 1.45 + 14))), cells: t.rows, colW: t.colW, style: style });
          SA.tableCover(tel, true);
          E.addElement(tel);
          offerImageInstead(tel, files, '表として貼り付けました' + (t.cut ? '（大きな表なので、はじめの60行・20列だけ）' : ''));
          return true;
        }
        if (!office) return false;
        var ps = paste.paras(r.doc, r.win, kind);
        if (!ps.length) return false;
        var body = ps.map(function (p) { return '<p class="' + p.lv + '"' + (p.align ? ' style="text-align:' + p.align + '"' : '') + '>' + p.html + '</p>'; }).join('');
        var tx = SA.newElement('text', { x: a.x + 30, y: a.y + 20, w: a.w - 60, h: Math.min(a.h - 40, 60 + 48 * ps.length), html: body });
        E.addElement(tx);
        offerImageInstead(tx, files, 'テキストボックスとして貼り付けました');
        return true;
      } finally { r.close(); }
    });
  };
  E._paste = paste;   // 動作確認用

  /* ---------- 選択範囲を覚えておく（ボタンを押してもこぼれないように） ---------- */
  document.addEventListener('selectionchange', function () {
    var root = editRoot();
    if (!root) return;
    var sel = window.getSelection();
    if (!sel.rangeCount) return;
    var r = sel.getRangeAt(0);
    if (!root.contains(r.commonAncestorContainer)) return;
    E.savedRange = r.cloneRange();
    var n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode;
    var b = n && n.closest ? n.closest('.sa-blank') : null;
    var bid = b ? b.getAttribute('data-bid') : null;
    if (bid !== E.curBlank) { E.curBlank = bid; renderPropsSoon(); }
    // 選んでいる文字の書体・大きさを上のバーに出す。選んでいる行が変わったら、右の「選んでいる行」を出し直す
    clearTimeout(fmtValT); fmtValT = setTimeout(updateFmtValues, 80);
    var sig = paraSignature();
    if (sig !== E._paraSig) { E._paraSig = sig; renderPropsSoon(); }
  });
  var fmtValT = null;
  function paraSignature() {
    var root = editRoot();
    if (!root || !root.classList.contains('sa-tb')) return '';
    var r = E.savedRange;
    if (!r) return '';
    return Array.prototype.map.call(root.children, function (p, i) { return r.intersectsNode(p) ? i : -1; }).filter(function (i) { return i >= 0; }).join(',');
  }
  function updateFmtValues() {
    var fs = E._fmtFont, sz = E._fmtSize;
    if (!fs || !sz || !document.body.contains(fs) || !E.editing) return;
    if (document.activeElement === fs || document.activeElement === sz) return;
    var v = E.currentFontSize();
    if (v !== '') sz.value = v;
    if (E._fmtLv && document.activeElement !== E._fmtLv) { var lv = E.currentLevel(); E._fmtLv.value = lv == null ? '' : String(lv); }
    var name = E.currentFontName();
    if (name) {
      if (!Array.prototype.some.call(fs.options, function (o) { return o.value === name; })) fs.insertBefore(h('option', { value: name, text: name }), fs.lastChild);
      fs.value = name;
    }
    if (E.updateFmtState) E.updateFmtState();
  }
  E.updateFmtValuesSoon = function () { clearTimeout(fmtValT); fmtValT = setTimeout(updateFmtValues, 80); };
  // Ctrl+B などで書式だけが変わったとき（選んでいる範囲は変わらない）も、上のバーのボタンを合わせる
  document.addEventListener('input', function (e) {
    var root = editRoot();
    if (root && e.target && (e.target === root || root.contains(e.target))) E.updateFmtValuesSoon();
  }, true);

  /* ---------- 選んでいる文字の書式（太字・斜体・下線・色） ----------
     上のバーの B・I・U と色のボタンを「オン」に見せるために使う
     ・文字を編集しているとき：選んでいる範囲の文字（カーソルだけのときは、そこで次に打つ文字の書式）
     ・要素を選んでいるとき：その要素（表でセルを選んでいるときは、そのセル）の文字ぜんぶ
     ぜんぶの文字がそうなっているときだけ「オン」。色は、ぜんぶ同じ色のときだけ返す
     穴埋めの答えの書式（「デザインの設定」で決める色・太字・下線）は数えない */
  function styleNode(t) {
    var p = t.parentNode;
    if (p && p.nodeType === 1 && p.classList.contains('sa-blank') && p.parentNode) return p.parentNode;
    return p;
  }
  function underlined(n, stop) {
    for (var x = n; x && x.nodeType === 1; x = x.parentNode) {
      if (!x.classList.contains('sa-blank')) {
        var d = getComputedStyle(x);
        if (/underline/.test(d.textDecorationLine || d.textDecoration || '')) return true;
      }
      if (x === stop) break;
    }
    return false;
  }
  function collectText(box, range, out) {
    var w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, null);
    while (w.nextNode()) {
      var t = w.currentNode, v = t.nodeValue;
      if (range) {
        if (!range.intersectsNode(t)) continue;
        var a = t === range.startContainer ? range.startOffset : 0;
        var b = t === range.endContainer ? range.endOffset : v.length;
        v = v.slice(a, b);
      }
      if (v.replace(/[\s\u00a0\u200b]/g, '')) out.push({ t: t, box: box });
    }
  }
  E.textState = function () {
    var list = [], root = editRoot();
    if (root) {
      var r = E.savedRange;
      if (!r || !root.contains(r.commonAncestorContainer)) return null;
      if (r.collapsed) {
        var n = r.startContainer.nodeType === 3 ? r.startContainer.parentNode : r.startContainer;
        var inBlank = n && n.closest && n.closest('.sa-blank');
        var sel = window.getSelection();
        if (!inBlank && sel.rangeCount && root.contains(sel.anchorNode)) {
          try {
            return { bold: document.queryCommandState('bold'), italic: document.queryCommandState('italic'),
              underline: document.queryCommandState('underline'), color: UI.toHex(document.queryCommandValue('foreColor')) || null };
          } catch (err) { /* 下で調べる */ }
        }
        if (!n) return null;
        var src = inBlank && inBlank.parentNode ? inBlank.parentNode : n, cs = getComputedStyle(src);
        return { bold: parseInt(cs.fontWeight, 10) >= 600, italic: /italic|oblique/.test(cs.fontStyle), underline: underlined(src, root), color: UI.toHex(cs.color) || null };
      }
      collectText(root, r, list);
    } else if (!E.editing) {
      var cel = EI.cellSelEl && EI.cellSelEl();
      if (cel) {
        var d0 = $('canvasBox').querySelector('.sa-el[data-id="' + cel.id + '"]');
        if (d0) EI.selCells().forEach(function (x) { var c = d0.querySelector('td[data-r="' + x.r + '"][data-c="' + x.c + '"] .sa-cell'); if (c) collectText(c, null, list); });
      } else {
        textTargets().forEach(function (el) {
          var d = $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"]');
          if (d) d.querySelectorAll('.sa-tb, .sa-cell').forEach(function (b) { collectText(b, null, list); });
        });
      }
    }
    if (!list.length) return null;
    var st = { bold: true, italic: true, underline: true, color: undefined };
    list.forEach(function (x) {
      var src = styleNode(x.t), cs = getComputedStyle(src);
      if (!(parseInt(cs.fontWeight, 10) >= 600)) st.bold = false;
      if (!/italic|oblique/.test(cs.fontStyle)) st.italic = false;
      if (st.underline && !underlined(src, x.box)) st.underline = false;
      var c = (UI.toHex(cs.color) || '').toUpperCase();
      if (st.color === undefined) st.color = c; else if (st.color !== c) st.color = null;
    });
    if (!st.color) st.color = null;
    return st;
  };
  /* 文字の書体の名前（画面での実際の書体から、一覧の名前を探す） */
  function fontNameOf(fam) {
    var norm = function (s) { return String(s || '').replace(/["']/g, '').replace(/\s*,\s*/g, ',').trim().toLowerCase(); };
    var f = norm(fam);
    if (!f) return '';
    for (var i = 0; i < SA.FONTS.length; i++) if (norm(SA.FONTS[i][1]) === f) return SA.FONTS[i][0];
    var first = f.split(',')[0];
    for (var j = 0; j < SA.FONTS.length; j++) if (norm(SA.FONTS[j][1]).split(',')[0] === first) return SA.FONTS[j][0];
    return String(fam).split(',')[0].replace(/["']/g, '').trim();
  }
  E.currentFontName = function () {
    if (!E.editing || !E.savedRange) return '';
    var n = E.savedRange.startContainer;
    if (n.nodeType === 3) n = n.parentNode;
    return n && n.nodeType === 1 ? fontNameOf(getComputedStyle(n).fontFamily) : '';
  };
  function restoreRange() {
    var root = editRoot();
    if (!root || !E.savedRange) return false;
    if (!root.contains(E.savedRange.commonAncestorContainer)) return false;
    root.focus();
    var sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(E.savedRange);
    return true;
  }
  var propsT = null;
  function renderPropsSoon() { clearTimeout(propsT); propsT = setTimeout(function () { EI.renderProps(); EI.renderFmtbar(); }, 120); }

  /* ---------- 書式（選んだ文字 or 要素全体） ---------- */
  function hasTextSelection() {
    if (!E.editing || !restoreRange()) return false;
    var sel = window.getSelection();
    return sel.rangeCount && !sel.getRangeAt(0).collapsed;
  }
  function textTargets() { return selEls().filter(function (el) { return el.type === 'text' || el.type === 'table' || el.type === 'shape'; }); }

  E.exec = function (cmd, val) {
    if (!E.editing && EI.cellSelEl()) { EI.cellsCommand(cmd, val); return; }
    if (E.editing) {
      restoreRange();
      document.execCommand('styleWithCSS', false, true);
      document.execCommand(cmd, false, val);
      afterInlineChange();
      return;
    }
    // 要素全体に適用
    var els = textTargets();
    if (!els.length) return;
    els.forEach(function (el) {
      if (cmd === 'bold') el.style.bold = !el.style.bold;
      else if (cmd === 'foreColor') el.style.color = val;
      else if (cmd === 'italic' || cmd === 'underline' || cmd === 'hiliteColor') wrapWhole(el, cmd, val);
    });
    E.commit();
  };
  function wrapWhole(el, cmd, val) {
    // 要素の中身全体に書式をかける（一時的に編集状態にして実行）
    var css = cmd === 'italic' ? 'font-style:italic' : cmd === 'underline' ? 'text-decoration:underline' : 'background-color:' + val;
    function wrapP(html, para) {
      var box = document.createElement('div');
      box.innerHTML = html || '';
      var targets = para ? Array.prototype.slice.call(box.children) : [box];
      targets.forEach(function (p) {
        if (!p.textContent.trim()) return;
        var sp = document.createElement('span');
        sp.setAttribute('style', css);
        while (p.firstChild) sp.appendChild(p.firstChild);
        p.appendChild(sp);
      });
      return box.innerHTML;
    }
    if (el.type === 'table') el.rows.forEach(function (r) { r.forEach(function (c) { c.html = wrapP(c.html, false); }); });
    else el.html = wrapP(el.html, true);
  }
  function afterInlineChange() {
    var root = editRoot();
    if (!root) return;
    // 一時的な大きさ指定を実際の数値に置き換える
    if (E.pendingSize) {
      root.querySelectorAll('[style*="font-size"]').forEach(function (n) {
        if (/xxx-large|-webkit-xxx-large/.test(n.style.fontSize)) n.style.fontSize = E.pendingSize + 'px';
      });
      root.querySelectorAll('font[size="7"]').forEach(function (f) { var sp = document.createElement('span'); sp.style.fontSize = E.pendingSize + 'px'; while (f.firstChild) sp.appendChild(f.firstChild); f.replaceWith(sp); });
      E.pendingSize = null;
    }
    syncEditing();
    E.scheduleSave();
    EI.renderThumbsSoon();
    E.updateFmtValuesSoon();
  }

  E.setFontSize = function (px) {
    px = Math.max(6, Math.min(300, px));
    if (!E.editing && EI.cellSelEl()) { EI.cellsCommand('fontSize', px); return; }
    if (hasTextSelection()) {
      E.pendingSize = px;
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('fontSize', false, '7');
      afterInlineChange();
      return;
    }
    var els = textTargets();
    if (!els.length) return;
    if (E.editing) exitEdit();
    els.forEach(function (el) {
      if (el.type === 'text') {
        var base = firstParagraphBaseSize(el), old = el.style.scale || 100, nw = Math.round(px / base * 100);
        el.style.scale = nw;
        // 一部の文字に付けた大きさも、同じ割合で変える（行ごとの大きさの違いはそのまま）
        if (old !== nw) el.html = scaleInlineSizes(el.html, nw / old);
      } else if (el.type === 'table') setTableFontSize(el, px);
      else el.style.size = px;
    });
    E.commit();
  };
  function scaleInlineSizes(html, ratio) {
    if (!html || html.indexOf('font-size') < 0) return html || '';
    var box = document.createElement('div');
    box.innerHTML = html;
    box.querySelectorAll('[style]').forEach(function (n) {
      var fs = n.style.fontSize;
      if (fs && /px$/.test(fs)) n.style.fontSize = Math.max(6, Math.min(300, Math.round(parseFloat(fs) * ratio * 10) / 10)) + 'px';
    });
    return box.innerHTML;
  }
  /* 選んだ文字の大きさを、それぞれの今の大きさから d だけ変える（大きさの違う文字をいっしょに選んでも、大きさがそろわないように） */
  function bumpSelection(d) {
    var root = editRoot(), sel = window.getSelection();
    if (!root || !sel.rangeCount) return false;
    var r = sel.getRangeAt(0);
    if (r.collapsed || !root.contains(r.commonAncestorContainer)) return false;
    // 選んだ範囲の端の文字を分けて、範囲の中の文字をまるごと取り出せるようにする
    var sc = r.startContainer, so = r.startOffset, ec = r.endContainer, eo = r.endOffset;
    if (ec.nodeType === 3 && eo < ec.length && eo > 0) ec.splitText(eo);
    if (sc.nodeType === 3 && so > 0 && so < sc.length) {
      var rest = sc.splitText(so);
      if (ec === sc) { ec = rest; eo = eo - so; }
      sc = rest; so = 0;
    }
    var rr = document.createRange();
    rr.setStart(sc, so); rr.setEnd(ec, ec.nodeType === 3 ? Math.min(eo, ec.length) : eo);
    var nodes = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      var n = w.currentNode;
      if (!n.nodeValue.length || !rr.intersectsNode(n)) continue;
      if (n === ec && ec.nodeType === 3 && eo === 0) continue;
      if (n === sc && sc.nodeType === 3 && so >= n.length) continue;
      nodes.push(n);
    }
    if (!nodes.length) return false;
    nodes.forEach(function (n) {
      var cur = parseFloat(getComputedStyle(n.parentNode).fontSize) || 28;
      var nv = Math.max(6, Math.min(300, Math.round(cur + d))) + 'px', p = n.parentNode;
      if (p !== root && p.tagName === 'SPAN' && !p.className && p.childNodes.length === 1) p.style.fontSize = nv;
      else { var sp = document.createElement('span'); sp.style.fontSize = nv; p.insertBefore(sp, n); sp.appendChild(n); }
    });
    // 同じ文字を選んだままにする
    var nr = document.createRange();
    nr.setStart(nodes[0], 0); nr.setEnd(nodes[nodes.length - 1], nodes[nodes.length - 1].length);
    sel.removeAllRanges(); sel.addRange(nr);
    E.savedRange = nr.cloneRange();
    afterInlineChange();
    EI.renderFmtbar();
    return true;
  }
  /* 表全体の文字の大きさ：セルごとに付けた大きさも外して、全部この大きさにする（PowerPoint で表全体を選んだときと同じ） */
  function setTableFontSize(el, px) {
    el.style.size = px;
    el.rows.forEach(function (row) { row.forEach(function (cell) { cell.html = mapFontSizes(cell.html, function () { return null; }); }); });
  }
  E.setTableFontSize = setTableFontSize;
  // セルの中の、文字に付けた大きさ（px）を変える（fn が null を返したら外す）
  function mapFontSizes(html, fn) {
    if (!html || html.indexOf('font-size') < 0) return html || '';
    var box = document.createElement('div');
    box.innerHTML = html;
    box.querySelectorAll('[style]').forEach(function (n) {
      var fs = n.style.fontSize;
      if (!fs || !/px$/.test(fs)) return;
      var v = fn(parseFloat(fs));
      if (v == null) n.style.removeProperty('font-size'); else n.style.fontSize = v + 'px';
      if (!n.getAttribute('style')) n.removeAttribute('style');
    });
    return cleanHtml(box, false);
  }
  /* Ａ+・Ａ-：文字の大きさを、いまの大きさから少しずつ変える
     ・表（全体・選んだセル）：セルごとに大きさが違っても、それぞれの大きさから d だけ変える（PowerPoint の「フォントサイズの拡大」と同じ） */
  E.bumpFontSize = function (d) {
    if (E.editing && hasTextSelection() && bumpSelection(d)) return;
    var els = textTargets(), t = els.length === 1 && els[0].type === 'table' && !E.editing ? els[0] : null;
    if (!t) { var cur = parseFloat(E._fmtSize && E._fmtSize.value) || parseFloat(E.currentFontSize()) || 28; E.setFontSize(cur + d); return; }
    var cl = function (v) { return Math.max(6, Math.min(300, Math.round(v + d))); };
    var cells = EI.cellSelEl() === t ? EI.selCells() : null;
    if (cells) {
      var base = t.style.size || 22;
      cells.forEach(function (x) {
        var box = document.createElement('div');
        box.innerHTML = mapFontSizes(x.cell.html, cl);
        // 大きさを付けていない文字（表の大きさで表示している文字）があれば、全体を表の大きさ＋d で包む（大きさを付けた文字はそのまま）
        var bare = false, w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          if (!w.currentNode.nodeValue.replace(/[\s\u00a0]/g, '')) continue;
          var p = w.currentNode.parentNode, sized = false;
          while (p && p !== box) { if (p.style && /px$/.test(p.style.fontSize || '')) { sized = true; break; } p = p.parentNode; }
          if (!sized) { bare = true; break; }
        }
        if (bare) {
          var sp = document.createElement('span');
          sp.style.fontSize = cl(base) + 'px';
          while (box.firstChild) sp.appendChild(box.firstChild);
          box.appendChild(sp);
        }
        x.cell.html = cleanHtml(box, false);
      });
    } else {
      t.style.size = cl(t.style.size || 22);
      t.rows.forEach(function (row) { row.forEach(function (cell) { cell.html = mapFontSizes(cell.html, cl); }); });
    }
    E.commit();
  };
  // 表の文字の、画面で見えている大きさ（いちばん多い大きさ。選んだセルがあれば、その中で）
  function shownTableSize(el, cells) {
    var t = EI.tableDom(el);
    if (!t) return '';
    var nodes = cells ? cells.map(function (x) { return t.querySelector('td[data-r="' + x.r + '"][data-c="' + x.c + '"] .sa-cell'); }).filter(Boolean) : Array.prototype.slice.call(t.querySelectorAll('.sa-cell'));
    var count = {}, best = '', bn = 0;
    nodes.forEach(function (n) {
      var w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) {
        var len = w.currentNode.nodeValue.replace(/[\s\u00a0]/g, '').length;
        if (!len) continue;
        var fs = Math.round(parseFloat(getComputedStyle(w.currentNode.parentNode).fontSize));
        count[fs] = (count[fs] || 0) + len;
        if (count[fs] > bn) { bn = count[fs]; best = fs; }
      }
    });
    return best;
  }
  function firstParagraphBaseSize(el) {
    var box = document.createElement('div');
    box.innerHTML = el.html || '';
    var p = box.querySelector('p');
    var lv = p ? SA.pLevel(p) : 0;
    var b = SA.normalizeBullets(E.p.bullets);
    return lv ? b.levels[lv].size : (el.style.size || 32);
  }
  E.currentFontSize = function () {
    var els = textTargets();
    if (!els.length) return '';
    var el = els[0];
    if (E.editing && E.savedRange) {
      var n = E.savedRange.startContainer;
      if (n.nodeType === 3) n = n.parentNode;
      if (n && n.nodeType === 1) { var fs = parseFloat(getComputedStyle(n).fontSize); if (fs) return Math.round(fs); }
    }
    if (el.type === 'text') return Math.round(firstParagraphBaseSize(el) * (el.style.scale || 100) / 100);
    if (el.type === 'table' && !E.editing) { var ts = shownTableSize(el, EI.cellSelEl() === el ? EI.selCells() : null); if (ts) return ts; }
    return el.style.size || '';
  };

  E.setFont = function (name) {
    if (!E.editing && EI.cellSelEl()) { EI.cellsCommand('fontName', name); return; }
    if (hasTextSelection()) {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('fontName', false, SA.fontCss(name));
      afterInlineChange();
      return;
    }
    var els = textTargets();
    if (!els.length) return;
    if (E.editing) exitEdit();
    els.forEach(function (el) { el.style.font = name; });
    E.commit();
  };

  E.setAlign = function (a) {
    if (!E.editing && EI.cellSelEl()) { EI.cellsCommand('align', a); return; }
    var els = textTargets();
    if (!els.length) return;
    if (E.editing) {
      var el = elById(E.editing);
      if (el.type === 'table') { el.rows[E.editCell.r][E.editCell.c].align = a; exitEdit(); return; }
      var ps = selectedParagraphs();
      if (ps.length && ps.length < editRoot().children.length) { ps.forEach(function (p) { p.style.textAlign = a; }); afterInlineChange(); return; }
      exitEdit();
    }
    els.forEach(function (el) {
      el.style.align = a;
      if (el.html) { var box = document.createElement('div'); box.innerHTML = el.html; box.querySelectorAll('p').forEach(function (p) { p.style.textAlign = ''; if (!p.getAttribute('style')) p.removeAttribute('style'); }); el.html = box.innerHTML; }
    });
    E.commit();
  };

  function liveRange() {
    var root = editRoot();
    if (!root) return null;
    var sel = window.getSelection();
    if (sel && sel.rangeCount) {
      var r = sel.getRangeAt(0);
      if (root.contains(r.commonAncestorContainer)) { E.savedRange = r.cloneRange(); return r; }
    }
    return E.savedRange;
  }
  function selectedParagraphs() {
    var root = editRoot();
    var r = liveRange();
    if (!root || !r) return [];
    return Array.prototype.filter.call(root.children, function (p) { return r.intersectsNode(p); });
  }

  /* 箇条書きの番号：行の階層を変えたら、移った先の同じ階層の行に合わせる
     （となりの同じ階層の行が番号なら同じ番号の形に、記号なら記号に。となりがなければ、番号だった行はその階層のはじめの形に） */
  function sameLevelSibling(p) {
    var lv = SA.pLevel(p), q, l;
    for (q = p.previousElementSibling; q; q = q.previousElementSibling) { l = SA.pLevel(q); if (l < lv) break; if (l === lv) return q; }
    for (q = p.nextElementSibling; q; q = q.nextElementSibling) { l = SA.pLevel(q); if (l < lv) break; if (l === lv) return q; }
    return null;
  }
  function numDefault(root, lv) {
    // 同じ枠の中で、同じ階層をすでに番号にしていれば、その形に合わせる
    var q = root && Array.prototype.filter.call(root.children, function (x) { return SA.pLevel(x) === lv && x.hasAttribute('data-nf'); })[0];
    return q ? q.getAttribute('data-nf') : SA.NUM_DEFAULT[lv] || 'dec-dot';
  }
  function clearNumStart(p) { p.removeAttribute('data-ns'); p.style.removeProperty('--ns'); }
  /* Enter で行を分けると「この行の番号」も写るので、続いた2行が同じ番号なら、文字のある行だけに残す */
  function dedupeNumStart(root) {
    var prev = null;
    Array.prototype.forEach.call(root.children, function (p) {
      if (prev && p.hasAttribute('data-ns') && prev.hasAttribute('data-ns') && prev.style.getPropertyValue('--ns') === p.style.getPropertyValue('--ns')) {
        if (prev.classList.contains('ep')) clearNumStart(prev); else clearNumStart(p);
      }
      prev = p;
    });
  }
  function adoptNumbering(ps) {
    ps.forEach(function (p) {
      var lv = SA.pLevel(p), had = p.hasAttribute('data-nf');
      clearNumStart(p);
      if (!lv) { p.removeAttribute('data-nf'); return; }
      var sib = sameLevelSibling(p);
      if (sib) {
        if (sib.hasAttribute('data-nf')) { p.setAttribute('data-nf', sib.getAttribute('data-nf')); p.removeAttribute('data-sym'); }
        else p.removeAttribute('data-nf');
      } else if (had) p.setAttribute('data-nf', numDefault(p.parentNode, lv));
    });
  }
  E.setLevel = function (lv) {
    if (E.editing) {
      var el = elById(E.editing);
      if (el.type === 'table') return;
      restoreRange();
      selectedParagraphs().forEach(function (p) { p.className = p.className.replace(/lv\d/, '').trim(); p.classList.add('lv' + lv); });
      adoptNumbering(selectedParagraphs());
      afterInlineChange();
      SA.render.markEmptyParagraphs(editRoot());
      EI.renderFmtbar();
      return;
    }
    var els = selEls().filter(function (e) { return e.type === 'text' || e.type === 'shape'; });
    els.forEach(function (el) {
      var box = document.createElement('div');
      box.innerHTML = el.html || '';
      box.querySelectorAll('p').forEach(function (p) { p.className = p.className.replace(/lv\d/, '').trim(); p.classList.add('lv' + lv); });
      el.html = box.innerHTML;
    });
    E.commit();
  };
  E.changeLevel = function (d) {
    if (E.editing) {
      var ps = selectedParagraphs();
      ps.forEach(function (p) {
        var lv = SA.pLevel(p);
        var nl = Math.max(0, Math.min(5, lv + d));
        if (lv === 0 && d > 0) nl = 1;
        p.className = p.className.replace(/lv\d/, '').trim();
        p.classList.add('lv' + nl);
      });
      adoptNumbering(ps);
      SA.render.markEmptyParagraphs(editRoot());
      afterInlineChange();
      EI.renderFmtbar();
      return;
    }
    selEls().forEach(function (el) {
      if (el.type !== 'text' && el.type !== 'shape') return;
      var box = document.createElement('div');
      box.innerHTML = el.html || '';
      box.querySelectorAll('p').forEach(function (p) {
        var lv = SA.pLevel(p), nl = Math.max(0, Math.min(5, lv + d));
        p.className = p.className.replace(/lv\d/, '').trim(); p.classList.add('lv' + nl);
      });
      el.html = box.innerHTML;
    });
    E.commit();
  };
  E.currentLevel = function () {
    if (E.editing) {
      var ps = selectedParagraphs();
      if (ps.length) return SA.pLevel(ps[0]);
    }
    var el = selEls()[0];
    if (el && el.html) { var box = document.createElement('div'); box.innerHTML = el.html; var p = box.querySelector('p'); if (p) return SA.pLevel(p); }
    return null;
  };

  /* ---------- リンク ---------- */
  var URL_CH = /[A-Za-z0-9\-._~:\/?#\[\]@!$&'()*+,;=%]/;
  function trimUrl(u) { return String(u || '').replace(/[.,;:!?)\]）」』。、]+$/, ''); }
  function normUrl(u) {
    u = trimUrl(String(u || '').trim());
    if (/^www\./i.test(u)) u = 'https://' + u;
    return /^(https?:\/\/|mailto:)\S+$/i.test(u) ? u : '';
  }
  /* 位置（テキストと場所）のまわりのURLの範囲を探す */
  function urlRangeAt(node, off) {
    if (!node || node.nodeType !== 3) return null;
    var t = node.nodeValue, a = off, b = off;
    while (a > 0 && URL_CH.test(t[a - 1])) a--;
    while (b < t.length && URL_CH.test(t[b])) b++;
    var s = t.slice(a, b), m = s.match(/(https?:\/\/|www\.)\S*/i);
    if (!m) return null;
    a += m.index;
    var u = trimUrl(t.slice(a, b));
    if (!normUrl(u)) return null;
    var r = document.createRange();
    r.setStart(node, a); r.setEnd(node, a + u.length);
    return { range: r, url: normUrl(u) };
  }
  function linkAt(node) { var n = node && (node.nodeType === 3 ? node.parentNode : node); return n && n.closest ? n.closest('a[href]') : null; }
  function setLink(range, url) {
    var root = editRoot();
    if (!root || !range) return;
    root.focus();
    var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    var old = linkAt(range.startContainer);
    if (old && old.contains(range.endContainer)) { old.setAttribute('href', url); }
    else document.execCommand('createLink', false, url);
    afterInlineChange();
    UI.toast('リンクを付けました：' + url, 4000);
  }
  /* リンクを挿入：選んだ文字（または、カーソルの位置のURL）にリンクを付ける */
  E.insertLink = function () {
    if (!E.editing || !restoreRange()) { UI.toast('リンクにする文字を選んでから押してください'); return; }
    var sel = window.getSelection(), r = sel.getRangeAt(0).cloneRange();
    var dflt = '';
    var lk = linkAt(r.startContainer);
    if (r.collapsed) {
      if (lk) { r = document.createRange(); r.selectNodeContents(lk); dflt = lk.getAttribute('href'); }
      else { var u = urlRangeAt(r.startContainer, r.startOffset); if (u) { r = u.range; dflt = u.url; } }
    } else dflt = lk ? lk.getAttribute('href') : normUrl(r.toString());
    var keep = r;
    UI.prompt('リンクを挿入', r.collapsed ? 'リンク先のURL（https://…）を入力してください。URLの文字がそのまま入り、リンクになります。' : '「' + r.toString().slice(0, 40) + '」のリンク先のURL（https://…）', dflt).then(function (v) {
      if (v == null) return;
      var url = normUrl(v);
      if (!url) { UI.toast('URL（https:// で始まるもの）を入力してください'); return; }
      if (keep.collapsed) {
        var root = editRoot(); if (!root) return;
        root.focus(); var s2 = window.getSelection(); s2.removeAllRanges(); s2.addRange(keep);
        document.execCommand('insertText', false, url);
        var s3 = window.getSelection().getRangeAt(0), n = s3.startContainer, o = s3.startOffset;
        var rr = document.createRange(); rr.setStart(n, Math.max(0, o - url.length)); rr.setEnd(n, o);
        setLink(rr, url);
      } else setLink(keep, url);
    });
  };
  E.removeLink = function (a) {
    var root = editRoot();
    if (!root) return;
    if (!a) { restoreRange(); var s = window.getSelection(); a = s.rangeCount ? linkAt(s.getRangeAt(0).startContainer) : null; }
    if (!a || !root.contains(a)) return;
    while (a.firstChild) a.parentNode.insertBefore(a.firstChild, a);
    a.remove();
    afterInlineChange();
    UI.toast('リンクを外しました');
  };
  /* 文字を書いている途中の右クリック：URLの上ならリンクを付ける・外すメニュー（それ以外は、ブラウザーのいつものメニュー） */
  function editContextMenu(e) {
    var root = editRoot();
    if (!root || !root.contains(e.target)) return false;
    var pr = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
    var lk = linkAt(e.target) || (pr ? linkAt(pr.startContainer) : null);
    var sel = window.getSelection(), sr = sel.rangeCount ? sel.getRangeAt(0) : null;
    var hasSel = sr && !sr.collapsed && root.contains(sr.commonAncestorContainer);
    var u = !lk && pr ? urlRangeAt(pr.startContainer, pr.startOffset) : null;
    if (!lk && !u && !hasSel) return false;
    e.preventDefault();
    if (hasSel) E.savedRange = sr.cloneRange();
    var items = [];
    if (u) items.push({ label: 'このURLにリンクを貼る（' + u.url.slice(0, 40) + (u.url.length > 40 ? '…' : '') + '）', onClick: function () { setLink(u.range, u.url); } });
    if (lk) {
      items.push({ label: 'リンク先を開く', onClick: function () { window.open(lk.getAttribute('href'), '_blank', 'noopener'); } });
      items.push({ label: 'リンク先を変える…', onClick: function () { var r = document.createRange(); r.selectNodeContents(lk); E.savedRange = r; E.insertLink(); } });
      items.push({ label: 'リンクを外す', onClick: function () { E.removeLink(lk); } });
    } else if (hasSel) items.push({ label: 'リンクを挿入…（Ctrl+K）', onClick: function () { E.insertLink(); } });
    if (hasSel) {
      items.push('-');
      items.push({ label: 'コピー', onClick: function () { restoreRange(); document.execCommand('copy'); } });
      items.push({ label: '切り取り', onClick: function () { restoreRange(); document.execCommand('cut'); afterInlineChange(); } });
    }
    UI.menu(e.clientX, e.clientY, items);
    return true;
  }

  /* ---------- 穴埋め ---------- */
  E.toggleBlank = function () {
    if (!E.editing) {
      var one = selEls()[0];
      if (one && one.type === 'shape' && one.blank) { UI.toast('この図形はすでに穴埋め枠です'); return; }
      UI.toast('文字をダブルクリックして編集状態にし、穴埋めにしたい語句をなぞって選んでから押してください', 4500);
      return;
    }
    restoreRange();
    var sel = window.getSelection();
    if (!sel.rangeCount) return;
    var r = sel.getRangeAt(0);
    var root = editRoot();
    var startEl = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode;
    var inBlank = startEl.closest && startEl.closest('.sa-blank');
    if (inBlank && root.contains(inBlank)) {
      // 解除
      var parent = inBlank.parentNode;
      while (inBlank.firstChild) parent.insertBefore(inBlank.firstChild, inBlank);
      inBlank.remove();
      E.curBlank = null;
      afterBlankChange();
      UI.toast('穴埋めを解除しました');
      return;
    }
    if (r.collapsed) { UI.toast('穴埋めにしたい語句をなぞって選んでください'); return; }
    // 段落をまたぐ選択は不可
    var p1 = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentNode).closest('p,td,.sa-cell');
    var p2 = (r.endContainer.nodeType === 1 ? r.endContainer : r.endContainer.parentNode).closest('p,td,.sa-cell');
    if (p1 !== p2) { UI.toast('穴埋めは1つの段落の中で選んでください'); return; }
    // 前後の空白は含めない
    trimRange(r);
    if (r.collapsed) return;
    var span = document.createElement('span');
    span.className = 'sa-blank';
    span.setAttribute('data-bid', SA.uid('b'));
    span.appendChild(r.extractContents());
    span.querySelectorAll('.sa-blank').forEach(function (inner) { while (inner.firstChild) inner.parentNode.insertBefore(inner.firstChild, inner); inner.remove(); });
    r.insertNode(span);
    var nr = document.createRange();
    nr.selectNodeContents(span);
    nr.collapse(false);
    sel.removeAllRanges(); sel.addRange(nr);
    E.savedRange = nr.cloneRange();
    E.curBlank = span.getAttribute('data-bid');
    afterBlankChange();
  };
  function trimRange(r) {
    var t = r.toString();
    var lead = t.length - t.replace(/^[\s　]+/, '').length, tail = t.length - t.replace(/[\s　]+$/, '').length;
    try {
      if (lead && r.startContainer.nodeType === 3) r.setStart(r.startContainer, Math.min(r.startContainer.length, r.startOffset + lead));
      if (tail && r.endContainer.nodeType === 3) r.setEnd(r.endContainer, Math.max(0, r.endOffset - tail));
    } catch (e) { /* 無視 */ }
  }
  function afterBlankChange() {
    syncEditing();
    E.ctx = SA.computeContext(E.p);
    refreshBlankNumbers();
    EI.pushHistory();
    E.scheduleSave();
    EI.renderThumbsSoon();
    EI.renderProps();
    // 上のバーの「穴埋めにする／穴埋めを解除」も、今の状態に合わせて出し直す
    // （このあとカーソルを動かしても、穴埋めの中か外かが変わらないかぎり出し直さないため）
    EI.renderFmtbar();
  }

  /* 穴埋めの「同じ番号」の設定 */
  E.setBlankLink = function (bid, linkTo) {
    var el = selEls()[0];
    if (el && el.type === 'shape' && el.blank && el.bid === bid) {
      el.link = linkTo || '';
      E.commit();
      return;
    }
    if (E.editing) {
      var root = editRoot();
      var span = root && root.querySelector('.sa-blank[data-bid="' + bid + '"]');
      if (span) {
        if (linkTo) span.setAttribute('data-link', linkTo); else span.removeAttribute('data-link');
        afterBlankChange();
        return;
      }
    }
    // 編集中でないときはデータを直接書き換える
    E.p.slides.forEach(function (s) {
      s.elements.forEach(function (e2) {
        function fix(html) {
          if (!html || html.indexOf(bid) < 0) return html;
          var box = document.createElement('div'); box.innerHTML = html;
          var sp = box.querySelector('.sa-blank[data-bid="' + bid + '"]');
          if (sp) { if (linkTo) sp.setAttribute('data-link', linkTo); else sp.removeAttribute('data-link'); }
          return box.innerHTML;
        }
        if (e2.type === 'table') e2.rows.forEach(function (r) { r.forEach(function (c) { c.html = fix(c.html); }); });
        else if (e2.html) e2.html = fix(e2.html);
      });
    });
    E.commit();
  };

  /* 穴埋めの「番号を付与しない」：文字の穴埋めは data-nonum、穴埋め枠は blankNoNum。
     番号なしにするときは、ほかの穴埋めと「同じ番号にする」つながりも外す */
  E.setBlankNoNum = function (bid, on) {
    var el = selEls()[0];
    if (el && el.type === 'shape' && el.blank && el.bid === bid) {
      if (on) { el.blankNoNum = true; el.link = ''; } else delete el.blankNoNum;
      E.commit();
      return;
    }
    function setSpan(sp) {
      if (on) { sp.setAttribute('data-nonum', '1'); sp.removeAttribute('data-link'); } else sp.removeAttribute('data-nonum');
    }
    if (E.editing) {
      var root = editRoot();
      var span = root && root.querySelector('.sa-blank[data-bid="' + bid + '"]');
      if (span) { setSpan(span); afterBlankChange(); return; }
    }
    // 編集中でないときはデータを直接書き換える
    E.p.slides.forEach(function (s) {
      s.elements.forEach(function (e2) {
        function fix(html) {
          if (!html || html.indexOf(bid) < 0) return html;
          var box = document.createElement('div'); box.innerHTML = html;
          var sp = box.querySelector('.sa-blank[data-bid="' + bid + '"]');
          if (sp) setSpan(sp);
          return box.innerHTML;
        }
        if (e2.type === 'table') e2.rows.forEach(function (r) { r.forEach(function (c) { c.html = fix(c.html); }); });
        else if (e2.html) e2.html = fix(e2.html);
      });
    });
    E.commit();
  };

  /* ほかのファイルから使うもの */
  EI.editRoot = editRoot;
  EI.switchCell = switchCell;
  EI.syncEditing = syncEditing;
  EI.exitEdit = exitEdit;
  EI.cleanHtml = cleanHtml;
  EI.paste = paste;
  EI.backToSlide = backToSlide;
  EI.offerImageInstead = offerImageInstead;
  EI.restoreRange = restoreRange;
  EI.renderPropsSoon = renderPropsSoon;
  EI.textTargets = textTargets;
  EI.afterInlineChange = afterInlineChange;
  EI.setTableFontSize = setTableFontSize;
  EI.shownTableSize = shownTableSize;
  EI.selectedParagraphs = selectedParagraphs;
  EI.numDefault = numDefault;
  EI.clearNumStart = clearNumStart;
  EI.editContextMenu = editContextMenu;
})();
