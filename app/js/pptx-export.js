/* ひらぷ：PowerPoint（.pptx）への書き出し
   スライドをいったん画面の外に描き、文字の大きさ・色・位置などをそこから読み取って、
   PowerPointで編集できるテキストボックス・図形・表・画像に置き換える（アニメーションは入れない） */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var X = SA.pptxExport = {};

  var EMU = 9525;   // 1px（1/96インチ）＝ 9525 EMU。スライド 1280×720px ＝ 16:9 のワイド画面
  function E(v) { return Math.round((v || 0) * EMU); }
  function pt100(v) { return Math.round((v || 0) * 75); }   // px → 1/100ポイント
  function clamp(v, a, b) { return Math.max(a, Math.min(b, Math.round(v))); }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
  function ext(a, b) { var o = {}; Object.keys(a).forEach(function (k) { o[k] = a[k]; }); Object.keys(b || {}).forEach(function (k) { o[k] = b[k]; }); return o; }
  function cs(el) { return getComputedStyle(el); }

  var NS = {
    a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
    r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    p: 'http://schemas.openxmlformats.org/presentationml/2006/main'
  };
  var NSDECL = ' xmlns:a="' + NS.a + '" xmlns:r="' + NS.r + '" xmlns:p="' + NS.p + '"';
  var HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
  var RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  var CT = 'application/vnd.openxmlformats-officedocument.';

  /* XMLに書けない文字を落として、記号を置き換える */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/g, '')
      .replace(/(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '$1')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------- 色 ---------- */
  var cnv = null;
  function parseColor(c) {
    if (c == null) return null;
    c = String(c).trim();
    if (!c || /^(transparent|none|currentcolor|inherit|initial)$/i.test(c)) return null;
    var m = /^#([0-9a-f]{3,8})$/i.exec(c);
    if (m) {
      var x = m[1];
      if (x.length === 3 || x.length === 4) x = x.replace(/./g, '$&$&');
      if (x.length !== 6 && x.length !== 8) return null;
      return { hex: x.slice(0, 6).toUpperCase(), a: x.length === 8 ? parseInt(x.slice(6), 16) / 255 : 1 };
    }
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,\/]\s*([\d.]+)(%?)\s*)?\)$/i.exec(c);
    if (m) {
      var hx = [m[1], m[2], m[3]].map(function (v) { v = clamp(parseFloat(v), 0, 255); return ('0' + v.toString(16)).slice(-2); }).join('').toUpperCase();
      return { hex: hx, a: m[4] == null ? 1 : parseFloat(m[4]) / (m[5] ? 100 : 1) };
    }
    // 色の名前など：ブラウザに読ませて #rrggbb にする
    if (!cnv) cnv = document.createElement('canvas').getContext('2d');
    cnv.fillStyle = '#010203';
    cnv.fillStyle = c;
    var v = cnv.fillStyle;
    if (v === '#010203') return null;
    return /^#[0-9a-f]{6}$/i.test(v) || /^rgba?\(/.test(v) ? parseColor(v) : null;
  }
  function alphaOf(col, mul) { return (col.a == null ? 1 : col.a) * (mul == null ? 1 : mul); }
  function shown(col, mul) { return !!col && alphaOf(col, mul) > 0.004; }
  function srgb(col, mul) {
    var a = alphaOf(col, mul);
    return '<a:srgbClr val="' + col.hex + '">' + (a < 0.996 ? '<a:alpha val="' + clamp(a * 100000, 0, 100000) + '"/>' : '') + '</a:srgbClr>';
  }
  function solid(col, mul) { return shown(col, mul) ? '<a:solidFill>' + srgb(col, mul) + '</a:solidFill>' : '<a:noFill/>'; }
  function lnXml(w, col, mul, attrs, ends) {
    if (!(w > 0) || !shown(col, mul)) return '<a:ln><a:noFill/></a:ln>';
    return '<a:ln w="' + E(w) + '"' + (attrs || '') + '><a:solidFill>' + srgb(col, mul) + '</a:solidFill>' + (ends || '') + '</a:ln>';
  }

  /* ---------- フォント ---------- */
  // アプリのフォント名 → PowerPoint（日本語版）のフォント名
  // （UDデジタル教科書体は、Windows 11 24H2 からの名前「UD デジタル 教科書体 NK」。それより前の Windows では「〜NK-R」だった）
  var PPT_FONT = {
    '游ゴシック': '游ゴシック Medium', 'メイリオ': 'メイリオ', 'BIZ UDPゴシック': 'BIZ UDPゴシック', 'BIZ UDゴシック': 'BIZ UDゴシック',
    'UDデジタル教科書体': 'UD デジタル 教科書体 NK', 'MS Pゴシック': 'ＭＳ Ｐゴシック', '游明朝': '游明朝', 'BIZ UDP明朝': 'BIZ UDP明朝 Medium',
    'MS P明朝': 'ＭＳ Ｐ明朝', 'Arial': 'Arial', 'Times New Roman': 'Times New Roman'
  };
  var EN_JA = {
    'meiryo': 'メイリオ', 'yu gothic': '游ゴシック', 'yu gothic medium': '游ゴシック Medium', 'ms pgothic': 'ＭＳ Ｐゴシック', 'ms gothic': 'ＭＳ ゴシック',
    'yu mincho': '游明朝', 'biz udpgothic': 'BIZ UDPゴシック', 'biz udgothic': 'BIZ UDゴシック', 'biz udpmincho medium': 'BIZ UDP明朝 Medium',
    'biz udpmincho': 'BIZ UDP明朝 Medium', 'ms pmincho': 'ＭＳ Ｐ明朝', 'ms mincho': 'ＭＳ 明朝', 'ud digi kyokasho nk-r': 'UD デジタル 教科書体 NK', 'ud digi kyokasho nk': 'UD デジタル 教科書体 NK',
    'ud digi kyokasho n-r': 'UD デジタル 教科書体 N', 'ud digi kyokasho n': 'UD デジタル 教科書体 N',
    'hiragino sans': 'メイリオ', 'hiragino kaku gothic pron': 'メイリオ'
  };
  var GENERIC = { 'sans-serif': 1, 'serif': 1, 'monospace': 1, 'system-ui': 1, 'cursive': 1, 'fantasy': 1, '-apple-system': 1 };
  function famKey(s) { return String(s || '').replace(/["'\s]/g, '').toLowerCase(); }
  var cssFontMap = null;
  function pptFont(css) {
    if (!cssFontMap) { cssFontMap = {}; SA.FONTS.forEach(function (f) { cssFontMap[famKey(f[1])] = PPT_FONT[f[0]] || f[0]; }); }
    var k = famKey(css);
    if (cssFontMap[k]) return cssFontMap[k];
    var first = String(css || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
    if (!first || GENERIC[first.toLowerCase()]) return PPT_FONT['游ゴシック'];
    return EN_JA[first.toLowerCase()] || first;
  }
  // 太字の面がないフォント（PowerPointでは太字にならない）は、同じ仲間の太いフォントに替える
  var BOLD_FACE = { '游ゴシック Medium': '游ゴシック', '游明朝': '游明朝 Demibold' };
  function fontXml(f) { var t = esc(f); return '<a:latin typeface="' + t + '"/><a:ea typeface="' + t + '"/><a:cs typeface="' + t + '"/>'; }

  /* ---------- 文字（DOM → 段落と文字の並び） ---------- */
  /* 文字の書式：画面に描いた要素の見た目（計算済みのスタイル）から読む */
  function runFmt(el, ctx) {
    var s = cs(el);
    var lh = s.lineHeight === 'normal' ? 0 : num(s.lineHeight);
    var f = { sz: num(s.fontSize) || 16, lh: lh, b: (parseInt(s.fontWeight, 10) || 400) >= 600, i: /italic|oblique/.test(s.fontStyle),
      color: parseColor(s.color), font: pptFont(s.fontFamily), u: false, strike: false, base: 0, hl: null, link: '', spc: 0 };
    if (s.letterSpacing && s.letterSpacing !== 'normal') f.spc = Math.round(num(s.letterSpacing) * 75);
    // 下線・取り消し線・上付き・下付き・蛍光ペン・リンクは、段落までの外側の要素から引き継ぐ
    var e;
    for (e = el; e; e = e.parentElement) {
      var es = e === el ? s : cs(e);
      var tdl = es.textDecorationLine || '';
      if (/underline/.test(tdl)) f.u = true;
      if (/line-through/.test(tdl)) f.strike = true;
      if (!f.base) { if (e.tagName === 'SUP' || es.verticalAlign === 'super') f.base = 30000; else if (e.tagName === 'SUB' || es.verticalAlign === 'sub') f.base = -25000; }
      if (e === ctx.block) break;
      if (!f.hl) { var bg = parseColor(es.backgroundColor); if (shown(bg)) f.hl = bg; }
      if (!f.link && e.tagName === 'A') { var href = (e.getAttribute('href') || '').trim(); if (/^(https?:|mailto:)/i.test(href)) f.link = href; }
    }
    if (f.base) {
      // 上付き・下付き：PowerPointが自動で小さくするので、まわりの文字の大きさにしておく
      for (e = el; e && e !== ctx.block && (e.tagName === 'SUP' || e.tagName === 'SUB' || /^(super|sub)$/.test(cs(e).verticalAlign)); e = e.parentElement) { /* 外へ */ }
      if (e) f.sz = num(cs(e).fontSize) || f.sz;
    }
    return f;
  }

  /* 穴埋め（隠す版）：答えの代わりに「( ① )」を、答えと同じくらい（少し狭め）の幅で入れる。
     広くすると、PowerPointで行の折り返しが増えるため */
  function blankRuns(span, ctx, runs) {
    var fmt = ext(runFmt(span, ctx), { u: false, strike: false, hl: null, link: '', b: false, i: false });
    var bl = ctx.project.design.blank;
    var w = 0;
    String(span.textContent || '').replace(/\s+/g, '').split('').forEach(function (c) { w += c.charCodeAt(0) < 0x2E80 ? 0.55 : 1; });
    var sp = new Array(Math.max(0, Math.round((w - 1.4) / 2)) + 1).join('　');
    var bc = parseColor(bl.border) || fmt.color, nc = parseColor(bl.numColor) || bc;
    runs.push({ text: '(' + sp, fmt: ext(fmt, { color: bc }) });
    // 番号を付与しない穴埋めは、番号を書かない（かっこだけ）
    runs.push({ text: span.hasAttribute('data-nonum') ? '　' : span.getAttribute('data-num') || '?', fmt: ext(fmt, { color: nc, b: true }) });
    runs.push({ text: sp + ')', fmt: ext(fmt, { color: bc }) });
  }

  function collectRuns(nodes, ctx, runs) {
    nodes.forEach(function (n) {
      if (n.nodeType === 3) {
        var par = n.parentElement, t = n.nodeValue;
        if (!t || !par) return;
        var ws = cs(par).whiteSpace;
        var keepNl = /^(pre|pre-wrap|pre-line|break-spaces)$/.test(ws), keepSp = /^(pre|pre-wrap|break-spaces)$/.test(ws);
        if (!keepSp) t = t.replace(keepNl ? /[\t\f ]+/g : /[\t\n\r\f ]+/g, ' ');
        var fmt = runFmt(par, ctx);
        (keepNl ? t.split(/\r\n|\n|\r/) : [t]).forEach(function (pt, k) {
          if (k) runs.push({ br: true, fmt: fmt });
          if (pt) runs.push({ text: pt, fmt: fmt });
        });
      } else if (n.nodeType === 1) {
        if (n.tagName === 'BR') { runs.push({ br: true, fmt: runFmt(n.parentElement, ctx) }); return; }
        if (cs(n).display === 'none') return;
        if (ctx.blankMode && n.classList.contains('sa-blank')) { blankRuns(n, ctx, runs); return; }
        collectRuns(Array.prototype.slice.call(n.childNodes), ctx, runs);
      }
    });
  }
  /* HTMLと同じように、段落の最初と最後の空白、最後の改行を落とす */
  function trimRuns(runs) {
    while (runs.length && runs[runs.length - 1].br) runs.pop();
    var i;
    for (i = 0; i < runs.length && !runs[i].br; i++) { runs[i].text = runs[i].text.replace(/^ +/, ''); if (runs[i].text) break; }
    for (i = runs.length - 1; i >= 0 && !runs[i].br; i--) { runs[i].text = runs[i].text.replace(/ +$/, ''); if (runs[i].text) break; }
    for (i = runs.length - 1; i >= 0; i--) if (!runs[i].br && !runs[i].text) runs.splice(i, 1);
    return runs;
  }

  var AUTONUM = { '1.': 'arabicPeriod', '1)': 'arabicParenR', '(1)': 'arabicParenBoth', '①': 'circleNumDbPlain', 'a.': 'alphaLcPeriod', '(a)': 'alphaLcParenBoth' };
  var KATA = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヰヱヲン';
  // 図形として描いている記号（●■◆など）は、文字の記号にしたときに見た目の大きさが近くなるように縮める
  var SHAPE_PCT = { '●': 0.8, '○': 0.8, '■': 0.72, '□': 0.72, '◆': 0.78, '◇': 0.78 };
  function symFont(ch, font) { return /[➤✓▸]/.test(ch) ? 'Segoe UI Symbol' : font; }

  /* 箇条書きの記号（行ごとの記号・番号も含む）。counters は文字の枠ごとの番号。
     番号は、画面（ブラウザ）での表示と同じく、同じ枠の中のその階層の段落を通して数える
     （上の階層の段落があっても、下の階層の番号は振り直されない） */
  function bulletOf(pEl, lv, L, ctx, runs, empty) {
    var c = ctx.counters;
    if (empty) return null;
    c[lv] = (c[lv] || 0) + 1;
    var s = cs(pEl), ss = num(s.getPropertyValue('--ss')) || 1;
    // 記号の色：設定した色、なければ段落の文字の色（行の最初の語の色ではなく）
    var color = (L.symbolColor ? parseColor(L.symbolColor) : null) || parseColor(s.color);
    var font = runs.length ? runs[0].fmt.font : pptFont(s.fontFamily);
    var ds = pEl.getAttribute('data-sym');
    if (ds != null) return ds ? { char: ds, color: color, size: 0.75 * ss, font: symFont(ds, font) } : null;
    var sym = L.symbol, scale = (L.symbolScale || 1) * ss;
    if (!sym || sym === 'なし') return null;
    if (AUTONUM[sym]) return { auto: AUTONUM[sym], startAt: c[lv], color: color, size: scale, font: font };
    if (sym === 'ア.') return { prefix: KATA.charAt((c[lv] - 1) % KATA.length) + '.', color: color };
    return { char: sym, color: color, size: scale * (SHAPE_PCT[sym] || 1), font: symFont(sym, font) };
  }

  /* 行ごとの番号（data-nf）：画面（render.js の CSS）と同じ数え方。番号は文字にして、行の頭に入れる。
     記号なしの段落・番号にしていない同じ階層の行で振り直す。空の行は数えない。data-ns＝この行の番号 */
  function numStep(pEl, lv, empty, ctx) {
    var n = ctx.ncount, k;
    if (!n) return null;
    var nf = lv > 0 ? pEl.getAttribute('data-nf') : null;
    if (!lv) { for (k = 1; k <= 5; k++) n[k] = 0; return null; }
    if (!nf || !SA.numFormat(nf)) { for (k = lv; k <= 5; k++) n[k] = 0; return null; }
    if (!empty) n[lv]++;
    if (pEl.hasAttribute('data-ns')) { var v = parseInt(pEl.style.getPropertyValue('--ns'), 10); if (!isNaN(v)) n[lv] = v; }
    for (k = lv + 1; k <= 5; k++) n[k] = 0;
    return { nf: nf, text: empty ? null : SA.numText(nf, n[lv]) };
  }

  function isBlock(n) {
    if (!n || n.nodeType !== 1 || n.tagName === 'BR') return false;
    if (n.tagName === 'P' || n.tagName === 'DIV') return true;
    var d = cs(n).display;
    return d === 'block' || d === 'flex' || d === 'grid' || d === 'list-item' || d === 'table';
  }
  function algnOf(s) {
    var ta = s.textAlign;
    return /center/.test(ta) ? 'ctr' : /right|end/.test(ta) ? 'r' : /justify/.test(ta) ? 'just' : 'l';
  }

  /* 1つの段落 */
  function makePara(blockEl, nodes, ctx, implicit) {
    var bctx = ext(ctx, { block: blockEl });
    var runs = trimRuns((function () { var r = []; collectRuns(nodes, bctx, r); return r; })());
    var s = cs(blockEl);
    var p = { runs: runs, algn: ctx.algn || algnOf(s), endFmt: runFmt(blockEl, bctx), lnPts: 0, befPts: 0, marL: 0, hang: 0, lvl: 0, bu: null };
    if (ctx.exact) {
      var lh = p.endFmt.lh;
      runs.forEach(function (r) { if (r.fmt.lh > lh) lh = r.fmt.lh; });
      if (lh > 0) p.lnPts = pt100(lh);
    }
    if (!implicit && ctx.paraSpacing) p.befPts = pt100(num(s.marginTop));
    var empty = !runs.some(function (r) { return r.text && r.text.replace(/[\s 　]/g, ''); });
    if (ctx.bullets && !implicit && blockEl.tagName === 'P') {
      var lv = SA.pLevel(blockEl);
      var nm = numStep(blockEl, lv, empty, ctx);
      if (lv >= 1 && lv <= 5 && nm) {
        // 番号の行：番号の幅（番号の形ごとの幅）が記号の幅より広ければ、本文を右に寄せる（画面と同じ）
        var Ln = ctx.bullets.levels[lv], f = SA.numFormat(nm.nf);
        // 番号の幅は、画面と同じ（同じ枠・同じ階層・同じ形のいちばん長い番号に合わせた --nw。なければ形ごとの幅）
        var left = (Ln.indent || 0) - (Ln.hang || 0), W = (parseFloat(blockEl.style.getPropertyValue('--nw')) || f[5]) * (num(s.fontSize) || 24);
        p.marL = Math.max(Ln.indent || 0, left + W); p.hang = p.marL - left; p.lvl = lv - 1;
        if (nm.text) {
          ctx.counters[lv] = (ctx.counters[lv] || 0) + 1;
          var nColor = (Ln.symbolColor ? parseColor(Ln.symbolColor) : null) || parseColor(s.color);
          var g0 = runs[0].fmt;
          runs.unshift({ text: '\t', fmt: g0 });
          runs.unshift({ text: nm.text, fmt: ext(g0, { color: nColor || g0.color, b: false, i: false, u: false, strike: false, hl: null, link: '' }) });
        }
      } else if (lv >= 1 && lv <= 5) {
        var L = ctx.bullets.levels[lv];
        p.marL = L.indent || 0; p.hang = L.hang || 0; p.lvl = lv - 1;
        var bu = bulletOf(blockEl, lv, L, ctx, runs, empty);
        if (bu && bu.prefix) {
          // カタカナの番号（PowerPointの自動の番号にはないので、文字で入れる）
          var f0 = runs[0].fmt;
          runs.unshift({ text: '\t', fmt: f0 });
          runs.unshift({ text: bu.prefix, fmt: ext(f0, { color: bu.color || f0.color, u: false, strike: false, hl: null, link: '' }) });
        } else p.bu = bu;
      }
    }
    return p;
  }
  /* 要素の中身を段落の並びにする（P・DIV が段落。そのほかの行内の文字は、ひとまとまりの段落にする） */
  function blockParas(container, ctx) {
    var out = [], pending = [];
    function flush() {
      if (pending.length && pending.some(function (n) { return n.nodeType === 1 || /\S/.test(n.nodeValue || ''); })) out.push(makePara(container, pending, ctx, true));
      pending = [];
    }
    Array.prototype.forEach.call(container.childNodes, function (n) {
      if (isBlock(n)) {
        flush();
        if (cs(n).display === 'none') return;
        if (Array.prototype.some.call(n.children, isBlock)) out = out.concat(blockParas(n, ctx));
        else out.push(makePara(n, Array.prototype.slice.call(n.childNodes), ctx, false));
      } else pending.push(n);
    });
    flush();
    if (!out.length) out.push(makePara(container, [], ctx, true));
    return out;
  }

  /* ---------- XML（文字） ---------- */
  function rPr(tag, f, ctx, sw) {
    var a = ' lang="ja-JP" altLang="en-US" sz="' + clamp(pt100(f.sz), 100, 400000) + '" b="' + (f.b ? 1 : 0) + '" i="' + (f.i ? 1 : 0) + '"' +
      (f.u ? ' u="sng"' : '') + (f.strike ? ' strike="sngStrike"' : '') + (f.spc ? ' spc="' + clamp(f.spc, -400000, 400000) + '"' : '') +
      (f.base ? ' baseline="' + f.base + '"' : '') + ' dirty="0"';
    var k = (f.color ? solid(f.color, ctx.alpha) : '') + (f.hl ? '<a:highlight><a:srgbClr val="' + f.hl.hex + '"/></a:highlight>' : '') +
      fontXml(ctx.emoji ? 'Segoe UI Emoji' : (f.b && BOLD_FACE[f.font]) || f.font) + (f.link && sw ? '<a:hlinkClick r:id="' + sw.link(f.link) + '"/>' : '');
    return '<' + tag + a + '>' + k + '</' + tag + '>';
  }
  function paraXml(p, ctx, sw) {
    var attrs = ' marL="' + E(p.marL) + '" indent="' + E(-p.hang) + '"' + (p.lvl ? ' lvl="' + p.lvl + '"' : '') + ' algn="' + p.algn + '"';
    var pr = '';
    if (p.lnPts) pr += '<a:lnSpc><a:spcPts val="' + clamp(p.lnPts, 0, 158400) + '"/></a:lnSpc>';
    pr += '<a:spcBef><a:spcPts val="' + clamp(p.befPts || 0, 0, 158400) + '"/></a:spcBef><a:spcAft><a:spcPts val="0"/></a:spcAft>';
    var bu = p.bu;
    if (bu && (bu.char || bu.auto)) {
      if (bu.color) pr += '<a:buClr>' + srgb(bu.color, ctx.alpha) + '</a:buClr>';
      pr += '<a:buSzPct val="' + clamp((bu.size || 1) * 100000, 25000, 400000) + '"/>';
      if (bu.font) pr += '<a:buFont typeface="' + esc(bu.font) + '"/>';
      pr += bu.auto ? '<a:buAutoNum type="' + bu.auto + '"' + (bu.startAt > 1 ? ' startAt="' + clamp(bu.startAt, 1, 32767) + '"' : '') + '/>' : '<a:buChar char="' + esc(bu.char) + '"/>';
    } else pr += '<a:buNone/>';
    var body = p.runs.map(function (r) {
      if (r.br) return '<a:br>' + rPr('a:rPr', r.fmt, ctx, sw) + '</a:br>';
      return '<a:r>' + rPr('a:rPr', r.fmt, ctx, sw) + '<a:t>' + esc(r.text) + '</a:t></a:r>';
    }).join('');
    return '<a:p><a:pPr' + attrs + '>' + pr + '</a:pPr>' + body + rPr('a:endParaRPr', ext(p.endFmt, { link: '' }), ctx, null) + '</a:p>';
  }
  /* o: { paras, l, t, r, b（内側の余白 px）, anchor, wrap, ctx } */
  function bodyXml(tag, o, sw) {
    var bp = '<a:bodyPr wrap="' + (o.wrap === false ? 'none' : 'square') + '" lIns="' + E(Math.max(0, o.l || 0)) + '" tIns="' + E(Math.max(0, o.t || 0)) + '" rIns="' + E(Math.max(0, o.r || 0)) + '" bIns="' + E(Math.max(0, o.b || 0)) + '" anchor="' + (o.anchor || 't') + '" rtlCol="0"><a:noAutofit/></a:bodyPr>';
    if (tag === 'a:txBody') bp = '<a:bodyPr/>';
    return '<' + tag + '>' + bp + '<a:lstStyle/>' + o.paras.map(function (p) { return paraXml(p, o.ctx || {}, sw); }).join('') + '</' + tag + '>';
  }

  /* ---------- XML（図形） ---------- */
  function SlideW(no) {
    this.no = no; this.items = []; this.id = 1; this.title = false; this.ids = {};
    this.rels = [{ id: 'rId1', type: RT + 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }];
  }
  SlideW.prototype.nextId = function () { return ++this.id; };
  SlideW.prototype.rel = function (type, target, external) { var id = 'rId' + (this.rels.length + 1); this.rels.push({ id: id, type: type, target: target, external: external }); return id; };
  SlideW.prototype.link = function (url) { var k = 'l:' + url; if (!this.ids[k]) this.ids[k] = this.rel(RT + 'hyperlink', url, true); return this.ids[k]; };
  SlideW.prototype.media = function (m) { var k = 'm:' + m.name; if (!this.ids[k]) this.ids[k] = this.rel(RT + 'image', '../media/' + m.name); return this.ids[k]; };

  function xfrm(tag, o) {
    var rot = o.rot ? ((Math.round(o.rot) % 360) + 360) % 360 : 0;
    return '<' + tag + (rot ? ' rot="' + rot * 60000 + '"' : '') + (o.flipH ? ' flipH="1"' : '') + (o.flipV ? ' flipV="1"' : '') + '><a:off x="' + E(o.x) + '" y="' + E(o.y) + '"/><a:ext cx="' + E(Math.max(0, o.w)) + '" cy="' + E(Math.max(0, o.h)) + '"/></' + tag + '>';
  }
  function geomXml(g, adj) {
    return '<a:prstGeom prst="' + (g || 'rect') + '"><a:avLst>' + (adj || []).map(function (a) { return '<a:gd name="' + a[0] + '" fmla="val ' + Math.round(a[1]) + '"/>'; }).join('') + '</a:avLst></a:prstGeom>';
  }
  /* o: name, x, y, w, h, rot, geom, adj, fill, line, text（bodyXml の o）, txBox, title, link, descr */
  function addSp(sw, o) {
    var id = sw.nextId(), title = !!o.title && !sw.title;
    if (title) sw.title = true;
    var nv = '<p:nvSpPr><p:cNvPr id="' + id + '" name="' + esc((title ? 'タイトル' : o.name || '図形') + ' ' + id) + '"' + (o.descr ? ' descr="' + esc(o.descr) + '"' : '') + '>' +
      (o.link ? '<a:hlinkClick r:id="' + sw.link(o.link) + '"/>' : '') + '</p:cNvPr>' +
      '<p:cNvSpPr' + (o.txBox && !title ? ' txBox="1"' : '') + '>' + (title ? '<a:spLocks noGrp="1"/>' : '') + '</p:cNvSpPr><p:nvPr>' + (title ? '<p:ph type="title"/>' : '') + '</p:nvPr></p:nvSpPr>';
    var sp = '<p:spPr>' + xfrm('a:xfrm', o) + geomXml(o.geom, o.adj) + (o.fill || '<a:noFill/>') + (o.line || '<a:ln><a:noFill/></a:ln>') + '</p:spPr>';
    sw.items.push('<p:sp>' + nv + sp + (o.text ? bodyXml('p:txBody', o.text, sw) : '') + '</p:sp>');
  }
  function addPic(sw, o) {
    var id = sw.nextId(), c = o.crop;
    sw.items.push('<p:pic><p:nvPicPr><p:cNvPr id="' + id + '" name="' + esc((o.name || '画像') + ' ' + id) + '" descr="' + esc(o.descr || '') + '">' + (o.link ? '<a:hlinkClick r:id="' + sw.link(o.link) + '"/>' : '') + '</p:cNvPr>' +
      '<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>' +
      '<p:blipFill><a:blip r:embed="' + o.rid + '"/>' + (c ? '<a:srcRect l="' + clamp(c.l * 100000, -100000000, 100000) + '" t="' + clamp(c.t * 100000, -100000000, 100000) + '" r="' + clamp(c.r * 100000, -100000000, 100000) + '" b="' + clamp(c.b * 100000, -100000000, 100000) + '"/>' : '') + '<a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
      '<p:spPr>' + xfrm('a:xfrm', o) + geomXml('rect') + '</p:spPr></p:pic>');
  }
  /* 線と矢印：始点 (x1,y1) → 終点 (x2,y2)。矢印は終点側に矢じり */
  function addLine(sw, o) {
    var id = sw.nextId();
    var g = { x: Math.min(o.x1, o.x2), y: Math.min(o.y1, o.y2), w: Math.abs(o.x2 - o.x1), h: Math.abs(o.y2 - o.y1), flipH: o.x2 < o.x1, flipV: o.y2 < o.y1 };
    var ends = '';
    if (o.arrow) {
      var ratio = Math.max(14, o.w * 3.5) / Math.max(1, o.w), sz = ratio > 4.5 ? 'lg' : ratio > 2.5 ? 'med' : 'sm';
      ends = '<a:tailEnd type="triangle" w="' + sz + '" len="' + sz + '"/>';
    }
    sw.items.push('<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="' + id + '" name="' + esc((o.arrow ? '矢印' : '線') + ' ' + id) + '"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>' +
      '<p:spPr>' + xfrm('a:xfrm', g) + geomXml('line') + lnXml(o.w, o.color, o.alpha, o.arrow ? '' : ' cap="rnd"', ends) + '</p:spPr></p:cxnSp>');
  }

  /* ---------- 枠（背景・目次・見出し・ページ番号など）：画面に描いたものを読み取る ---------- */
  function relRect(n, b) {
    var r = n.getBoundingClientRect();
    return { x: r.left - b.root.left, y: r.top - b.root.top, w: r.width, h: r.height };
  }
  function opacityOf(n, b) {
    var a = 1;
    for (var e = n; e && e !== b.dom; e = e.parentElement) a *= num(cs(e).opacity) || (cs(e).opacity === '0' ? 0 : 1);
    return a;
  }
  function radiusGeom(s, r) {
    var ss = Math.min(r.w, r.h);
    if (!(ss > 0)) return { geom: 'rect' };
    function rad(v) { v = String(v || '0').split(' ')[0]; var n = parseFloat(v) || 0; if (/%$/.test(v)) n = n / 100 * r.w; return Math.min(n, ss / 2); }
    var tl = rad(s.borderTopLeftRadius), tr = rad(s.borderTopRightRadius), br = rad(s.borderBottomRightRadius), bl = rad(s.borderBottomLeftRadius);
    if (Math.max(tl, tr, br, bl) < 0.5) return { geom: 'rect' };
    if (br < 0.5 && bl < 0.5) return { geom: 'round2SameRect', adj: [['adj1', Math.max(tl, tr) / ss * 100000], ['adj2', 0]] };
    return { geom: 'roundRect', adj: [['adj', Math.max(tl, tr, br, bl) / ss * 100000]] };
  }
  var TITLE_CLASSES = ['sa-heading', 'sa-sec', 'sa-cover-title', 'qc-title'];
  var NAMES = { 'sa-heading': '見出し', 'sa-toc-item': '目次', 'sa-toc': '目次', 'sa-pagenum': 'ページ番号', 'sa-progress': '進み具合', 'sa-progress-fill': '進み具合',
    'sa-sec': '章の名前', 'sa-panel': '背景', 'sa-bg': '背景', 'sa-headband': '見出しの帯', 'sa-cover-band': '背景', 'sa-cover-line': '線', 'sa-side-label': '報告名',
    'sa-cover-course': '報告名', 'sa-cover-session': '回', 'sa-cover-title': 'テーマ', 'sa-cover-subtitle': '副題' };
  function nameOf(n) {
    for (var k in NAMES) if (n.classList.contains(k)) return NAMES[k];
    return /^qc-/.test(n.className) ? 'クイズ' : '図形';
  }

  /* 背景・枠線・角の丸み・文字をもつ箱を、1つの図形にする */
  function boxShape(n, r, s, alpha, b, withText) {
    var bg = parseColor(s.backgroundColor);
    var bt = num(s.borderTopWidth), bR = num(s.borderRightWidth), bB = num(s.borderBottomWidth), bL = num(s.borderLeftWidth);
    var uniform = bt > 0 && bR === bt && bB === bt && bL === bt && s.borderTopStyle !== 'none';
    var bc = uniform ? parseColor(s.borderTopColor) : null;
    var hasLine = uniform && shown(bc, alpha), hasFill = shown(bg, alpha);
    // 下だけの線（中表紙の見出しの下線など）は、細い四角で描く
    if (!uniform && bB > 0 && s.borderBottomStyle !== 'none') {
      var bbc = parseColor(s.borderBottomColor);
      if (shown(bbc, alpha)) addSp(b.sw, { name: '線', x: r.x, y: r.y + r.h - bB, w: r.w, h: bB, fill: solid(bbc, alpha) });
    }
    var text = null;
    if (withText) {
      var pad = { l: num(s.paddingLeft) + bL, t: num(s.paddingTop) + bt, r: num(s.paddingRight) + bR, b: num(s.paddingBottom) + (uniform ? bB : 0) };
      // 何行で表示されているか（大きさの違う文字が同じ行にあっても1行と数える）
      var range = document.createRange();
      range.selectNodeContents(n);
      var lines = 0, lastBottom = -1e9;
      Array.prototype.slice.call(range.getClientRects()).filter(function (q) { return q.width > 0 && q.height > 0; })
        .sort(function (a, c) { return a.top - c.top; }).forEach(function (q) { if (q.top >= lastBottom - 2) { lines++; lastBottom = q.bottom; } else lastBottom = Math.max(lastBottom, q.bottom); });
      var multi = lines > 1;
      // 文字の幅に合わせた箱（ボタンのような形）は、PowerPointで少し幅が変わっても折り返さないようにする
      var tw = range.getBoundingClientRect().width, inner = r.w - pad.l - pad.r;
      // 「…」で切れている文字（目次など）は、PowerPointでは折り返して全部見せる
      var cut = s.textOverflow === 'ellipsis' && n.scrollWidth > n.clientWidth + 1;
      var hug = !multi && !cut && tw >= inner * 0.88;
      var algn = n.classList.contains('sa-pagenum') ? 'r' : (/flex/.test(s.display) && /center/.test(s.justifyContent) ? 'ctr' : null);
      // クイズの絵（✏️🔢📝🗳️）は、色つきの絵文字のフォントで
      var tctx = { project: b.project, blankMode: b.blankMode, alpha: alpha, exact: multi, algn: algn, emoji: n.classList.contains('qc-icon') };
      var paras = blockParas(n, tctx);
      if (uniform && hasLine) { pad.l -= bt / 2; pad.t -= bt / 2; pad.r -= bt / 2; pad.b -= bt / 2; }
      text = { paras: paras, l: pad.l, t: pad.t, r: pad.r, b: pad.b, anchor: 'ctr', wrap: !hug, ctx: tctx };
    }
    if (!hasFill && !hasLine && !text) return;
    var g = radiusGeom(s, r), x = r.x, y = r.y, w = r.w, hh = r.h;
    if (hasLine) { x += bt / 2; y += bt / 2; w -= bt; hh -= bt; }   // 枠線の外側を、画面の箱の外側にそろえる
    if (text && text.wrap === false && !hasFill && !hasLine) {
      // 文字だけの箱は、PowerPointで文字の幅が少し広くなっても折り返さないように、文字のそろえ方に合わせて箱を広げておく
      var al = text.paras[0] ? text.paras[0].algn : 'l', more = Math.max(12, w * 0.12);
      if (al === 'ctr') { x -= more / 2; w += more; } else if (al === 'r') { x -= more; w += more; } else w += more;
    }
    var title = withText && TITLE_CLASSES.some(function (c) { return n.classList.contains(c); });
    addSp(b.sw, { name: nameOf(n), x: x, y: y, w: w, h: hh, geom: g.geom, adj: g.adj, fill: hasFill ? solid(bg, alpha) : '<a:noFill/>',
      line: hasLine ? lnXml(bt, bc, alpha) : null, text: text, txBox: !!text && !hasFill && !hasLine, title: title });
  }

  /* 中表紙の見出しの飾り（縦の棒・十字の線。CSS の ::before・::after で描いているもの） */
  function secDecor(n, r, s, b) {
    var em = num(s.fontSize), bar = parseColor(s.getPropertyValue('--bar')), line = parseColor(s.getPropertyValue('--line'));
    var bb = num(s.borderBottomWidth), ph = r.h - bb;
    if (n.classList.contains('sa-sec-bars')) {
      addSp(b.sw, { name: '線', x: r.x, y: r.y, w: 0.2 * em, h: ph + 0.25 * em, fill: solid(bar) });
      addSp(b.sw, { name: '線', x: r.x + 0.32 * em, y: r.y, w: 0.07 * em, h: ph + 0.25 * em, fill: solid(bar) });
    } else if (n.classList.contains('sa-sec-cross')) {
      addSp(b.sw, { name: '線', x: r.x - 0.72 * em, y: r.y + ph / 2 - 2.75 * em, w: 0.23 * em, h: 5.4 * em, fill: solid(bar) });
      var x0 = r.x - 1.92 * em;
      addSp(b.sw, { name: '線', x: x0, y: r.y + ph / 2 + 1.15 * em, w: r.x + r.w - x0, h: 3, fill: solid(line) });
    }
  }

  /* クイズのスライドの背景（グラデーション） */
  function quizBg(n, b) {
    var vote = n.parentElement && n.parentElement.classList.contains('vote');
    var stops = vote ? [['0F4C5C', 0], ['1D6F8A', 55000], ['2A9D8F', 100000]] : [['0F2F55', 0], ['215F9A', 58000], ['2E7FC2', 100000]];
    var grad = '<a:gradFill rotWithShape="1"><a:gsLst>' + stops.map(function (g) { return '<a:gs pos="' + g[1] + '"><a:srgbClr val="' + g[0] + '"/></a:gs>'; }).join('') + '</a:gsLst><a:lin ang="2700000" scaled="0"/></a:gradFill>';
    addSp(b.sw, { name: '背景', x: 0, y: 0, w: SA.W, h: SA.H, fill: grad });
  }

  function isContainer(n) {
    return Array.prototype.some.call(n.children, function (c) {
      if (c.tagName === 'BR') return false;
      var d = cs(c).display;
      return d !== 'none' && d !== 'contents' && !/^inline/.test(d);
    });
  }
  function frameNode(n, b) {
    var s = cs(n);
    if (s.display === 'none' || s.visibility === 'hidden') return;
    if (n.classList.contains('qc-bg')) { quizBg(n, b); return; }
    var r = relRect(n, b);
    if (r.w < 0.5 || r.h < 0.5) return;
    var alpha = opacityOf(n, b);
    if (alpha < 0.004) return;
    if (isContainer(n)) {
      boxShape(n, r, s, alpha, b, false);
      Array.prototype.forEach.call(n.children, function (c) { frameNode(c, b); });
      return;
    }
    if (n.classList.contains('sa-sec')) secDecor(n, r, s, b);
    boxShape(n, r, s, alpha, b, !!(n.textContent || '').replace(/[\s ]/g, ''));
  }

  /* ---------- スライドの要素 ---------- */
  function tbText(tb, b, extra) {
    var ctx = ext({ project: b.project, blankMode: b.blankMode, bullets: b.bullets, counters: [0, 0, 0, 0, 0, 0], ncount: [0, 0, 0, 0, 0, 0], exact: true, paraSpacing: true, alpha: 1 }, extra);
    return { paras: blockParas(tb, ctx), ctx: ctx };
  }
  var VA = { top: 't', middle: 'ctr', bottom: 'b' };

  function textEl(el, box, b) {
    var st = el.style || {}, tb = box && box.querySelector('.sa-tb');
    if (!tb) return;
    var bw = st.borderW || 0, pad = st.pad == null ? 8 : st.pad;
    var bc = bw ? (parseColor(st.border) || parseColor(b.project.design.colors.main)) : null;
    var t = tbText(tb, b);
    var x = el.x, y = el.y, w = el.w, hh = el.h, ins = pad + (bw ? bw / 2 : 0);
    if (bw) { x += bw / 2; y += bw / 2; w -= bw; hh -= bw; }
    addSp(b.sw, { name: 'テキスト', x: x, y: y, w: w, h: hh, rot: el.rot, fill: st.bg ? solid(parseColor(st.bg)) : '<a:noFill/>', line: bw ? lnXml(bw, bc) : null,
      text: { paras: t.paras, ctx: t.ctx, l: ins, t: ins, r: ins, b: ins, anchor: VA[st.valign] || 't', wrap: !st.nowrap }, txBox: !st.bg && !bw });
  }

  function shapeEl(el, box, b) {
    var s = el.style || {}, alpha = s.opacity == null ? 1 : s.opacity;
    if (SA.isLine(el)) {
      var ends = SA.lineEnds(SA.clone(el));
      addLine(b.sw, { x1: ends[0].x, y1: ends[0].y, x2: ends[1].x, y2: ends[1].y, w: Math.max(1, s.strokeW || 2), color: parseColor(s.stroke || '#000000'), alpha: alpha, arrow: el.shape === 'arrow' });
      return;
    }
    var tb = box && box.querySelector(':scope > .sa-tb');
    if (el.blank) {
      // 穴埋め枠：隠す版では番号の入った四角、答えの版では描かない
      if (!b.blankMode) return;
      var bl = b.project.design.blank, bw0 = bl.borderW || 0;
      var lab = box && box.querySelector('.sa-boxblank-num'), ls = lab ? cs(lab) : null;
      var f = { sz: ls ? num(ls.fontSize) : 28, lh: 0, b: true, i: false, color: parseColor(bl.numColor), font: ls ? pptFont(ls.fontFamily) : pptFont(SA.fontCss(b.project.design.font)), u: false, strike: false, base: 0, hl: null, link: '', spc: 0 };
      var para = { runs: [{ text: el.blankNoNum ? '' : lab ? lab.textContent : '?', fmt: f }], algn: 'ctr', endFmt: f, lnPts: 0, befPts: 0, marL: 0, hang: 0, lvl: 0, bu: null };
      addSp(b.sw, { name: '穴埋め枠', x: el.x + bw0 / 2, y: el.y + bw0 / 2, w: el.w - bw0, h: el.h - bw0, rot: el.rot, fill: solid(parseColor(bl.bg)), line: lnXml(bw0, parseColor(bl.border)),
        text: { paras: [para], ctx: {}, l: 4, t: 4, r: 4, b: 4, anchor: 'ctr' } });
      if (tb && el.html) {
        var t0 = tbText(tb, b);
        addSp(b.sw, { name: 'テキスト', x: el.x, y: el.y, w: el.w, h: el.h, rot: el.rot, text: { paras: t0.paras, ctx: t0.ctx, l: 8, t: 8, r: 8, b: 8, anchor: VA[s.valign] || 'ctr' }, txBox: true });
      }
      return;
    }
    var sw0 = s.strokeW || 0, ss = Math.min(el.w, el.h) || 1, geom = 'rect', adj = null;
    if (el.shape === 'ellipse') geom = 'ellipse';
    else if (el.shape === 'round') { geom = 'roundRect'; adj = [['adj', Math.min(s.radius || 14, el.w / 2, el.h / 2) / ss * 100000]]; }
    else if (el.shape === 'barrow') { geom = 'rightArrow'; adj = [['adj1', 44000], ['adj2', Math.min(el.h, el.w * 0.45) / ss * 100000]]; }
    var t = tb ? tbText(tb, b, { alpha: alpha }) : null;
    var ins = Math.max(0, 8 - sw0 / 2);
    addSp(b.sw, { name: '図形', x: el.x + sw0 / 2, y: el.y + sw0 / 2, w: el.w - sw0, h: el.h - sw0, rot: el.rot, geom: geom, adj: adj,
      fill: s.fill && s.fill !== 'none' ? solid(parseColor(s.fill), alpha) : '<a:noFill/>', line: sw0 ? lnXml(sw0, parseColor(s.stroke || '#000000'), alpha) : null,
      text: t ? { paras: t.paras, ctx: t.ctx, l: ins, t: ins, r: ins, b: ins, anchor: VA[s.valign] || 'ctr' } : null });
  }

  /* 画像：枠に合わせる（contain）・枠をうめる（cover）・引き伸ばす（fill） */
  function placeImage(sw, m, x, y, w, hh, fit, rot, o) {
    o = o || {};
    var rid = sw.media(m), iw = m.w || w, ih = m.h || hh;
    if (fit === 'cover' && iw > 0 && ih > 0) {
      var sc = Math.max(w / iw, hh / ih), vw = w / sc, vh = hh / sc;
      var cx = (iw - vw) / 2 / iw, cy = (ih - vh) / 2 / ih;
      addPic(sw, { name: o.name, descr: o.descr, link: o.link, rid: rid, x: x, y: y, w: w, h: hh, rot: rot, crop: { l: cx, t: cy, r: cx, b: cy } });
    } else if (fit !== 'fill' && iw > 0 && ih > 0) {
      var s2 = Math.min(w / iw, hh / ih), dw = iw * s2, dh = ih * s2;
      addPic(sw, { name: o.name, descr: o.descr, link: o.link, rid: rid, x: x + (w - dw) / 2, y: y + (hh - dh) / 2, w: dw, h: dh, rot: rot });
    } else addPic(sw, { name: o.name, descr: o.descr, link: o.link, rid: rid, x: x, y: y, w: w, h: hh, rot: rot });
  }
  function imageEl(el, box, b) {
    var m = b.images[el.src];
    var bw = el.borderW || 0, x = el.x + bw, y = el.y + bw, w = el.w - bw * 2, hh = el.h - bw * 2;
    var cr = el.crop;
    if (m && cr && (cr.l || cr.t || cr.r || cr.b)) addPic(b.sw, { name: '画像', descr: el.alt || '', rid: b.sw.media(m), x: x, y: y, w: w, h: hh, rot: el.rot, crop: { l: cr.l || 0, t: cr.t || 0, r: cr.r || 0, b: cr.b || 0 } });
    else if (m) placeImage(b.sw, m, x, y, w, hh, el.lockRatio === false ? 'fill' : (el.fit || 'contain'), el.rot, { name: '画像', descr: el.alt || '' });
    else if (el.src) {
      // 読み込めなかった画像：場所が分かるように、薄い四角を置く
      addSp(b.sw, { name: '画像（読み込めませんでした）', x: el.x, y: el.y, w: el.w, h: el.h, rot: el.rot, fill: solid({ hex: 'F2F2F2', a: 1 }), line: lnXml(1, { hex: 'BFBFBF', a: 1 }),
        text: { paras: [simplePara('画像を読み込めませんでした', 18, { hex: '7F7F7F', a: 1 }, b)], ctx: {}, anchor: 'ctr', l: 8, t: 8, r: 8, b: 8 } });
    }
    if (bw) addSp(b.sw, { name: '画像の枠', x: el.x + bw / 2, y: el.y + bw / 2, w: el.w - bw, h: el.h - bw, rot: el.rot, line: lnXml(bw, parseColor(el.border || (b.project && b.project.design && b.project.design.colors.main) || '#000000')) });
  }
  function simplePara(text, size, color, b, o) {
    o = o || {};
    var f = { sz: size, lh: 0, b: !!o.bold, i: false, color: color, font: o.font || pptFont(SA.fontCss(b.project.design.font)), u: false, strike: false, base: 0, hl: null, link: o.link || '', spc: 0 };
    return { runs: text ? [{ text: text, fmt: f }] : [], algn: o.algn || 'ctr', endFmt: f, lnPts: 0, befPts: 0, marL: 0, hang: 0, lvl: 0, bu: null };
  }

  function tableEl(el, box, b) {
    var ts = el.style || {}, sw = b.sw, id = sw.nextId();
    var sum = el.colW.reduce(function (a, c) { return a + c; }, 0) || 1;
    var rh = el.rows.map(function (r, i) { return el.rowH && el.rowH[i] > 0 ? el.rowH[i] : 1; });
    var rsum = rh.reduce(function (a, c) { return a + c; }, 0) || 1;
    var bcol = parseColor(ts.border), bw = ts.borderW || 0, pad = ts.pad == null ? 6 : ts.pad;
    function edge(tag) { return bw > 0 && shown(bcol) ? '<' + tag + ' w="' + E(bw) + '" cap="flat" cmpd="sng" algn="ctr">' + solid(bcol) + '<a:prstDash val="solid"/></' + tag + '>' : '<' + tag + ' w="0"><a:noFill/></' + tag + '>'; }
    var lines = edge('a:lnL') + edge('a:lnR') + edge('a:lnT') + edge('a:lnB');
    var grid = el.colW.map(function (c) { return '<a:gridCol w="' + E(c / sum * el.w) + '"/>'; }).join('');
    var cov = SA.tableCover(el);   // 結合したセル：左上のセルに gridSpan・rowSpan、隠れるセルに hMerge・vMerge
    var rows = el.rows.map(function (row, ri) {
      return '<a:tr h="' + E(rh[ri] / rsum * el.h) + '">' + row.map(function (cell, ci) {
        var a = cov[ri][ci], ar = a ? a[0] : ri, ac = a ? a[1] : ci;
        var td = box && box.querySelector('td[data-r="' + ar + '"][data-c="' + ac + '"]');
        var tdS = td ? cs(td) : null, inner = !a && td && td.querySelector('.sa-cell');
        var ctx = { project: b.project, blankMode: b.blankMode, exact: true, paraSpacing: false, alpha: 1 };
        var paras = inner ? blockParas(inner, ctx) : [simplePara('', ts.size || 22, null, b)];
        var bg = tdS ? parseColor(tdS.backgroundColor) : null;
        var va = tdS ? tdS.verticalAlign : 'middle';
        var sp = cov.span(ri, ci), at = '';
        if (a) at = (ci > ac ? ' hMerge="1"' : '') + (ri > ar ? ' vMerge="1"' : '');
        else at = (sp[0] > 1 ? ' rowSpan="' + sp[0] + '"' : '') + (sp[1] > 1 ? ' gridSpan="' + sp[1] + '"' : '');
        return '<a:tc' + at + '>' + bodyXml('a:txBody', { paras: paras, ctx: ctx }, sw) +
          '<a:tcPr marL="' + E(pad) + '" marR="' + E(pad) + '" marT="' + E(pad) + '" marB="' + E(pad) + '" anchor="' + (va === 'top' ? 't' : va === 'bottom' ? 'b' : 'ctr') + '">' +
          lines + (shown(bg) ? solid(bg) : '<a:noFill/>') + '</a:tcPr></a:tc>';
      }).join('') + '</a:tr>';
    }).join('');
    sw.items.push('<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="' + id + '" name="表 ' + id + '"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>' +
      xfrm('p:xfrm', { x: el.x, y: el.y, w: el.w, h: el.h }) +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="' + (ts.header ? 1 : 0) + '" bandRow="1"><a:tableStyleId>{2D5ABB26-0587-4C30-8999-92F81FD0307C}</a:tableStyleId></a:tblPr>' +
      '<a:tblGrid>' + grid + '</a:tblGrid>' + rows + '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>');
  }

  /* YouTube：サムネイル（読み込めれば）と再生ボタン。クリックすると YouTube が開く */
  function youtubeEl(el, b) {
    var sw = b.sw, url = el.videoId ? 'https://www.youtube.com/watch?v=' + el.videoId + (el.start ? '&t=' + el.start + 's' : '') : '';
    var th = el.videoId && b.images['yt:' + el.videoId];
    addSp(sw, { name: 'YouTube', x: el.x, y: el.y, w: el.w, h: el.h, fill: solid({ hex: '222222', a: 1 }), link: url, descr: url });
    if (th) placeImage(sw, th, el.x, el.y, el.w, el.h, 'cover', 0, { name: 'YouTube', link: url, descr: url });
    var bx = el.x + el.w / 2 - 48, by = el.y + el.h / 2 - 33;
    addSp(sw, { name: '再生ボタン', x: bx, y: by, w: 96, h: 66, geom: 'roundRect', adj: [['adj', 16 / 66 * 100000]], fill: solid({ hex: 'FF0000', a: 0.92 }), link: url });
    addSp(sw, { name: '再生ボタン', x: bx + 51 - 14, y: by + 33 - 13, w: 28, h: 26, rot: 90, geom: 'triangle', fill: solid({ hex: 'FFFFFF', a: 1 }), link: url });
    if (url) {
      addSp(sw, { name: 'YouTubeで開く', x: el.x + el.w / 2 - 100, y: el.y + el.h - 18 - 40, w: 200, h: 40, geom: 'roundRect', adj: [['adj', 50000]], fill: solid({ hex: '000000', a: 0.75 }), link: url,
        text: { paras: [simplePara('YouTubeで開く', 20, { hex: 'FFFFFF', a: 1 }, b)], ctx: {}, anchor: 'ctr', wrap: false, l: 4, t: 2, r: 4, b: 2 } });
    } else {
      addSp(sw, { name: 'YouTube', x: el.x, y: el.y + el.h - 50, w: el.w, h: 40, text: { paras: [simplePara('YouTubeのURLを設定してください', 22, { hex: 'FFFFFF', a: 1 }, b)], ctx: {}, anchor: 'ctr' }, txBox: true });
    }
  }

  // パソコンの中の動画：PowerPointには、場所と名前が分かる黒い四角と再生の印を置く（動画そのものは入れない）
  function videoEl(el, b) {
    var sw = b.sw;
    addSp(sw, { name: '動画', x: el.x, y: el.y, w: el.w, h: el.h, rot: el.rot, fill: solid({ hex: '1F2430', a: 1 }), descr: el.name || el.src || '' });
    var r = Math.min(84, el.w * 0.4, el.h * 0.4), bx = el.x + el.w / 2 - r / 2, by = el.y + el.h / 2 - r / 2;
    addSp(sw, { name: '再生の印', x: bx, y: by, w: r, h: r, geom: 'ellipse', fill: solid({ hex: '000000', a: 0.55 }), line: lnXml(3, { hex: 'FFFFFF', a: 0.9 }) });
    addSp(sw, { name: '再生の印', x: bx + r * 0.36, y: by + r * 0.27, w: r * 0.4, h: r * 0.46, rot: 90, geom: 'triangle', fill: solid({ hex: 'FFFFFF', a: 1 }) });
    addSp(sw, { name: '動画の名前', x: el.x, y: el.y + el.h - 44, w: el.w, h: 36, text: { paras: [simplePara('動画' + (el.name ? '：' + el.name : ''), 20, { hex: 'DFE5EF', a: 1 }, b)], ctx: {}, anchor: 'ctr' }, txBox: true });
  }

  /* ---------- スライド1枚 ---------- */
  function convertSlide(project, idx, ctx, work, b) {
    var sw = new SlideW(b.no);
    var dom = SA.render.slide(project, idx, { mode: 'print-answer', ctx: ctx, assetBase: b.assetBase, liveVideo: false });
    work.innerHTML = '';
    work.appendChild(dom);
    var rr = dom.getBoundingClientRect();
    var bb = ext(b, { sw: sw, dom: dom, root: { left: rr.left, top: rr.top } });
    var frame = dom.querySelector('.sa-frame'), top = dom.querySelector('.sa-frame-top');
    Array.prototype.forEach.call(frame ? frame.children : [], function (c) { frameNode(c, bb); });
    project.slides[idx].elements.forEach(function (el) {
      var box = dom.querySelector('.sa-els > .sa-el[data-id="' + (window.CSS && CSS.escape ? CSS.escape(el.id) : el.id) + '"]');
      try {
        if (el.type === 'text') textEl(el, box, bb);
        else if (el.type === 'shape') shapeEl(el, box, bb);
        else if (el.type === 'image') imageEl(el, box, bb);
        else if (el.type === 'table') tableEl(el, box, bb);
        else if (el.type === 'youtube') youtubeEl(el, bb);
        else if (el.type === 'video') videoEl(el, bb);
      } catch (e) {
        if (window.console) console.warn('PowerPoint出力：要素を変換できませんでした', el, e);
        b.report.failed.push((idx + 1) + '枚目');
      }
    });
    Array.prototype.forEach.call(top ? top.children : [], function (c) { frameNode(c, bb); });
    work.innerHTML = '';
    return sw;
  }

  /* ---------- 画像の読み込み（PowerPointで開ける PNG・JPEG・GIF にそろえる） ---------- */
  function imgInfo(blob) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(blob), img = new Image();
      img.onload = function () { res({ img: img, url: url, w: img.naturalWidth || 0, h: img.naturalHeight || 0 }); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('画像を開けません')); };
      img.src = url;
    });
  }
  function toPng(img, w, hh) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hh));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return new Promise(function (res, rej) { c.toBlob(function (bl) { if (bl) res(bl); else rej(new Error('PNGにできません')); }, 'image/png'); });
  }
  function loadImage(url, hint) {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
    return fetch(url, ctl ? { signal: ctl.signal, cache: 'no-store' } : { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.blob();
    }).then(function (blob) {
      if (timer) clearTimeout(timer);
      if (!blob.size) throw new Error('空のファイル');
      var type = (blob.type || '').toLowerCase();
      if (!type) type = /\.png$/i.test(url) ? 'image/png' : /\.jpe?g$/i.test(url) ? 'image/jpeg' : /\.gif$/i.test(url) ? 'image/gif' : /\.svg$/i.test(url) ? 'image/svg+xml' : /\.webp$/i.test(url) ? 'image/webp' : '';
      return imgInfo(type ? blob.slice(0, blob.size, type) : blob).then(function (info) {
        var keep = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/gif': 'gif' }[type];
        if (keep) { URL.revokeObjectURL(info.url); return { blob: blob, ext: keep, w: info.w, h: info.h }; }
        // WebP・SVG・BMP などは PNG にする（SVG は少し大きめに描いてから）
        var w = info.w || (hint && hint.w * 2) || 800, hh = info.h || (hint && hint.h * 2) || 600, sc = /svg/.test(type) ? Math.max(1, 1600 / Math.max(w, hh)) : 1;
        return toPng(info.img, w * sc, hh * sc).then(function (png) { URL.revokeObjectURL(info.url); return { blob: png, ext: 'png', w: w, h: hh }; });
      });
    }, function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function collectImages(project, visible, base, report) {
    var want = {}, ytIds = {};
    visible.forEach(function (i) {
      project.slides[i].elements.forEach(function (el) {
        if (el.type === 'image' && el.src && !want[el.src]) want[el.src] = { w: el.w, h: el.h };
        if (el.type === 'youtube' && el.videoId) ytIds[el.videoId] = true;
      });
    });
    var images = {}, n = 0;
    function add(key, info) { n++; info.name = 'image' + n + '.' + info.ext; images[key] = info; }
    var jobs = Object.keys(want).map(function (src) {
      return loadImage(SA.render.assetUrl(src, { assetBase: base }), want[src]).then(function (info) { add(src, info); }, function () { report.missing.push(src); });
    });
    // YouTube のサムネイル（ネットにつながっていないときなどは、黒い四角と再生ボタンだけにする）
    Object.keys(ytIds).forEach(function (id) {
      jobs.push(loadImage('https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/hqdefault.jpg').then(function (info) { add('yt:' + id, info); }, function () { /* なくてよい */ }));
    });
    return Promise.all(jobs).then(function () { return images; });
  }

  /* ---------- パッケージ（.pptx の中のファイル） ---------- */
  function relsXml(list) {
    return HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.map(function (r) {
      return '<Relationship Id="' + r.id + '" Type="' + r.type + '" Target="' + esc(r.target) + '"' + (r.external ? ' TargetMode="External"' : '') + '/>';
    }).join('') + '</Relationships>';
  }
  var GRP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  var CLRMAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  function rpDef(sz, mj) { var k = mj ? 'mj' : 'mn'; return '<a:defRPr sz="' + sz + '" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+' + k + '-lt"/><a:ea typeface="+' + k + '-ea"/><a:cs typeface="+' + k + '-cs"/></a:defRPr>'; }
  var PPR = ' defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"';

  function themeXml(font, colors) {
    function c(v, d) { var p = parseColor(v); return '<a:srgbClr val="' + (p ? p.hex : d) + '"/>'; }
    var f = esc(font);
    return HEAD + '<a:theme xmlns:a="' + NS.a + '" name="授業用スライド"><a:themeElements>' +
      '<a:clrScheme name="授業用スライド"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2>' + c(colors.text, '1A1A1A') + '</a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2>' +
      '<a:accent1>' + c(colors.main, '215F9A') + '</a:accent1><a:accent2>' + c(colors.accent, 'E97132') + '</a:accent2><a:accent3>' + c(colors.light, 'A9CCEC') + '</a:accent3>' +
      '<a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6>' +
      '<a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme>' +
      '<a:fontScheme name="授業用スライド"><a:majorFont><a:latin typeface="' + f + '"/><a:ea typeface="' + f + '"/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="' + f + '"/><a:ea typeface="' + f + '"/><a:cs typeface=""/></a:minorFont></a:fontScheme>' +
      '<a:fmtScheme name="Office"><a:fillStyleLst>' + new Array(4).join('<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>') + '</a:fillStyleLst>' +
      '<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>' +
      '<a:effectStyleLst>' + new Array(4).join('<a:effectStyle><a:effectLst/></a:effectStyle>') + '</a:effectStyleLst>' +
      '<a:bgFillStyleLst>' + new Array(4).join('<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>') + '</a:bgFillStyleLst></a:fmtScheme>' +
      '</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';
  }
  var TITLE_PH = '<p:sp><p:nvSpPr><p:cNvPr id="2" name="タイトル プレースホルダー 1"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>' +
    '<p:spPr><a:xfrm><a:off x="457200" y="228600"/><a:ext cx="11277600" cy="914400"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
    '<p:txBody><a:bodyPr vert="horz" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="ja-JP" altLang="en-US"/><a:t>タイトルを入力</a:t></a:r></a:p></p:txBody></p:sp>';
  function masterXml() {
    return HEAD + '<p:sldMaster' + NSDECL + '><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>' + GRP + TITLE_PH + '</p:spTree></p:cSld>' + CLRMAP +
      '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles>' +
      '<p:titleStyle><a:lvl1pPr algn="l"' + PPR + '><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/>' + rpDef(3600, true) + '</a:lvl1pPr></p:titleStyle>' +
      '<p:bodyStyle><a:lvl1pPr marL="0" indent="0" algn="l"' + PPR + '><a:spcBef><a:spcPts val="0"/></a:spcBef><a:buNone/>' + rpDef(2400) + '</a:lvl1pPr></p:bodyStyle>' +
      '<p:otherStyle><a:defPPr><a:defRPr lang="ja-JP"/></a:defPPr><a:lvl1pPr marL="0" algn="l"' + PPR + '>' + rpDef(1800) + '</a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>';
  }
  function layoutXml() {
    return HEAD + '<p:sldLayout' + NSDECL + ' type="titleOnly" preserve="1"><p:cSld name="タイトルのみ"><p:spTree>' + GRP + TITLE_PH + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';
  }
  function slideXml(sw) {
    return HEAD + '<p:sld' + NSDECL + '><p:cSld><p:spTree>' + GRP + sw.items.join('') + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
  }
  function notesMasterXml() {
    return HEAD + '<p:notesMaster' + NSDECL + '><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>' + GRP +
      '<p:sp><p:nvSpPr><p:cNvPr id="2" name="スライド イメージ プレースホルダー 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp>' +
      '<p:sp><p:nvSpPr><p:cNvPr id="3" name="ノート プレースホルダー 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
      '<p:txBody><a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0"/><a:lstStyle/><a:p><a:endParaRPr lang="ja-JP" altLang="en-US"/></a:p></p:txBody></p:sp>' +
      '</p:spTree></p:cSld>' + CLRMAP + '<p:notesStyle><a:lvl1pPr marL="0" algn="l"' + PPR + '>' + rpDef(1200) + '</a:lvl1pPr></p:notesStyle></p:notesMaster>';
  }
  function notesXml(text) {
    var paras = String(text || '').split(/\r\n|\n|\r/).map(function (line) {
      return '<a:p>' + (line ? '<a:r><a:rPr lang="ja-JP" altLang="en-US" dirty="0"/><a:t>' + esc(line) + '</a:t></a:r>' : '') + '<a:endParaRPr lang="ja-JP" altLang="en-US" dirty="0"/></a:p>';
    }).join('');
    return HEAD + '<p:notes' + NSDECL + '><p:cSld><p:spTree>' + GRP +
      '<p:sp><p:nvSpPr><p:cNvPr id="2" name="スライド イメージ プレースホルダー 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>' +
      '<p:sp><p:nvSpPr><p:cNvPr id="3" name="ノート プレースホルダー 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>' +
      '<p:txBody><a:bodyPr/><a:lstStyle/>' + paras + '</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>';
  }
  function isoNow() { return new Date().toISOString().replace(/\.\d+Z$/, 'Z'); }

  function packageZip(project, slides, images) {
    var zip0 = new window.JSZip();
    // フォルダの項目を入れない（OneDrive などで開くときに問題になることがあるため）
    var zip = { file: function (name, data) { zip0.file(name, data, { createFolders: false }); }, generateAsync: function (o) { return zip0.generateAsync(o); } };
    var hasNotes = slides.some(function (s) { return s.notes; });
    var font = pptFont(SA.fontCss(project.design.font));
    var title = [project.meta.course, project.meta.session, project.meta.title].filter(Boolean).join(' ').replace(/\s*\n\s*/g, ' ');
    var ov = [['/ppt/presentation.xml', CT + 'presentationml.presentation.main+xml'], ['/ppt/slideMasters/slideMaster1.xml', CT + 'presentationml.slideMaster+xml'],
      ['/ppt/slideLayouts/slideLayout1.xml', CT + 'presentationml.slideLayout+xml'], ['/ppt/theme/theme1.xml', CT + 'theme+xml'],
      ['/ppt/presProps.xml', CT + 'presentationml.presProps+xml'], ['/ppt/viewProps.xml', CT + 'presentationml.viewProps+xml'], ['/ppt/tableStyles.xml', CT + 'presentationml.tableStyles+xml'],
      ['/docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml'], ['/docProps/app.xml', CT + 'extended-properties+xml']];
    slides.forEach(function (s, i) {
      ov.push(['/ppt/slides/slide' + (i + 1) + '.xml', CT + 'presentationml.slide+xml']);
      if (s.notes) ov.push(['/ppt/notesSlides/notesSlide' + (i + 1) + '.xml', CT + 'presentationml.notesSlide+xml']);
    });
    if (hasNotes) { ov.push(['/ppt/notesMasters/notesMaster1.xml', CT + 'presentationml.notesMaster+xml']); ov.push(['/ppt/theme/theme2.xml', CT + 'theme+xml']); }
    zip.file('[Content_Types].xml', HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>' +
      ov.map(function (o) { return '<Override PartName="' + o[0] + '" ContentType="' + o[1] + '"/>'; }).join('') + '</Types>');
    zip.file('_rels/.rels', relsXml([{ id: 'rId1', type: RT + 'officeDocument', target: 'ppt/presentation.xml' },
      { id: 'rId2', type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', target: 'docProps/core.xml' },
      { id: 'rId3', type: RT + 'extended-properties', target: 'docProps/app.xml' }]));
    zip.file('docProps/core.xml', HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + esc(title) + '</dc:title><dc:creator>ひらぷ</dc:creator><cp:revision>1</cp:revision>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + isoNow() + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + isoNow() + '</dcterms:modified></cp:coreProperties>');
    zip.file('docProps/app.xml', HEAD + '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
      '<Application>Microsoft Office PowerPoint</Application><PresentationFormat>ワイド画面</PresentationFormat><Slides>' + slides.length + '</Slides><Notes>' + slides.filter(function (s) { return s.notes; }).length + '</Notes></Properties>');
    // presentation
    var prels = [{ id: 'rId1', type: RT + 'slideMaster', target: 'slideMasters/slideMaster1.xml' }];
    var sldIds = slides.map(function (s, i) { var id = 'rId' + (i + 2); prels.push({ id: id, type: RT + 'slide', target: 'slides/slide' + (i + 1) + '.xml' }); return '<p:sldId id="' + (256 + i) + '" r:id="' + id + '"/>'; });
    var k = slides.length + 2, nmId = null;
    if (hasNotes) { nmId = 'rId' + k++; prels.push({ id: nmId, type: RT + 'notesMaster', target: 'notesMasters/notesMaster1.xml' }); }
    prels.push({ id: 'rId' + k++, type: RT + 'presProps', target: 'presProps.xml' });
    prels.push({ id: 'rId' + k++, type: RT + 'viewProps', target: 'viewProps.xml' });
    prels.push({ id: 'rId' + k++, type: RT + 'theme', target: 'theme/theme1.xml' });
    prels.push({ id: 'rId' + k++, type: RT + 'tableStyles', target: 'tableStyles.xml' });
    zip.file('ppt/presentation.xml', HEAD + '<p:presentation' + NSDECL + ' saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' +
      (nmId ? '<p:notesMasterIdLst><p:notesMasterId r:id="' + nmId + '"/></p:notesMasterIdLst>' : '') +
      '<p:sldIdLst>' + sldIds.join('') + '</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/>' +
      '<p:defaultTextStyle><a:defPPr><a:defRPr lang="ja-JP"/></a:defPPr></p:defaultTextStyle></p:presentation>');
    zip.file('ppt/_rels/presentation.xml.rels', relsXml(prels));
    zip.file('ppt/presProps.xml', HEAD + '<p:presentationPr' + NSDECL + '/>');
    zip.file('ppt/viewProps.xml', HEAD + '<p:viewPr' + NSDECL + '><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="72008" cy="72008"/></p:viewPr>');
    zip.file('ppt/tableStyles.xml', HEAD + '<a:tblStyleLst xmlns:a="' + NS.a + '" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>');
    zip.file('ppt/theme/theme1.xml', themeXml(font, project.design.colors || {}));
    zip.file('ppt/slideMasters/slideMaster1.xml', masterXml());
    zip.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', relsXml([{ id: 'rId1', type: RT + 'slideLayout', target: '../slideLayouts/slideLayout1.xml' }, { id: 'rId2', type: RT + 'theme', target: '../theme/theme1.xml' }]));
    zip.file('ppt/slideLayouts/slideLayout1.xml', layoutXml());
    zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', relsXml([{ id: 'rId1', type: RT + 'slideMaster', target: '../slideMasters/slideMaster1.xml' }]));
    if (hasNotes) {
      zip.file('ppt/theme/theme2.xml', themeXml(font, project.design.colors || {}));
      zip.file('ppt/notesMasters/notesMaster1.xml', notesMasterXml());
      zip.file('ppt/notesMasters/_rels/notesMaster1.xml.rels', relsXml([{ id: 'rId1', type: RT + 'theme', target: '../theme/theme2.xml' }]));
    }
    slides.forEach(function (s, i) {
      var n = i + 1, rels = s.sw.rels.slice();
      if (s.notes) {
        rels.push({ id: 'rId' + (rels.length + 1), type: RT + 'notesSlide', target: '../notesSlides/notesSlide' + n + '.xml' });
        zip.file('ppt/notesSlides/notesSlide' + n + '.xml', notesXml(s.notes));
        zip.file('ppt/notesSlides/_rels/notesSlide' + n + '.xml.rels', relsXml([{ id: 'rId1', type: RT + 'notesMaster', target: '../notesMasters/notesMaster1.xml' }, { id: 'rId2', type: RT + 'slide', target: '../slides/slide' + n + '.xml' }]));
      }
      zip.file('ppt/slides/slide' + n + '.xml', slideXml(s.sw));
      zip.file('ppt/slides/_rels/slide' + n + '.xml.rels', relsXml(rels));
    });
    Object.keys(images).forEach(function (k2) { zip.file('ppt/media/' + images[k2].name, images[k2].blob); });
    return zip.generateAsync({ type: 'blob', mimeType: CT + 'presentationml.presentation', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }

  /* ---------- 書き出し全体 ----------
     opts: { blankMode：穴埋めを隠す, assetBase, onProgress(済んだ枚数, 全体), report: { missing:[], failed:[] } } */
  X.build = function (project, opts) {
    opts = opts || {};
    var report = opts.report || { missing: [], failed: [] };
    report.missing = report.missing || []; report.failed = report.failed || [];
    SA.render.applyBulletCss(project);
    var ctx = SA.computeContext(project);
    var work = h('div', { class: 'sa-pptx-work', style: { position: 'fixed', left: '-30000px', top: '0', width: SA.W + 'px', height: SA.H + 'px', overflow: 'hidden', pointerEvents: 'none' } });
    var still = h('style', { text: '.sa-pptx-work *,.sa-pptx-work *::before,.sa-pptx-work *::after{animation:none!important;transition:none!important;}' });
    document.body.appendChild(still);
    document.body.appendChild(work);
    function cleanup() { work.remove(); still.remove(); }
    var b = { project: project, blankMode: !!opts.blankMode, assetBase: opts.assetBase || '', bullets: SA.normalizeBullets(project.bullets), report: report };
    var slides = [];
    return (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () {
      return collectImages(project, ctx.visible, b.assetBase, report);
    }).then(function (images) {
      b.images = images;
      // 1枚ずつ（途中で画面を止めないように、少しずつ進める）
      return ctx.visible.reduce(function (pr, idx, k) {
        return pr.then(function () {
          b.no = k + 1;
          var sw = convertSlide(project, idx, ctx, work, b);
          slides.push({ sw: sw, notes: (project.slides[idx].notes || '').trim() ? project.slides[idx].notes : '' });
          if (opts.onProgress) opts.onProgress(k + 1, ctx.visible.length);
          return new Promise(function (r) { setTimeout(r, 0); });
        });
      }, Promise.resolve()).then(function () { return images; });
    }).then(function (images) {
      return packageZip(project, slides, images);
    }).then(function (blob) { cleanup(); return blob; }, function (e) { cleanup(); throw e; });
  };

  /* ---------- 画面 ---------- */
  X.canPick = function () { return typeof window.showSaveFilePicker === 'function'; };
  X.dialog = function () {
    var mode = 'blank';
    var r1 = h('input', { type: 'radio', name: 'pptxm', checked: true });
    var r2 = h('input', { type: 'radio', name: 'pptxm' });
    r1.addEventListener('change', function () { mode = 'blank'; });
    r2.addEventListener('change', function () { mode = 'answer'; });
    var body = h('div', null, [
      h('div', { class: 'row check' }, [h('label', { class: 'c' }, [r1, '穴埋めを「( ① )」の形で隠す'])]),
      h('div', { class: 'row check' }, [h('label', { class: 'c' }, [r2, '穴埋めの答えを表示する'])]),
      h('div', { class: 'note', text: '非表示にしたスライドは出力されません。また、アニメーション、クイズの受付は反映されません。さらに、YouTubeの埋め込みについては、動画へのリンクを貼った画像に入れ替わります。' }),
      X.canPick() ? null : h('div', { class: 'note warn', text: 'このブラウザでは保存先を選べないため、「ダウンロード」フォルダに保存されます。' })
    ]);
    UI.modal('PowerPoint出力', body, [
      { label: 'やめる' },
      { label: '書き出す', primary: true, onClick: function () { X.exportPptx(mode); } }
    ]);
  };

  function download(blob, file) {
    var url = URL.createObjectURL(blob), a = h('a', { href: url, download: file });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  X.exportPptx = function (mode) {
    var E = SA.editor;
    E.saveNow();
    // 書き出しを始めたときの教材を最後まで使う（途中で別の教材を開いても混ざらないように）
    var name = E.name, p = SA.clone(E.p), base = E.assetBase;
    var file = SA.safeName(name) + (mode === 'answer' ? '（穴抜き無）' : '') + '.pptx';
    // 保存の画面は、押した直後に開く（ブラウザの決まりで、あとからは開けない）
    var pick = X.canPick() ? window.showSaveFilePicker({ suggestedName: file, id: 'sa-pptx-export', startIn: 'documents',
      types: [{ description: 'PowerPoint プレゼンテーション', accept: { 'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'] } }] }) : Promise.resolve(null);
    pick.then(function (handle) {
      var msg = h('div', { class: 'modal', style: { padding: '18px 26px', fontSize: '15px' }, text: 'PowerPointの形にしています…' });
      var cover = h('div', { class: 'modal-bg save-cover' }, [msg]);
      document.body.appendChild(cover);
      var report = { missing: [], failed: [] };
      return X.build(p, { blankMode: mode !== 'answer', assetBase: base, report: report, onProgress: function (k, n) { msg.textContent = 'PowerPointの形にしています…（' + k + ' / ' + n + '枚）'; } }).then(function (blob) {
        msg.textContent = '保存しています…';
        if (handle) {
          return handle.createWritable().then(function (w) { return w.write(blob).then(function () { return w.close(); }); }).then(function () { return { picked: true, file: handle.name }; });
        }
        download(blob, file);
        return { picked: false, file: file };
      }).then(function (res) { cover.remove(); done(name, p, res, report); }, function (e) { cover.remove(); throw e; });
    }, function (e) {
      if (e && e.name === 'AbortError') { UI.toast('PowerPoint出力をやめました'); return; }
      throw e;
    }).catch(function (e) { UI.toast('書き出しできませんでした：' + (e && e.message || e), 6000); });
  };

  function done(name, p, res, report) {
    var miss = report.missing || [];
    UI.modal(miss.length ? '「' + name + '」をPowerPointに書き出しました（入っていない画像があります）' : '「' + name + '」をPowerPointに書き出しました', h('div', null, [
      h('div', { class: 'note', style: { color: '#1f2633', fontSize: '13px' }, html: (res.picked ? '保存したファイル：<b>' + SA.esc(res.file) + '</b>（選んだフォルダ）' : '保存したファイル：<b>' + SA.esc(res.file) + '</b>（「ダウンロード」フォルダ）') }),
      miss.length ? h('div', { class: 'note warn', style: { whiteSpace: 'pre-line' }, text: '次の画像は読み込めなかったため、代わりに「画像を読み込めませんでした」という四角を入れています。\n・' + miss.map(function (m) {
        var pages = []; p.slides.forEach(function (s, i) { if (s.elements.some(function (el) { return el.type === 'image' && el.src === m; })) pages.push(i + 1); });
        return m + (pages.length ? '（' + pages.join('・') + '枚目）' : '');
      }).join('\n・') }) : null,
      (report.failed || []).length ? h('div', { class: 'note warn', text: '一部の要素を変換できませんでした：' + report.failed.join('・') }) : null,
      h('div', { class: 'note', text: 'PowerPointで開くと、文字や図形をそのまま直せます。文字の折り返しの位置などが少し変わることがあるので、配る前に一度開いて確かめてください。' })
    ]), [{ label: '閉じる', primary: true }]);
  }
})();
