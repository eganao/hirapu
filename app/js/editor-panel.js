/* ひらぷ：編集画面（6）書式バーと右側の設定パネル */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var E = SA.editor, EI = E.internal;
  var $ = EI.$, slide = EI.slide, selEls = EI.selEls;

  /* =========================================================
     書式バー
     ========================================================= */
  function renderFmtbar() {
    var bar = $('fmtbar');
    if (!E.p) return;
    bar.innerHTML = '';
    E._fmtBtns = null;
    if (E.selField && E.selField !== 'pagenum') { fieldFmtbar(bar, E.selField); return; }
    var targets = EI.textTargets();
    var on = targets.length > 0;
    function fb(label, title, fn, cls) {
      var b = h('button', { class: 'fb' + (cls ? ' ' + cls : ''), html: label });
      if (title) b.title = title;
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', fn);
      if (!on) b.disabled = true;
      bar.appendChild(b);
      return b;
    }
    var fontSel = UI.fontSelect(on ? (E.editing ? E.currentFontName() : targets[0].style.font) : '', function (v) { E.setFont(v); }, true);
    fontSel.style.width = '130px'; fontSel.disabled = !on;
    bar.appendChild(fontSel);
    E._fmtFont = fontSel;
    var size = h('input', { type: 'number', min: 6, max: 300, step: 1, style: { width: '62px' } });
    size.value = on ? E.currentFontSize() : '';
    size.disabled = !on;
    E._fmtSize = size;
    size.addEventListener('change', function () { var v = parseFloat(size.value); if (v) E.setFontSize(v); });
    size.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var v = parseFloat(size.value); if (v) E.setFontSize(v); } });
    bar.appendChild(size);
    fb('Ａ<small>+</small>', '', function () { E.bumpFontSize(2); }, 'fsup');
    fb('Ａ<small>-</small>', '', function () { E.bumpFontSize(-2); }, 'fsdown');
    bar.appendChild(h('span', { class: 'sep', style: { width: '1px', height: '20px', background: '#d9dde5', margin: '0 4px' } }));
    var bB = fb('<b>B</b>', '太字（Ctrl+B）', function () { E.exec('bold'); });
    var bI = fb('<i>I</i>', '斜体（Ctrl+I）', function () { E.exec('italic'); });
    var bU = fb('<u>U</u>', '下線（Ctrl+U）', function () { E.exec('underline'); });
    // 色
    var sws = colorSwatches(E.palette(), {
      pick: function (c) { E.exec('foreColor', c); }, current: E.lastColor, remember: function (c) { E.lastColor = c; },
      keepFocus: true, disabled: !on
    });
    bar.appendChild(sws);
    E._fmtBtns = { b: bB, i: bI, u: bU, sws: sws };
    fb('<span style="background:#FFF2CC;padding:0 3px">蛍光</span>', '蛍光ペン', function () { E.exec('hiliteColor', '#FFF2CC'); });
    fb('<span style="font-size:11px">消</span>', '蛍光ペンを消す', function () { E.exec('hiliteColor', 'transparent'); });
    bar.appendChild(h('span', { class: 'sep', style: { width: '1px', height: '20px', background: '#d9dde5', margin: '0 4px' } }));
    fb('⇤', '左揃え', function () { E.setAlign('left'); });
    fb('≡', '中央揃え', function () { E.setAlign('center'); });
    fb('⇥', '右揃え', function () { E.setAlign('right'); });
    bar.appendChild(h('span', { class: 'sep', style: { width: '1px', height: '20px', background: '#d9dde5', margin: '0 4px' } }));
    var lv = on ? E.currentLevel() : null;
    var lvSel = UI.select(lv == null ? '' : lv, [['', '段落の種類'], [0, '本文（記号なし）'], [1, '箇条書き 1'], [2, '箇条書き 2'], [3, '箇条書き 3'], [4, '箇条書き 4'], [5, '箇条書き 5']], function (v) { if (v !== '') E.setLevel(parseInt(v, 10)); });
    lvSel.disabled = !on; lvSel.title = '箇条書きのレベル';
    E._fmtLv = lvSel;
    bar.appendChild(lvSel);
    fb('⇠', 'レベルを上げる（Shift+Tab）', function () { E.changeLevel(-1); });
    fb('⇢', 'レベルを下げる（Tab）', function () { E.changeLevel(1); });
    bar.appendChild(h('span', { class: 'sep', style: { width: '1px', height: '20px', background: '#d9dde5', margin: '0 4px' } }));
    var lb = fb('🔗', 'リンクを挿入（Ctrl+K）：文字を選ぶか、URLの上にカーソルを置いて押す。URLの上で右クリックしてもリンクを付けられます', function () { E.insertLink(); });
    if (!E.editing) lb.disabled = true;
    var blankLabel = E.curBlank ? '穴埋めを解除' : '穴埋めにする（F2）';
    var bb = fb(blankLabel, '選んだ語句を穴埋めにする／解除する（F2）', function () { E.toggleBlank(); }, 'blank');
    if (!on) bb.disabled = true;
    // 穴埋め表示確認：穴埋めを枠で隠した状態で確かめる（もう一度押すと戻る）。文字の枠を選んでいなくても使える
    var hb = h('button', { class: 'fb hideblanks' + (E.hideBlanks ? ' on' : ''), id: 'tbHideBlanks', text: '穴埋め表示確認' });
    hb.addEventListener('mousedown', function (e) { e.preventDefault(); });
    hb.addEventListener('click', function () { E.toggleHideBlanks(); });
    bar.appendChild(hb);
    if (on) setTimeout(updateFmtState, 0);   // 描き直した画面の文字から調べる
  }
  E.renderFmtbar = renderFmtbar;

  /* 選んでいる文字の書式に合わせて、上のバーの B・I・U と色のボタンを「オン」の見た目にする
     （太字・斜体・下線のときはボタンを押した形に、色は同じ色のボタンに枠を付ける。候補にない色なら「ほかの色」のボタンをオンにして、その色を出す） */
  function updateFmtState() {
    var r = E._fmtBtns;
    if (!r || !document.body.contains(r.b)) return;
    var st = r.b.disabled ? null : E.textState();
    function mark(b, v) { b.classList.toggle('on', !!v); b.setAttribute('aria-pressed', v ? 'true' : 'false'); }
    mark(r.b, st && st.bold); mark(r.i, st && st.italic); mark(r.u, st && st.underline);
    markColor(r.sws, st && st.color);
  }
  E.updateFmtState = updateFmtState;
  function markColor(sws, color) {
    var c = color ? String(color).toUpperCase() : '', hit = false;
    sws.querySelectorAll('.sw').forEach(function (b) {
      var v = !!c && b.getAttribute('data-c') === c;
      if (v) hit = true;
      b.classList.toggle('on', v);
    });
    var cpb = sws.querySelector('.colorpick-btn');
    if (!cpb) return;
    var other = !!c && !hit;
    cpb.classList.toggle('on', other);
    cpb.querySelector('i').style.background = other ? c : (sws._current || '#E97132');
    cpb.title = other ? '選んでいる文字の色（' + c + '）。ほかの色を選ぶ（好きな色を指定できます）' : 'ほかの色を選ぶ（好きな色を指定できます）';
  }
  /* 上のバーの文字の色の候補（右のパネルの色選びにも出す）
     文字の色・#C04F15・#E97132・赤・青・目次の薄い青・緑・灰・白 */
  UI.paletteProvider = function () { return E.p ? E.palette() : []; };
  E.palette = function () {
    var d = E.p.design, toc = d.body && d.body.toc;
    var light = (toc && toc.inactiveBg) || d.colors.light || '#A9CCEC';
    return uniqueColors([d.colors.text || '#1A1A1A', '#C04F15', '#E97132', '#C00000', '#2F5597', light, '#548235', '#7F7F7F', '#FFFFFF']);
  };

  /* =========================================================
     右側の設定パネル
     ========================================================= */
  function renderProps() {
    var P = $('props');
    if (!E.p) return;
    var keepScroll = P.scrollTop;
    P.innerHTML = '';
    var els = selEls();
    if (E.selField) { fieldPanel(P, E.selField); P.scrollTop = keepScroll; return; }
    // 穴埋めの情報（文字の中の穴埋め、または穴埋め枠）
    var bid = E.curBlank;
    if (!bid && els.length === 1 && els[0].type === 'shape' && els[0].blank) bid = els[0].bid;
    if (bid) blankPanel(P, bid);
    if (els.length === 0) slidePanel(P);
    else if (els.length > 1) multiPanel(P, els);
    else elementPanel(P, els[0]);
    P.scrollTop = keepScroll;
  }
  E.renderProps = renderProps;

  function blankPanel(P, bid) {
    var ctx = E.ctx, rec = null;
    ctx.blankOrder.forEach(function (b) { if (b.bid === bid) rec = b; });
    P.appendChild(h('h3', { text: '穴埋め' }));
    var box = h('div', { class: 'blankinfo' });
    if (!rec) { box.appendChild(h('div', { class: 'note', text: '番号を計算中です。' })); P.appendChild(box); return; }
    box.appendChild(h('div', null, [h('span', { class: 'big', text: (rec.nonum ? '番号なし' : SA.circled(rec.n)) + ' ' }), h('span', { text: rec.box ? '穴埋め枠' : '「' + rec.text + '」' })]));
    // 番号を付与しない：前後の番号とは関係のない穴埋め（配布プリントの穴埋めとは別に、スライドの一部を隠して説明するとき）
    box.appendChild(UI.check(rec.nonum, '番号を付与しない', function (v) { E.setBlankNoNum(bid, v); }));
    if (rec.nonum) {
      box.appendChild(h('div', { class: 'note', text: '番号を付けずに隠します。前後の穴埋めの番号には数えず、穴埋めクイズの問題にもなりません（発表ではクリックで開きます。穴埋めクイズのスライドでは、ふつうの文字で出ます）。' }));
    }
    // 同じ番号にする相手（同じ区切りの中で、前にある穴埋め。番号なしの穴埋めは相手にしない）
    var order = ctx.blankOrder.filter(function (b) { return !b.nonum; });
    var cands = rec.nonum ? [] : order.filter(function (b) { return b.seg === rec.seg && b.bid !== rec.bid && !b.link && order.indexOf(b) < order.indexOf(rec); });
    var prev = null;
    if (!rec.nonum) order.forEach(function (b, i) { if (order[i + 1] === rec && b.seg === rec.seg) prev = b; });
    var linkTarget = rec.link;
    if (prev) {
      var prevRoot = prev.link || prev.bid;
      var chk = UI.check(!!linkTarget && linkTarget === prevRoot, '直前の穴埋め（' + SA.circled(prev.n) + '）と同じ番号にする', function (v) { E.setBlankLink(bid, v ? prevRoot : ''); });
      box.appendChild(chk);
    }
    if (cands.length) {
      var opts = [['', '（自動で次の番号）']].concat(cands.map(function (b) {
        return [b.bid, SA.circled(b.n) + '　' + (b.box ? '穴埋め枠' : b.text).slice(0, 14) + '（' + (ctx.pageOf[b.slide] || '-') + '枚目）'];
      }));
      box.appendChild(UI.row('同じ番号の相手', UI.select(linkTarget || '', opts, function (v) { E.setBlankLink(bid, v); })));
    }
    if (!rec.nonum) box.appendChild(h('div', { class: 'note', text: '同じ番号の穴埋めは、発表のとき同時に開きます。番号は前から自動で振られ、中表紙ごとに①に戻ります（設定で変えられます）。' }));
    if (E.editing && !rec.box) {
      var b = h('button', { class: 'btn small', text: 'この穴埋めを解除' });
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () { E.toggleBlank(); });
      box.appendChild(b);
    }
    P.appendChild(box);
  }

  /* 表紙・中表紙・見出し・ページ番号の設定パネル */
  function fieldPanel(P, key) {
    var d = E.p.design, s = slide();
    P.appendChild(h('h3', { text: EI.FIELD_NAMES[key] }));
    if (key !== 'pagenum') {
      P.appendChild(UI.row('文字', UI.text(EI.fieldText(key), function (v) { EI.setFieldText(key, EI.MULTI_FIELDS[key] ? v.replace(/^\n+|\n+$/g, '') : v.replace(/[\r\n]+/g, ' ')); E.commit(); }, { multi: !!EI.MULTI_FIELDS[key] })));
    } else {
      P.appendChild(h('div', { class: 'note', text: '「今のページ／全体のページ数」は自動で入ります。ドラッグすると位置を動かせます。' }));
    }
    var scope = key.indexOf('cover.') === 0 ? 'すべての表紙' : key === 'section' ? 'すべての中表紙' : key === 'heading' ? 'すべての本文スライド' : 'すべてのスライド';
    P.appendChild(h('h3', { text: '書式と位置（' + scope + 'に共通）' }));
    function num(label, obj, k, unit, step) { P.appendChild(UI.row(label, UI.num(obj[k], function (v) { obj[k] = v; E.commit(); }, { step: step || 1 }), unit)); }
    function chk(label, obj, k) { P.appendChild(UI.check(obj[k], label, function (v) { obj[k] = v; E.commit(); })); }
    function col(label, obj, k, allowEmpty) { P.appendChild(UI.row(label, UI.color(obj[k], function (v) { obj[k] = v; E.commit(); }, allowEmpty))); }
    function font(label, obj, k) { P.appendChild(UI.row(label, UI.fontSelect(obj[k], function (v) { obj[k] = v; E.commit(); }, true))); }
    if (key.indexOf('cover.') === 0) {
      var st = d.cover[key.slice(6)];
      chk('表示する', st, 'show');
      num('大きさ', st, 'size', 'px'); chk('太字', st, 'bold');
      col('色', st, 'color', true); font('フォント', st, 'font');
      num('字間', st, 'spacing', '文字分', 0.05);
      P.appendChild(UI.row('揃え（表紙全体）', UI.select(d.cover.align, [['left', '左'], ['center', '中央'], ['right', '右']], function (v) { d.cover.align = v; E.commit(); })));
      num('左からの位置', st, 'x', 'px'); num('上からの位置', st, 'y', 'px'); num('幅', st, 'w', 'px');
    } else if (key === 'section') {
      var sc = d.section;
      num('大きさ', sc, 'size', 'px'); chk('太字', sc, 'bold');
      col('色', sc, 'color'); font('フォント', sc, 'font');
      P.appendChild(UI.row('飾り', UI.select(sc.style, [['cross', '太い縦線と横線（十字）'], ['bars', '二重の縦線＋下線'], ['band', '帯'], ['underline', '下線のみ'], ['plain', 'なし']], function (v) { sc.style = v; E.commit(); })));
      col('線・帯の色', sc, 'barColor'); col('下線の色', sc, 'lineColor');
      P.appendChild(UI.row('表示の形', UI.text(sc.format, function (v) { sc.format = v || '{n}．{t}'; E.commit(); }), '{n}＝番号 {t}＝名前'));
      num('左からの位置', sc, 'x', 'px'); num('上からの位置', sc, 'y', 'px'); num('幅', sc, 'w', 'px');
    } else if (key === 'heading') {
      var hd = d.body.heading;
      num('大きさ', hd, 'size', 'px'); chk('太字', hd, 'bold');
      col('文字の色', hd, 'color'); font('フォント', hd, 'font');
      P.appendChild(UI.row('揃え', UI.select(hd.align, [['left', '左'], ['center', '中央']], function (v) { hd.align = v; E.commit(); })));
      num('帯の高さ', hd, 'height', 'px');
      if (d.body.layout === 'top') col('帯の色', hd, 'bg', true);
    } else if (key === 'pagenum') {
      var pn = d.pageNumber;
      var t = s.type === 'cover' ? d.cover : s.type === 'section' ? d.section : d.body;
      P.appendChild(UI.check(t.showPageNumber, (s.type === 'cover' ? '表紙' : s.type === 'section' ? '中表紙' : '本文スライド') + 'にページ番号を出す', function (v) { t.showPageNumber = v; if (!v) E.selField = null; E.commit(); }));
      P.appendChild(UI.row('区切りの記号', UI.text(pn.sep, function (v) { pn.sep = v; E.commit(); })));
      num('右からの位置', pn, 'right', 'px'); num('下からの位置', pn, 'bottom', 'px');
      [['cur', '今のページ'], ['slash', '区切りの記号'], ['total', '全体のページ数']].forEach(function (k) {
        P.appendChild(h('h3', { text: k[1] }));
        var o = pn[k[0]];
        num('大きさ', o, 'size', 'px'); col('色', o, 'color'); chk('太字', o, 'bold'); font('フォント', o, 'font');
      });
    }
    P.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn small', text: 'デザインの設定を開く', onclick: function () { SA.dialogs.design(); } })]));
  }

  /* 表紙などの文字を選んでいるときの書式バー */
  /* 書式のバーの「文字の色」：候補の色のボタンと「ほかの色を選ぶ」ボタン（文字の枠と、表紙・見出しなどの欄で共通）
     o.pick(色)：色を選んだとき ／ o.current：「ほかの色」に出しておく色 ／ o.remember(色)：選んだ色を覚えておく
     o.keepFocus：押しても書いている文字から離れない ／ o.disabled：押せなくする */
  function colorSwatches(colors, o) {
    var sws = h('span', { class: 'swatches', title: '文字の色' });
    function noBlur(b) { if (o.keepFocus) b.addEventListener('mousedown', function (e) { e.preventDefault(); }); }
    colors.forEach(function (c) {
      var s = h('button', { class: 'sw', style: { background: c }, title: c, 'data-c': (UI.toHex(c) || c).toUpperCase() });
      noBlur(s);
      s.addEventListener('click', function () { o.pick(c); });
      if (o.disabled) s.disabled = true;
      sws.appendChild(s);
    });
    var cur = o.current || '#E97132';
    var cp = h('input', { type: 'color', class: 'colorpick-hidden', value: cur, tabindex: -1 });
    var cpb = h('button', { class: 'fb colorpick-btn', title: 'ほかの色を選ぶ（好きな色を指定できます）', html: '<span>Ａ</span><i></i>🎨' });
    cpb.querySelector('i').style.background = cur;
    sws._current = cur;
    cp.addEventListener('input', function () { if (o.remember) o.remember(cp.value); sws._current = cp.value; cpb.querySelector('i').style.background = cp.value; });
    cp.addEventListener('change', function () { if (o.remember) o.remember(cp.value); o.pick(cp.value); });
    noBlur(cpb);
    cpb.addEventListener('click', function () { try { if (cp.showPicker) { cp.showPicker(); return; } } catch (err) { /* 古いブラウザー */ } cp.click(); });
    if (o.disabled) cpb.disabled = true;
    sws.appendChild(cpb);
    sws.appendChild(cp);
    return sws;
  }
  /* 同じ色を2つ並べない（大文字・小文字の違いは同じ色とみなす） */
  function uniqueColors(list) {
    var seen = {};
    return list.filter(function (c) { var k = String(c).toUpperCase(); if (!c || seen[k]) return false; seen[k] = 1; return true; });
  }

  function fieldFmtbar(bar, key) {
    var fs = EI.fieldStyle(key), o = fs.obj;
    function fb(label, title, fn) {
      var b = h('button', { class: 'fb', html: label });
      if (title) b.title = title;
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', fn);
      bar.appendChild(b);
      return b;
    }
    function set(k, v) { o[k] = v; E.commit(); }
    var fontSel = UI.fontSelect(o.font || '', function (v) { set('font', v); }, true);
    fontSel.style.width = '130px';
    bar.appendChild(fontSel);
    var size = h('input', { type: 'number', min: 6, max: 300, step: 1, style: { width: '62px' } });
    size.value = o.size;
    size.addEventListener('change', function () { var v = parseFloat(size.value); if (v) set('size', v); });
    bar.appendChild(size);
    fb('Ａ<small>+</small>', '', function () { set('size', o.size + 2); });
    fb('Ａ<small>-</small>', '', function () { set('size', Math.max(6, o.size - 2)); });
    var bB = fb('<b>B</b>', '太字', function () { set('bold', !o.bold); });
    bB.classList.toggle('on', !!o.bold); bB.setAttribute('aria-pressed', o.bold ? 'true' : 'false');
    var d = E.p.design.colors;
    var fsw = colorSwatches(uniqueColors([d.main].concat(E.palette())), {
      pick: function (c) { set('color', c); }, current: UI.toHex(o.color || fs.fallback) || '#000000'
    });
    bar.appendChild(fsw);
    markColor(fsw, UI.toHex(o.color || fs.fallback));
    if (fs.alignObj) {
      fb('⇤', '左揃え', function () { fs.alignObj.align = 'left'; E.commit(); });
      fb('≡', '中央揃え', function () { fs.alignObj.align = 'center'; E.commit(); });
      if (key.indexOf('cover.') === 0) fb('⇥', '右揃え', function () { fs.alignObj.align = 'right'; E.commit(); });
    }
  }

  function slidePanel(P) {
    var s = slide(), p = E.p;
    P.appendChild(h('h3', { text: 'スライド ' + (E.ctx.pageOf[E.cur] || '（非表示）') }));
    if (s.type === 'quiz') { SA.quiz.panel(P, s); return; }
    P.appendChild(UI.row('種類', UI.select(s.type, [['cover', '表紙'], ['section', '中表紙'], ['body', '本文']], function (v) { s.type = v; if (v === 'section' && !s.sectionTitle) s.sectionTitle = s.heading; E.commit(); })));
    if (s.type === 'body') {
      P.appendChild(UI.check(!!s.bare, 'デザインを使わない', function (v) { if (v) s.bare = true; else delete s.bare; E.commit(); }));
      var hi = UI.text(s.heading, function (v) { s.heading = v; E.commit({ noProps: true }); }, { live: false, placeholder: '例：振り返り①' });
      hi.setAttribute('data-focus', 'heading');
      P.appendChild(UI.row('見出し', hi));
      var anim0 = SA.normalizeAnim(p.anim, p.design);
      if (anim0.on) {
        P.appendChild(UI.check(s.focus, 'このスライドでアニメーションを使う', function (v) { s.focus = v; E.commit(); }));
        if (s.focus) animOrderPanel(P, s, anim0);
      } else P.appendChild(h('div', { class: 'note', text: 'アニメーションはオフになっています（上の「アニメーションの設定」で変えられます）。' }));
    }
    if (s.type === 'section') {
      var st = UI.text(s.sectionTitle, function (v) { s.sectionTitle = v.replace(/^\n+|\n+$/g, ''); E.commit({ noProps: true }); }, { multi: true, placeholder: '例：前回の振り返り' });
      st.setAttribute('data-focus', 'sectionTitle');
      P.appendChild(UI.row('章の名前', st));
    }
    if (s.type === 'cover') {
      P.appendChild(h('h3', { text: '表紙の文字（この回の情報）' }));
      [['course', '報告名', '例：教育行政学'], ['session', '回', '例：第10回'], ['title', 'テーマ', '例：学校教育法③'], ['subtitle', '副題', '例：第29条～第44条']].forEach(function (f) {
        var multi = f[0] === 'subtitle' || f[0] === 'title';
        P.appendChild(UI.row(f[1], UI.text(p.meta[f[0]], function (v) { p.meta[f[0]] = multi ? v.replace(/^\n+|\n+$/g, '') : v.replace(/[\r\n]+/g, ' '); E.commit({ noProps: true }); }, { multi: multi, placeholder: f[2] })));
      });
    }
    P.appendChild(UI.check(s.hidden, '発表で表示しない（非表示）', function (v) { s.hidden = v; E.commit(); }));
    P.appendChild(UI.check(s.blankRestart, 'このスライドから穴埋め番号を①に戻す', function (v) { s.blankRestart = v; E.commit(); }));
    P.appendChild(h('h3', { text: 'メモ（発表には出ません）' }));
    P.appendChild(h('div', { class: 'row' }, [UI.text(s.notes, function (v) { s.notes = v; E.commit({ noProps: true, noCanvas: true }); }, { multi: true })]));

    var bl = (E.ctx.slideBlanks[E.cur] || []);
    if (bl.length) P.appendChild(h('div', { class: 'note', text: 'このスライドの穴埋め：' + bl.map(function (b) { return b.nonum ? '（番号なし）' : SA.circled(b.n); }).join(' ') }));
    if (E.ctx.dupIds.length) P.appendChild(h('div', { class: 'note warn', text: '同じ穴埋めが重複しています。いったん保存して開き直すと直ります。' }));
  }

  /* アニメーションの順番：箇条書きの行のまとまりと、「アニメーションを設定する」にした要素を、進む順に並べる。
     ▲▼で入れかえる（slide.animOrder に単位の目印を順に入れる）。名前にマウスを乗せると、スライドの上のその要素に印を付ける */
  function animOrderPanel(P, s, anim, curId) {
    var units = SA.slideUnits(s, anim);
    P.appendChild(h('h3', { text: 'アニメーションの順番' }));
    if (!units.length) {
      P.appendChild(h('div', { class: 'note', text: 'このスライドには、アニメーションをつける項目がありません（箇条書きの枠の行と、右のパネルで「アニメーションを設定する」にした文字の枠・表・図形・画像に、アニメーションがつきます）。' }));
      return;
    }
    function move(i, d) {
      var keys = units.map(function (u) { return u.key; });
      var t = keys[i]; keys[i] = keys[i + d]; keys[i + d] = t;
      s.animOrder = keys;
      E.commit();
    }
    function mark(id, on) {
      var d = document.querySelector('#canvasBox .sa-el[data-id="' + id + '"]');
      if (d) d.classList.toggle('ao-hl', on);
    }
    var list = h('div', { class: 'anim-order' });
    units.forEach(function (u, i) {
      var up = h('button', { class: 'btn small', text: '▲', title: '1つ前へ', onclick: function () { move(i, -1); } });
      var dn = h('button', { class: 'btn small', text: '▼', title: '1つ後ろへ', onclick: function () { move(i, 1); } });
      up.disabled = i === 0; dn.disabled = i === units.length - 1;
      var row = h('div', { class: 'ao-row' + (u.whole ? ' whole' : '') + (curId && u.elId === curId ? ' cur' : '') }, [h('span', { class: 'ao-n', text: String(i + 1) }), h('span', { class: 'ao-t', text: SA.unitLabel(s, u).replace(/：$/, '') }), up, dn]);
      row.addEventListener('mouseenter', function () { mark(u.elId, true); });
      row.addEventListener('mouseleave', function () { mark(u.elId, false); });
      list.appendChild(row);
    });
    P.appendChild(list);
    if (s.animOrder && s.animOrder.length) P.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn small', text: '上から順に戻す', onclick: function () { delete s.animOrder; E.commit(); } })]));
    if (units.length === 1 && !SA.slideEvents(E.p, E.cur, E.ctx).events.length) P.appendChild(h('div', { class: 'note', text: '項目が1つだけなので、アニメーションはつきません。ただし「アニメーションを設定する」にした要素は、「アニメーションの設定」の「スライドを開いたとき」が「全部薄くしておく（まだ何も出さない）」なら、1つでもクリックで現れます。' }));
  }

  function multiPanel(P, els) {
    P.appendChild(h('h3', { text: els.length + '個を選択中' }));
    var b = h('div', { class: 'btns' });
    [['left', '左揃え'], ['center', '左右中央'], ['right', '右揃え'], ['top', '上揃え'], ['middle', '上下中央'], ['bottom', '下揃え']].forEach(function (a) {
      b.appendChild(h('button', { class: 'btn small', text: a[1], onclick: function () { E.align(a[0]); } }));
    });
    P.appendChild(b);
    P.appendChild(h('div', { class: 'btns' }, [
      h('button', { class: 'btn small', text: '複製（Ctrl+D）', onclick: E.duplicateSelected }),
      h('button', { class: 'btn small', text: '前面へ', onclick: function () { E.order('front'); } }),
      h('button', { class: 'btn small', text: '背面へ', onclick: function () { E.order('back'); } }),
      h('button', { class: 'btn small danger', text: '削除', onclick: E.deleteSelected })
    ]));
  }

  function posRow(el) {
    var g = h('div', { class: 'grid4' });
    [['x', '左'], ['y', '上'], ['w', '幅'], ['h', '高さ']].forEach(function (k) {
      var i = h('input', { type: 'number', value: Math.round(el[k[0]]) });
      i.addEventListener('change', function () { var v = parseFloat(i.value); if (!isNaN(v)) { el[k[0]] = Math.max(k[0] === 'w' || k[0] === 'h' ? 10 : -2000, v); E.commit(); } });
      g.appendChild(h('label', null, [k[1], i]));
    });
    return g;
  }

  /* 空欄も受け付ける数字の欄（空欄にすると null）。
     o.min：これより小さい数字は入れられない（何も指定しなければ 0。マイナスも使う欄は o.neg）。
     o.from：空欄から上下のボタン（矢印キー）で動かしたときに、はじめに出す数字（行間なら 1.0 から） */
  function numOrBlank(value, onchange, step, placeholder, o) {
    o = o || {};
    var min = o.min != null ? o.min : (o.neg ? null : 0);
    var i = h('input', { type: 'number', value: value == null ? '' : value, step: step || 1, min: min });
    if (placeholder) i.placeholder = placeholder;
    var prev = i.value;
    i.addEventListener('input', function (e) {
      // 文字を打ったとき（inputType がある）はそのまま。上下のボタン・矢印キーで空欄から動かしたときだけ、はじめの数字にする
      if (o.from != null && prev === '' && i.value !== '' && !e.inputType) i.value = o.from;
      prev = i.value;
    });
    i.addEventListener('change', function () {
      var t = String(i.value).trim();
      if (t === '') { onchange(null); return; }
      var v = parseFloat(t);
      if (isNaN(v)) return;
      if (min != null && v < min) { v = min; i.value = v; }
      onchange(v);
    });
    return i;
  }
  /* 枠全体の設定を変えたとき（編集中なら、いまの文字を書き戻してから描き直す） */
  function commitEl() { if (E.editing) EI.exitEdit(); else E.commit(); }

  /* ---------- 選んでいる行（段落）だけの設定：箇条書きの記号・記号の大きさと位置・行間・前の行との間隔 ---------- */
  var LINE_SYMS = ['●', '○', '■', '□', '◆', '◇', '・', '•', '➡', '→', '⇒', '▶', '※', '★', '☆', '◎', '✓', '✔', '－', '＊'];
  function linePanel(P, el) {
    var ps = EI.selectedParagraphs();
    if (!ps.length) return;
    var p0 = ps[0], single = ps.length === 1;
    P.appendChild(h('h3', { text: ps.length > 1 ? '選んでいる行（' + ps.length + '行）だけの設定' : '選んでいる行だけの設定' }));
    function apply(fn) {
      EI.restoreRange();
      EI.selectedParagraphs().forEach(fn);
      SA.render.markEmptyParagraphs(EI.editRoot());
      EI.afterInlineChange();
      EI.renderPropsSoon();
    }
    var bulleted = ps.some(function (p) { return SA.pLevel(p) > 0; });
    // 箇条書きの番号：選んでいる行と同じ階層の続いた行（上の階層の行で区切る）をまとめて変える
    function bandOf(p) {
      var lv = SA.pLevel(p), out = [p], q, l;
      if (!lv) return [];
      for (q = p.previousElementSibling; q; q = q.previousElementSibling) { l = SA.pLevel(q); if (l < lv) break; if (l === lv) out.unshift(q); }
      for (q = p.nextElementSibling; q; q = q.nextElementSibling) { l = SA.pLevel(q); if (l < lv) break; if (l === lv) out.push(q); }
      return out;
    }
    function applyBands(fn) {
      EI.restoreRange();
      var seen = [], bands = [];
      EI.selectedParagraphs().forEach(function (p) {
        if (SA.pLevel(p) < 1 || seen.indexOf(p) >= 0) return;
        var b = bandOf(p);
        b.forEach(function (q) { seen.push(q); });
        bands.push(b);
      });
      bands.forEach(fn);
      SA.render.markEmptyParagraphs(EI.editRoot());
      EI.afterInlineChange();
      EI.renderPropsSoon();
    }
    var numbered = bulleted && ps.some(function (p) { return SA.pLevel(p) > 0 && p.hasAttribute('data-nf'); });
    if (bulleted) {
      P.appendChild(UI.check(numbered, '箇条書きの記号を番号にする', function (v) {
        applyBands(function (band) {
          var lv = SA.pLevel(band[0]);
          if (v) {
            var have = band.filter(function (q) { return q.hasAttribute('data-nf'); })[0];
            var nf = have ? have.getAttribute('data-nf') : EI.numDefault(band[0].parentNode, lv);
            band.forEach(function (q) { q.setAttribute('data-nf', nf); q.removeAttribute('data-sym'); });
          } else band.forEach(function (q) { q.removeAttribute('data-nf'); EI.clearNumStart(q); });
        });
      }));
    }
    if (numbered) {
      var p0n = ps.filter(function (p) { return SA.pLevel(p) > 0 && p.hasAttribute('data-nf'); })[0];
      var curNf = p0n.getAttribute('data-nf');
      var nOpts = SA.NUM_FORMATS.map(function (f) { return [f[0], f[1]]; });
      P.appendChild(UI.row('記号', UI.select(curNf, nOpts, function (v) {
        applyBands(function (band) { band.forEach(function (q) { if (q.hasAttribute('data-nf')) q.setAttribute('data-nf', v); }); });
      })));
      if (single) {
        var nsV = p0n.hasAttribute('data-ns') ? parseInt(p0n.style.getPropertyValue('--ns'), 10) : null;
        P.appendChild(UI.row('この行の番号', numOrBlank(isNaN(nsV) ? null : nsV, function (v) {
          apply(function (p) {
            if (v == null || !p.hasAttribute('data-nf')) { EI.clearNumStart(p); return; }
            p.setAttribute('data-ns', ''); p.style.setProperty('--ns', String(Math.max(0, Math.min(9999, Math.round(v)))));
          });
        }, 1, '(続きの番号)')));
        P.appendChild(h('div', { class: 'note', text: '「この行の番号」を入れると、その番号から数え直します。空欄にすると前の行の続きの番号です。' }));
      }
    }
    if (bulleted && !numbered) {
      var cur = p0.hasAttribute('data-sym') ? (p0.getAttribute('data-sym') === '' ? '__none' : p0.getAttribute('data-sym')) : '';
      var opts = [['', '箇条書きの設定どおり'], ['__none', '記号なし']].concat(LINE_SYMS.map(function (x) { return [x, x]; }));
      if (cur && cur !== '__none' && LINE_SYMS.indexOf(cur) < 0) opts.push([cur, cur]);
      opts.push(['__other', 'ほかの記号（入力）…']);
      var setSym = function (v) { apply(function (p) { if (v === '') p.removeAttribute('data-sym'); else p.setAttribute('data-sym', v === '__none' ? '' : v); }); };
      P.appendChild(UI.row('記号', UI.select(cur, opts, function (v) {
        if (v !== '__other') { setSym(v); return; }
        UI.prompt('この行の記号', '記号を1〜2文字で入力してください（例：➡ ※ ◎）', cur && cur !== '__none' ? cur : '').then(function (t) { if (t != null && t.trim()) setSym(t.trim().slice(0, 4)); else renderProps(); });
      })));
    }
    if (bulleted) {
      var ss = parseFloat(p0.style.getPropertyValue('--ss')), sy = parseFloat(p0.style.getPropertyValue('--sy'));
      // 1つの行を選んでいるときは、設定どおりでも今の数字を出す
      var ssV = ss ? Math.round(ss * 100) : (single ? 100 : ''), syV = sy ? Math.round(sy * 100) : (single ? 0 : '');
      P.appendChild(UI.row('記号の大きさ', numOrBlank(ssV, function (v) { apply(function (p) { if (v == null || v === 100) p.style.removeProperty('--ss'); else p.style.setProperty('--ss', String(Math.max(20, Math.min(400, v)) / 100)); }); }, 10, '(設定)', { min: 20, from: 100 }), '%'));
      P.appendChild(UI.row('記号の上下', numOrBlank(syV, function (v) { apply(function (p) { if (!v) p.style.removeProperty('--sy'); else p.style.setProperty('--sy', String(Math.max(-200, Math.min(200, v)) / 100)); }); }, 5, '(設定)', { neg: true, from: 0 }), '%'));
    } else {
      P.appendChild(h('div', { class: 'note', text: 'この行は記号なしの段落です（上のバーの「段落の種類」で箇条書きにできます）。' }));
    }
    var lh = parseFloat(p0.style.lineHeight), mt = parseFloat(p0.style.marginTop);
    if (single) {
      // 設定どおりの行も、いま画面で使っている数字を出す
      var cs0 = getComputedStyle(p0), fsz = parseFloat(cs0.fontSize) || 1;
      if (!lh) { var clh = parseFloat(cs0.lineHeight); lh = clh ? Math.round(clh / fsz * 100) / 100 : ''; }
      if (isNaN(mt)) mt = Math.round(parseFloat(cs0.marginTop) || 0);
    }
    P.appendChild(UI.row('行間', numOrBlank(lh || '', function (v) { apply(function (p) { if (v == null) p.style.lineHeight = ''; else p.style.lineHeight = String(Math.max(0.5, Math.min(4, v))); }); }, 0.05, '(設定)', { min: 0.5, from: 1 }), '倍'));
    P.appendChild(UI.row('前の行との間隔', numOrBlank(isNaN(mt) ? '' : mt, function (v) { apply(function (p) { if (v == null) p.style.marginTop = ''; else p.style.marginTop = Math.max(0, Math.min(300, Math.round(v))) + 'px'; }); }, 1, '(設定)'), 'px'));
    P.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn small', text: 'この行の設定を元に戻す', onclick: function () {
      apply(function (p) { p.removeAttribute('data-sym'); EI.clearNumStart(p); ['--ss', '--sy', 'line-height', 'margin-top'].forEach(function (k) { p.style.removeProperty(k); }); if (!p.getAttribute('style')) p.removeAttribute('style'); });
    } })]));
  }

  function elementPanel(P, el) {
    var names = { text: '文字の枠', image: '画像', table: '表', shape: el.blank ? '穴埋め枠' : '図形', youtube: 'YouTube動画', video: '動画' };
    P.appendChild(h('h3', { text: names[el.type] }));
    if (!SA.isLine(el)) P.appendChild(posRow(el));
    if (SA.canRotate(el)) {
      var rotIn = UI.num(el.rot || 0, function (v) { v = Math.round(v) % 360; if (v > 180) v -= 360; if (v < -180) v += 360; if (v) el.rot = v; else delete el.rot; E.commit(); }, { neg: true });
      P.appendChild(h('div', { class: 'row' }, [h('label', { text: '回転' }), rotIn, h('span', { class: 'unit', text: '度' }),
        h('button', { class: 'btn small', text: '0度に戻す', onclick: function () { delete el.rot; E.commit(); } })]));
    }
    P.appendChild(h('div', { class: 'btns' }, [
      h('button', { class: 'btn small', text: '左右中央へ', onclick: function () { E.align('center'); } }),
      h('button', { class: 'btn small', text: '前面へ', onclick: function () { E.order('front'); } }),
      h('button', { class: 'btn small', text: '背面へ', onclick: function () { E.order('back'); } }),
      h('button', { class: 'btn small', text: '複製', onclick: E.duplicateSelected }),
      h('button', { class: 'btn small danger', text: '削除', onclick: E.deleteSelected })
    ]));
    var st = el.style;
    if (el.type === 'text') {
      // 文字の書体・大きさ・色は、上のバーで変える（ここには出さない）。細かい設定は「箇条書きの設定」で
      if (E.editing === el.id) linePanel(P, el);
      P.appendChild(h('h3', { text: '行間と余白（この枠全体）' }));
      P.appendChild(UI.row('行間', numOrBlank(st.lineHeight || '', function (v) { st.lineHeight = v == null ? 0 : Math.max(0.5, Math.min(4, v)); commitEl(); }, 0.05, '(設定)', { min: 0.5, from: 1 }), '倍'));
      P.appendChild(UI.row('段落の間隔', numOrBlank(st.paraGap == null ? '' : st.paraGap, function (v) { if (v == null) delete st.paraGap; else st.paraGap = Math.max(0, Math.min(400, Math.round(v))); commitEl(); }, 10, '(設定)', { from: 100 }), '%'));
      // 行間などを変えているときは、「箇条書きの設定」どおりに戻すボタンを出す
      if (st.lineHeight || (st.paraGap != null && st.paraGap !== 100)) {
        P.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn small', text: '「箇条書きの設定」に戻す', onclick: function () { st.lineHeight = 0; delete st.paraGap; commitEl(); } })]));
      }
      P.appendChild(UI.row('上下の位置', UI.select(st.valign, [['top', '上'], ['middle', '中央'], ['bottom', '下']], function (v) { st.valign = v; commitEl(); })));
      P.appendChild(UI.row('内側の余白', UI.num(st.pad, function (v) { st.pad = v; commitEl(); }), 'px'));
      P.appendChild(UI.check(!st.nowrap, '枠の幅で折り返す', function (v) { st.nowrap = !v; commitEl(); }));
      P.appendChild(h('h3', { text: '枠' }));
      // 背景は、はじめは透明。線の色は、はじめはデザインの「メインの色」
      P.appendChild(UI.row('背景の色', UI.color(st.bg, function (v) { st.bg = v; E.commit(); }, true, { emptyLabel: '透明', emptyHex: '#FFFFFF' })));
      P.appendChild(UI.row('線の太さ', UI.num(st.borderW || 0, function (v) { st.borderW = v; E.commit(); }), 'px'));
      P.appendChild(UI.row('線の色', UI.color(st.border, function (v) { st.border = v; E.commit(); }, true, { emptyLabel: 'メインの色', emptyHex: E.p.design.colors.main })));
    } else if (el.type === 'image') {
      P.appendChild(h('h3', { text: '画像' }));
      P.appendChild(UI.check(el.lockRatio !== false, '縦横比を固定する', function (v) {
        el.lockRatio = v;
        if (v) { EI.fitToNatural(el); if (el.fit === 'cover' || el.fit === 'fill') el.fit = 'contain'; }
        E.commit();
      }));
      var cropping = E.cropId === el.id, hasCrop = !!(el.crop && (el.crop.l || el.crop.t || el.crop.r || el.crop.b));
      var cbtns = [h('button', { class: 'btn small' + (cropping ? ' primary' : ''), text: cropping ? 'トリミングを終える' : 'トリミング', onclick: function () { if (cropping) E.endCrop(); else E.startCrop(el); } })];
      if (hasCrop) cbtns.push(h('button', { class: 'btn small', text: 'トリミングをやめる（元の画像全体）', onclick: function () { var F = EI.cropFull(el); el.x = Math.round(F.x); el.y = Math.round(F.y); el.w = Math.round(F.w); el.h = Math.round(F.h); delete el.crop; E.cropId = null; E.commit(); } }));
      P.appendChild(h('div', { class: 'btns' }, cbtns));
      if (cropping) P.appendChild(h('div', { class: 'note', text: '四隅・四辺のつまみをドラッグして、残すところを決めてください（Esc で終わる）。' }));
      P.appendChild(UI.row('枠線の太さ', UI.num(el.borderW || 0, function (v) { el.borderW = v; E.commit(); }), 'px'));
      P.appendChild(UI.row('枠線の色', UI.color(el.border, function (v) { el.border = v; E.commit(); }, true, { emptyLabel: 'メインの色', emptyHex: E.p.design.colors.main })));
      P.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn small', text: '画像を差し替える', onclick: function () { E.replaceTarget = el; $('imgReplace').value = ''; $('imgReplace').click(); } })]));
      P.appendChild(h('h3', { text: '画像の説明（読み上げ用）' }));
      P.appendChild(h('div', { class: 'row' }, [UI.text(el.alt || '', function (v) { el.alt = v.trim(); E.commit({ noProps: true }); }, { multi: true, placeholder: '例：教員免許状の種類（普通・特別・臨時）と有効期間をまとめた表' })]));
      P.appendChild(h('div', { class: 'note', text: 'スマホの読み上げ機能でスライドを聞くときに画像の代わりに読まれます。' }));
    } else if (el.type === 'video') {
      P.appendChild(h('h3', { text: '動画' }));
      if (el.name) P.appendChild(h('div', { class: 'note', text: el.name }));
      P.appendChild(UI.check(el.autoplay, 'スライドを出したら自動で再生する', function (v) { el.autoplay = v; E.commit(); }));
      P.appendChild(UI.check(el.loop, 'くり返し再生する', function (v) { el.loop = v; E.commit(); }));
      P.appendChild(UI.check(el.muted, '音を消す', function (v) { el.muted = v; E.commit(); }));
      P.appendChild(UI.check(el.lockRatio !== false, '縦横比を固定する', function (v) { el.lockRatio = v; if (v) EI.fitToNatural(el); E.commit(); }));
      P.appendChild(h('div', { class: 'note', text: '発表のときに、動画の下のボタンで再生・一時停止できます。' }));
    } else if (el.type === 'table') {
      P.appendChild(h('h3', { text: '表' }));
      var R = el.rows.length, C = el.rows[0].length;
      P.appendChild(h('div', { class: 'note', text: R + '行 × ' + C + '列' }));
      P.appendChild(h('div', { class: 'btns' }, [
        h('button', { class: 'btn small', text: '＋行', onclick: function () { el.rows.push(el.rows[0].map(function () { return { html: '' }; })); if (el.rowH) el.rowH.push(el.rowH[el.rowH.length - 1] || 1); E.commit(); } }),
        h('button', { class: 'btn small', text: '－行', onclick: function () { if (el.rows.length > 1) { el.rows.pop(); if (el.rowH) el.rowH.pop(); SA.tableCover(el, true); E.cellSel = null; E.commit(); } } }),
        h('button', { class: 'btn small', text: '＋列', onclick: function () { el.rows.forEach(function (r) { r.push({ html: '' }); }); el.colW.push(1); E.commit(); } }),
        h('button', { class: 'btn small', text: '－列', onclick: function () { if (el.rows[0].length > 1) { el.rows.forEach(function (r) { r.pop(); }); el.colW.pop(); SA.tableCover(el, true); E.cellSel = null; E.commit(); } } })
      ]));
      P.appendChild(h('div', { class: 'btns' }, [
        h('button', { class: 'btn small', text: '列の幅をそろえる', onclick: function () { EI.equalize(el, 'col'); } }),
        h('button', { class: 'btn small', text: '行の高さをそろえる', onclick: function () { EI.equalize(el, 'row'); } })
      ]));
      EI.tableCellPanel(P, el);
      var cw = h('input', { type: 'text', value: el.colW.join(', ') });
      cw.addEventListener('change', function () {
        var arr = cw.value.split(/[,\s、]+/).map(parseFloat).filter(function (x) { return x > 0; });
        if (arr.length === el.colW.length) { el.colW = arr; E.commit(); } else UI.toast('列の数（' + el.colW.length + '個）だけ数字を入れてください');
      });
      P.appendChild(UI.row('列の幅の比', cw));
      P.appendChild(UI.row('フォント', UI.fontSelect(st.font, function (v) { st.font = v; E.commit(); }, true)));
      P.appendChild(UI.row('文字の大きさ', UI.num(EI.shownTableSize(el, null) || st.size, function (v) { EI.setTableFontSize(el, Math.max(6, Math.min(300, v))); E.commit(); }, { min: 6, max: 300 }), 'px（表全体）'));
      P.appendChild(UI.row('文字の色', UI.color(st.color, function (v) { st.color = v; E.commit(); }, true)));
      P.appendChild(UI.check(st.header, '1行目を見出しにする', function (v) { st.header = v; E.commit(); }));
      P.appendChild(UI.row('見出しの背景', UI.color(st.headerBg, function (v) { st.headerBg = v; E.commit(); })));
      P.appendChild(UI.row('見出しの文字', UI.color(st.headerColor, function (v) { st.headerColor = v; E.commit(); })));
      P.appendChild(UI.check(st.firstCol, '1列目を項目名にする', function (v) { st.firstCol = v; E.commit(); }));
      if (st.firstCol) {
        P.appendChild(UI.row('項目名の背景', UI.color(st.firstColBg, function (v) { st.firstColBg = v; E.commit(); }, true, { emptyLabel: '見出しと同じ', emptyHex: st.headerBg })));
        P.appendChild(UI.row('項目名の文字', UI.color(st.firstColColor, function (v) { st.firstColColor = v; E.commit(); }, true, { emptyLabel: '見出しと同じ', emptyHex: st.headerColor })));
      }
      P.appendChild(UI.row('しま模様の色', UI.color(st.bandBg, function (v) { st.bandBg = v; E.commit(); })));
      P.appendChild(UI.row('背景の色', UI.color(st.bg, function (v) { st.bg = v; E.commit(); })));
      P.appendChild(UI.row('罫線の色', UI.color(st.border, function (v) { st.border = v; E.commit(); })));
      P.appendChild(UI.row('罫線の太さ', UI.num(st.borderW, function (v) { st.borderW = v; E.commit(); }), 'px'));
      P.appendChild(UI.row('セルの余白', UI.num(st.pad, function (v) { st.pad = v; E.commit(); }), 'px'));
      P.appendChild(UI.row('上下の位置', UI.select(st.valign, [['top', '上'], ['middle', '中央'], ['bottom', '下']], function (v) { st.valign = v; E.commit(); })));
    } else if (el.type === 'shape') {
      if (el.blank) {
        P.appendChild(h('div', { class: 'note', text: '発表のとき、番号の付いた枠として表示され、順番が来るとふわっと消えます。図や表の一部を隠すのに使えます。' }));
        P.appendChild(UI.check(true, '穴埋め枠として使う', function (v) { el.blank = v; if (!v) { el.style.fill = '#FFFFFF'; } E.commit(); }));
      } else if (SA.isLine(el)) {
        P.appendChild(h('h3', { text: el.shape === 'arrow' ? '矢印' : '線' }));
        P.appendChild(UI.row('種類', UI.select(el.shape, [['line', '線'], ['arrow', '矢印']], function (v) { el.shape = v; E.commit(); })));
        P.appendChild(UI.row('線の幅', UI.num(st.strokeW, function (v) { var ends = SA.lineEnds(el); st.strokeW = Math.max(1, v); SA.normalizeLine(el, ends[0], ends[1]); E.commit(); }, { min: 1 }), 'px'));
        P.appendChild(UI.row('線の色', UI.color(st.stroke, function (v) { st.stroke = v; E.commit(); })));
        P.appendChild(UI.row('透明度', UI.num(Math.round((st.opacity == null ? 1 : st.opacity) * 100), function (v) { st.opacity = Math.max(0, Math.min(100, v)) / 100; E.commit(); }, { step: 10, max: 100 }), '%（100＝不透明）'));
        var ends = SA.lineEnds(el);
        var g = h('div', { class: 'grid4' });
        [['始点 左', 0, 'x'], ['始点 上', 0, 'y'], ['終点 左', 1, 'x'], ['終点 上', 1, 'y']].forEach(function (f) {
          var inp = h('input', { type: 'number', value: Math.round(ends[f[1]][f[2]]) });
          inp.addEventListener('change', function () { var v = parseFloat(inp.value); if (isNaN(v)) return; var en = SA.lineEnds(el); en[f[1]][f[2]] = v; SA.normalizeLine(el, en[0], en[1]); E.commit(); });
          g.appendChild(h('label', null, [f[0], inp]));
        });
        P.appendChild(g);
        if (el.shape === 'arrow') P.appendChild(h('div', { class: 'btns' }, [h('button', { class: 'btn small', text: '矢印の向きを反対にする', onclick: function () { var en = SA.lineEnds(el); SA.normalizeLine(el, en[1], en[0]); E.commit(); } })]));
        P.appendChild(h('div', { class: 'note', text: 'スライド上では、始点・終点の丸いつまみをドラッグして位置を変えます（Shiftを押しながらだと45度ずつ）。線をドラッグすると全体を動かせます。' }));
      } else {
        P.appendChild(h('h3', { text: '図形' }));
        P.appendChild(UI.row('形', UI.select(el.shape, [['rect', '四角'], ['round', '角丸四角'], ['ellipse', '楕円'], ['barrow', '太い矢印']], function (v) { el.shape = v; E.commit(); })));
        P.appendChild(UI.row('塗りの色', UI.color(st.fill === 'none' ? '' : st.fill, function (v) { st.fill = v || 'none'; E.commit(); }, true)));
        P.appendChild(UI.row('線の色', UI.color(st.stroke, function (v) { st.stroke = v; E.commit(); })));
        P.appendChild(UI.row('線の太さ', UI.num(st.strokeW, function (v) { st.strokeW = v; E.commit(); }), 'px'));
        if (el.shape === 'round') P.appendChild(UI.row('角の丸み', UI.num(st.radius, function (v) { st.radius = v; E.commit(); }), 'px'));
        P.appendChild(UI.row('透明度', UI.num(Math.round((st.opacity == null ? 1 : st.opacity) * 100), function (v) { st.opacity = Math.max(0, Math.min(100, v)) / 100; E.commit(); }, { step: 10, max: 100 }), '%（100＝不透明）'));
        if (E.editing === el.id) linePanel(P, el);
        P.appendChild(h('h3', { text: '図形の中の文字' }));
        P.appendChild(UI.row('文字の大きさ', UI.num(st.size, function (v) { st.size = v; E.commit(); }, { min: 1 }), 'px'));
        P.appendChild(UI.row('文字の色', UI.color(st.color, function (v) { st.color = v; E.commit(); })));
        P.appendChild(h('div', { class: 'note', text: 'ダブルクリックで図形に文字を書けます。' }));
        P.appendChild(UI.check(false, 'この図形を穴埋め枠にする', function (v) { if (v) { el.blank = true; if (!el.bid) el.bid = SA.uid('b'); } E.commit(); }));
      }
    }
    if (el.type === 'text' || SA.canAnimEl(el)) elementAnimPanel(P, el);
    if (el.type === 'youtube') {
      P.appendChild(h('h3', { text: 'YouTube動画' }));
      var url = 'https://www.youtube.com/watch?v=' + el.videoId;
      P.appendChild(UI.row('URL', UI.text(url, function (v) { var id = SA.youtubeId(v); if (id) { el.videoId = id; var st2 = SA.youtubeStart(v); if (st2) el.start = st2; E.commit(); } else UI.toast('YouTubeのURLとして読み取れませんでした'); })));
      P.appendChild(UI.row('開始位置', UI.num(el.start || 0, function (v) { el.start = Math.max(0, Math.round(v)); E.commit(); }), '秒から'));
      P.appendChild(UI.check(el.autoplay, 'スライドを開いたら自動で再生する', function (v) { el.autoplay = v; E.commit(); }));
      P.appendChild(h('div', { class: 'note', text: '編集画面では見本の画像が出ます。発表のときに再生できます（インターネット接続が必要です）。動画を操作したあとは、少しするとキー操作がスライドに戻ります。' }));
    }
  }

  /* 要素のアニメーション：文字の枠の種類（箇条書きの枠／文字の枠）と、要素全体のアニメーション */
  function elementAnimPanel(P, el) {
    var s = slide(), anim = SA.normalizeAnim(E.p.anim, E.p.design);
    P.appendChild(h('h3', { text: 'アニメーション' }));
    if (el.type === 'text') {
      P.appendChild(UI.row('枠の種類', UI.select(SA.isBulletBox(el) ? 'bullets' : 'text', [['bullets', '箇条書きの枠（行ごとにアニメーション）'], ['text', '文字の枠']], function (v) { el.kind = v; E.commit(); })));
      if (SA.isBulletBox(el)) {
        P.appendChild(h('div', { class: 'note', text: '箇条書きの枠は、行ごとにアニメーションがつきます。' }));
        return;
      }
    }
    P.appendChild(UI.check(!!el.anim, 'アニメーションを設定する', function (v) { if (v) el.anim = true; else delete el.anim; E.commit(); }));
    if (!el.anim) return;
    if (!anim.on || s.type !== 'body' || !s.focus) {
      P.appendChild(h('div', { class: 'note warn', text: !anim.on ? 'いまはアニメーションがオフです（上の「アニメーションの設定」で変えられます）。' : s.type !== 'body' ? 'アニメーションがつくのは本文のスライドだけです。' : 'このスライドでは「アニメーションを使う」がオフです（何も選んでいないときの右のパネルで変えられます）。' }));
      return;
    }
    // このスライドのアニメーションの順番（選んでいる要素の行に印を付ける）
    animOrderPanel(P, s, anim, el.id);
  }

  /* ほかのファイルから使うもの */
  EI.renderFmtbar = renderFmtbar;
  EI.renderProps = renderProps;
})();
