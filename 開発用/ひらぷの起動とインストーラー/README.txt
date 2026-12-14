ひらぷの起動用のプログラム（ひらぷ.exe）とインストーラーの元のファイル

■ ファイル
  Launcher.cs     ひらぷ.exe（起動用のプログラム）
                  ・黒い窓（PowerShell）を出さずに app\server.ps1 を動かし（-NoBrowser を付ける）、
                    Microsoft Edge か Google Chrome の「アプリ」の窓（アドレス欄・タブのない窓）で開く
                  ・アプリの窓は、ひらぷ専用の設定（%LOCALAPPDATA%\hirapu\browser）で開く（ふだんのブラウザとは分ける）
                  ・アプリの窓をすべて閉じると、サーバーも止めて終わる。動いているあいだは通知領域にアイコンを出す
                  ・2回目に起動したときは、新しい窓を開くだけ
                  ・server.ps1 に使うポートを教えてもらう：環境変数 HIRAPU_PORTFILE のファイルに書いてもらう
                  ・記録：%LOCALAPPDATA%\hirapu\hirapu-log.txt
  Setup.cs        インストーラー（hirapu-<版>-setup.exe）とアンインストーラー（hirapu-uninstall.exe）
                  ・管理者の権限はいらない（%LOCALAPPDATA%\Programs\hirapu に入れる）
                  ・保存フォルダ（はじめは ドキュメント\ひらぷ）を選んでもらい「保存先.json」に書く。見本のスライドを写す
                  ・スタートメニュー・デスクトップの「ひらぷ」、Windows の「設定 → アプリ」に出す登録
                  ・入れ直すときは、保存先.json と Firebase の設定（firebase-config.js）を残す
                  ・アンインストールでは、保存したスライドは消さない
                  ・中身（公開版の zip）は、プログラムの後ろに付ける（公開版を作る.py が付ける）
  make_res.py     .exe に入れるアイコン・マニフェスト・版の情報（launcher.res・setup.res）を作る
  make_icon.py    アイコン（hirapu.ico）を作る（Pillow が必要）
  作る.py         ひらぷ.exe と hirapu-setup-stub.exe を作る
  hirapu.ico      アイコン

■ 作り方（Python 3）
  1. python 開発用\ひらぷの起動とインストーラー\作る.py
     → ひらぷのフォルダに ひらぷ.exe と hirapu.ico、このフォルダに hirapu-setup-stub.exe ができます
     （Windows では、Windows に入っている .NET Framework の C# コンパイラ csc.exe を使います。ほかに入れるものはありません）
  2. python 開発用\公開版を作る.py
     → 公開版\hirapu-<版>.zip と 公開版\hirapu-<版>-setup.exe ができます（公開版を作る.py は、作者の手元にだけあります）

  ・C# は 5 の書き方だけを使っています（Windows の csc.exe が C# 5 までなので）
  ・.NET Framework 4.5 以上で動きます（Windows 10・11 には入っています）
  ・電子署名はしていないので、はじめて起動したときに「Windows によって PC が保護されました」と出ることがあります
    （「詳細情報」→「実行」で起動できます）
