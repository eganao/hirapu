/* ひらぷ：編集画面（7）マウス・キーボードの操作の登録（最後に読み込む） */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var E = SA.editor, EI = E.internal;
  var $ = EI.$, slide = EI.slide, elById = EI.elById, selEls = EI.selEls;

  /* =========================================================
     イベントの登録
     ========================================================= */
  E.init = function () {
    var box = $('canvasBox'), wrap = $('canvasWrap');
    box.addEventListener('pointerdown', EI.onCanvasDown);
    // 枠の線の上では、動かす形のカーソルにする（枠の中の文字の上は、文字を書く形）
    // 枠の線の上では、動かす形のカーソルにして、枠の線を濃く見せる（クリックで枠全体を選べることがわかるように）
    var edgeOn = null;
    function setEdgeOn(d) {
      if (edgeOn === d) return;
      if (edgeOn) edgeOn.classList.remove('edge-on');
      edgeOn = d;
      if (d) d.classList.add('edge-on');
      box.classList.toggle('edge-hover', !!d);
    }
    // 文字の枠の、文字のない所（行の終わりより右・文の下の空き）の上でも、動かす形のカーソルにする（文字の上は、文字を選ぶ形）
    var blankOn = false;
    function setBlankOn(v) { if (blankOn !== v) { blankOn = v; box.classList.toggle('blank-hover', v); } }
    box.addEventListener('pointermove', function (e) {
      if (e.buttons || E.drawMode || !E.p) return;
      var t = EI.edgeTarget(e);
      setEdgeOn(t ? box.querySelector('.sa-el[data-id="' + t.id + '"]') : null);
      var bh = false;
      if (!t) {
        var hit = EI.hitTestAny(e), el = hit.el && elById(hit.el);
        if (el && el.type === 'text' && E.editing !== el.id) bh = !EI.pointOnText(e, box.querySelector('.sa-el[data-id="' + el.id + '"]'));
      }
      setBlankOn(bh);
    });
    box.addEventListener('pointerleave', function () { setEdgeOn(null); setBlankOn(false); });
    box.addEventListener('pointerdown', function () { setEdgeOn(null); });
    wrap.addEventListener('pointerdown', function (e) {
      if (e.target === wrap && E.drawMode) { EI.endDrawMode(); return; }
      if (e.target === wrap) { if (E.editField) EI.commitFieldEdit(); EI.exitEdit(); E.sel = []; E.selField = null; EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); EI.updateHint(); E.area = 'canvas'; }
    });
    box.addEventListener('dblclick', function (e) {
      var d = e.target.closest('.sa-el');
      if (!d) {
        var fd = e.target.closest('[data-field]');
        if (fd && !E.editField && fd.getAttribute('data-field') !== 'pagenum') EI.startFieldEdit(fd.getAttribute('data-field'), e);
        return;
      }
      var id = d.getAttribute('data-id'), el = elById(id);
      if (!el) return;
      if (E.editing === id) return;
      if (el.type === 'table') {
        var td = e.target.closest('td');
        var r = td ? +td.getAttribute('data-r') : 0, c = td ? +td.getAttribute('data-c') : 0;
        E.startEdit(id, e, { r: r, c: c });
      } else if (el.type === 'image') { E.replaceTarget = el; $('imgReplace').value = ''; $('imgReplace').click(); }
      else if (el.type === 'youtube') { /* 設定パネルで変更 */ }
      else E.startEdit(id, e);
    });
    box.addEventListener('contextmenu', function (e) {
      if (E.editing) { EI.editContextMenu(e); return; }
      var d = e.target.closest('.sa-el');
      if (!d) return;
      e.preventDefault();
      var id = d.getAttribute('data-id');
      if (E.sel.indexOf(id) < 0) { E.sel = [id]; EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); }
      UI.menu(e.clientX, e.clientY, [
        { label: 'コピー', onClick: E.copySelected },
        { label: '複製', onClick: E.duplicateSelected },
        { label: '最前面へ', onClick: function () { E.order('front'); } },
        { label: '最背面へ', onClick: function () { E.order('back'); } },
        '-',
        { label: '削除', onClick: E.deleteSelected }
      ]);
    });
    // 画像・動画のドラッグ＆ドロップ
    wrap.addEventListener('dragover', function (e) { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    wrap.addEventListener('drop', function (e) {
      if (!e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      EI.exitEdit();
      E.addImages(e.dataTransfer.files, EI.slidePoint(e));
    });
    $('imgFile').addEventListener('change', function () { E.addImages(this.files); });
    $('imgReplace').addEventListener('change', function () {
      var t = E.replaceTarget;
      if (!t) return;
      E.addImages(this.files, null, t);
    });

    // 上のボタン
    $('tbHome').addEventListener('click', E.close);
    $('tbUndo').addEventListener('click', E.undo);
    $('tbRedo').addEventListener('click', E.redo);
    document.querySelectorAll('[data-ins]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        var k = b.getAttribute('data-ins');
        if (k === 'shape') {
          var r = b.getBoundingClientRect();
          UI.menu(r.left, r.bottom + 4, [
            { label: '四角', onClick: function () { E.insert('shape', 'rect'); } },
            { label: '角丸四角', onClick: function () { E.insert('shape', 'round'); } },
            { label: '楕円', onClick: function () { E.insert('shape', 'ellipse'); } },
            { label: '太い矢印', onClick: function () { E.insert('shape', 'barrow'); } },
            '-',
            { label: '線（始点と終点をクリック）', onClick: function () { E.insert('shape', 'line'); } },
            { label: '矢印（始点と終点をクリック）', onClick: function () { E.insert('shape', 'arrow'); } }
          ]);
          e.stopPropagation();
          return;
        }
        E.insert(k);
      });
    });
    document.querySelectorAll('[data-add]').forEach(function (b) { b.addEventListener('click', function () { E.addSlide(b.getAttribute('data-add')); }); });
    $('tbDesign').addEventListener('click', function () { EI.exitEdit(); SA.dialogs.design(); });
    $('tbBullets').addEventListener('click', function () { EI.exitEdit(); SA.dialogs.bullets(); });
    $('tbAnim').addEventListener('click', function () { EI.exitEdit(); SA.dialogs.anim(); });
    $('tbPdf').addEventListener('click', function () { EI.exitEdit(); SA.dialogs.pdf(); });
    $('tbExport').addEventListener('click', function () { EI.exitEdit(); SA.exporter.exportHtml(); });
    $('tbPptx').addEventListener('click', function () { EI.exitEdit(); SA.pptxExport.dialog(); });
    $('tbFolder').addEventListener('click', function () { SA.api.openFolder(E.name).catch(function (e) { UI.toast(e.message); }); });
    $('tbHelp2').addEventListener('click', function () { SA.dialogs.help(); });
    $('tbPlayHere').addEventListener('click', function () { E.play(E.cur); });
    $('tbLive').addEventListener('click', function () { EI.exitEdit(); SA.live.open(); });
    $('tbPlayTop').addEventListener('click', function () { E.play(0); });

    // キーボード
    document.addEventListener('keydown', function (e) {
      if ($('editor').classList.contains('hidden') || document.querySelector('.sa-present') || document.querySelector('.modal-bg')) return;
      var t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      var ctrl = e.ctrlKey || e.metaKey;
      if (e.key === 'F5') { e.preventDefault(); E.play(e.shiftKey ? E.cur : 0); return; }
      if (ctrl && (e.key === 's' || e.key === 'S')) { e.preventDefault(); E.markDirty(); E.saveNow(); return; }
      if (typing) return;
      if (E.drawMode) { if (e.key === 'Escape') { e.preventDefault(); EI.endDrawMode(); } return; }
      if (ctrl && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); E.undo(); return; }
      if (ctrl && (e.key === 'y' || e.key === 'Y' || ((e.key === 'z' || e.key === 'Z') && e.shiftKey))) { e.preventDefault(); E.redo(); return; }
      if (E.area === 'list') {
        // スライドの間を選んでいるとき：Delete では何も消さない（どのスライドも選んでいないので）。Esc でやめる
        if (E.insAt != null && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); return; }
        if (E.insAt != null && e.key === 'Escape') { e.preventDefault(); EI.setIns(null); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (EI.multiSel()) E.deleteSlides(EI.slideSelIdx()); else E.deleteSlide(E.cur); return; }
        if (ctrl && (e.key === 'a' || e.key === 'A')) { e.preventDefault(); E.slideSel = E.p.slides.map(function (x) { return x.id; }); EI.markSlideSel(); return; }
        if (e.key === 'Escape' && EI.multiSel()) { e.preventDefault(); EI.clearSlideSel(); return; }
        if (e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); EI.selectRange(Math.max(0, Math.min(E.p.slides.length - 1, E.cur + (e.key === 'ArrowDown' ? 1 : -1)))); return; }
        if (ctrl && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); E.duplicateSlide(E.cur); return; }
        if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); E.go(Math.min(E.p.slides.length - 1, E.cur + 1)); return; }
        if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); E.go(Math.max(0, E.cur - 1)); return; }
        if (e.key === 'Enter') { e.preventDefault(); E.addSlide('body'); return; }
      }
      if (E.selField) {
        if (/^Arrow/.test(e.key)) {
          e.preventDefault();
          var stp = e.shiftKey ? 10 : 1;
          EI.applyFieldMove(E.selField, e.key === 'ArrowLeft' ? -stp : e.key === 'ArrowRight' ? stp : 0, e.key === 'ArrowUp' ? -stp : e.key === 'ArrowDown' ? stp : 0);
          clearTimeout(E.nudgeT);
          EI.renderCanvas();
          E.markDirty();
          E.nudgeT = setTimeout(function () { E.commit({ noCanvas: true }); }, 400);
          return;
        }
        if ((e.key === 'Enter' || e.key === 'F2') && E.selField !== 'pagenum') { e.preventDefault(); EI.startFieldEdit(E.selField); return; }
        if (e.key === 'Escape') { E.selField = null; EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); EI.updateHint(); return; }
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return; }
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && EI.cellSelEl()) { e.preventDefault(); EI.cellsCommand('clear'); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { if (E.sel.length) { e.preventDefault(); E.deleteSelected(); } return; }
      if (ctrl && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); E.duplicateSelected(); return; }
      if (ctrl && (e.key === 'a' || e.key === 'A')) { e.preventDefault(); E.sel = slide().elements.map(function (x) { return x.id; }); EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); return; }
      if ((e.key === 'Escape' || e.key === 'Enter') && E.cropId) { e.preventDefault(); E.endCrop(); return; }
      if (e.key === 'F2' || e.key === 'Enter') {
        var one = selEls()[0];
        var g0 = EI.cellSelEl() === one ? EI.cellRange() : null;
        if (one && E.sel.length === 1 && (one.type === 'text' || one.type === 'shape' || one.type === 'table')) { e.preventDefault(); E.startEdit(one.id, null, one.type === 'table' ? { r: g0 ? g0.r0 : 0, c: g0 ? g0.c0 : 0 } : null); }
        return;
      }
      if (e.key === 'Escape' && E.cellSel) { E.cellSel = null; EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); EI.updateHint(); return; }
      if (e.key === 'Escape') { E.sel = []; EI.drawOverlay(); EI.renderProps(); EI.renderFmtbar(); EI.updateHint(); return; }
      if (E.sel.length && /^Arrow/.test(e.key)) {
        e.preventDefault();
        var st = e.shiftKey ? 10 : 1;
        E.nudge(e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0);
        return;
      }
      if (!E.sel.length && (e.key === 'PageDown' || e.key === 'ArrowDown')) { e.preventDefault(); E.go(Math.min(E.p.slides.length - 1, E.cur + 1)); }
      if (!E.sel.length && (e.key === 'PageUp' || e.key === 'ArrowUp')) { e.preventDefault(); E.go(Math.max(0, E.cur - 1)); }
    });
    // コピー・貼り付け（スライド・要素・画像・文字）
    function slideClipOk(e) {
      if ($('editor').classList.contains('hidden') || E.editing || E.editField || document.querySelector('.modal-bg')) return false;
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return false;
      return E.area === 'list' && E.insAt == null;
    }
    document.addEventListener('copy', function (e) {
      if (slideClipOk(e)) { e.preventDefault(); if (E.copySlides(false)) e.clipboardData.setData('text/plain', EI.SLIDE_MARK); return; }
    });
    document.addEventListener('cut', function (e) {
      if (slideClipOk(e)) { e.preventDefault(); if (E.copySlides(true)) e.clipboardData.setData('text/plain', EI.SLIDE_MARK); }
    });
    document.addEventListener('copy', function (e) {
      if ($('editor').classList.contains('hidden') || E.editing) return;
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (E.area === 'list' && E.insAt == null) return;   // 一覧ではスライドをコピーする（上）
      if (!E.sel.length) return;
      E.copySelected();
      e.clipboardData.setData('text/plain', EI.CLIP_MARK);
      e.preventDefault();
    });
    document.addEventListener('paste', function (e) {
      if ($('editor').classList.contains('hidden') || E.editing || document.querySelector('.modal-bg')) return;
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      var dt = e.clipboardData;
      // スライドをまるごとコピー（切り取り）したもの：スライドとして貼り付ける
      if (dt && (dt.getData('text/plain') || '') === EI.SLIDE_MARK) { e.preventDefault(); if (E.editField) EI.commitFieldEdit(); E.selField = null; E.pasteSlides(); return; }
      // 見出し・表紙・中表紙の欄を選んでいる（または書き換えている）ときは、その欄に文字を貼り付ける
      if ((E.editField || (E.selField && E.selField !== 'pagenum')) && dt) {
        var ft = (dt.getData('text/plain') || '').replace(/\r\n?/g, '\n');
        if (ft === EI.CLIP_MARK) return;
        e.preventDefault();
        if (!ft) return;
        var key = E.editField || E.selField;
        ft = EI.MULTI_FIELDS[key] ? ft.replace(/^\n+|\n+$/g, '') : ft.replace(/\s*\n\s*/g, ' ').trim();
        if (!E.editField) {
          // 選んでいるだけのとき：書き換えを始めて、今の文字の後ろ（空なら、そのまま）に入れる
          EI.startFieldEdit(key);
          var ftg = EI.fieldDom(key) && EI.fieldTarget(EI.fieldDom(key), key);
          if (ftg) { var rr = document.createRange(); rr.selectNodeContents(ftg); rr.collapse(false); var ss = window.getSelection(); ss.removeAllRanges(); ss.addRange(rr); }
        }
        document.execCommand('insertText', false, ft);
        return;
      }
      var files = [];
      Array.prototype.forEach.call(dt.items || [], function (it) { if (it.kind === 'file' && (it.type.indexOf('image') === 0 || it.type.indexOf('video') === 0)) files.push(it.getAsFile()); });
      var text = dt.getData('text/plain') || '';
      if (text === EI.CLIP_MARK || (!text && !files.length && E.clip)) { e.preventDefault(); E.pasteClip(); return; }
      var rich = dt.getData('text/html') || '';
      function plainBox() {
        var a = SA.bodyArea(E.p.design, slide().type);
        var lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
        var html = lines.map(function (l) { return '<p class="lv0">' + (SA.esc(l.replace(/\t/g, '　')) || '<br>') + '</p>'; }).join('');
        var el = SA.newElement('text', { x: a.x + 30, y: a.y + 20, w: a.w - 60, h: Math.min(a.h - 40, 60 + 48 * lines.length), html: html });
        E.addElement(el);
        return el;
      }
      // 表（Excel・Word・PowerPoint・ウェブ）や、Office のテキストボックス：表・テキストボックスとして貼り付ける
      if (rich && (/<table[\s>]/i.test(rich) || (EI.paste.isOffice(rich) && text.trim()))) {
        e.preventDefault();
        var p0 = E.p, sid0 = slide().id;
        var other = function () { if (!EI.backToSlide(p0, sid0)) return; if (files.length) E.addImages(files); else if (text) plainBox(); };
        E.pasteRich(rich, text, files).then(function (ok) { if (!ok) other(); }).catch(other);
        return;
      }
      // 文字と画像がいっしょに入っているとき（PowerPoint のテキストボックスなど）：文字を優先する（画像に切り替えられる）
      if (files.length && text.trim() && !/<img\b/i.test(rich)) {
        e.preventDefault();
        EI.offerImageInstead(plainBox(), files, 'テキストボックスとして貼り付けました');
        return;
      }
      if (files.length) { e.preventDefault(); E.addImages(files); return; }
      if (text) { e.preventDefault(); plainBox(); }
    });
    document.querySelector('.slides .list').addEventListener('pointerdown', function () { E.area = 'list'; });
    // 編集の画面・右のパネルをクリックしたら、スライドの間の選択はやめる
    document.addEventListener('pointerdown', function (e) { if (E.insAt != null && e.target.closest && e.target.closest('#canvasBox, .canvas-wrap, #props, #fmtbar')) EI.setIns(null); }, true);
    initSlideMarquee();
  };

  /* ---------- スライド一覧：何もない所（番号の列・すきま・下の空き）からドラッグして、範囲に入ったスライドをまとめて選ぶ ----------
     ・スライドの絵の上からのドラッグは、これまでどおり並べ替え
     ・Ctrl（または Shift）を押しながらドラッグすると、今の選択に足す
     ・一覧の上下の端まで引っぱると、一覧が流れる */
  function initSlideMarquee() {
    var list = $('slideList');
    list.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || !E.p || !e.target.closest || e.target.closest('.frame')) return;
      e.preventDefault();   // 番号の列から引っぱっても、スライドの並べ替え（ドラッグ）にならないように
      E.area = 'list';
      if (E.editing) EI.exitEdit();
      var add = e.ctrlKey || e.metaKey || e.shiftKey;
      var base = add ? ((E.slideSel && E.slideSel.length) ? E.slideSel.slice() : [E.p.slides[E.cur].id]) : [];
      var lr0 = list.getBoundingClientRect();
      var sx = e.clientX - lr0.left + list.scrollLeft, sy = e.clientY - lr0.top + list.scrollTop;
      var box = null, moved = false, lastX = e.clientX, lastY = e.clientY, timer = null, lastHit = null;
      function update() {
        var lr = list.getBoundingClientRect();
        var cx = Math.max(0, Math.min(list.scrollWidth, lastX - lr.left + list.scrollLeft));
        var cy = Math.max(0, Math.min(list.scrollHeight, lastY - lr.top + list.scrollTop));
        var x0 = Math.min(sx, cx), x1 = Math.max(sx, cx), y0 = Math.min(sy, cy), y1 = Math.max(sy, cy);
        if (!box) { box = h('div', { class: 'marquee' }); list.appendChild(box); }
        box.style.left = x0 + 'px'; box.style.top = y0 + 'px';
        box.style.width = Math.max(1, x1 - x0) + 'px'; box.style.height = Math.max(1, y1 - y0) + 'px';
        var ids = base.slice();
        list.querySelectorAll('.sthumb').forEach(function (t) {
          var r = t.getBoundingClientRect();
          var ty0 = r.top - lr.top + list.scrollTop, tx0 = r.left - lr.left + list.scrollLeft;
          if (ty0 + r.height > y0 && ty0 < y1 && tx0 + r.width > x0 && tx0 < x1) {
            var sl = E.p.slides[+t.getAttribute('data-i')];
            if (sl && ids.indexOf(sl.id) < 0) { ids.push(sl.id); lastHit = sl.id; }
          }
        });
        E.slideSel = ids;
        EI.markSlideSel(true);
      }
      function autoScroll() {
        var lr = list.getBoundingClientRect(), d = 0;
        if (lastY < lr.top + 24) d = -Math.ceil((lr.top + 24 - lastY) / 3);
        else if (lastY > lr.bottom - 24) d = Math.ceil((lastY - lr.bottom + 24) / 3);
        if (d) { var before = list.scrollTop; list.scrollTop += d; if (list.scrollTop !== before) update(); }
      }
      function move(ev) {
        lastX = ev.clientX; lastY = ev.clientY;
        if (!moved && Math.abs(lastX - e.clientX) + Math.abs(lastY - e.clientY) < 5) return;
        if (!moved && E.insAt != null) EI.setIns(null);
        moved = true;
        update();
        if (!timer) timer = setInterval(autoScroll, 30);
      }
      function up(ev) {
        document.removeEventListener('mousemove', move, true);
        document.removeEventListener('mouseup', up, true);
        if (timer) clearInterval(timer);
        if (box) box.remove();
        if (!moved) {
          // すき間（スライドとスライドのあいだ・いちばん下）をクリック：そこを「スライドを入れる位置」にする
          // （番号の上のクリックは、これまでどおりそのスライドへ）
          if (!add && !(ev.target.closest && ev.target.closest('.sthumb'))) {
            var thumbs = list.querySelectorAll('.sthumb'), at = thumbs.length;
            for (var k = 0; k < thumbs.length; k++) { var tr = thumbs[k].getBoundingClientRect(); if (ev.clientY < tr.top + tr.height / 2) { at = k; break; } }
            EI.setIns(at);
          }
          return;
        }
        // ドラッグのあとに来るクリックで、選択が消えないようにする
        var kill = function (ce) { ce.stopPropagation(); ce.preventDefault(); };
        list.addEventListener('click', kill, true);
        setTimeout(function () { list.removeEventListener('click', kill, true); }, 0);
        var idx = EI.slideSelIdx();
        if (!idx.length) { EI.markSlideSel(); return; }
        if (idx.length === 1) { E.go(idx[0]); return; }
        if (lastHit) E.slideAnchor = lastHit;
        if (idx.indexOf(E.cur) < 0) EI.goKeep(idx[0]); else EI.markSlideSel();
      }
      document.addEventListener('mousemove', move, true);
      document.addEventListener('mouseup', up, true);
    });
  }
})();
