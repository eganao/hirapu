/* ひらぷ：編集画面（3）表（列・行の幅、列・行・セルの選択） */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var E = SA.editor, EI = E.internal;
  var $ = EI.$, slide = EI.slide, elById = EI.elById, selEls = EI.selEls;

  /* =========================================================
     表：列・行の境目のドラッグ、列・行の選択、セルの範囲の選択
     ========================================================= */
  function tableDom(el) { return $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"] table'); }
  function cellSelEl() {
    var cs = E.cellSel;
    if (!cs || E.sel.length !== 1 || E.sel[0] !== cs.id) return null;
    var el = elById(cs.id);
    return el && el.type === 'table' ? el : null;
  }
  E.cellSelEl = cellSelEl;
  function cellRange() {
    var cs = E.cellSel, el = cellSelEl();
    if (!el) return null;
    var R = el.rows.length - 1, C = el.rows[0].length - 1;
    var cl = function (v, m) { return Math.max(0, Math.min(m, v)); };
    var g = { r0: cl(Math.min(cs.ar, cs.fr), R), r1: cl(Math.max(cs.ar, cs.fr), R), c0: cl(Math.min(cs.ac, cs.fc), C), c1: cl(Math.max(cs.ac, cs.fc), C) };
    return growRange(el, g);
  }
  /* 結合したセルに一部でもかかっていたら、そのセル全体が入るように範囲を広げる（Excel・PowerPoint と同じ） */
  function growRange(el, g, cov) {
    cov = cov || SA.tableCover(el);
    var changed = true;
    while (changed) {
      changed = false;
      for (var r = g.r0; r <= g.r1; r++) for (var c = g.c0; c <= g.c1; c++) {
        var a = cov[r][c] || [r, c], sp = cov.span(a[0], a[1]);
        var r0 = a[0], c0 = a[1], r1 = a[0] + sp[0] - 1, c1 = a[1] + sp[1] - 1;
        if (r0 < g.r0) { g.r0 = r0; changed = true; } if (c0 < g.c0) { g.c0 = c0; changed = true; }
        if (r1 > g.r1) { g.r1 = r1; changed = true; } if (c1 > g.c1) { g.c1 = c1; changed = true; }
      }
    }
    return g;
  }
  E.cellRange = cellRange;
  function setCellSel(id, ar, ac, fr, fc, whole) {
    E.cellSel = { id: id, ar: ar, ac: ac, fr: fr, fc: fc, whole: whole || null };
    E.sel = [id];
    EI.drawOverlay();
  }
  E.setCellSel = function (id, ar, ac, fr, fc) { if (E.editing) EI.exitEdit(); setCellSel(id, ar, ac, fr, fc); EI.renderProps(); EI.renderFmtbar(); updateHint(); };
  function selCells() {
    var el = cellSelEl(), g = cellRange(), out = [];
    if (!el) return out;
    var cov = SA.tableCover(el);   // 結合して隠れているセルは入れない
    for (var r = g.r0; r <= g.r1; r++) for (var c = g.c0; c <= g.c1; c++) if (!cov[r][c]) out.push({ r: r, c: c, cell: el.rows[r][c] });
    return out;
  }
  function tableOverlay(b, el) {
    var t = tableDom(el), box = $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"]');
    if (!t || !box) return;
    var er = box.getBoundingClientRect();
    var ed = tableEdges(el, t, er);
    var colX = ed.colX, rowY = ed.rowY;
    var W = er.width, H = er.height;
    // 選んでいるセルの範囲
    var g = cellSelEl() === el ? cellRange() : null;
    if (g && colX[g.c0] && colX[g.c1] && rowY[g.r0] && rowY[g.r1]) {
      var hl = h('div', { class: 'cellhl' });
      hl.style.left = colX[g.c0].l + 'px'; hl.style.top = rowY[g.r0].t + 'px';
      hl.style.width = (colX[g.c1].r - colX[g.c0].l) + 'px'; hl.style.height = (rowY[g.r1].b - rowY[g.r0].t) + 'px';
      b.appendChild(hl);
    }
    // 列の上・行の左：クリックで列（行）全体を選ぶ。ドラッグで続けて選べる
    colX.forEach(function (x, j) {
      var st = h('div', { class: 'tblstrip col', 'data-k': j, title: 'クリックでこの列を選ぶ（ドラッグ・Shift+クリックで続けて選ぶ）' });
      st.style.left = x.l + 'px'; st.style.width = (x.r - x.l) + 'px'; st.style.top = '-22px'; st.style.height = '14px';
      st.addEventListener('pointerdown', function (e) { stripDown(e, el, 'col', j); });
      b.appendChild(st);
    });
    rowY.forEach(function (y, i) {
      var st = h('div', { class: 'tblstrip row', 'data-k': i, title: 'クリックでこの行を選ぶ（ドラッグ・Shift+クリックで続けて選ぶ）' });
      st.style.top = y.t + 'px'; st.style.height = (y.b - y.t) + 'px'; st.style.left = '-22px'; st.style.width = '14px';
      st.addEventListener('pointerdown', function (e) { stripDown(e, el, 'row', i); });
      b.appendChild(st);
    });
    // 列・行の境目：ドラッグで、となりあう列（行）の幅を変える（結合したセルの中を通るところには付けない）
    var cov = SA.tableCover(el), R = el.rows.length, C = el.rows[0].length;
    function owner(r, c) { var a = cov[r][c]; return a ? a[0] + ',' + a[1] : r + ',' + c; }
    function runs(n, real) { var out = [], st = -1; for (var k = 0; k <= n; k++) { if (k < n && real(k)) { if (st < 0) st = k; } else if (st >= 0) { out.push([st, k - 1]); st = -1; } } return out; }
    for (var j = 0; j < C - 1; j++) (function (j) {
      runs(R, function (r) { return owner(r, j) !== owner(r, j + 1); }).forEach(function (q) {
        var bd = h('div', { class: 'tblborder col', title: 'ドラッグで列の幅を変える' });
        var t0 = q[0] === 0 ? 0 : rowY[q[0]].t, t1 = q[1] === R - 1 ? H : rowY[q[1]].b;
        bd.style.left = (colX[j].r - 4) + 'px'; bd.style.top = t0 + 'px'; bd.style.width = '8px'; bd.style.height = (t1 - t0) + 'px';
        bd.addEventListener('pointerdown', function (e) { startTableBorderDrag(e, el, 'col', j); });
        b.appendChild(bd);
      });
    })(j);
    for (var i = 0; i < R - 1; i++) (function (i) {
      runs(C, function (c) { return owner(i, c) !== owner(i + 1, c); }).forEach(function (q) {
        var bd = h('div', { class: 'tblborder row', title: 'ドラッグで行の高さを変える' });
        var l0 = q[0] === 0 ? 0 : colX[q[0]].l, l1 = q[1] === C - 1 ? W : colX[q[1]].r;
        bd.style.top = (rowY[i].b - 4) + 'px'; bd.style.left = l0 + 'px'; bd.style.height = '8px'; bd.style.width = (l1 - l0) + 'px';
        bd.addEventListener('pointerdown', function (e) { startTableBorderDrag(e, el, 'row', i); });
        b.appendChild(bd);
      });
    })(i);
  }
  /* 表の列の左右・行の上下の位置（結合したセルがあっても、結合していないセルから測る。測れないところは幅の比から） */
  function tableEdges(el, t, er) {
    var R = el.rows.length, C = el.rows[0].length, tr = t.getBoundingClientRect();
    var colX = [], rowY = [], i;
    var wsum = el.colW.reduce(function (a, b) { return a + b; }, 0) || 1, acc = 0;
    for (i = 0; i < C; i++) { var l = tr.left + acc / wsum * tr.width; acc += el.colW[i]; colX.push({ l: l - er.left, r: tr.left + acc / wsum * tr.width - er.left }); }
    var trs = Array.prototype.slice.call(t.rows);
    for (i = 0; i < R; i++) { var q = trs[i] ? trs[i].getBoundingClientRect() : null; rowY.push(q ? { t: q.top - er.top, b: q.bottom - er.top } : { t: 0, b: 0 }); }
    var seenC = {}, seenR = {};
    Array.prototype.forEach.call(t.querySelectorAll('td'), function (td) {
      var c = +td.getAttribute('data-c'), r = +td.getAttribute('data-r'), q = td.getBoundingClientRect();
      if (td.colSpan === 1 && !seenC[c]) { seenC[c] = 1; colX[c] = { l: q.left - er.left, r: q.right - er.left }; }
      if (td.rowSpan === 1 && !seenR[r]) { seenR[r] = 1; rowY[r] = { t: q.top - er.top, b: q.bottom - er.top }; }
    });
    // 結合したセルだけの行（tr の高さが測れない行）は、上下の行から割り振る
    for (i = 0; i < R; i++) if (!seenR[i]) {
      var top = i > 0 ? rowY[i - 1].b : tr.top - er.top, j = i;
      while (j < R && !seenR[j]) j++;
      var bot = j < R ? rowY[j].t : tr.bottom - er.top, rh = el.rows.map(function (r, k) { return el.rowH && el.rowH[k] > 0 ? el.rowH[k] : 1; });
      var part = 0, tot = 0; for (var k = i; k < j; k++) tot += rh[k];
      for (k = i; k < j; k++) { var a = top + (bot - top) * part / tot; part += rh[k]; rowY[k] = { t: a, b: top + (bot - top) * part / tot }; }
      i = j - 1;
    }
    return { colX: colX, rowY: rowY };
  }
  function stripDown(e, el, kind, k) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    E.area = 'canvas';
    if (E.editing) EI.exitEdit();
    E.selField = null;
    var R = el.rows.length - 1, C = el.rows[0].length - 1, cs = cellSelEl() === el ? E.cellSel : null;
    var anchor = e.shiftKey && cs && cs.whole === kind ? (kind === 'col' ? cs.ac : cs.ar) : k;
    function sel(to) { if (kind === 'col') setCellSel(el.id, 0, anchor, R, to, 'col'); else setCellSel(el.id, anchor, 0, to, C, 'row'); }
    sel(k);
    function mv(ev) {
      var hit = null;
      document.elementsFromPoint(ev.clientX, ev.clientY).some(function (n) { hit = n.classList && n.classList.contains('tblstrip') && n.classList.contains(kind) ? n : null; return !!hit; });
      if (hit) { var to = +hit.getAttribute('data-k'); var cur = kind === 'col' ? E.cellSel.fc : E.cellSel.fr; if (to !== cur) sel(to); }
    }
    function up() { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); EI.renderProps(); EI.renderFmtbar(); updateHint(); }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }
  function startTableBorderDrag(e, el, kind, k) {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    if (E.editing) EI.exitEdit();
    E.sel = [el.id];
    if (kind === 'row' && !(el.rowH && el.rowH.length === el.rows.length)) el.rowH = el.rows.map(function (r, i) { return el.rowH && el.rowH[i] > 0 ? el.rowH[i] : 1; });
    var arr = kind === 'col' ? el.colW : el.rowH;
    var a0 = arr.slice(), sum = a0.reduce(function (a, b) { return a + b; }, 0), pair = a0[k] + a0[k + 1];
    var size = kind === 'col' ? el.w : el.h, start = slidePoint(e);
    function mv(ev) {
      var p = slidePoint(ev), d = ((kind === 'col' ? p.x - start.x : p.y - start.y) / size) * sum;
      var a = Math.max(pair * 0.05, Math.min(pair * 0.95, a0[k] + d));
      arr[k] = Math.round(a * 1000) / 1000; arr[k + 1] = Math.round((pair - a) * 1000) / 1000;
      var t = tableDom(el);
      if (t) {
        if (kind === 'col') t.querySelectorAll('col').forEach(function (c, i) { c.style.width = (arr[i] / sum * 100).toFixed(3) + '%'; });
        else Array.prototype.forEach.call(t.rows, function (tr, i) { tr.style.height = (arr[i] / sum * 100).toFixed(3) + '%'; });
      }
      EI.drawOverlay();
    }
    function up() { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); E.commit(); }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }
  /* セルの上でドラッグして、ほかのセルに入ったら、セルの範囲の選択にする（入らなければ onClick） */
  function trackCellDrag(e, el, r0, c0, onClick) {
    var moved = false;
    function cellAt(ev) {
      var td = null;
      document.elementsFromPoint(ev.clientX, ev.clientY).some(function (n) { td = n.closest ? n.closest('#canvasBox .sa-el[data-id="' + el.id + '"] td') : null; return !!td; });
      return td ? { r: +td.getAttribute('data-r'), c: +td.getAttribute('data-c') } : null;
    }
    function mv(ev) {
      var cc = cellAt(ev);
      if (!cc) return;
      if (!moved && cc.r === r0 && cc.c === c0) return;
      if (!moved) { moved = true; if (E.editing) EI.exitEdit(); }
      var s0 = window.getSelection(); if (s0) s0.removeAllRanges();
      if (!E.cellSel || E.cellSel.fr !== cc.r || E.cellSel.fc !== cc.c || E.cellSel.ar !== r0 || E.cellSel.ac !== c0) setCellSel(el.id, r0, c0, cc.r, cc.c);
    }
    function up(ev) {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      if (moved) { EI.renderProps(); EI.renderFmtbar(); updateHint(); }
      else if (onClick) onClick(ev);
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }
  function tdOf(e) { var td = e.target.closest ? e.target.closest('td') : null; return td ? { r: +td.getAttribute('data-r'), c: +td.getAttribute('data-c') } : null; }

  /* 選んだセルの文字の書式：中身全体に書式をかける（取り消すときは、中の同じ書式を外す） */
  function restyleCells(cells, prop, value, unwrapTags) {
    cells.forEach(function (x) {
      var box = document.createElement('div');
      box.innerHTML = x.cell.html || '';
      if (unwrapTags) box.querySelectorAll(unwrapTags).forEach(function (n) { while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n); n.remove(); });
      box.querySelectorAll('[style]').forEach(function (n) {
        n.style.removeProperty(prop);
        if (prop === 'text-decoration') n.style.removeProperty('text-decoration-line');
        if (!n.getAttribute('style')) n.removeAttribute('style');
      });
      if (value != null && box.textContent.replace(/[\s\u00a0]/g, '')) {
        var sp = document.createElement('span');
        sp.style.setProperty(prop, value);
        while (box.firstChild) sp.appendChild(box.firstChild);
        box.appendChild(sp);
      }
      x.cell.html = EI.cleanHtml(box, false);
    });
  }
  function cellsAll(el, cells, test) {
    return cells.every(function (x) {
      var d = $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"] td[data-r="' + x.r + '"][data-c="' + x.c + '"] .sa-cell');
      if (!d) return false;
      var ok = true, any = false, w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { if (!w.currentNode.nodeValue.trim()) continue; any = true; if (!test(getComputedStyle(w.currentNode.parentNode))) { ok = false; break; } }
      return ok && any;
    });
  }
  function cellsCommand(cmd, val) {
    var el = cellSelEl(), cells = selCells();
    if (!el || !cells.length) return false;
    if (cmd === 'bold') { var b = cellsAll(el, cells, function (cs) { return parseInt(cs.fontWeight, 10) >= 600; }); restyleCells(cells, 'font-weight', b ? 'normal' : 'bold', b ? 'b,strong' : null); }
    else if (cmd === 'italic') { var it = cellsAll(el, cells, function (cs) { return cs.fontStyle === 'italic'; }); restyleCells(cells, 'font-style', it ? null : 'italic', it ? 'i,em' : null); }
    else if (cmd === 'underline') { var u = cellsAll(el, cells, function (cs) { return /underline/.test(cs.textDecorationLine || cs.textDecoration); }); restyleCells(cells, 'text-decoration', u ? null : 'underline', u ? 'u' : null); }
    else if (cmd === 'foreColor') restyleCells(cells, 'color', val);
    else if (cmd === 'hiliteColor') restyleCells(cells, 'background-color', val === 'transparent' ? null : val);
    else if (cmd === 'fontSize') restyleCells(cells, 'font-size', val + 'px');
    else if (cmd === 'fontName') restyleCells(cells, 'font-family', val ? SA.fontCss(val) : null);
    else if (cmd === 'align') cells.forEach(function (x) { x.cell.align = val; });
    else if (cmd === 'clear') cells.forEach(function (x) { x.cell.html = ''; });
    else return false;
    E.commit();
    return true;
  }
  E.cellsCommand = cellsCommand;

  /* セルの結合・結合の解除 */
  function htmlHasContent(html) {
    var d = document.createElement('div');
    d.innerHTML = html || '';
    return !!(d.textContent.replace(/[\s\u00a0]/g, '') || d.querySelector('img,[data-bid]'));
  }
  // いま選んでいるセルの範囲（セルの範囲の選択、またはセルの文字の編集中ならそのセル）
  function curCellRange() {
    var el = cellSelEl();
    if (el) return { el: el, g: cellRange() };
    el = E.editing && E.editCell ? elById(E.editing) : null;
    if (el && el.type === 'table') return { el: el, g: growRange(el, { r0: E.editCell.r, r1: E.editCell.r, c0: E.editCell.c, c1: E.editCell.c }) };
    return null;
  }
  E.mergeCells = function () {
    var cr = curCellRange();
    if (!cr || (cr.g.r0 === cr.g.r1 && cr.g.c0 === cr.g.c1)) { UI.toast('結合するセルを、セルからセルへドラッグして（または Shift+クリックで）2つ以上選んでください', 4500); return false; }
    if (E.editing) EI.exitEdit();
    var el = cr.el, g = cr.g, cov = SA.tableCover(el), parts = [];
    for (var r = g.r0; r <= g.r1; r++) for (var c = g.c0; c <= g.c1; c++) {
      var cell = el.rows[r][c];
      if (!cov[r][c] && htmlHasContent(cell.html)) parts.push(cell.html);
      if (r !== g.r0 || c !== g.c0) { cell.html = ''; delete cell.cs; delete cell.rs; }
    }
    var a = el.rows[g.r0][g.c0];
    a.html = parts.join('<br>');   // 中の文字は、左上から順に改行でつなぐ（PowerPoint と同じ）
    if (g.c1 > g.c0) a.cs = g.c1 - g.c0 + 1; else delete a.cs;
    if (g.r1 > g.r0) a.rs = g.r1 - g.r0 + 1; else delete a.rs;
    SA.tableCover(el, true);
    E.sel = [el.id];
    E.cellSel = { id: el.id, ar: g.r0, ac: g.c0, fr: g.r0, fc: g.c0, whole: null };
    E.commit();
    return true;
  };
  E.unmergeCells = function () {
    var cr = curCellRange();
    if (!cr) return false;
    if (E.editing) EI.exitEdit();
    var el = cr.el, g = cr.g, cov = SA.tableCover(el), n = 0;
    for (var r = g.r0; r <= g.r1; r++) for (var c = g.c0; c <= g.c1; c++) {
      if (cov[r][c]) continue;
      var sp = cov.span(r, c), a = el.rows[r][c];
      if (sp[0] === 1 && sp[1] === 1) continue;
      // 分けたセルは、もとのセルの背景の色・揃えを引きつぐ
      for (var i = r; i < r + sp[0]; i++) for (var j = c; j < c + sp[1]; j++) {
        if (i === r && j === c) continue;
        var x = el.rows[i][j];
        if (a.bg) x.bg = a.bg; else delete x.bg;
        if (a.align) x.align = a.align; else delete x.align;
      }
      delete a.cs; delete a.rs; n++;
    }
    if (!n) { UI.toast('結合したセルを選んでください'); return false; }
    E.sel = [el.id];
    E.cellSel = { id: el.id, ar: g.r0, ac: g.c0, fr: g.r1, fc: g.c1, whole: null };
    E.commit();
    return true;
  };
  // 範囲の中に結合したセルがあるか
  function rangeHasMerge(el, g) {
    var cov = SA.tableCover(el);
    for (var r = g.r0; r <= g.r1; r++) for (var c = g.c0; c <= g.c1; c++) { if (cov[r][c]) return true; var sp = cov.span(r, c); if (sp[0] > 1 || sp[1] > 1) return true; }
    return false;
  }
  function rgbHex(str) {
    var m = String(str || '').match(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/);
    if (!m || (m[4] != null && +m[4] === 0)) return '';
    return '#' + [m[1], m[2], m[3]].map(function (v) { return ('0' + (+v).toString(16)).slice(-2); }).join('').toUpperCase();
  }
  function cellTd(el, r, c) { var t = tableDom(el); return t ? t.querySelector('td[data-r="' + r + '"][data-c="' + c + '"]') : null; }

  /* 右のパネル：選んでいるセルの色・結合（表のパネルの上のほうに出す） */
  function tableCellPanel(P, el) {
    var rng = cellSelEl() === el ? selCells() : null, ed = E.editing === el.id && E.editCell ? E.editCell : null;
    P.appendChild(h('h3', { text: rng && rng.length ? '選んでいるセル（' + rng.length + '個）' : ed ? '選んでいるセル' : 'セルの色・結合' }));
    if (!(rng && rng.length) && !ed) {
      return;
    }
    var cells = rng && rng.length ? rng : [{ r: ed.r, c: ed.c, cell: el.rows[ed.r][ed.c] }];
    var first = cells[0], td = cellTd(el, first.r, first.c);
    // 表の設定の色（しま模様・見出しなど）を、色の選択の初めの色にする
    var shownBg = td ? rgbHex(getComputedStyle(td).backgroundColor) : '';
    function asRange(fn) {
      // 編集中のセルは、そのセルを選んだ状態にしてから変える
      return function (v) {
        if (ed && !rng) { EI.exitEdit(); setCellSel(el.id, ed.r, ed.c, ed.r, ed.c); }
        fn(v);
      };
    }
    P.appendChild(UI.row('セルの背景', UI.color(first.cell.bg || '', asRange(function (v) {
      var list = selCells();
      list.forEach(function (x) { if (v) x.cell.bg = v; else delete x.cell.bg; });
      E.commit();
    }), true, { emptyLabel: '表の設定どおり', emptyHex: shownBg })));
    var inner = td && td.querySelector('.sa-cell'), tn = null;
    if (inner) { var w = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (w.currentNode.nodeValue.trim()) { tn = w.currentNode; break; } }
    var shownColor = tn ? rgbHex(getComputedStyle(tn.parentNode).color) : (td ? rgbHex(getComputedStyle(td).color) : '');
    // セルの文字に色を付けていれば、その色を出す（付けていなければ「表の設定どおり」）
    var cbox = document.createElement('div'); cbox.innerHTML = first.cell.html || '';
    var colored = Array.prototype.some.call(cbox.querySelectorAll('[style],font[color]'), function (n) { return !!(n.style && n.style.color) || n.hasAttribute('color'); });
    P.appendChild(UI.row('セルの文字の色', UI.color(colored ? shownColor : '', asRange(function (v) { cellsCommand('foreColor', v || null); }), true, { emptyLabel: '表の設定どおり', emptyHex: shownColor })));
    var g = rng && rng.length ? cellRange() : growRange(el, { r0: ed.r, r1: ed.r, c0: ed.c, c1: ed.c });
    var many = g.r1 > g.r0 || g.c1 > g.c0, merged = rangeHasMerge(el, g);
    var bm = h('button', { class: 'btn small', text: 'セルを結合', title: '選んだ範囲のセルを1つにまとめます（中の文字は改行でつなぎます）', onclick: function () { E.mergeCells(); } });
    var bu = h('button', { class: 'btn small', text: '結合を解除', title: '結合したセルを、もとのセルに分けます', onclick: function () { E.unmergeCells(); } });
    if (!many || (merged && cells.length === 1)) bm.disabled = true;
    if (!merged) bu.disabled = true;
    var btns = [bm, bu];
    if (rng && rng.length) btns.push(h('button', { class: 'btn small', text: '文字を消す', title: '選んだセルの文字を消します（Delete キーでも消せます）', onclick: function () { cellsCommand('clear'); } }));
    P.appendChild(h('div', { class: 'btns' }, btns));
  }
  /* 列の幅・行の高さをそろえる
     ・2列（2行）以上にまたがってセルを選んでいれば、その列（行）だけをそろえる
     ・1列（1行）の中だけを選んでいるときは、そろえるものがないので何も変えない（表全体が変わらないように）
     ・セルを選んでいない（または1つのセルだけ）ときは、表全体をそろえる */
  function equalize(el, kind) {
    var g = cellSelEl() === el ? cellRange() : null;
    var multi = g && (g.r1 > g.r0 || g.c1 > g.c0);   // 2つ以上のセルを選んでいる
    if (kind === 'col') {
      if (multi && g.c1 === g.c0) { UI.toast('そろえる列を2列以上選んでください（セルを選んでいないときは、表全体の列をそろえます）', 4000); return false; }
      var a = multi ? g.c0 : 0, b = multi ? g.c1 : el.colW.length - 1;
      var avg = el.colW.slice(a, b + 1).reduce(function (x, y) { return x + y; }, 0) / (b - a + 1);
      for (var j = a; j <= b; j++) el.colW[j] = Math.round(avg * 1000) / 1000;
    } else {
      if (multi && g.r1 === g.r0) { UI.toast('そろえる行を2行以上選んでください（セルを選んでいないときは、表全体の行をそろえます）', 4000); return false; }
      var a2 = multi ? g.r0 : 0, b2 = multi ? g.r1 : el.rows.length - 1;
      if (a2 === 0 && b2 === el.rows.length - 1) delete el.rowH;
      else {
        if (!(el.rowH && el.rowH.length === el.rows.length)) el.rowH = el.rows.map(function (r, i) { return el.rowH && el.rowH[i] > 0 ? el.rowH[i] : 1; });
        var avg2 = el.rowH.slice(a2, b2 + 1).reduce(function (x, y) { return x + y; }, 0) / (b2 - a2 + 1);
        for (var i = a2; i <= b2; i++) el.rowH[i] = Math.round(avg2 * 1000) / 1000;
      }
    }
    E.commit();
    return true;
  }
  E._equalize = equalize;   // 動作確認用

  function updateHint() {
    var t = '';
    var els = selEls();
    if (E.drawMode) return;
    if (E.insAt != null && !E.editing && !E.editField) t = 'スライドの間を選んでいます：「＋ 本文」などや Ctrl+V（スライドの貼り付け）で、ここにスライドが入ります　Esc：やめる';
    else if (E.editField) t = 'Enter：確定　Esc：取り消し' + (EI.MULTI_FIELDS[E.editField] ? '　Shift+Enter：改行' : '');
    else if (E.selField) t = E.selField === 'pagenum' ? 'ドラッグで位置を動かせます。大きさや色は右のパネルで（今のページ・区切り・全体を別々に）' : (E.selField === 'heading' ? 'クリックで文字を書き換え。書式は上のバーや右のパネルで（すべての本文スライドに共通）' : 'クリックで文字を書き換え、ドラッグで位置を動かせます。書式と位置は同じ種類のスライドに共通です');
    else if (E.editing) t = 'Tab：箇条書きを下げる　Shift+Tab：上げる　F2：選んだ語句を穴埋めに　Ctrl+K：リンク　Esc：編集を終える（枠の線をクリックで枠を選ぶ）';
    else if (els.length === 1 && SA.isLine(els[0])) t = '始点・終点の丸をドラッグして調整（Shiftで45度ずつ）　線をドラッグで移動　線の幅は右のパネルで　Delete：削除';
    else if (els.length === 1 && els[0].type === 'table') t = E.cellSel ? '上のバーの書式は選んだセルに効きます　Delete：セルの文字を消す　Esc：セルの選択をやめる' : 'クリックでセルの文字を編集　セルからセルへドラッグで範囲を選ぶ　列の上・行の左をクリックで列・行を選ぶ　枠の線をドラッグで移動';
    else if (els.length === 1 && els[0].type === 'text') t = '文字のある行をクリックで編集・ドラッグで文字を選ぶ　枠の線か文の下の空きをドラッグで移動　Delete：削除　Ctrl+D：複製　矢印キー：少し動かす';
    else if (els.length === 1 && (els[0].type === 'table' || els[0].type === 'shape')) t = 'ダブルクリックで文字を編集　Delete：削除　Ctrl+D：複製　矢印キー：少し動かす';
    else if (els.length) t = 'Delete：削除　Ctrl+C / Ctrl+V：コピー・貼り付け　矢印キー：少し動かす';
    else t = '画像・動画はドラッグ＆ドロップや貼り付けでも入れられます　F5：最初から発表　Shift+F5：このスライドから';
    $('editHint').textContent = t;
  }

  /* スライド上の座標（画面座標から） */
  function slidePoint(e) {
    var r = $('canvasBox').getBoundingClientRect();
    return { x: (e.clientX - r.left) / E.scale, y: (e.clientY - r.top) / E.scale };
  }

  /* ---------- 選択・移動 ---------- */
  function onCanvasDown(e) {
    if (e.button !== 0) return;
    E.area = 'canvas';
    if (E.drawMode) { EI.drawDown(e); return; }
    if (e.target.closest('.handle')) return;
    if (E.editField) {
      var fr = EI.fieldDom(E.editField);
      if (fr && fr.contains(e.target)) return;
      EI.commitFieldEdit();
      var h0 = hitTestAny(e);
      return downOn(e, h0.el ? $('canvasBox').querySelector('.sa-el[data-id="' + h0.el + '"]') : null, h0.field ? EI.fieldDom(h0.field) : null);
    }
    var elDom = e.target.closest('.sa-el');
    var fDom = elDom ? null : e.target.closest('[data-field]');
    if (E.editing) {
      if (elDom && elDom.getAttribute('data-id') === E.editing) {
        // 表の別のセルをクリックしたら、そのセルの編集へ。ほかのセルまでドラッグしたら、セルの範囲を選ぶ
        var td = e.target.closest('td');
        var el0 = elById(E.editing);
        if (el0 && el0.type === 'table' && td) {
          var r = +td.getAttribute('data-r'), c = +td.getAttribute('data-c');
          if (e.shiftKey && E.editCell) { e.preventDefault(); var a0 = E.editCell; EI.exitEdit(); setCellSel(el0.id, a0.r, a0.c, r, c); EI.renderProps(); EI.renderFmtbar(); updateHint(); return; }
          if (!E.editCell || E.editCell.r !== r || E.editCell.c !== c) { e.preventDefault(); EI.switchCell(r, c, e); }
          trackCellDrag(e, el0, r, c, null);
        }
        return;
      }
      EI.exitEdit();
      var hit = hitTestAny(e);
      elDom = hit.el ? $('canvasBox').querySelector('.sa-el[data-id="' + hit.el + '"]') : null;
      fDom = hit.field ? EI.fieldDom(hit.field) : null;
    }
    downOn(e, elDom, fDom);
  }
  /* ---------- 文字の枠・図形の「枠の線」 ----------
     枠の線のまわり（外側 5px・内側 6px。画面の上の大きさ）をクリックしたときは、文字を書き始めずに枠全体を選ぶ（ドラッグなら動かす）。
     枠の中をクリックしたときは、これまでどおり、その場所に文字カーソルを出す
     （前は、枠の線の近くをクリックしても、近くの文字にカーソルが出て、枠を選ぶのに手間がかかった） */
  var EDGE_IN = 6, EDGE_OUT = 5;
  function edgeKind(el) { return !!el && (el.type === 'text' || el.type === 'shape'); }
  function nearEdge(el, e, outside) {
    var d = $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"]');
    if (!d) return false;
    // 回転している枠も、枠の向きに合わせて調べる（枠の中心のまわりに回っている）
    var r = d.getBoundingClientRect(), w = el.w * E.scale, hh = el.h * E.scale;
    var a = -((SA.canRotate(el) && el.rot) || 0) * Math.PI / 180;
    var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    var x = dx * Math.cos(a) - dy * Math.sin(a) + w / 2, y = dx * Math.sin(a) + dy * Math.cos(a) + hh / 2;
    var o = outside ? EDGE_OUT : 0;
    if (x < -o || y < -o || x > w + o || y > hh + o) return false;
    var band = Math.max(2, Math.min(EDGE_IN, w / 4, hh / 4));
    return x < band || y < band || x > w - band || y > hh - band;
  }
  /* マウスの下にある「枠の線」の文字の枠・図形（いちばん上のもの）。なければ null */
  function edgeTarget(e) {
    var hit = hitTestAny(e);
    if (hit.field) return null;
    if (hit.el) { var el = elById(hit.el); return el && edgeKind(el) && nearEdge(el, e, false) ? el : null; }
    var els = slide().elements;
    for (var i = els.length - 1; i >= 0; i--) if (edgeKind(els[i]) && nearEdge(els[i], e, true)) return els[i];
    return null;
  }
  function downOn(e, elDom, fDom) {
    // 枠の線のすぐ外側：その枠を押したことにする
    if (!elDom && !fDom) { var near = edgeTarget(e); if (near) elDom = $('canvasBox').querySelector('.sa-el[data-id="' + near.id + '"]'); }
    if (!elDom && fDom) {
      E.sel = [];
      EI.selectField(fDom.getAttribute('data-field'));
      EI.startFieldDrag(e, fDom.getAttribute('data-field'), fDom);
      return;
    }
    E.selField = null;
    if (!elDom) {
      if (!e.shiftKey) { E.sel = []; E.cellSel = null; }
      EI.renderProps(); EI.renderFmtbar();
      EI.startMarquee(e);
      return;
    }
    var id = elDom.getAttribute('data-id');
    var tEl = elById(id), tCell = tEl && tEl.type === 'table' ? tdOf(e) : null;
    // 選んでいる表のセル：Shift+クリックで範囲を広げる
    if (tCell && e.shiftKey && E.sel.length === 1 && E.sel[0] === id) {
      var cs0 = cellSelEl() === tEl ? E.cellSel : { ar: tCell.r, ac: tCell.c };
      setCellSel(id, cs0.ar, cs0.ac, tCell.r, tCell.c);
      EI.renderProps(); EI.renderFmtbar(); updateHint();
      return;
    }
    if (e.shiftKey) {
      var k = E.sel.indexOf(id);
      if (k >= 0) E.sel.splice(k, 1); else E.sel.push(id);
      EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); updateHint();
      return;
    }
    // すでに選んでいる文字の枠をもう一度クリックしたら、その場所から文字の編集を始める
    var again = E.sel.length === 1 && E.sel[0] === id;
    var onEdge = edgeKind(tEl) && nearEdge(tEl, e, true);
    if (E.sel.indexOf(id) < 0) E.sel = [id];
    if (!(again && tCell)) E.cellSel = null;
    EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); updateHint();
    // 枠の線をクリック：枠全体を選ぶだけ（文字は書き始めない）。ドラッグなら動かす
    if (onEdge) { e.preventDefault(); EI.startMove(e, null); return; }
    if (again && tCell) {
      // 選んでいる表の中：ほかのセルまでドラッグするとセルの範囲を選び、そのまま離すとそのセルの文字を書き換える（表を動かすときは枠の線をドラッグ）
      e.preventDefault();
      trackCellDrag(e, tEl, tCell.r, tCell.c, function (ev) { E.cellSel = null; E.startEdit(id, ev, { r: tCell.r, c: tCell.c }); });
      return;
    }
    // 文字の枠：文字のある行を押したときは、すぐに文字の編集に入り、そのままドラッグすると文字を選ぶ（枠は動かさない。コピーしやすいように）。
    // 行の左を押したら行の先頭、行の右を押したら行の終わりから。枠を動かすときは、枠の線か、文の上や下の空きをドラッグする
    var tp = tEl && tEl.type === 'text' && E.sel.length === 1 ? textPointAt(e, elDom) : null;
    if (tp) { startTextDrag(e, id, tp); return; }
    // 文字の枠（箇条書きなど）は、はじめのクリックでもそのままクリックした場所から書ける（動かさずに離したとき。ドラッグなら枠を動かす）
    var directText = tEl && tEl.type === 'text' && E.sel.length === 1;
    EI.startMove(e, again || directText ? id : null);
  }
  /* マウスの下に文字があるか（文字の形の四角の中。行の終わりより右や、文の下の空きは「文字のない所」） */
  function pointOnChar(x, y, elDom) {
    var r = document.caretRangeFromPoint(x, y);
    if (!r || r.startContainer.nodeType !== 3 || !elDom.contains(r.startContainer)) return false;
    var node = r.startContainer, off = r.startOffset, tol = 2;
    for (var k = off - 1; k <= off; k++) {
      if (k < 0 || k >= node.length) continue;
      var cr = document.createRange();
      cr.setStart(node, k); cr.setEnd(node, k + 1);
      var rects = cr.getClientRects();
      for (var i = 0; i < rects.length; i++) {
        var q = rects[i];
        if (x >= q.left - tol && x <= q.right + tol && y >= q.top - tol && y <= q.bottom + tol) return true;
      }
    }
    return false;
  }
  /* 文字の枠の中の「文字がある行」（画面の上の行の四角：上・下・文字の左端・右端）。文字のない行（空の段落）は入れない */
  function textLines(elDom) {
    var lines = [];
    elDom.querySelectorAll('.sa-tb > p').forEach(function (p) {
      var rg = document.createRange();
      rg.selectNodeContents(p);
      Array.prototype.forEach.call(rg.getClientRects(), function (q) {
        if (q.width <= 0 || q.height <= 0) return;
        // 同じ高さにある四角（同じ行の、別の文字の固まり）はまとめる
        var hit = null;
        for (var i = 0; i < lines.length; i++) {
          var L = lines[i];
          if (Math.min(L.bottom, q.bottom) - Math.max(L.top, q.top) > Math.min(L.bottom - L.top, q.height) / 2) { hit = L; break; }
        }
        if (hit) { hit.top = Math.min(hit.top, q.top); hit.bottom = Math.max(hit.bottom, q.bottom); hit.left = Math.min(hit.left, q.left); hit.right = Math.max(hit.right, q.right); }
        else lines.push({ top: q.top, bottom: q.bottom, left: q.left, right: q.right });
      });
    });
    lines.sort(function (a, b) { return a.top - b.top; });
    return lines;
  }
  /* 行の位置は覚えておき、マウスを動かすたびに全部の段落を調べ直さない。
     枠を作り直したとき（別の要素になる）、枠の位置・大きさ（画面を動かした・拡大した）、文字の量・高さ、フォントの読み込みが変わったときだけ調べ直す */
  var linesCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  function textLinesCached(elDom) {
    if (!linesCache) return textLines(elDom);
    var r = elDom.getBoundingClientRect(), tb = elDom.querySelector('.sa-tb');
    var key = [r.left, r.top, r.width, r.height, tb ? tb.textContent.length : 0, tb ? tb.scrollHeight : 0, tb ? tb.childElementCount : 0, document.fonts ? document.fonts.status : ''].join('|');
    var c = linesCache.get(elDom);
    if (c && c.key === key) return c.lines;
    var lines = textLines(elDom);
    linesCache.set(elDom, { key: key, lines: lines });
    return lines;
  }
  /* 文字を選び始める点：文字がある行は、どこを押しても文字を選ぶ。
     ・文字の上：その点　・行の文字より左（箇条書きの記号・字下げのあたりも）：その行の先頭　・行の文字より右：その行の終わり
     ・行と行のあいだ：近いほうの行
     文字がある行より上・下の空き（と枠の線）は null（枠を選ぶ・動かす） */
  function textPointAt(e, elDom) {
    if (!document.caretRangeFromPoint || !elDom) return null;
    var x = e.clientX, y = e.clientY;
    if (pointOnChar(x, y, elDom)) return { x: x, y: y };
    var lines = textLinesCached(elDom);
    if (!lines.length) return null;
    var line = null;
    for (var i = 0; i < lines.length; i++) {
      var L = lines[i];
      if (y >= L.top - 1 && y <= L.bottom + 1) { line = L; break; }
      // 行と行のあいだ：近いほうの行
      var nx = lines[i + 1];
      if (nx && y > L.bottom && y < nx.top) { line = (y - L.bottom <= nx.top - y) ? L : nx; break; }
    }
    if (!line) return null;
    var my = Math.max(line.top + 1, Math.min(line.bottom - 1, (line.top + line.bottom) / 2));
    if (x <= line.left) return { x: line.left + 1, y: my };
    if (x >= line.right) return { x: line.right - 1, y: my };
    return { x: x, y: my };
  }
  function pointOnText(e, elDom) { return !!textPointAt(e, elDom); }
  function caretAt(x, y) {
    var r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    return r ? { node: r.startContainer, offset: r.startOffset } : null;
  }
  /* 文字の上を押した：その場所から文字の編集を始め、ドラッグしたらその範囲の文字を選ぶ。
     tp は選び始める点（箇条書きの記号のあたりを押したときは、その行の先頭） */
  function startTextDrag(e, id, tp) {
    e.preventDefault();
    tp = tp || { x: e.clientX, y: e.clientY };
    E.startEdit(id, { clientX: tp.x, clientY: tp.y });
    var root = EI.editRoot();
    if (!root || E.editing !== id) return;
    var a = caretAt(tp.x, tp.y);
    if (!a || !root.contains(a.node)) return;
    var x0 = e.clientX, y0 = e.clientY, moved = false;
    function mv(ev) {
      if (!moved && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 3) return;
      moved = true;
      ev.preventDefault();
      // 枠の外までドラッグしたときは、枠の端までを選ぶ
      var rb = root.getBoundingClientRect();
      var x = Math.max(rb.left + 1, Math.min(rb.right - 1, ev.clientX)), y = Math.max(rb.top + 1, Math.min(rb.bottom - 1, ev.clientY));
      var f = caretAt(x, y);
      if (!f || !root.contains(f.node)) return;
      try { window.getSelection().setBaseAndExtent(a.node, a.offset, f.node, f.offset); } catch (er) { /* 選べないところは飛ばす */ }
    }
    function up() {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      if (moved) { EI.renderFmtbar(); updateHint(); }
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }
  function hitTestAny(e) {
    var els = document.elementsFromPoint(e.clientX, e.clientY);
    for (var i = 0; i < els.length; i++) {
      if (!els[i].closest) continue;
      var d = els[i].closest('#canvasBox .sa-el');
      if (d) return { el: d.getAttribute('data-id') };
      var f = els[i].closest('#canvasBox [data-field]');
      if (f) return { field: f.getAttribute('data-field') };
    }
    return {};
  }

  /* ほかのファイルから使うもの */
  EI.tableDom = tableDom;
  EI.cellSelEl = cellSelEl;
  EI.cellRange = cellRange;
  EI.selCells = selCells;
  EI.tableOverlay = tableOverlay;
  EI.cellsCommand = cellsCommand;
  EI.tableCellPanel = tableCellPanel;
  EI.equalize = equalize;
  EI.updateHint = updateHint;
  EI.slidePoint = slidePoint;
  EI.onCanvasDown = onCanvasDown;
  EI.EDGE_IN = EDGE_IN;
  EI.EDGE_OUT = EDGE_OUT;
  EI.edgeKind = edgeKind;
  EI.edgeTarget = edgeTarget;
  EI.pointOnText = pointOnText;
  EI.hitTestAny = hitTestAny;
})();
