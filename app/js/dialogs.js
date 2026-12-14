/* ひらぷ：各種ダイアログ（デザイン、箇条書き、表、PDF、使い方、新規作成） */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var D = SA.dialogs = {};

  /* ---------- プリセットの読み書き ---------- */
  /* プリセット：デザイン・箇条書き・アニメーションのほか、受講生とつなぐ設定（live）やマウスカーソル（cursor）も入っている。
     以前は読むときにデザイン・箇条書き・アニメーション以外を落としていたため、チャットなどの設定が次に開いたときに戻っていた */
  /* 読むだけのとき：読めなかったときは空のプリセットを返す（印 _failed を付ける。これをもとに保存はしない） */
  D.loadPresets = function () {
    return SA.api.presets().then(function (o) {
      o = SA.clone(o || {});
      o.designs = o.designs || []; o.bullets = o.bullets || []; o.anim = o.anim || null;
      return o;
    }).catch(function () {
      var o = { designs: [], bullets: [], anim: null };
      Object.defineProperty(o, '_failed', { value: true, enumerable: false });
      return o;
    });
  };
  /* プリセットを書き換える：いまのファイルを読み（読めなければ書かない）、fn で自分の項目だけを直して書く。
     ・このタブの中の保存は、1つずつ順に行う（字幕とカーソルを続けて保存しても、片方が消えない）
     ・読んだあとにほかのタブなどが書き換えていたら、サーバーが断るので、読み直してもう一度（3回まで） */
  var presetQueue = Promise.resolve();
  D.updatePresets = function (fn) {
    function attempt(n) {
      return SA.api.presets().then(function (cur) {
        var ver = cur && cur._ver;
        cur = SA.clone(cur && typeof cur === 'object' ? cur : {});
        fn(cur);
        return SA.api.savePresets(cur, ver).catch(function (e) {
          if (e && e.presetChanged && n < 3) return attempt(n + 1);
          throw e;
        });
      });
    }
    var job = presetQueue.then(function () { return attempt(0); });
    presetQueue = job.catch(function () { /* 次の保存は続ける */ });
    return job;
  };
  /* デザイン・箇条書きのプリセットを1つだけ足す（同じ名前があれば置きかえる）・消す。
     いまのファイルの内容に、操作した1つだけを反映する（設定の画面を開いたあとに、ほかのタブで保存した
     デザイン・箇条書き・アニメーションの設定を、開いたときの古い内容で戻さないため）。
     返すもの：保存したあとの一覧（画面の一覧を、これに合わせる） */
  D.putPreset = function (kind, item) {
    var list = [];
    return D.updatePresets(function (cur) {
      list = (Array.isArray(cur[kind]) ? cur[kind] : []).slice();
      var k = -1;
      list.forEach(function (x, i) { if (x && x.name === item.name) k = i; });
      if (k >= 0) list[k] = SA.clone(item); else list.push(SA.clone(item));
      cur[kind] = list;
    }).then(function () { return SA.clone(list); });
  };
  D.removePreset = function (kind, item) {
    var list = [], found = false;
    return D.updatePresets(function (cur) {
      var all = Array.isArray(cur[kind]) ? cur[kind] : [];
      // 目印（id）で探す。見つからなければ（ほかのタブで同じ名前に保存し直したなど）名前で探す
      var same = function (x) { return x && item.id && x.id === item.id; };
      if (!all.some(same)) same = function (x) { return x && x.name === item.name; };
      list = all.filter(function (x) { return !same(x); });
      found = list.length !== all.length;
      cur[kind] = list;
    }).then(function () { return { list: SA.clone(list), found: found }; });
  };
  /* 発表のときのマウスカーソル：プリセットに保存して、次にアプリを開いたときも使う */
  D.loadPresets().then(function (ps) { if (ps.cursor && SA.cursorDefaults) SA.cursorPref = SA.merge(SA.cursorDefaults(), ps.cursor); });
  SA.cursorSave = function (c) { return D.updatePresets(function (cur) { cur.cursor = c; }); };
  /* 発表のときの字幕（音声入力）の設定も、プリセットに保存する */
  D.loadPresets().then(function (ps) { if (ps.subtitle && SA.subtitleDefaults) SA.subtitlePref = SA.merge(SA.subtitleDefaults(), ps.subtitle); });
  SA.subtitleSave = function (c) { return D.updatePresets(function (cur) { cur.subtitle = c; }); };

  /* ---------- 表を入れる ---------- */
  D.insertTable = function (cb) {
    var r = h('input', { type: 'number', value: 4, min: 1, max: 30, style: { width: '70px' } });
    var c = h('input', { type: 'number', value: 3, min: 1, max: 12, style: { width: '70px' } });
    UI.modal('表を入れる', h('div', null, [UI.row('行の数', r), UI.row('列の数', c), h('div', { class: 'note', text: '1行目は見出しになります（あとで変えられます）。' })]), [
      { label: 'やめる' },
      { label: '入れる', primary: true, onClick: function () { cb(Math.max(1, parseInt(r.value, 10) || 3), Math.max(1, parseInt(c.value, 10) || 3)); } }
    ], { enterOk: true });
  };

  /* ---------- 設定画面を作る汎用部品 ---------- */
  function field(obj, path, label, type, opts, onChange) {
    var v = UI.getPath(obj, path);
    function set(nv) { UI.setPath(obj, path, nv); onChange(path, nv); }
    var ctrl, refresh = null;
    if (type === 'color') ctrl = UI.color(v, set);
    // 色（空のときは、ほかの設定の色を使う）：空のときは「（全体設定と同じ）」などと出す
    else if (type === 'colorOpt') {
      var fbCol = function () { return UI.getPath(obj, opts.emptyPath) || ''; };
      var sameLab = h('span', { class: 'unit' });
      var rst = h('button', { class: 'btn small', text: '全体設定に戻す' });
      var upd = function (cur) { var same = !cur || String(cur).toUpperCase() === String(fbCol()).toUpperCase(); sameLab.textContent = same ? opts.emptyLabel : ''; rst.style.display = same ? 'none' : ''; };
      var cp = UI.color(v || fbCol(), function (nv) { set(nv); upd(nv); });
      rst.addEventListener('click', function () { set(''); upd(''); cp.setValue(fbCol()); });
      ctrl = h('span', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center' } }, [cp, sameLab, rst]);
      upd(v);
      refresh = function () { var cur = UI.getPath(obj, path); if (!cur) cp.setValue(fbCol()); upd(cur); };
    }
    // 色（空のときは、ほかの設定の色を使う）：空でも今の色を出す
    else if (type === 'colorFb') {
      var cpf = UI.color(v || UI.getPath(obj, opts.fbPath), set);
      ctrl = cpf;
      refresh = function () { if (!UI.getPath(obj, path)) cpf.setValue(UI.getPath(obj, opts.fbPath)); };
    }
    else if (type === 'number') ctrl = UI.num(v, set, opts);
    else if (type === 'text') ctrl = UI.text(v, set, opts);
    else if (type === 'select') ctrl = UI.select(v, opts, function (x) { set(isNaN(+x) || x === '' ? x : (typeof v === 'number' ? +x : x)); });
    else if (type === 'font') ctrl = UI.fontSelect(v, set, true);
    else if (type === 'check') return UI.check(v, label, set);
    var row = UI.row(label, ctrl, opts && opts.unit);
    if (refresh) row._refresh = refresh;   // ほかの設定の色が変わったときに、表示を合わせる
    return row;
  }

  /* ---------- デザイン ---------- */
  var DESIGN_TABS = [
    ['全体', [
      ['font', '基本のフォント', 'font'],
      ['colors.main', 'メインの色', 'color'],
      ['colors.accent', '強調の色', 'color'],
      ['colors.text', '文字の色', 'color']
    ]],
    ['表紙', [
      ['cover.bg', '背景の色', 'color'], ['cover.textColor', '文字の色', 'color'],
      ['cover.align', '文字の揃え', 'select', [['left', '左'], ['center', '中央'], ['right', '右']]],
      ['cover.showToc', '目次を表示する', 'check'], ['cover.showPageNumber', 'ページ番号を表示する', 'check'], ['cover.showProgress', '進み具合バーを表示する', 'check'],
      ['cover.bandHeight', '色の帯の高さ', 'number', { unit: 'px（0＝全面に色）' }], ['cover.lowerBg', '帯の下の色', 'color'],
      ['#左の縦線'], ['cover.line.show', '縦線を引く', 'check'], ['cover.line.x', '左からの位置', 'number', { unit: 'px' }], ['cover.line.w', '太さ', 'number', { unit: 'px' }], ['cover.line.upper', '帯の上の線の色', 'color'], ['cover.line.lower', '帯の下の線の色', 'color'],
      ['#報告名'], ['cover.course.show', '表示する', 'check'], ['cover.course.size', '大きさ', 'number', { unit: 'px' }], ['cover.course.y', '上からの位置', 'number', { unit: 'px' }], ['cover.course.x', '左からの位置', 'number', { unit: 'px' }], ['cover.course.w', '幅', 'number', { unit: 'px' }], ['cover.course.spacing', '字間', 'number', { step: 0.05, unit: '文字分', neg: true }], ['cover.course.bold', '太字', 'check'], ['cover.course.font', 'フォント', 'font'], ['cover.course.color', '色', 'colorOpt', { emptyLabel: '（全体設定と同じ）', emptyPath: 'cover.textColor' }],
      ['#回'], ['cover.session.show', '表示する', 'check'], ['cover.session.size', '大きさ', 'number', { unit: 'px' }], ['cover.session.y', '上からの位置', 'number', { unit: 'px' }], ['cover.session.x', '左からの位置', 'number', { unit: 'px' }], ['cover.session.w', '幅', 'number', { unit: 'px' }], ['cover.session.bold', '太字', 'check'], ['cover.session.font', 'フォント', 'font'], ['cover.session.color', '色', 'colorOpt', { emptyLabel: '（全体設定と同じ）', emptyPath: 'cover.textColor' }],
      ['#テーマ'], ['cover.title.show', '表示する', 'check'], ['cover.title.size', '大きさ', 'number', { unit: 'px' }], ['cover.title.y', '上からの位置', 'number', { unit: 'px' }], ['cover.title.x', '左からの位置', 'number', { unit: 'px' }], ['cover.title.w', '幅', 'number', { unit: 'px' }], ['cover.title.bold', '太字', 'check'], ['cover.title.font', 'フォント', 'font'], ['cover.title.color', '色', 'colorOpt', { emptyLabel: '（全体設定と同じ）', emptyPath: 'cover.textColor' }],
      ['#副題'], ['cover.subtitle.show', '表示する', 'check'], ['cover.subtitle.size', '大きさ', 'number', { unit: 'px' }], ['cover.subtitle.y', '上からの位置', 'number', { unit: 'px' }], ['cover.subtitle.x', '左からの位置', 'number', { unit: 'px' }], ['cover.subtitle.w', '幅', 'number', { unit: 'px' }], ['cover.subtitle.bold', '太字', 'check'], ['cover.subtitle.font', 'フォント', 'font'], ['cover.subtitle.color', '色', 'colorOpt', { emptyLabel: '（全体設定と同じ）', emptyPath: 'cover.textColor' }]
    ]],
    ['中表紙', [
      ['section.bg', '背景の色', 'color'], ['section.color', '文字の色', 'color'], ['section.size', '文字の大きさ', 'number', { unit: 'px' }], ['section.bold', '太字', 'check'],
      ['section.style', '飾り', 'select', [['cross', '太い縦線と横線（十字）'], ['bars', '二重の縦線＋下線'], ['band', '帯'], ['underline', '下線のみ'], ['plain', 'なし']]],
      ['section.barColor', '縦線・帯の色', 'color'], ['section.lineColor', '下線の色', 'color'],
      ['section.format', '表示の形', 'text', { note: '{n}＝番号、{t}＝章の名前' }],
      ['opt:tocStart', '章番号の始まり'],
      ['section.y', '上からの位置', 'number', { unit: 'px' }], ['section.x', '左からの位置', 'number', { unit: 'px' }], ['section.w', '幅', 'number', { unit: 'px' }],
      ['section.showToc', '目次を表示する', 'check'], ['section.showPageNumber', 'ページ番号を表示する', 'check'], ['section.showProgress', '進み具合バーを表示する', 'check']
    ]],
    ['本文', [
      ['body.layout', '目次の場所', 'select', [['top', '上'], ['right', '右']]],
      ['body.outerBg', '外側の色', 'color'], ['body.panelBg', '本文スペースの色', 'color'],
      ['#目次'], ['body.toc.show', '目次を表示する', 'check'], ['body.toc.style', '目次の形', 'select', [['flat', 'すき間なく並べる'], ['tabs', 'タブ型'], ['side', '（右のとき用）']]], ['body.toc.size', '文字の大きさ', 'number', { unit: 'px' }], ['body.toc.height', '高さ', 'number', { unit: 'px' }], ['body.toc.format', '表示の形', 'text'], ['body.toc.bold', '太字', 'check'], ['body.toc.align', '文字の揃え', 'select', [['left', '左'], ['center', '中央']]],
      ['body.toc.activeBg', '今の章：背景', 'color'], ['body.toc.activeColor', '今の章：文字', 'color'], ['body.toc.inactiveBg', 'ほかの章：背景', 'color'], ['body.toc.inactiveColor', 'ほかの章：文字', 'color'], ['body.toc.inactiveOpacity', 'ほかの章の濃さ', 'number', { step: 0.05, unit: '（0〜1）', max: 1 }],
      ['body.toc.sideWidth', '右の列の幅', 'number', { unit: 'px（目次が右のとき）' }],
      ['#見出し'], ['body.heading.size', '文字の大きさ', 'number', { unit: 'px' }], ['body.heading.height', '高さ', 'number', { unit: 'px' }], ['body.heading.color', '文字の色', 'color'], ['body.heading.bg', '帯の色', 'colorFb', { fbPath: 'body.outerBg' }], ['body.heading.bold', '太字', 'check'], ['body.heading.align', '揃え', 'select', [['left', '左'], ['center', '中央']]],
      ['#報告名の表示（目次が右のとき）'], ['body.label.show', '表示する', 'check'], ['body.label.size', '文字の大きさ', 'number', { unit: 'px' }], ['body.label.color', '文字の色', 'color'],
      ['#そのほか'], ['body.showPageNumber', 'ページ番号を表示する', 'check'], ['body.showProgress', '進み具合バーを表示する', 'check']
    ]],
    ['ページ番号・バー', [
      ['#ページ番号'], ['pageNumber.right', '右からの位置', 'number', { unit: 'px' }], ['pageNumber.bottom', '下からの位置', 'number', { unit: 'px' }], ['pageNumber.sep', '区切りの記号', 'text'],
      ['#今のページ'], ['pageNumber.cur.size', '大きさ', 'number', { unit: 'px' }], ['pageNumber.cur.color', '色', 'color'], ['pageNumber.cur.bold', '太字', 'check'], ['pageNumber.cur.font', 'フォント', 'font'],
      ['#区切りの記号'], ['pageNumber.slash.size', '大きさ', 'number', { unit: 'px' }], ['pageNumber.slash.color', '色', 'color'], ['pageNumber.slash.bold', '太字', 'check'], ['pageNumber.slash.font', 'フォント', 'font'],
      ['#全体のページ数'], ['pageNumber.total.size', '大きさ', 'number', { unit: 'px' }], ['pageNumber.total.color', '色', 'color'], ['pageNumber.total.bold', '太字', 'check'], ['pageNumber.total.font', 'フォント', 'font'],
      ['#進み具合バー'], ['progress.height', '太さ', 'number', { unit: 'px（0で非表示）' }], ['progress.color', '進んだ部分の色', 'color'], ['progress.bg', '残りの部分の色', 'color']
    ]],
    ['穴埋め', [
      ['#穴埋めの枠'], ['blank.border', '枠の色', 'color'], ['blank.borderW', '枠の太さ', 'number', { unit: 'px' }], ['blank.bg', '枠の中の色', 'color'], ['blank.numColor', '番号の色', 'color'],
      ['blank.numStyle', '番号の形', 'select', [['circle', '①②③'], ['paren', '(1)(2)(3)'], ['bracket', '[1][2][3]'], ['plain', '1 2 3']]],
      ['blank.pad', '枠の左右のはみ出し', 'number', { unit: 'px' }], ['blank.minWidth', '枠の最低の幅', 'number', { step: 0.5, unit: '文字分（0＝語句の長さ）' }], ['blank.fade', '消えるまでの時間', 'number', { step: 100, unit: 'ミリ秒' }],
      ['#答え（枠が消えたあとの語句）'], ['blank.answerColor', '文字の色', 'color'], ['blank.answerBold', '太字', 'check'], ['blank.answerUnderline', '下線', 'check'],
      ['#番号'], ['opt:blankRestartAtSection', '中表紙ごとに穴埋め番号を①に戻す', 'check']
    ]]
  ];

  function replaceColorDeep(o, from, to) {
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (v && typeof v === 'object') replaceColorDeep(v, from, to);
      else if (typeof v === 'string' && v.toLowerCase() === from.toLowerCase()) o[k] = to;
    });
  }

  D.design = function () {
    var E = SA.editor, p = E.p;
    var work = SA.clone(p.design);
    var workOpt = SA.clone(p.options || {});   // このファイル全体の設定（章の番号・穴埋めの番号）
    var presets = { designs: [], bullets: [] };
    var tab = 0;
    var wrap = h('div', { class: 'design-wrap' });
    var form = h('div', { class: 'design-form' });
    var pv = h('div', { class: 'design-preview' });
    var tabs = h('div', { class: 'tabs' });
    var presetSel = h('select', { style: { minWidth: '200px' } });
    var body = h('div', null, [tabs, wrap]);
    wrap.appendChild(form); wrap.appendChild(pv);

    function sampleProject() {
      var sp = SA.clone(p);
      sp.design = SA.normalizeDesign(work);
      sp.options = SA.clone(workOpt);
      return sp;
    }
    var pvT = null;
    function preview() {
      clearTimeout(pvT);
      pvT = setTimeout(function () {
        pv.innerHTML = '';
        var sp = sampleProject();
        var ctx = SA.computeContext(sp);
        function find(type) { if (sp.slides[E.cur].type === type) return E.cur; for (var i = 0; i < sp.slides.length; i++) if (sp.slides[i].type === type) return i; return -1; }
        var bi = find('body');
        if (bi < 0) { sp.slides.push(SA.newSlide('body', sp, { heading: '見出しの例' })); ctx = SA.computeContext(sp); bi = sp.slides.length - 1; }
        var info = SA.slideEvents(sp, bi, ctx);
        var st = SA.stateAt(info, Math.min(info.events.length, info.initial + 1));
        SA.render.applyBulletCss(sp);
        function box(idx, sc, label, mode, state) {
          if (idx < 0) return;
          pv.appendChild(h('div', { class: 'pv-label', text: label }));
          var b = h('div', { class: 'pv', style: { width: SA.W * sc + 'px', height: SA.H * sc + 'px' } });
          var dom = SA.render.slide(sp, idx, { mode: mode, ctx: ctx, state: state, assetBase: E.assetBase, liveVideo: false });
          dom.style.transform = 'scale(' + sc + ')';
          b.appendChild(dom);
          pv.appendChild(b);
        }
        box(bi, 0.5, '本文（発表のときの見え方：強調表示と穴埋め）', 'present', st);
        var row = h('div', { style: { display: 'flex', gap: '10px' } });
        pv.appendChild(row);
        var keep = pv;
        pv = row;
        var ci = find('cover'), si = find('section');
        if (ci >= 0) { var c1 = h('div'); row.appendChild(c1); pv = c1; box(ci, 0.245, '表紙', 'thumb'); }
        if (si >= 0) { var c2 = h('div'); row.appendChild(c2); pv = c2; box(si, 0.245, '中表紙', 'thumb'); }
        pv = keep;
      }, 120);
    }
    function onChange(path, v, old) {
      if (path === 'body.layout') {
        // 目次の場所を変えたら、その形に合った標準の配置を読み込む（色とフォントは今のまま）
        var bi = SA.defaultDesigns().filter(function (d) { return d.body.layout === v; })[0];
        if (bi) {
          var nb = SA.clone(bi);
          if (work.colors.main.toLowerCase() !== bi.colors.main.toLowerCase()) replaceColorDeep(nb, bi.colors.main, work.colors.main);
          if (work.colors.accent.toLowerCase() !== bi.colors.accent.toLowerCase()) replaceColorDeep(nb, bi.colors.accent, work.colors.accent);
          ['body', 'cover', 'section', 'pageNumber'].forEach(function (k) { work[k] = nb[k]; });
          work.body.layout = v;
          UI.toast('目次の場所に合わせて、表紙・中表紙・本文の配置を標準に戻しました', 3500);
        }
      }
      if (path === 'colors.main' && old) replaceColorDeep(work, old, v);
      if (path === 'colors.accent' && old) replaceColorDeep(work, old, v);
      if (path === 'colors.main' || path === 'colors.accent' || path === 'body.layout') drawForm();
      else form.querySelectorAll('.row').forEach(function (r) { if (r._refresh) r._refresh(); });
      preview();
    }
    function drawForm() {
      form.innerHTML = '';
      DESIGN_TABS[tab][1].forEach(function (f) {
        if (f[0][0] === '#') { form.appendChild(h('h3', { text: f[0].slice(1), style: { fontSize: '13px', color: '#2F5597', margin: '12px 0 4px' } })); return; }
        // 章番号を 0 から始めるか 1 から始めるか（中表紙の番号と、本文の目次の番号の両方）
        if (f[0] === 'opt:tocStart') { form.appendChild(UI.row(f[1], UI.select(workOpt.tocStart === 0 ? '0' : '1', [['1', '1 から（1．2．3．…）'], ['0', '0 から（0．1．2．…）']], function (v) { workOpt.tocStart = v === '0' ? 0 : 1; preview(); }))); return; }
        if (f[0] === 'opt:blankRestartAtSection') { form.appendChild(UI.check(!!workOpt.blankRestartAtSection, f[1], function (v) { workOpt.blankRestartAtSection = v; preview(); })); return; }
        var type = f[2], opts = type === 'select' ? f[3] : (f[3] || {});
        var old = UI.getPath(work, f[0]);
        var row = field(work, f[0], f[1], type, opts, function (path, v) { var o = old; old = v; onChange(path, v, o); });
        // 目次が右のときは、上の目次だけの設定（形・揃え）は選べない
        if ((f[0] === 'body.toc.style' || f[0] === 'body.toc.align') && work.body.layout === 'right') {
          row.querySelectorAll('select,input,button').forEach(function (x) { x.disabled = true; });
          row.classList.add('disabled');
        }
        form.appendChild(row);
        if (opts && opts.note) form.appendChild(h('div', { class: 'note', text: opts.note }));
      });
    }
    function drawTabs() {
      tabs.innerHTML = '';
      DESIGN_TABS.forEach(function (t, i) {
        tabs.appendChild(h('button', { class: i === tab ? 'on' : '', text: t[0], onclick: function () { tab = i; drawTabs(); drawForm(); } }));
      });
    }
    function fillPresets() {
      presetSel.innerHTML = '';
      presetSel.appendChild(h('option', { value: '', text: 'プリセットを選ぶ…' }));
      SA.defaultDesigns().forEach(function (d) { presetSel.appendChild(h('option', { value: 'b:' + d.id, text: d.name + '（標準）' })); });
      presets.designs.forEach(function (d, i) { presetSel.appendChild(h('option', { value: 's:' + i, text: d.name })); });
    }
    presetSel.addEventListener('change', function () {
      var v = presetSel.value;
      if (!v) return;
      var d = v[0] === 'b' ? SA.defaultDesigns().filter(function (x) { return 'b:' + x.id === v; })[0] : presets.designs[+v.slice(2)];
      if (d) { work = SA.normalizeDesign(SA.clone(d)); drawForm(); preview(); UI.toast('「' + d.name + '」を読み込みました。「適用」を押すと反映されます'); }
    });
    drawTabs(); drawForm(); preview();
    D.loadPresets().then(function (ps) { presets = ps; presets.loaded = true; fillPresets(); });
    fillPresets();

    var m = UI.modal('デザインの設定', body, [
      { label: 'プリセットとして保存', left: true, keep: true, onClick: function () {
        if (!presets.loaded) { UI.toast('プリセットを読み込み中です。少し待ってからもう一度押してください'); return; }
        UI.prompt('デザインのプリセットとして保存', 'プリセットの名前（同じ名前があれば上書きします）', work.name || '').then(function (name) {
          if (!name) return;
          var d = SA.clone(work); d.name = name; d.id = 'u' + Date.now();
          D.putPreset('designs', d).then(function (list) { presets.designs = list; fillPresets(); UI.toast('保存しました'); }).catch(function (e) { UI.toast('保存できませんでした：' + e.message); });
        });
      } },
      { label: 'プリセットを削除', left: true, keep: true, onClick: function () {
        if (!presets.loaded) { UI.toast('プリセットを読み込み中です。少し待ってからもう一度押してください'); return; }
        var v = presetSel.value;
        if (!v || v[0] !== 's') { UI.toast('削除するには、上の一覧で保存したプリセットを選んでください'); return; }
        var d = presets.designs[+v.slice(2)];
        UI.confirm('プリセット「' + d.name + '」を削除しますか？', '削除').then(function (ok) {
          if (!ok) return;
          D.removePreset('designs', d).then(function (r) { presets.designs = r.list; fillPresets(); UI.toast(r.found ? '削除しました' : 'すでに削除されていました'); }).catch(function (e) { UI.toast('削除できませんでした：' + e.message); });
        });
      } },
      { label: 'やめる', onClick: function () { SA.render.applyBulletCss(p); } },
      { label: '適用', primary: true, onClick: function () {
        var oldD = p.design, newD = SA.normalizeDesign(work);
        var moved = D.remapElements(p, oldD, newD);
        p.design = newD; p.options = SA.merge(p.options || {}, workOpt); SA.render.applyBulletCss(p); E.commit();
        if (moved) UI.toast('文字や図の位置を、新しい本文スペースに合わせて動かしました（Ctrl+Z で元に戻せます）', 4500);
      } }
    ], { wide: true, focus: false });
    m.left.insertBefore(presetSel, m.left.firstChild);
  };

  /* 本文スペースの位置が変わったとき、要素を新しい場所へ移す */
  D.remapElements = function (p, oldD, newD) {
    var a = SA.bodyArea(oldD, 'body'), b = SA.bodyArea(newD, 'body');
    if (Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2 && Math.abs(a.w - b.w) < 2 && Math.abs(a.h - b.h) < 2) return false;
    var sx = b.w / a.w, sy = b.h / a.h, any = false;
    p.slides.forEach(function (s) {
      if (s.type === 'cover') return;
      s.elements.forEach(function (el) {
        if (SA.isLine(el)) {
          var en = SA.lineEnds(el).map(function (pt) { return { x: b.x + (pt.x - a.x) * sx, y: b.y + (pt.y - a.y) * sy }; });
          SA.normalizeLine(el, en[0], en[1]);
          any = true;
          return;
        }
        var nx = b.x + (el.x - a.x) * sx, ny = b.y + (el.y - a.y) * sy, nw = el.w * sx, nh = el.h * sy;
        if (el.type === 'image' || el.type === 'youtube' || (el.type === 'shape' && el.blank)) {
          var k = el.type === 'shape' ? 1 : Math.min(sx, sy);
          var cw = el.w * k, ch = el.h * k;
          if (el.type === 'shape') { nx = b.x + (el.x - a.x) * sx; ny = b.y + (el.y - a.y) * sy; }
          else { nx += (nw - cw) / 2; ny += (nh - ch) / 2; }
          nw = cw; nh = ch;
        }
        el.x = Math.round(nx); el.y = Math.round(ny); el.w = Math.max(10, Math.round(nw)); el.h = Math.max(10, Math.round(nh));
        any = true;
      });
    });
    return any;
  };

  /* ---------- 箇条書き ---------- */
  D.bullets = function () {
    var E = SA.editor, p = E.p;
    var work = SA.normalizeBullets(SA.clone(p.bullets));
    var presets = { designs: [], bullets: [] };
    var table = h('table', { class: 'bullet-table' });
    var pv = h('div', { class: 'pv', style: { width: SA.W * 0.5 + 'px', height: SA.H * 0.5 + 'px', marginTop: '10px' } });
    var presetSel = h('select', { style: { minWidth: '180px' } });
    var plainRow = h('div');
    var body = h('div', null, [table, plainRow, h('div', { class: 'pv-label', text: '見本' }), pv]);

    function draw() {
      table.innerHTML = '';
      table.appendChild(h('tr', null, ['レベル', '記号', '記号の色', '記号の倍率', '記号の上下', 'フォント', '大きさ', '文字の色', '太字', '文字の位置', '記号の幅', '前の間隔', '行間'].map(function (t) { return h('th', { text: t }); })));
      for (var lv = 1; lv <= 5; lv++) (function (lv) {
        var L = work.levels[lv];
        var tr = h('tr');
        tr.appendChild(h('td', { text: String(lv) }));
        var symOpts = SA.BULLET_SYMBOLS.slice();
        if (symOpts.indexOf(L.symbol) < 0) symOpts.push(L.symbol);
        symOpts.push('__other');
        var ss = UI.select(L.symbol, symOpts.map(function (s) { return [s, s === '__other' ? 'その他…' : s]; }), function (v) {
          if (v === '__other') { UI.prompt('記号', '記号にしたい文字を入力してください（例：★、◎、→）', '').then(function (x) { if (x) { L.symbol = x.trim(); } draw(); pvDraw(); }); return; }
          L.symbol = v; pvDraw();
        });
        tr.appendChild(h('td', null, [ss]));
        tr.appendChild(h('td', null, [UI.color(L.symbolColor || '#2F5597', function (v) { L.symbolColor = v; pvDraw(); }, false)]));
        tr.appendChild(h('td', null, [UI.num(L.symbolScale, function (v) { L.symbolScale = v; pvDraw(); }, { step: 0.1 })]));
        var yIn = UI.num(L.symbolY || 0, function (v) { L.symbolY = v; pvDraw(); }, { step: 1, neg: true });
        yIn.title = '記号を上下に動かします（文字の高さに対する%。プラスで上、マイナスで下）';
        tr.appendChild(h('td', null, [yIn]));
        var fs = UI.fontSelect(L.font, function (v) { L.font = v; pvDraw(); }, true);
        tr.appendChild(h('td', null, [fs]));
        tr.appendChild(h('td', null, [UI.num(L.size, function (v) { L.size = v; pvDraw(); })]));
        tr.appendChild(h('td', null, [UI.color(L.color || '#1A1A1A', function (v) { L.color = v; pvDraw(); })]));
        var cb = h('input', { type: 'checkbox' }); cb.checked = !!L.bold; cb.addEventListener('change', function () { L.bold = cb.checked; pvDraw(); });
        tr.appendChild(h('td', null, [cb]));
        tr.appendChild(h('td', null, [UI.num(L.indent, function (v) { L.indent = v; pvDraw(); })]));
        tr.appendChild(h('td', null, [UI.num(L.hang, function (v) { L.hang = v; pvDraw(); })]));
        tr.appendChild(h('td', null, [UI.num(L.before, function (v) { L.before = v; pvDraw(); })]));
        tr.appendChild(h('td', null, [UI.num(L.lineHeight, function (v) { L.lineHeight = v; pvDraw(); }, { step: 0.05, min: 0.5 })]));
        table.appendChild(tr);
      })(lv);
      plainRow.innerHTML = '';
      plainRow.appendChild(h('div', { class: 'btns' }, [
        h('button', { class: 'btn small', text: '初期設定に戻す', onclick: function () {
          UI.confirm('箇条書きの設定を、初期設定（はじめの状態）に戻しますか？（「適用」を押すまでは、スライドは変わりません）', '初期設定に戻す').then(function (ok) {
            if (!ok) return;
            work = SA.normalizeBullets(SA.clone(SA.defaultBullets()[0]));
            draw(); pvDraw();
          });
        } })
      ]));
    }
    function pvDraw() {
      var sp = SA.clone(p);
      sp.bullets = work;
      var s = SA.newSlide('body', sp, { heading: '箇条書きの見本', empty: true });
      var a = SA.bodyArea(sp.design, 'body');
      s.elements.push(SA.newElement('text', { x: a.x + 20, y: a.y + 10, w: a.w - 40, h: a.h - 20, html:
        '<p class="lv1">レベル1の箇条書き（教育基本法の目的）</p><p class="lv2">レベル2：人格の完成を目指す</p><p class="lv3">レベル3：平和で民主的な国家及び社会の形成者</p><p class="lv4">レベル4：心身ともに健康な国民の育成</p><p class="lv5">レベル5：細かい補足</p><p class="lv1">レベル1の2つ目（<span class="sa-blank" data-bid="pvb">教育委員会</span>）</p>' }));
      sp.slides = [s];
      var ctx = SA.computeContext(sp);
      SA.render.applyBulletCss(sp);
      pv.innerHTML = '';
      var dom = SA.render.slide(sp, 0, { mode: 'edit', ctx: ctx });
      dom.style.transform = 'scale(0.5)';
      pv.appendChild(dom);
    }
    function fillPresets() {
      presetSel.innerHTML = '';
      presetSel.appendChild(h('option', { value: '', text: 'プリセットを選ぶ…' }));
      SA.defaultBullets().forEach(function (b) { presetSel.appendChild(h('option', { value: 'b:' + b.id, text: b.name + '（標準）' })); });
      presets.bullets.forEach(function (b, i) { presetSel.appendChild(h('option', { value: 's:' + i, text: b.name })); });
    }
    presetSel.addEventListener('change', function () {
      var v = presetSel.value;
      if (!v) return;
      var b = v[0] === 'b' ? SA.defaultBullets().filter(function (x) { return 'b:' + x.id === v; })[0] : presets.bullets[+v.slice(2)];
      if (b) { work = SA.normalizeBullets(SA.clone(b)); draw(); pvDraw(); }
    });
    draw(); pvDraw(); fillPresets();
    D.loadPresets().then(function (ps) { presets = ps; presets.loaded = true; fillPresets(); });
    var m = UI.modal('箇条書きの設定', body, [
      { label: 'プリセットとして保存', left: true, keep: true, onClick: function () {
        if (!presets.loaded) { UI.toast('プリセットを読み込み中です。少し待ってからもう一度押してください'); return; }
        UI.prompt('箇条書きのプリセットとして保存', 'プリセットの名前（同じ名前があれば上書きします）', work.name || '').then(function (name) {
          if (!name) return;
          var b = SA.clone(work); b.name = name; b.id = 'u' + Date.now();
          D.putPreset('bullets', b).then(function (list) { presets.bullets = list; fillPresets(); UI.toast('保存しました'); }).catch(function (e) { UI.toast('保存できませんでした：' + e.message); });
        });
      } },
      { label: 'プリセットを削除', left: true, keep: true, onClick: function () {
        if (!presets.loaded) { UI.toast('プリセットを読み込み中です。少し待ってからもう一度押してください'); return; }
        var v = presetSel.value;
        if (!v || v[0] !== 's') { UI.toast('削除するには、上の一覧で保存したプリセットを選んでください'); return; }
        D.removePreset('bullets', presets.bullets[+v.slice(2)]).then(function (r) { presets.bullets = r.list; fillPresets(); UI.toast(r.found ? '削除しました' : 'すでに削除されていました'); }).catch(function (e) { UI.toast('削除できませんでした：' + e.message); });
      } },
      { label: 'やめる', onClick: function () { SA.render.applyBulletCss(p); } },
      { label: '適用', primary: true, onClick: function () { p.bullets = work; SA.render.applyBulletCss(p); E.commit(); } }
    ], { wide: true, focus: false });
    m.left.insertBefore(presetSel, m.left.firstChild);
  };

  /* ---------- アニメーションの設定 ---------- */
  var ANIM_MODES = [
    ['dim', '濃淡の切り替え', '説明している項目を濃く、ほかを薄く表示します。最後に全体が濃くなります。'],
    ['appear', '1つずつフェードイン', 'まだ説明していない項目は隠れていて、1つずつ現れます。出た項目はそのまま残ります。'],
    ['appear-dim', 'フェードイン＋前の項目を薄く', '1つずつ現れ、説明が終わった項目は薄くなります。最後に全体が濃くなります。'],
    ['emph', '動きだけ（濃淡なし）', 'すべて濃く表示したまま、説明する項目だけが揺れるなどの動きで目立ちます。']
  ];
  var ANIM_EFFECTS = [['none', 'なし'], ['shake', '揺れる'], ['pop', '少し大きくなる'], ['glow', '光る'], ['slide', '横からすべり込む'], ['rise', '下から浮かび上がる']];

  D.anim = function () {
    var E = SA.editor, p = E.p;
    var work = SA.clone(SA.normalizeAnim(p.anim, p.design));
    var focusDef = !!(p.options && p.options.focusDefault);   // このファイルで新しく作る本文スライドの標準
    var form = h('div', { class: 'design-form', style: { width: '400px' } });
    var pvBox = h('div', { class: 'pv', style: { width: SA.W * 0.5 + 'px', height: SA.H * 0.5 + 'px' } });
    var pvInfo = h('div', { class: 'note' });
    var pvBtns = h('div', { class: 'btns' });
    var right = h('div', { class: 'design-preview' }, [h('div', { class: 'pv-label', text: '見本（「次へ」を押すと、発表のときと同じように進みます）' }), pvBox, pvBtns, pvInfo]);
    var body = h('div', { class: 'design-wrap' }, [form, right]);

    /* 見本：今のスライド（なければ見本の箇条書き）で、発表と同じ手順を再生する */
    var pv = { step: 0, timer: null };
    function sampleProject() {
      var sp = SA.clone(p);
      sp.anim = SA.clone(work);
      var s = sp.slides[E.cur];
      var ok = s && s.type === 'body' && SA.slideUnits(s, sp.anim).length > 1;
      if (!ok) {
        s = SA.newSlide('body', sp, { heading: 'アニメーションの見本', empty: true });
        var a = SA.bodyArea(sp.design, 'body');
        s.elements.push(SA.newElement('text', { x: a.x + 30, y: a.y + 20, w: a.w - 60, h: a.h - 40, html:
          '<p class="lv1">1つ目の項目：教育基本法の目的</p><p class="lv2">人格の完成を目指す</p><p class="lv1">2つ目の項目：<span class="sa-blank" data-bid="pv1">教育委員会</span>の役割</p><p class="lv1">3つ目の項目：学校の設置者</p>' }));
        sp.slides = [s];
        pv.idx = 0;
      } else pv.idx = E.cur;
      sp.slides[pv.idx].focus = true;
      return sp;
    }
    function pvRender() {
      pv.sp = sampleProject();
      pv.ctx = SA.computeContext(pv.sp);
      pv.info = SA.slideEvents(pv.sp, pv.idx, pv.ctx);
      pv.step = pv.info.initial;
      SA.render.applyBulletCss(pv.sp);
      pvBox.innerHTML = '';
      pv.dom = SA.render.slide(pv.sp, pv.idx, { mode: 'present', ctx: pv.ctx, state: SA.stateAt(pv.info, pv.step), assetBase: E.assetBase, liveVideo: false });
      pv.dom.style.transform = 'scale(0.5)';
      pvBox.appendChild(pv.dom);
      if (pv.dom._focused) SA.playEffect(pv.sp, pv.dom._focused);
      pvInfo.textContent = work.on ? '手順 ' + (pv.step + 1) + ' / ' + (pv.info.events.length + 1) : 'アニメーションはオフです（穴埋めだけが順に開きます）';
    }
    function pvNext() {
      if (pv.step >= pv.info.events.length) { pvRender(); return; }
      var prev = SA.stateAt(pv.info, pv.step);
      pv.step++;
      var st = SA.stateAt(pv.info, pv.step);
      pv.dom.querySelectorAll('.sa-blank,.sa-boxblank').forEach(function (b) { b.classList.toggle('sa-rev', !!st.revealed[b.getAttribute('data-bid')]); });
      var focused = SA.render.applyFocus(pv.dom, pv.sp, pv.sp.slides[pv.idx], st);
      if (focused && st.focus !== prev.focus) SA.playEffect(pv.sp, focused);
      pvInfo.textContent = work.on ? '手順 ' + (pv.step + 1) + ' / ' + (pv.info.events.length + 1) : 'アニメーションはオフです（穴埋めだけが順に開きます）';
    }
    var autoBtn = h('button', { class: 'btn small', text: '▶ 自動で再生' });
    autoBtn.addEventListener('click', function () {
      if (pv.timer) { clearInterval(pv.timer); pv.timer = null; autoBtn.textContent = '▶ 自動で再生'; return; }
      pvRender();
      pv.timer = setInterval(pvNext, 1300);
      autoBtn.textContent = '■ 止める';
    });
    pvBtns.appendChild(h('button', { class: 'btn small primary', text: '次へ ▶', onclick: pvNext }));
    pvBtns.appendChild(h('button', { class: 'btn small', text: '最初から', onclick: pvRender }));
    pvBtns.appendChild(autoBtn);

    function drawForm() {
      form.innerHTML = '';
      var onChk = UI.check(work.on, 'アニメーションを使う', function (v) { work.on = v; drawForm(); pvRender(); });
      onChk.style.fontSize = '14px';
      form.appendChild(onChk);
      form.appendChild(h('div', { class: 'note', text: 'オフにすると、箇条書きの濃淡の切り替えや揺れなどの動きはなくなり、穴埋めだけが順に開きます。' }));
      var box = h('div', { style: { opacity: work.on ? 1 : 0.4, pointerEvents: work.on ? 'auto' : 'none' } });
      form.appendChild(box);
      box.appendChild(h('h3', { text: '見せ方', style: { fontSize: '13px', color: '#2F5597', margin: '12px 0 4px' } }));
      ANIM_MODES.forEach(function (m) {
        var r = h('input', { type: 'radio', name: 'anim-mode' });
        r.checked = work.mode === m[0];
        r.addEventListener('change', function () { work.mode = m[0]; drawForm(); pvRender(); });
        box.appendChild(h('div', { class: 'row check' }, [h('label', { class: 'c' }, [r, h('b', { text: m[1] })])]));
        box.appendChild(h('div', { class: 'note', style: { margin: '-2px 0 6px 24px' }, text: m[2] }));
      });
      box.appendChild(h('h3', { text: '動き', style: { fontSize: '13px', color: '#2F5597', margin: '12px 0 4px' } }));
      box.appendChild(UI.row(work.mode === 'appear' || work.mode === 'appear-dim' ? '現れるときの動き' : '強調するときの動き', UI.select(work.effect, ANIM_EFFECTS, function (v) { work.effect = v; drawForm(); pvRender(); })));
      if (work.mode === 'emph' && work.effect === 'none') box.appendChild(h('div', { class: 'note warn', text: '「動きだけ」の見せ方では、動きを「なし」にすると何も変わりません。' }));
      var ampLabel = work.effect === 'shake' ? '揺れの大きさ' : '動きの大きさ';
      var amp = UI.num(work.amp, function (v) { work.amp = Math.max(1, Math.min(40, v)); pvRender(); });
      box.appendChild(UI.row(ampLabel, amp, 'px（1〜40。標準は5）'));
      box.appendChild(UI.row(work.effect === 'shake' ? '揺れの時間' : '動きの時間', UI.num(work.duration, function (v) { work.duration = Math.max(100, Math.min(5000, v)); pvRender(); }, { step: 100 }), 'ミリ秒（標準は700）'));
      box.appendChild(UI.row('切り替えの速さ', UI.num(work.fade, function (v) { work.fade = Math.max(0, Math.min(3000, v)); pvRender(); }, { step: 50 }), 'ミリ秒（濃淡・フェードの時間）'));
      if (work.mode === 'dim' || work.mode === 'appear-dim') box.appendChild(UI.row('薄くしたときの濃さ', UI.num(work.dim, function (v) { work.dim = Math.max(0, Math.min(1, v)); pvRender(); }, { step: 0.05 }), '（0＝見えない〜1＝そのまま）'));
      if (work.mode === 'dim') {
        box.appendChild(UI.check(!!work.keep, '一度濃く表示した項目は、そのまま濃く表示する', function (v) { work.keep = v; pvRender(); }));
        box.appendChild(h('div', { class: 'note', style: { margin: '-2px 0 6px 24px' }, text: 'オンにすると、説明が済んだ項目は薄くならず、まだ説明していない項目だけが薄く表示されます。' }));
      }
      box.appendChild(h('h3', { text: '進め方', style: { fontSize: '13px', color: '#2F5597', margin: '12px 0 4px' } }));
      box.appendChild(h('div', { class: 'note', text: 'アニメーションがつくのは、箇条書きの枠の行と、右のパネルで「アニメーションを設定する」にした文字の枠・表・図形・画像です（文字の枠の中の行には、アニメーションはつきません）。順番は、右のパネルの「アニメーションの順番」で変えられます。' }));
      box.appendChild(UI.row('1回で進むまとまり', UI.select(work.unit, [['top', '箇条書き1とその下の段落'], ['each', '1段落ずつ']], function (v) { work.unit = v; pvRender(); })));
      box.appendChild(UI.row('スライドを開いたとき', UI.select(work.start, [['first', '最初の項目から始める'], ['dim', work.mode === 'appear' || work.mode === 'appear-dim' ? 'まだ何も出さない' : '全部薄くしておく']], function (v) { work.start = v; pvRender(); })));
      box.appendChild(UI.check(focusDef, '新しい本文スライドではアニメーションを使う', function (v) { focusDef = v; }));
    }
    drawForm();
    pvRender();
    UI.modal('アニメーションの設定', body, [
      { label: 'この設定を新しいスライドの標準にする', left: true, keep: true, onClick: function () {
        D.updatePresets(function (cur) { cur.anim = SA.clone(work); }).then(function () { UI.toast('新しく作るスライドで、この設定を使います'); }).catch(function (e) { UI.toast('保存できませんでした：' + e.message); });
      } },
      { label: 'やめる', onClick: function () { if (pv.timer) clearInterval(pv.timer); SA.render.applyBulletCss(p); } },
      { label: '適用', primary: true, onClick: function () { if (pv.timer) clearInterval(pv.timer); p.anim = SA.normalizeAnim(work); p.options = p.options || {}; p.options.focusDefault = focusDef; SA.render.applyBulletCss(p); E.commit(); } }
    ], { wide: true, focus: false, onClose: function () { if (pv.timer) clearInterval(pv.timer); } });
  };

  /* ---------- PDF出力 ---------- */
  D.pdf = function () {
    var mode = 'print-blank';
    var r1 = h('input', { type: 'radio', name: 'pdfm', checked: true });
    var r2 = h('input', { type: 'radio', name: 'pdfm' });
    r1.addEventListener('change', function () { mode = 'print-blank'; });
    r2.addEventListener('change', function () { mode = 'print-answer'; });
    var body = h('div', null, [
      h('div', { class: 'row check' }, [h('label', { class: 'c' }, [r1, '穴埋めを枠で隠す'])]),
      h('div', { class: 'row check' }, [h('label', { class: 'c' }, [r2, '穴埋めの答えを表示する'])]),
      h('div', { class: 'note', html: '「印刷する」を押すと印刷の画面が開きます。<b>送信先（プリンター）で「PDFに保存」</b>を選んで保存してください。<br>非表示にしたスライドは入りません。' })
    ]);
    UI.modal('PDF出力', body, [
      { label: 'やめる' },
      { label: '印刷する', primary: true, onClick: function () { setTimeout(function () { SA.exporter.print(mode); }, 50); } }
    ]);
  };

  /* ---------- 使い方 ---------- */
  D.help = function () {
    var rows = [
      ['スライドを足す', '左下の「＋本文」「＋中表紙」「＋表紙」。左の一覧はスライドの絵をドラッグで並べ替え、右クリックで複製・削除・非表示'],
      ['表・文字の貼り付け', 'PowerPoint・Word・Excel（とウェブ）でコピーした表は、このアプリの表として貼り付けます（結合したセル・セルの色・列の幅も写します）。PowerPoint や Word のテキストボックスは、テキストボックスとして貼り付けます。画像として貼り付けたいときは、貼り付けたあとに下に出る「画像として貼り付ける」を押してください'],
      ['スライドのコピー・移動', '左の一覧でスライドを選んで Ctrl+C（コピー）・Ctrl+X（切り取り）、スライドとスライドの間（すき間）をクリックして Ctrl+V で、そこに貼り付けます（間を選ばずに Ctrl+V なら、今のスライドのあと）。ほかの資料にも貼り付けられます（画像・動画も写します）。スライドの間を選んでから「＋ 本文」などを押すと、そこに新しいスライドが入ります'],
      ['スライドをまとめて選ぶ', '左の一覧の番号の列やすきまなど、スライドの絵のない所からドラッグすると、範囲に入ったスライドをまとめて選べます（Ctrl を押しながらだと、今の選択に足す）。Ctrl+クリックで1枚ずつ、Shift+クリックで続けて選ぶこともできます。選んだスライドは、上の帯や右クリック、Delete キーでまとめて削除・非表示にできます'],
      ['まとめて削除', '左の一覧で Ctrl を押しながらクリックすると1枚ずつ、Shift を押しながらクリックすると範囲で、スライドを複数選べます（Ctrl+A ですべて）。一覧の上の「削除」か Delete キーで、まとめて削除できます（Ctrl+Z で元に戻せます）。右クリックで、まとめて非表示にもできます'],
      ['文字を入れる', '「☰ 箇条書き」で箇条書きの枠、「Ａ 文字」で記号なしの文字の枠を作ります。Tab で箇条書きを下げる、Shift+Tab で上げる'],
      ['箇条書きの番号', '箇条書きの行を選んで、右の「箇条書きの記号を番号にする」にチェックを入れると、同じ階層の続いた行が 1. 2. 3. のような連番になります。「記号」で ①・１・（１）・一・（一）・第一条・Ⅰ・ⅰ・イ・ア などに変えられます。「この行の番号」で、途中の番号から始めることもできます'],
      ['穴埋めにする', '文字を編集中に語句をなぞって選び、<span class="kbd">F2</span> か「穴埋めにする」。番号は自動。同じ番号にするには右のパネルで設定。右のパネルの「番号を付与しない」にチェックを入れると、前後の番号とは関係なく、スライドの一部を隠すだけの穴埋めになります（穴埋めクイズの問題にもなりません）'],
      ['回転', '図形・画像・文字の枠は、選ぶと上に出る丸いつまみをドラッグすると回転できます（Shiftを押しながらだと15度ずつ）。右のパネルで角度を数字で入れることもできます'],
      ['線・矢印', '「図形」から線か矢印を選び、始点をクリックして終点までドラッグ（または終点をもう一度クリック）します。あとから始点・終点の丸をドラッグして調整でき、線の幅は右のパネルで変えます（Shiftで45度ずつ）'],
      ['表のセル', '表を選んでからセルをクリックすると1つのセルを、セルからセルへドラッグ（または Shift+クリック）すると範囲を選べます。右のパネルの「選んでいるセル」で、セルの背景の色・文字の色を変えたり、「セルを結合」「結合を解除」をしたりできます。上のバーのＡ＋・Ａ－は、セルごとの文字の大きさの違いを残したまま大きく・小さくします'],
      ['図の一部を隠す', '「穴埋め枠」を図や表の上に置く（番号は文字の穴埋めと続き番号）'],
      ['目次', '中表紙の「章の名前」が本文スライドの目次に自動で並び、今の章が濃く表示されます'],
      ['表紙・見出しなど', '表紙の文字、中表紙の章の名前、本文の見出しは、スライド上をクリックするとその場で書き換えられます（Enterで確定）。ドラッグで位置を動かせ、ページ番号もドラッグで動かせます。書式と位置は同じ種類のスライドに共通です'],
      ['PDF・PPTXを取り込む', '一覧の画面の「PDF・PPTXを取り込む」で、PDF か PowerPoint（.pptx）のファイルを取り込めます。PDF は1ページを1枚のスライド（ページ全体の画像。文字は書き換えられません）にし、「デザインを使わない」（見出し・目次・ページ番号を重ねない）にします。本文スライドの右のパネルの「デザインを使わない」で、ほかのスライドもこの形にできます'],
      ['文字の枠', '文字の枠をクリックすると、その場所から文字を書けます。文字のある行は、どこをドラッグしても文字を選びます（コピーなどに。行の左は行の先頭、行の右は行の終わりから）。枠を動かすときは、枠の線か、文の上や下の空きをドラッグします（枠だけを選ぶときは Esc）'],
      ['画像・動画', '「画像・動画」ボタン、ドラッグ＆ドロップ、Ctrl+V の貼り付けのどれでも入れられます。動画（mp4 など）は発表のときにスクリーンで再生できます（参加者のスマホとPowerPointには、動画の代わりに枠が出ます）。画像は右のパネルの「トリミング」で切り取れます'],
      ['発表', '<span class="kbd">F5</span> 最初から、<span class="kbd">Shift+F5</span> このスライドから'],
      ['アニメーション', '「アニメーションの設定」で、オン・オフ、見せ方（濃淡の切り替え／1つずつフェードイン／フェードイン＋前の項目を薄く／動きだけ）、揺れの大きさや時間を決めます。アニメーションがつくのは箇条書きの枠の行と、右のパネルで「アニメーションを設定する」にした文字の枠・表・図形・画像です（文字の枠の中の行にはつきません）。進む順番は、何も選んでいないときの右のパネル、またはアニメーションを設定した要素を選んだときの右のパネルの「アニメーションの順番」で▲▼を押して変えられます'],
      ['字幕（音声入力）', '発表中に 🎤 ボタン（または S キー）で、話した言葉を字幕にして画面に出します（聞こえにくい参加者への情報保障に）。🎤 ボタンの設定で、場所（スライドの下に帯を作る／スライドに重ねる）・幅・行数・フォント・大きさ・色・縁取り・背景・消すまでの時間を決められます。動画を流すときなどは H キー（または 🎤 の「字幕を一時的に隠す」）で、聞き取りを続けたまま字幕だけを隠せます。字幕に使うマイク（ワイヤレスマイクの受信機など）は、🎤 の設定の「マイク」で選べます（Chrome 133 以降）。Chrome か Edge で使えます（音声はブラウザーの会社のサーバーで文字になるので、インターネットが必要です）'],
      ['発表中の操作', '→・↓・Space・Enter・クリック：次へ（穴埋め→強調→次のスライド）／ ←・↑・右クリック：戻る／ 数字＋Enter：そのページへ／ G：スライド一覧／ B：画面を黒く／ W：白く／ M：マウスカーソルの切り替え／ S：字幕（音声入力）を始める・止める／ H：字幕を一時的に隠す・戻す（聞き取りは続ける）／ T：時刻の表示・非表示（🕒 ボタンで表示の仕方・大きさ・場所を選べます）／ F：全画面の切り替え／ Esc：終了。左下のボタンは、マウスをボタンのある画面の角のあたりに近づけると出ます（🖱 の設定で「マウスを動かしたとき」にも変えられます）。左端の「⋮⋮」をドラッグして動かせます。参加者とつないでいるとき：Q・Shift＋Q：参加用QRコード（大・小）／ C：コメントの表示の切り替え／ X：画面上のコメントを消す。プレゼン用リモコンも使えます'],
      ['クイズ・問題演習', '左下の「＋ クイズ」で、スライドとスライドのあいだに問題演習を入れます（穴埋め／4択クイズ／記述）。受け付けのオン・オフはクイズごとに、クイズのスライドの上のボタン、発表中の左下の「🎯」、または「📱 参加者とつなぐ」の画面で切り替えます（スライドの位置とは関係なく、いくつでも同時に受け付けられます）。参加者とつないでいるときに使えます。記述の回答は、発表中にクイズのスライドの「📝 回答を見る」（締め切ると自動）でカードにして映せます。入りきらないときは ↓・PageDown（リモコンの「次へ」）・マウスのホイールで続きを見せ、いちばん下まで見たら次のスライドへ進みます。クイズのスライドでは、受け付け前と受け付け中に、右上へ参加用のQRコードと部屋番号が出ます（遅れて来た人の参加用）'],
      ['参加者とつなぐ', '上の「📱 参加者とつなぐ」で報告（部屋）を始めると、参加者はQRコードからスマホで参加でき、スライドが同じように進みます（穴埋めの答えは、開くまで参加者には送られません）。発表中は Q：参加用のQRコード／ C：チャットの表示（横の欄→吹き出し→表示しない）。出席・チャット・リアクションの記録は「記録」タブからCSVで保存できます'],
      ['保存', '自動で保存されます（Ctrl+S ですぐ保存）。保存先は、保存フォルダ（はじめは、ひらぷのフォルダの「スライド」。インストーラーで入れたときは、インストールのときに選んだフォルダ）の中の「（名前）」。少し前の状態は同じ場所の「.backup」に残ります'],
      ['保存フォルダ', '一覧画面の「保存フォルダを変更する」で、保存する場所を変えられます（いまのスライドは一式移します）。Google ドライブ・OneDrive などのパソコン用アプリで同期しているフォルダにすると、ほかのパソコンからも同じスライドを使えます。同じスライドを2台のパソコンで同時に開かないでください'],
      ['画像・動画の片付け', '削除したり差し替えたりした画像・動画のファイルは、資料のフォルダに残ります。一覧画面の「使っていない画像・動画を片付ける」で、保存フォルダの「_削除済み\\使っていない画像・動画」フォルダに移せます（今の内容や少し前の状態で使っているもの、1時間以内に加えたものは残します）。容量を空けるには、そのあとでそのフォルダを削除してください'],
      ['PDF', '「PDF出力」で、穴埋めを隠した版と答えを表示した版を作れます。「穴埋め表示確認」を押すと、編集画面でも穴埋めを枠で隠した見え方を確かめられます'],
      ['PowerPoint', '「PowerPoint出力」で、PowerPoint（.pptx）に書き出します。文字・箇条書き・表・図形・画像はPowerPointで直せる形になります（アニメーションは入りません）。PDFと同じように、穴埋めを隠した版と答えを表示した版を選べます'],
      ['HTML書き出し', '1つのファイルにまとめたスライドを保存します。ブラウザで開けば、このアプリがなくても発表できます'],
      ['元に戻す', '<span class="kbd">Ctrl+Z</span>／やり直し <span class="kbd">Ctrl+Y</span>']
    ];
    var t = h('table');
    rows.forEach(function (r) { t.appendChild(h('tr', null, [h('td', { text: r[0], style: { width: '120px', fontWeight: 'bold', color: '#2F5597' } }), h('td', { html: r[1] })])); });
    UI.modal('使い方（' + SA.APP_NAME + ' ver' + SA.APP_VERSION + '）', h('div', { class: 'help' }, [t]), [{ label: '閉じる', primary: true }], { wide: true });
  };

  /* ---------- 新しいスライドを作る ---------- */
  D.newProject = function (existing) {
    var f = { course: '', session: '', title: '', subtitle: '', name: '', base: '', copyMode: 'style' };
    var presets = { designs: [], bullets: [] };
    var designSel = h('select'), bulletSel = h('select');
    var nameInput = h('input', { type: 'text' });
    var autoName = true;
    function updName() { if (autoName) nameInput.value = SA.safeName([f.course, f.session, f.title].filter(Boolean).join(' ')); }
    nameInput.addEventListener('input', function () { autoName = false; });
    function fillSel() {
      designSel.innerHTML = ''; bulletSel.innerHTML = '';
      SA.defaultDesigns().forEach(function (d) { designSel.appendChild(h('option', { value: 'b:' + d.id, text: d.name })); });
      presets.designs.forEach(function (d, i) { designSel.appendChild(h('option', { value: 's:' + i, text: d.name })); });
      SA.defaultBullets().forEach(function (b) { bulletSel.appendChild(h('option', { value: 'b:' + b.id, text: b.name })); });
      presets.bullets.forEach(function (b, i) { bulletSel.appendChild(h('option', { value: 's:' + i, text: b.name })); });
    }
    fillSel();
    D.loadPresets().then(function (ps) { presets = ps; fillSel(); });
    designSel.addEventListener('change', function () {
      var v = designSel.value;
      if (v[0] === 'b') bulletSel.value = 'b:' + SA.pairedBullets(v.slice(2));
    });
    var baseSel = UI.select('', [['', '使わない（新しく作る）']].concat((existing || []).map(function (x) { return [x.name, x.name]; })), function (v) { f.base = v; modeRow.style.display = v ? '' : 'none'; styleRows.style.display = v && f.copyMode !== 'style' ? '' : (v ? 'none' : ''); });
    var modeSel = UI.select('style', [['style', 'デザインと箇条書きの設定だけ引き継ぐ'], ['all', '丸ごとコピーして作る（中身を書き換えて使う）']], function (v) { f.copyMode = v; });
    var modeRow = UI.row('引き継ぎ方', modeSel); modeRow.style.display = 'none';
    var styleRows = h('div', null, [UI.row('デザイン', designSel), UI.row('箇条書き', bulletSel)]);
    function t(key, label, ph) { return UI.row(label, UI.text('', function (v) { f[key] = v; updName(); }, { live: true, placeholder: ph })); }
    var body = h('div', null, [
      t('course', '報告名', '例：教育行政学'), t('session', '回', '例：第10回'), t('title', 'テーマ', '例：学校教育法③'), t('subtitle', '副題', '例：第29条～第44条（省略可）'),
      UI.row('保存する名前', nameInput),
      h('div', { class: 'note', text: '保存する名前は、スライドを入れるフォルダの名前になります。' }),
      h('h3', { text: '前の回を土台にする', style: { fontSize: '13px', color: '#2F5597' } }),
      UI.row('土台にする回', baseSel), modeRow,
      styleRows
    ]);
    return new Promise(function (res) {
      UI.modal('新しいスライドを作る', body, [
        { label: 'やめる', onClick: function () { res(null); } },
        { label: '作る', primary: true, onClick: function () {
          var name = SA.safeName(nameInput.value);
          if (!name) { UI.toast('保存する名前を入れてください'); return false; }
          var pick = function (sel, builtins, saved) { var v = sel.value; return v[0] === 'b' ? builtins.filter(function (x) { return 'b:' + x.id === v; })[0] : saved[+v.slice(2)]; };
          res({ name: name, meta: { course: f.course, session: f.session, title: f.title, subtitle: f.subtitle }, base: f.base, copyMode: f.copyMode,
            design: pick(designSel, SA.defaultDesigns(), presets.designs), bullets: pick(bulletSel, SA.defaultBullets(), presets.bullets) });
        } }
      ], { enterOk: true });
    });
  };
})();
