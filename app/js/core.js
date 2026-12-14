/* ひらぷ：データ構造・既定値・計算処理（編集画面と発表画面で共通） */
(function () {
  'use strict';
  var SA = window.SA = window.SA || {};

  SA.W = 1280;
  SA.H = 720;
  SA.FORMAT_VERSION = 1;

  /* ---------- 小物 ---------- */
  SA.uid = function (p) {
    return (p || 'x') + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7);
  };
  SA.clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  SA.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  SA.merge = function (base, over) {
    // base を土台に over を深く上書きした新しいオブジェクトを返す（足りない設定項目を既定値で補うため）
    if (Array.isArray(base) || typeof base !== 'object' || base === null) return over === undefined ? base : over;
    var out = {};
    Object.keys(base).forEach(function (k) { out[k] = SA.merge(base[k], over ? over[k] : undefined); });
    if (over && typeof over === 'object') Object.keys(over).forEach(function (k) { if (!(k in out)) out[k] = over[k]; });
    return out;
  };

  /* ---------- フォント ---------- */
  SA.FONTS = [
    ['游ゴシック', '"Yu Gothic Medium","游ゴシック Medium","Yu Gothic","游ゴシック",YuGothic,"Hiragino Kaku Gothic ProN","Noto Sans CJK JP",Meiryo,sans-serif'],
    ['メイリオ', 'Meiryo,"メイリオ","Noto Sans CJK JP",sans-serif'],
    ['BIZ UDPゴシック', '"BIZ UDPGothic","BIZ UDPゴシック","Noto Sans CJK JP",sans-serif'],
    ['BIZ UDゴシック', '"BIZ UDGothic","BIZ UDゴシック","Noto Sans CJK JP",sans-serif'],
    // Windows 11 24H2 から、名前が「UD デジタル 教科書体 NK」などになった（それまでの「〜NK-R」「〜NK-B」は、同じ名前の標準・太字にまとまった）。
    // 新しい名前を先に、古い Windows 用に前の名前もあとに書く
    ['UDデジタル教科書体', '"UD Digi Kyokasho NK","UD デジタル 教科書体 NK","UD Digi Kyokasho NK-R","UD デジタル 教科書体 NK-R","UD Digi Kyokasho N","UD デジタル 教科書体 N","UD Digi Kyokasho N-R","UD デジタル 教科書体 N-R","Noto Sans CJK JP",sans-serif'],
    ['MS Pゴシック', '"MS PGothic","ＭＳ Ｐゴシック","Noto Sans CJK JP",sans-serif'],
    ['游明朝', '"Yu Mincho","游明朝",YuMincho,"Noto Serif CJK JP",serif'],
    ['BIZ UDP明朝', '"BIZ UDPMincho Medium","BIZ UDP明朝 Medium","BIZ UDPMincho","Noto Serif CJK JP",serif'],
    ['MS P明朝', '"MS PMincho","ＭＳ Ｐ明朝","Noto Serif CJK JP",serif'],
    ['Arial', 'Arial,"Helvetica Neue",sans-serif'],
    ['Times New Roman', '"Times New Roman",serif']
  ];
  SA.fontCss = function (name) {
    if (!name) return '';
    for (var i = 0; i < SA.FONTS.length; i++) if (SA.FONTS[i][0] === name) return SA.FONTS[i][1];
    if (name.indexOf(',') >= 0) return name;
    return '"' + name.replace(/"/g, '') + '",' + SA.FONTS[0][1];
  };

  /* ---------- 丸数字 ---------- */
  /* 穴埋めの答え合わせのための「そろえ」（答えと解答の両方をこれでそろえてから比べる）。表記ゆれは基本的にどちらも正解にする：
     ・全角と半角（数字・英字・記号）　・大文字と小文字　・空白の有無（単語の中の空白も）　・中点（・）の有無
     ・数の書き方：漢数字とアラビア数字（「第三十二条」と「第32条」、「一九四七」と「1947」、「千」と「1,000」） */
  var KD = { '〇': 0, '零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  var KU = { '十': 10, '百': 100, '千': 1000 }, KB = { '万': 1e4, '億': 1e8, '兆': 1e12 };
  function kanjiNum(run) {
    if (!/[十百千万億兆]/.test(run)) return run.split('').map(function (c) { return KD[c]; }).join('');   // 一九四七 → 1947
    var total = 0, sec = 0, d = null;
    run.split('').forEach(function (c) {
      if (c in KD) d = d == null ? KD[c] : d * 10 + KD[c];
      else if (c in KU) { sec += (d == null ? 1 : d) * KU[c]; d = null; }
      else { sec += d || 0; total += (sec || 1) * KB[c]; sec = 0; d = null; }
    });
    return String(total + sec + (d || 0));
  }
  SA.normAnswer = function (s) {
    return String(s == null ? '' : s).normalize('NFKC').toLowerCase()
      .replace(/[\s\u3000]/g, '')                          // 空白（単語の中も）
      .replace(/[\u30FB\u00B7\u2027\u2219\u22C5]/g, '')     // 中点（・･·）
      .replace(/[〇零一二三四五六七八九十百千万億兆]+/g, kanjiNum)   // 漢数字 → アラビア数字
      .replace(/(\d),(?=\d{3}(?!\d))/g, '$1');                 // 1,000 → 1000
  };

  SA.circled = function (n, style) {
    style = style || 'circle';
    if (style === 'paren') return '(' + n + ')';
    if (style === 'bracket') return '[' + n + ']';
    if (style === 'plain') return String(n);
    if (n >= 1 && n <= 20) return String.fromCharCode(0x2460 + n - 1);
    if (n >= 21 && n <= 35) return String.fromCharCode(0x3251 + n - 21);
    if (n >= 36 && n <= 50) return String.fromCharCode(0x32B1 + n - 36);
    return '(' + n + ')';
  };
  SA.parseCircled = function (s) {
    s = String(s || '').trim();
    if (s.length !== 1) { var m = s.match(/\d+/); return m ? parseInt(m[0], 10) : 0; }
    var c = s.charCodeAt(0);
    if (c >= 0x2460 && c <= 0x2473) return c - 0x2460 + 1;
    if (c >= 0x3251 && c <= 0x325F) return c - 0x3251 + 21;
    if (c >= 0x32B1 && c <= 0x32BF) return c - 0x32B1 + 36;
    if (c >= 0x30 && c <= 0x39) return c - 0x30;
    return 0;
  };

  /* ---------- 既定のデザイン ---------- */
  function baseDesign() {
    // 目次を上に置く標準デザイン（「報告会用資料（江上グループ）」の見た目にそろえたもの）
    return {
      name: '標準（目次を上に）',
      font: '游ゴシック',
      colors: { main: '#215F9A', light: '#A9CCEC', panel: '#FFFFFF', text: '#1A1A1A', accent: '#E97132', onMain: '#FFFFFF' },
      cover: {
        bg: '#215F9A', textColor: '#FFFFFF', align: 'left', showToc: false,
        bandHeight: 522, lowerBg: '#FFFFFF',
        line: { show: true, x: 36, w: 5, upper: '#FFFFFF', lower: '#215F9A' },
        course: { show: true, x: 70, y: 110, w: 1150, size: 34, bold: true, spacing: 0.05, font: '', color: '' },
        session: { show: true, x: 70, y: 168, w: 1150, size: 30, bold: false, spacing: 0.05, font: '', color: '' },
        title: { show: true, x: 70, y: 250, w: 1150, size: 52, bold: true, spacing: 0, font: '', color: '' },
        subtitle: { show: true, x: 70, y: 560, w: 1150, size: 26, bold: true, spacing: 0, font: '', color: '#215F9A' },
        showPageNumber: false, showProgress: true
      },
      section: {
        bg: '#FFFFFF', color: '#215F9A', size: 64, bold: true, font: '', x: 150, y: 318, w: 1078,
        style: 'cross', barColor: '#215F9A', lineColor: '#215F9A', format: '{n}．{t}',
        showToc: true, showPageNumber: true, showProgress: true
      },
      body: {
        layout: 'top',
        outerBg: '#FFFFFF', panelBg: '#FFFFFF',
        toc: { show: true, style: 'flat', size: 15, height: 39, activeBg: '#215F9A', activeColor: '#FFFFFF', inactiveBg: '#A9CCEC', inactiveColor: '#FFFFFF', inactiveOpacity: 1, format: '{n}．{t}', bold: true, align: 'left', sideWidth: 300 },
        heading: { size: 36, color: '#FFFFFF', bg: '#215F9A', bold: true, font: '', height: 70, align: 'left' },
        label: { show: false, size: 19, color: '#FFFFFF' },
        showPageNumber: true, showProgress: true
      },
      pageNumber: {
        right: 26, bottom: 14, sep: '/',
        cur: { size: 22, color: '#215F9A', bold: true, font: '' },
        slash: { size: 16, color: '#8C8C8C', bold: false, font: '' },
        total: { size: 15, color: '#8C8C8C', bold: false, font: '' }
      },
      progress: { height: 7, color: '#215F9A', bg: '#DCE6F2' },
      blank: { border: '#E97132', borderW: 3, bg: '#FFFFFF', numColor: '#E97132', numStyle: 'circle', pad: 5, minWidth: 0, fade: 500, answerColor: '#E97132', answerBold: true, answerUnderline: true },
      focus: { dim: 0.28, effect: 'shake', unit: 'top', start: 'first', duration: 700 }
    };
  }

  SA.defaultDesigns = function () {
    var a = baseDesign();
    a.id = 'std-top';
    // 目次を右に置くデザイン（いまの教育行政学のPowerPointにそろえたもの。右の列の下は、授業中にチャットを出す場所）
    var b = baseDesign();
    b.id = 'std-right';
    b.name = '教育行政学風（目次を右に）';
    b.colors = { main: '#2F5597', light: '#A9BEE0', panel: '#FFFFFF', text: '#1A1A1A', accent: '#E97132', onMain: '#FFFFFF' };
    b.cover = {
      bg: '#2F5597', textColor: '#FFFFFF', align: 'center', showToc: true, bandHeight: 0, lowerBg: '#FFFFFF',
      line: { show: false, x: 36, w: 5, upper: '#FFFFFF', lower: '#2F5597' },
      course: { show: true, x: 20, y: 40, w: 900, size: 80, bold: true, spacing: 0.3, font: '', color: '' },
      session: { show: true, x: 20, y: 170, w: 900, size: 40, bold: false, spacing: 0.05, font: '', color: '' },
      title: { show: true, x: 20, y: 270, w: 900, size: 42, bold: false, spacing: 0, font: '', color: '' },
      subtitle: { show: true, x: 20, y: 340, w: 900, size: 28, bold: false, spacing: 0, font: '', color: '' },
      showPageNumber: false, showProgress: true
    };
    b.section = { bg: '#FFFFFF', color: '#2F5597', size: 56, bold: true, x: 80, y: 290, w: 840, style: 'bars', barColor: '#2F5597', lineColor: '#2F5597', format: '{n}．{t}', showToc: true, showPageNumber: true, showProgress: true };
    b.body = {
      layout: 'right', outerBg: '#2F5597', panelBg: '#FFFFFF',
      toc: { show: true, style: 'side', size: 19, height: 56, activeBg: '#2F5597', activeColor: '#FFFFFF', inactiveBg: '#A9BEE0', inactiveColor: '#1F3864', inactiveOpacity: 1, format: '{n}．{t}', bold: true, align: 'left', sideWidth: 300 },
      heading: { size: 28, color: '#FFFFFF', bg: '', bold: true, height: 52, align: 'left' },
      label: { show: true, size: 21, color: '#FFFFFF' },
      showPageNumber: true, showProgress: true
    };
    b.pageNumber = {
      right: 345, bottom: 16, sep: '/',
      cur: { size: 22, color: '#2F5597', bold: true, font: '' },
      slash: { size: 16, color: '#7F7F7F', bold: false, font: '' },
      total: { size: 15, color: '#7F7F7F', bold: false, font: '' }
    };
    b.progress = { height: 7, color: '#F4B183', bg: '#1F3864' };
    return [a, b];
  };
  /* 保存されたデザインに足りない項目を補う（後から増えた項目は、見た目が変わらない値で補う） */
  function neutralDesign() {
    var n = baseDesign();
    n.cover.bandHeight = 0;
    n.cover.line.show = false;
    n.body.heading.bg = '';
    n.body.toc.style = 'tabs';
    ['course', 'session', 'title', 'subtitle'].forEach(function (k) { n.cover[k].color = ''; });
    return n;
  }
  SA.normalizeDesign = function (d) { return d ? SA.merge(neutralDesign(), d) : baseDesign(); };

  /* ---------- アニメーション（発表のときの箇条書きの見せ方） ----------
     mode: dim＝濃淡の切り替え／appear＝1つずつフェードイン／appear-dim＝フェードイン＋前の項目を薄く／emph＝強調の動きだけ
     effect: none・shake（揺れる）・pop（少し大きく）・glow（光る）・slide（横から）・rise（下から） */
  SA.defaultAnim = function () {
    // keep：濃淡の切り替えで、一度濃く表示した項目は、そのあとも濃いままにする
    return { on: true, mode: 'dim', effect: 'shake', amp: 5, duration: 700, fade: 350, dim: 0.28, unit: 'top', start: 'first', keep: false };
  };
  SA.normalizeAnim = function (a, design) {
    var base = SA.defaultAnim();
    if (!a && design && design.focus) {
      // 以前の形式（デザインの中の設定）から引き継ぐ
      var f = design.focus;
      a = { effect: f.effect, duration: f.duration, dim: f.dim, unit: f.unit, start: f.start };
    }
    return SA.merge(base, a || {});
  };

  /* ---------- 既定の箇条書き ---------- */
  function baseBullets() {
    return {
      id: 'std', name: '標準',
      levels: [
        null,
        { symbol: '•', symbolColor: '', symbolScale: 1, symbolY: 0, font: '', size: 36, color: '', bold: false, indent: 34, hang: 30, before: 14, lineHeight: 1.45 },
        { symbol: '•', symbolColor: '', symbolScale: 1, font: '', size: 31, color: '', bold: false, indent: 72, hang: 28, before: 8, lineHeight: 1.45 },
        { symbol: '–', symbolColor: '', symbolScale: 1, font: '', size: 27, color: '', bold: false, indent: 106, hang: 26, before: 6, lineHeight: 1.4 },
        { symbol: '・', symbolColor: '', symbolScale: 1, font: '', size: 24, color: '', bold: false, indent: 138, hang: 26, before: 4, lineHeight: 1.4 },
        { symbol: '・', symbolColor: '', symbolScale: 1, font: '', size: 22, color: '', bold: false, indent: 168, hang: 24, before: 4, lineHeight: 1.4 }
      ],
      plain: { lineHeight: 1.45, before: 6 }
    };
  }
  SA.defaultBullets = function () {
    // 見出し型：レベル1が「●＋太字の青」、レベル2が「•＋黒」（目次を上に置くデザインの見本にそろえたもの）
    var h = baseBullets();
    h.id = 'head'; h.name = '見出し型（●太字＋•）';
    // 文字の大きさ・段落の間隔は「教育行政学 第08回」の設定にそろえたもの
    h.levels[1] = { symbol: '●', symbolColor: '#215F9A', symbolScale: 1, symbolY: 0, font: '', size: 34, color: '#215F9A', bold: true, indent: 36, hang: 32, before: 25, lineHeight: 1.4 };
    h.levels[2] = { symbol: '•', symbolColor: '#215F9A', symbolScale: 1, font: '', size: 32, color: '', bold: false, indent: 68, hang: 26, before: 20, lineHeight: 1.4 };
    h.levels[3] = { symbol: '–', symbolColor: '#215F9A', symbolScale: 1, font: '', size: 30, color: '', bold: false, indent: 98, hang: 24, before: 4, lineHeight: 1.4 };
    h.levels[4] = SA.merge(h.levels[4], { size: 28 });
    h.levels[5] = SA.merge(h.levels[5], { size: 26 });
    var a = baseBullets();
    a.name = '標準（•のみ）';
    var b = baseBullets();
    b.id = 'num'; b.name = '番号付き';
    b.levels[1].symbol = '1.'; b.levels[1].hang = 40; b.levels[1].indent = 44;
    b.levels[2].symbol = '(1)'; b.levels[2].hang = 46; b.levels[2].indent = 92;
    b.levels[3].symbol = '①'; b.levels[3].indent = 124;
    return [h, a, b];
  };
  /* デザインに合う箇条書きの組み合わせ */
  SA.pairedBullets = function (designId) { return designId === 'std-right' ? 'std' : 'head'; };
  SA.normalizeBullets = function (b) {
    var base = baseBullets();
    b = b || {};
    var out = SA.merge(base, b);
    out.levels = base.levels.map(function (lv, i) { return i === 0 ? null : SA.merge(lv, (b.levels || [])[i] || {}); });
    return out;
  };
  SA.BULLET_SYMBOLS = ['•', '●', '・', '■', '□', '◆', '◇', '○', '◎', '➤', '▶', '▸', '✓', '–', '※', '1.', '1)', '(1)', '①', 'a.', '(a)', 'ア.', 'なし'];

  /* ---------- 新しいプロジェクト・スライド ---------- */
  SA.newProject = function (opts) {
    opts = opts || {};
    var designs = SA.defaultDesigns();
    var design = opts.design ? SA.normalizeDesign(opts.design) : designs[0];
    var bullets = opts.bullets ? SA.normalizeBullets(opts.bullets) : SA.defaultBullets()[0];
    var p = {
      app: 'jugyo-slide', version: SA.FORMAT_VERSION,
      meta: { course: opts.course || '', session: opts.session || '', title: opts.title || '', subtitle: opts.subtitle || '' },
      design: design, bullets: bullets,
      anim: opts.anim ? SA.normalizeAnim(opts.anim) : SA.defaultAnim(),
      options: { blankRestartAtSection: true, focusDefault: true, tocStart: 1 },
      slides: []
    };
    p.slides.push(SA.newSlide('cover', p));
    p.slides.push(SA.newSlide('section', p, { sectionTitle: '前回の振り返り' }));
    p.slides.push(SA.newSlide('body', p, { heading: '振り返り①' }));
    return p;
  };

  SA.newSlide = function (type, project, opts) {
    opts = opts || {};
    var s = { id: SA.uid('s'), type: type, heading: opts.heading || '', sectionTitle: opts.sectionTitle || '', focus: project && project.options ? !!project.options.focusDefault : true, blankRestart: false, hidden: false, notes: '', elements: [] };
    if (type === 'quiz') s.quiz = SA.normalizeQuiz(opts.quiz || { kind: 'choice', title: '確認クイズ' });
    if (type === 'body' && !opts.empty) {
      var a = SA.bodyArea(project ? project.design : null, 'body');
      s.elements.push(SA.newElement('text', { x: a.x + 20, y: a.y + 16, w: a.w - 40, h: a.h - 60, html: '<p class="lv1"><br></p>' }));
      s.elements[s.elements.length - 1].kind = 'bullets';   // 本文スライドのはじめの枠は、箇条書きの枠
    }
    return s;
  };

  SA.ROTATABLE = ['shape', 'image', 'text'];
  /* 線と矢印は、始点と終点で形を決める（回転や枠での拡大縮小はしない） */
  SA.isLine = function (el) { return !!el && el.type === 'shape' && (el.shape === 'line' || el.shape === 'arrow'); };
  SA.canRotate = function (el) { return !!el && SA.ROTATABLE.indexOf(el.type) >= 0 && !SA.isLine(el); };
  SA.linePad = function (el) { return Math.max(14, ((el.style && el.style.strokeW) || 2) * 3 + 8); };
  /* 始点 a・終点 b（スライド上の位置）から、要素の位置・大きさと、要素の中での始点・終点を決める */
  SA.normalizeLine = function (el, a, b) {
    var pad = SA.linePad(el);
    el.x = Math.round(Math.min(a.x, b.x) - pad);
    el.y = Math.round(Math.min(a.y, b.y) - pad);
    el.w = Math.round(Math.abs(a.x - b.x) + pad * 2);
    el.h = Math.round(Math.abs(a.y - b.y) + pad * 2);
    el.p1 = { x: Math.round(a.x - el.x), y: Math.round(a.y - el.y) };
    el.p2 = { x: Math.round(b.x - el.x), y: Math.round(b.y - el.y) };
    delete el.rot;
    return el;
  };
  /* 以前の形式（横線＋回転）の線を、始点・終点の形式に直す */
  SA.lineFromBox = function (el) {
    var cx = el.x + el.w / 2, cy = el.y + el.h / 2, t = (el.rot || 0) * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), hw = el.w / 2;
    return SA.normalizeLine(el, { x: cx - hw * c, y: cy - hw * s }, { x: cx + hw * c, y: cy + hw * s });
  };
  SA.lineEnds = function (el) {
    if (!el.p1 || !el.p2) SA.lineFromBox(el);
    return [{ x: el.x + el.p1.x, y: el.y + el.p1.y }, { x: el.x + el.p2.x, y: el.y + el.p2.y }];
  };
  SA.newElement = function (type, o) {
    o = o || {};
    function v(k, d) { return o[k] != null && !isNaN(o[k]) ? o[k] : d; }
    var el = { id: SA.uid('e'), type: type, x: v('x', 100), y: v('y', 160), w: v('w', 400) || 400, h: v('h', 200) || 200 };
    if (o.rot && SA.ROTATABLE.indexOf(type) >= 0) el.rot = o.rot;
    if (type === 'text') {
      el.html = o.html || '<p class="lv0"><br></p>';
      el.style = SA.merge({ font: '', size: 32, color: '', align: 'left', valign: 'top', lineHeight: 0, bg: '', border: '', borderW: 0, pad: 8, scale: 100, bold: false }, o.style || {});
      el.focusable = o.focusable !== false;
    } else if (type === 'image') {
      el.src = o.src || ''; el.fit = o.fit || 'contain'; el.border = ''; el.borderW = 0;
      el.lockRatio = o.lockRatio !== false;   // 縦横比を固定する（外すと引きのばせる）
      if (o.crop) el.crop = o.crop;            // トリミング：{ l, t, r, b }（元の画像の幅・高さに対する、切り取る割合）
    } else if (type === 'video') {
      // パソコンの中の動画（保存フォルダの assets に入れる）。発表のときに再生できる
      el.src = o.src || ''; el.name = o.name || ''; el.autoplay = !!o.autoplay; el.loop = !!o.loop; el.muted = !!o.muted;
      el.lockRatio = o.lockRatio !== false;
    } else if (type === 'table') {
      var r = o.rows || 3, c = o.cols || 3, rows = [];
      for (var i = 0; i < r; i++) { var row = []; for (var j = 0; j < c; j++) row.push({ html: '' }); rows.push(row); }
      el.rows = o.cells || rows;
      el.colW = o.colW || rows[0].map(function () { return 1; });
      el.style = SA.merge({ font: '', size: 22, color: '', header: true, headerBg: '#2F5597', headerColor: '#FFFFFF', bandBg: '#DAE3F3', bg: '#FFFFFF', border: '#FFFFFF', borderW: 2, pad: 6, align: 'left', valign: 'middle' }, o.style || {});
    } else if (type === 'shape') {
      el.shape = o.shape || 'rect';
      el.html = o.html || '';
      el.style = SA.merge({ fill: '#DAE3F3', stroke: '#2F5597', strokeW: 2, radius: 14, font: '', size: 26, color: '#1A1A1A', align: 'center', valign: 'middle', bold: false, opacity: 1 }, o.style || {});
      if (el.shape === 'line' || el.shape === 'arrow') { el.style.fill = 'none'; el.h = o.h || 30; }
      el.blank = !!o.blank;
      el.link = o.link || '';
      el.bid = o.bid || (o.blank ? SA.uid('b') : '');
    } else if (type === 'youtube') {
      el.videoId = o.videoId || ''; el.start = o.start || 0; el.autoplay = !!o.autoplay;
    }
    return el;
  };

  SA.youtubeId = function (url) {
    url = String(url || '').trim();
    var m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/);
    if (m) return m[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(url)) return url;
    return '';
  };
  SA.youtubeStart = function (url) {
    var m = String(url || '').match(/[?&](?:t|start)=(\d+h)?(\d+m)?(\d+)s?/);
    if (!m) return 0;
    return (parseInt(m[1] || 0, 10) * 3600) + (parseInt(m[2] || 0, 10) * 60) + parseInt(m[3] || 0, 10);
  };

  /* ---------- レイアウト（デザインから各領域の位置を出す） ---------- */
  SA.bodyArea = function (design, type) {
    design = SA.normalizeDesign(design || {});
    var b = design.body, ph = design.progress.height || 0;
    if (type === 'cover') return { x: 40, y: 40, w: SA.W - 80, h: SA.H - 80 };
    if (b.layout === 'right') {
      var side = b.toc.sideWidth || 300;
      var px = 18, py = 9 + b.heading.height;
      return { x: px, y: py, w: SA.W - side - px - 18, h: SA.H - py - 9 - ph };
    }
    var top = (b.toc.show ? b.toc.height : 0) + b.heading.height;
    return { x: 0, y: top, w: SA.W, h: SA.H - top - ph };
  };

  /* ---------- 文書の読み取り順（上から下、左から右） ---------- */
  SA.readingOrder = function (elements) {
    return elements.slice().sort(function (a, b) {
      if (Math.abs(a.y - b.y) > 12) return a.y - b.y;
      return a.x - b.x;
    });
  };

  /* ---------- HTML の解析（穴埋めと段落） ---------- */
  var parseCache = {};
  var parseCount = 0;
  SA.parseHtml = function (html) {
    html = html || '';
    if (parseCache[html]) return parseCache[html];
    var box = document.createElement('div');
    box.innerHTML = html;
    var blanks = [];
    box.querySelectorAll('.sa-blank').forEach(function (s) {
      blanks.push({ bid: s.getAttribute('data-bid') || '', link: s.getAttribute('data-link') || '', text: s.textContent, nonum: s.hasAttribute('data-nonum') });
    });
    var res = { blanks: blanks };
    if (++parseCount > 4000) { parseCache = {}; parseCount = 0; }
    parseCache[html] = res;
    return res;
  };

  /* 表の結合したセル
     ・結合したセルは、左上のセルに cs（横に何列）・rs（縦に何行）を持つ。隠れるセルも el.rows の中に残しておく
     ・戻り値 cover[r][c]：ほかのセルに隠れるセルなら、そのセルの左上の [行, 列]。隠れないセルは null
     ・表の外にはみ出す結合は縮め、ほかの結合と重なる結合は取り消す（fix のときはデータも直す） */
  SA.tableCover = function (el, fix) {
    var rows = el.rows || [], R = rows.length, C = R ? rows[0].length : 0, cov = [], r, c;
    for (r = 0; r < R; r++) { cov.push([]); for (c = 0; c < C; c++) cov[r].push(null); }
    var spans = {};
    for (r = 0; r < R; r++) for (c = 0; c < C; c++) {
      var cell = rows[r][c];
      if (!cell || (!(cell.cs > 1) && !(cell.rs > 1))) { if (fix && cell) { delete cell.cs; delete cell.rs; } continue; }
      var cs = Math.max(1, Math.min(C - c, parseInt(cell.cs, 10) || 1)), rs = Math.max(1, Math.min(R - r, parseInt(cell.rs, 10) || 1)), ok = !cov[r][c];
      for (var i = r; i < r + rs && ok; i++) for (var j = c; j < c + cs; j++) if (cov[i][j]) { ok = false; break; }
      if (!ok || (cs === 1 && rs === 1)) { if (fix) { delete cell.cs; delete cell.rs; } continue; }
      if (fix) { if (cs > 1) cell.cs = cs; else delete cell.cs; if (rs > 1) cell.rs = rs; else delete cell.rs; }
      spans[r + ',' + c] = [rs, cs];
      for (i = r; i < r + rs; i++) for (j = c; j < c + cs; j++) if (i !== r || j !== c) cov[i][j] = [r, c];
    }
    cov.span = function (r, c) { return spans[r + ',' + c] || [1, 1]; };
    return cov;
  };

  /* 要素の中の穴埋め（出てくる順） */
  SA.elementBlanks = function (el) {
    if (el.type === 'text') return SA.parseHtml(el.html).blanks;
    if (el.type === 'table') {
      var out = [], cov = SA.tableCover(el);
      el.rows.forEach(function (row, ri) { row.forEach(function (c, ci) { if (!cov[ri][ci]) out = out.concat(SA.parseHtml(c.html).blanks); }); });
      return out;
    }
    if (el.type === 'shape') {
      var arr = el.blank ? [{ bid: el.bid, link: el.link || '', text: '（枠）', box: true, nonum: !!el.blankNoNum }] : [];
      return arr.concat(SA.parseHtml(el.html).blanks);
    }
    return [];
  };

  /* ---------- 全体の計算：目次、ページ番号、穴埋め番号 ---------- */
  SA.computeContext = function (project) {
    var slides = project.slides;
    var toc = [], sectionOf = [], pageOf = [], visible = [];
    var cur = -1, page = 0;
    var start = project.options && project.options.tocStart === 0 ? 0 : 1;
    slides.forEach(function (s, i) {
      if (s.type === 'section' && !s.hidden) {
        toc.push({ slideIndex: i, n: toc.length + start, title: (s.sectionTitle || '').replace(/\s*\n\s*/g, ' ') });
        cur = toc.length - 1;
      }
      sectionOf[i] = (s.type === 'cover') ? -1 : cur;
      if (!s.hidden) { page++; pageOf[i] = page; visible.push(i); } else pageOf[i] = 0;
    });
    // 穴埋め番号
    // 「番号を付与しない」穴埋め（nonum）は、番号を数えない（n は 0。前後の番号は続き番号のまま）。
    // 配布プリントの穴埋めとは別に、スライドの一部を隠して説明するためのもの
    var nums = {}, slideBlanks = [], counter = 0, seenIds = {}, dupIds = [], seg = 0, order = [];
    var restartAtSection = !project.options || project.options.blankRestartAtSection !== false;
    slides.forEach(function (s, i) {
      if (s.blankRestart || (restartAtSection && s.type === 'section')) { counter = 0; seg++; }
      var list = [];
      if (!s.hidden) {
        SA.readingOrder(s.elements).forEach(function (el) {
          SA.elementBlanks(el).forEach(function (b) {
            if (!b.bid) return;
            if (seenIds[b.bid]) dupIds.push(b.bid);
            seenIds[b.bid] = true;
            var n;
            if (b.nonum) n = 0;
            else if (b.link && nums[b.link]) n = nums[b.link];
            else n = ++counter;
            nums[b.bid] = n;
            var rec = { bid: b.bid, n: n, elId: el.id, text: b.text, link: b.nonum ? '' : b.link, box: !!b.box, nonum: !!b.nonum, seg: seg, slide: i };
            list.push(rec);
            order.push(rec);
          });
        });
      }
      slideBlanks[i] = list;
    });
    return { toc: toc, sectionOf: sectionOf, pageOf: pageOf, total: page, visible: visible, blankNums: nums, slideBlanks: slideBlanks, blankOrder: order, dupIds: dupIds };
  };

  /* ---------- 発表時の手順（クリックごとの状態） ----------
     events: {type:'focus', unit:k} / {type:'reveal', bids:[...]} / {type:'all'}
     状態 k = events[0..k-1] を順に適用した結果 */
  /* 箇条書きの枠か（中の行ごとにアニメーションをつける枠）。
     el.kind：'bullets'＝「☰ 箇条書き」で作った枠、'text'＝「Ａ 文字」で作った枠（中の行にはアニメーションをつけない）。
     kind のない以前の枠は、箇条書きの行（レベル1以上の行）があれば箇条書きの枠とみなす */
  SA.isBulletBox = function (el) {
    if (!el || el.type !== 'text') return false;
    if (el.kind === 'text') return false;
    if (el.kind === 'bullets') return true;
    return /class="[^"]*\blv[1-9]/.test(el.html || '');
  };
  /* 枠全体にアニメーションをつけられる要素か（文字の枠・表・図形・画像。箇条書きの枠と穴埋め枠は除く） */
  SA.canAnimEl = function (el) {
    if (!el) return false;
    if (el.type === 'text') return !SA.isBulletBox(el);
    if (el.type === 'shape') return !el.blank;
    return el.type === 'table' || el.type === 'image';
  };
  /* アニメーションの順番（slide.animOrder：単位の目印の並び）に並べかえる。
     並びにない単位（あとから足した行や要素）は、ふつうの順番（上から）で前にある単位のすぐ後ろに入れる */
  SA.orderUnits = function (units, order) {
    if (!order || !order.length || units.length < 2) return units;
    var pos = {};
    order.forEach(function (k, i) { if (pos[k] == null) pos[k] = i; });
    var last = -1, extra = 0;
    var keyed = units.map(function (u, i) {
      var p = pos[u.key];
      if (p != null) { last = p; extra = 0; return { u: u, s: p, i: i }; }
      extra++;
      return { u: u, s: last + extra / 1000, i: i };
    });
    keyed.sort(function (a, b) { return a.s - b.s || a.i - b.i; });
    return keyed.map(function (x) { return x.u; });
  };
  /* 単位の名前（右のパネルの「アニメーションの順番」に出す） */
  SA.unitLabel = function (slide, u) {
    var el = (slide.elements || []).filter(function (e) { return e.id === u.elId; })[0];
    if (!el) return '';
    function clip(t) { t = String(t || '').replace(/[\s\u00a0\u3000]+/g, ' ').trim(); return t.length > 22 ? t.slice(0, 22) + '…' : t; }
    function textOf(html) { var d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent; }
    if (!u.whole) {
      var d = document.createElement('div');
      d.innerHTML = el.html || '';
      var ps = Array.prototype.filter.call(d.children, function (c) { return c.tagName === 'P' || c.tagName === 'DIV'; });
      var t = '';
      u.ps.some(function (pi) { t = ps[pi] ? ps[pi].textContent : ''; return t.replace(/[\s\u00a0\u3000]/g, ''); });
      return '箇条書き：' + clip(t);
    }
    if (el.type === 'text') return '文字の枠：' + clip(textOf(el.html));
    if (el.type === 'image') return '画像' + (el.alt ? '：' + clip(el.alt) : '');
    if (el.type === 'table') return '表：' + clip(((el.rows || [])[0] || []).map(function (c) { return textOf(c.html); }).join(' '));
    if (el.type === 'shape') return (SA.isLine(el) ? (el.shape === 'arrow' ? '矢印' : '線') : '図形') + (el.html ? '：' + clip(textOf(el.html)) : '');
    return el.type;
  };
  SA.slideUnits = function (slide, anim) {
    // 強調表示の単位：いちばん上のレベルの箇条書き1つ（とその下の段落）。
    // 記号なしの段落（「学齢簿の作成」のような小見出し）は、続く箇条書きといっしょに濃く表示する。
    // 「アニメーションを設定する」にした文字の枠・表・図形・画像は、要素全体で1つの単位（whole）。
    // 単位の目印（key）：要素全体は要素の id、箇条書きは「要素の id#その枠の中で何番目の単位か」
    var unitMode = (anim && anim.unit) || 'top';
    var units = [];
    SA.readingOrder(slide.elements).forEach(function (el) {
      if (el.anim && SA.canAnimEl(el)) {
        units.push({ elId: el.id, key: el.id, whole: true, ps: [], ctx: [], blanks: SA.elementBlanks(el).map(function (b) { return b.bid; }).filter(Boolean) });
        return;
      }
      if (el.type !== 'text' || el.focusable === false || !SA.isBulletBox(el)) return;
      var nth = 0;
      var box = document.createElement('div');
      box.innerHTML = el.html || '';
      var ps = Array.prototype.filter.call(box.children, function (c) { return c.tagName === 'P' || c.tagName === 'DIV'; });
      var info = ps.map(function (p, pi) {
        return { pi: pi, lv: SA.pLevel(p), empty: !p.textContent.replace(/[\s\u00a0\u3000]/g, '') && !p.querySelector('img'),
          blanks: Array.prototype.map.call(p.querySelectorAll('.sa-blank'), function (b) { return b.getAttribute('data-bid'); }) };
      });
      var lvs = info.filter(function (x) { return !x.empty && x.lv > 0; }).map(function (x) { return x.lv; });
      // 箇条書きの行がない文字の枠（「Ａ 文字」で作った枠。引用元などを書くことが多い）は、アニメーションの対象にしない
      // （薄くしたり、順に出したりせず、そのまま表示する。中の穴埋めは、箇条書きのあとに順に開く）
      if (!lvs.length) return;
      var top = Math.min.apply(null, lvs);
      var cur = null, head = null;
      function flushHead() {
        // 後ろに箇条書きがない小見出しは、それだけで1つの単位にする
        if (head && !head.used) units.push({ elId: el.id, key: el.id + '#' + (nth++), ps: head.ps.slice(), ctx: [], blanks: head.blanks.slice() });
        head = null;
      }
      info.forEach(function (x) {
        if (x.empty) { if (cur) cur.ps.push(x.pi); else if (head) head.ps.push(x.pi); return; }
        if (top > 0 && x.lv === 0) {
          flushHead();
          head = { ps: [x.pi], blanks: x.blanks.slice(), used: false };
          cur = null;
          return;
        }
        var startNew = !cur || unitMode === 'each' || x.lv <= top;
        if (startNew) {
          cur = { elId: el.id, key: el.id + '#' + (nth++), ps: [x.pi], ctx: head ? head.ps.slice() : [], blanks: [] };
          if (head && !head.used) { cur.blanks = head.blanks.slice(); head.used = true; }
          units.push(cur);
        } else cur.ps.push(x.pi);
        cur.blanks = cur.blanks.concat(x.blanks);
      });
      flushHead();
    });
    return SA.orderUnits(units, slide.animOrder);
  };
  /* ---------- 箇条書きの番号（行ごとの「箇条書きの記号を番号にする」） ----------
     段落 p に data-nf＝番号の形、data-ns と style の --ns＝この行の番号（指定したときだけ）。
     同じ階層の続いた行（上の階層の行や、番号にしていない同じ階層の行で区切る）を 1, 2, 3… と数える。
     画面は CSS の counter（render.js）、PowerPoint は SA.numText で文字にする（同じ数え方・同じ記号）。 */
  function range(a, b) { var s = ''; for (var c = a; c <= b; c++) s += String.fromCharCode(c); return s; }
  var NUM_SYS = {
    dec: { sys: 'numeric', sym: '0123456789' },
    fw: { sys: 'numeric', sym: '０１２３４５６７８９' },
    circled: { sys: 'fixed', sym: range(0x2460, 0x2473) + range(0x3251, 0x325F) + range(0x32B1, 0x32BF) },
    paren1: { sys: 'fixed', sym: range(0x2474, 0x2487) },
    neg: { sys: 'fixed', sym: range(0x2776, 0x277F) + range(0x24EB, 0x24F4) },
    kanji: { sys: 'kanji' },
    roman: { sys: 'fixed', sym: range(0x2160, 0x216B), fb: 'upper-roman' },
    romanl: { sys: 'fixed', sym: range(0x2170, 0x217B), fb: 'lower-roman' },
    iroha: { sys: 'alphabetic', sym: 'イロハニホヘトチリヌルヲワカヨタレソツネナラムウヰノオクヤマケフコエテアサキユメミシヱヒモセス' },
    kata: { sys: 'alphabetic', sym: 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン' },
    katac: { sys: 'fixed', sym: range(0x32D0, 0x32FE) },
    hira: { sys: 'alphabetic', sym: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん' },
    alpha: { sys: 'alphabetic', sym: 'abcdefghijklmnopqrstuvwxyz' },
    ALPHA: { sys: 'alphabetic', sym: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
    alphac: { sys: 'fixed', sym: range(0x24D0, 0x24E9) }
  };
  SA.NUM_SYS = NUM_SYS;
  // [値, 選ぶ欄に出す見本, 前の文字, 番号の種類, 後ろの文字, 記号の幅（文字の大きさに対する倍率。番号と本文のあいだも含む）]
  SA.NUM_FORMATS = [
    ['dec-dot', '1.　2.　3.', '', 'dec', '.', 1.25], ['dec', '1　2　3', '', 'dec', '', 1.05], ['dec-p', '1)　2)　3)', '', 'dec', ')', 1.3],
    ['paren-dec', '(1)　(2)　(3)', '(', 'dec', ')', 1.6], ['fw', '１　２　３', '', 'fw', '', 1.5], ['fw-dot', '１．２．３．', '', 'fw', '．', 2.0],
    ['fw-paren', '（１）（２）（３）', '（', 'fw', '）', 3.2], ['paren1', '⑴　⑵　⑶', '', 'paren1', '', 1.4], ['circled', '①　②　③', '', 'circled', '', 1.4],
    ['neg', '❶　❷　❸', '', 'neg', '', 1.4],
    ['kanji', '一　二　三', '', 'kanji', '', 1.6], ['kanji-comma', '一、二、三、', '', 'kanji', '、', 2.0], ['kanji-paren', '（一）（二）（三）', '（', 'kanji', '）', 3.2],
    ['dai', '第一　第二　第三', '第', 'kanji', '', 2.6], ['dai-jo', '第一条　第二条', '第', 'kanji', '条', 3.6], ['dai-ko', '第一項　第二項', '第', 'kanji', '項', 3.6],
    ['dai-go', '第一号　第二号', '第', 'kanji', '号', 3.6],
    ['roman', 'Ⅰ　Ⅱ　Ⅲ', '', 'roman', '', 1.5], ['roman-dot', 'Ⅰ.　Ⅱ.　Ⅲ.', '', 'roman', '.', 1.7], ['romanl', 'ⅰ　ⅱ　ⅲ', '', 'romanl', '', 1.5],
    ['romanl-paren', '(ⅰ)　(ⅱ)　(ⅲ)', '(', 'romanl', ')', 2.0],
    ['iroha', 'イ　ロ　ハ', '', 'iroha', '', 1.5], ['iroha-paren', '（イ）（ロ）（ハ）', '（', 'iroha', '）', 3.2],
    ['kata', 'ア　イ　ウ', '', 'kata', '', 1.5], ['kata-paren', '（ア）（イ）（ウ）', '（', 'kata', '）', 3.2], ['katac', '㋐　㋑　㋒', '', 'katac', '', 1.4],
    ['hira', 'あ　い　う', '', 'hira', '', 1.5],
    ['alpha-dot', 'a.　b.　c.', '', 'alpha', '.', 1.25], ['alpha-paren', '(a)　(b)　(c)', '(', 'alpha', ')', 1.6], ['ALPHA-dot', 'A.　B.　C.', '', 'ALPHA', '.', 1.35],
    ['alphac', 'ⓐ　ⓑ　ⓒ', '', 'alphac', '', 1.4]
  ];
  SA.numFormat = function (key) {
    for (var i = 0; i < SA.NUM_FORMATS.length; i++) if (SA.NUM_FORMATS[i][0] === key) return SA.NUM_FORMATS[i];
    return null;
  };
  // 階層ごとのはじめの形（あとで選び直せる）
  SA.NUM_DEFAULT = { 1: 'dec-dot', 2: 'paren-dec', 3: 'circled', 4: 'kata-paren', 5: 'alpha-paren' };
  var KANJI = '〇一二三四五六七八九';
  function kanjiNumText(n) {
    if (n < 1 || n > 9999) return String(n);
    var s = '', units = [[1000, '千'], [100, '百'], [10, '十']];
    units.forEach(function (u) {
      var d = Math.floor(n / u[0]);
      if (d) { s += (d > 1 ? KANJI[d] : '') + u[1]; n -= d * u[0]; }
    });
    if (n) s += KANJI[n];
    return s;
  }
  function romanNum(n, lower) {
    if (n < 1 || n > 3999) return String(n);
    var t = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']], s = '';
    t.forEach(function (x) { while (n >= x[0]) { s += x[1]; n -= x[0]; } });
    return lower ? s.toLowerCase() : s;
  }
  /* 番号 n を、番号の種類 sys の文字にする（CSS の @counter-style と同じ決まり） */
  SA.numSysText = function (sys, n) {
    var d = NUM_SYS[sys];
    if (!d) return String(n);
    var sym = Array.from ? Array.from(d.sym || '') : (d.sym || '').split('');
    if (d.sys === 'kanji') return kanjiNumText(n);
    if (d.sys === 'numeric') {
      if (n < 0) return '-' + SA.numSysText(sys, -n);
      var s = '';
      do { s = sym[n % 10] + s; n = Math.floor(n / 10); } while (n > 0);
      return s;
    }
    if (d.sys === 'fixed') {
      if (n >= 1 && n <= sym.length) return sym[n - 1];
      if (d.fb === 'upper-roman') return romanNum(n);
      if (d.fb === 'lower-roman') return romanNum(n, true);
      return String(n);
    }
    if (d.sys === 'alphabetic') {
      if (n < 1) return String(n);
      var k = sym.length, out = '';
      while (n > 0) { n--; out = sym[n % k] + out; n = Math.floor(n / k); }
      return out;
    }
    return String(n);
  };
  SA.numText = function (key, n) {
    var f = SA.numFormat(key);
    if (!f) return String(n);
    return f[2] + SA.numSysText(f[3], n) + f[4];
  };
  /* 番号の形を CSS の @counter-style にする（画面で使う） */
  SA.numCounterCss = function () {
    var css = '';
    Object.keys(NUM_SYS).forEach(function (k) {
      var d = NUM_SYS[k], q = function (c) { return '"' + c + '"'; };
      var sym = Array.from ? Array.from(d.sym || '') : (d.sym || '').split('');
      if (d.sys === 'kanji') {
        var add = [];
        [[1000, '千'], [100, '百'], [10, '十']].forEach(function (u) {
          for (var i = 9; i >= 1; i--) add.push(u[0] * i + ' ' + q((i > 1 ? KANJI[i] : '') + u[1]));
        });
        for (var j = 9; j >= 1; j--) add.push(j + ' ' + q(KANJI[j]));
        css += '@counter-style sa-n-' + k + '{system:additive;additive-symbols:' + add.join(',') + ';range:1 9999;suffix:"";}\n';
      } else {
        css += '@counter-style sa-n-' + k + '{system:' + d.sys + ';symbols:' + sym.map(q).join(' ') + ';suffix:"";' + (d.fb ? 'fallback:' + d.fb + ';' : '') + '}\n';
      }
    });
    return css;
  };

  SA.pLevel = function (p) {
    var m = (p.className || '').match(/lv(\d)/);
    return m ? parseInt(m[1], 10) : 0;
  };

  /* クイズ・問題演習のスライド */
  SA.QUIZ_KINDS = [['fill', '穴埋め'], ['choice', '4択クイズ'], ['essay', '記述'], ['vote', '投票']];
  /* 受講生のスマホのボタンやスライドに出す短い名前（例：穴埋め② ・ 4択① ・ 投票③） */
  SA.QUIZ_SHORT = { fill: '穴埋め', choice: '4択', essay: '記述', vote: '投票' };
  SA.QUIZ_ICONS = { fill: '✏️', choice: '🔢', essay: '📝', vote: '🗳️' };
  /* 同じ種類のクイズの中で何番目か（発表で使うスライドの順。非表示のスライドは数えない）。1から */
  SA.quizNo = function (project, idx) {
    var s = project && project.slides[idx], n = 0;
    if (!s || s.type !== 'quiz') return 0;
    var kind = (s.quiz || {}).kind || 'choice';
    for (var i = 0; i <= idx; i++) { var x = project.slides[i]; if (x.type === 'quiz' && !x.hidden && ((x.quiz || {}).kind || 'choice') === kind) n++; }
    return s.hidden ? 0 : n;
  };
  SA.quizLabel = function (kind, no) { return (SA.QUIZ_SHORT[kind] || 'クイズ') + (no ? SA.circled(no) : ''); };
  SA.normalizeQuiz = function (q) {
    // showSlides：記述の解答画面に出すスライド（このファイルのスライドのID）
    q = SA.merge({ kind: 'choice', title: '', src: '', source: '', fromId: '', toId: '', limit: 10, shuffle: true, topN: 3, questions: [], prompt: '', maxLen: 400, showNames: false, showSlides: [],
      // 投票：items＝選択肢、multi＝いくつでも選べる、showLive＝受け付け中も発表画面にグラフを出す、showStudents＝締め切ったら受講生のスマホにも結果を出す
      items: ['', ''], multi: false, showLive: true, showStudents: true }, q || {});
    q.items = (Array.isArray(q.items) ? q.items : Object.keys(q.items || {}).sort(function (a, b) { return a - b; }).map(function (k) { return q.items[k]; })).map(function (x) { return String(x == null ? '' : x); }).slice(0, 20);
    while (q.items.length < 2) q.items.push('');
    q.showSlides = (Array.isArray(q.showSlides) ? q.showSlides : Object.keys(q.showSlides || {}).map(function (k) { return q.showSlides[k]; })).filter(function (x) { return typeof x === 'string' && x; });
    // 穴埋めのもと：'self'＝このファイルのスライド（範囲を指定）、'file'＝ほかのファイル
    if (q.src !== 'self' && q.src !== 'file') q.src = q.source ? 'file' : 'self';
    q.questions = (q.questions || []).map(function (x) {
      x = SA.merge({ id: SA.uid('q'), text: '', choices: ['', '', '', ''], answer: 0 }, x || {});
      x.choices = (x.choices || []).slice(0, 4);
      while (x.choices.length < 2) x.choices.push('');
      return x;
    });
    return q;
  };
  SA.quizKindName = function (k) { for (var i = 0; i < SA.QUIZ_KINDS.length; i++) if (SA.QUIZ_KINDS[i][0] === k) return SA.QUIZ_KINDS[i][1]; return 'クイズ'; };
  /* 受講生ページの版。受講生ページ（アップロード用）の index.html は、組み立てたときのこの値を自分の版として持つ。
     発表者のアプリは、アップロードされている受講生ページの版がこれより古ければ「アップロードし直してください」と知らせる。
     受講生ページに関わるところ（core.js・render.js・slide.css・受講生ページの元のファイル）を直したら、この値を新しくする */
  SA.STUDENT_VERSION = '2026-12-12a';
  /* 並びをまぜる（クイズの選択肢・問題の順番） */
  SA.shuffle = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  /* クイズの種類の絵文字（どの画面でもここの絵文字を使う。変えるときはここだけ直す） */
  SA.quizIcon = function (k) { return SA.QUIZ_ICONS[k] || '❓'; };

  SA.slideEvents = function (project, idx, ctx) {
    var slide = project.slides[idx];
    // クイズの受け付けは、スライドの位置ではなく、スライドの上のボタンや「🎯」でオン・オフする
    if (slide.type === 'quiz') return { units: [], events: [], initial: 0 };
    var design = project.design;
    var blanks = (ctx.slideBlanks[idx] || []);
    // 同じ番号はまとめて開く
    var groups = [], byNum = {};
    blanks.forEach(function (b) {
      var key = b.nonum ? 'x:' + b.bid : b.n;   // 番号なしの穴埋めは、1つずつ開く
      if (byNum[key] == null) { byNum[key] = groups.length; groups.push({ n: b.n, bids: [] }); }
      groups[byNum[key]].bids.push(b.bid);
    });
    var events = [];
    var anim = SA.normalizeAnim(project.anim, design);
    var units = (anim.on && slide.type === 'body' && slide.focus) ? SA.slideUnits(slide, anim) : [];
    // 単位が1つだけのときは動かさない（穴埋めがあるとき、または「アニメーションを設定する」にした要素で、
    // 開いたときに「全部薄くしておく／まだ何も出さない」にしているときは、1つでも順に進める）
    var oneWhole = units.length === 1 && units[0].whole && anim.start === 'dim';
    if (units.length > 1 || (units.length === 1 && (blanks.length || oneWhole))) {
      var done = {};
      units.forEach(function (u, k) {
        events.push({ type: 'focus', unit: k });
        groups.forEach(function (g, gi) {
          if (done[gi]) return;
          if (g.bids.some(function (b) { return u.blanks.indexOf(b) >= 0; })) { events.push({ type: 'reveal', bids: g.bids, n: g.n }); done[gi] = true; }
        });
      });
      groups.forEach(function (g, gi) { if (!done[gi]) events.push({ type: 'reveal', bids: g.bids, n: g.n }); });
      // 「濃淡」の見せ方では、最後に全体を濃くする手順を入れる（フェードインや強調だけのときは不要）
      if (anim.mode === 'dim' || anim.mode === 'appear-dim') events.push({ type: 'all' });
      // 開いたときに最初の項目を濃くする設定なら、最初の focus を初期状態に含める
      var startFirst = (anim.start || 'first') === 'first';
      return { units: units, events: events, initial: startFirst ? 1 : 0 };
    }
    groups.forEach(function (g) { events.push({ type: 'reveal', bids: g.bids, n: g.n }); });
    return { units: [], events: events, initial: 0 };
  };

  SA.stateAt = function (info, k) {
    var st = { focus: null, revealed: {}, all: false };
    if (info.units.length) st.focus = -1; // -1 = すべて薄い
    for (var i = 0; i < k && i < info.events.length; i++) {
      var e = info.events[i];
      if (e.type === 'focus') st.focus = e.unit;
      else if (e.type === 'reveal') e.bids.forEach(function (b) { st.revealed[b] = true; });
      else if (e.type === 'all') { st.focus = null; st.all = true; }
    }
    return st;
  };

  /* ---------- プロジェクトの整合性チェック（読み込み時） ---------- */
  SA.upgradeProject = function (p) {
    p.meta = SA.merge({ course: '', session: '', title: '', subtitle: '' }, p.meta || {});
    p.anim = SA.normalizeAnim(p.anim, p.design);
    p.design = SA.normalizeDesign(p.design);
    p.bullets = SA.normalizeBullets(p.bullets);
    p.options = SA.merge({ blankRestartAtSection: true, focusDefault: true, tocStart: 1 }, p.options || {});
    p.slides = (p.slides || []).map(function (s) {
      s = SA.merge({ id: SA.uid('s'), type: 'body', heading: '', sectionTitle: '', focus: true, blankRestart: false, hidden: false, notes: '', elements: [] }, s);
      if (s.type === 'quiz') s.quiz = SA.normalizeQuiz(s.quiz);
      s.elements = (s.elements || []).map(function (el) {
        var d = SA.newElement(el.type, {});
        var out = SA.merge(d, el);
        out.id = el.id || d.id;
        if (SA.isLine(out) && (!out.p1 || !out.p2)) SA.lineFromBox(out);
        return out;
      });
      return s;
    });
    return p;
  };

  /* 番号なしの穴埋めを外す（穴埋めクイズに出すスライド用：番号なしの穴埋めは問題ではないので、ふつうの文字にし、穴埋め枠は消す） */
  SA.stripNoNumBlanks = function (slide) {
    function fix(html) {
      if (!html || html.indexOf('data-nonum') < 0) return html;
      var box = document.createElement('div');
      box.innerHTML = html;
      box.querySelectorAll('.sa-blank[data-nonum]').forEach(function (s) { while (s.firstChild) s.parentNode.insertBefore(s.firstChild, s); s.remove(); });
      return box.innerHTML;
    }
    slide.elements = (slide.elements || []).filter(function (el) { return !(el.type === 'shape' && el.blank && el.blankNoNum); });
    slide.elements.forEach(function (el) {
      if (el.type === 'table') (el.rows || []).forEach(function (r) { r.forEach(function (c) { c.html = fix(c.html); }); });
      else if (el.html) el.html = fix(el.html);
    });
    return slide;
  };

  /* 重複した穴埋めIDを直す（コピー＆貼り付けなどで起きる） */
  SA.fixDuplicateBlankIds = function (project) {
    var seen = {}, changed = false;
    function fixHtml(html) {
      if (!html || html.indexOf('sa-blank') < 0) return html;
      var box = document.createElement('div');
      box.innerHTML = html;
      var ch = false;
      box.querySelectorAll('.sa-blank').forEach(function (s) {
        var id = s.getAttribute('data-bid');
        if (!id || seen[id]) { s.setAttribute('data-bid', SA.uid('b')); ch = true; }
        seen[s.getAttribute('data-bid')] = true;
      });
      if (ch) { changed = true; return box.innerHTML; }
      return html;
    }
    project.slides.forEach(function (s) {
      s.elements.forEach(function (el) {
        if (el.type === 'text') el.html = fixHtml(el.html);
        else if (el.type === 'table') el.rows.forEach(function (r) { r.forEach(function (c) { c.html = fixHtml(c.html); }); });
        else if (el.type === 'shape') {
          if (el.blank) { if (!el.bid || seen[el.bid]) { el.bid = SA.uid('b'); changed = true; } seen[el.bid] = true; }
          el.html = fixHtml(el.html);
        }
      });
    });
    return changed;
  };
})();
