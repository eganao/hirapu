/* ひらぷ：Firebase の読み込み（発表者のアプリと受講生ページで共通） */
(function () {
  'use strict';
  var SA = window.SA = window.SA || {};
  SA.fbLoad = function () {
    if (SA._fb) return SA._fb;
    var conf = window.SA_FIREBASE || {};
    // 動作確認用の模擬環境（通常は使わない）
    var emu = false, emuBase = '';
    try { emu = /[?&]emu=1/.test(location.search) || localStorage.getItem('sa-emu') === '1'; emuBase = emu ? (localStorage.getItem('sa-sdk-base') || '') : ''; } catch (e) { /* 無視 */ }
    var base = emuBase || conf.sdkBase || ('https://www.gstatic.com/firebasejs/' + (conf.sdkVersion || '13.4.0') + '/');
    SA._fb = Promise.all([
      import(base + 'firebase-app.js'),
      import(base + 'firebase-auth.js'),
      import(base + 'firebase-database.js')
    ]).then(function (m) {
      var A = m[0], AU = m[1], D = m[2];
      var app = A.initializeApp(conf.config);
      var auth = AU.getAuth(app), db = D.getDatabase(app);
      if (emu) {
        AU.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
        D.connectDatabaseEmulator(db, '127.0.0.1', 9000);
      }
      return { app: app, auth: auth, db: db, AU: AU, D: D, emu: emu };
    });
    SA._fb.catch(function () { SA._fb = null; });
    return SA._fb;
  };
  /* 日時の表示 */
  SA.fmtTime = function (ms, withDate) {
    var d = new Date(ms || 0), z = function (n) { return ('0' + n).slice(-2); };
    var t = z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
    return withDate ? d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()) + ' ' + t : t;
  };
  SA.REACTIONS = [['like', '👍', 'いいね'], ['clap', '👏', '拍手'], ['laugh', '😂', 'おもしろい'], ['wow', '😲', 'びっくり'], ['q', '❓', 'わからない'], ['idea', '💡', 'なるほど']];
  SA.REACTION_KEYS = ['like', 'q', 'idea']; // 受講生のスマホに出すもの（ほかは以前の記録の表示用）
  SA.reactionLabel = function (k) { for (var i = 0; i < SA.REACTIONS.length; i++) if (SA.REACTIONS[i][0] === k) return SA.REACTIONS[i][2]; return k; };
  SA.reactionEmoji = function (k) { for (var i = 0; i < SA.REACTIONS.length; i++) if (SA.REACTIONS[i][0] === k) return SA.REACTIONS[i][1]; return '👍'; };
})();
