/* ひらぷ：発表（1）全画面表示・次へと前へ・左下のボタン・スライド一覧・キー操作・書き出したHTMLでの起動
   （2）マウスカーソル・時刻 → present-tools.js ／（3）字幕（音声入力） → present-subtitle.js
   書き出したHTMLにも、この3つのファイルが入る（export.js の EXPORT_JS） */
(function () {
  'use strict';
  var SA = window.SA;
  /* 発表の画面は、役割ごとにファイルを分けている（present.js・present-tools.js・present-subtitle.js）。
     ファイルどうしで使い合うものは PI に入れる */
  var PI = SA.presentParts = {};

  /* =========================================================
     発表のときのマウスカーソル（大きさ・色・形を変えられる。説明するときに目立たせる）
     style：normal＝いつものカーソル（動かさないと消える）／arrow＝矢印／dot＝丸（レーザーポインター風）／ring＝輪
     hide：動かさないときに消すまでの秒数（0＝消さない）。last：M キーで切り替えるときの形
     アプリではプリセットに、書き出したHTMLではブラウザに覚えておく
     ========================================================= */
  var CURSOR_DEF = { style: 'arrow', size: 76, color: '#FF3B30', hide: 0, last: 'arrow' };   // 既定：赤い大きな矢印（止めても消さない）
  SA.cursorDefaults = function () { return SA.clone(CURSOR_DEF); };
  SA.cursorPref = null;
  SA.getCursorPref = function () {
    if (!SA.cursorPref) {
      var saved = null;
      try { saved = JSON.parse(localStorage.getItem('sa-cursor') || 'null'); } catch (e) { /* 無視 */ }
      SA.cursorPref = SA.merge(SA.merge(SA.cursorDefaults(), window.SA_CURSOR || {}), saved || {});
    }
    return SA.cursorPref;
  };
  // 保存のしかた（アプリでは dialogs.js がプリセットに保存するものに置き換える）
  SA.cursorSave = function (c) { try { localStorage.setItem('sa-cursor', JSON.stringify(c)); } catch (e) { /* 無視 */ } return Promise.resolve(); };
  function hexRgba(hex, a) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    var n = m ? parseInt(m[1], 16) : 0xFF3B30;
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function Presenter(project, opts) {
    this.p = project;
    this.o = opts || {};
    this.ctx = SA.computeContext(project);
    this.infos = {};
    this.vis = this.ctx.visible;
    if (!this.vis.length) { alert('表示できるスライドがありません。'); return; }
    var start = this.o.startIndex || 0;
    var vi = this.vis.indexOf(start);
    if (vi < 0) { vi = 0; for (var i = 0; i < this.vis.length; i++) if (this.vis[i] >= start) { vi = i; break; } }
    this.vi = vi;
    this.step = 0;
    this.subLines = [];
    this.subInterim = '';
    this.build();
    this.go(vi, 'start', true);
    // 「発表を始めたら、字幕も始める」にしているとき
    if (SA.getSubtitlePref().auto) this.subStart(true);
  }

  Presenter.prototype.info = function (idx) {
    if (!this.infos[idx]) {
      this.infos[idx] = SA.slideEvents(this.p, idx, this.ctx);
      // 受講生とつないでいないときは、クイズのスライドは表紙だけ（「次へ」でそのまま次のスライドへ）
      if (this.p.slides[idx].type === 'quiz' && !this.o.live) this.infos[idx] = { units: [], events: [], initial: 0 };
    }
    return this.infos[idx];
  };

  Presenter.prototype.build = function () {
    var self = this;
    SA.render.applyBulletCss(this.p);
    var ov = this.ov = document.createElement('div');
    ov.className = 'sa-present';
    ov.tabIndex = -1;
    ov.innerHTML = '<div class="sa-stage"><div class="sa-slidebox"></div><div class="sa-livelayer"></div><div class="sa-sub"><div class="sa-sub-in"></div></div><div class="sa-clock"></div></div><div class="sa-curtain"></div>' +
      '<div class="sa-hud"><span class="sa-hudgrip" data-noadvance title="ドラッグでボタンの場所を動かせます（ダブルクリックで左下に戻す）">⋮⋮</span><button data-a="prev" title="前へ（←）">◀</button><span class="pg"></span><button data-a="next" title="次へ（→）">▶</button>' +
      '<button data-a="grid" title="スライド一覧">▦</button><button data-a="cursor" title="マウスカーソルの大きさ・色（M で切り替え）">🖱</button>' +
      '<button data-a="sub" class="sa-subbtn" title="字幕（音声入力）の設定（S で始める・止める）">🎤</button><button data-a="clock" class="sa-clockbtn" title="時刻の表示・設定（T で表示・非表示）">🕒</button>' + (this.o.onExit ? '<button data-a="exit" title="終了（Esc）">✕</button>' : '') + '</div>' +
      '<div class="sa-jump"></div><div class="sa-substat"></div><div class="sa-grid"></div><div class="sa-curpanel" data-noadvance></div><div class="sa-curpanel sa-subpanel" data-noadvance></div><div class="sa-curpanel sa-clockpanel" data-noadvance></div><div class="sa-cursor"></div>';
    (this.o.container || document.body).appendChild(ov);
    this.stage = ov.querySelector('.sa-stage');
    this.slideBox = ov.querySelector('.sa-slidebox');
    this.liveLayer = ov.querySelector('.sa-livelayer');
    this.hud = ov.querySelector('.sa-hud');
    this.curtain = ov.querySelector('.sa-curtain');
    this.jumpBox = ov.querySelector('.sa-jump');
    this.grid = ov.querySelector('.sa-grid');
    this.curEl = ov.querySelector('.sa-cursor');
    this.curPanel = ov.querySelector('.sa-curpanel');
    this.subEl = ov.querySelector('.sa-sub');
    this.subIn = ov.querySelector('.sa-sub-in');
    this.subPanel = ov.querySelector('.sa-subpanel');
    this.subStat = ov.querySelector('.sa-substat');
    this.clockEl = ov.querySelector('.sa-clock');
    this.clockPanel = ov.querySelector('.sa-clockpanel');
    this.clockBtn = ov.querySelector('.sa-clockbtn');
    this.jumpBuf = '';
    this.applyCursor();
    this.subStyle();
    this.clockStyle();
    this.initHudDrag();

    this.onKey = function (e) { self.key(e); };
    this.onResize = function () { self.fit(); };
    this.onFs = function () {
      if (!document.fullscreenElement && self.o.exitOnFullscreenEnd && self.wasFull) self.exit();
      self.wasFull = !!document.fullscreenElement;
    };
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('fullscreenchange', this.onFs);

    ov.addEventListener('click', function (e) {
      if (Date.now() < (self.noClickUntil || 0) || e.target.closest('[data-noadvance]')) return;
      var b = e.target.closest('button[data-a]');
      if (b) { e.stopPropagation(); self.action(b.getAttribute('data-a')); return; }
      if (e.target.closest('.sa-grid')) return;
      if (e.target.closest('.sa-qr.on')) { if (!e.target.closest('.card') && self.o.live) self.o.live.key('q'); return; }
      if (e.target.closest('a,iframe,.sa-youtube,.sa-video')) return;
      self.next();
    });
    ov.addEventListener('contextmenu', function (e) { e.preventDefault(); if (e.target.closest('[data-noadvance],.sa-qr.on')) return; self.prev(); });
    var lastWheel = 0;
    ov.addEventListener('wheel', function (e) {
      if (self.grid.classList.contains('on') || e.target.closest('[data-noadvance]')) return;
      var now = Date.now();
      if (now - lastWheel < 350 || Math.abs(e.deltaY) < 20) return;
      lastWheel = now;
      if (e.deltaY > 0) self.next(); else self.prev();
    }, { passive: true });
    var hideT = null;
    ov.addEventListener('mousemove', function (e) {
      // show-ui：マウスのカーソルや、動かせる枠の印を出す（止めて 2.2 秒で消す）。ボタンを出すかは hudVis で決める
      ov.classList.add('show-ui');
      clearTimeout(hideT);
      hideT = setTimeout(function () { ov.classList.remove('show-ui'); }, 2200);
      self.hudVis(e);
      self.moveCursor(e);
    });
    ov.addEventListener('mouseleave', function () { self.curEl.classList.remove('on'); self.hudVis(null); });
    // 動画（iframe）の上では、ふつうのカーソルになるので、こちらのカーソルは隠す
    ov.addEventListener('mouseover', function (e) { if (e.target.tagName === 'IFRAME') self.curEl.classList.remove('on'); });
    // 動画の中をクリックしたあと、キー操作をスライドに戻す
    this.onBlur = function () {
      setTimeout(function () {
        var a = document.activeElement;
        if (a && a.tagName === 'IFRAME') {
          setTimeout(function () { try { a.blur(); } catch (e2) { /* 無視 */ } window.focus(); ov.focus(); }, 1500);
        }
      }, 0);
    };
    window.addEventListener('blur', this.onBlur);

    if (this.o.fullscreen !== false && ov.requestFullscreen) {
      ov.requestFullscreen().then(function () { self.wasFull = true; }).catch(function () { /* 全画面にできない環境ではそのまま表示 */ });
    }
    ov.focus();
    this.fit();
    if (this.o.live) this.o.live.attach(this);
    this.applyHud();
    // 始めたときだけ、ボタンの場所が分かるように少しのあいだ出す
    this.hudShowFor(3000);
  };

  /* ---------- ボタン（前へ・次へ・一覧など）を出すとき ----------
     near（はじめの設定）：マウスがボタンの近く（ボタンのまわりと、ボタンのある画面の端・角のあたり）に来たときだけ出す。
       スライドの上でマウスを動かして指し示しても、ボタンは出ない。
     move：これまでどおり、マウスを動かしたら出す（止めて 2.2 秒で消す）。
     設定の画面（マウスカーソル・字幕・時刻）を開いているあいだと、ボタンを動かしているあいだは出したまま。
     見えていないときのボタンは押せない（見えないボタンを押して、思わぬ操作にならないように） */
  var HUD_NEAR = 70, HUD_EDGE = 110;
  Presenter.prototype.hudZoneHas = function (x, y) {
    var r = this.hud.getBoundingClientRect(), o = this.ov.getBoundingClientRect();
    var l = r.left - HUD_NEAR, t = r.top - HUD_NEAR, rr = r.right + HUD_NEAR, b = r.bottom + HUD_NEAR;
    // 画面の端の近くにあるときは、その端まで広げる（角にマウスを持っていけば出る）
    if (r.left - o.left < HUD_EDGE) l = o.left - 1;
    if (o.right - r.right < HUD_EDGE) rr = o.right + 1;
    if (r.top - o.top < HUD_EDGE) t = o.top - 1;
    if (o.bottom - r.bottom < HUD_EDGE) b = o.bottom + 1;
    return x >= l && x <= rr && y >= t && y <= b;
  };
  Presenter.prototype.anyPanelOn = function () {
    return [this.curPanel, this.subPanel, this.clockPanel].some(function (p) { return p && p.classList.contains('on'); });
  };
  Presenter.prototype.hudVis = function (e) {
    if (!this.ov || this.closed) return;
    var self = this, mode = SA.getCursorPref().hudShow === 'move' ? 'move' : 'near';
    this.hudXY = e ? [e.clientX, e.clientY] : null;
    var keep = this.anyPanelOn() || this.hud.classList.contains('dragging');
    clearTimeout(this.hudHideT);
    if (keep) { this.ov.classList.add('show-hud'); return; }
    var show = !!e && (mode === 'move' || this.hudZoneHas(e.clientX, e.clientY));
    if (!show) {
      if (!this.ov.classList.contains('show-hud')) return;
      // 近くから離れたら、少しして消す（ボタンの上にマウスがあるあいだは消さない）
      this.hudHideT = setTimeout(function () { if (!self.hudHovered()) self.ov.classList.remove('show-hud'); }, mode === 'move' ? 2200 : 400);
      return;
    }
    this.ov.classList.add('show-hud');
    // 動かさないまま置いておいたら消す（ボタンの上にあるあいだは消さない）
    var idle = function () { if (self.hudHovered() || self.anyPanelOn()) { self.hudHideT = setTimeout(idle, 1500); return; } self.ov.classList.remove('show-hud'); };
    this.hudHideT = setTimeout(idle, mode === 'move' ? 2200 : 3000);
  };
  // いまマウスがボタンの上にあるか（最後にマウスを動かした位置で調べる）
  Presenter.prototype.hudHovered = function () {
    var p = this.hudXY;
    if (!p) return false;
    var r = this.hud.getBoundingClientRect();
    return p[0] >= r.left && p[0] <= r.right && p[1] >= r.top && p[1] <= r.bottom;
  };
  Presenter.prototype.hudShowFor = function (ms) {
    var self = this;
    this.ov.classList.add('show-hud');
    clearTimeout(this.hudHideT);
    this.hudHideT = setTimeout(function () { if (!self.hudHovered() && !self.anyPanelOn()) self.ov.classList.remove('show-hud'); }, ms);
  };

  /* ---------- 左下のボタン（前へ・次へ・一覧など）の場所 ----------
     左端の「⋮⋮」をドラッグすると動かせる（ダブルクリックで左下に戻す）。マウスカーソルの設定の「ボタンの場所」でも選べる。
     場所は、動かせる範囲の中の割合（fx：0＝左端〜1＝右端、fy：0＝上端〜1＝下端）で覚える（画面の大きさが変わっても同じあたりに出す） */
  var HUD_MARGIN = 14;
  Presenter.prototype.initHudDrag = function () {
    var self = this, grip = this.hud.querySelector('.sa-hudgrip');
    grip.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      var r = self.hud.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, moved = false;
      try { grip.setPointerCapture(e.pointerId); } catch (er) { /* 無視 */ }
      self.hud.classList.add('dragging');
      function mv(ev) {
        var o = self.ov.getBoundingClientRect();
        moved = true;
        self.placeHud(ev.clientX - dx - o.left, ev.clientY - dy - o.top);
      }
      function up() {
        grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
        self.hud.classList.remove('dragging');
        self.noClickUntil = Date.now() + 300;   // ドラッグのあとのクリックで、スライドを進めない
        if (moved) self.saveHud();
        self.hudShowFor(1500);
      }
      grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    });
    grip.addEventListener('dblclick', function (e) { e.stopPropagation(); self.setHudCorner(0, 1); });
  };
  // 左上の角を (x, y)（発表画面の中の位置、px）に置く。画面からはみ出さないようにする
  Presenter.prototype.placeHud = function (x, y) {
    var W = this.ov.clientWidth, H = this.ov.clientHeight, w = this.hud.offsetWidth, hh = this.hud.offsetHeight;
    x = Math.max(4, Math.min(W - w - 4, x)); y = Math.max(4, Math.min(H - hh - 4, y));
    var st = this.hud.style;
    st.left = Math.round(x) + 'px'; st.top = Math.round(y) + 'px'; st.right = 'auto'; st.bottom = 'auto';
    this.placePanels();
  };
  Presenter.prototype.saveHud = function () {
    var W = this.ov.clientWidth, H = this.ov.clientHeight, w = this.hud.offsetWidth, hh = this.hud.offsetHeight;
    var x = this.hud.offsetLeft, y = this.hud.offsetTop;
    var aw = W - w - 2 * HUD_MARGIN, ah = H - hh - 2 * HUD_MARGIN, SNAP = 30;
    var fx = aw > 0 ? (x - HUD_MARGIN) / aw : 0, fy = ah > 0 ? (y - HUD_MARGIN) / ah : 1;
    // 端の近く（30px 以内）で離したら、端にそろえる
    if (aw > 0) { if (x - HUD_MARGIN < SNAP) fx = 0; else if (HUD_MARGIN + aw - x < SNAP) fx = 1; }
    if (ah > 0) { if (y - HUD_MARGIN < SNAP) fy = 0; else if (HUD_MARGIN + ah - y < SNAP) fy = 1; }
    var c = SA.getCursorPref();
    c.hudPos = { fx: Math.round(Math.max(0, Math.min(1, fx)) * 1000) / 1000, fy: Math.round(Math.max(0, Math.min(1, fy)) * 1000) / 1000 };
    if (c.hudPos.fx === 0 && c.hudPos.fy === 1) delete c.hudPos;   // 左下（はじめの場所）
    this.setCursor({}, true);
    this.applyHud();
  };
  Presenter.prototype.setHudCorner = function (fx, fy) {
    var c = SA.getCursorPref();
    if (fx === 0 && fy === 1) delete c.hudPos; else c.hudPos = { fx: fx, fy: fy };
    this.applyHud();
    this.setCursor({}, true);   // 覚える
  };
  Presenter.prototype.applyHud = function () {
    if (!this.hud) return;
    var p = SA.getCursorPref().hudPos, st = this.hud.style;
    if (!p) { st.left = st.top = st.right = st.bottom = ''; this.placePanels(); return; }
    var W = this.ov.clientWidth, H = this.ov.clientHeight, w = this.hud.offsetWidth, hh = this.hud.offsetHeight;
    this.placeHud(HUD_MARGIN + (+p.fx || 0) * Math.max(0, W - w - 2 * HUD_MARGIN), HUD_MARGIN + (p.fy == null ? 1 : +p.fy) * Math.max(0, H - hh - 2 * HUD_MARGIN));
  };
  // マウスカーソル・字幕の設定の画面を、ボタンの近くに出す（ボタンが下半分なら上に、上半分なら下に。左右はボタンのある側にそろえる）
  Presenter.prototype.placePanels = function () {
    if (!this.curPanel) return;
    var W = this.ov.clientWidth, H = this.ov.clientHeight;
    var x = this.hud.offsetLeft, y = this.hud.offsetTop, w = this.hud.offsetWidth, hh = this.hud.offsetHeight;
    var custom = !!SA.getCursorPref().hudPos, low = y + hh / 2 > H / 2, left = x + w / 2 <= W / 2;
    [this.curPanel, this.subPanel, this.clockPanel].forEach(function (pn) {
      var s = pn.style, sub = pn.classList.contains('sa-subpanel');
      if (!custom) { s.left = s.right = s.top = s.bottom = s.maxHeight = ''; return; }
      if (left) { s.left = Math.max(HUD_MARGIN, x) + 'px'; s.right = 'auto'; } else { s.right = Math.max(HUD_MARGIN, W - x - w) + 'px'; s.left = 'auto'; }
      if (sub) {
        // 字幕の設定は縦に長いので、ボタンが下半分なら画面の上から、上半分ならボタンの下から出す
        if (low) { s.top = HUD_MARGIN + 'px'; s.bottom = 'auto'; s.maxHeight = Math.max(160, y - HUD_MARGIN - 10) + 'px'; }
        else { s.top = (y + hh + 10) + 'px'; s.bottom = 'auto'; s.maxHeight = Math.max(160, H - y - hh - 10 - HUD_MARGIN) + 'px'; }
      } else if (low) { s.bottom = (H - y + 10) + 'px'; s.top = 'auto'; s.maxHeight = ''; }
      else { s.top = (y + hh + 10) + 'px'; s.bottom = 'auto'; s.maxHeight = ''; }
    });
  };

  Presenter.prototype.fit = function () {
    var w = this.ov.clientWidth || window.innerWidth, h = this.ov.clientHeight || window.innerHeight;
    // 字幕を「スライドの下」に出すときは、帯の分だけスライドを小さくして、スライドと帯を上下の中央に置く
    var band = this.subBand(), H = SA.H + band;
    var s = Math.min(w / SA.W, h / H);
    this.scale = s;
    this.stage.style.transform = 'translate(' + ((w - SA.W * s) / 2) + 'px,' + ((h - H * s) / 2) + 'px) scale(' + s + ')';
    if (this.hud) this.applyHud();   // 画面の大きさが変わったら、ボタンを同じあたりに置き直す
  };

  Presenter.prototype.go = function (vi, how, initial) {
    var idx = this.vis[vi];
    var info = this.info(idx);
    this.vi = vi;
    this.step = how === 'end' ? info.events.length : info.initial;
    var dom = SA.render.slide(this.p, idx, { mode: 'present', ctx: this.ctx, state: SA.stateAt(info, this.step), assetBase: this.o.assetBase, assetMap: this.o.assetMap });
    dom.classList.add('sa-enter');
    this.slideBox.innerHTML = '';
    this.slideBox.appendChild(dom);
    this.dom = dom;
    // 「スライドを出したら自動で再生」の動画
    dom.querySelectorAll('video[data-autoplay]').forEach(function (v) { try { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (er) { /* 無視 */ } });
    if (this.o.onSlide) this.o.onSlide(this, idx, dom);   // 書き出したHTML：クイズのスライドに「解答する」ボタンを付ける
    if (how !== 'end' && dom._focused && dom._focused.length) this.effect(dom._focused);
    this.updateHud();
    this.notify(idx);
  };

  Presenter.prototype.notify = function (idx) {
    if (this.o.live) this.o.live.publish(idx, this.step);
    if (this.o.onChange) this.o.onChange(idx, this.step, this.info(idx).events.length);
  };

  Presenter.prototype.setStep = function (k, forward) {
    var idx = this.vis[this.vi], info = this.info(idx);
    var prev = SA.stateAt(info, this.step);
    this.step = k;
    var st = SA.stateAt(info, k);
    var dom = this.dom;
    dom.querySelectorAll('.sa-blank,.sa-boxblank').forEach(function (b) {
      var on = !!st.revealed[b.getAttribute('data-bid')];
      b.classList.toggle('sa-rev', on);
    });
    var focused = SA.render.applyFocus(dom, this.p, this.p.slides[idx], st);
    if (forward && focused && focused.length && st.focus !== prev.focus) this.effect(focused);
    this.updateHud();
    this.notify(idx);
  };

  Presenter.prototype.effect = function (ps) { SA.playEffect(this.p, ps); };

  /* 強調の動き（揺れる・大きくなるなど）を段落につける */
  SA.playEffect = function (project, ps) {
    var a = SA.normalizeAnim(project.anim, project.design);
    var fx = a.effect;
    if (!a.on || !fx || fx === 'none' || !ps) return;
    ps.forEach(function (p) {
      ['shake', 'pop', 'glow', 'slide', 'rise'].forEach(function (k) { p.classList.remove('fx-' + k); });
      void p.offsetWidth;
      p.classList.add('fx-' + fx);
      p.addEventListener('animationend', function h() { p.classList.remove('fx-' + fx); p.removeEventListener('animationend', h); });
    });
  };

  Presenter.prototype.next = function () {
    if (this.curtain.className !== 'sa-curtain') { this.curtain.className = 'sa-curtain'; return; }
    var info = this.info(this.vis[this.vi]);
    if (this.step < info.events.length) this.setStep(this.step + 1, true);
    else if (this.vi < this.vis.length - 1) this.go(this.vi + 1, 'start');
    else this.flash('最後のスライドです');
  };
  Presenter.prototype.prev = function () {
    if (this.curtain.className !== 'sa-curtain') { this.curtain.className = 'sa-curtain'; return; }
    var info = this.info(this.vis[this.vi]);
    if (this.step > info.initial) this.setStep(this.step - 1, false);
    else if (this.vi > 0) this.go(this.vi - 1, 'end');
  };

  Presenter.prototype.flash = function (msg, ms) {
    var j = this.jumpBox;
    j.textContent = msg;
    j.classList.add('on');
    clearTimeout(this.flashT);
    this.flashT = setTimeout(function () { j.classList.remove('on'); }, ms || 1200);
  };

  Presenter.prototype.updateHud = function () {
    var idx = this.vis[this.vi];
    this.hud.querySelector('.pg').textContent = (this.ctx.pageOf[idx] || '-') + ' / ' + this.ctx.total;
  };

  Presenter.prototype.action = function (a) {
    if (a === 'next') this.next();
    else if (a === 'prev') this.prev();
    else if (a === 'exit') this.exit();
    else if (a === 'grid') this.toggleGrid();
    else if (a === 'full') this.toggleFull();
    else if (a === 'cursor') this.toggleCursorPanel();
    else if (a === 'sub') this.toggleSubPanel();
    else if (a === 'clock') this.toggleClockPanel();
  };

  Presenter.prototype.toggleFull = function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (this.ov.requestFullscreen) this.ov.requestFullscreen().catch(function () { /* 無視 */ });
  };

  Presenter.prototype.toggleGrid = function () {
    var self = this, g = this.grid;
    if (g.classList.contains('on')) { g.classList.remove('on'); g.innerHTML = ''; this.ov.focus(); return; }
    g.innerHTML = '';
    var sc = 0.18;
    this.vis.forEach(function (idx, vi) {
      var cell = document.createElement('div');
      cell.className = 'sa-grid-cell' + (vi === self.vi ? ' cur' : '');
      var holder = document.createElement('div');
      holder.className = 'sa-grid-thumb';
      holder.style.width = SA.W * sc + 'px';
      holder.style.height = SA.H * sc + 'px';
      var dom = SA.render.slide(self.p, idx, { mode: 'thumb', ctx: self.ctx, assetBase: self.o.assetBase, assetMap: self.o.assetMap });
      dom.style.transform = 'scale(' + sc + ')';
      holder.appendChild(dom);
      cell.appendChild(holder);
      var lab = document.createElement('div');
      lab.className = 'sa-grid-label';
      lab.textContent = (self.ctx.pageOf[idx]) + '. ' + (self.p.slides[idx].heading || self.p.slides[idx].sectionTitle || self.p.meta.title || '').replace(/\s*\n\s*/g, ' ');
      cell.appendChild(lab);
      cell.addEventListener('click', function (e) { e.stopPropagation(); g.classList.remove('on'); g.innerHTML = ''; self.go(vi, 'start'); self.ov.focus(); });
      g.appendChild(cell);
    });
    g.classList.add('on');
    var cur = g.querySelector('.cur');
    if (cur) cur.scrollIntoView({ block: 'center' });
  };


  Presenter.prototype.key = function (e) {
    if (!this.ov || !document.body.contains(this.ov)) return;
    var k = e.key;
    if (e.altKey || e.metaKey) return;
    if (e.ctrlKey) { if (k === 'r' || k === 'R') e.preventDefault(); return; }
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
    // 字幕・カーソルの設定の中のボタンでは、Enter・Space はそのボタンを押す（スライドを進めない）
    if (t && t.tagName === 'BUTTON' && t.closest && t.closest('[data-noadvance]') && (k === 'Enter' || k === ' ' || k === 'Spacebar')) return;
    if (this.ov.querySelector('.qp-ov')) return;   // クイズに答えているあいだは、スライドを動かさない（キーはクイズの画面で使う）
    if (this.grid.classList.contains('on')) {
      if (k === 'Escape' || k === 'g' || k === 'G') { e.preventDefault(); this.toggleGrid(); }
      return;
    }
    if (/^[0-9]$/.test(k)) {
      this.jumpBuf += k;
      this.jumpBox.textContent = this.jumpBuf + ' ページへ（Enter）';
      this.jumpBox.classList.add('on');
      e.preventDefault();
      return;
    }
    if (this.o.live && (k === 'q' || k === 'Q' || k === 'c' || k === 'C' || k === 'x' || k === 'X') && this.o.live.key(k === 'C' ? 'c' : k === 'X' ? 'x' : k)) { e.preventDefault(); e.stopPropagation(); return; }
    var handled = true;
    // 記述の回答のカードが入りきらないときは、まず続きのカードを見せる（いちばん下まで見たら次のスライドへ）
    var pageDir = /^(ArrowRight|ArrowDown|PageDown| |n|N)$/.test(k) || (k === 'Enter' && !this.jumpBuf) ? 1 : /^(ArrowLeft|ArrowUp|PageUp|Backspace|p|P)$/.test(k) ? -1 : 0;
    if (pageDir && this.o.live && SA.quiz && SA.quiz.scrollView && SA.quiz.scrollView(this, pageDir)) { e.preventDefault(); return; }
    switch (k) {
      case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': case 'n': case 'N':
        this.next(); break;
      case 'Enter':
        if (this.jumpBuf) {
          var pg = parseInt(this.jumpBuf, 10), self = this;
          this.jumpBuf = '';
          this.jumpBox.classList.remove('on');
          var target = -1;
          this.vis.forEach(function (idx, vi) { if (self.ctx.pageOf[idx] === pg) target = vi; });
          if (target >= 0) this.go(target, 'start');
        } else this.next();
        break;
      case 'ArrowLeft': case 'ArrowUp': case 'PageUp': case 'Backspace': case 'p': case 'P':
        this.prev(); break;
      case 'Home': this.go(0, 'start'); break;
      case 'End': this.go(this.vis.length - 1, 'start'); break;
      case 'b': case 'B': case '.':
        this.curtain.className = this.curtain.className === 'sa-curtain black' ? 'sa-curtain' : 'sa-curtain black'; break;
      case 'w': case 'W': case ',':
        this.curtain.className = this.curtain.className === 'sa-curtain white' ? 'sa-curtain' : 'sa-curtain white'; break;
      case 'f': case 'F': this.toggleFull(); break;
      case 'F5': break; // 発表中に押しても再読み込みしない
      case 'g': case 'G': this.toggleGrid(); break;
      case 'm': case 'M': this.toggleCursor(); break;
      case 's': case 'S': this.subToggle(); break;
      case 'h': case 'H': this.subMute(); break;
      case 't': case 'T': this.clockToggle(); break;
      case 'Escape':
        if (this.curPanel.classList.contains('on')) { this.toggleCursorPanel(); break; }
        if (this.clockPanel.classList.contains('on')) { this.toggleClockPanel(); break; }
        if (this.subPanelOn()) { this.toggleSubPanel(); break; }
        if (this.jumpBuf) { this.jumpBuf = ''; this.jumpBox.classList.remove('on'); }
        else if (this.o.onExit) this.exit();
        break;
      default: handled = false;
    }
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  };

  Presenter.prototype.exit = function () {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.clockT);
    this.subStop(false);
    this.subMeterStop();
    if (this.subDevWatch && navigator.mediaDevices && navigator.mediaDevices.removeEventListener) navigator.mediaDevices.removeEventListener('devicechange', this.subDevWatch);
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('fullscreenchange', this.onFs);
    if (document.fullscreenElement) document.exitFullscreen().catch(function () { /* 無視 */ });
    var idx = this.vis[this.vi];
    if (this.o.live) this.o.live.detach();
    this.ov.remove();
    if (this.o.onExit) this.o.onExit(idx);
  };

  SA.Presenter = Presenter;

  /* 書き出したHTMLを開いたとき */
  SA.startStandalone = function () {
    var p = SA.upgradeProject(window.SA_PROJECT);
    var assets = window.SA_ASSETS || {};
    // 中に入れた動画は、長い文字（data: URL）のままだと重いので、ブラウザーの中のファイル（blob: URL）にしておく
    // （終わるまでに始めても、そのまま再生できる）
    Object.keys(assets).forEach(function (k) {
      var v = assets[k];
      if (typeof v !== 'string' || v.indexOf('data:video/') !== 0 && v.indexOf('data:application/octet-stream') !== 0 || !window.fetch || !window.URL) return;
      fetch(v).then(function (r) { return r.blob(); }).then(function (b) { assets[k] = URL.createObjectURL(b); }).catch(function () { /* data: URL のまま使う */ });
    });
    var hash = parseInt((location.hash || '').replace('#', ''), 10);
    var startBtn = document.getElementById('sa-start');
    function begin(full) {
      if (startBtn) startBtn.style.display = 'none';
      var ctx = SA.computeContext(p);
      var start = 0;
      if (hash) ctx.visible.forEach(function (i) { if (ctx.pageOf[i] === hash) start = i; });
      // クイズ：書き出したときに答えつきの問題（window.SA_QUIZ）が入っていれば、そのスライドで「解答する」ボタンから自分で解ける
      var quiz = window.SA_QUIZ || null;
      var onSlide = quiz && SA.quizPlay ? function (pr, idx, dom) { SA.quizPlay.decorate(pr, p.slides[idx], dom, quiz, assets); } : null;
      new Presenter(p, { assetMap: assets, startIndex: start, fullscreen: full, onSlide: onSlide, onChange: function (i) { history.replaceState(null, '', '#' + (ctx.pageOf[i] || 1)); } });
    }
    if (startBtn) {
      startBtn.querySelector('.go-full').addEventListener('click', function () { begin(true); });
      startBtn.querySelector('.go-win').addEventListener('click', function () { begin(false); });
    } else begin(false);
  };

  /* 発表の画面のほかのファイル（present-*.js）から使うもの */
  PI.CURSOR_DEF = CURSOR_DEF;
  PI.hexRgba = hexRgba;
  PI.Presenter = Presenter;
})();
