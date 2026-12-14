/* ひらぷ：スライドの描画（編集・発表・印刷で共通） */
(function () {
  'use strict';
  var SA = window.SA;
  var R = SA.render = {};

  function px(n) { return (Math.round(n * 100) / 100) + 'px'; }
  function div(cls, style, html) {
    var d = document.createElement('div');
    if (cls) d.className = cls;
    if (style) d.setAttribute('style', style);
    if (html != null) d.innerHTML = html;
    return d;
  }
  function fontOf(design, name) { return SA.fontCss(name || design.font); }
  R.fontOf = fontOf;

  /* ---------- 箇条書きのCSSを作る ---------- */
  function symbolContent(sym, lv) {
    var c = 'l' + lv;
    switch (sym) {
      case 'なし': case '': return '""';
      case '1.': return 'counter(' + c + ') "."';
      case '1)': return 'counter(' + c + ') ")"';
      case '(1)': return '"(" counter(' + c + ') ")"';
      case '①': return 'counter(' + c + ', sa-circled)';
      case 'a.': return 'counter(' + c + ', lower-alpha) "."';
      case '(a)': return '"(" counter(' + c + ', lower-alpha) ")"';
      case 'ア.': return 'counter(' + c + ', katakana) "."';
      default: return '"' + String(sym).replace(/["\\]/g, '\\$&') + '"';
    }
  }
  /* 箇条書きの記号。●■◆などの図形の記号は、フォントの文字ではなく図形として描き、
     日本語の文字の中心（ベースラインから0.38文字分の高さ）にそろえる。
     そのほかの記号や番号は、文字と同じベースラインに並べる。 */
  var SHAPES = {
    '●': { s: 0.62, round: true, fill: true }, '•': { s: 0.32, round: true, fill: true }, '・': { s: 0.22, round: true, fill: true },
    '○': { s: 0.58, round: true, fill: false }, '■': { s: 0.5, round: false, fill: true }, '□': { s: 0.5, round: false, fill: false },
    '◆': { s: 0.42, round: false, fill: true, rot: true }, '◇': { s: 0.42, round: false, fill: false, rot: true }
  };
  var MID = 0.38;
  /* 行ごとの設定（段落 p に付ける）：--ss＝記号の大きさの倍率、--sy＝記号の上下の位置（文字の高さに対する割合、上が＋）、
     data-sym＝この行だけの記号（空文字＝記号なし）。行間（line-height）・前の行との間隔（margin-top）は段落の style */
  function markerCss(L) {
    var hang = px(L.hang), scale = L.symbolScale || 1, up = (L.symbolY || 0) / 100;
    var base = 'display:inline-block;text-indent:0;font-weight:normal;font-style:normal;text-decoration:none;white-space:nowrap;margin-left:-' + hang + ';';
    var sh = SHAPES[L.symbol];
    if (sh) {
      var S = Math.round(sh.s * scale * 1000) / 1000;
      var col = L.symbolColor || 'currentColor';
      var SS = 'calc(' + S + 'em * var(--ss,1))';
      return base + 'content:"";box-sizing:border-box;width:' + SS + ';height:' + SS + ';margin-right:calc(' + hang + ' - ' + S + 'em * var(--ss,1));' +
        'vertical-align:calc(' + (Math.round((MID + up) * 1000) / 1000) + 'em + var(--sy,0) * 1em - ' + (S / 2) + 'em * var(--ss,1));border-radius:' + (sh.round ? '50%' : '0') + ';' +
        (sh.fill ? 'background:' + col + ';' : 'border:0.07em solid ' + col + ';') + (sh.rot ? 'transform:rotate(45deg);' : '');
    }
    return base + 'content:' + symbolContent(L.symbol, L._lv) + ';width:' + hang + ';' +
      (L.symbolColor ? 'color:' + L.symbolColor + ';' : '') + textMarkCss(scale, up);
  }
  /* 文字の記号を小さく（大きく）しても、文字の中心からずれないように上下を補正する（行ごとの倍率・位置も含める） */
  function textMarkCss(scale, up) {
    var k = scale + ' * var(--ss,1)';
    return 'font-size:calc(' + k + ' * 1em);vertical-align:calc((' + MID + ' * (1 - ' + k + ') + ' + up + ' + var(--sy,0)) / (' + k + ') * 1em);';
  }
  /* この行だけの記号（data-sym）：図形の記号の代わりに、文字として出す */
  function lineSymCss(L) {
    var hang = px(L.hang);
    return 'content:attr(data-sym);box-sizing:content-box;width:' + hang + ';height:auto;margin-left:-' + hang + ';margin-right:0;background:none;border:0;border-radius:0;transform:none;' +
      'color:' + (L.symbolColor || 'inherit') + ';' + textMarkCss(0.75, 0);   // 文字の記号は、少し小さくして記号の幅に収める
  }
  /* 行ごとの番号（data-nf）：番号の文字は本文と同じ大きさで、記号の幅（--nw）が足りなければ本文を右に寄せる */
  function numMarkerCss(L) {
    var W = 'max(' + px(L.hang) + ', var(--nw, 1.4em))';
    return 'content:"";display:inline-block;box-sizing:border-box;width:auto;min-width:' + W + ';height:auto;margin-left:calc(-1 * ' + W + ');margin-right:0;' +
      'background:none;border:0;border-radius:0;transform:none;text-align:left;white-space:nowrap;' +
      'color:' + (L.symbolColor || 'inherit') + ';' + textMarkCss(1, 0);
  }
  R.bulletCss = function (project, scope) {
    scope = scope || '.sa-slide';
    var b = SA.normalizeBullets(project.bullets), d = project.design;
    var css = '@counter-style sa-circled{system:fixed;symbols:①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳;suffix:"";}\n' + SA.numCounterCss();
    css += scope + ' .sa-tb{counter-reset:l1 l2 l3 l4 l5 n1 n2 n3 n4 n5;}\n';
    // 番号（n1〜n5）は、記号なしの段落でも振り直す。
    // 振り直しは counter-set で（並んだ段落どうしでは、counter-reset はあとの段落に効かないため）
    css += scope + ' .sa-tb p.lv0{margin:calc(' + px(b.plain.before) + ' * var(--pg,1)) 0 0;line-height:var(--lh,' + b.plain.lineHeight + ');font-size:calc(var(--base,32px) * var(--fss,1));counter-set:n1 0 n2 0 n3 0 n4 0 n5 0;}\n';
    SA.NUM_FORMATS.forEach(function (f) { css += scope + ' .sa-tb p[data-nf="' + f[0] + '"]{--nw:' + f[5] + 'em;}\n'; });
    for (var lv = 1; lv <= 5; lv++) {
      var L = b.levels[lv];
      L._lv = lv;
      var resets = [], nres = [];
      for (var k = lv + 1; k <= 5; k++) { resets.push('l' + k); nres.push('n' + k + ' 0'); }
      var sel = scope + ' .sa-tb p.lv' + lv;
      // 番号にしていない行は、同じ階層の番号を区切る（nN からリセット）
      css += sel + '{position:relative;margin:calc(' + px(L.before) + ' * var(--pg,1)) 0 0;padding-left:' + px(L.indent) + ';font-size:calc(' + L.size + 'px * var(--fss,1));line-height:var(--lh,' + L.lineHeight + ');' +
        (L.font ? 'font-family:' + fontOf(d, L.font) + ';' : '') + (L.color ? 'color:' + L.color + ';' : '') + (L.bold ? 'font-weight:bold;' : '') +
        'counter-increment:l' + lv + ';' + (resets.length ? 'counter-reset:' + resets.join(' ') + ';' : '') + 'counter-set:' + ['n' + lv + ' 0'].concat(nres).join(' ') + ';}\n';
      css += sel + '::before{' + markerCss(L) + '}\n';
      css += sel + '[data-sym]::before{' + lineSymCss(L) + '}\n';
      // 番号の行：同じ階層の番号を数え、記号の幅が足りないときは本文を右に寄せる。data-ns＝この行の番号を指定
      css += sel + '[data-nf]{counter-increment:l' + lv + ' n' + lv + ';counter-set:' + (nres.join(' ') || 'none') + ';padding-left:max(' + px(L.indent) + ', calc(' + px(L.indent - L.hang) + ' + var(--nw, 1.4em)));}\n';
      css += sel + '[data-nf][data-ns]{counter-set:' + ['n' + lv + ' var(--ns, 1)'].concat(nres).join(' ') + ';}\n';
      css += sel + '[data-nf]::before{' + numMarkerCss(L) + '}\n';
      SA.NUM_FORMATS.forEach(function (f) {
        css += sel + '[data-nf="' + f[0] + '"]::before{content:' + (f[2] ? '"' + f[2] + '" ' : '') + 'counter(n' + lv + ', sa-n-' + f[3] + ')' + (f[4] ? ' "' + f[4] + '"' : '') + ';}\n';
      });
      css += sel + '.ep::before{display:none;}\n';
      css += sel + '.ep{counter-increment:none;}\n';
    }
    css += scope + ' .sa-tb p:first-child{margin-top:0;}\n';
    return css;
  };
  R.applyBulletCss = function (project) {
    var st = document.getElementById('sa-bullet-css');
    if (!st) { st = document.createElement('style'); st.id = 'sa-bullet-css'; document.head.appendChild(st); }
    var css = R.bulletCss(project);
    if (st.textContent !== css) st.textContent = css;
  };

  /* ---------- デザインのCSS変数 ---------- */
  R.rootVars = function (project) {
    var d = project.design, bl = d.blank;
    return '--font:' + fontOf(d) + ';--text:' + d.colors.text + ';--main:' + d.colors.main + ';--accent:' + d.colors.accent + ';' +
      '--blank-border:' + bl.border + ';--blank-bw:' + px(bl.borderW) + ';--blank-bg:' + bl.bg + ';--blank-num:' + bl.numColor + ';--blank-pad:' + px(bl.pad) + ';--blank-minw:' + (bl.minWidth || 0) + 'em;--blank-fade:' + (bl.fade || 500) + 'ms;' +
      '--ans-color:' + (bl.answerColor || 'inherit') + ';--ans-weight:' + (bl.answerBold ? 'bold' : 'inherit') + ';--ans-deco:' + (bl.answerUnderline ? 'underline' : 'none') + ';' +
      animVars(project);
  };
  function animVars(project) {
    var a = SA.normalizeAnim(project.anim, project.design);
    var amp = a.amp == null ? 5 : a.amp;
    return '--dim:' + a.dim + ';--fx-dur:' + (a.duration || 700) + 'ms;--fx-amp:' + amp + 'px;--fx-pop:' + (1 + amp / 110).toFixed(3) + ';--fade-dur:' + (a.fade == null ? 350 : a.fade) + 'ms;';
  };

  /* ---------- 目次 ---------- */
  function tocText(fmt, it) { return (fmt || '{n}．{t}').replace('{n}', it.n).replace('{t}', it.title); }

  function drawTocTop(frame, project, ctx, activeSec) {
    var d = project.design, t = d.body.toc;
    if (!t.show || !ctx.toc.length) return 0;
    var bar = div('sa-toc sa-toc-top' + (t.style === 'flat' ? ' flat' : '') + (t.align === 'center' ? ' center' : ''), 'left:0;top:0;width:' + SA.W + 'px;height:' + px(t.height) + ';');
    ctx.toc.forEach(function (it, i) {
      var on = i === activeSec;
      var item = div('sa-toc-item' + (on ? ' on' : ''),
        'font-size:' + px(t.size) + ';background:' + (on ? t.activeBg : t.inactiveBg) + ';color:' + (on ? t.activeColor : t.inactiveColor) + ';' +
        (on ? '' : 'opacity:' + t.inactiveOpacity + ';') + (t.bold ? 'font-weight:bold;' : ''));
      item.textContent = tocText(t.format, it);
      item.title = item.textContent;
      bar.appendChild(item);
    });
    frame.appendChild(bar);
    return t.height;
  }

  function drawSide(frame, project, ctx, activeSec, withLabel) {
    var d = project.design, b = d.body, t = b.toc, side = t.sideWidth || 300;
    var x0 = SA.W - side + 10, w = side - 20;
    var y = 9;
    if (withLabel && b.label.show) {
      var m = project.meta;
      var lab = div('sa-side-label', 'left:' + px(x0) + ';top:' + px(y) + ';width:' + px(w) + ';font-size:' + px(b.label.size) + ';color:' + b.label.color + ';');
      lab.innerHTML = '<div>' + SA.esc([m.course, m.session].filter(Boolean).join('　')) + '</div>' + (m.title ? '<div class="sub">「' + SA.esc(m.title) + '」</div>' : '');
      frame.appendChild(lab);
      y = 9 + Math.max(b.heading.height, 52) + 64;
    } else y = 120;
    if (!t.show || !ctx.toc.length) return;
    var list = div('sa-toc sa-toc-side', 'left:' + px(x0) + ';top:' + px(y) + ';width:' + px(w) + ';');
    ctx.toc.forEach(function (it, i) {
      var on = i === activeSec;
      var item = div('sa-toc-item' + (on ? ' on' : ''),
        'height:' + px(t.height) + ';font-size:' + px(t.size) + ';background:' + (on ? t.activeBg : t.inactiveBg) + ';color:' + (on ? t.activeColor : t.inactiveColor) + ';' +
        (on ? '' : 'opacity:' + t.inactiveOpacity + ';') + (t.bold ? 'font-weight:bold;' : ''));
      item.textContent = tocText(t.format, it);
      item.title = item.textContent;
      list.appendChild(item);
    });
    frame.appendChild(list);
  }

  /* ---------- ページ番号と進み具合 ---------- */
  function drawPageNumber(frame, project, ctx, idx) {
    var p = project.design.pageNumber, ph = project.design.progress.height || 0;
    var cur = ctx.pageOf[idx];
    if (!cur) return;
    function seg(cls, s, text) {
      return '<span class="' + cls + '" style="font-size:' + px(s.size) + ';color:' + s.color + ';' + (s.bold ? 'font-weight:bold;' : '') + (s.font ? 'font-family:' + fontOf(project.design, s.font) + ';' : '') + '">' + SA.esc(text) + '</span>';
    }
    var box = div('sa-pagenum', 'right:' + px(p.right) + ';bottom:' + px(p.bottom + ph) + ';');
    box.setAttribute('data-field', 'pagenum');
    box.innerHTML = seg('cur', p.cur, cur) + seg('sl', p.slash, ' ' + p.sep + ' ') + seg('tot', p.total, ctx.total);
    frame.appendChild(box);
  }
  function drawProgress(frame, project, ctx, idx) {
    var g = project.design.progress;
    if (!g.height) return;
    var cur = ctx.pageOf[idx] || 0, ratio = ctx.total ? cur / ctx.total : 0;
    var bar = div('sa-progress', 'left:0;bottom:0;width:' + SA.W + 'px;height:' + px(g.height) + ';background:' + g.bg + ';');
    bar.appendChild(div('sa-progress-fill', 'width:' + (ratio * 100).toFixed(2) + '%;background:' + g.color + ';'));
    frame.appendChild(bar);
  }

  /* ---------- 枠（表紙・中表紙・本文） ---------- */
  R.drawFrame = function (project, idx, ctx, mode) {
    var d = project.design, s = project.slides[idx], b = d.body;
    var edit = mode === 'edit';
    // 編集画面では、空の欄にも入力の手がかりを薄く出す
    function fill(el, text, hint) {
      if (text) el.textContent = text;
      else if (edit) { el.textContent = hint; el.classList.add('sa-ph'); }
    }
    var frame = div('sa-frame');
    var activeSec = ctx.sectionOf[idx];
    var right = b.layout === 'right', side = b.toc.sideWidth || 300, ph = d.progress.height || 0;
    var showPN = false, showPG = false;

    // 「デザインを使わない」本文スライド（PDF を取り込んだページなど）：白い背景だけ（見出し・目次・ページ番号・進み具合の線を出さない）
    if (s.type === 'body' && s.bare) {
      frame.appendChild(div('sa-bg', 'left:0;top:0;width:' + SA.W + 'px;height:' + SA.H + 'px;background:#FFFFFF;'));
      return { frame: frame, top: div('sa-frame-top') };
    }

    if (s.type === 'quiz') {
      // クイズ・問題演習の表紙（発表画面では、この上に受け付け中の様子やランキングが重なる）
      var q = s.quiz || {};
      var icon = SA.quizIcon(q.kind);
      frame.appendChild(div('sa-quizcard', ''));
      var card = frame.lastChild;
      card.innerHTML = '<div class="qc-bg"></div><div class="qc-in"><div class="qc-kind"></div><div class="qc-icon"></div><div class="qc-title"></div><div class="qc-sub"></div><div class="qc-opts"></div><div class="qc-how"></div></div><div class="qc-no"></div>';
      if (q.kind === 'vote') card.classList.add('vote');
      // 受講生のスマホのボタンと同じ呼び名（例：穴埋め②）
      var qno = SA.quizNo ? SA.quizNo(project, idx) : 0;
      card.querySelector('.qc-no').textContent = qno ? SA.quizLabel(q.kind, qno) : '';
      card.querySelector('.qc-kind').textContent = SA.quizKindName ? SA.quizKindName(q.kind) : '';
      card.querySelector('.qc-icon').textContent = icon;
      card.querySelector('.qc-title').textContent = q.title || (edit ? '（タイトル）' : '');
      var sub = q.kind === 'choice' ? (q.n != null ? q.n : (q.questions || []).length) + '問 ／ 1問' + (q.limit || 10) + '秒 ／ 何度でも挑戦できます（最も高い得点が記録されます）'
        : q.kind === 'fill' ? (q.src === 'file' ? (q.source ? '「' + q.source + '」の穴埋め' : (edit ? '（もとにするファイルを選んでください）' : '')) : 'スライドの穴埋めに答えましょう')
          : (q.prompt || (edit ? (q.kind === 'vote' ? '（質問）' : '（問題文）') : ''));
      card.querySelector('.qc-sub').textContent = sub;
      if (q.kind === 'vote') {
        // 投票：選択肢を並べて見せる
        var ob = card.querySelector('.qc-opts'), its = (q.items || []).filter(function (x) { return String(x || '').trim(); });
        its.slice(0, 8).forEach(function (x, i) { var e = document.createElement('span'); e.textContent = (i + 1) + '. ' + x; ob.appendChild(e); });
        if (its.length > 8) { var more = document.createElement('span'); more.textContent = 'ほか' + (its.length - 8) + '件'; ob.appendChild(more); }
        if (q.multi) { var mm = document.createElement('span'); mm.className = 'multi'; mm.textContent = 'いくつでも選べます'; ob.appendChild(mm); }
      }
      card.querySelector('.qc-how').textContent = q.kind === 'vote' ? 'スマホで投票してください' : 'スマホで答えてください';
      showPN = b.showPageNumber; showPG = b.showProgress;
    } else if (s.type === 'cover') {
      var c = d.cover;
      var band = c.bandHeight || 0;
      if (band > 0 && band < SA.H) {
        frame.appendChild(div('sa-bg', 'left:0;top:0;width:' + SA.W + 'px;height:' + SA.H + 'px;background:' + (c.lowerBg || '#FFFFFF') + ';'));
        frame.appendChild(div('sa-cover-band', 'left:0;top:0;width:' + SA.W + 'px;height:' + px(band) + ';background:' + c.bg + ';'));
      } else frame.appendChild(div('sa-bg', 'left:0;top:0;width:' + SA.W + 'px;height:' + SA.H + 'px;background:' + c.bg + ';'));
      if (c.line && c.line.show) {
        var lb = band > 0 && band < SA.H ? band : SA.H - 14;
        frame.appendChild(div('sa-cover-line', 'left:' + px(c.line.x) + ';top:44px;width:' + px(c.line.w) + ';height:' + px(lb - 44) + ';background:' + c.line.upper + ';'));
        if (band > 0 && band < SA.H) frame.appendChild(div('sa-cover-line', 'left:' + px(c.line.x) + ';top:' + px(band) + ';width:' + px(c.line.w) + ';height:' + px(SA.H - 14 - band) + ';background:' + c.line.lower + ';'));
      }
      if (c.showToc) { if (right) drawSide(frame, project, ctx, -1, false); else drawTocTop(frame, project, ctx, -1); }
      var m = project.meta;
      [['course', m.course], ['session', m.session], ['title', m.title], ['subtitle', m.subtitle]].forEach(function (f) {
        var st = c[f[0]];
        if (!st.show || (!f[1] && !edit)) return;
        var el = div('sa-cover-' + f[0], 'position:absolute;left:' + px(st.x) + ';top:' + px(st.y) + ';width:' + px(st.w) + ';font-size:' + px(st.size) + ';color:' + (st.color || c.textColor) + ';text-align:' + c.align + ';letter-spacing:' + (st.spacing || 0) + 'em;' +
          (st.bold ? 'font-weight:bold;' : 'font-weight:normal;') + (st.font ? 'font-family:' + fontOf(d, st.font) + ';' : '') + 'line-height:1.3;white-space:pre-wrap;');
        fill(el, f[1], { course: '報告名', session: '回（例：第10回）', title: 'テーマ', subtitle: '副題' }[f[0]]);
        el.setAttribute('data-field', 'cover.' + f[0]);
        frame.appendChild(el);
      });
      showPN = c.showPageNumber; showPG = c.showProgress;
    } else {
      frame.appendChild(div('sa-bg', 'left:0;top:0;width:' + SA.W + 'px;height:' + SA.H + 'px;background:' + b.outerBg + ';'));
      var sec = d.section;
      if (s.type === 'section') {
        var top = 0;
        if (right) {
          frame.appendChild(div('sa-panel', 'left:18px;top:9px;width:' + px(SA.W - side - 36) + ';height:' + px(SA.H - 18 - ph) + ';background:' + sec.bg + ';'));
          if (sec.showToc) drawSide(frame, project, ctx, activeSec, true);
        } else {
          if (sec.showToc) top = drawTocTop(frame, project, ctx, activeSec);
          frame.appendChild(div('sa-panel', 'left:0;top:' + px(top) + ';width:' + SA.W + 'px;height:' + px(SA.H - top - ph) + ';background:' + sec.bg + ';'));
        }
        var n = null;
        ctx.toc.forEach(function (it) { if (it.slideIndex === idx) n = it.n; });
        var text = (sec.format || '{n}．{t}').replace('{n}', n == null ? '' : n).replace('{t}', s.sectionTitle || '');
        var hx = sec.x, hy = sec.y, hw = sec.w;
        var h = div('sa-sec sa-sec-' + sec.style, 'left:' + px(hx) + ';top:' + px(hy) + ';width:' + px(hw) + ';font-size:' + px(sec.size) + ';color:' + sec.color + ';' + (sec.bold ? 'font-weight:bold;' : '') + (sec.font ? 'font-family:' + fontOf(d, sec.font) + ';' : '') +
          '--bar:' + sec.barColor + ';--line:' + sec.lineColor + ';');
        h.innerHTML = '<span class="t">' + SA.esc(text) + '</span>';
        if (!s.sectionTitle && edit) { h.querySelector('.t').textContent = (n == null ? '' : (sec.format || '{n}．{t}').split('{t}')[0].replace('{n}', n)) + '章の名前'; h.querySelector('.t').classList.add('sa-ph'); }
        h.setAttribute('data-field', 'section');
        frame.appendChild(h);
        showPN = sec.showPageNumber; showPG = sec.showProgress;
      } else {
        var head = b.heading, tocH = 0;
        if (right) {
          var pw = SA.W - side - 36;
          frame.appendChild(div('sa-panel', 'left:18px;top:' + px(9 + head.height) + ';width:' + px(pw) + ';height:' + px(SA.H - 18 - head.height - ph) + ';background:' + b.panelBg + ';'));
          var hd = div('sa-heading', 'left:30px;top:9px;width:' + px(pw - 24) + ';height:' + px(head.height) + ';font-size:' + px(head.size) + ';color:' + head.color + ';text-align:' + head.align + ';' + (head.bold ? 'font-weight:bold;' : '') + (head.font ? 'font-family:' + fontOf(d, head.font) + ';' : ''));
          fill(hd, s.heading, '見出し');
          hd.setAttribute('data-field', 'heading');
          frame.appendChild(hd);
          drawSide(frame, project, ctx, activeSec, true);
        } else {
          tocH = drawTocTop(frame, project, ctx, activeSec);
          if (head.bg) frame.appendChild(div('sa-headband', 'left:0;top:' + px(tocH) + ';width:' + SA.W + 'px;height:' + px(head.height) + ';background:' + head.bg + ';'));
          var hd2 = div('sa-heading', 'left:28px;top:' + px(tocH) + ';width:' + px(SA.W - 56) + ';height:' + px(head.height) + ';font-size:' + px(head.size) + ';color:' + head.color + ';text-align:' + head.align + ';' + (head.bold ? 'font-weight:bold;' : '') + (head.font ? 'font-family:' + fontOf(d, head.font) + ';' : ''));
          fill(hd2, s.heading, '見出し');
          hd2.setAttribute('data-field', 'heading');
          frame.appendChild(hd2);
          var py = tocH + head.height;
          frame.appendChild(div('sa-panel', 'left:0;top:' + px(py) + ';width:' + SA.W + 'px;height:' + px(SA.H - py - ph) + ';background:' + b.panelBg + ';'));
        }
        showPN = b.showPageNumber; showPG = b.showProgress;
      }
    }
    // パネルは見出しより下に置く
    var panels = frame.querySelectorAll('.sa-panel');
    panels.forEach(function (p) { frame.insertBefore(p, frame.children[1] || null); });
    var tail = div('sa-frame-top');
    if (showPN && d.pageNumber) drawPageNumber(tail, project, ctx, idx);
    if (showPG) drawProgress(tail, project, ctx, idx);
    return { frame: frame, top: tail };
  };

  /* ---------- 要素 ---------- */
  function assetUrl(src, opts) {
    if (!src) return '';
    if (/^(data:|https?:|blob:)/.test(src)) return src;
    if (opts.assetMap && opts.assetMap[src]) return opts.assetMap[src];
    return (opts.assetBase || '') + src;
  }
  R.assetUrl = assetUrl;

  function decorateBlanks(root, ctx, opts) {
    var style = opts.project.design.blank.numStyle;
    var state = opts.state;
    root.querySelectorAll('.sa-blank').forEach(function (s) {
      var n = ctx.blankNums[s.getAttribute('data-bid')];
      // 番号を付与しない穴埋めは、番号を出さない（隠す・開くはふつうの穴埋めと同じ）
      s.setAttribute('data-num', s.hasAttribute('data-nonum') ? '' : n ? SA.circled(n, style) : '?');
      if (state && state.revealed[s.getAttribute('data-bid')]) s.classList.add('sa-rev');
    });
  }

  /* リンク：新しいタブで開く（http・https・mailto 以外のリンク先は外す） */
  function prepLinks(root) {
    root.querySelectorAll('a').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      if (!/^(https?:|mailto:)/i.test(href)) { a.removeAttribute('href'); return; }
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    });
  }
  R.prepLinks = prepLinks;
  function markEmptyParagraphs(tb) {
    Array.prototype.forEach.call(tb.children, function (p) {
      if (p.tagName !== 'P') return;
      if (!p.textContent.replace(/[\s\u00a0\u3000]/g, '') && !p.querySelector('img')) p.classList.add('ep');
      else p.classList.remove('ep');
    });
    layoutNumbers(tb);
  }
  /* 箇条書きの番号の幅：「10.」「十一」のように番号が長くなると、その行だけ本文の頭が右にずれる。
     同じ枠の中の、同じ階層・同じ番号の形の行は、いちばん長い番号に合わせて記号の幅（--nw）をそろえる
     （1行目の頭も、折り返した行の頭もそろう）。1けたの番号だけのときは、番号の形ごとの幅のまま。
     番号の数え方は CSS（R.bulletCss）と同じ。幅は文字の種類ごとの目安（半角の数字・英字は 0.6 文字分など） */
  function numTextW(t) {
    var w = 0;
    Array.from(t).forEach(function (ch) {
      w += /[0-9a-z]/.test(ch) ? 0.6 : /[A-Z]/.test(ch) ? 0.72 : /[.,:]/.test(ch) ? 0.35 : /[()\[\]]/.test(ch) ? 0.4 : 1;
    });
    return w;
  }
  function layoutNumbers(tb) {
    var n = [0, 0, 0, 0, 0, 0], items = [], k;
    Array.prototype.forEach.call(tb.children, function (p) {
      if (p.tagName !== 'P') return;
      var lv = SA.pLevel(p), nf = lv > 0 ? p.getAttribute('data-nf') : null, f = nf ? SA.numFormat(nf) : null;
      if (!f) {
        for (k = lv ? lv : 1; k <= 5; k++) n[k] = 0;
        if (p.style.getPropertyValue('--nw')) p.style.removeProperty('--nw');
        return;
      }
      if (!p.classList.contains('ep')) n[lv]++;
      if (p.hasAttribute('data-ns')) { var v = parseInt(p.style.getPropertyValue('--ns'), 10); if (!isNaN(v)) n[lv] = v; }
      for (k = lv + 1; k <= 5; k++) n[k] = 0;
      items.push({ p: p, key: lv + ':' + nf, base: f[5], extra: Math.max(0, numTextW(SA.numText(nf, n[lv])) - numTextW(SA.numText(nf, 1))) });
    });
    var mx = {};
    items.forEach(function (it) { mx[it.key] = Math.max(mx[it.key] || 0, it.extra); });
    items.forEach(function (it) {
      var e = mx[it.key];
      if (e > 0.01) it.p.style.setProperty('--nw', (Math.round((it.base + e) * 100) / 100) + 'em');
      else if (it.p.style.getPropertyValue('--nw')) it.p.style.removeProperty('--nw');
    });
  }
  R.layoutNumbers = layoutNumbers;
  R.markEmptyParagraphs = markEmptyParagraphs;

  function textStyle(project, st, extra) {
    var d = project.design;
    var css = 'font-family:' + fontOf(d, st.font) + ';color:' + (st.color || d.colors.text) + ';font-size:' + px(st.size || 28) + ';text-align:' + (st.align || 'left') + ';';
    if (st.bold) css += 'font-weight:bold;';
    return css + (extra || '');
  }

  R.renderElement = function (project, el, ctx, opts) {
    var mode = opts.mode;
    var box = div('sa-el sa-' + el.type, 'left:' + px(el.x) + ';top:' + px(el.y) + ';width:' + px(el.w) + ';height:' + px(el.h) + ';');
    box.setAttribute('data-id', el.id);
    if (el.rot && SA.canRotate(el)) box.style.transform = 'rotate(' + el.rot + 'deg)';
    if (el.type === 'text') {
      var st = el.style;
      box.setAttribute('style', box.getAttribute('style') + textStyle(project, st, '--fss:' + ((st.scale || 100) / 100) + ';--base:' + px(st.size || 32) + ';') +
        (st.bg ? 'background:' + st.bg + ';' : '') + (st.borderW ? 'border:' + px(st.borderW) + ' solid ' + (st.border || 'var(--main)') + ';' : ''));
      var tb = div('sa-tb sa-va-' + (st.valign || 'top'), 'padding:' + px(st.pad == null ? 8 : st.pad) + ';' + (st.nowrap ? 'white-space:nowrap;' : '') + (st.lineHeight ? 'line-height:' + st.lineHeight + ';--lh:' + st.lineHeight + ';' : '') +
        (st.paraGap != null && st.paraGap !== '' && st.paraGap !== 100 ? '--pg:' + (st.paraGap / 100) + ';' : ''), el.html || '');
      markEmptyParagraphs(tb);
      decorateBlanks(tb, ctx, opts);
      prepLinks(tb);
      box.appendChild(tb);
    } else if (el.type === 'image') {
      var img = document.createElement('img');
      img.src = assetUrl(el.src, opts);
      img.alt = el.alt ? String(el.alt) : '画像';   // 画面の読み上げで読む説明（右のパネルの「画像の説明」）
      img.draggable = false;
      var cr = el.crop;
      if (cr && (cr.l || cr.t || cr.r || cr.b)) {
        // トリミング：元の画像を大きく置いて、枠からはみ出したところを隠す
        var fw = 100 / Math.max(0.02, 1 - (cr.l || 0) - (cr.r || 0)), fh = 100 / Math.max(0.02, 1 - (cr.t || 0) - (cr.b || 0));
        img.style.position = 'absolute';
        img.style.width = fw + '%'; img.style.height = fh + '%';
        img.style.left = (-(cr.l || 0) * fw) + '%'; img.style.top = (-(cr.t || 0) * fh) + '%';
        img.style.maxWidth = 'none';
        img.style.objectFit = 'fill';
        box.style.overflow = 'hidden';
      } else img.style.objectFit = el.lockRatio === false ? 'fill' : (el.fit || 'contain');
      box.appendChild(img);
      // 枠線の色は、指定がなければデザインの「メインの色」（文字の枠と同じ）
      if (el.borderW) box.style.border = px(el.borderW) + ' solid ' + (el.border || 'var(--main)');
    } else if (el.type === 'table') {
      var ts = el.style;
      var tbl = document.createElement('table');
      tbl.className = 'sa-table';
      tbl.setAttribute('style', textStyle(project, ts, '--tb-border:' + px(ts.borderW) + ' solid ' + ts.border + ';--tb-pad:' + px(ts.pad) + ';'));
      var cg = document.createElement('colgroup');
      var sum = el.colW.reduce(function (a, b) { return a + b; }, 0) || 1;
      el.colW.forEach(function (w) { var c = document.createElement('col'); c.style.width = (w / sum * 100).toFixed(3) + '%'; cg.appendChild(c); });
      tbl.appendChild(cg);
      // 行の高さの比（el.rowH。なければ同じ高さ）
      var rh = el.rows.map(function (r, i) { return el.rowH && el.rowH[i] > 0 ? el.rowH[i] : 1; });
      var rsum = rh.reduce(function (a, b) { return a + b; }, 0) || 1;
      var cov = SA.tableCover(el);   // 結合したセル（隠れるセルは描かない）
      el.rows.forEach(function (row, ri) {
        var tr = document.createElement('tr');
        var hrow = ts.header && ri === 0;
        tr.style.height = (rh[ri] / rsum * 100).toFixed(3) + '%';
        row.forEach(function (cell, ci) {
          if (cov[ri][ci]) return;
          var td = document.createElement('td');
          td.setAttribute('data-r', ri); td.setAttribute('data-c', ci);
          var sp = cov.span(ri, ci);
          if (sp[0] > 1) td.rowSpan = sp[0];
          if (sp[1] > 1) td.colSpan = sp[1];
          var fcol = ts.firstCol && ci === 0 && !hrow;   // 1列目を項目名にする
          var bg = cell.bg || (hrow ? ts.headerBg : fcol ? (ts.firstColBg || ts.headerBg) : ((ts.header ? ri - 1 : ri) % 2 === 0 ? ts.bandBg : ts.bg));
          td.setAttribute('style', 'background:' + bg + ';' + (hrow ? 'color:' + ts.headerColor + ';font-weight:bold;' : fcol ? 'color:' + (ts.firstColColor || ts.headerColor) + ';font-weight:bold;' : '') + 'text-align:' + (cell.align || (hrow ? 'center' : ts.align)) + ';vertical-align:' + ts.valign + ';');
          var inner = div('sa-cell', '', cell.html || '');
          decorateBlanks(inner, ctx, opts);
          prepLinks(inner);
          td.appendChild(inner);
          tr.appendChild(td);
        });
        tbl.appendChild(tr);
      });
      box.appendChild(tbl);
    } else if (el.type === 'shape') {
      var s = el.style;
      if (el.blank) {
        box.classList.add('sa-boxblank');
        box.setAttribute('data-bid', el.bid);
        var n = ctx.blankNums[el.bid];
        var lab = div('sa-boxblank-num', '', SA.esc(el.blankNoNum ? '' : n ? SA.circled(n, project.design.blank.numStyle) : '?'));
        box.appendChild(lab);
        if (opts.state && opts.state.revealed[el.bid]) box.classList.add('sa-rev');
      } else if (SA.isLine(el)) {
        box.classList.add('sa-lineshape');
        box.insertAdjacentHTML('beforeend', lineSvg(el));
        box.style.opacity = s.opacity == null ? 1 : s.opacity;
        return box;
      } else {
        var svg = shapeSvg(el);
        box.insertAdjacentHTML('beforeend', svg);
        box.style.opacity = s.opacity == null ? 1 : s.opacity;
      }
      if (el.html || !el.blank) {
        var t = div('sa-tb sa-va-' + (s.valign || 'middle'), textStyle(project, s, 'padding:8px;position:absolute;inset:0;--base:' + px(s.size || 26) + ';'), el.html || '');
        markEmptyParagraphs(t);
        decorateBlanks(t, ctx, opts);
        prepLinks(t);
        box.appendChild(t);
      }
    } else if (el.type === 'video') {
      // パソコンの中の動画：発表のときは再生できる。編集の画面では最初のところを出す。一覧の小さな絵・印刷・受講生のスマホでは印だけ
      var vurl = el.src ? assetUrl(el.src, opts) : '';
      var vlive = mode === 'present' && opts.liveVideo !== false;
      if (vurl && (vlive || mode === 'edit')) {
        var vd = document.createElement('video');
        vd.className = 'sa-vid';
        vd.setAttribute('playsinline', '');
        if (vlive) {
          vd.controls = true;
          vd.preload = 'auto';
          if (el.loop) vd.loop = true;
          if (el.muted) vd.muted = true;
          if (el.autoplay) vd.setAttribute('data-autoplay', '1');   // 発表でこのスライドを出したときに再生する（present.js）
          vd.src = vurl;
        } else {
          vd.preload = 'metadata';
          vd.muted = true;
          vd.src = vurl + '#t=0.1';
        }
        box.appendChild(vd);
        if (!vlive) box.appendChild(div('sa-video-play'));
      } else {
        var vp = div('sa-video-ph');
        vp.innerHTML = '<div class="sa-video-play"></div>';
        var vt = document.createElement('div');
        vt.className = 'sa-video-name';
        vt.textContent = el.omitted ? '動画' + (el.name ? '：' + el.name : '') + '（このファイルには入っていません）'
          : el.src ? '動画' + (el.name ? '：' + el.name : '') : '動画はスクリーンで再生します';
        vp.appendChild(vt);
        box.appendChild(vp);
      }
    } else if (el.type === 'youtube') {
      var live = mode === 'present' && opts.liveVideo !== false;
      if (live && location.protocol !== 'file:') {
        var ifr = document.createElement('iframe');
        var q = 'rel=0&playsinline=1' + (el.start ? '&start=' + el.start : '') + (el.autoplay ? '&autoplay=1' : '');
        ifr.src = 'https://www.youtube.com/embed/' + encodeURIComponent(el.videoId) + '?' + q;
        ifr.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen');
        ifr.setAttribute('allowfullscreen', '');
        ifr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        ifr.setAttribute('frameborder', '0');
        box.appendChild(ifr);
      } else {
        var th = div('sa-yt-thumb');
        if (el.videoId) th.style.backgroundImage = 'url("https://i.ytimg.com/vi/' + encodeURIComponent(el.videoId) + '/hqdefault.jpg")';
        th.innerHTML = '<div class="sa-yt-play"></div>' + (el.videoId ? '' : '<div class="sa-yt-empty">YouTubeのURLを設定してください</div>');
        if ((live || opts.videoLink) && el.videoId) {
          var a = document.createElement('a');
          a.href = 'https://www.youtube.com/watch?v=' + el.videoId + (el.start ? '&t=' + el.start + 's' : '');
          a.target = '_blank'; a.rel = 'noopener';
          a.className = 'sa-yt-link';
          a.textContent = 'YouTubeで開く';
          th.appendChild(a);
        }
        box.appendChild(th);
      }
    }
    return box;
  };

  /* 線と矢印（始点 p1 → 終点 p2。矢印は終点側に矢じり） */
  function lineSvg(el) {
    var s = el.style, sw = Math.max(1, s.strokeW || 2), col = s.stroke || '#000000';
    var p1 = el.p1, p2 = el.p2;
    if (!p1 || !p2) { var tmp = SA.lineFromBox(JSON.parse(JSON.stringify(el))); p1 = tmp.p1; p2 = tmp.p2; }
    var dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / len, uy = dy / len;
    var hit = '<line class="hit" x1="' + p1.x + '" y1="' + p1.y + '" x2="' + p2.x + '" y2="' + p2.y + '" stroke="transparent" stroke-width="' + Math.max(18, sw + 12) + '"/>';
    var inner;
    if (el.shape === 'arrow') {
      var L = Math.min(len, Math.max(14, sw * 3.5)), W = Math.max(12, sw * 3);
      var bx = p2.x - ux * L, by = p2.y - uy * L, ex = p2.x - ux * L * 0.8, ey = p2.y - uy * L * 0.8;
      inner = '<line x1="' + p1.x + '" y1="' + p1.y + '" x2="' + ex + '" y2="' + ey + '" stroke="' + col + '" stroke-width="' + sw + '"/>' +
        '<polygon points="' + p2.x + ',' + p2.y + ' ' + (bx - uy * W / 2) + ',' + (by + ux * W / 2) + ' ' + (bx + uy * W / 2) + ',' + (by - ux * W / 2) + '" fill="' + col + '"/>';
    } else inner = '<line x1="' + p1.x + '" y1="' + p1.y + '" x2="' + p2.x + '" y2="' + p2.y + '" stroke="' + col + '" stroke-width="' + sw + '" stroke-linecap="round"/>';
    return '<svg class="sa-shape-svg" width="' + el.w + '" height="' + el.h + '" viewBox="0 0 ' + el.w + ' ' + el.h + '">' + hit + inner + '</svg>';
  }

  function shapeSvg(el) {
    var s = el.style, w = el.w, h = el.h, sw = s.strokeW || 0, half = sw / 2;
    var fill = s.fill && s.fill !== 'none' ? s.fill : 'none';
    var stroke = sw ? (s.stroke || '#000') : 'none';
    var inner;
    if (el.shape === 'ellipse') inner = '<ellipse cx="' + w / 2 + '" cy="' + h / 2 + '" rx="' + Math.max(0, w / 2 - half) + '" ry="' + Math.max(0, h / 2 - half) + '"/>';
    else if (el.shape === 'round') { var r = Math.min(s.radius || 14, w / 2, h / 2); inner = '<rect x="' + half + '" y="' + half + '" width="' + Math.max(0, w - sw) + '" height="' + Math.max(0, h - sw) + '" rx="' + r + '"/>'; }
    else if (el.shape === 'line') inner = '<line x1="0" y1="' + h / 2 + '" x2="' + w + '" y2="' + h / 2 + '"/>';
    else if (el.shape === 'arrow') {
      var ah = Math.max(10, sw * 3.2), ay = h / 2;
      inner = '<line x1="0" y1="' + ay + '" x2="' + (w - ah * 0.8) + '" y2="' + ay + '"/><polygon points="' + (w - ah) + ',' + (ay - ah * 0.6) + ' ' + w + ',' + ay + ' ' + (w - ah) + ',' + (ay + ah * 0.6) + '" fill="' + stroke + '" stroke="none"/>';
    } else if (el.shape === 'barrow') {
      // 太い矢印（ブロック矢印）
      var hw = Math.min(h, w * 0.45), b1 = h * 0.28, b2 = h * 0.72;
      inner = '<polygon points="' + half + ',' + b1 + ' ' + (w - hw) + ',' + b1 + ' ' + (w - hw) + ',' + half + ' ' + (w - half) + ',' + h / 2 + ' ' + (w - hw) + ',' + (h - half) + ' ' + (w - hw) + ',' + b2 + ' ' + half + ',' + b2 + '"/>';
    } else inner = '<rect x="' + half + '" y="' + half + '" width="' + Math.max(0, w - sw) + '" height="' + Math.max(0, h - sw) + '"/>';
    return '<svg class="sa-shape-svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '">' + inner + '</svg>';
  }

  /* ---------- 強調表示（今説明している箇条書き） ----------
     見せ方（anim.mode）ごとに、段落に sa-on（濃い）・sa-dim（薄い）・sa-hide（まだ見せない）を付ける。
     返り値：今回の手順で動きをつける段落 */
  function applyFocus(root, project, slide, state) {
    root.querySelectorAll('.sa-tb>p.sa-dim,.sa-tb>p.sa-on,.sa-tb>p.sa-hide,.sa-tb>div.sa-dim,.sa-tb>div.sa-on,.sa-tb>div.sa-hide,.sa-el.sa-dim,.sa-el.sa-on,.sa-el.sa-hide').forEach(function (p) { p.classList.remove('sa-dim', 'sa-on', 'sa-hide'); });
    if (!state || state.focus == null) return null;
    var anim = SA.normalizeAnim(project.anim, project.design);
    var units = SA.slideUnits(slide, anim);
    if (!units.length) return null;
    var mode = anim.mode || 'dim';
    var f = state.focus;
    // 段落と同じ決め方で、印（濃い・薄い・まだ見せない）を付ける。k＝その単位の順番
    function mark(node, k, cur) {
      if (mode === 'emph') return;
      if ((mode === 'appear' || mode === 'appear-dim') && k > f) { node.classList.add('sa-hide'); return; }
      if (mode === 'appear') return;
      // 「一度濃く表示したものは、そのまま濃く」：説明が済んだ項目（今より前に出てきた項目）は濃いままにする
      if (mode === 'dim' && anim.keep && k < f) { node.classList.add('sa-on'); return; }
      node.classList.add(cur ? 'sa-on' : 'sa-dim');
    }
    var focusedEls = [];
    // 要素全体のアニメーション（文字の枠・表・図形・画像）：要素の外枠に印を付ける（動きは中身に付ける。回転とぶつからないように）
    units.forEach(function (u, k) {
      if (!u.whole) return;
      var node = root.querySelector('.sa-el[data-id="' + u.elId + '"]');
      if (!node) return;
      node.classList.add('sa-anim-el');
      if (k === f && node.firstElementChild) focusedEls.push(node.firstElementChild);
      mark(node, k, k === f);
    });
    // 段落ごとに、最初に出てくる単位と、今の単位に含まれるかを調べる
    var first = {}, inCur = {};
    units.forEach(function (u, k) {
      u.ps.concat(u.ctx || []).forEach(function (pi) { var key = u.elId + ':' + pi; if (first[key] == null) first[key] = k; });
    });
    if (f >= 0 && units[f]) {
      units[f].ps.forEach(function (pi) { inCur[units[f].elId + ':' + pi] = 'main'; });
      (units[f].ctx || []).forEach(function (pi) { inCur[units[f].elId + ':' + pi] = 'ctx'; });
    }
    slide.elements.forEach(function (el) {
      if (el.type !== 'text' || el.focusable === false) return;
      var box = root.querySelector('.sa-el[data-id="' + el.id + '"] .sa-tb');
      if (!box) return;
      var idx = 0;
      Array.prototype.forEach.call(box.children, function (p) {
        if (p.tagName !== 'P' && p.tagName !== 'DIV') return;
        var key = el.id + ':' + idx, k = first[key], cur = inCur[key];
        idx++;
        if (k == null) return;
        if (cur === 'main') focusedEls.push(p);
        mark(p, k, cur);
      });
    });
    return focusedEls;
  }
  R.applyFocus = applyFocus;

  /* ---------- スライド1枚を描く ---------- */
  R.slide = function (project, idx, opts) {
    opts = opts || {};
    opts.project = project;
    var ctx = opts.ctx || SA.computeContext(project);
    var slide = project.slides[idx];
    var root = div('sa-slide m-' + (opts.mode || 'edit'), R.rootVars(project));
    root.setAttribute('data-slide', slide.id);
    var f = R.drawFrame(project, idx, ctx, opts.mode);
    root.appendChild(f.frame);
    var els = div('sa-els');
    slide.elements.forEach(function (el) {
      if (opts.skipId && el.id === opts.skipId) return;
      els.appendChild(R.renderElement(project, el, ctx, opts));
    });
    root.appendChild(els);
    root.appendChild(f.top);
    if (opts.state) root._focused = applyFocus(root, project, slide, opts.state);
    return root;
  };
})();
