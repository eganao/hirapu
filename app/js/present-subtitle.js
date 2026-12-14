/* ひらぷ：発表（3）字幕（音声入力）と、その設定の画面 */
(function () {
  'use strict';
  var SA = window.SA, PI = SA.presentParts;
  var Presenter = PI.Presenter;


  /* =========================================================
     字幕（音声入力）：話した言葉を文字にして、発表画面に出す（聞こえにくい参加者への情報保障）
     ブラウザーの音声認識（Chrome・Edge の SpeechRecognition）を使う。音声はブラウザーの会社のサーバーで文字にされる
     pos：below＝スライドの下に帯を作る（スライドを少し小さくして、字幕でスライドを隠さない）／bottom・top＝スライドに重ねる
     lines：見せる行数（新しい言葉が下に足され、古い行は上に押し出される）／clear：話し終えてから消すまでの秒数（0＝消さない）
     アプリではプリセットに、書き出したHTMLではブラウザに覚えておく
     ========================================================= */
  var SUB_DEF = { auto: false, micId: '', micLabel: '', pos: 'below', margin: 24, width: 94, align: 'center', lines: 2, font: 'BIZ UDPゴシック', size: 44, bold: true,
    color: '#FFFFFF', outlineW: 3, outline: '#000000', bg: '#000000', bgOp: 0.85, clear: 0, lang: 'ja-JP' };
  SA.subtitleDefaults = function () { return SA.clone(SUB_DEF); };
  SA.subtitlePref = null;
  SA.getSubtitlePref = function () {
    if (!SA.subtitlePref) {
      var saved = null;
      try { saved = JSON.parse(localStorage.getItem('sa-subtitle') || 'null'); } catch (e) { /* 無視 */ }
      // 書き出したHTMLに入れた設定（作った人の設定）からは、見た目だけを使う。自動で始めるかどうかは、見る人が決める
      var emb = SA.clone(window.SA_SUBTITLE || {});
      delete emb.auto; delete emb.micId; delete emb.micLabel;
      SA.subtitlePref = SA.merge(SA.merge(SA.subtitleDefaults(), emb), saved || {});
    }
    return SA.subtitlePref;
  };
  SA.subtitleSave = function (c) { try { localStorage.setItem('sa-subtitle', JSON.stringify(c)); } catch (e) { /* 無視 */ } return Promise.resolve(); };
  var SUB_POS = [['below', 'スライドの下（スライドを少し小さくする）'], ['bottom', 'スライドの下のほうに重ねる'], ['top', 'スライドの上のほうに重ねる']];
  var SUB_COLORS = ['#FFFFFF', '#FFFF00', '#00FFFF', '#7CFC00', '#FFB3C6', '#000000'];
  var SUB_EDGE = ['#000000', '#FFFFFF', '#1F3864', '#7A0000'];
  var SUB_BG = ['#000000', '#1F3864', '#333333', '#FFFFFF'];
  // 字幕の文字を、背景の左右の端からこれだけ離す（左揃えで先頭の文字や縁取りが切れたり、端に詰まって見えたりしないように）
  var SUB_SIDE = 20;
  var SUB_SAMPLE = ['字幕の見本です。話した言葉が、ここに文字で表示されます。', '新しい言葉は下に足され、古い行は上に押し出されます。'];
  function clampN(v, a, b, d) { v = +v; return isNaN(v) ? d : Math.max(a, Math.min(b, v)); }
  /* 縁取り：文字のまわりに影を重ねる（どのブラウザーでもきれいに出る） */
  function outlineShadow(w, col) {
    w = clampN(w, 0, 12, 0);
    if (!w) return 'none';
    var out = [], n = w > 4 ? 24 : 16;
    [w, w / 2].forEach(function (r, ri) {
      var m = ri ? 8 : n;
      for (var i = 0; i < m; i++) {
        var a = Math.PI * 2 * i / m;
        out.push((Math.round(Math.cos(a) * r * 10) / 10) + 'px ' + (Math.round(Math.sin(a) * r * 10) / 10) + 'px 0 ' + col);
      }
    });
    return out.join(',');
  }
  /* ---- 字幕に使うマイク ----
     ブラウザーの音声認識は、ふつうはパソコンの「既定のマイク」で聞き取る。
     Chrome 133 からは、マイクの音（MediaStreamTrack）を start(track) で渡せるので、選んだマイクで聞き取れる。
     そのブラウザーができるかは、start に数字を渡してみて確かめる（できるブラウザーは型が違うと TypeError で断る。
     できないブラウザーは引数を無視して聞き取りを始めるので、すぐに止める） */
  function speechTrackOK(R) {
    if (SA.speechTrackOK != null) return SA.speechTrackOK;
    var ok = false, r = null;
    try { r = new R(); r.start(0); } catch (e) { ok = !!(e && e.name === 'TypeError'); }
    if (r && !ok) { try { r.abort(); } catch (e) { /* 無視 */ } }
    SA.speechTrackOK = ok;
    return ok;
  }
  function stopStream(st) { if (st) st.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* 無視 */ } }); }
  function realMics(list) {
    var seen = {};
    return (list || []).filter(function (d) {
      if (d.kind !== 'audioinput' || d.deviceId === 'default' || d.deviceId === 'communications' || seen[d.deviceId]) return false;
      seen[d.deviceId] = true;
      return true;
    });
  }
  /* 選んだマイクの音を取り出す。番号（deviceId）が変わっていたら（差し直したときなど）、同じ名前のマイクを探す。見つからなければ null */
  function openMic(c) {
    var md = navigator.mediaDevices;
    function open(id) { return md.getUserMedia({ audio: { deviceId: { exact: id } } }); }
    return open(c.micId).catch(function (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw e;
      return md.enumerateDevices().then(function (list) {
        var d = realMics(list).filter(function (x) { return x.label && x.label === c.micLabel; })[0];
        if (!d) return null;
        c.micId = d.deviceId;
        return open(d.deviceId);
      });
    });
  }
  function micName(label) { return String(label || '').replace(/^(既定|Default)\s*-\s*/, ''); }

  /* 字幕の帯の高さ（スライドの座標。pos が below のとき、スライドの下にとる） */
  function subBoxH(c) { var size = clampN(c.size, 10, 120, 44); return Math.round(clampN(c.lines, 1, 6, 2) * size * 1.4 + size * 0.5); }


  /* ---------- 字幕（音声入力） ---------- */
  // 帯の高さ（スライドの下に出すときだけ。字幕を出しているか、設定の画面で見本を見ているとき）
  Presenter.prototype.subBand = function () {
    var c = SA.getSubtitlePref();
    // 字幕を一時的に隠しているあいだは、帯もなくして、スライドをもとの大きさにする（動画を大きく見せる）
    if (c.pos !== 'below' || !((this.subOn && !this.subMuted) || this.subPanelOn())) return 0;
    return subBoxH(c);
  };
  Presenter.prototype.subPanelOn = function () { return !!(this.subPanel && this.subPanel.classList.contains('on')); };
  /* 字幕の見た目（場所・幅・行数・フォント・色・縁取り・背景） */
  Presenter.prototype.subStyle = function () {
    var c = SA.getSubtitlePref(), el = this.subEl, inn = this.subIn;
    if (!el) return;
    var size = clampN(c.size, 10, 120, 44), lines = clampN(c.lines, 1, 6, 2), wPct = clampN(c.width, 30, 100, 94);
    var bg = PI.hexRgba(c.bg || '#000000', clampN(c.bgOp, 0, 1, 0.85)), pad = Math.round(size * 0.25);
    var textH = Math.round(lines * size * 1.4), w = Math.round(SA.W * wPct / 100);
    el.className = 'sa-sub pos-' + (c.pos === 'top' || c.pos === 'bottom' ? c.pos : 'below');
    var st = el.style;
    st.fontFamily = SA.fontCss(c.font) || SA.FONTS[0][1];
    st.fontSize = size + 'px';
    st.fontWeight = c.bold ? 'bold' : 'normal';
    st.color = c.color || '#FFFFFF';
    st.textShadow = outlineShadow(c.outlineW, c.outline || '#000000');
    st.textAlign = c.align === 'left' ? 'left' : 'center';
    inn.style.height = textH + 'px';
    if (c.pos === 'top' || c.pos === 'bottom') {
      // スライドに重ねる：決めた幅の箱を、上か下から「端からの距離」のところに置く（言葉がないときは消える）
      var m = clampN(c.margin, 0, 300, 24);
      st.left = Math.round((SA.W - w) / 2) + 'px'; st.width = w + 'px'; st.height = 'auto';
      st.top = c.pos === 'top' ? m + 'px' : 'auto';
      st.bottom = c.pos === 'bottom' ? m + 'px' : 'auto';
      st.padding = pad + 'px 0';
      st.background = bg;
      inn.style.width = '100%';
      inn.style.padding = '0 ' + Math.max(SUB_SIDE, Math.round(size * 0.4) + 5) + 'px';   // 大きい文字は、文字の大きさに合わせて広めに
    } else {
      // スライドの下の帯：帯いっぱいに背景、文字は決めた幅の中に
      st.left = '0'; st.width = SA.W + 'px'; st.top = SA.H + 'px'; st.bottom = 'auto';
      st.height = subBoxH(c) + 'px'; st.padding = '0';
      st.background = bg;
      inn.style.width = Math.min(w, SA.W) + 'px';
      inn.style.padding = '0 ' + SUB_SIDE + 'px';
    }
    this.subRender();
  };
  /* 字幕の文字：確定した言葉は1つずつ行にして、いま話している途中の言葉をそのあとに出す。
     箱の高さを行数分にして下にそろえるので、古い行は上に押し出されて見えなくなる */
  Presenter.prototype.subRender = function () {
    var inn = this.subIn;
    if (!inn) return;
    // 1つの言葉は少なくとも1行になるので、見せる行数の分だけあれば足りる
    var n = clampN(SA.getSubtitlePref().lines, 1, 6, 2);
    var lines = this.subLines.slice(-n), interim = !!this.subInterim;
    if (interim) lines.push(this.subInterim);
    var sample = !lines.length && (!this.subOn || this.subMuted) && this.subPanelOn();
    if (sample) lines = SUB_SAMPLE.slice();
    var kids = inn.children;
    lines.forEach(function (t, i) {
      var d = kids[i];
      if (!d) { d = document.createElement('div'); inn.appendChild(d); }
      var cls = 'ln' + (sample ? ' sample' : interim && i === lines.length - 1 ? ' it' : '');
      if (d.className !== cls) d.className = cls;
      if (d.textContent !== t) d.textContent = t;
    });
    while (inn.children.length > lines.length) inn.removeChild(inn.lastChild);
    var show = (this.subOn && !this.subMuted) || sample;
    this.subEl.classList.toggle('on', show);
    this.subEl.classList.toggle('empty', !lines.length);
  };
  /* 話し終えてから決めた秒数がたったら、字幕を消す（0＝消さない） */
  Presenter.prototype.subTouch = function () {
    var self = this, sec = clampN(SA.getSubtitlePref().clear, 0, 600, 0);
    clearTimeout(this.subClearT);
    if (sec > 0) this.subClearT = setTimeout(function () { self.subLines = []; self.subInterim = ''; self.subRender(); }, sec * 1000);
  };
  Presenter.prototype.subStatus = function (msg) {
    this.subMsg = msg || '';
    this.subBadge();
    if (this.subPanelOn()) this.drawSubPanel();
  };
  /* 右下の小さな知らせ：聞き取りがうまくいかないとき（赤）。字幕を一時的に隠しているとき（灰色。見ている人にも、わざと止めていることが分かるように） */
  Presenter.prototype.subBadge = function () {
    var muted = this.subOn && this.subMuted && !this.subMsg;
    var text = this.subMsg ? '🎤 ' + this.subMsg : muted ? '🎤 字幕を一時的に隠しています（H キーで戻します）' : '';
    this.subStat.textContent = text;
    this.subStat.classList.toggle('on', !!text);
    this.subStat.classList.toggle('mute', muted);
  };
  /* 字幕を一時的に隠す・戻す（H キー）：聞き取りは続けたまま、字幕だけを出さない（授業で動画を流すときなど）。
     隠しているあいだに聞き取った言葉は使わない（動画の音声などが、戻したときに出ないように） */
  Presenter.prototype.subMute = function (on) {
    if (!this.subOn) { this.flash('字幕はオフです（S キーで始めます）', 1500); return; }
    this.subMuted = on == null ? !this.subMuted : !!on;
    this.subLines = []; this.subInterim = '';
    clearTimeout(this.subClearT);
    this.hud.querySelector('.sa-subbtn').classList.toggle('muted', this.subMuted);
    this.fit();
    this.subRender();
    this.subBadge();
    this.flash(this.subMuted ? '字幕を隠しました（聞き取りは続けています。H キーで戻します）' : '字幕をまた表示します', 1800);
    if (this.subPanelOn()) this.drawSubPanel();
  };
  Presenter.prototype.subToggle = function () { if (this.subOn) this.subStop(true); else this.subStart(); };
  Presenter.prototype.subStart = function (auto) {
    var R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) {
      this.flash('このブラウザーでは音声入力を使えません（Google Chrome か Microsoft Edge で使えます）', 4000);
      if (this.subPanelOn()) this.drawSubPanel();
      return;
    }
    this.subOn = true;
    this.subMuted = false;
    this.subLive = false;
    this.subStartFails = 0;
    this.subAnnounce = !auto;   // 「字幕：オン」は、聞き取りが本当に始まってから出す
    this.subLines = []; this.subInterim = '';
    this.subStatus('');
    this.hud.querySelector('.sa-subbtn').classList.add('on');
    this.fit();
    this.subRender();
    this.subPrepareListen();
    if (this.subPanelOn()) this.drawSubPanel();
  };
  /* 字幕に使うマイクを用意する（選んでいなければ、パソコンの既定のマイク＝何もしない）。
     選んだマイクが使えないときは、既定のマイクで聞き取って、そのことを知らせる（subMicNote）。
     返すもの（Promise）：true＝これがいちばん新しい用意（聞き取りを始めてよい）。
       false＝用意しているあいだにマイクを選び直した・字幕を止めたなど（古い用意なので、聞き取りを始めない） */
  Presenter.prototype.subPrepareMic = function () {
    var self = this, c = SA.getSubtitlePref(), md = navigator.mediaDevices;
    var R = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.subReleaseMic();
    this.subMicNote = '';
    var tok = this.subMicTok = {};
    if (!c.micId || !md || !md.getUserMedia || !R) return Promise.resolve(true);
    var name = '「' + (micName(c.micLabel) || '選んだマイク') + '」';
    function current() { return self.subMicTok === tok && self.subOn && !self.closed; }
    function note(msg) {
      self.subMicNote = msg;
      if (self.subOn && !self.closed) self.flash(msg, 7000);
      if (self.subPanelOn()) self.drawSubPanel();
    }
    return openMic(c).then(function (st) {
      if (!current()) { stopStream(st); return false; }
      if (!st) { note('マイク' + name + 'が見つからないため、パソコンの既定のマイクで聞き取っています（つなぎ直したら、🎤 の設定でマイクを選び直してください）'); return true; }
      if (!speechTrackOK(R)) {
        stopStream(st);
        note('このブラウザーでは、字幕に使うマイクを選べません。パソコンの既定のマイクで聞き取っています（Chrome を新しくするか、Windows の設定で既定のマイクを変えてください）');
        return true;
      }
      self.subStream = st;
      // 聞き取りの途中でマイクが外れたとき（受信機を抜いたなど）は、次に始め直すときにもう一度探す（なければ既定のマイクにして知らせる）
      self.subTrack = st.getAudioTracks()[0] || null;
      if (self.subPanelOn()) self.drawSubPanel();
      return true;
    }).catch(function (e) {
      if (!current()) return false;
      note('マイク' + name + 'を使えませんでした（' + ((e && e.name) || e) + '）。パソコンの既定のマイクで聞き取っています');
      return true;
    });
  };
  /* マイクを用意してから聞き取りを始める。用意しているあいだにマイクを選び直したときは、
     古いほうの用意では始めない（いちばん新しく選んだマイクの用意が、聞き取りを始める） */
  Presenter.prototype.subPrepareListen = function () {
    var self = this;
    return this.subPrepareMic().then(function (latest) { if (latest && self.subOn && !self.closed && !self.rec) self.subListen(); });
  };
  Presenter.prototype.subReleaseMic = function () {
    this.subMicTok = null;
    stopStream(this.subStream);
    this.subStream = null;
    this.subTrack = null;
  };
  /* マイクを変えたとき：いまの聞き取りを止めて、新しいマイクで始め直す */
  Presenter.prototype.subRestartMic = function () {
    if (!this.subOn) return;
    clearTimeout(this.subT);
    var r = this.rec;
    this.rec = null;
    if (r) { r.onend = null; r.onresult = null; r.onerror = null; try { r.abort(); } catch (e) { /* 無視 */ } }
    this.subLive = false;
    this.subPrepareListen();
  };
  Presenter.prototype.subStop = function (byUser) {
    var was = this.subOn;
    this.subOn = false;
    this.subMuted = false;
    this.subLive = false;
    clearTimeout(this.subT); clearTimeout(this.subClearT);
    var rec = this.rec;
    this.rec = null;
    if (rec) { rec.onend = null; rec.onresult = null; rec.onerror = null; try { rec.abort(); } catch (e) { /* 無視 */ } }
    this.subReleaseMic();
    this.subMicNote = '';
    this.subLines = []; this.subInterim = '';
    if (this.hud) { this.hud.querySelector('.sa-subbtn').classList.remove('on'); this.hud.querySelector('.sa-subbtn').classList.remove('muted'); }
    if (this.subStat) this.subStatus('');
    if (this.closed) return;
    this.fit();
    this.subRender();
    if (byUser && was) this.flash('字幕：オフ', 1200);
  };
  /* 聞き取りを始める。ブラウザーの音声認識は、しばらく話さないときなどに止まるので、字幕がオンのあいだは続けて始め直す */
  Presenter.prototype.subListen = function () {
    var self = this, c = SA.getSubtitlePref();
    var R = window.SpeechRecognition || window.webkitSpeechRecognition;
    var rec = new R();
    this.rec = rec;
    rec.lang = c.lang || 'ja-JP';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    var err = '', done = [], hid = [];
    // 確定した結果は、まだ行にしていないものだけを足す（done に番号を覚える）。
    // 途中の言葉は、いまの未確定の結果ぜんぶからつくる（変わった後ろの部分だけ届いても、前の部分が消えないように）
    // 字幕を隠しているあいだに届いた区間は、番号を覚えておき（hid）、字幕を戻したあとに確定しても出さない
    //（動画の音声などが、戻したあとに字幕に出ないように）
    rec.onresult = function (e) {
      if (self.rec !== rec) return;
      var it = '', muted = self.subMuted;
      for (var i = 0; i < e.results.length; i++) {
        var r = e.results[i], t = (r[0] && r[0].transcript) || '';
        if (muted) hid[i] = true;
        if (hid[i]) { if (r.isFinal) done[i] = true; continue; }
        if (r.isFinal) {
          if (done[i]) continue;
          done[i] = true;
          t = t.replace(/^\s+|\s+$/g, '');
          if (t) self.subLines.push(t);
        } else it += t;
      }
      // 字幕を隠しているあいだは、聞き取った言葉を使わない
      if (muted) { self.subInterim = ''; self.subFails = 0; if (self.subMsg) self.subStatus(''); return; }
      if (self.subLines.length > 40) self.subLines = self.subLines.slice(-20);
      self.subInterim = it.replace(/^\s+|\s+$/g, '');
      self.subFails = 0;
      if (self.subMsg) self.subStatus('');
      self.subRender();
      self.subTouch();
    };
    rec.onerror = function (e) {
      if (self.rec !== rec) return;
      err = e.error || 'error';
      var fatal = { 'not-allowed': 'マイクを使う許可がありません。アドレス欄の左のマークから、このページのマイクを「許可」にして、もう一度始めてください。',
        'service-not-allowed': 'このブラウザーでは音声入力が使えない設定になっています。',
        'audio-capture': 'マイクが見つかりません。マイクをつないでから、もう一度始めてください。',
        'language-not-supported': 'この言語は音声入力で使えません。' }[err];
      if (fatal) { self.subStop(false); self.subStatus(''); self.flash('字幕を止めました：' + fatal, 7000); self.subErrMsg = fatal; if (self.subPanelOn()) self.drawSubPanel(); return; }
      if (err === 'network') self.subStatus('インターネットにつながらないため、字幕が止まっています（つながると続けます）');
    };
    rec.onstart = function () {
      if (self.rec !== rec) return;
      self.subLive = true;
      self.subStartFails = 0;
      if (self.subAnnounce) { self.subAnnounce = false; self.flash('字幕：オン（S で止める）', 1500); }
      self.subStatus(self.subMsg && err !== 'network' ? '' : self.subMsg);
    };
    rec.onend = function () {
      if (self.rec !== rec) return;
      self.rec = null;
      self.subLive = false;
      if (!self.subOn || self.closed) return;
      // 途中の言葉は、そのまま確定した行にしておく
      if (self.subInterim) { self.subLines.push(self.subInterim); self.subInterim = ''; self.subRender(); self.subTouch(); }
      // 話さなかったために止まったときは、すぐに始め直す（言葉の頭を落とさない）。つながらないときは、間をあけて始め直す
      var bad = err && err !== 'no-speech' && err !== 'aborted';
      self.subFails = bad ? (self.subFails || 0) + 1 : 0;
      var wait = bad ? Math.min(8000, 600 * self.subFails) : 60;
      self.subT = setTimeout(function () {
        if (!self.subOn || self.closed || self.rec) return;
        if (SA.getSubtitlePref().micId && (!self.subTrack || self.subTrack.readyState !== 'live') && self.subStream) {
          self.subPrepareListen();
        } else self.subListen();
      }, wait);
    };
    try {
      // 選んだマイクの音があれば、それで聞き取る（なければ、パソコンの既定のマイク）
      if (this.subTrack && this.subTrack.readyState === 'live') rec.start(this.subTrack); else rec.start();
      this.subErrMsg = '';
    } catch (e) {
      // 始められなかった：知らせて、間をあけて始め直す。5回続けて始められなければ、字幕を止める
      this.rec = null;
      this.subLive = false;
      this.subStartFails = (this.subStartFails || 0) + 1;
      var why = (e && (e.message || e.name)) || '';
      if (this.subStartFails >= 5) {
        this.subStop(false);
        this.subErrMsg = '音声入力を始められませんでした' + (why ? '（' + why + '）' : '') + '。ブラウザーを開き直してから、もう一度始めてください。';
        this.flash('字幕を止めました：' + this.subErrMsg, 7000);
        if (this.subPanelOn()) this.drawSubPanel();
        return;
      }
      this.subStatus('音声入力を始められません。もう一度ためしています…');
      this.subT = setTimeout(function () { if (self.subOn && !self.closed && !self.rec) self.subListen(); }, 1000 * this.subStartFails);
    }
  };
  /* quiet：スライダーや色をいじっているあいだは、設定の画面は作り直さない（数字の表示は、その場で書き換える） */
  Presenter.prototype.setSub = function (patch, quiet) {
    var c = SA.getSubtitlePref(), relisten = patch.lang && patch.lang !== c.lang;
    Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
    this.subStyle();
    this.fit();
    if ('clear' in patch) this.subTouch();
    if (this.subPanelOn() && !quiet) this.drawSubPanel();
    // 言語を変えたら、聞き取りを始め直す
    if (relisten && this.subOn && this.rec) { var r = this.rec; this.rec = null; r.onend = null; try { r.abort(); } catch (e) { /* 無視 */ } this.subListen(); }
    clearTimeout(this.subSaveT);
    var self = this;
    this.subSaveT = setTimeout(function () { SA.subtitleSave(SA.clone(c)).catch(function () { if (!self.closed) self.flash('字幕の設定を保存できませんでした（この発表では、いまの設定のまま使えます）', 3000); }); }, 400);
  };
  /* マイクの欄：マイクを選ぶ・音の大きさ（選んだマイクに声が入っているか）・知らせ */
  Presenter.prototype.subMicRow = function (c) {
    var self = this, wrap = document.createElement('div');
    wrap.className = 'mic';
    var md = navigator.mediaDevices;
    if (!md || !md.enumerateDevices) {
      wrap.textContent = 'このブラウザーでは、マイクを選べません（パソコンの既定のマイクを使います）';
      return wrap;
    }
    var list = this.subDevices || [], mics = realMics(list), def = list.filter(function (d) { return d.kind === 'audioinput' && d.deviceId === 'default'; })[0];
    var sel = document.createElement('select');
    sel.className = 'micsel';
    var o0 = document.createElement('option');
    o0.value = '';
    o0.textContent = 'パソコンの既定のマイク' + (def && def.label ? '（いまは ' + micName(def.label) + '）' : '');
    sel.appendChild(o0);
    mics.forEach(function (d, i) {
      var o = document.createElement('option');
      o.value = d.deviceId;
      o.textContent = d.label || ('マイク ' + (i + 1));
      sel.appendChild(o);
    });
    if (c.micId && !mics.some(function (d) { return d.deviceId === c.micId; })) {
      var miss = document.createElement('option');
      miss.value = c.micId;
      miss.textContent = (micName(c.micLabel) || '選んだマイク') + '（いまは見つかりません）';
      sel.appendChild(miss);
    }
    sel.value = c.micId || '';
    sel.addEventListener('click', function (e) { e.stopPropagation(); });
    sel.addEventListener('change', function () {
      var d = mics.filter(function (x) { return x.deviceId === sel.value; })[0];
      self.setSub({ micId: sel.value, micLabel: sel.value ? ((d && d.label) || c.micLabel || '') : '' });
      if (self.subOn) self.subRestartMic();
      self.subMeterStart();
    });
    wrap.appendChild(sel);
    var meter = document.createElement('span');
    meter.className = 'meter';
    meter.title = '選んだマイクに入っている音の大きさ';
    meter.appendChild(document.createElement('i'));
    wrap.appendChild(meter);
    // マイクの名前は、マイクを使う許可のあとでないと分からない
    var named = mics.some(function (d) { return d.label; });
    if (!named) {
      var ask = document.createElement('button');
      ask.type = 'button';
      ask.textContent = 'マイクの一覧を出す';
      ask.addEventListener('click', function (e) {
        e.stopPropagation();
        md.getUserMedia({ audio: true }).then(function (st) { stopStream(st); self.subLoadDevices(true); }, function (er) {
          self.subMicNote = 'マイクを使う許可がないため、一覧を出せません（' + ((er && er.name) || er) + '）';
          self.drawSubPanel();
        });
      });
      wrap.appendChild(ask);
    }
    var nt = document.createElement('div');
    nt.className = 'st micnote';
    nt.textContent = this.subMicNote || (SA.speechTrackOK === false && c.micId ? 'このブラウザーでは、字幕に使うマイクを選べません（パソコンの既定のマイクを使います）'
      : this.subOn && this.subTrack ? '字幕は「' + micName(c.micLabel) + '」で聞き取っています'
        : '');
    if (!nt.textContent) nt.style.display = 'none';
    wrap.appendChild(nt);
    return wrap;
  };
  /* マイクの一覧を読む（名前は、マイクを使う許可があるときだけ分かる）。読んだら設定の画面を書き直し、音の大きさを測る */
  Presenter.prototype.subLoadDevices = function (meter) {
    var self = this, md = navigator.mediaDevices;
    if (!md || !md.enumerateDevices) return;
    md.enumerateDevices().then(function (list) {
      if (self.closed) return;
      self.subDevices = list;
      if (self.subPanelOn()) { self.drawSubPanel(); if (meter) self.subMeterStart(); }
    }).catch(function () { /* 一覧が読めなくても、既定のマイクで使える */ });
  };
  /* 音の大きさ：選んだマイク（または既定のマイク）の音を測って、緑の棒で出す（設定の画面を開いているあいだだけ） */
  Presenter.prototype.subMeterStart = function () {
    this.subMeterStop();
    var self = this, c = SA.getSubtitlePref(), md = navigator.mediaDevices, AC = window.AudioContext || window.webkitAudioContext;
    if (!md || !md.getUserMedia || !AC || !this.subPanelOn()) return;
    var tok = this.subMeterTok = {};
    var p = c.micId ? openMic(c) : md.getUserMedia({ audio: true });
    p.then(function (st) {
      if (!st) return;
      if (self.subMeterTok !== tok || !self.subPanelOn() || self.closed) { stopStream(st); return; }
      var ac = new AC(), an = ac.createAnalyser();
      an.fftSize = 512;
      ac.createMediaStreamSource(st).connect(an);
      var buf = new Uint8Array(an.fftSize);
      self.subMeter = { st: st, ac: ac };
      (function loop() {
        if (self.subMeterTok !== tok) return;
        an.getByteTimeDomainData(buf);
        var peak = 0;
        for (var i = 0; i < buf.length; i++) { var v = Math.abs(buf[i] - 128); if (v > peak) peak = v; }
        var bar = self.subPanel.querySelector('.meter i');
        if (bar) bar.style.width = Math.min(100, Math.round(peak / 90 * 100)) + '%';
        self.subMeterRaf = requestAnimationFrame(loop);
      })();
    }).catch(function () { /* 測れなくても、字幕は使える */ });
  };
  Presenter.prototype.subMeterStop = function () {
    this.subMeterTok = null;
    cancelAnimationFrame(this.subMeterRaf);
    if (this.subMeter) { stopStream(this.subMeter.st); try { this.subMeter.ac.close(); } catch (e) { /* 無視 */ } this.subMeter = null; }
  };
  Presenter.prototype.toggleSubPanel = function () {
    var on = !this.subPanelOn();
    if (on && this.curPanel.classList.contains('on')) this.toggleCursorPanel();
    if (on && this.clockPanel.classList.contains('on')) this.toggleClockPanel();
    this.subPanel.classList.toggle('on', on);
    if (on) {
      this.drawSubPanel();
      // マイクの一覧を読み、マイクを使う許可があれば、音の大きさも測る（許可を求める画面は、ここでは出さない）
      var self = this;
      this.subLoadDevices(false);
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'microphone' }).then(function (s) { if (s.state === 'granted' && self.subPanelOn()) self.subMeterStart(); }, function () { /* 調べられなくても続ける */ });
      }
      if (!this.subDevWatch && navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
        this.subDevWatch = function () { if (self.subPanelOn()) self.subLoadDevices(false); };
        navigator.mediaDevices.addEventListener('devicechange', this.subDevWatch);
      }
    } else { this.subMeterStop(); this.subPanel.innerHTML = ''; }
    this.fit();
    this.subRender();
    if (!on) this.ov.focus();
    this.hudVis(null);
  };
  Presenter.prototype.drawSubPanel = function () {
    var self = this, c = SA.getSubtitlePref(), P = this.subPanel;
    var keepScroll = P.scrollTop;
    function btn(label, on, fn, cls) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.className = (cls || '') + (on ? ' on' : '');
      b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
      return b;
    }
    function row(label, el) { var r = document.createElement('div'); r.className = 'r'; var l = document.createElement('span'); l.className = 'lb'; l.textContent = label; r.appendChild(l); r.appendChild(el); return r; }
    function group(items) { var g = document.createElement('div'); g.className = 'g'; items.forEach(function (x) { if (x) g.appendChild(x); }); return g; }
    // nudge：つまみの左右に「−」「＋」を置き、その量ずつ動かせるようにする（細かく合わせたいとき）
    function range(key, min, max, step, unit, conv, nudge) {
      var rng = document.createElement('input');
      rng.type = 'range'; rng.min = min; rng.max = max; rng.step = step;
      var v0 = conv ? Math.round(c[key] * 100) : c[key];
      rng.value = v0;
      var val = document.createElement('span');
      val.className = 'v'; val.textContent = v0 + unit;
      rng.addEventListener('input', function () { val.textContent = rng.value + unit; var o = {}; o[key] = conv ? +rng.value / 100 : +rng.value; self.setSub(o, true); });
      if (!nudge) return [rng, val];
      var bump = function (d) {
        var v = Math.max(min, Math.min(max, Math.round(+rng.value + d)));
        rng.value = v; val.textContent = v + unit;
        var o = {}; o[key] = conv ? v / 100 : v; self.setSub(o, true);
      };
      var minus = btn('−', false, function () { bump(-nudge); }, 'nd'), plus = btn('＋', false, function () { bump(nudge); }, 'nd');
      minus.title = nudge + unit + ' 小さく'; plus.title = nudge + unit + ' 大きく';
      return [minus, rng, plus, val];
    }
    function colors(key, list) {
      var cur = String(c[key] || '').toUpperCase();
      var bs = list.map(function (col) {
        var b = btn('', cur === col, function () { var o = {}; o[key] = col; self.setSub(o); }, 'sw');
        b.style.background = col; b.title = col;
        return b;
      });
      var pick = document.createElement('input');
      pick.type = 'color'; pick.value = /^#[0-9a-f]{6}$/i.test(c[key]) ? c[key] : '#000000';
      pick.title = 'ほかの色';
      pick.addEventListener('input', function () { var o = {}; o[key] = pick.value.toUpperCase(); self.setSub(o, true); });
      pick.addEventListener('change', function () { var o = {}; o[key] = pick.value.toUpperCase(); self.setSub(o); });
      return bs.concat([pick]);
    }
    P.innerHTML = '';
    var head = document.createElement('div');
    head.className = 'hd';
    head.innerHTML = '<b>字幕（音声入力）</b>';
    head.appendChild(btn('✕', false, function () { self.toggleSubPanel(); }, 'x'));
    P.appendChild(head);
    var supported = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    var go = btn(this.subOn ? '■ 字幕を止める' : '● 字幕を始める', false, function () { self.subToggle(); }, 'go' + (this.subOn ? ' stop' : ''));
    if (!supported) go.disabled = true;
    var state = document.createElement('span');
    state.className = 'st';
    state.textContent = !supported ? 'このブラウザーでは使えません（Chrome か Edge で開いてください）'
      : this.subOn ? (this.subMsg || (this.subMuted ? '字幕を隠しています（聞き取りは続けています）' : this.subLive ? '聞き取っています（S キーでも止められます）' : '聞き取りを始めています…'))
        : (this.subErrMsg || 'S キーでも始められます');
    P.appendChild(row('字幕', group([go, state])));
    if (this.subOn) P.appendChild(row('', group([btn(this.subMuted ? '▶ 字幕をまた表示する' : '⏸ 字幕を一時的に隠す（聞き取りは続ける）', !!this.subMuted, function () { self.subMute(); }, 'mute'),
      (function () { var s = document.createElement('span'); s.className = 'st'; s.textContent = 'H キーでも切り替えられます（動画を流すときなど）'; return s; })()])));
    P.appendChild(row('マイク', this.subMicRow(c)));
    P.appendChild(row('', group([btn((c.auto ? '☑' : '☐') + ' 発表を始めたら、字幕も始める', !!c.auto, function () { self.setSub({ auto: !c.auto }); }, 'ck')])));
    P.appendChild(row('場所', group(SUB_POS.map(function (x) { return btn(x[1], c.pos === x[0], function () { self.setSub({ pos: x[0] }); }); }))));
    if (c.pos !== 'below') P.appendChild(row('端からの距離', group(range('margin', 0, 240, 1, 'px', false, 1))));
    P.appendChild(row('幅', group(range('width', 40, 100, 1, '%', false, 1))));
    P.appendChild(row('行数', group([1, 2, 3, 4].map(function (n) { return btn(n + '行', +c.lines === n, function () { self.setSub({ lines: n }); }); }))));
    P.appendChild(row('揃え', group([['center', '中央'], ['left', '左']].map(function (x) { return btn(x[1], (c.align === 'left' ? 'left' : 'center') === x[0], function () { self.setSub({ align: x[0] }); }); }))));
    var fs = document.createElement('select');
    SA.FONTS.forEach(function (f) { var o = document.createElement('option'); o.value = f[0]; o.textContent = f[0]; fs.appendChild(o); });
    fs.value = c.font;
    fs.addEventListener('change', function () { self.setSub({ font: fs.value }); });
    fs.addEventListener('click', function (e) { e.stopPropagation(); });
    P.appendChild(row('フォント', group([fs, btn('太字', !!c.bold, function () { self.setSub({ bold: !c.bold }); })])));
    P.appendChild(row('大きさ', group(range('size', 10, 100, 1, 'px', false, 1))));
    P.appendChild(row('文字の色', group(colors('color', SUB_COLORS))));
    P.appendChild(row('縁取り', group(range('outlineW', 0, 10, 1, 'px', false, 1).concat(colors('outline', SUB_EDGE)))));
    P.appendChild(row('背景', group(colors('bg', SUB_BG).concat(range('bgOp', 0, 100, 5, '%', true, 5)))));
    P.appendChild(row('消すまで', group([[0, '消さない'], [5, '5秒'], [10, '10秒'], [20, '20秒']].map(function (x) { return btn(x[1], (+c.clear || 0) === x[0], function () { self.setSub({ clear: x[0] }); }); }))));
    P.appendChild(row('言語', group([['ja-JP', '日本語'], ['en-US', '英語']].map(function (x) { return btn(x[1], (c.lang || 'ja-JP') === x[0], function () { self.setSub({ lang: x[0] }); }); }))));
    var note = document.createElement('div');
    note.className = 'nt';
    note.textContent = '話した言葉を、ブラウザの音声認識機能を用いて字幕にするため、音声データがGoogleやMicrosoftのサーバーに送られます。そのため、インターネットの接続が必要です。';
    P.appendChild(note);
    P.scrollTop = keepScroll;
  };
})();
