/* ひらぷ：編集画面（4）表紙・中表紙・見出し・ページ番号を、スライドの上で直接直す */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var E = SA.editor, EI = E.internal;
  var $ = EI.$, slide = EI.slide, elById = EI.elById, selEls = EI.selEls;

  /* =========================================================
     表紙・中表紙・見出し・ページ番号（スライドの枠の部分）をスライド上で直接編集する
     ========================================================= */
  /* 改行できる欄（Shift+Enter で改行）：表紙のテーマ・副題、中表紙の章の名前 */
  var MULTI_FIELDS = { 'cover.title': 1, 'cover.subtitle': 1, section: 1 };
  var FIELD_NAMES = { 'cover.course': '表紙：報告名', 'cover.session': '表紙：回', 'cover.title': '表紙：テーマ', 'cover.subtitle': '表紙：副題', section: '中表紙：章の名前', heading: '本文：見出し', pagenum: 'ページ番号' };
  function fieldDom(key) { return $('canvasBox').querySelector('[data-field="' + key + '"]'); }
  function fieldText(key) {
    if (key.indexOf('cover.') === 0) return E.p.meta[key.slice(6)] || '';
    if (key === 'section') return slide().sectionTitle || '';
    if (key === 'heading') return slide().heading || '';
    return '';
  }
  function setFieldText(key, v) {
    if (key.indexOf('cover.') === 0) E.p.meta[key.slice(6)] = v;
    else if (key === 'section') slide().sectionTitle = v;
    else if (key === 'heading') slide().heading = v;
  }
  function fieldStyle(key) {
    var d = E.p.design;
    if (key.indexOf('cover.') === 0) return { obj: d.cover[key.slice(6)], fallback: d.cover.textColor, alignObj: d.cover };
    if (key === 'section') return { obj: d.section, fallback: d.section.color, alignObj: null };
    if (key === 'heading') return { obj: d.body.heading, fallback: d.body.heading.color, alignObj: d.body.heading };
    return null;
  }
  E.fieldStyle = fieldStyle;
  function selectField(key) {
    E.selField = key;
    E.sel = [];
    EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); EI.updateHint();
  }
  function applyFieldMove(key, dx, dy) {
    var d = E.p.design;
    if (key.indexOf('cover.') === 0) { var st = d.cover[key.slice(6)]; st.x = Math.round(st.x + dx); st.y = Math.round(st.y + dy); }
    else if (key === 'section') { d.section.x = Math.round(d.section.x + dx); d.section.y = Math.round(d.section.y + dy); }
    else if (key === 'pagenum') { d.pageNumber.right = Math.round(d.pageNumber.right - dx); d.pageNumber.bottom = Math.round(d.pageNumber.bottom - dy); }
  }
  function startFieldDrag(e, key, dom) {
    var start = EI.slidePoint(e), moved = false, movable = key !== 'heading';
    function mv(ev) {
      var p = EI.slidePoint(ev), dx = p.x - start.x, dy = p.y - start.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 4 / E.scale) return;
      if (!movable) return;
      moved = true;
      dom.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      EI.drawOverlay();
    }
    function up(ev) {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      if (moved) {
        var p = EI.slidePoint(ev);
        applyFieldMove(key, p.x - start.x, p.y - start.y);
        E.commit();
      } else if (key !== 'pagenum') startFieldEdit(key, ev);
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }
  function fieldTarget(dom, key) { return key === 'section' ? dom.querySelector('.t') : dom; }
  function startFieldEdit(key, ev) {
    var dom = fieldDom(key);
    if (!dom || key === 'pagenum') return;
    var t = fieldTarget(dom, key);
    E.fieldOriginal = fieldText(key);
    t.classList.remove('sa-ph');
    t.textContent = E.fieldOriginal;
    t.setAttribute('contenteditable', 'plaintext-only');
    if (t.contentEditable !== 'plaintext-only') t.setAttribute('contenteditable', 'true');
    t.spellcheck = false;
    E.editField = key;
    t.focus();
    var sel = window.getSelection(), r = null;
    if (ev && ev.clientX != null && document.caretRangeFromPoint) r = document.caretRangeFromPoint(ev.clientX, ev.clientY);
    if (!r || !t.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(t); r.collapse(false); }
    sel.removeAllRanges(); sel.addRange(r);
    t.addEventListener('keydown', onFieldKey);
    t.addEventListener('blur', onFieldBlur);
    t.addEventListener('input', onFieldInput);
    EI.drawOverlay(); EI.renderProps(); EI.updateHint();
  }
  E.startFieldEdit = startFieldEdit;
  function onFieldKey(e) {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); commitFieldEdit(true); return; }
    if (e.key === 'Enter' && e.shiftKey && MULTI_FIELDS[E.editField]) {
      // 改行を入れる（改行だけの行も残るように、文字としての改行を入れる）
      e.preventDefault();
      document.execCommand('insertText', false, '\n');
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); commitFieldEdit(); }
  }
  function onFieldInput() { E.markDirty(); EI.drawOverlay(); }
  function onFieldBlur() { setTimeout(function () { if (E.editField) commitFieldEdit(); }, 0); }
  function commitFieldEdit(cancel) {
    if (!E.editField) return;
    var key = E.editField, dom = fieldDom(key);
    var t = dom ? fieldTarget(dom, key) : null;
    var text = E.fieldOriginal;
    if (t) {
      t.removeEventListener('keydown', onFieldKey);
      t.removeEventListener('blur', onFieldBlur);
      t.removeEventListener('input', onFieldInput);
      if (!cancel) text = t.innerText.replace(/\u00a0/g, ' ');
    }
    E.editField = null;
    text = MULTI_FIELDS[key] ? text.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '') : text.replace(/[\r\n]+/g, ' ').trim();
    setFieldText(key, text);
    E.commit();
  }
  E.commitFieldEdit = commitFieldEdit;
  // 書き換えの途中の文字を、書き換えを続けたままデータに入れる（保存のとき）
  function syncFieldEdit() {
    if (!E.editField) return;
    var key = E.editField, dom = fieldDom(key), t = dom ? fieldTarget(dom, key) : null;
    if (!t || !t.isContentEditable) return;
    var text = t.innerText.replace(/\u00a0/g, ' ');
    text = MULTI_FIELDS[key] ? text.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '') : text.replace(/[\r\n]+/g, ' ').trim();
    setFieldText(key, text);
  }

  function snapTargets(exclude) {
    var xs = [0, SA.W / 2, SA.W], ys = [0, SA.H / 2, SA.H];
    var a = SA.bodyArea(E.p.design, slide().type);
    xs.push(a.x + 20, a.x + a.w - 20, a.x + a.w / 2); ys.push(a.y + 16, a.y + a.h / 2);
    slide().elements.forEach(function (el) {
      if (exclude.indexOf(el.id) >= 0) return;
      xs.push(el.x, el.x + el.w / 2, el.x + el.w); ys.push(el.y, el.y + el.h / 2, el.y + el.h);
    });
    return { xs: xs, ys: ys };
  }
  function snap(val, cands, size, th) {
    // val は左端、size は幅：左・中央・右のいずれかが候補に近ければ寄せる
    var best = null;
    [0, size / 2, size].forEach(function (off) {
      cands.forEach(function (c) {
        var d = c - (val + off);
        if (Math.abs(d) <= th && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, line: c };
      });
    });
    return best;
  }

  function startMove(e, editId) {
    var start = EI.slidePoint(e), els = selEls();
    var orig = els.map(function (el) { return { el: el, x: el.x, y: el.y }; });
    var moved = false;
    var bb = bbox(els);
    var targets = snapTargets(E.sel);
    function mv(ev) {
      var p = EI.slidePoint(ev);
      var dx = p.x - start.x, dy = p.y - start.y;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 3 / E.scale) return;
      moved = true;
      var guides = [];
      if (!ev.altKey) {
        var th = 7 / E.scale;
        var sx = snap(bb.x + dx, targets.xs, bb.w, th), sy = snap(bb.y + dy, targets.ys, bb.h, th);
        if (sx) { dx += sx.d; guides.push({ x: sx.line }); }
        if (sy) { dy += sy.d; guides.push({ y: sy.line }); }
      }
      orig.forEach(function (o) {
        o.el.x = Math.round(o.x + dx); o.el.y = Math.round(o.y + dy);
        var d = $('canvasBox').querySelector('.sa-el[data-id="' + o.el.id + '"]');
        if (d) { d.style.left = o.el.x + 'px'; d.style.top = o.el.y + 'px'; }
      });
      EI.drawOverlay(guides);
    }
    function up(ev) {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      EI.drawOverlay();
      if (moved) { E.commit(); return; }
      if (editId) {
        var el = elById(editId);
        if (!el || ['text', 'table', 'shape'].indexOf(el.type) < 0 || (el.type === 'shape' && el.blank && !el.html) || SA.isLine(el)) return;
        if (el.type === 'table') {
          var td = null;
          document.elementsFromPoint(ev.clientX, ev.clientY).some(function (n) { td = n.closest && n.closest('#canvasBox td'); return !!td; });
          E.startEdit(editId, ev, { r: td ? +td.getAttribute('data-r') : 0, c: td ? +td.getAttribute('data-c') : 0 });
        } else E.startEdit(editId, ev);
      }
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }

  function bbox(els) {
    var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    els.forEach(function (el) { x1 = Math.min(x1, el.x); y1 = Math.min(y1, el.y); x2 = Math.max(x2, el.x + el.w); y2 = Math.max(y2, el.y + el.h); });
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }

  /* 線・矢印：角度をそろえる（Shiftで45度ずつ。そうでなければ水平・垂直の近くで吸い付く） */
  function constrainPoint(a, p, shift) {
    var dx = p.x - a.x, dy = p.y - a.y, len = Math.sqrt(dx * dx + dy * dy);
    if (!len) return p;
    var ang = Math.atan2(dy, dx), step = shift ? Math.PI / 4 : Math.PI / 2;
    var near = Math.round(ang / step) * step;
    if (shift || Math.abs(ang - near) < 3 * Math.PI / 180) return { x: a.x + Math.cos(near) * len, y: a.y + Math.sin(near) * len };
    return p;
  }
  function startEndpointDrag(e, el, i) {
    e.preventDefault(); e.stopPropagation();
    var ends = SA.lineEnds(el);
    function mv(ev) {
      ends[i] = constrainPoint(ends[1 - i], EI.slidePoint(ev), ev.shiftKey);
      SA.normalizeLine(el, ends[0], ends[1]);
      var d = $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"]');
      if (d) d.replaceWith(SA.render.renderElement(E.p, el, E.ctx, { mode: 'edit', project: E.p, assetBase: E.assetBase }));
      EI.drawOverlay();
    }
    function up() {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      E.commit();
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }

  /* 線・矢印を、始点と終点をクリックして描く */
  E.startDrawLine = function (kind) {
    EI.exitEdit();
    E.sel = []; E.selField = null;
    E.drawMode = { kind: kind, a: null, b: null };
    $('canvasBox').classList.add('drawing');
    EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar();
    $('editHint').textContent = (kind === 'arrow' ? '矢印' : '線') + '：始点をクリックし、終点までドラッグするか、終点をもう一度クリックしてください（Shiftで45度ずつ／Escでやめる）';
  };
  function endDrawMode() {
    var dm = E.drawMode;
    if (dm && dm.mv) window.removeEventListener('pointermove', dm.mv);
    E.drawMode = null;
    $('canvasBox').classList.remove('drawing');
    var pv = $('overlay') && $('overlay').querySelector('.drawpv');
    if (pv) pv.remove();
    EI.updateHint();
  }
  E.cancelDraw = endDrawMode;
  function drawPreview() {
    var dm = E.drawMode, ov = $('overlay');
    if (!dm || !dm.a || !ov) return;
    var old = ov.querySelector('.drawpv'); if (old) old.remove();
    var b = dm.b || dm.a, s = E.scale, ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'linesel drawpv'); svg.setAttribute('width', SA.W * s); svg.setAttribute('height', SA.H * s);
    var ln = document.createElementNS(ns, 'line');
    ln.setAttribute('x1', dm.a.x * s); ln.setAttribute('y1', dm.a.y * s); ln.setAttribute('x2', b.x * s); ln.setAttribute('y2', b.y * s);
    ln.setAttribute('stroke', E.p.design.colors.main); ln.setAttribute('stroke-width', Math.max(1.5, 3 * s));
    svg.appendChild(ln);
    var dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', dm.a.x * s); dot.setAttribute('cy', dm.a.y * s); dot.setAttribute('r', 4); dot.setAttribute('fill', '#1a73e8');
    svg.appendChild(dot);
    ov.appendChild(svg);
  }
  function drawDown(e) {
    var dm = E.drawMode, p = EI.slidePoint(e);
    e.preventDefault();
    if (!dm.a) {
      dm.a = p; dm.b = p;
      dm.mv = function (ev) { dm.b = constrainPoint(dm.a, EI.slidePoint(ev), ev.shiftKey); drawPreview(); };
      window.addEventListener('pointermove', dm.mv);
      var up = function (ev) {
        window.removeEventListener('pointerup', up);
        var q = constrainPoint(dm.a, EI.slidePoint(ev), ev.shiftKey);
        if (Math.abs(q.x - dm.a.x) + Math.abs(q.y - dm.a.y) > 8 / E.scale) { dm.b = q; finishDraw(); }
        else $('editHint').textContent = '終点をクリックしてください（Shiftで45度ずつ／Escでやめる）';
      };
      window.addEventListener('pointerup', up);
      drawPreview();
      return;
    }
    dm.b = constrainPoint(dm.a, p, e.shiftKey);
    if (Math.abs(dm.b.x - dm.a.x) + Math.abs(dm.b.y - dm.a.y) < 4 / E.scale) return;
    finishDraw();
  }
  function finishDraw() {
    var dm = E.drawMode;
    if (!dm || !dm.a || !dm.b) return;
    var el = SA.newElement('shape', { shape: dm.kind });
    el.style.stroke = E.p.design.colors.main;
    el.style.strokeW = 4;
    SA.normalizeLine(el, dm.a, dm.b);
    endDrawMode();
    slide().elements.push(el);
    E.sel = [el.id];
    E.commit();
  }

  /* 回転 */
  function startRotate(e, el) {
    e.preventDefault(); e.stopPropagation();
    var c = { x: el.x + el.w / 2, y: el.y + el.h / 2 };
    var d = $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"]');
    function mv(ev) {
      var p = EI.slidePoint(ev);
      var a = Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI + 90;
      if (ev.shiftKey) a = Math.round(a / 15) * 15;
      else { var near = Math.round(a / 90) * 90; if (Math.abs(a - near) < 4) a = near; }
      a = ((Math.round(a) % 360) + 360) % 360;
      if (a > 180) a -= 360;
      el.rot = a;
      if (d) d.style.transform = a ? 'rotate(' + a + 'deg)' : '';
      EI.drawOverlay();
      $('editHint').textContent = '回転：' + a + '°（Shiftを押しながらだと15度ずつ）';
    }
    function up() {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      if (!el.rot) delete el.rot;
      E.commit();
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }

  /* 回転している要素の大きさを変える（反対側の角や辺は動かさない） */
  function startResizeRotated(e, el, k) {
    var start = EI.slidePoint(e), o = { x: el.x, y: el.y, w: el.w, h: el.h };
    var th = el.rot * Math.PI / 180, cos = Math.cos(th), sin = Math.sin(th);
    var c0 = { x: o.x + o.w / 2, y: o.y + o.h / 2 };
    var sx = k.indexOf('e') >= 0 ? 1 : k.indexOf('w') >= 0 ? -1 : 0;
    var sy = k.indexOf('s') >= 0 ? 1 : k.indexOf('n') >= 0 ? -1 : 0;
    var keepRatio = lockedRatio(el);
    function mv(ev) {
      var p = EI.slidePoint(ev), dx = p.x - start.x, dy = p.y - start.y;
      var ldx = dx * cos + dy * sin, ldy = -dx * sin + dy * cos;
      var w = sx ? o.w + sx * ldx : o.w, hh = sy ? o.h + sy * ldy : o.h;
      if ((keepRatio !== ev.shiftKey) && sx && sy) { var r = o.w / o.h; if (Math.abs(w / o.w) > Math.abs(hh / o.h)) hh = w / r; else w = hh * r; }
      w = Math.max(10, w); hh = Math.max(10, hh);
      var ncx = -sx * o.w / 2 + sx * w / 2, ncy = -sy * o.h / 2 + sy * hh / 2;
      var cx = c0.x + ncx * cos - ncy * sin, cy = c0.y + ncx * sin + ncy * cos;
      el.w = Math.round(w); el.h = Math.round(hh);
      el.x = Math.round(cx - el.w / 2); el.y = Math.round(cy - el.h / 2);
      var d = $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"]');
      if (d) {
        if (el.type === 'shape') d.replaceWith(SA.render.renderElement(E.p, el, E.ctx, { mode: 'edit', project: E.p, assetBase: E.assetBase }));
        else { d.style.left = el.x + 'px'; d.style.top = el.y + 'px'; d.style.width = el.w + 'px'; d.style.height = el.h + 'px'; }
      }
      EI.drawOverlay();
    }
    function up() {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      E.commit();
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }

  // 縦横比を固定する要素（画像・動画は「縦横比を固定する」のチェック、YouTubeはいつも）
  function lockedRatio(el) {
    if (el.type === 'image' || el.type === 'video') return el.lockRatio !== false;
    return el.type === 'youtube';
  }
  function startResize(e, el, k) {
    e.preventDefault(); e.stopPropagation();
    if (el.rot && SA.canRotate(el)) { startResizeRotated(e, el, k); return; }
    var start = EI.slidePoint(e), o = { x: el.x, y: el.y, w: el.w, h: el.h };
    var keepRatio = lockedRatio(el);
    var targets = snapTargets([el.id]);
    function mv(ev) {
      var p = EI.slidePoint(ev), dx = p.x - start.x, dy = p.y - start.y;
      var x = o.x, y = o.y, w = o.w, hh = o.h;
      if (k.indexOf('e') >= 0) w = o.w + dx;
      if (k.indexOf('s') >= 0) hh = o.h + dy;
      if (k.indexOf('w') >= 0) { w = o.w - dx; x = o.x + dx; }
      if (k.indexOf('n') >= 0) { hh = o.h - dy; y = o.y + dy; }
      var ratio = keepRatio !== ev.shiftKey;
      if (ratio && k.length === 2) {
        var r = o.w / o.h;
        if (Math.abs(w / o.w) > Math.abs(hh / o.h)) hh = w / r; else w = hh * r;
        if (k.indexOf('w') >= 0) x = o.x + o.w - w;
        if (k.indexOf('n') >= 0) y = o.y + o.h - hh;
      } else if (keepRatio && !ev.shiftKey && k.length === 1) {
        // 縦横比を固定しているときは、辺のつまみでも縦横いっしょに大きさを変える
        var r1 = o.w / o.h;
        if (k === 'e' || k === 'w') { hh = w / r1; y = o.y + (o.h - hh) / 2; }
        else { w = hh * r1; x = o.x + (o.w - w) / 2; }
      }
      var guides = [];
      if (!ev.altKey && !(ratio && k.length === 2)) {
        var th = 7 / E.scale;
        if (k.indexOf('e') >= 0) { var se = snap(x + w, targets.xs, 0, th); if (se) { w += se.d; guides.push({ x: se.line }); } }
        if (k.indexOf('s') >= 0) { var ss = snap(y + hh, targets.ys, 0, th); if (ss) { hh += ss.d; guides.push({ y: ss.line }); } }
      }
      el.x = Math.round(x); el.y = Math.round(y);
      el.w = Math.max(10, Math.round(w)); el.h = Math.max(10, Math.round(hh));
      var d = $('canvasBox').querySelector('.sa-el[data-id="' + el.id + '"]');
      if (d) {
        if (el.type === 'shape') { var nd = SA.render.renderElement(E.p, el, E.ctx, { mode: 'edit', project: E.p, assetBase: E.assetBase }); d.replaceWith(nd); }
        else { d.style.left = el.x + 'px'; d.style.top = el.y + 'px'; d.style.width = el.w + 'px'; d.style.height = el.h + 'px'; }
      }
      EI.drawOverlay(guides);
    }
    function up() {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      E.commit();
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }

  function startMarquee(e) {
    var start = EI.slidePoint(e);
    var m = null, moved = false;
    function mv(ev) {
      var p = EI.slidePoint(ev);
      if (!moved && Math.abs(p.x - start.x) + Math.abs(p.y - start.y) < 4 / E.scale) return;
      moved = true;
      if (!m) { m = h('div', { class: 'marquee' }); $('overlay').appendChild(m); }
      var x = Math.min(p.x, start.x), y = Math.min(p.y, start.y), w = Math.abs(p.x - start.x), hh = Math.abs(p.y - start.y);
      m.style.left = x * E.scale + 'px'; m.style.top = y * E.scale + 'px'; m.style.width = w * E.scale + 'px'; m.style.height = hh * E.scale + 'px';
      E.sel = slide().elements.filter(function (el) { return el.x < x + w && el.x + el.w > x && el.y < y + hh && el.y + el.h > y; }).map(function (el) { return el.id; });
      EI.drawOverlay();
      $('overlay').appendChild(m);
    }
    function up() {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      if (m) m.remove();
      EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); EI.updateHint();
    }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  }

  /* ほかのファイルから使うもの */
  EI.MULTI_FIELDS = MULTI_FIELDS;
  EI.FIELD_NAMES = FIELD_NAMES;
  EI.fieldDom = fieldDom;
  EI.fieldText = fieldText;
  EI.setFieldText = setFieldText;
  EI.fieldStyle = fieldStyle;
  EI.selectField = selectField;
  EI.applyFieldMove = applyFieldMove;
  EI.startFieldDrag = startFieldDrag;
  EI.fieldTarget = fieldTarget;
  EI.startFieldEdit = startFieldEdit;
  EI.commitFieldEdit = commitFieldEdit;
  EI.syncFieldEdit = syncFieldEdit;
  EI.startMove = startMove;
  EI.bbox = bbox;
  EI.startEndpointDrag = startEndpointDrag;
  EI.endDrawMode = endDrawMode;
  EI.drawDown = drawDown;
  EI.startRotate = startRotate;
  EI.startResize = startResize;
  EI.startMarquee = startMarquee;
})();
