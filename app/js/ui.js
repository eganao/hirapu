/* ひらぷ：画面部品（ダイアログ、通知、入力欄） */
(function () {
  'use strict';
  var SA = window.SA;
  var UI = SA.ui = {};

  UI.h = function (tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    (children || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  };
  var h = UI.h;

  /* 下に短い知らせを出す。action = { label, onClick } を渡すと、知らせの右にボタンを出す（押すと知らせは消える） */
  UI.toast = function (msg, ms, action) {
    var t = h('div', { class: 'toast', text: msg });
    if (action) {
      var b = h('button', { class: 'toast-btn', type: 'button', text: action.label });
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('click', function () { t.remove(); action.onClick(); });
      t.appendChild(b);
    }
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 2600);
    return t;
  };

  /* ダイアログ：buttons = [{label, primary, danger, left, onClick(close) -> false で閉じない}] */
  UI.modal = function (title, body, buttons, opts) {
    opts = opts || {};
    var bg = h('div', { class: 'modal-bg' });
    var box = h('div', { class: 'modal' + (opts.wide ? ' wide' : '') });
    var foot = h('footer');
    var left = h('div', { class: 'left' });
    foot.appendChild(left);
    function close() { bg.remove(); document.removeEventListener('keydown', onKey, true); if (opts.onClose) opts.onClose(); }
    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else if (e.key === 'Enter' && opts.enterOk && e.target.tagName !== 'TEXTAREA') { var p = foot.querySelector('.primary'); if (p) { e.preventDefault(); p.click(); } }
    }
    (buttons || [{ label: '閉じる' }]).forEach(function (b) {
      var btn = h('button', { class: 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''), text: b.label });
      btn.addEventListener('click', function () {
        var r = b.onClick ? b.onClick(close) : undefined;
        if (r !== false && !b.keep) close();
      });
      (b.left ? left : foot).appendChild(btn);
    });
    box.appendChild(h('header', { text: title }));
    var bd = h('div', { class: 'body' });
    if (typeof body === 'string') bd.innerHTML = body; else if (body) bd.appendChild(body);
    box.appendChild(bd);
    box.appendChild(foot);
    bg.appendChild(box);
    document.body.appendChild(bg);
    document.addEventListener('keydown', onKey, true);
    var first = bd.querySelector('input,select,textarea');
    if (first && opts.focus !== false) setTimeout(function () { first.focus(); if (first.select) first.select(); }, 30);
    return { close: close, body: bd, box: box, foot: foot, left: left };
  };

  UI.confirm = function (msg, okLabel) {
    return new Promise(function (res) {
      UI.modal('確認', h('div', { class: 'note', style: { fontSize: '14px', color: '#1f2633' }, text: msg }), [
        { label: 'やめる', onClick: function () { res(false); } },
        { label: okLabel || 'OK', primary: true, onClick: function () { res(true); } }
      ], { enterOk: true });
    });
  };

  UI.prompt = function (title, label, value) {
    return new Promise(function (res) {
      var inp = h('input', { type: 'text', value: value || '', style: { width: '100%', padding: '7px', border: '1px solid #d9dde5', borderRadius: '6px' } });
      var done = false;
      UI.modal(title, h('div', null, [h('div', { class: 'note', text: label }), inp]), [
        { label: 'やめる' },
        { label: 'OK', primary: true, onClick: function () { done = true; res(inp.value); } }
      ], { enterOk: true, onClose: function () { if (!done) res(null); } });
    });
  };

  UI.menu = function (x, y, items) {
    var old = document.querySelector('.menu');
    if (old) old.remove();
    var m = h('div', { class: 'menu' });
    items.forEach(function (it) {
      if (it === '-') { m.appendChild(h('hr')); return; }
      m.appendChild(h('button', { text: it.label, onclick: function () { m.remove(); it.onClick(); } }));
    });
    document.body.appendChild(m);
    var r = m.getBoundingClientRect();
    m.style.left = Math.min(x, window.innerWidth - r.width - 8) + 'px';
    m.style.top = Math.min(y, window.innerHeight - r.height - 8) + 'px';
    setTimeout(function () {
      document.addEventListener('mousedown', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off, true); } }, true);
    }, 0);
  };

  /* ---------- 入力欄（設定パネル用） ---------- */
  UI.row = function (label, control, unit) {
    return h('div', { class: 'row' }, [h('label', { text: label }), control, unit ? h('span', { class: 'unit', text: unit }) : null]);
  };
  /* 数字の欄。何も指定しなければマイナスは入れられない（線の太さ・大きさ・余白など）。
     マイナスも使う欄（回転・上下のずれ・字間など）は o.neg = true。o.min・o.max を外れた数字は、端の数字にする */
  UI.num = function (value, onchange, o) {
    o = o || {};
    var min = o.min != null ? o.min : (o.neg ? null : 0), max = o.max;
    var i = h('input', { type: 'number', value: value == null ? '' : value, step: o.step || 1, min: min, max: max });
    i.addEventListener('change', function () {
      var v = parseFloat(i.value);
      if (isNaN(v)) return;
      if (min != null && v < min) v = min;
      if (max != null && v > max) v = max;
      if (String(v) !== i.value) i.value = v;
      onchange(v);
    });
    return i;
  };
  UI.text = function (value, onchange, o) {
    o = o || {};
    var i = h(o.multi ? 'textarea' : 'input', { type: 'text', placeholder: o.placeholder || '' });
    i.value = value || '';
    i.addEventListener(o.live ? 'input' : 'change', function () { onchange(i.value); });
    return i;
  };
  UI.select = function (value, options, onchange) {
    var s = h('select');
    options.forEach(function (o) {
      var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o;
      var op = h('option', { value: v, text: l });
      if (String(v) === String(value)) op.selected = true;
      s.appendChild(op);
    });
    s.addEventListener('change', function () { onchange(s.value); });
    return s;
  };
  /* o.emptyLabel：「指定なし」のボタンの名前（例：透明）。o.emptyHex：指定なしのときに色の欄に出す色 */
  /* 色を選ぶ欄：色の四角をクリックすると、下に「上のバーの文字の色」の候補が並び、そこから選べる。
     「ほかの色…」で、好きな色を指定する画面を開く */
  UI.paletteProvider = null;   // 候補の色を返す関数（編集画面が入れる）
  var openPop = null;
  function closePop() { if (openPop) { openPop.remove(); openPop = null; } }
  document.addEventListener('pointerdown', function (e) { if (openPop && !openPop.contains(e.target) && !e.target.closest('.colorbtn')) closePop(); }, true);
  window.addEventListener('blur', closePop);
  UI.color = function (value, onchange, allowEmpty, o) {
    o = o || {};
    var wrap = h('span', { class: 'colorfield', style: { display: 'inline-flex', gap: '4px', alignItems: 'center' } });
    var c = h('input', { type: 'color', class: 'colorpick-hidden', value: toHex(value) || o.emptyHex || '#000000', tabindex: -1 });
    var btn = h('button', { type: 'button', class: 'colorbtn' });
    function show(v) { btn.style.background = toHex(v) || o.emptyHex || '#000000'; }
    show(value);
    c.addEventListener('input', function () { show(c.value); onchange(c.value); });
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      if (openPop && openPop._for === btn) { closePop(); return; }
      closePop();
      var pal = [];
      try { pal = UI.paletteProvider ? UI.paletteProvider() || [] : []; } catch (er) { pal = []; }
      var pop = h('div', { class: 'colorpop' });
      pop._for = btn;
      pal.forEach(function (col) {
        var sw = h('button', { type: 'button', class: 'sw', title: col, style: { background: col } });
        sw.addEventListener('click', function () { c.value = toHex(col) || c.value; show(col); onchange(toHex(col) || col); closePop(); });
        pop.appendChild(sw);
      });
      var more = h('button', { type: 'button', class: 'btn small', text: 'ほかの色…' });
      more.addEventListener('click', function () { closePop(); try { if (c.showPicker) { c.showPicker(); return; } } catch (er) { /* 古いブラウザー */ } c.click(); });
      pop.appendChild(more);
      document.body.appendChild(pop);
      var r = btn.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
      var left = Math.min(Math.max(4, r.left), window.innerWidth - pw - 4), top = r.bottom + 4;
      if (top + ph > window.innerHeight - 4) top = Math.max(4, r.top - ph - 4);
      pop.style.left = left + 'px'; pop.style.top = top + 'px';
      openPop = pop;
      if (!pal.length) { closePop(); try { if (c.showPicker) { c.showPicker(); return; } } catch (er) { /* 古いブラウザー */ } c.click(); }
    });
    wrap.appendChild(btn);
    wrap.appendChild(c);
    wrap.setValue = function (v) { c.value = toHex(v) || o.emptyHex || '#000000'; show(v); };
    if (allowEmpty) {
      var lab = o.emptyLabel || '自動';
      var b = h('button', { class: 'btn small', text: value ? lab : lab + '✓', title: o.emptyLabel ? o.emptyLabel + '（色を付けない）' : '指定なし（デザインの色を使う）' });
      b.addEventListener('click', function () { onchange(''); });
      wrap.appendChild(b);
    }
    return wrap;
  };
  UI.check = function (value, label, onchange) {
    var i = h('input', { type: 'checkbox' });
    i.checked = !!value;
    i.addEventListener('change', function () { onchange(i.checked); });
    return h('div', { class: 'row check' }, [h('label', { class: 'c' }, [i, label])]);
  };
  UI.fontSelect = function (value, onchange, allowEmpty) {
    var opts = (allowEmpty ? [['', '（標準）']] : []).concat(SA.FONTS.map(function (f) { return [f[0], f[0]]; }));
    if (value && !SA.FONTS.some(function (f) { return f[0] === value; })) opts.push([value, value]);
    opts.push(['__other', 'その他（名前を入力）…']);
    var s = UI.select(value || '', opts, function (v) {
      if (v === '__other') {
        UI.prompt('フォント名', 'パソコンに入っているフォントの名前を入力してください（例：HG丸ｺﾞｼｯｸM-PRO）', '').then(function (n) { if (n) onchange(n.trim()); else s.value = value || ''; });
      } else onchange(v);
    });
    return s;
  };

  function toHex(c) {
    if (!c) return '';
    if (/^#[0-9a-f]{6}$/i.test(c)) return c;
    if (/^#[0-9a-f]{3}$/i.test(c)) return '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    var m = String(c).match(/rgba?\((\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) return '#' + [m[1], m[2], m[3]].map(function (x) { return ('0' + parseInt(x, 10).toString(16)).slice(-2); }).join('');
    return '';
  }
  UI.toHex = toHex;

  /* パスでオブジェクトの値を読む・書く（設定画面用） */
  UI.getPath = function (o, path) { return path.split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); };
  UI.setPath = function (o, path, v) {
    var ks = path.split('.'), last = ks.pop();
    var t = ks.reduce(function (a, k) { if (a[k] == null) a[k] = {}; return a[k]; }, o);
    t[last] = v;
  };
})();
