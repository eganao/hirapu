/* ひらぷ：発表（2）マウスカーソル・時刻の表示と、その設定の画面 */
(function () {
  'use strict';
  var SA = window.SA, PI = SA.presentParts;
  var Presenter = PI.Presenter;

  var CURSOR_STYLES = [['normal', 'いつもの'], ['arrow', '矢印'], ['dot', '丸（レーザー風）'], ['ring', '輪']];
  var CURSOR_COLORS = ['#FF3B30', '#FF9500', '#FFD60A', '#34C759', '#0A84FF', '#BF5AF2', '#FF2D95', '#FFFFFF', '#111111'];
  /* カーソルの絵と、指している点（ホットスポット）の位置 */
  function cursorShape(c) {
    var s = Math.max(16, Math.min(240, +c.size || 64)), col = c.color || '#FF3B30';
    if (c.style === 'arrow') {
      var w = s * 26 / 38, edge = /^#?f{3,6}$/i.test(col.replace('#', '')) ? '#1a1a1a' : '#ffffff';
      return { w: w, h: s, hx: s * 2 / 38, hy: s * 2 / 38,
        html: '<svg viewBox="0 0 26 38" width="' + w + '" height="' + s + '" style="display:block;overflow:visible;filter:drop-shadow(0 ' + Math.max(1, s / 30) + 'px ' + Math.max(2, s / 14) + 'px rgba(0,0,0,.45))"><path d="M2 2 L2 31 L9.5 24 L15 36 L20.5 33.5 L15.2 22 L25 22 Z" fill="' + col + '" stroke="' + edge + '" stroke-width="2" stroke-linejoin="round"/></svg>' };
    }
    if (c.style === 'ring') {
      var bw = Math.max(3, s * 0.09);
      return { w: s, h: s, hx: s / 2, hy: s / 2,
        html: '<div style="width:' + s + 'px;height:' + s + 'px;border-radius:50%;box-sizing:border-box;border:' + bw + 'px solid ' + col + ';background:' + PI.hexRgba(col, 0.12) + ';box-shadow:0 0 0 1.5px rgba(255,255,255,.85),0 0 ' + (s / 6) + 'px rgba(0,0,0,.35),inset 0 0 0 1.5px rgba(255,255,255,.85)"></div>' };
    }
    // dot：中心がはっきりして、まわりが光る丸
    return { w: s, h: s, hx: s / 2, hy: s / 2,
      html: '<div style="width:' + s + 'px;height:' + s + 'px;border-radius:50%;background:radial-gradient(circle,' + col + ' 0 28%,' + PI.hexRgba(col, 0.55) + ' 40%,' + PI.hexRgba(col, 0.18) + ' 58%,transparent 72%)"></div>' };
  }
  /* ---------- 時刻：スライドの上に、いまの時刻を小さく出す（発表している画面だけ。受講生の画面には出さない） ----------
     設定はマウスカーソルの設定といっしょに覚える（SA.getCursorPref().clock）。T キーで表示・非表示 */
  var CLOCK_DEF = { on: false, fmt: 'hm', pos: 'tr', margin: 16, size: 28, color: '#FFFFFF', bold: true, bg: 'dark', op: 0.9 };
  var CLOCK_FMTS = [['hm', '14:05'], ['hms', '14:05:30'], ['ampm', '午後2:05'], ['date', '12/11（金）14:05']];
  var CLOCK_POS = [['tl', '左上'], ['tc', '上の中央'], ['tr', '右上'], ['bl', '左下'], ['bc', '下の中央'], ['br', '右下']];
  var CLOCK_COLORS = ['#FFFFFF', '#1A1A1A', '#666666', '#2F5597', '#C00000', '#FFD166'];
  function clockPref() {
    var c = SA.getCursorPref();
    var k = c.clock = c.clock || {};
    Object.keys(CLOCK_DEF).forEach(function (x) { if (k[x] == null) k[x] = CLOCK_DEF[x]; });
    return k;
  }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function clockText(fmt, d) {
    var hm = d.getHours() + ':' + two(d.getMinutes());
    if (fmt === 'hms') return hm + ':' + two(d.getSeconds());
    if (fmt === 'ampm') return (d.getHours() < 12 ? '午前' : '午後') + (d.getHours() % 12) + ':' + two(d.getMinutes());
    if (fmt === 'date') return (d.getMonth() + 1) + '/' + d.getDate() + '（' + '日月火水木金土'.charAt(d.getDay()) + '）' + hm;
    return hm;
  }
  Presenter.prototype.clockStyle = function () {
    var c = clockPref(), el = this.clockEl, st = el.style, m = Math.max(0, +c.margin || 0) + 'px';
    el.classList.toggle('on', !!c.on);
    if (this.clockBtn) this.clockBtn.classList.toggle('on', !!c.on);
    st.fontSize = Math.max(10, Math.min(160, +c.size || 28)) + 'px';
    st.fontWeight = c.bold ? 'bold' : 'normal';
    st.color = c.color;
    st.opacity = String(Math.max(0.1, Math.min(1, +c.op || 1)));
    st.background = c.bg === 'dark' ? 'rgba(0,0,0,.55)' : c.bg === 'light' ? 'rgba(255,255,255,.8)' : 'transparent';
    // 背景なしのときは、どの色のスライドの上でも読めるように、細い影を付ける
    st.textShadow = c.bg === 'none' ? (/^#?(f|e|d)/i.test(String(c.color).replace('#', '')) ? '0 0 3px rgba(0,0,0,.8),0 0 1px rgba(0,0,0,.9)' : '0 0 3px rgba(255,255,255,.9),0 0 1px rgba(255,255,255,1)') : 'none';
    st.top = st.bottom = st.left = st.right = ''; st.transform = '';
    var p = c.pos || 'tr';
    if (p.charAt(0) === 't') st.top = m; else st.bottom = m;
    if (p.charAt(1) === 'l') st.left = m; else if (p.charAt(1) === 'r') st.right = m; else { st.left = '50%'; st.transform = 'translateX(-50%)'; }
    this.clockTick();
  };
  // 秒が変わるところで書きかえる（表示していないときは止める）
  Presenter.prototype.clockTick = function () {
    var self = this, c = clockPref();
    clearTimeout(this.clockT);
    if (!c.on || this.closed) return;
    var d = new Date();
    this.clockEl.textContent = clockText(c.fmt, d);
    this.clockT = setTimeout(function () { self.clockTick(); }, 1000 - d.getMilliseconds() + 5);
  };
  Presenter.prototype.setClock = function (patch, quiet) {
    var c = clockPref();
    Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
    this.clockStyle();
    this.setCursor({}, true);   // マウスカーソルの設定といっしょに覚える
    if (!quiet && this.clockPanel.classList.contains('on')) this.drawClockPanel();
  };
  /* T キー：時刻の表示・非表示 */
  Presenter.prototype.clockToggle = function () {
    var on = !clockPref().on, jb = this.jumpBox, self = this;
    this.setClock({ on: on });
    if (!this.jumpBuf) {
      jb.textContent = on ? '時刻を表示します（T で消す）' : '時刻を消しました（T で表示）';
      jb.classList.add('on');
      clearTimeout(this.clockMsgT);
      this.clockMsgT = setTimeout(function () { if (!self.jumpBuf) jb.classList.remove('on'); }, 1500);
    }
  };
  Presenter.prototype.toggleClockPanel = function () {
    var on = !this.clockPanel.classList.contains('on');
    if (on && this.curPanel.classList.contains('on')) this.toggleCursorPanel();
    if (on && this.subPanelOn()) this.toggleSubPanel();
    this.clockPanel.classList.toggle('on', on);
    if (on) { this.drawClockPanel(); this.placePanels(); }
    this.hudVis(null);
  };
  Presenter.prototype.drawClockPanel = function () {
    var self = this, c = clockPref(), P = this.clockPanel;
    function btn(label, on, fn, cls) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.className = (cls || '') + (on ? ' on' : '');
      b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
      return b;
    }
    function row(label, el) { var r = document.createElement('div'); r.className = 'r'; var l = document.createElement('span'); l.className = 'lb'; l.textContent = label; r.appendChild(l); r.appendChild(el); return r; }
    function group(items) { var g = document.createElement('div'); g.className = 'g'; items.forEach(function (x) { g.appendChild(x); }); return g; }
    // つまみと「−」「＋」（nudge ずつ）
    function range(key, min, max, step, unit, conv, nudge) {
      var rng = document.createElement('input');
      rng.type = 'range'; rng.min = min; rng.max = max; rng.step = step;
      var v0 = conv ? Math.round(c[key] * 100) : c[key];
      rng.value = v0;
      var val = document.createElement('span');
      val.className = 'v'; val.textContent = v0 + unit;
      function set(v) { var o = {}; o[key] = conv ? v / 100 : v; self.setClock(o, true); }
      rng.addEventListener('input', function () { val.textContent = rng.value + unit; set(+rng.value); });
      var bump = function (d) { var v = Math.max(min, Math.min(max, Math.round(+rng.value + d))); rng.value = v; val.textContent = v + unit; set(v); };
      var minus = btn('−', false, function () { bump(-nudge); }, 'nd'), plus = btn('＋', false, function () { bump(nudge); }, 'nd');
      minus.title = nudge + unit + ' 小さく'; plus.title = nudge + unit + ' 大きく';
      return [minus, rng, plus, val];
    }
    var keepScroll = P.scrollTop;
    P.innerHTML = '';
    var head = document.createElement('div');
    head.className = 'hd';
    head.innerHTML = '<b>時刻</b>';
    head.appendChild(btn('✕', false, function () { self.toggleClockPanel(); }, 'x'));
    P.appendChild(head);
    P.appendChild(row('表示', group([btn('表示する', !!c.on, function () { self.setClock({ on: true }); }), btn('表示しない', !c.on, function () { self.setClock({ on: false }); })])));
    P.appendChild(row('表示の仕方', group(CLOCK_FMTS.map(function (x) { return btn(x[1], c.fmt === x[0], function () { self.setClock({ fmt: x[0] }); }); }))));
    P.appendChild(row('場所', group(CLOCK_POS.map(function (x) { return btn(x[1], c.pos === x[0], function () { self.setClock({ pos: x[0] }); }); }))));
    P.appendChild(row('端からの距離', group(range('margin', 0, 200, 1, 'px', false, 1))));
    P.appendChild(row('大きさ', group(range('size', 10, 120, 1, 'px', false, 1))));
    var sws = CLOCK_COLORS.map(function (col) {
      var b = btn('', String(c.color).toUpperCase() === col, function () { self.setClock({ color: col }); }, 'sw');
      b.style.background = col; b.title = col;
      return b;
    });
    var pick = document.createElement('input');
    pick.type = 'color'; pick.value = /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#FFFFFF'; pick.title = 'ほかの色';
    pick.addEventListener('input', function () { self.setClock({ color: pick.value.toUpperCase() }, true); });
    pick.addEventListener('change', function () { self.setClock({ color: pick.value.toUpperCase() }); });
    P.appendChild(row('文字の色', group(sws.concat([pick, btn('太字', !!c.bold, function () { self.setClock({ bold: !c.bold }); })]))));
    P.appendChild(row('背景', group([['none', 'なし'], ['dark', '黒（半透明）'], ['light', '白（半透明）']].map(function (x) { return btn(x[1], c.bg === x[0], function () { self.setClock({ bg: x[0] }); }); }))));
    P.appendChild(row('濃さ', group(range('op', 20, 100, 10, '%', true, 10))));
    var note = document.createElement('div');
    note.className = 'nt';
    note.textContent = 'T キーでも表示・非表示を切り替えられます。時刻は発表している画面にだけ出ます（受講生の画面には出ません）。この設定は次の発表でも使います。';
    P.appendChild(note);
    P.scrollTop = keepScroll;
  };

  /* カーソルの設定を画面に反映する */
  Presenter.prototype.applyCursor = function () {
    var c = SA.getCursorPref(), custom = c.style !== 'normal';
    this.ov.classList.toggle('cur-custom', custom);
    if (!custom) { this.curEl.classList.remove('on'); this.curEl.innerHTML = ''; this.curShape = null; return; }
    this.curShape = cursorShape(c);
    this.curEl.innerHTML = this.curShape.html;
    if (this.curXY) this.placeCursor(this.curXY[0], this.curXY[1]);
  };
  Presenter.prototype.placeCursor = function (x, y) {
    var sh = this.curShape;
    if (!sh) return;
    this.curEl.style.transform = 'translate3d(' + (x - sh.hx) + 'px,' + (y - sh.hy) + 'px,0)';
  };
  Presenter.prototype.moveCursor = function (e) {
    var c = SA.getCursorPref(), self = this;
    var r = this.ov.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    this.curXY = [x, y];
    clearTimeout(this.curT);
    if (c.style === 'normal' || !this.curShape) return;
    // 操作のボタンや一覧、設定の画面、入力欄の上では、ふつうのカーソルにする
    if (e.target.closest && e.target.closest('.sa-hud,.sa-curpanel,.sa-grid.on,.sa-qpanel,.qp-ov,input,textarea,select,iframe')) { this.curEl.classList.remove('on'); return; }
    this.placeCursor(x, y);
    this.curEl.classList.add('on');
    var sec = +c.hide || 0;
    if (sec > 0) this.curT = setTimeout(function () { self.curEl.classList.remove('on'); }, sec * 1000);
  };
  Presenter.prototype.setCursor = function (patch, quiet) {
    var c = SA.getCursorPref();
    Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
    if (c.style !== 'normal') c.last = c.style;
    this.applyCursor();
    if (this.curPanel.classList.contains('on')) this.drawCursorPanel();
    clearTimeout(this.curSaveT);
    this.curSaveT = setTimeout(function () { SA.cursorSave(SA.clone(c)).catch(function () { /* 保存できなくても、この発表ではそのまま使う */ }); }, 400);
    if (!quiet) { this.curEl.classList.toggle('on', c.style !== 'normal' && !!this.curXY); }
  };
  /* M キー：いつものカーソルと、選んだ形のカーソルを切り替える */
  Presenter.prototype.toggleCursor = function () {
    var c = SA.getCursorPref(), to = c.style === 'normal' ? (c.last && c.last !== 'normal' ? c.last : 'arrow') : 'normal';
    this.setCursor({ style: to });
    var name = CURSOR_STYLES.filter(function (x) { return x[0] === to; })[0][1], jb = this.jumpBox, self = this;
    if (!this.jumpBuf) {
      jb.textContent = 'マウスカーソル：' + name;
      jb.classList.add('on');
      clearTimeout(this.jumpT);
      this.jumpT = setTimeout(function () { if (!self.jumpBuf) jb.classList.remove('on'); }, 1400);
    }
  };
  /* 設定の小さな画面（形・大きさ・色・消えるまでの時間） */
  Presenter.prototype.toggleCursorPanel = function () {
    var on = !this.curPanel.classList.contains('on');
    if (on && this.subPanel.classList.contains('on')) this.toggleSubPanel();
    if (on && this.clockPanel.classList.contains('on')) this.toggleClockPanel();
    this.curPanel.classList.toggle('on', on);
    if (on) this.drawCursorPanel();
    this.hudVis(null);
  };
  Presenter.prototype.drawCursorPanel = function () {
    var self = this, c = SA.getCursorPref(), P = this.curPanel;
    function btn(label, on, fn, cls) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.className = (cls || '') + (on ? ' on' : '');
      b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
      return b;
    }
    function row(label, el) { var r = document.createElement('div'); r.className = 'r'; var l = document.createElement('span'); l.className = 'lb'; l.textContent = label; r.appendChild(l); r.appendChild(el); return r; }
    function group(items) { var g = document.createElement('div'); g.className = 'g'; items.forEach(function (x) { g.appendChild(x); }); return g; }
    P.innerHTML = '';
    var head = document.createElement('div');
    head.className = 'hd';
    head.innerHTML = '<b>マウスカーソル</b>';
    head.appendChild(btn('✕', false, function () { self.toggleCursorPanel(); }, 'x'));
    P.appendChild(head);
    P.appendChild(row('形', group(CURSOR_STYLES.map(function (x) { return btn(x[1], c.style === x[0], function () { self.setCursor({ style: x[0] }); }); }))));
    var rng = document.createElement('input');
    rng.type = 'range'; rng.min = 24; rng.max = 200; rng.step = 4; rng.value = c.size;
    var val = document.createElement('span');
    val.className = 'v'; val.textContent = c.size + 'px';
    rng.addEventListener('input', function () { val.textContent = rng.value + 'px'; self.setCursor({ size: +rng.value }, true); });
    // 「−」「＋」：4px ずつ（つまみと同じ刻み）
    var bump = function (d) { self.setCursor({ size: Math.max(24, Math.min(200, Math.round((+c.size || PI.CURSOR_DEF.size) + d))) }, true); };
    var minus = btn('−', false, function () { bump(-4); }, 'nd'), plus = btn('＋', false, function () { bump(4); }, 'nd');
    minus.title = '4px 小さく'; plus.title = '4px 大きく';
    P.appendChild(row('大きさ', group([minus, rng, plus, val])));
    var cols = CURSOR_COLORS.map(function (col) {
      var b = btn('', String(c.color).toUpperCase() === col, function () { self.setCursor({ color: col }); }, 'sw');
      b.style.background = col;
      b.title = col;
      return b;
    });
    var pick = document.createElement('input');
    pick.type = 'color'; pick.value = /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#ff3b30';
    pick.title = 'ほかの色';
    pick.addEventListener('input', function () { self.setCursor({ color: pick.value }, true); });
    P.appendChild(row('色', group(cols.concat([pick]))));
    P.appendChild(row('止めたとき', group([[0, '消さない'], [3, '3秒で消す'], [10, '10秒'], [30, '30秒']].map(function (x) { return btn(x[1], (+c.hide || 0) === x[0], function () { self.setCursor({ hide: x[0] }); }); }))));
    var hp = c.hudPos, corner = function (fx, fy) { return fx === 0 && fy === 1 ? !hp : !!hp && hp.fx === fx && hp.fy === fy; };
    P.appendChild(row('ボタンの場所', group([[0, 1, '左下'], [1, 1, '右下'], [0, 0, '左上'], [1, 0, '右上']].map(function (x) { return btn(x[2], corner(x[0], x[1]), function () { self.setHudCorner(x[0], x[1]); self.drawCursorPanel(); }); }))));
    var hs = c.hudShow === 'move' ? 'move' : 'near';
    P.appendChild(row('ボタンを出す', group([['near', 'マウスを近づけたとき'], ['move', 'マウスを動かしたとき']].map(function (x) { return btn(x[1], hs === x[0], function () { self.setCursor({ hudShow: x[0] }); }); }))));
    var note = document.createElement('div');
    note.className = 'nt';
    note.textContent = (c.style === 'normal' ? '「いつもの」以外を選ぶと、大きなカーソルになります。M キーで切り替えられます。' : 'M キーで「いつもの」カーソルと切り替えられます。この設定は次の発表でも使います。') +
      ' ボタンは、左端の「⋮⋮」をドラッグしても好きな場所に動かせます（ダブルクリックで左下に戻ります）。「マウスを近づけたとき」にすると、ボタンのある画面の角のあたりにマウスを持っていったときだけ、ボタンが出ます。';
    P.appendChild(note);
  };
})();
