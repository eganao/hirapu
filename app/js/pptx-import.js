/* ひらぷ：PowerPoint（.pptx）の取り込み
   文字・箇条書き・画像・表・図形を読み込み、穴埋め（①などの番号の入った四角）を穴埋めに変換する */
(function () {
  'use strict';
  var SA = window.SA;
  var NS = {
    a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
    p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
    r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  };

  function parse(xml) { return new DOMParser().parseFromString(xml, 'application/xml'); }
  function kids(el, ns, name) { var out = []; if (!el) return out; for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.namespaceURI === NS[ns] && c.localName === name) out.push(c); return out; }
  function kid(el, ns, name) { return kids(el, ns, name)[0] || null; }
  function desc(el, ns, name) { return el ? Array.prototype.slice.call(el.getElementsByTagNameNS(NS[ns], name)) : []; }
  function attr(el, name) { return el ? el.getAttribute(name) : null; }
  function rattr(el, name) { return el ? el.getAttributeNS(NS.r, name) : null; }
  function resolvePath(base, target) {
    if (target[0] === '/') return target.slice(1);
    var parts = base.split('/'); parts.pop();
    target.split('/').forEach(function (t) { if (t === '..') parts.pop(); else if (t !== '.') parts.push(t); });
    return parts.join('/');
  }
  function relsOf(zip, path) {
    var p = path.split('/'), f = p.pop();
    var rp = p.join('/') + '/_rels/' + f + '.rels';
    var file = zip.file(rp);
    if (!file) return Promise.resolve({});
    return file.async('string').then(function (x) {
      var d = parse(x), map = {};
      Array.prototype.forEach.call(d.getElementsByTagName('Relationship'), function (r) {
        map[r.getAttribute('Id')] = { target: r.getAttribute('TargetMode') === 'External' ? r.getAttribute('Target') : resolvePath(path, r.getAttribute('Target')), type: r.getAttribute('Type') || '', external: r.getAttribute('TargetMode') === 'External' };
      });
      return map;
    });
  }

  /* ---------- 色 ---------- */
  function hexToRgb(hx) { hx = hx.replace('#', ''); return [parseInt(hx.substr(0, 2), 16), parseInt(hx.substr(2, 2), 16), parseInt(hx.substr(4, 2), 16)]; }
  function rgbToHex(c) { return '#' + c.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return ('0' + v.toString(16)).slice(-2); }).join('').toUpperCase(); }
  function rgbToHsl(c) {
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, hh = 0, s = 0;
    if (mx !== mn) { var d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh /= 6; }
    return [hh, s, l];
  }
  function hslToRgb(x) {
    var hh = x[0], s = x[1], l = x[2];
    if (s === 0) return [l * 255, l * 255, l * 255];
    function f(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; }
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    return [f(p, q, hh + 1 / 3) * 255, f(p, q, hh) * 255, f(p, q, hh - 1 / 3) * 255];
  }
  function colorOf(el, theme) {
    // el は solidFill などの中身（srgbClr / schemeClr / sysClr）を持つ要素
    if (!el) return null;
    var c = kid(el, 'a', 'srgbClr') || kid(el, 'a', 'schemeClr') || kid(el, 'a', 'sysClr') || kid(el, 'a', 'prstClr');
    if (!c) return null;
    var rgb;
    if (c.localName === 'srgbClr') rgb = hexToRgb(attr(c, 'val'));
    else if (c.localName === 'sysClr') rgb = hexToRgb(attr(c, 'lastClr') || '000000');
    else if (c.localName === 'prstClr') rgb = hexToRgb({ black: '000000', white: 'FFFFFF', red: 'FF0000', blue: '0000FF', green: '008000', yellow: 'FFFF00' }[attr(c, 'val')] || '000000');
    else {
      var v = attr(c, 'val');
      v = { tx1: 'dk1', bg1: 'lt1', tx2: 'dk2', bg2: 'lt2' }[v] || v;
      rgb = hexToRgb(theme[v] || '000000');
    }
    var lumMod = kid(c, 'a', 'lumMod'), lumOff = kid(c, 'a', 'lumOff'), shade = kid(c, 'a', 'shade'), tint = kid(c, 'a', 'tint');
    if (lumMod || lumOff) {
      var hsl = rgbToHsl(rgb);
      hsl[2] = hsl[2] * (lumMod ? +attr(lumMod, 'val') / 100000 : 1) + (lumOff ? +attr(lumOff, 'val') / 100000 : 0);
      hsl[2] = Math.max(0, Math.min(1, hsl[2]));
      rgb = hslToRgb(hsl);
    }
    if (shade) { var sv = +attr(shade, 'val') / 100000; rgb = rgb.map(function (x) { return x * sv; }); }
    if (tint) { var tv = +attr(tint, 'val') / 100000; rgb = rgb.map(function (x) { return x + (255 - x) * (1 - tv); }); }
    return rgbToHex(rgb);
  }

  /* ---------- 本体 ---------- */
  var Imp = SA.pptxImport = {};

  Imp.fromFile = function (file) {
    return JSZip.loadAsync(file).then(function (zip) { return Imp.fromZip(zip); });
  };

  Imp.fromZip = function (zip) {
    var ctx = { zip: zip, theme: {}, assets: [], assetByTarget: {}, layoutCache: {}, notes: [] };
    var presPath = 'ppt/presentation.xml';
    return zip.file(presPath).async('string').then(function (x) {
      var pres = parse(x);
      var sz = desc(pres, 'p', 'sldSz')[0];
      ctx.cx = +attr(sz, 'cx') || 12192000; ctx.cy = +attr(sz, 'cy') || 6858000;
      ctx.k = SA.W / ctx.cx; // EMU → px
      ctx.ptPx = SA.W / (ctx.cx / 12700); // pt → px
      ctx.slideIds = desc(pres, 'p', 'sldId').map(function (s) { return rattr(s, 'id'); });
      return relsOf(zip, presPath);
    }).then(function (rels) {
      ctx.slidePaths = ctx.slideIds.map(function (id) { return rels[id] && rels[id].target; }).filter(Boolean);
      var themeRel = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (r) { return /theme$/.test(r.type); })[0];
      var themePath = themeRel ? themeRel.target : 'ppt/theme/theme1.xml';
      var tf = zip.file(themePath);
      return tf ? tf.async('string') : '';
    }).then(function (tx) {
      if (tx) {
        var t = parse(tx), cs = desc(t, 'a', 'clrScheme')[0];
        if (cs) for (var c = cs.firstElementChild; c; c = c.nextElementSibling) {
          var v = c.firstElementChild;
          if (!v) continue;
          ctx.theme[c.localName] = v.localName === 'sysClr' ? attr(v, 'lastClr') : attr(v, 'val');
        }
      }
      var chain = Promise.resolve(), slides = [];
      ctx.slidePaths.forEach(function (path, i) {
        chain = chain.then(function () { return readSlide(ctx, path, i); }).then(function (s) { if (s) slides.push(s); });
      });
      return chain.then(function () { return build(ctx, slides); });
    });
  };

  function readSlide(ctx, path, index) {
    var zip = ctx.zip, doc, rels;
    return zip.file(path).async('string').then(function (x) {
      doc = parse(x);
      return relsOf(zip, path);
    }).then(function (r) {
      rels = r;
      var layoutRel = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (r2) { return /slideLayout$/.test(r2.type); })[0];
      return layoutRel ? loadLayout(ctx, layoutRel.target) : null;
    }).then(function (layout) {
      var notesRel = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (r2) { return /notesSlide$/.test(r2.type); })[0];
      var notesP = notesRel && zip.file(notesRel.target) ? zip.file(notesRel.target).async('string').then(function (nx) {
        var nd = parse(nx), out = [];
        desc(nd, 'p', 'sp').forEach(function (sp) {
          var ph = desc(sp, 'p', 'ph')[0];
          if (!ph || attr(ph, 'type') !== 'body') return;
          desc(sp, 'a', 'p').forEach(function (p) { out.push(desc(p, 'a', 't').map(function (t) { return t.textContent; }).join('')); });
        });
        return out.join('\n').trim();
      }) : Promise.resolve('');
      return notesP.then(function (notes) {
        var root = desc(doc, 'p', 'sld')[0];
        var s = { index: index, hidden: attr(root, 'show') === '0', layout: layout, rels: rels, notes: notes, items: [] };
        var tree = desc(doc, 'p', 'spTree')[0];
        var jobs = [];
        walk(ctx, s, tree, identity(), jobs);
        return Promise.all(jobs).then(function () { return s; });
      });
    });
  }

  function loadLayout(ctx, path) {
    if (ctx.layoutCache[path]) return ctx.layoutCache[path];
    var zip = ctx.zip, lay = { path: path, type: '', name: '', ph: {}, masterPh: {} };
    var p = zip.file(path).async('string').then(function (x) {
      var d = parse(x);
      var root = desc(d, 'p', 'sldLayout')[0];
      lay.type = attr(root, 'type') || '';
      var csld = desc(d, 'p', 'cSld')[0];
      lay.name = attr(csld, 'name') || '';
      collectPh(d, lay.ph);
      return relsOf(zip, path);
    }).then(function (rels) {
      var m = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (r) { return /slideMaster$/.test(r.type); })[0];
      if (!m) return lay;
      return zip.file(m.target).async('string').then(function (x) { collectPh(parse(x), lay.masterPh); return lay; });
    });
    ctx.layoutCache[path] = p;
    return p;
  }
  function collectPh(d, into) {
    desc(d, 'p', 'sp').forEach(function (sp) {
      var ph = desc(sp, 'p', 'ph')[0];
      if (!ph) return;
      var xf = desc(sp, 'a', 'xfrm')[0];
      var off = kid(xf, 'a', 'off'), ext = kid(xf, 'a', 'ext');
      if (!off || !ext) return;
      var info = { x: +attr(off, 'x'), y: +attr(off, 'y'), w: +attr(ext, 'cx'), h: +attr(ext, 'cy') };
      var type = attr(ph, 'type') || 'body', idx = attr(ph, 'idx');
      if (idx != null) into['idx:' + idx] = info;
      if (!into['type:' + type]) into['type:' + type] = info;
    });
  }

  function identity() { return { ox: 0, oy: 0, sx: 1, sy: 1, cx: 0, cy: 0 }; }
  function xfrmOf(el) {
    var x = kid(kid(el, 'p', 'spPr') || kid(el, 'p', 'grpSpPr') || el, 'a', 'xfrm') || kid(el, 'p', 'xfrm');
    if (!x) return null;
    var off = kid(x, 'a', 'off'), ext = kid(x, 'a', 'ext');
    if (!off || !ext) return null;
    return { x: +attr(off, 'x'), y: +attr(off, 'y'), w: +attr(ext, 'cx'), h: +attr(ext, 'cy'), chOff: kid(x, 'a', 'chOff'), chExt: kid(x, 'a', 'chExt'), flipH: attr(x, 'flipH') === '1', flipV: attr(x, 'flipV') === '1', rot: +(attr(x, 'rot') || 0) };
  }
  function apply(t, r) {
    // グループの中の座標をスライドの座標に直す
    return { x: t.ox + (r.x - t.cx) * t.sx, y: t.oy + (r.y - t.cy) * t.sy, w: r.w * t.sx, h: r.h * t.sy };
  }

  function phInfo(el) {
    var ph = desc(kid(el, 'p', 'nvSpPr') || el, 'p', 'ph')[0];
    if (!ph) return null;
    return { type: attr(ph, 'type') || 'body', idx: attr(ph, 'idx') };
  }

  function walk(ctx, s, tree, t, jobs) {
    for (var el = tree.firstElementChild; el; el = el.nextElementSibling) {
      var name = el.localName;
      if (name === 'grpSp') {
        var gx = xfrmOf(el);
        var nt = t;
        if (gx && gx.chOff && gx.chExt) {
          var chw = +attr(gx.chExt, 'cx') || 1, chh = +attr(gx.chExt, 'cy') || 1;
          var outer = apply(t, gx);
          nt = { ox: outer.x, oy: outer.y, sx: outer.w / chw, sy: outer.h / chh, cx: +attr(gx.chOff, 'x'), cy: +attr(gx.chOff, 'y') };
        }
        var before = s.items.length;
        walk(ctx, s, el, nt, jobs);
        // 中表紙の「1．前回の振り返り」のようなグループ
        s.items.slice(before).forEach(function (it) { it.inGroup = true; });
      } else if (name === 'sp' || name === 'cxnSp') {
        readShape(ctx, s, el, t, name === 'cxnSp');
      } else if (name === 'pic') {
        readPic(ctx, s, el, t, jobs);
      } else if (name === 'graphicFrame') {
        readFrame(ctx, s, el, t);
      } else if (name === 'AlternateContent') {
        var ch = el.firstElementChild;
        var fb = null;
        for (var c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === 'Fallback') fb = c;
        if (fb) walk(ctx, s, fb, t, jobs); else if (ch) walk(ctx, s, ch, t, jobs);
      }
    }
  }

  function geomOf(ctx, s, el, t) {
    var x = xfrmOf(el);
    var ph = phInfo(el);
    if (!x && ph && s.layout) {
      var L = s.layout;
      x = (ph.idx != null && L.ph['idx:' + ph.idx]) || L.ph['type:' + ph.type] || (ph.idx != null && L.masterPh['idx:' + ph.idx]) || L.masterPh['type:' + ph.type] || null;
    }
    if (!x) return null;
    var r = apply(t, x);
    return { x: r.x * ctx.k, y: r.y * ctx.k, w: r.w * ctx.k, h: r.h * ctx.k, flipH: x.flipH, flipV: x.flipV, rot: x.rot };
  }

  function readShape(ctx, s, el, t, isConn) {
    var g = geomOf(ctx, s, el, t);
    if (!g) return;
    var ph = phInfo(el);
    var spPr = kid(el, 'p', 'spPr');
    var geom = desc(spPr, 'a', 'prstGeom')[0];
    var prst = geom ? attr(geom, 'prst') : (isConn ? 'line' : 'rect');
    var fillEl = kid(spPr, 'a', 'solidFill'), noFill = kid(spPr, 'a', 'noFill');
    var ln = kid(spPr, 'a', 'ln');
    var lnFill = ln ? kid(ln, 'a', 'solidFill') : null, lnNo = ln ? kid(ln, 'a', 'noFill') : null;
    var style = kid(el, 'p', 'style');
    var fill = fillEl ? colorOf(fillEl, ctx.theme) : (noFill ? null : (style && kid(style, 'a', 'fillRef') && attr(kid(style, 'a', 'fillRef'), 'idx') !== '0' ? colorOf(kid(style, 'a', 'fillRef'), ctx.theme) : null));
    var stroke = lnFill ? colorOf(lnFill, ctx.theme) : (lnNo ? null : (style && kid(style, 'a', 'lnRef') && attr(kid(style, 'a', 'lnRef'), 'idx') !== '0' ? colorOf(kid(style, 'a', 'lnRef'), ctx.theme) : null));
    var strokeW = ln && attr(ln, 'w') ? +attr(ln, 'w') / 12700 * ctx.ptPx : (stroke ? 1.5 : 0);
    var txBody = kid(el, 'p', 'txBody');
    var paras = txBody ? readParas(ctx, txBody, ph, kid(kid(el, 'p', 'nvSpPr'), 'p', 'cNvSpPr')) : [];
    var text = paras.map(function (p) { return p.runs.map(function (r) { return r.text; }).join(''); }).join('\n');
    var bodyPr = txBody ? kid(txBody, 'a', 'bodyPr') : null;
    var autofit = bodyPr ? kid(bodyPr, 'a', 'normAutofit') : null;
    var noWrap = bodyPr && attr(bodyPr, 'wrap') === 'none';
    s.items.push({
      kind: 'shape', ph: ph, prst: prst, g: g, fill: fill, stroke: stroke, strokeW: strokeW, paras: paras, text: text,
      anchor: bodyPr ? attr(bodyPr, 'anchor') : null, fontScale: autofit && attr(autofit, 'fontScale') ? +attr(autofit, 'fontScale') / 100000 : 1,
      lnRed: autofit && attr(autofit, 'lnSpcReduction') ? +attr(autofit, 'lnSpcReduction') / 100000 : 0, noWrap: noWrap,
      isTextBox: !!desc(kid(el, 'p', 'nvSpPr'), 'p', 'cNvSpPr').filter(function (c) { return attr(c, 'txBox') === '1'; }).length,
      isConn: isConn, name: attr(desc(el, 'p', 'cNvPr')[0], 'name') || '',
      headArrow: !!(ln && kid(ln, 'a', 'headEnd') && (attr(kid(ln, 'a', 'headEnd'), 'type') || 'none') !== 'none'),
      tailArrow: !!(ln && kid(ln, 'a', 'tailEnd') && (attr(kid(ln, 'a', 'tailEnd'), 'type') || 'none') !== 'none')
    });
  }

  function readParas(ctx, txBody, ph, cNv) {
    var out = [];
    var bodyLike = ph && (ph.type === 'body' || ph.type === 'obj' || (ph.type === 'body' && ph.idx));
    kids(txBody, 'a', 'p').forEach(function (p) {
      var pPr = kid(p, 'a', 'pPr');
      var lvl = pPr && attr(pPr, 'lvl') ? +attr(pPr, 'lvl') : 0;
      var bullet = bodyLike;
      if (pPr && kid(pPr, 'a', 'buNone')) bullet = false;
      if (pPr && (kid(pPr, 'a', 'buChar') || kid(pPr, 'a', 'buAutoNum'))) bullet = true;
      var algn = pPr ? attr(pPr, 'algn') : null;
      var runs = [];
      for (var c = p.firstElementChild; c; c = c.nextElementSibling) {
        if (c.localName === 'r' || c.localName === 'fld') {
          var rPr = kid(c, 'a', 'rPr'), tEl = kid(c, 'a', 't');
          var txt = tEl ? tEl.textContent : '';
          if (!txt) continue;
          var fillEl = rPr ? kid(rPr, 'a', 'solidFill') : null;
          var hl = rPr ? kid(rPr, 'a', 'highlight') : null;
          runs.push({
            text: txt,
            b: rPr && attr(rPr, 'b') === '1', i: rPr && attr(rPr, 'i') === '1',
            u: rPr && attr(rPr, 'u') && attr(rPr, 'u') !== 'none',
            sz: rPr && attr(rPr, 'sz') ? +attr(rPr, 'sz') / 100 * ctx.ptPx : null,
            color: fillEl ? colorOf(fillEl, ctx.theme) : null,
            hl: hl ? colorOf(hl, ctx.theme) : null
          });
        } else if (c.localName === 'br') runs.push({ br: true, text: '\n' });
      }
      out.push({ lvl: lvl, bullet: bullet, algn: algn, runs: runs });
    });
    return out;
  }

  function readPic(ctx, s, el, t, jobs) {
    var g = geomOf(ctx, s, el, t);
    if (!g) return;
    var blip = desc(el, 'a', 'blip')[0];
    var rid = blip ? rattr(blip, 'embed') : null;
    var rel = rid ? s.rels[rid] : null;
    if (!rel || rel.external) return;
    var item = { kind: 'image', g: g, src: null };
    s.items.push(item);
    if (ctx.assetByTarget[rel.target]) { item.src = ctx.assetByTarget[rel.target]; return; }
    var f = ctx.zip.file(rel.target);
    if (!f) return;
    var ext = (rel.target.split('.').pop() || 'png').toLowerCase();
    if (ext === 'emf' || ext === 'wmf') { item.unsupported = true; return; }
    var fname = 'pptx-' + rel.target.split('/').pop().replace(/[^A-Za-z0-9._-]/g, '_');
    var src = 'assets/' + fname;
    ctx.assetByTarget[rel.target] = src;
    item.src = src;
    jobs.push(f.async('blob').then(function (b) {
      var type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', bmp: 'image/bmp', webp: 'image/webp' }[ext] || 'application/octet-stream';
      ctx.assets.push({ file: fname, blob: new Blob([b], { type: type }) });
    }));
  }

  function readFrame(ctx, s, el, t) {
    var tbl = desc(el, 'a', 'tbl')[0];
    if (!tbl) return;
    var g = geomOf(ctx, s, el, t);
    if (!g) return;
    var cols = desc(kid(tbl, 'a', 'tblGrid'), 'a', 'gridCol').map(function (c) { return +attr(c, 'w') || 1; });
    var tblPr = kid(tbl, 'a', 'tblPr');
    var rows = kids(tbl, 'a', 'tr').map(function (tr) {
      return kids(tr, 'a', 'tc').map(function (tc) {
        var tcPr = kid(tc, 'a', 'tcPr');
        var fillEl = tcPr ? kid(tcPr, 'a', 'solidFill') : null;
        var paras = readParas(ctx, kid(tc, 'a', 'txBody'), null, null);
        return { paras: paras, bg: fillEl ? colorOf(fillEl, ctx.theme) : null, merged: attr(tc, 'hMerge') === '1' || attr(tc, 'vMerge') === '1', cs: +attr(tc, 'gridSpan') || 1, rs: +attr(tc, 'rowSpan') || 1 };
      });
    });
    var heights = kids(tbl, 'a', 'tr').map(function (tr) { return +attr(tr, 'h') || 0; });
    var totalH = heights.reduce(function (a, b) { return a + b; }, 0) * ctx.k;
    s.items.push({ kind: 'table', g: { x: g.x, y: g.y, w: g.w, h: Math.max(g.h, totalH) }, cols: cols, rows: rows, header: tblPr && attr(tblPr, 'firstRow') === '1', band: tblPr && attr(tblPr, 'bandRow') === '1' });
  }

  /* ---------- 取り込んだ内容をスライドに組み立てる ---------- */
  function runsHtml(runs, dropSize, blankRuns) {
    return runs.map(function (r) {
      if (r.br) return '<br>';
      var st = [];
      if (r.sz && !(dropSize && dropSize(r.sz))) st.push('font-size:' + Math.round(r.sz) + 'px');
      if (r.color && !r.isBlank) st.push('color:' + r.color);
      if (r.b && !r.isBlank) st.push('font-weight:bold');
      if (r.i) st.push('font-style:italic');
      if (r.u && !r.isBlank) st.push('text-decoration:underline');
      if (r.hl) st.push('background-color:' + r.hl);
      var inner = SA.esc(r.text);
      var html = st.length ? '<span style="' + st.join(';') + '">' + inner + '</span>' : inner;
      if (r.isBlank) html = '<span class="sa-blank" data-bid="' + r.bid + '"' + (r.link ? ' data-link="' + r.link + '"' : '') + '>' + html + '</span>';
      if (r.candId) html = '<span data-cand="' + r.candId + '">' + html + '</span>';
      return html;
    }).join('');
  }
  /* 隣り合う同じ書式の文字をまとめる（穴埋めの語句が分かれていることがあるため） */
  function mergeRuns(runs) {
    var out = [];
    runs.forEach(function (r) {
      var last = out[out.length - 1];
      if (last && !r.br && !last.br && last.b === r.b && last.color === r.color && last.u === r.u && last.i === r.i && last.sz === r.sz && last.hl === r.hl) last.text += r.text;
      else out.push(Object.assign({}, r));
    });
    return out;
  }

  /* 表の中身が「1．〇〇」「2．□□」のような目次かどうか */
  function isTocTable(it) {
    var cells = [];
    it.rows.forEach(function (r) { r.forEach(function (c) { var t = c.paras.map(function (p) { return p.runs.map(function (x) { return x.text; }).join(''); }).join('').trim(); if (t) cells.push(t); }); });
    if (!cells.length) return false;
    var hit = cells.filter(function (t) { return /^[0-9０-９]+\s*[．.]/.test(t); }).length;
    return hit >= Math.max(2, cells.length * 0.6);
  }
  function digits(s) { return parseInt(String(s).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }), 10); }

  function build(ctx, rawSlides) {
    // 目次が上にあるスライドか、右にあるスライドかを見分けて、近いデザインを選ぶ
    var topToc = rawSlides.some(function (rs) { return rs.items.some(function (it) { return it.kind === 'table' && it.g.y < SA.H * 0.1 && it.g.w > SA.W * 0.8 && it.g.h < 90 && isTocTable(it); }); });
    var design = topToc ? SA.defaultDesigns()[0] : SA.defaultDesigns()[1];
    var project = SA.newProject({ design: design, bullets: topToc ? SA.defaultBullets()[0] : SA.defaultBullets()[1] });
    project.slides = [];
    var bullets = SA.normalizeBullets(project.bullets);
    var sideX = topToc ? Infinity : SA.W * 0.745;
    var notes = [], totalBlanks = 0, reviewPages = [], unsupported = 0, firstSecNo = null;

    rawSlides.forEach(function (rs, si) {
      var items = rs.items.filter(function (it) {
        if (it.ph && (it.ph.type === 'sldNum' || it.ph.type === 'dt' || it.ph.type === 'ftr')) return false;
        // 右側の列（授業名・目次）は自動で描くので読み込まない
        if (it.g.x >= sideX) return false;
        if (it.kind === 'image' && it.unsupported) { unsupported++; return false; }
        // 目次の表は自動で描くので読み込まない
        if (it.kind === 'table' && isTocTable(it)) return false;
        return true;
      });
      var layoutType = rs.layout ? rs.layout.type : '';
      var title = items.filter(function (it) { return it.ph && (it.ph.type === 'title' || it.ph.type === 'ctrTitle'); })[0];
      var type = 'body';
      var slide = SA.newSlide('body', project, { empty: true });
      slide.hidden = rs.hidden;
      slide.notes = rs.notes || '';
      if (layoutType === 'title' || (title && title.ph.type === 'ctrTitle')) type = 'cover';
      else {
        var secItem = items.filter(function (it) { return it.kind === 'shape' && it.inGroup && /^[\s]*[0-9０-９]+\s*[．.、]/.test(it.text) && it.text.length < 40; })[0];
        if (!secItem && (!title || !title.text.trim())) {
          var big = items.filter(function (it) { return it.kind === 'shape' && /^[\s]*[0-9０-９]+\s*[．.]/.test(it.text) && it.text.length < 40; })[0];
          if (big) secItem = big;
        }
        if (secItem) {
          type = 'section';
          slide.sectionTitle = secItem.text.replace(/^[\s]*[0-9０-９]+\s*[．.、]\s*/, '').trim();
          if (firstSecNo == null) { var mm = secItem.text.match(/^[\s]*([0-9０-９]+)/); if (mm) firstSecNo = digits(mm[1]); }
          items = items.filter(function (it) { return it !== secItem && !(it.inGroup && it.kind === 'shape' && !it.text.trim()); });
        }
      }
      slide.type = type;
      // 表紙と中表紙の飾り（文字のない四角や線）は、デザインの側で描くので読み込まない
      if (type === 'cover' || type === 'section') {
        items = items.filter(function (it) { return !(it.kind === 'shape' && !it.text.replace(/\s/g, '') && (it.isConn || it.prst === 'line' || it.prst === 'rect' || it.prst === 'straightConnector1')); });
      }
      if (type === 'cover') {
        var lines = [];
        (title ? title.paras : []).forEach(function (p) {
          p.runs.map(function (r) { return r.text; }).join('').split('\n').forEach(function (l) { if (l.trim()) lines.push(l.trim()); });
        });
        var sub = items.filter(function (it) { return it.ph && it.ph.type === 'subTitle'; })[0];
        if (sub) sub.paras.forEach(function (p) { var l = p.runs.map(function (r) { return r.text; }).join('').trim(); if (l) lines.push(l); });
        if (!project.meta.course && lines.length) {
          var si2 = -1;
          lines.forEach(function (l, k) { if (si2 < 0 && /^第\s*[0-9０-９]+\s*回$/.test(l.replace(/\s/g, ''))) si2 = k; });
          if (si2 >= 0) {
            project.meta.course = lines.slice(0, si2).join('').replace(/\s+/g, '');
            project.meta.session = lines[si2].replace(/\s+/g, '');
            project.meta.title = lines[si2 + 1] || '';
            project.meta.subtitle = lines.slice(si2 + 2).join('\n');
          } else {
            project.meta.course = lines[0] || '';
            project.meta.title = lines[1] || '';
            project.meta.subtitle = lines.slice(2).join('\n');
          }
        }
        items = items.filter(function (it) { return it !== title && it !== sub; });
      } else if (type === 'body' && title) {
        slide.heading = title.text.replace(/\n/g, ' ').trim();
        items = items.filter(function (it) { return it !== title; });
      }

      // 穴埋め：番号（①など）だけが入った四角
      var boxes = items.filter(function (it) { return it.kind === 'shape' && it.text && /^[\s]*([①-⑳㉑-㉟㊱-㊿]|\(\d+\))[\s]*$/.test(it.text) && (it.prst === 'rect' || it.prst === 'roundRect'); });
      items = items.filter(function (it) { return boxes.indexOf(it) < 0; });
      boxes.forEach(function (b) { b.n = SA.parseCircled(b.text.trim()); b.numColor = (b.paras[0] && b.paras[0].runs[0] && b.paras[0].runs[0].color) || b.stroke; });
      boxes.sort(function (a, b) { return Math.abs(a.g.y - b.g.y) > 12 ? a.g.y - b.g.y : a.g.x - b.g.x; });

      // 文字の中の「穴埋めの候補」（番号と同じ色の太字など）
      var textItems = SA.readingOrder(items.filter(function (it) { return (it.kind === 'shape' && it.paras.length) || it.kind === 'table'; }).map(function (it) { return Object.assign(it, { x: it.g.x, y: it.g.y }); }));
      textItems.forEach(function (it) {
        if (it.kind === 'shape') it.paras.forEach(function (p) { p.runs = mergeRuns(p.runs); });
        else it.rows.forEach(function (r) { r.forEach(function (c) { c.paras.forEach(function (p) { p.runs = mergeRuns(p.runs); }); }); });
      });
      // 穴埋めの候補：書式の付いた語句（色・太字・下線）。なければすべての語句
      var allRuns = [], fmtRuns = [];
      textItems.forEach(function (it) {
        var paraLists = it.kind === 'shape' ? [it.paras] : it.rows.reduce(function (a, r) { return a.concat(r.map(function (c) { return c.paras; })); }, []);
        paraLists.forEach(function (ps) { ps.forEach(function (p) { p.runs.forEach(function (r) {
          if (r.br || !r.text.trim()) return;
          allRuns.push(r);
          if ((r.color && (r.b || r.u)) || (r.b && r.u)) fmtRuns.push(r);
        }); }); });
      });
      var cands = boxes.length ? allRuns : [];
      cands.forEach(function (r, k) { r.candId = 'c' + k; });

      function convert() {
        slide.elements = [];
        // 要素に変換
        items.forEach(function (it) {
          var g = it.g;
          var base = { x: Math.round(g.x), y: Math.round(g.y), w: Math.max(10, Math.round(g.w)), h: Math.max(10, Math.round(g.h)) };
        if (g.rot) { var deg = Math.round(g.rot / 60000) % 360; if (deg > 180) deg -= 360; base.rot = deg; }
          if (it.kind === 'image') {
            if (!it.src) return;
            slide.elements.push(SA.newElement('image', Object.assign(base, { src: it.src, fit: 'fill' })));
          } else if (it.kind === 'table') {
            var cells = it.rows.map(function (r) { return r.map(function (c) {
              var o = { html: c.merged ? '' : c.paras.map(function (p) { return runsHtml(p.runs, null); }).join('<br>'), bg: c.bg || '' };
              if (!c.merged && c.cs > 1) o.cs = c.cs;   // 結合したセル
              if (!c.merged && c.rs > 1) o.rs = c.rs;
              return o;
            }); });
            var el = SA.newElement('table', Object.assign(base, { cells: cells, colW: it.cols }));
            SA.tableCover(el, true);
            var sizes = [];
            it.rows.forEach(function (r) { r.forEach(function (c) { c.paras.forEach(function (p) { p.runs.forEach(function (x) { if (x.sz) sizes.push(Math.round(x.sz)); }); }); }); });
            var common = mode(sizes);
            if (common) { el.style.size = common; el.rows.forEach(function (r) { r.forEach(function (c) { c.html = c.html.replace(new RegExp('font-size:' + common + 'px;?', 'g'), ''); }); }); }
            el.style.header = !!it.header;
            el.style.headerBg = design.colors.main;
            el.style.bandBg = '#DAE3F3'; el.style.bg = '#EEF2F9';
            el.rows.forEach(function (r) { r.forEach(function (c) { c.html = c.html.replace(/ style=""/g, ''); }); });
            slide.elements.push(el);
          } else if (it.kind === 'shape') {
            var hasText = it.text.replace(/\s/g, '').length > 0;
          if (it.isConn || it.prst === 'line' || it.prst === 'straightConnector1') {
            // 線・矢印：枠の対角を始点・終点にする（反転と回転も反映）
            var p1 = { x: g.x, y: g.y }, p2 = { x: g.x + g.w, y: g.y + g.h };
            if (g.flipH) { var tx = p1.x; p1.x = p2.x; p2.x = tx; }
            if (g.flipV) { var ty = p1.y; p1.y = p2.y; p2.y = ty; }
            if (g.rot) {
              var th = g.rot / 60000 * Math.PI / 180, cx = g.x + g.w / 2, cy = g.y + g.h / 2;
              [p1, p2].forEach(function (pt) { var dx = pt.x - cx, dy = pt.y - cy; pt.x = cx + dx * Math.cos(th) - dy * Math.sin(th); pt.y = cy + dx * Math.sin(th) + dy * Math.cos(th); });
            }
            if (it.headArrow && !it.tailArrow) { var tp = p1; p1 = p2; p2 = tp; }
            var lnEl = SA.newElement('shape', { shape: (it.headArrow || it.tailArrow) ? 'arrow' : 'line' });
            lnEl.style.stroke = it.stroke || '#000000';
            lnEl.style.strokeW = Math.max(1, Math.round(it.strokeW || 2));
            SA.normalizeLine(lnEl, p1, p2);
            slide.elements.push(lnEl);
            return;
          }
            var isPlainText = (it.ph || it.isTextBox || (!it.fill && !it.stroke)) && !it.isConn;
            if (isPlainText && !hasText) return;
            var sizes2 = [];
            it.paras.forEach(function (p) { p.runs.forEach(function (x) { if (x.sz) sizes2.push(Math.round(x.sz)); }); });
            var isBody = it.ph && (it.ph.type === 'body' || it.ph.type === 'obj');
            var htmlParas, style = {};
            if (isBody) {
              // 箇条書き：レベル1の大きさに合わせて全体の倍率を決める
              var l1 = mode(it.paras.filter(function (p) { return p.bullet && p.lvl === 0; }).reduce(function (a, p) { return a.concat(p.runs.filter(function (x) { return x.sz; }).map(function (x) { return Math.round(x.sz); })); }, []));
              var scale = l1 ? l1 / bullets.levels[1].size : (it.fontScale || 1);
              scale = Math.round(scale * it.fontScale * 100) / 100;
              style.scale = Math.round(scale * 100);
              htmlParas = it.paras.map(function (p) {
                var lv = p.bullet ? Math.min(5, p.lvl + 1) : 0;
                var expect = lv ? bullets.levels[lv].size * scale : null;
                var drop = function (sz) { return expect ? Math.abs(sz - expect) <= 2.5 : false; };
                return '<p class="lv' + lv + '"' + (p.algn === 'ctr' ? ' style="text-align:center"' : p.algn === 'r' ? ' style="text-align:right"' : '') + '>' + (runsHtml(p.runs, drop) || '<br>') + '</p>';
              });
              var plainSz = mode(it.paras.filter(function (p) { return !p.bullet; }).reduce(function (a, p) { return a.concat(p.runs.filter(function (x) { return x.sz; }).map(function (x) { return Math.round(x.sz); })); }, []));
              if (plainSz) style.size = Math.round(plainSz / scale);
            } else {
              var common2 = mode(sizes2) || 24;
              style.size = Math.round(common2 * (it.fontScale || 1));
              htmlParas = it.paras.map(function (p) {
                var lv = p.bullet ? Math.min(5, p.lvl + 1) : 0;
                return '<p class="lv' + lv + '"' + (p.algn === 'ctr' ? ' style="text-align:center"' : p.algn === 'r' ? ' style="text-align:right"' : '') + '>' + (runsHtml(p.runs, function (sz) { return Math.abs(sz - common2) <= 1; }) || '<br>') + '</p>';
              });
            }
            style.valign = it.anchor === 'ctr' ? 'middle' : it.anchor === 'b' ? 'bottom' : 'top';
            if (it.lnRed) style.lineHeight = Math.round(1.45 * (1 - it.lnRed) * 100) / 100;
            if (it.noWrap) style.nowrap = true;
            if (!isBody) style.pad = 4;
            if (isPlainText) {
              if (it.fill) style.bg = it.fill;
              if (it.stroke && it.strokeW) { style.border = it.stroke; style.borderW = Math.max(1, Math.round(it.strokeW)); }
              var te = SA.newElement('text', Object.assign(base, { html: htmlParas.join(''), style: style }));
              te.focusable = !!isBody;
              slide.elements.push(te);
            } else {
              var shapeMap = { rect: 'rect', roundRect: 'round', ellipse: 'ellipse', rightArrow: 'barrow', leftArrow: 'barrow', upArrow: 'barrow', downArrow: 'barrow' };
              // 上下左右の太い矢印は、右向きの太い矢印を回転させて表す
              var arrowRot = { leftArrow: 180, downArrow: 90, upArrow: -90 }[it.prst];
              if (arrowRot) {
                if (arrowRot !== 180) { var cxx = base.x + base.w / 2, cyy = base.y + base.h / 2, ow = base.w; base.w = base.h; base.h = ow; base.x = Math.round(cxx - base.w / 2); base.y = Math.round(cyy - base.h / 2); }
                base.rot = ((base.rot || 0) + arrowRot + 540) % 360 - 180;
              }
              var sh = SA.newElement('shape', Object.assign(base, { shape: shapeMap[it.prst] || 'rect', html: hasText ? htmlParas.join('') : '' }));
              sh.style.fill = it.fill || 'none';
              sh.style.stroke = it.stroke || '#000000';
              sh.style.strokeW = it.stroke ? Math.max(1, Math.round(it.strokeW)) : 0;
              sh.style.size = style.size || 24;
              sh.style.valign = style.valign;
              if (it.paras[0] && it.paras[0].runs[0] && it.paras[0].runs[0].color) sh.style.color = it.paras[0].runs[0].color;
              slide.elements.push(sh);
            }
          }
        });

      }

      // 四角の位置と、実際に描いた語句の位置を照らし合わせて、どの語句を隠していたかを決める
      var matched = {};
      if (boxes.length && cands.length) {
        convert();
        var pos = measure(project, slide);
        var pairs = [];
        boxes.forEach(function (b, bi) {
          var bx = b.g.x + b.g.w / 2, by = b.g.y + b.g.h / 2;
          cands.forEach(function (r) {
            var m = pos[r.candId];
            if (!m) return;
            var dx = Math.abs(m.cx - bx), dy = Math.abs(m.cy - by);
            if (dy > b.g.h * 1.2 + 24 || dx > b.g.w / 2 + m.w / 2 + 60) return;
            if (m.w > Math.max(b.g.w * 2.2, b.g.w + 90)) return; // 四角よりずっと長い語句は対象外
            if (m.h > b.g.h * 1.8 + 10) return; // 2行にまたがる語句は対象外
            pairs.push({ bi: bi, r: r, score: dx + 3 * dy + (fmtRuns.indexOf(r) >= 0 ? 0 : 40) });
          });
        });
        pairs.sort(function (a, b) { return a.score - b.score; });
        var usedRun = [];
        pairs.forEach(function (pr) {
          if (matched[pr.bi] || usedRun.indexOf(pr.r) >= 0) return;
          matched[pr.bi] = pr.r; usedRun.push(pr.r);
        });
      }
      cands.forEach(function (r) { delete r.candId; });
      var fallback = [], firstByNum = {};
      boxes.forEach(function (b, bi) {
        var r = matched[bi];
        if (r) { r.isBlank = true; r.bid = SA.uid('b'); b.bid = r.bid; b.run = r; }
        else {
          var el = SA.newElement('shape', { x: Math.round(b.g.x), y: Math.round(b.g.y), w: Math.round(b.g.w), h: Math.round(b.g.h), shape: 'rect', blank: true });
          b.bid = el.bid; b.el = el; fallback.push(el);
        }
      });
      boxes.forEach(function (b) {
        if (firstByNum[b.n]) { if (b.run) b.run.link = firstByNum[b.n]; else b.el.link = firstByNum[b.n]; }
        else firstByNum[b.n] = b.bid;
      });
      convert();
      fallback.forEach(function (el) { slide.elements.push(el); });
      totalBlanks += boxes.length;
      if (fallback.length) reviewPages.push((si + 1) + '（' + fallback.length + '個）');
      project.slides.push(slide);
    });

    // 章番号は、もとの PowerPoint が 0 から始まっていても、1 から始める（デザインの設定の「章番号の始まり」で 0 にもできる）
    var ctxA = SA.computeContext(project);
    if (reviewPages.length) notes.push(reviewPages.join('、') + '枚目に、語句との対応が取れなかった穴埋めがあり、「穴埋め枠」（元と同じ位置の四角）として読み込みました。位置がずれていたら枠を動かすか、枠を消して語句を選び F2 で穴埋めにしてください。');
    if (unsupported) notes.push('PowerPoint独自形式の画像（EMF/WMF）' + unsupported + '個は読み込めませんでした。');
    notes.push(topToc ? 'デザインは、目次を上に置く「標準（目次を上に）」にしています。' : 'デザインは、いまのスライドに近い「教育行政学風（目次を右に）」にしています。「デザイン」から目次を上に置く形に切り替えられます。');
    notes.push('文字の大きさや位置が元と少しずれることがあります。発表前に一度確認してください。');
    if (ctxA.dupIds.length) SA.fixDuplicateBlankIds(project);
    return { project: project, assets: ctx.assets, slides: project.slides.length, blanks: totalBlanks, notes: notes };
  }

  function measure(project, slide) {
    var tmp = Object.assign({}, project, { slides: [slide] });
    SA.render.applyBulletCss(tmp);
    var ctx = SA.computeContext(tmp);
    var dom = SA.render.slide(tmp, 0, { mode: 'thumb', ctx: ctx });
    var host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:-30000px;top:0;visibility:hidden;';
    host.appendChild(dom);
    document.body.appendChild(host);
    var rr = dom.getBoundingClientRect(), out = {};
    dom.querySelectorAll('[data-cand]').forEach(function (sp) {
      var r = sp.getBoundingClientRect();
      out[sp.getAttribute('data-cand')] = { cx: r.left - rr.left + r.width / 2, cy: r.top - rr.top + r.height / 2, w: r.width, h: r.height };
    });
    host.remove();
    return out;
  }

  function mode(arr) {
    if (!arr.length) return null;
    var c = {}, best = null;
    arr.forEach(function (v) { c[v] = (c[v] || 0) + 1; if (best == null || c[v] > c[best]) best = v; });
    return +best;
  }
})();
