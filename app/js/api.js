/* ひらぷ：保存用サーバー（起動用ファイルが立ち上げるもの）とのやり取り */
(function () {
  'use strict';
  var SA = window.SA;

  function q(params) {
    return Object.keys(params).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]); }).join('&');
  }
  /* このタブの保存フォルダ：一覧を読んだとき・教材を開いたときに、サーバーが答えた保存フォルダを覚える。
     書き込むときに dd として送り、サーバーの保存フォルダが変わっていたら、書き込まずに断ってもらう
     （保存フォルダを変えたあと、前の保存フォルダで開いたタブが、新しいフォルダにある同じ名前の教材を上書きしないように） */
  var boundDir = '';
  function check(r) {
    if (!r.ok) return r.text().then(function (t) {
      var msg = t, o = null;
      try { o = JSON.parse(t); msg = o.error || t; } catch (e) { /* 文字のまま */ }
      var er = new Error(msg || ('HTTP ' + r.status)); er.status = r.status;
      if (o && o.dirChanged) {
        er.dirChanged = true;
        try { window.dispatchEvent(new CustomEvent('sa-dirchanged', { detail: { dir: o.dir || '' } })); } catch (e2) { /* 古いブラウザ */ }
      }
      if (o && o.missing) er.missing = true;
      if (o && o.presetChanged) er.presetChanged = true;
      throw er;
    });
    var ct = r.headers.get('content-type') || '';
    return ct.indexOf('json') >= 0 ? r.json() : r.text();
  }
  /* 答えた保存フォルダを、読み込んだもの（教材・一覧）に、JSON にはならない印として付ける */
  function withDir(r) {
    var d = r.headers.get('X-Jugyo-Dir');
    return check(r).then(function (o) {
      if (o && typeof o === 'object' && d != null) {
        try { Object.defineProperty(o, '_dataDir', { value: decodeURIComponent(d), enumerable: false, configurable: true }); } catch (e) { /* 付けられなくても続ける */ }
      }
      return o;
    });
  }
  function get(path, params) { return fetch('/api/' + path + (params ? '?' + q(params) : ''), { cache: 'no-store' }).then(withDir); }
  function post(path, params, body, type) {
    params = params || {};
    if (boundDir && params.dd == null) params.dd = boundDir;
    return fetch('/api/' + path + '?' + q(params), { method: 'POST', headers: { 'Content-Type': type || 'application/json; charset=utf-8' }, body: body == null ? '' : body }).then(check);
  }

  SA.api = {
    // 読み込んだもの（一覧・教材）の保存フォルダを、このタブの保存フォルダにする（古いサーバーで印がないときは確かめない）
    bindDir: function (o) { boundDir = (o && o._dataDir) || ''; },
    boundDir: function () { return boundDir; },
    ping: function () { return get('ping'); },
    list: function () { return get('projects'); },
    load: function (name) { return get('project', { name: name }); },
    save: function (name, project) { return post('project', { name: name }, JSON.stringify(project)); },
    create: function (name, project) { return post('project', { name: name, create: 1 }, JSON.stringify(project)); },
    rename: function (from, to) { return post('rename', { from: from, to: to }); },
    duplicate: function (from, to) { return post('duplicate', { from: from, to: to }); },
    remove: function (name) { return post('remove', { name: name }); },
    upload: function (name, blob, filename) { return post('asset', { name: name, file: filename }, blob, 'application/octet-stream'); },
    // ほかの教材の画像・動画を、サーバーの中で直接写す（同じものがもう写してあれば、それを使う）。{ src } を返す
    copyAsset: function (from, to, file) { return post('asset-copy', { from: from, to: to, file: file }); },
    // PowerPointの取り込み：一時フォルダに画像を集めてから、名前を確かめて一度に教材にする
    importAsset: function (token, blob, filename) { return post('import-asset', { token: token, file: filename }, blob, 'application/octet-stream'); },
    importCommit: function (token, name, project) { return post('import-commit', { token: token, name: name }, JSON.stringify(project)); },
    importCancel: function (token) { return post('import-cancel', { token: token }); },
    // プリセット：読んだときの版（X-Preset-Ver）を、JSON にはならない印 _ver として付ける。
    // 書くときに ver で送ると、そのあとでほかの保存が書き換えていたら、サーバーは書かずに断る（409、presetChanged）
    presets: function () {
      return fetch('/api/presets', { cache: 'no-store' }).then(function (r) {
        var v = r.headers.get('X-Preset-Ver');
        return withDir(r).then(function (o) {
          if (o && typeof o === 'object' && v) { try { Object.defineProperty(o, '_ver', { value: v, enumerable: false, configurable: true }); } catch (e) { /* 付けられなくても続ける */ } }
          return o;
        });
      });
    },
    savePresets: function (obj, ver) { return post('presets', ver ? { ver: ver } : null, JSON.stringify(obj)); },
    writeFile: function (name, filename, text) { return post('export', { name: name, file: filename }, text, 'text/plain; charset=utf-8'); },
    openFolder: function (name) { return post('open', name ? { name: name } : null); },
    // 保存フォルダ：いまの場所と候補／フォルダを選ぶ画面／選んだフォルダを確かめる／変える（mode：move・use・keep）
    // 保存フォルダ。withCandidates のときは、Google ドライブ・OneDrive などの候補も調べる
    dataDir: function (withCandidates) { return get('datadir', withCandidates ? { candidates: 1 } : null); },
    pickFolder: function (start) { return post('datadir-pick', start ? { start: start } : null); },
    checkDataDir: function (path) { return post('datadir-check', { path: path }); },
    setDataDir: function (path, mode) { return post('datadir-set', { path: path || '', mode: mode }); },
    // 使っていない画像・動画：教材ごとの一覧と、「_削除済み」への片付け
    unusedAssets: function () { return get('assets-unused'); },
    cleanAssets: function (name, files, stamp) { return post('assets-cleanup', { name: name, stamp: stamp || '' }, JSON.stringify(files)); },
    assetBase: function (name) { return '/files/' + encodeURIComponent(name) + '/'; }
  };

  /* 保存用の名前に使えない文字を置き換える */
  SA.safeName = function (s) {
    return String(s || '').replace(/[\\\/:*?"<>|]/g, '＿').replace(/^\.+/, '').replace(/[\s　]+$/g, '').replace(/^[\s　]+/g, '').slice(0, 80);
  };
})();
