/* ひらぷ：受講生とつなぐ（2）発表中：スライドを受講生に送り、チャット・リアクション・QRコードを表示する */
(function () {
  'use strict';
  var SA = window.SA, UI = SA.ui, h = UI.h;
  var L = SA.live, LI = L.internal;

  /* ---------- マウスで動かし、端をドラッグして大きさを変えられる枠 ----------
     o.scale(): 画面の1pxに対する枠の座標の倍率／o.bounds(): 動かせる範囲／o.square: 正方形のまま
     o.onEnd(rect): 動かし終えたとき／o.owner: 発表画面（ドラッグのあとのクリックで次へ進まないように） */
  L.makeBox = function (el, o) {
    ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach(function (d) {
      var hd = document.createElement('div');
      hd.className = 'sa-rz sa-rz-' + d;
      hd.setAttribute('data-d', d);
      el.appendChild(hd);
    });
    el.setAttribute('data-noadvance', '');
    el.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || e.target.closest('.sa-box-x')) return;
      e.preventDefault();
      e.stopPropagation();
      var d = e.target.getAttribute('data-d') || '';
      var sc = o.scale ? o.scale() : 1, B = o.bounds(), min = o.min || 80;
      var r0 = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
      var sx = e.clientX, sy = e.clientY, moved = false, r = r0;
      el.classList.add('dragging');
      function mv(ev) {
        var dx = (ev.clientX - sx) / sc, dy = (ev.clientY - sy) / sc;
        if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
        r = { x: r0.x, y: r0.y, w: r0.w, h: r0.h };
        if (!d) {
          r.x = Math.max(0, Math.min(B.w - r.w, r0.x + dx));
          r.y = Math.max(0, Math.min(B.h - r.h, r0.y + dy));
        } else {
          if (d.indexOf('e') >= 0) r.w = r0.w + dx;
          if (d.indexOf('w') >= 0) r.w = r0.w - dx;
          if (d.indexOf('s') >= 0) r.h = r0.h + dy;
          if (d.indexOf('n') >= 0) r.h = r0.h - dy;
          // square：縦横の比を保つ（o.aspect＝高さ÷幅。正方形は 1）
          var asp = o.aspect || 1;
          if (o.square) {
            var sz = d.length === 2 ? Math.max(r.w, r.h / asp) : (d === 'e' || d === 'w' ? r.w : r.h / asp);
            r.w = sz; r.h = sz * asp;
          }
          // 動かせる範囲に収める
          var maxW = d.indexOf('w') >= 0 ? r0.x + r0.w : B.w - r0.x;
          var maxH = d.indexOf('n') >= 0 ? r0.y + r0.h : B.h - r0.y;
          if (o.square) { var m = Math.max(min, Math.min(r.w, maxW, maxH / asp)); r.w = m; r.h = m * asp; }
          else { r.w = Math.max(min, Math.min(r.w, maxW)); r.h = Math.max(min * 0.6, Math.min(r.h, maxH)); }
          r.x = d.indexOf('w') >= 0 ? r0.x + r0.w - r.w : r0.x;
          r.y = d.indexOf('n') >= 0 ? r0.y + r0.h - r.h : r0.y;
        }
        el.style.left = r.x + 'px'; el.style.top = r.y + 'px';
        el.style.width = r.w + 'px'; el.style.height = r.h + 'px';
        if (o.onMove) o.onMove(r);
      }
      function up() {
        window.removeEventListener('mousemove', mv, true);
        window.removeEventListener('mouseup', up, true);
        el.classList.remove('dragging');
        if (moved) {
          if (o.owner) o.owner.noClickUntil = Date.now() + 400;
          if (o.onEnd) o.onEnd({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
        }
      }
      window.addEventListener('mousemove', mv, true);
      window.addEventListener('mouseup', up, true);
    });
  };

  var QR_SMALL_ASPECT = 1.13;   // 小さなQRコードの高さ÷幅（下に部屋番号を出すぶん）
  /* QRコードだけを大きく表示する（ダブルクリックで開く／閉じる、ドラッグで移動、端で大きさを変える） */
  /* kind：'big'＝大きく（最初は画面の真ん中）、'small'＝小さく（最初は右下。遅れて来た人の参加用） */
  L.qrFloat = function (host, fixed, owner, kind) {
    kind = kind || 'big';
    var key = kind === 'small' ? 'qrSmall' : 'qrFloat';
    var old = host.querySelector('.sa-qrfloat[data-kind="' + kind + '"]');
    if (old) { old.remove(); return null; }
    function size() { return fixed ? { w: window.innerWidth, h: window.innerHeight } : { w: host.clientWidth, h: host.clientHeight }; }
    var B = size(), f = L.settings[key] || {};
    // 小さなQRコード：まわりの余白を細くし、下の余白に部屋番号を出す（そのぶん少し縦長）
    var asp = kind === 'small' ? QR_SMALL_ASPECT : 1;
    var s = Math.max(kind === 'small' ? 80 : 120, Math.min((f.s || (kind === 'small' ? 0.24 : 0.8)) * B.h, B.w, B.h / asp)), sh = s * asp;
    var dx = kind === 'small' ? B.w - s - B.h * 0.03 : (B.w - s) / 2, dy = kind === 'small' ? B.h - sh - B.h * 0.03 : (B.h - s) / 2;
    var x = f.x != null ? f.x * B.w : dx, y = f.y != null ? f.y * B.h : dy;
    x = Math.max(0, Math.min(B.w - s, x)); y = Math.max(0, Math.min(B.h - sh, y));
    var el = h('div', { class: 'sa-qrfloat' + (fixed ? ' fixed' : '') + (kind === 'small' ? ' small' : ''), 'data-kind': kind, title: 'ドラッグで移動、端をドラッグで大きさを変更、ダブルクリックで閉じる', html: L.qrSvg(L.link(), 8) });
    el.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + s + 'px;height:' + sh + 'px;';
    if (kind === 'small') {
      var rn = h('div', { class: 'rn' });
      rn.innerHTML = '部屋番号 <b></b>';
      rn.querySelector('b').textContent = L.room || '';
      el.appendChild(rn);
      el.style.fontSize = (s * 0.075) + 'px';   // 文字の大きさはQRコードの幅に合わせる
    }
    var close = h('button', { class: 'sa-box-x', type: 'button', title: '閉じる', text: '×' });
    close.addEventListener('click', function (e) { e.stopPropagation(); el.remove(); });
    el.appendChild(close);
    el.addEventListener('dblclick', function (e) { e.stopPropagation(); el.remove(); });
    host.appendChild(el);
    L.makeBox(el, {
      square: true, aspect: asp, min: 80, owner: owner, bounds: size,
      onMove: function (r) { if (kind === 'small') el.style.fontSize = (r.w * 0.075) + 'px'; },
      onEnd: function (r) { var b = size(); L.settings[key] = { x: r.x / b.w, y: r.y / b.h, s: r.w / b.h }; L.saveSettings(); }
    });
    return el;
  };

  /* 同じ授業科目の全回分をまとめた出席表 */
  L.exportCourse = function (course, rooms, projectName, dir) {
    rooms = rooms.filter(function (r) { return (r.course || r.project) === course; }).sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
    return LI.fb().then(function (F) {
      return Promise.all(rooms.map(function (r) {
        var base = 'rooms/' + r.code + '/';
        return Promise.all(['members', 'chat', 'reactions'].map(function (k) { return F.D.get(F.D.ref(F.db, base + k)); }))
          .then(function (x) { return { r: r, members: x[0].val() || {}, chat: x[1].val() || {}, reacts: x[2].val() || {} }; });
      }));
    }).then(function (data) {
      var people = {};
      data.forEach(function (d, i) {
        var bySid = {};
        Object.keys(d.members).forEach(function (uid) {
          // 学籍番号を入れてもらわなかった部屋の人は、ほかの回と結び付けられないので、その回だけの1行にする
          var m = d.members[uid], sid = m.sid || ('\uffff' + i + ':' + uid);
          bySid[uid] = sid;
          var p = people[sid] || (people[sid] = { sid: m.sid || '', nick: m.nick || '', at: {}, chat: 0, react: 0, last: 0 });
          p.at[i] = true;
          if ((d.r.createdAt || 0) >= p.last) { p.last = d.r.createdAt || 0; if (m.nick) p.nick = m.nick; }
        });
        Object.keys(d.chat).forEach(function (k) { var s = bySid[d.chat[k].uid]; if (s) people[s].chat++; });
        Object.keys(d.reacts).forEach(function (k) { var s = bySid[d.reacts[k].uid]; if (s) people[s].react++; });
      });
      var z = function (n) { return ('0' + n).slice(-2); };
      // 番号の列の名前は、いまの設定の「番号の名前」（ふつうは学籍番号）
      var head = [LI.sidLabelOf(L.settings && L.settings.entry), 'ニックネーム（最後に使ったもの）'];
      data.forEach(function (d) { var t = new Date(d.r.createdAt || 0); head.push((t.getMonth() + 1) + '/' + t.getDate() + (d.r.session ? ' ' + d.r.session : '')); });
      head.push('出席回数', 'コメント数', 'リアクション数');
      var rows = [head];
      Object.keys(people).sort().forEach(function (sid) {
        var p = people[sid], row = [p.sid, p.nick], n = 0;
        data.forEach(function (d, i) { if (p.at[i]) n++; row.push(p.at[i] ? '○' : ''); });
        row.push(n, p.chat, p.react);
        rows.push(row);
      });
      var foot = ['参加人数', ''];
      data.forEach(function (d, i) { var c = 0; Object.keys(people).forEach(function (s) { if (people[s].at[i]) c++; }); foot.push(c); });
      rows.push(foot);
      var d0 = new Date(), stamp = d0.getFullYear() + z(d0.getMonth() + 1) + z(d0.getDate());
      var name = '出席表_' + String(course).replace(/[\\/:*?"<>|]/g, '_') + '_' + stamp + '.csv';
      return LI.writeRecord(dir, projectName || (SA.editor && SA.editor.name), name, LI.csv(rows)).then(function (p) { return [p]; });
    });
  };

  /* =========================================================
     発表中：スライドを受講生に送り、チャットとリアクションを表示する
     ========================================================= */
  function hash(s) { var x = 5381; for (var i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) >>> 0; return x.toString(36); }

  /* 画像を小さくしてから送る */
  function scaledDataUrl(url) {
    return new Promise(function (res) {
      var img = new Image();
      img.onload = function () {
        var max = 1000, w = img.naturalWidth || 800, hh = img.naturalHeight || 600, s = Math.min(1, max / Math.max(w, hh));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(hh * s));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        try {
          var d = c.toDataURL('image/webp', 0.75);
          if (d.indexOf('data:image/webp') !== 0) d = c.toDataURL('image/jpeg', 0.8);
          res(d);
        } catch (e) { res(null); }
      };
      img.onerror = function () { res(null); };
      img.src = url;
    });
  }

  /* まだ開いていない穴埋めの語句は送らない（答えが見えないように） */
  L._maskHtml = function (html) { return maskHtml(html, {}); };
  function maskHtml(html, revealed) {
    if (!html || html.indexOf('sa-blank') < 0) return html;
    var box = document.createElement('div');
    box.innerHTML = html;
    box.querySelectorAll('.sa-blank').forEach(function (s) {
      if (revealed[s.getAttribute('data-bid')]) return;
      var n = Math.max(2, Math.min(12, s.textContent.length));
      s.textContent = new Array(n + 1).join('＿');
    });
    return box.innerHTML;
  }
  function blankTexts(slide) {
    var out = {};
    function scan(html) {
      if (!html || html.indexOf('sa-blank') < 0) return;
      var box = document.createElement('div');
      box.innerHTML = html;
      box.querySelectorAll('.sa-blank').forEach(function (s) { out[s.getAttribute('data-bid')] = s.textContent; });
    }
    slide.elements.forEach(function (el) {
      if (el.type === 'table') el.rows.forEach(function (r) { r.forEach(function (c) { scan(c.html); }); });
      else scan(el.html);
    });
    return out;
  }
  /* own：復習用（room あり）はその公開の印（publishReview の id）、発表中はその発表（L.att）、
     授業中のクイズの準備では、受け付けを始めたときの授業 { room, id, miss, missKeys, allowMissing }。
     別の公開・別の発表・別の授業の印を使わないように、呼ぶ側から渡す。
     miss・missKeys があれば、読み込めなかった画像をそこに集める（allowMissing なら、その画像をスライドから外す） */
  function prepareSlide(slide, revealed, assetBase, F, prefix, room, own) {
    if (!room && (L.assetRoom !== LI.assetKey() || !L.assetCache)) { L.assetRoom = LI.assetKey(); L.assetCache = {}; }
    var att = room ? null : own || L.att;
    var id = room ? own || (L._idFor || {})[room] || {} : (att && att.id) || { rid: (L.ident && L.ident.rid) || (L.info && L.info.rid) || null, cat: (L.ident && L.ident.cat) || null }, rid = id.rid || null;
    var ck = room ? LI.revCacheKey(room, id) : null;
    var cache = room ? (L._revCache = L._revCache || {})[ck] || (L._revCache[ck] = {}) : L.assetCache;
    var target = room || (att ? att.room : L.room);   // 送り先は、準備を始めたときの部屋
    var mc = room ? (id.miss ? id : null) : (att && att.miss ? att : null);   // 読み込めなかった画像を集めるところ
    var tkey = room ? null : LI.identKey(att ? att.id : L.ident);   // 発表中：準備を始めたときの授業の印
    var s = SA.clone(slide);
    s.notes = '';
    // クイズの答えは送らない（表紙に出す情報だけ）
    if (s.quiz) s.quiz = { kind: s.quiz.kind, title: s.quiz.title, src: s.quiz.src, source: s.quiz.source, limit: s.quiz.limit, prompt: s.quiz.prompt, n: (s.quiz.questions || []).length };
    var jobs = [];
    s.elements.forEach(function (el) {
      if (el.type === 'table') el.rows.forEach(function (r) { r.forEach(function (c) { c.html = maskHtml(c.html, revealed); }); });
      else if (el.html) el.html = maskHtml(el.html, revealed);
      // パソコンの中の動画は受講生には送らない（スマホでは「動画はスクリーンで再生します」と出す）
      if (el.type === 'video') { el.src = ''; el.name = ''; }
      if (el.type === 'image' && el.src && !/^(data:|https?:)/.test(el.src)) {
        var key = 'a' + hash((prefix || '') + el.src);
        var src = el.src;
        el.src = 'asset:' + key;
        if (!cache[key]) {
          // 結果：true＝送った、false＝読み込めなかった、'skip'＝送らなかった（授業が終わった・切り替わった）。
          // 同じ画像を、重なって動いているほかの公開も待つので、読み込めなかったことは、待っているそれぞれの公開で数える
          cache[key] = scaledDataUrl(assetBase + src).then(function (d) {
            if (!d) { delete cache[key]; return false; }   // 次の公開では、もう一度読み込む
            if (!room && (L.room !== target || LI.identKey(L.ident) !== tkey)) { delete cache[key]; return 'skip'; }   // 準備のあいだに授業が終わった・切り替わった：送らない
            if (L.deleted && L.deleted[rid || target]) { delete cache[key]; throw new Error('この報告の記録は削除されています'); }
            var au = {};
            au['assets/' + key] = d;
            if (rid) au['info/rid'] = rid;   // 同じ授業のときだけ書ける
            else if (id.cat) au['info/createdAt'] = id.cat;   // 以前の版の授業：作った時刻が同じときだけ書ける
            // 復習用：公開を始めたあとで、ほかのタブ・窓で公開を止めた（または公開した）ら書けない
            if (room) au['info/revAt'] = id.rev || 0;
            else au['info/active'] = true;   // 発表中：届いた時点で授業中のときだけ（終わったあとの復習の画像を上書きしない）
            return F.D.update(F.D.ref(F.db, 'rooms/' + target), au).then(function () { return true; });
          }).catch(function (e) { delete cache[key]; throw e; });   // 書き込めなかったら次の機会にやり直す
        }
        jobs.push(cache[key].then(function (r) {
          if (r === false && mc) { mc.miss.push(src); mc.missKeys[key] = true; }
        }));
      }
    });
    return Promise.all(jobs).then(function () {
      // 復習用で「画像を除いて公開する」を選んだとき：読み込めなかった画像は、スライドから外す（表示先のない参照を残さない）
      if (mc && mc.allowMissing) s.elements = s.elements.filter(function (el) { return !(el.type === 'image' && /^asset:/.test(el.src || '') && mc.missKeys[el.src.slice(6)]); });
      return s;
    });
  }

  /* コメントの表示のモード：[モード, ボタンの説明, アイコン] */
  var BUBBLE_PATH = 'M3 2.5h10a1.5 1.5 0 0 1 1.5 1.5v5.5A1.5 1.5 0 0 1 13 11H8l-3.2 2.7V11H3a1.5 1.5 0 0 1-1.5-1.5V4A1.5 1.5 0 0 1 3 2.5z';
  var CHAT_MODES = [
    ['bubble', '吹き出しコメント', '<svg viewBox="0 0 16 16" width="16" height="16" style="vertical-align:-3px"><path d="' + BUBBLE_PATH + '" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>'],
    ['side', 'チャット欄コメント', '<svg viewBox="0 0 16 16" width="16" height="16" style="vertical-align:-3px"><g fill="none" stroke="currentColor" stroke-linecap="round"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke-width="1.4"/><path d="M9.8 2.5v11" stroke-width="1.4"/><path d="M11.3 5.6h1.8M11.3 8h1.8M11.3 10.4h1.8" stroke-width="1.2"/></g></svg>'],
    ['off', 'コメントなし', '<svg viewBox="0 0 16 16" width="16" height="16" style="vertical-align:-3px"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="' + BUBBLE_PATH + '" stroke-width="1.4" opacity=".75"/><path d="M2 14.2 14.2 2" stroke-width="1.7"/></g></svg>']
  ];
  var ICON_ERASE = '<svg viewBox="0 0 16 16" width="16" height="16" style="vertical-align:-3px"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9.6 2.4 14 6.8l-6.4 6.5H4.3L1.9 10.9z"/><path d="M5.8 6.3l4.3 4.3M8.4 13.3h5.8"/></g></svg>';
  var QR_ICON = '<svg viewBox="0 0 16 16" width="15" height="15" style="vertical-align:-2px"><path fill="currentColor" d="M1 1h6v6H1zm1.3 1.3v3.4h3.4V2.3zM9 1h6v6H9zm1.3 1.3v3.4h3.4V2.3zM1 9h6v6H1zm1.3 1.3v3.4h3.4v-3.4zM3.3 3.3h1.4v1.4H3.3zm8 0h1.4v1.4h-1.4zm-8 8h1.4v1.4H3.3zM9 9h2v2H9zm2 2h2v2h-2zm2-2h2v2h-2zm-4 4h2v2H9zm4 0h2v2h-2z"/></svg>';

  // クイズ（quiz.js）から使う
  L._prepareSlide = prepareSlide;
  L._blankTexts = blankTexts;
  L._csv = LI.csv;
  L._roomRef = LI.roomRef;

  L.attach = function (pr) {
    if (!L.canPresent()) return;
    if (L.assetRoom !== LI.assetKey()) { L.assetRoom = LI.assetKey(); L.assetCache = {}; }
    L.att = { pr: pr, room: L.room, id: L.ident ? { rid: L.ident.rid, cat: L.ident.cat } : { rid: (L.info && L.info.rid) || null, cat: null }, lastIdx: -1, lanes: [], unsub: [], texts: {}, v: 0, done: {}, cache: {}, prep: {}, nicks: {} };
    var layer = pr.liveLayer;
    layer.innerHTML ='<div class="sa-side"><div class="hd">💬 コメント</div><div class="ls"></div></div><div class="sa-bubbles"></div><div class="sa-react"></div><div class="sa-qr"></div><div class="sa-live-badge"></div>';
    L.applyChatStyle();
    // 横の欄：ドラッグで移動、端で大きさを変える（位置はデザインの自動ではなく、ここで決めた位置になる）
    var sideEl = layer.querySelector('.sa-side');
    L.makeBox(sideEl, {
      owner: pr, min: 140, scale: function () { return pr.scale || 1; }, bounds: function () { return { w: SA.W, h: SA.H }; },
      onMove: function () { var ls = sideEl.querySelector('.ls'); ls.scrollTop = ls.scrollHeight; },
      onEnd: function (r) { L.settings.chat.side = r; L.settings.chat.sideAuto = false; L.saveSettings(); }
    });
    // 大きなQRコードの札：ダブルクリックでQRコードだけの表示にする
    var qrBox = layer.querySelector('.sa-qr');
    qrBox.addEventListener('dblclick', function (e) {
      if (!e.target.closest('.card')) return;
      e.stopPropagation();
      qrBox.classList.remove('on');
      if (!pr.ov.querySelector('.sa-qrfloat[data-kind="big"]')) L.qrFloat(pr.ov, false, pr, 'big');
    });
    // 発表画面の下のボタン
    var hud = pr.hud;
    var bq = h('button', { 'data-live': 'q', title: '参加用QRコード（大）', text: '📱' });
    var bs = h('button', { 'data-live': 'Q', class: 'sa-qr-small-btn', title: '参加用QRコード（小）/ shift + Q', html: QR_ICON });
    // コメントの表示：モードごとのボタン（いまのモードが光る）と、画面上のコメントを消すボタン
    var modeBtns = CHAT_MODES.map(function (m) {
      var b = h('button', { 'data-live': 'chat', 'data-chatmode': m[0], class: 'sa-chatmode', title: m[1], html: m[2] });
      b.addEventListener('click', function (e) { e.stopPropagation(); L.setChatMode(m[0]); });
      return b;
    });
    var bx = h('button', { 'data-live': 'x', title: '画面上のコメントを消す / X', html: ICON_ERASE });
    var cnt = h('span', { class: 'sa-live-count', title: '参加している人数', text: '👥 0' });
    [bq, bs, bx].forEach(function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); L.key(b.getAttribute('data-live')); }); });
    var sep1 = h('span', { class: 'sa-hud-sep', 'data-live': 'sep' }), sep2 = h('span', { class: 'sa-hud-sep', 'data-live': 'sep' });
    [bq, bs, sep1].concat(modeBtns, [bx, sep2, cnt]).reverse().forEach(function (b) { hud.insertBefore(b, hud.firstChild); });
    markChatMode();
    L.att.countEl = cnt;
    if (SA.quiz) SA.quiz.attach(pr);
    var att0 = L.att;
    LI.fb().then(function (F) {
      if (!LI.attOk(att0)) return;
      // 目次・デザインなど（このスライドのファイル全体で共通のもの）
      var p = pr.p, ctx = pr.ctx;
      var du = {};
      du['rooms/' + att0.room + '/deck'] = SA.clone({ design: p.design, bullets: p.bullets, meta: p.meta, anim: p.anim || null, options: p.options, toc: ctx.toc, total: ctx.total, vis: ctx.visible, pv: 2 });
      F.D.update(F.D.ref(F.db), LI.roomIdUp(du, att0.room, att0.id, true)).catch(function (e) { console.warn('目次などを送れませんでした', e); });
      // 「まだ映していないスライドも見られる」がオンなら、全部のスライドを（穴埋めは隠したまま）送っておく
      // 設定は、この発表の授業のものを読み、読み終わった時点でも同じ発表のときだけ使う（前の授業の設定で、次の授業のスライドを送らない）
      F.D.get(F.D.ref(F.db, 'rooms/' + att0.room + '/info/previewOn')).then(function (sn) { if (sn.val() && LI.attOk(att0)) L.publishAll(); }).catch(function (e) { console.warn(e); });
      // 画像は前もって送っておく（受講生がスライドを開いたときにすぐ出るように）
      var pre = Promise.resolve();
      p.slides.forEach(function (sl) {
        if (sl.hidden) return;
        sl.elements.forEach(function (el) {
          if (el.type !== 'image' || !el.src || /^(data:|https?:)/.test(el.src)) return;
          var key = 'a' + hash(el.src), src = el.src;
          if (L.assetCache[key]) return;
          pre = pre.then(function () {
            if (!LI.attOk(att0) || L.assetCache[key]) return;
            var cache = L.assetCache;
            cache[key] = scaledDataUrl((pr.o.assetBase || '') + src).then(function (d) {
              if (!d) return;
              if (!LI.attOk(att0)) { delete cache[key]; return; }   // 準備のあいだに授業が終わった・切り替わった：送らない
              var iu = {}; iu['rooms/' + att0.room + '/assets/' + key] = d;
              return F.D.update(F.D.ref(F.db), LI.roomIdUp(iu, att0.room, att0.id, true));
            }).catch(function (e) { delete cache[key]; console.warn(e); });
            return cache[key];
          });
        });
      });
      var since = L.now() - 1500;
      L.att.unsub.push(F.D.onChildAdded(F.D.query(LI.roomRef(F, 'chat'), F.D.orderByChild('t'), F.D.startAt(since)), function (s) { L.showChat(s.val()); }));
      L.att.unsub.push(F.D.onChildAdded(F.D.query(LI.roomRef(F, 'reactions'), F.D.orderByChild('t'), F.D.startAt(since)), function (s) { L.showReaction(s.val()); }));
      L.att.unsub.push(F.D.onValue(LI.roomRef(F, 'members'), function (s) {
        L.members = s.size || 0;
        if (!L.att) return;
        var nk = {};
        s.forEach(function (c) { nk[c.key] = (c.val() || {}).nick || ''; });
        L.att.nicks = nk;
        if (L.att.countEl) L.att.countEl.textContent = '👥 ' + L.members;
        L.updateQR();
      }));
      if (L.att.pending) { var pd = L.att.pending; L.att.pending = null; L.publish(pd[0], pd[1]); }
    });
  };

  L.detach = function () {
    if (!L.att) return;
    if (SA.quiz) SA.quiz.detach();
    L.att.unsub.forEach(function (u) { try { u(); } catch (e) { /* 無視 */ } });
    var pr = L.att.pr;
    if (pr && pr.hud) pr.hud.querySelectorAll('[data-live],.sa-live-count').forEach(function (b) { b.remove(); });
    L.att = null;
  };

  /* 今のスライドと手順を送る */
  function liveState(pr, idx, step, att) {
    att = att || L.att;
    var st = SA.stateAt(pr.info(idx), step);
    if (!att.texts[idx]) att.texts[idx] = blankTexts(pr.p.slides[idx]);
    var texts = att.texts[idx], answers = {};
    Object.keys(st.revealed).forEach(function (b) { if (texts[b] != null) answers[b] = texts[b]; else answers[b] = true; });
    return { st: st, out: { step: step, answers: answers, focus: st.focus == null ? null : st.focus, all: !!st.all } };
  }
  /* スライド1枚分（受講生があとから見返す用。穴埋めは開いたものだけ答えを入れる）を送る準備。
     準備（画像の縮小と送信）は1枚につき1回だけ。「送った」の印（done）は、書き込みが終わってから付ける */
  function pageData(F, idx, revealed, att) {
    att = att || L.att;
    var pr = att.pr, ctx = pr.ctx;
    if (!att.prep[idx]) {
      att.prep[idx] = prepareSlide(pr.p.slides[idx], revealed, pr.o.assetBase || '', F, '', null, att).then(function (ps) {
        var nums = {};
        (ctx.slideBlanks[idx] || []).forEach(function (b) { nums[b.bid] = b.n; });
        att.v++;
        var pg = { slide: SA.clone(ps), page: ctx.pageOf[idx] || 0, sec: ctx.sectionOf[idx], blankNums: nums, v: Date.now() + '-' + att.v };
        att.cache[idx] = pg;
        return pg;
      }, function (e) { delete att.prep[idx]; throw e; });
    }
    return att.prep[idx];
  }
  function pagePaths(F, idx, revealed, up, att) {
    att = att || L.att;
    var base = 'rooms/' + att.room + '/pages/' + idx + '/';
    return pageData(F, idx, revealed, att).then(function (pg) { Object.keys(pg).forEach(function (k) { up[base + k] = pg[k]; }); });
  }
  function markDone(att, list) { list.forEach(function (i) { att.done[i] = true; }); }
  L.publish = function (idx, step) {
    if (!L.att) return;
    // 送り始めたときの発表（授業と発表画面のひとまとまり）。準備のあいだに授業や発表が切り替わったら、
    // 新しい発表の状態には使わない（前の授業の穴埋めの開き具合などを、次の授業に混ぜない）
    var att = L.att, pr = att.pr;
    att.want = [idx, step];
    LI.fb().then(function (F) {
      if (!LI.attOk(att) || att.want[0] !== idx || att.want[1] !== step) return;
      var ls = liveState(pr, idx, step, att), up = {};
      var first = !att.done[idx];
      return (first ? pagePaths(F, idx, ls.st.revealed, up, att) : Promise.resolve()).then(function () {
        if (!LI.attOk(att)) return;   // 準備のあいだに発表・授業が終わった：送らない
        if (att.want[0] !== idx) {
          // 画像の準備のあいだに別のスライドへ進んだときも、このスライドの見返し用のデータは送っておく
          if (!first) return;
          Object.keys(ls.out.answers).forEach(function (bid) { up['rooms/' + att.room + '/pages/' + idx + '/answers/' + bid] = ls.out.answers[bid]; });
          up['rooms/' + att.room + '/seen/' + idx] = pr.ctx.pageOf[idx] || 0;
          return F.D.update(F.D.ref(F.db), LI.roomIdUp(up, att.room, att.id, true)).then(function () { markDone(att, [idx]); });
        }
        // 画像の準備のあいだに手順が進んでいたら、その時点の状態を送る
        var cur = liveState(pr, idx, att.want[1], att).out, base = 'rooms/' + att.room + '/';
        Object.keys(cur.answers).forEach(function (b) { up[base + 'pages/' + idx + '/answers/' + b] = cur.answers[b]; });
        cur.t = F.D.serverTimestamp();
        if (att.lastIdx === idx) {
          ['step', 'answers', 'focus', 'all', 't'].forEach(function (k) { up[base + 'live/' + k] = cur[k] == null || (k === 'answers' && !Object.keys(cur.answers).length) ? null : cur[k]; });
        } else {
          cur.idx = idx; cur.page = pr.ctx.pageOf[idx] || 0;
          // 今のスライドそのものも live に入れる（発表者と同じ画面を見ている受講生は live だけで表示できる）
          var pg = att.cache[idx];
          if (pg) { cur.slide = pg.slide; cur.v = pg.v; cur.sec = pg.sec; cur.blankNums = pg.blankNums; }
          up[base + 'live'] = cur;
          up[base + 'seen/' + idx] = cur.page;
        }
        att.lastIdx = idx;
        if (SA.quiz) SA.quiz.onStep(pr, idx);
        return F.D.update(F.D.ref(F.db), LI.roomIdUp(up, att.room, att.id, true)).then(function () { if (first) markDone(att, [idx]); }, function (e) {
          if (L.att === att && att.lastIdx === idx) att.lastIdx = -1;   // 次に送るときは live をまるごと送り直す
          throw e;
        });
      });
    }).catch(function (e) { console.warn('送信できませんでした', e); });
  };
  /* 全部のスライドを送る（受講生が先のスライドも見られるとき） */
  L.publishAll = function () {
    if (!L.att) return Promise.resolve();
    var att = L.att, pr = att.pr;   // 送り始めたときの発表（publish と同じ）
    return LI.fb().then(function (F) {
      if (!LI.attOk(att)) return;
      var up = {}, chain = Promise.resolve(), list = [];
      pr.ctx.visible.forEach(function (idx) {
        if (att.done[idx]) return;
        chain = chain.then(function () { if (LI.attOk(att) && !att.done[idx]) { list.push(idx); return pagePaths(F, idx, {}, up, att); } });
      });
      return chain.then(function () { if (LI.attOk(att) && list.length) return F.D.update(F.D.ref(F.db), LI.roomIdUp(up, att.room, att.id, true)).then(function () { markDone(att, list); }); });
    }).catch(function (e) { console.warn('送信できませんでした', e); });
  };

  /* ---------- 発表画面への表示 ---------- */
  L.applyChatStyle = function () {
    if (!L.att) return;
    var c = L.settings.chat, layer = L.att.pr.liveLayer;
    layer.setAttribute('data-mode', c.mode);
    var side = layer.querySelector('.sa-side');
    var r = c.side;
    if (c.sideAuto) {
      var d = L.att.pr.p.design;
      if (d.body.layout === 'right') { var sw = d.body.toc.sideWidth || 300; r = { x: SA.W - sw + 10, y: 458, w: sw - 20, h: SA.H - 458 - 16 }; }
      else r = { x: 950, y: 120, w: 310, h: 540 };
    }
    side.style.cssText = 'left:' + r.x + 'px;top:' + r.y + 'px;width:' + r.w + 'px;height:' + r.h + 'px;background:' + hexA(c.sideBg, c.sideOpacity) + ';color:' + c.sideColor + ';font-size:' + c.sideSize + 'px;';
    var bub = layer.querySelector('.sa-bubbles');
    bub.style.setProperty('--bb', hexA(c.bubbleBg, c.bubOpacity));
    bub.style.setProperty('--bbs', hexA(c.bubbleBg, 1));   // 重ねるときは、うしろの吹き出しの文字が透けないように不透明にする
    bub.style.setProperty('--bc', c.bubbleColor);
    bub.style.setProperty('--bs', (c.bubSize || 32) + 'px');
    var vert = isSidePos(c.bubPos);
    bub.style.setProperty('--bmw', (vert ? Math.max(80, c.bubMaxWSide || 360) : Math.max(120, c.bubMaxW || 560)) + 'px');
    bub.style.setProperty('--br', c.bubbleShape === 'square' ? '6px' : c.bubbleShape === 'pill' ? '999px' : '20px');
    bub.classList.toggle('top', c.bubPos === 'top');
    bub.classList.toggle('vert', vert);
    bub.classList.toggle('left', c.bubPos === 'left');
    bub.classList.toggle('right', c.bubPos === 'right');
    layoutBubbles(bub, c);
    markChatMode();
  };
  function hexA(hex, a) {
    var m = String(hex || '#000000').match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    if (!m) return hex;
    return 'rgba(' + parseInt(m[1], 16) + ',' + parseInt(m[2], 16) + ',' + parseInt(m[3], 16) + ',' + (a == null ? 1 : a) + ')';
  }

  L.showChat = function (m) {
    if (!L.att || !m || !m.text) return;
    var c = L.settings.chat, layer = L.att.pr.liveLayer;
    var nick = L.att.nicks[m.uid] || m.nick || '';
    m = { uid: m.uid, nick: nick, text: m.text };
    var label = (c.nicoName && nick ? nick + '：' : '') + m.text;
    // 横の欄には、どの表示方法でも記録として残す
    var ls = layer.querySelector('.sa-side .ls');
    var it = h('div', { class: 'it' }, c.sideName && nick ? [h('span', { class: 'nm', text: nick }), h('span', { class: 'tx', text: m.text })] : [h('span', { class: 'tx', text: m.text })]);
    ls.appendChild(it);
    while (ls.children.length > 80) ls.removeChild(ls.firstChild);
    ls.scrollTop = ls.scrollHeight;
    if (c.mode === 'bubble') bubble(m, c, layer);
  };
  function bubble(m, c, layer) {
    var box = layer.querySelector('.sa-bubbles');
    var el = h('div', { class: 'sa-bub' }, c.bubName && m.nick ? [h('span', { class: 'nm', text: m.nick }), h('span', { text: m.text })] : [h('span', { text: m.text })]);
    box.insertBefore(el, box.firstChild);
    while (box.children.length > (c.max || 6)) box.removeChild(box.lastChild);
    layoutBubbles(box, c);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { el.remove(); layoutBubbles(box, L.settings.chat); }, 600);
    }, Math.max(2, c.life) * 1000);
  }
  /* 吹き出しの並べ方。overlap：1行に並べ、入りきらないときは、新しい吹き出しを前にして重ねる。
     重なっていることが分かるように、となりあう吹き出しを上下に少しずらす。wrap：入りきらないときは複数行に並べる */
  function isSidePos(pos) { return pos === 'left' || pos === 'right'; }
  function layoutBubbles(box, c) {
    var items = Array.prototype.slice.call(box.children).reverse();   // 古いもの → 新しいもの（新しいものが右）
    if (isSidePos(c.bubPos)) { layoutSide(box, items, c); return; }
    items.forEach(function (e) { e.style.right = ''; });
    if (c.bubLayout === 'wrap') {
      box.classList.remove('ovl');
      box.classList.remove('over');
      items.forEach(function (e) { e.style.left = ''; e.style.bottom = ''; e.style.top = ''; e.style.zIndex = ''; });
      return;
    }
    box.classList.add('ovl');
    if (!items.length) return;
    var W = box.clientWidth || (SA.W - 60), gap = 14, ws = items.map(function (e) { return e.offsetWidth; });
    var total = ws.reduce(function (a, b) { return a + b; }, 0) + gap * (items.length - 1);
    var over = total > W, n = items.length, xs = [];
    box.classList.toggle('over', over);
    if (!over) { var x = (W - total) / 2; ws.forEach(function (w) { xs.push(x); x += w + gap; }); }
    else xs = overlapXs(ws, W);
    var shift = Math.max(0, c.bubShift == null ? 10 : c.bubShift), top = c.bubPos === 'top';
    items.forEach(function (e, i) {
      var dy = over && (n - 1 - i) % 2 ? shift : 0;   // 新しいものから数えて、ひとつおきに上（上に出すときは下）へずらす
      e.style.left = Math.round(xs[i]) + 'px';
      if (top) { e.style.top = dy + 'px'; e.style.bottom = ''; } else { e.style.bottom = dy + 'px'; e.style.top = ''; }
      e.style.zIndex = String(i + 1);
    });
  }
  /* 画面の左・右に出すとき：古いものを上、新しいものを下にして縦に並べ、画面の高さの中ほどにそろえる。
     overlap：入りきらないときは、新しいものを前にして重ねる（重なりが分かるように、ひとつおきに内側へずらす）。
     wrap：入りきらないときは、内側（画面の中ほど）にもう1列つくって並べる */
  function layoutSide(box, items, c) {
    box.classList.add('ovl');   // 位置は1つずつ決める
    var n = items.length, right = c.bubPos === 'right';
    if (!n) { box.classList.remove('over'); return; }
    var H = box.clientHeight || (SA.H - 64), gap = 10;
    var hs = items.map(function (e) { return e.offsetHeight; }), ws = items.map(function (e) { return e.offsetWidth; });
    function put(e, x, y, z) {
      e.style.top = Math.round(y) + 'px'; e.style.bottom = '';
      if (right) { e.style.right = Math.round(x) + 'px'; e.style.left = ''; } else { e.style.left = Math.round(x) + 'px'; e.style.right = ''; }
      e.style.zIndex = String(z);
    }
    function colH(list) { return list.reduce(function (a, i) { return a + hs[i]; }, 0) + gap * (list.length - 1); }
    if (c.bubLayout === 'wrap') {
      box.classList.remove('over');
      var cols = [[]], x = 0;
      items.forEach(function (e, i) {
        var col = cols[cols.length - 1];
        if (col.length && colH(col.concat([i])) > H) cols.push(col = []);
        col.push(i);
      });
      cols.forEach(function (col) {
        var y = Math.max(0, (H - colH(col)) / 2), wmax = 0;
        col.forEach(function (i) { put(items[i], x, y, i + 1); y += hs[i] + gap; wmax = Math.max(wmax, ws[i]); });
        x += wmax + 14;
      });
      return;
    }
    var all = items.map(function (e, i) { return i; }), total = colH(all), over = total > H, ys = [];
    box.classList.toggle('over', over);
    if (!over) { var y0 = (H - total) / 2; hs.forEach(function (hh) { ys.push(y0); y0 += hh + gap; }); }
    else ys = overlapXs(hs, H);   // 横に並べるときと同じ決め方（上端から下端までに、なるべく同じ間隔で）
    var shift = Math.max(0, c.bubShift == null ? 10 : c.bubShift);
    items.forEach(function (e, i) {
      var dx = over && (n - 1 - i) % 2 ? shift : 0;   // 新しいものから数えて、ひとつおきに内側へずらす
      put(e, dx, ys[i], i + 1);
    });
  }
  /* 重ねて並べるときの左の位置：いちばん古いものを左端、いちばん新しいものを右端に置き、あいだはなるべく同じ間隔にする。
     どの吹き出しも右端からはみ出さないように、それぞれ「置ける左の位置の上限」（右端−幅。それより新しいものの上限も超えない）を守る。
     上限にぶつかるところで折れ曲がる線の上に並べる（長い吹き出しの手前のものも、つぶれずに等間隔に並ぶ） */
  function overlapXs(ws, W) {
    var n = ws.length, cap = [], lim = Infinity, xs = [];
    for (var k = n - 1; k >= 0; k--) { lim = Math.min(lim, Math.max(0, W - ws[k])); cap[k] = lim; }   // 左から右へ順に並ぶよう、新しいものの上限も守る
    if (n === 1) return [0];
    (function fill(ia, xa, ib, xb) {
      var worst = -1, wv = 0.5, i, y;
      for (i = ia + 1; i < ib; i++) { y = xa + (xb - xa) * (i - ia) / (ib - ia); if (y - cap[i] > wv) { wv = y - cap[i]; worst = i; } }
      if (worst < 0) { for (i = ia; i <= ib; i++) xs[i] = xa + (xb - xa) * (i - ia) / (ib - ia); return; }
      fill(ia, xa, worst, cap[worst]); fill(worst, cap[worst], ib, xb);
    })(0, 0, n - 1, cap[n - 1]);
    return xs;
  }
  L._overlapXs = overlapXs;
  L._layoutBubbles = layoutBubbles;
  L.showReaction = function (r) {
    if (!L.att || !r || L.settings.reactOn === false) return;
    var area = L.att.pr.liveLayer.querySelector('.sa-react');
    if (area.children.length > 40) return;
    var el = h('div', { class: 'sa-rx', text: SA.reactionEmoji(r.k) });
    var size = (L.settings.reactPt || 24) * 4 / 3; // pt → スライド上のpx（1pt＝1.333px）
    var x = SA.W - 140 + (Math.random() * 120 - 60);
    el.style.cssText = 'left:' + x + 'px;font-size:' + size + 'px;';
    area.appendChild(el);
    var rise = 260 + Math.random() * 200, drift = Math.random() * 80 - 40;
    var a = el.animate([
      { transform: 'translate(0,0) scale(.6)', opacity: 0 },
      { transform: 'translate(' + drift / 3 + 'px,-40px) scale(1.1)', opacity: 1, offset: 0.15 },
      { transform: 'translate(' + drift + 'px,' + (-rise) + 'px) scale(1)', opacity: 0 }
    ], { duration: 2600 + Math.random() * 600, easing: 'ease-out' });
    a.onfinish = function () { el.remove(); };
  };

  /* QRコードの大きな表示 */
  L.updateQR = function () {
    if (!L.att) return;
    var q = L.att.pr.liveLayer.querySelector('.sa-qr');
    if (!q.classList.contains('on')) return;
    var url = L.link();
    q.innerHTML = '<div class="card"><div class="ttl">スマホで参加</div>' + L.qrSvg(url, 8) + '<div class="code">部屋番号 <b>' + L.room + '</b></div><div class="url">' + SA.esc(url) + '</div><div class="cnt">参加している人：' + L.members + '人</div><div class="hint">Q キーで閉じる ／ QRコードをダブルクリックすると、QRコードだけを表示します（ドラッグで移動、端で大きさを変更）<br>Shift＋Q（または画面左下の小さなQRのボタン）で、小さなQRコードを出したままにできます</div></div>';
  };
  L.key = function (k) {
    if (!L.att) return false;
    if (k === 'Q') {
      // 小さなQRコード（出したままスライドを進められる）
      var on = !!L.qrFloat(L.att.pr.ov, false, L.att.pr, 'small');
      L.att.pr.flash(on ? '小さなQRコードを表示（ドラッグで移動、端で大きさを変更）' : '小さなQRコードを隠しました');
      return true;
    }
    if (k === 'q') {
      var fl = L.att.pr.ov.querySelector('.sa-qrfloat[data-kind="big"]');
      if (fl) { fl.remove(); return true; }
      var q = L.att.pr.liveLayer.querySelector('.sa-qr');
      q.classList.toggle('on');
      L.updateQR();
      return true;
    }
    if (k === 'c' || k === 'C') {
      var order = ['side', 'bubble', 'off'];
      var i = order.indexOf(L.settings.chat.mode);
      L.setChatMode(order[(i + 1) % order.length]);
      return true;
    }
    if (k === 'x' || k === 'X') { L.clearChat(); return true; }
    return false;
  };
  /* コメントの表示のモードを変える（発表画面の左下のボタン・C キー） */
  L.setChatMode = function (mode) {
    if (!L.att) return;
    L.settings.chat.mode = mode;
    L.applyChatStyle();
    var name = (CHAT_MODES.filter(function (m) { return m[0] === mode; })[0] || [])[1] || mode;
    L.att.pr.flash(name + (mode === 'side' ? '（ドラッグで移動、端で大きさを変更）' : ''));
    L.saveSettings();
  };
  /* 画面に出ているコメント（流れる・吹き出し・チャット欄）をすべて消す。このあとのコメントは、これまでどおり出る */
  L.clearChat = function () {
    if (!L.att) return false;
    var layer = L.att.pr.liveLayer;
    var box = layer.querySelector('.sa-bubbles');
    if (box) { box.innerHTML = ''; layoutBubbles(box, L.settings.chat); }
    var ls = layer.querySelector('.sa-side .ls');
    if (ls) ls.innerHTML = '';
    L.att.lanes = [];
    L.att.pr.flash('画面上のコメントを消しました');
    return true;
  };
  /* いまのモードのボタンを光らせる */
  function markChatMode() {
    if (!L.att || !L.att.pr.hud) return;
    var mode = L.settings.chat.mode;
    L.att.pr.hud.querySelectorAll('[data-chatmode]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-chatmode') === mode); });
  }

  /* ほかのファイルから使うもの */
  LI.prepareSlide = prepareSlide;
  LI.CHAT_MODES = CHAT_MODES;
  LI.isSidePos = isSidePos;
})();
