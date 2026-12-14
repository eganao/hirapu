# ひらぷ：保存用の小さなサーバー
# 「ひらぷ.exe」から起動します（窓は出さずに動き、アプリの窓を閉じると止まります）。
# 予備の「app\ひらぷを起動（予備）.bat」から起動したときは黒い窓が開き、この窓を閉じるとアプリが止まります。
# パソコンの中だけで動き（http://localhost）、外からはつながりません。

# -NoBrowser：ブラウザを開かない（ひらぷ.exe が、自分でアプリの窓を開くため）
param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$AppDir = $PSScriptRoot
$Root = Split-Path -Parent $AppDir
$Utf8 = New-Object System.Text.UTF8Encoding($false)
# パスをつなぐ。PowerShell の Join-Path は、アプリを起動したあとにつながったドライブ（USB メモリ・クラウドのドライブなど）で
# エラーになることがあるので、同じ名前で .NET の Path.Combine を使う（このファイルの中の Join-Path は、すべてこれになる）
function Join-Path([string]$Path, [string]$ChildPath) { return [IO.Path]::Combine($Path, $ChildPath) }
# ひらぷ.exe に、使うポートを知らせる（環境変数 HIRAPU_PORTFILE で指定されたファイルに番号を書く）
function Write-PortFile([int]$p) { if ($env:HIRAPU_PORTFILE) { try { [IO.File]::WriteAllText($env:HIRAPU_PORTFILE, [string]$p, $Utf8) } catch {} } }

# ---------- 保存フォルダ ----------
# はじめは「（アプリのフォルダ）\スライド」。一覧画面の「保存フォルダを変更する」で変えると「保存先.json」に覚えておく
# （インストーラーで入れたときは、インストーラーで選んだフォルダを「保存先.json」に書いておく）
# （Google ドライブ・OneDrive などのパソコン用アプリで同期しているフォルダも選べる）。
# 変えたフォルダでは、プリセットもそのフォルダの「_プリセット」に置く（ほかのパソコンからも同じプリセットを使えるように）。
$DefaultSlidesDir = Join-Path $Root 'スライド'
$DefaultPresetDir = Join-Path $Root 'プリセット'
$ConfigFile = Join-Path $Root '保存先.json'
$MarkerName = '授業用スライドアプリの保存フォルダ.txt'   # 前の名前のまま（前の版で作った保存フォルダも見分けられるように）
function Same-Path([string]$a, [string]$b) { return [string]::Equals($a.TrimEnd('\'), $b.TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase) }
function Under-Path([string]$child, [string]$parent) { return $child.TrimEnd('\').StartsWith($parent.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase) }
function Presets-For([string]$dir) {
  if (Same-Path $dir $DefaultSlidesDir) { return $DefaultPresetDir }
  return [IO.Path]::Combine($dir, '_プリセット')
}
# 保存先.json は、パソコンごとに覚える（アプリのフォルダを OneDrive などで何台かのパソコンと同期していても、
# パソコンによってドライブの文字などが違ってかまわないように）：{ "dataDirs": { "パソコンの名前": "フォルダ"（""＝はじめの場所） } }
$PcName = [string]$env:COMPUTERNAME
function Read-DataConfig {
  $h = @{}
  try {
    if ([IO.File]::Exists($ConfigFile)) {
      $cfg = [IO.File]::ReadAllText($ConfigFile, $Utf8) | ConvertFrom-Json
      if ($cfg.dataDirs) { foreach ($pp in $cfg.dataDirs.PSObject.Properties) { $h[$pp.Name] = [string]$pp.Value } }
    }
  } catch { Write-Host ('  保存先.json を読めませんでした：' + $_.Exception.Message) }
  return $h
}
$SlidesDir = $DefaultSlidesDir
$cfgMap = Read-DataConfig
if ($cfgMap.ContainsKey($PcName) -and $cfgMap[$PcName]) { $SlidesDir = $cfgMap[$PcName] }
$PresetDir = Presets-For $SlidesDir
$TrashDir = [IO.Path]::Combine($SlidesDir, '_削除済み')
$CountCache = @{}   # 一覧の枚数：ファイルが変わっていなければ数え直さない
# 選んだ保存フォルダが見つからない（Google ドライブなどがまだつながっていない）ときは、作らずに知らせる（別の場所に保存してしまわないように）
if ((Same-Path $SlidesDir $DefaultSlidesDir) -or [IO.Directory]::Exists($SlidesDir)) {
  [void][IO.Directory]::CreateDirectory($SlidesDir)
  [void][IO.Directory]::CreateDirectory($PresetDir)
}
try { $Host.UI.RawUI.WindowTitle = 'ひらぷ（この窓を閉じると終了します）' } catch {}

# ---------- 使うポートを決める（すでに起動していればブラウザを開くだけ） ----------
$listener = $null
$port = 0
foreach ($p in 8765..8790) {
  try {
    $wc = New-Object Net.WebClient
    $wc.Encoding = $Utf8
    $pong = $wc.DownloadString("http://localhost:$p/api/ping")
    if ($pong -match 'jugyo-slide') {
      Write-Host "すでに起動しています（http://localhost:$p/）"
      Write-PortFile $p
      if (-not $NoBrowser) { Start-Process "http://localhost:$p/" }
      Start-Sleep -Seconds 2
      exit
    }
  } catch {}
  $l = New-Object Net.HttpListener
  $l.Prefixes.Add("http://localhost:$p/")
  try { $l.Start(); $listener = $l; $port = $p; break } catch { try { $l.Close() } catch {} }
}
if (-not $listener) {
  Write-Host 'サーバーを起動できませんでした（8765～8790番のポートが使えませんでした）。'
  Write-Host 'パソコンを再起動してから、もう一度試してください。直らない場合は、この画面を写真に撮って知らせてください。'
  Read-Host 'Enterキーで閉じます'
  exit
}

$Mime = @{
  '.html' = 'text/html; charset=utf-8'; '.htm' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'; '.txt' = 'text/plain; charset=utf-8'
  '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'; '.gif' = 'image/gif'; '.webp' = 'image/webp'
  '.svg' = 'image/svg+xml'; '.bmp' = 'image/bmp'; '.ico' = 'image/x-icon'; '.woff2' = 'font/woff2'; '.woff' = 'font/woff'
  '.pdf' = 'application/pdf'; '.mp4' = 'video/mp4'; '.mp3' = 'audio/mpeg'
  '.m4v' = 'video/mp4'; '.webm' = 'video/webm'; '.mov' = 'video/quicktime'; '.ogv' = 'video/ogg'
}

# ---------- 返事を送る ----------
function Send-Bytes($res, [byte[]]$bytes, [string]$type, [int]$code = 200) {
  $res.StatusCode = $code
  $res.ContentType = $type
  $res.Headers.Add('Cache-Control', 'no-store')
  $res.ContentLength64 = $bytes.Length
  if ($bytes.Length -gt 0) { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
  $res.OutputStream.Close()
}
function Send-Text($res, [string]$text, [string]$type, [int]$code = 200) { Send-Bytes $res ($Utf8.GetBytes($text)) $type $code }

# ---------- 大きなファイル（動画など）の送り受け ----------
# この窓（サーバー）は、届いた頼みを1つずつ順に片付ける。動画のような大きなファイルの送り受けを
# ここで続けると、そのあいだ保存などが待たされるので、ファイルの送り受けだけは別の働き手（スレッド）に任せる。
# 準備できなかったとき（$script:IoOk が $false）は、これまでどおりこの窓で送り受けする。
$script:IoOk = $false
try {
  Add-Type -IgnoreWarnings -TypeDefinition @"
using System;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
public static class JugyoIO {
  public static void SendFile(HttpListenerResponse res, string path, long start, long count) {
    ThreadPool.QueueUserWorkItem(delegate(object state) {
      FileStream fs = null;
      try {
        fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 65536);
        fs.Seek(start, SeekOrigin.Begin);
        byte[] buf = new byte[65536];
        long left = count;
        Stream os = res.OutputStream;
        while (left > 0) {
          int want = (int)Math.Min(65536L, left);
          int n = fs.Read(buf, 0, want);
          if (n <= 0) break;
          os.Write(buf, 0, n);
          left -= n;
        }
        os.Close();
      } catch (Exception) {
        try { res.Abort(); } catch (Exception) { }
      } finally {
        if (fs != null) { try { fs.Dispose(); } catch (Exception) { } }
      }
    });
  }
  public static void ReceiveFile(HttpListenerContext ctx, string path, string okJson) {
    ThreadPool.QueueUserWorkItem(delegate(object state) {
      HttpListenerResponse res = ctx.Response;
      bool ok = false;
      try {
        using (FileStream fs = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.None, 65536)) {
          ctx.Request.InputStream.CopyTo(fs, 65536);
        }
        ok = true;
        WriteJson(res, 200, okJson);
      } catch (Exception e) {
        if (!ok) { try { File.Delete(path); } catch (Exception) { } }
        try { WriteJson(res, 500, "{\"error\":\"" + Esc(e.Message) + "\"}"); }
        catch (Exception) { try { res.Abort(); } catch (Exception) { } }
      }
    });
  }
  static void WriteJson(HttpListenerResponse res, int code, string json) {
    byte[] b = new UTF8Encoding(false).GetBytes(json);
    res.StatusCode = code;
    res.ContentType = "application/json; charset=utf-8";
    res.Headers.Add("Cache-Control", "no-store");
    res.ContentLength64 = b.Length;
    res.OutputStream.Write(b, 0, b.Length);
    res.OutputStream.Close();
  }
  static string Esc(string s) {
    StringBuilder sb = new StringBuilder();
    foreach (char c in (s ?? "")) {
      if (c == '\\' || c == '"') { sb.Append('\\'); sb.Append(c); }
      else if (c < ' ') { sb.Append(' '); }
      else { sb.Append(c); }
    }
    return sb.ToString();
  }
}
"@
  $script:IoOk = $true
} catch {}

# スライドの画像・動画を送る。動画は、ブラウザーが求めた部分だけを少しずつ送る
# （送るのは別の働き手に任せるので、送っているあいだも保存などはすぐ進む）
function Send-File($req, $res, [string]$file, [string]$type) {
  $fs = [IO.File]::Open($file, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  try {
    $len = [long]$fs.Length
    $start = [long]0
    $end = $len - 1
    $partial = $false
    $range = $req.Headers['Range']
    if ($range -and ($range -match '^bytes=(\d*)-(\d*)$')) {
      $a = $Matches[1]
      $b = $Matches[2]
      if ($a -ne '') {
        $start = [long]$a
        if ($b -ne '') { $end = [Math]::Min([long]$b, $len - 1) }
      } elseif ($b -ne '') {
        $start = [Math]::Max([long]0, $len - [long]$b)
      }
      if (($end - $start + 1) -gt 4194304) { $end = $start + 4194303 }
      $partial = $true
    }
    if ($partial -and ($start -ge $len -or $end -lt $start)) {
      $res.StatusCode = 416
      $res.Headers.Add('Content-Range', ('bytes */' + $len))
      $res.ContentLength64 = 0
      $res.OutputStream.Close()
      return
    }
    $res.StatusCode = 200
    if ($partial) {
      $res.StatusCode = 206
      $res.Headers.Add('Content-Range', ('bytes ' + $start + '-' + $end + '/' + $len))
    }
    $res.ContentType = $type
    $res.Headers.Add('Accept-Ranges', 'bytes')
    $res.Headers.Add('Cache-Control', 'no-store')
    $count = [long]($end - $start + 1)
    if ($len -eq 0) { $count = [long]0 }
    $res.ContentLength64 = $count
    if ($script:IoOk -and $count -gt 0) {
      # 中身を送るのは別の働き手に任せる（ファイルは向こうで開き直す）
      $fs.Dispose()
      $fs = $null
      [JugyoIO]::SendFile($res, $file, $start, $count)
      return
    }
    [void]$fs.Seek($start, [IO.SeekOrigin]::Begin)
    $buf = New-Object byte[] 65536
    $left = $count
    try {
      while ($left -gt 0) {
        $want = [int][Math]::Min([long]65536, $left)
        $n = $fs.Read($buf, 0, $want)
        if ($n -le 0) { break }
        $res.OutputStream.Write($buf, 0, $n)
        $left = $left - $n
      }
      $res.OutputStream.Close()
    } catch {
      # ブラウザーが途中で読むのをやめたとき（動画の再生位置を変えたときなど）。何もしない
      try { $res.Abort() } catch {}
    }
  } finally {
    if ($null -ne $fs) { $fs.Dispose() }
  }
}

# ---------- 保存フォルダの窓を、いちばん前に出す ----------
$script:FgOk = $false
try {
  Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class JugyoFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr pid);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void Front(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    IntPtr fg = GetForegroundWindow();
    uint ft = GetWindowThreadProcessId(fg, IntPtr.Zero);
    uint me = GetCurrentThreadId();
    bool att = ft != 0 && ft != me && AttachThreadInput(me, ft, true);
    SetForegroundWindow(h);
    BringWindowToTop(h);
    if (att) AttachThreadInput(me, ft, false);
    if (GetForegroundWindow() != h) {
      keybd_event(0x12, 0, 0, UIntPtr.Zero);
      keybd_event(0x12, 0, 2, UIntPtr.Zero);
      SetForegroundWindow(h);
      BringWindowToTop(h);
    }
  }
}
"@
  $script:FgOk = $true
} catch {}

function Find-FolderWindow($shell, [string]$full) {
  if ($null -eq $shell) { return [IntPtr]::Zero }
  try {
    foreach ($w in @($shell.Windows())) {
      try {
        $p = [string]$w.Document.Folder.Self.Path
        if ($p -and ($p.TrimEnd('\') -ieq $full)) { return [IntPtr][long]$w.HWND }
      } catch {}
    }
  } catch {}
  return [IntPtr]::Zero
}
function Open-Folder([string]$dir) {
  $full = [IO.Path]::GetFullPath($dir).TrimEnd('\')
  $shell = $null
  try { $shell = New-Object -ComObject Shell.Application } catch {}
  # すでに開いていれば、その窓を前に出す（同じ窓をいくつも開かない）
  $h = Find-FolderWindow $shell $full
  if ($h -eq [IntPtr]::Zero) {
    Start-Process explorer.exe -ArgumentList ('"' + $full + '"')
    for ($i = 0; $i -lt 40; $i++) {
      Start-Sleep -Milliseconds 100
      $h = Find-FolderWindow $shell $full
      if ($h -ne [IntPtr]::Zero) { break }
    }
  }
  if ($h -ne [IntPtr]::Zero -and $script:FgOk) { try { [JugyoFg]::Front($h) } catch {} }
}
function Send-Json($res, $obj, [int]$code = 200) {
  $json = ConvertTo-Json -InputObject $obj -Depth 6 -Compress
  Send-Text $res $json 'application/json; charset=utf-8' $code
}
function Send-Error($res, [string]$msg, [int]$code = 400) { Send-Json $res @{ error = $msg } $code }
# プリセットの版：ファイルの中身から作る印（ファイルがなければ '0'）。読んだあとにほかの保存が書き換えたかを確かめるのに使う
function Get-PresetVer([string]$file) {
  if (-not [IO.File]::Exists($file)) { return '0' }
  $sha = [Security.Cryptography.SHA256]::Create()
  try { return [BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($file))).Replace('-', '') }
  finally { $sha.Dispose() }
}

function Read-BodyBytes($req) {
  $ms = New-Object IO.MemoryStream
  $req.InputStream.CopyTo($ms)
  return , $ms.ToArray()
}
function Read-BodyText($req) { return $Utf8.GetString((Read-BodyBytes $req)) }

function Parse-Query([string]$raw) {
  $q = @{}
  $i = $raw.IndexOf('?')
  if ($i -lt 0) { return $q }
  foreach ($pair in $raw.Substring($i + 1).Split('&')) {
    if (-not $pair) { continue }
    $kv = $pair.Split([char[]]@('='), 2)
    $k = [Uri]::UnescapeDataString($kv[0].Replace('+', ' '))
    $v = ''
    if ($kv.Length -gt 1) { $v = [Uri]::UnescapeDataString($kv[1].Replace('+', ' ')) }
    $q[$k] = $v
  }
  return $q
}

# ---------- 名前・場所 ----------
function Test-Name([string]$name) {
  if (-not $name) { return $false }
  if ($name.Trim() -eq '') { return $false }
  if ($name.IndexOfAny([char[]]'\/:*?"<>|') -ge 0) { return $false }
  if ($name.StartsWith('.') -or $name.StartsWith('_')) { return $false }
  if ($name.Length -gt 120) { return $false }
  return $true
}
function Project-Dir([string]$name) { return Join-Path $SlidesDir $name }

# ---------- 保存フォルダの変更 ----------
function Project-Names([string]$dir) {
  $out = New-Object System.Collections.ArrayList
  if (-not [IO.Directory]::Exists($dir)) { return , $out }
  foreach ($d in [IO.Directory]::GetDirectories($dir)) {
    $n = [IO.Path]::GetFileName($d)
    if ($n.StartsWith('_') -or $n.StartsWith('.')) { continue }
    if ([IO.File]::Exists([IO.Path]::Combine($d, 'project.json'))) { [void]$out.Add($n) }
  }
  return , $out
}
function Has-SlideData([string]$dir) {
  if (-not [IO.Directory]::Exists($dir)) { return $false }
  if ([IO.File]::Exists([IO.Path]::Combine($dir, $MarkerName))) { return $true }
  return ((Project-Names $dir).Count -gt 0)
}
# 選んだフォルダから、実際に保存するフォルダを決める。
# 空のフォルダ・まだないフォルダ・スライドの入っているフォルダはそのまま。ほかのものが入っているフォルダやドライブの一番上は、中に「ひらぷ」を作る
function Resolve-DataTarget([string]$picked) {
  $full = [IO.Path]::GetFullPath($picked)
  $top = [IO.Path]::GetPathRoot($full)
  $full = $full.TrimEnd('\')
  if (Same-Path $full $top) { return [IO.Path]::Combine($top, 'ひらぷ') }
  if (-not [IO.Directory]::Exists($full)) { return $full }
  if (Has-SlideData $full) { return $full }
  if ([IO.Directory]::GetFileSystemEntries($full).Length -eq 0) { return $full }
  return [IO.Path]::Combine($full, 'ひらぷ')
}
function Check-DataTarget([string]$picked) {
  if (-not $picked) { throw 'フォルダが選ばれていません' }
  $t = Resolve-DataTarget $picked
  if (Same-Path $t $SlidesDir) { throw 'いまの保存フォルダと同じです' }
  if (Under-Path $t $SlidesDir) { throw 'いまの保存フォルダの中には移せません。別のフォルダを選んでください' }
  if (Under-Path $SlidesDir $t) { throw 'いまの保存フォルダを中に含むフォルダは選べません。別のフォルダを選んでください' }
  if ((Same-Path $t $AppDir) -or (Under-Path $t $AppDir)) { throw 'アプリ本体（app）のフォルダの中は選べません' }
  return $t
}
function Save-DataConfig([string]$dir) {
  $h = Read-DataConfig
  $v = ''
  if (-not (Same-Path $dir $DefaultSlidesDir)) { $v = $dir }
  $h[$PcName] = $v
  [IO.File]::WriteAllText($ConfigFile, (ConvertTo-Json -InputObject @{ dataDirs = $h } -Depth 3), $Utf8)
}
# フォルダの中のファイルの数と大きさ（写し終わったあとに、もとと同じか確かめる。PowerPoint の取り込み途中の一時フォルダは数えない）
function Measure-Files([string]$dir) {
  $n = 0
  $b = [long]0
  if (-not [IO.Directory]::Exists($dir)) { return @{ files = 0; bytes = [long]0 } }
  $stack = New-Object System.Collections.Stack
  $stack.Push($dir)
  while ($stack.Count -gt 0) {
    $d = [string]$stack.Pop()
    foreach ($f in [IO.Directory]::GetFiles($d)) { $n++; $b += (New-Object IO.FileInfo $f).Length }
    foreach ($s in [IO.Directory]::GetDirectories($d)) {
      if ([IO.Path]::GetFileName($s).StartsWith('.import-')) { continue }
      $stack.Push($s)
    }
  }
  return @{ files = $n; bytes = $b }
}
# フォルダを写す（Windows に入っている robocopy を使う。8 以上は失敗）
function Run-Robocopy([string]$src, [string]$dst, [string[]]$extra) {
  $code = 16
  # 最後の「\」は取る（robocopy では「"C:\"」の「\"」が、引用符の文字として扱われるため）
  $src = $src.TrimEnd('\')
  $dst = $dst.TrimEnd('\')
  # 属性まで写せない場所（クラウドのドライブなど）では、中身と時刻だけで写し直す
  foreach ($opt in @(@('/COPY:DAT', '/DCOPY:T'), @('/COPY:DT'))) {
    $a = @(('"' + $src + '"'), ('"' + $dst + '"'), '/E') + $opt + @('/R:1', '/W:1', '/NP', '/NFL', '/NDL', '/NJH', '/NJS', '/XD', '.import-*')
    if ($extra) { $a += $extra }
    $p = Start-Process -FilePath 'robocopy.exe' -ArgumentList $a -NoNewWindow -Wait -PassThru
    $code = [int]$p.ExitCode
    if ($code -lt 8) { break }
  }
  return $code
}
# フォルダを選ぶ画面（Windows の画面。別の PowerShell で開き、選んだ場所をファイルで受け取る）。
# Word などで「名前を付けて保存」するときと同じ形の画面（エクスプローラーと同じ見た目・左にクイックアクセスや Google ドライブ）で選ぶ。
# その画面を出せないとき（Add-Type が使えないパソコンなど）は、前の形（フォルダの木の画面）を出す
$FolderPickerCs = @'
using System;
using System.Runtime.InteropServices;
public static class JugyoFolderPicker {
  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
  private class FileOpenDialogRCW { }
  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IFileDialog {
    [PreserveSig] int Show(IntPtr parent);
    void SetFileTypes(uint cFileTypes, IntPtr rgFilterSpec);
    void SetFileTypeIndex(uint iFileType);
    void GetFileTypeIndex(out uint piFileType);
    void Advise(IntPtr pfde, out uint pdwCookie);
    void Unadvise(uint dwCookie);
    void SetOptions(uint fos);
    void GetOptions(out uint pfos);
    void SetDefaultFolder(IShellItem psi);
    void SetFolder(IShellItem psi);
    void GetFolder(out IShellItem ppsi);
    void GetCurrentSelection(out IShellItem ppsi);
    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);
    void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);
    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);
    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);
    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);
    void GetResult(out IShellItem ppsi);
    void AddPlace(IShellItem psi, int fdap);
    void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string pszDefaultExtension);
    void Close(int hr);
    void SetClientGuid(ref Guid guid);
    void ClearClientData();
    void SetFilter(IntPtr pFilter);
  }
  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IShellItem {
    void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
    void GetParent(out IShellItem ppsi);
    void GetDisplayName(uint sigdnName, out IntPtr ppszName);
    void GetAttributes(uint sfgaoMask, out uint psfgaoAttribs);
    void Compare(IShellItem psi, uint hint, out int piOrder);
  }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  private static extern void SHCreateItemFromParsingName(string pszPath, IntPtr pbc, ref Guid riid, out IShellItem ppv);
  // 選んだフォルダの場所を返す。やめたときは null
  public static string Pick(IntPtr owner, string title, string start) {
    IFileDialog dlg = (IFileDialog)new FileOpenDialogRCW();
    try {
      uint opts;
      dlg.GetOptions(out opts);
      // FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | FOS_NOCHANGEDIR
      dlg.SetOptions(opts | 0x20 | 0x40 | 0x800 | 0x8);
      if (!string.IsNullOrEmpty(title)) dlg.SetTitle(title);
      if (!string.IsNullOrEmpty(start)) {
        try {
          Guid iid = typeof(IShellItem).GUID;
          IShellItem si;
          SHCreateItemFromParsingName(start, IntPtr.Zero, ref iid, out si);
          dlg.SetFolder(si);
        } catch { }
      }
      int hr = dlg.Show(owner);
      if (hr != 0) return null;
      IShellItem res;
      dlg.GetResult(out res);
      IntPtr p;
      res.GetDisplayName(0x80058000, out p);
      try { return Marshal.PtrToStringUni(p); } finally { Marshal.FreeCoTaskMem(p); }
    } finally { Marshal.ReleaseComObject(dlg); }
  }
}
'@
function Pick-Folder([string]$start) {
  $tmp = [IO.Path]::Combine([IO.Path]::GetTempPath(), ('jugyo-pick-' + [Guid]::NewGuid().ToString('N') + '.txt'))
  $st = ''
  if ($start -and [IO.Directory]::Exists($start)) { $st = $start.Replace("'", "''") }
  $tq = $tmp.Replace("'", "''")
  $title = 'スライドを保存するフォルダを選んでください（Google ドライブや OneDrive の中のフォルダも選べます）'
  # 別のパソコン用の窓（STA）で出す。結果は一時ファイルに書いてもらう
  $code = "Add-Type -AssemblyName System.Windows.Forms`r`n" +
    "`$o = New-Object System.Windows.Forms.Form`r`n" +
    "`$o.TopMost = `$true; `$o.ShowInTaskbar = `$false; `$o.StartPosition = 'CenterScreen'; `$o.Width = 1; `$o.Height = 1; `$o.Opacity = 0`r`n" +
    "`$o.Show(); `$o.Activate()`r`n" +
    "`$picked = `$null; `$shown = `$false`r`n" +
    "try {`r`n" +
    "Add-Type -TypeDefinition @'`r`n" + $FolderPickerCs + "`r`n'@`r`n" +
    "`$picked = [JugyoFolderPicker]::Pick(`$o.Handle, '" + $title + "', '" + $st + "')`r`n" +
    "`$shown = `$true`r`n" +
    "} catch { `$shown = `$false }`r`n" +
    "if (-not `$shown) {`r`n" +
    "`$d = New-Object System.Windows.Forms.FolderBrowserDialog`r`n" +
    "`$d.Description = '" + $title + "'`r`n" +
    "`$d.ShowNewFolderButton = `$true`r`n" +
    "if ('" + $st + "') { `$d.SelectedPath = '" + $st + "' }`r`n" +
    "if (`$d.ShowDialog(`$o) -eq [System.Windows.Forms.DialogResult]::OK) { `$picked = `$d.SelectedPath }`r`n" +
    "}`r`n" +
    "if (`$picked) { [IO.File]::WriteAllText('" + $tq + "', `$picked, (New-Object System.Text.UTF8Encoding(`$false))) }`r`n" +
    "`$o.Close()`r`n"
  $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($code))
  $p = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $enc) -WindowStyle Hidden -Wait -PassThru
  if ([IO.File]::Exists($tmp)) {
    $r = [IO.File]::ReadAllText($tmp, $Utf8)
    try { [IO.File]::Delete($tmp) } catch {}
    return $r.Trim()
  }
  return ''
}
# 保存フォルダの候補（Google ドライブ・OneDrive・Dropbox のパソコン用アプリのフォルダ）
function Get-CloudCandidates {
  $out = New-Object System.Collections.ArrayList
  $seen = @{}
  $add = {
    param($kind, $label, $base)
    if (-not $base -or -not [IO.Directory]::Exists($base)) { return }
    $k = $base.TrimEnd('\').ToLower()
    if ($seen.ContainsKey($k)) { return }
    $seen[$k] = $true
    [void]$out.Add(@{ kind = $kind; label = $label; base = $base; path = [IO.Path]::Combine($base, 'ひらぷ') })
  }
  foreach ($dr in [IO.DriveInfo]::GetDrives()) {
    try {
      if ($dr.DriveType -ne [IO.DriveType]::Fixed -and $dr.DriveType -ne [IO.DriveType]::Network) { continue }
      if (-not $dr.IsReady) { continue }
      foreach ($nm in @('マイドライブ', 'My Drive')) { & $add 'google' 'Google ドライブ' ([IO.Path]::Combine($dr.RootDirectory.FullName, $nm)) }
    } catch {}
  }
  foreach ($nm in @('マイドライブ', 'My Drive', 'Google Drive', 'Google ドライブ')) { & $add 'google' 'Google ドライブ' ([IO.Path]::Combine($env:USERPROFILE, $nm)) }
  & $add 'onedrive' 'OneDrive（個人用）' $env:OneDriveConsumer
  & $add 'onedrive' 'OneDrive（大学・職場）' $env:OneDriveCommercial
  & $add 'onedrive' 'OneDrive' $env:OneDrive
  & $add 'dropbox' 'Dropbox' ([IO.Path]::Combine($env:USERPROFILE, 'Dropbox'))
  [void]$out.Add(@{ kind = 'local'; label = 'このパソコンの中（アプリのフォルダ）'; base = $Root; path = $DefaultSlidesDir })
  return , $out
}
# 2つのファイルの中身が同じか（大きさが同じときだけ、中身のハッシュを比べる）
function Test-SameFile([string]$a, [string]$b) {
  $fa = New-Object IO.FileInfo $a
  $fb = New-Object IO.FileInfo $b
  if ($fa.Length -ne $fb.Length) { return $false }
  $sha = [Security.Cryptography.SHA256]::Create()
  try {
    $s1 = [IO.File]::OpenRead($a)
    try { $h1 = [Convert]::ToBase64String($sha.ComputeHash($s1)) } finally { $s1.Dispose() }
    $s2 = [IO.File]::OpenRead($b)
    try { $h2 = [Convert]::ToBase64String($sha.ComputeHash($s2)) } finally { $s2.Dispose() }
  } finally { $sha.Dispose() }
  return ($h1 -eq $h2)
}
function Inside([string]$base, [string]$path) {
  $b = [IO.Path]::GetFullPath($base).TrimEnd('\') + '\'
  $f = [IO.Path]::GetFullPath($path)
  return $f.StartsWith($b, [StringComparison]::OrdinalIgnoreCase)
}
function To-Ms([datetime]$t) { return [long](($t - (New-Object DateTime 1970, 1, 1, 0, 0, 0, ([DateTimeKind]::Utc))).TotalMilliseconds) }

function Write-TextSafe([string]$path, [string]$text) {
  $tmp = $path + '.tmp'
  [IO.File]::WriteAllText($tmp, $text, $Utf8)
  if ([IO.File]::Exists($path)) {
    try { [IO.File]::Replace($tmp, $path, $null) }
    catch { [IO.File]::Copy($tmp, $path, $true); [IO.File]::Delete($tmp) }
  } else { [IO.File]::Move($tmp, $path) }
}

function Backup-Project([string]$dir) {
  $file = Join-Path $dir 'project.json'
  if (-not [IO.File]::Exists($file)) { return }
  $bdir = Join-Path $dir '.backup'
  [void][IO.Directory]::CreateDirectory($bdir)
  try { (Get-Item -LiteralPath $bdir -Force).Attributes = 'Directory,Hidden' } catch {}
  $list = @(Get-ChildItem -LiteralPath $bdir -Filter 'project-*.json' -Force | Sort-Object Name)
  $need = $true
  if ($list.Count -gt 0) {
    $last = $list[$list.Count - 1]
    # 間隔は、バックアップの名前に入れた作成時刻で判断する（コピーすると更新時刻が元のファイルのものになるため）
    $t = $null
    if ($last.Name -match '^project-(\d{8}-\d{6})') {
      try { $t = [datetime]::ParseExact($Matches[1], 'yyyyMMdd-HHmmss', [Globalization.CultureInfo]::InvariantCulture) } catch { $t = $null }
    }
    if ($null -eq $t) { $t = $last.LastWriteTime }
    $age = ((Get-Date) - $t).TotalMinutes
    if ($age -ge 0 -and $age -lt 10) { $need = $false }
  }
  if ($need) {
    $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
    $dest = Join-Path $bdir "project-$stamp.json"
    [IO.File]::Copy($file, $dest, $true)
    try { [IO.File]::SetLastWriteTime($dest, (Get-Date)) } catch {}
    $list = @(Get-ChildItem -LiteralPath $bdir -Filter 'project-*.json' -Force | Sort-Object Name)
    if ($list.Count -gt 40) { $list | Select-Object -First ($list.Count - 40) | ForEach-Object { try { Remove-Item -LiteralPath $_.FullName -Force } catch {} } }
  }
}

# ---------- 使っていない画像・動画 ----------
# 教材の assets フォルダの中で、今の内容（project.json）にも、少し前の状態（.backup の中のファイル）にも名前が出てこないもの。
# ・project.json がないとき、読めないファイルがあったときは、何も「使っていない」としない（片付けすぎないように）
# ・加えてから1時間たっていないファイルは、貼り付けや取り込みの途中かもしれないので残す
function Get-UnusedAssets([string]$dir) {
  $out = New-Object System.Collections.ArrayList
  $adir = Join-Path $dir 'assets'
  $pj = Join-Path $dir 'project.json'
  if (-not [IO.Directory]::Exists($adir)) { return , $out }
  if (-not [IO.File]::Exists($pj)) { return , $out }
  $texts = New-Object System.Collections.ArrayList
  try {
    [void]$texts.Add([IO.File]::ReadAllText($pj, $Utf8))
    $bdir = Join-Path $dir '.backup'
    if ([IO.Directory]::Exists($bdir)) {
      foreach ($b in [IO.Directory]::GetFiles($bdir)) { [void]$texts.Add([IO.File]::ReadAllText($b, $Utf8)) }
    }
  } catch {
    return , (New-Object System.Collections.ArrayList)
  }
  $limit = (Get-Date).AddHours(-1)
  foreach ($f in [IO.Directory]::GetFiles($adir)) {
    $fn = [IO.Path]::GetFileName($f)
    if ($fn.StartsWith('.')) { continue }
    $fi = New-Object IO.FileInfo $f
    if ($fi.LastWriteTime -gt $limit) { continue }
    $keys = @($fn, [Uri]::EscapeDataString($fn))
    $used = $false
    foreach ($t in $texts) {
      foreach ($k in $keys) {
        if ($t.IndexOf($k, [StringComparison]::OrdinalIgnoreCase) -ge 0) { $used = $true; break }
      }
      if ($used) { break }
    }
    if (-not $used) { [void]$out.Add(@{ file = $fn; size = [long]$fi.Length }) }
  }
  return , $out
}

# ---------- 処理 ----------
function Handle($ctx) {
  $req = $ctx.Request
  $res = $ctx.Response
  $raw = $req.RawUrl
  $path = [Uri]::UnescapeDataString($raw.Split('?')[0])
  $q = Parse-Query $raw
  $method = $req.HttpMethod

  if ($path.StartsWith('/api/')) {
    $api = $path.Substring(5)
    # どの保存フォルダが答えたか（タブは、教材を開いたときの保存フォルダを覚えておき、書き込むときに dd で送る）
    $res.AddHeader('X-Jugyo-Dir', [Uri]::EscapeDataString($SlidesDir))
    if ($method -eq 'POST' -and -not $api.StartsWith('datadir') -and $api -ne 'open') {
      # 保存フォルダを変えたあと、前の保存フォルダで開いたタブからは書き込まない（新しいフォルダにある同じ名前の教材を上書きしないように）
      $dd = $q['dd']
      if ($dd -and -not (Same-Path $dd $SlidesDir)) {
        Send-Json $res @{ error = ('保存フォルダが「' + $SlidesDir + '」に変わったため、このタブでは保存できません。一覧に戻って、開き直してください。'); dirChanged = $true; dir = $SlidesDir } 409
        return
      }
      # 保存フォルダが見つからないときは、作り直さない（Google ドライブなどのアプリが起動していないときに、別の場所へ保存しないように）
      if (-not [IO.Directory]::Exists($SlidesDir)) {
        Send-Json $res @{ error = ('保存フォルダが見つかりません：' + $SlidesDir + '（Google ドライブ・OneDrive などのアプリが起動しているか確かめてください）'); missing = $true; dir = $SlidesDir } 503
        return
      }
    }
    switch ($api) {
      'ping' { Send-Json $res @{ app = 'jugyo-slide'; version = 1 }; return }

      'projects' {
        if (-not [IO.Directory]::Exists($SlidesDir)) { Send-Json $res @{ error = ('保存フォルダが見つかりません：' + $SlidesDir); missing = $true; dir = $SlidesDir } 503; return }
        $out = New-Object System.Collections.ArrayList
        foreach ($d in [IO.Directory]::GetDirectories($SlidesDir)) {
          $n = [IO.Path]::GetFileName($d)
          if ($n.StartsWith('_') -or $n.StartsWith('.')) { continue }
          $f = Join-Path $d 'project.json'
          if (-not [IO.File]::Exists($f)) { continue }
          $fi = New-Object IO.FileInfo $f
          $c = $script:CountCache[$fi.FullName]
          if ($null -ne $c -and $c.t -eq $fi.LastWriteTimeUtc.Ticks -and $c.len -eq $fi.Length) { $count = $c.n }
          else {
            $txt = [IO.File]::ReadAllText($f, $Utf8)
            $count = ([regex]::Matches($txt, '"sectionTitle"\s*:')).Count
            $script:CountCache[$fi.FullName] = @{ t = $fi.LastWriteTimeUtc.Ticks; len = $fi.Length; n = $count }
          }
          [void]$out.Add(@{ name = $n; mtime = (To-Ms $fi.LastWriteTimeUtc); slides = $count })
        }
        Send-Json $res @($out.ToArray())
        return
      }

      'project' {
        $name = $q['name']
        if (-not (Test-Name $name)) { Send-Error $res '名前に使えない文字が入っています（\ / : * ? " < > | や、先頭の . _ は使えません）'; return }
        $dir = Project-Dir $name
        $file = Join-Path $dir 'project.json'
        if ($method -eq 'GET') {
          if (-not [IO.File]::Exists($file)) { Send-Error $res 'スライドが見つかりません' 404; return }
          Send-Bytes $res ([IO.File]::ReadAllBytes($file)) 'application/json; charset=utf-8'
          return
        }
        $body = Read-BodyText $req
        if ($q['create'] -eq '1' -and [IO.Directory]::Exists($dir)) { Send-Error $res 'その名前はすでに使われています' 409; return }
        if (-not $body.TrimStart().StartsWith('{')) { Send-Error $res '保存するデータが正しくありません'; return }
        [void][IO.Directory]::CreateDirectory($dir)
        [void][IO.Directory]::CreateDirectory((Join-Path $dir 'assets'))
        Backup-Project $dir
        Write-TextSafe $file $body
        Send-Json $res @{ ok = $true }
        return
      }

      'asset' {
        $name = $q['name']; $fname = $q['file']
        if (-not (Test-Name $name) -or -not $fname -or $fname.IndexOfAny([char[]]'\/:*?"<>|') -ge 0 -or $fname.StartsWith('.')) { Send-Error $res 'ファイル名が正しくありません'; return }
        $dir = Join-Path (Project-Dir $name) 'assets'
        [void][IO.Directory]::CreateDirectory($dir)
        # 動画のような大きなファイルも、そのままファイルに書く
        $okJson = ConvertTo-Json -InputObject @{ src = "assets/$fname" } -Depth 3 -Compress
        if ($script:IoOk) {
          # 受け取りは別の働き手に任せる（受け取っているあいだも、保存などはすぐ進む）
          [JugyoIO]::ReceiveFile($ctx, (Join-Path $dir $fname), $okJson)
          return
        }
        $out = [IO.File]::Create((Join-Path $dir $fname))
        try { $req.InputStream.CopyTo($out) } finally { $out.Dispose() }
        Send-Text $res $okJson 'application/json; charset=utf-8'
        return
      }

      # ほかの教材の画像・動画を、この教材の assets に写す（スライドを教材をまたいで貼り付けるとき）。
      # 同じ名前で中身が同じものがあれば、それを使う。中身が違えば「名前-2」のように別の名前にする（前からあるファイルは上書きしない）
      'asset-copy' {
        $from = $q['from']; $to = $q['to']; $fname = $q['file']
        if (-not (Test-Name $from) -or -not (Test-Name $to) -or -not $fname -or $fname.IndexOfAny([char[]]'\/:*?"<>|') -ge 0 -or $fname.StartsWith('.')) { Send-Error $res 'ファイル名が正しくありません'; return }
        $src = Join-Path (Join-Path (Project-Dir $from) 'assets') $fname
        if (-not [IO.File]::Exists($src)) { Send-Error $res 'もとの画像・動画が見つかりません' 400; return }
        $dir = Join-Path (Project-Dir $to) 'assets'
        [void][IO.Directory]::CreateDirectory($dir)
        $stem = [IO.Path]::GetFileNameWithoutExtension($fname); $ext = [IO.Path]::GetExtension($fname)
        $name2 = $fname; $n = 1; $reused = $false
        while ($true) {
          $dst = Join-Path $dir $name2
          if (-not [IO.File]::Exists($dst)) { [IO.File]::Copy($src, $dst); break }
          if (Test-SameFile $src $dst) { $reused = $true; break }
          $n++
          if ($n -gt 999) { Send-Error $res '写す先の名前を決められませんでした'; return }
          $name2 = $stem + '-' + $n + $ext
        }
        Send-Json $res @{ src = "assets/$name2"; reused = $reused }
        return
      }

      'export' {
        $name = $q['name']; $fname = $q['file']
        if (-not (Test-Name $name) -or -not $fname -or $fname.IndexOfAny([char[]]'\/:*?"<>|') -ge 0) { Send-Error $res 'ファイル名が正しくありません'; return }
        $dir = Project-Dir $name
        [void][IO.Directory]::CreateDirectory($dir)
        $target = Join-Path $dir $fname
        Write-TextSafe $target (Read-BodyText $req)
        Send-Json $res @{ ok = $true; path = $target }
        return
      }

      'rename' {
        $from = $q['from']; $to = $q['to']
        if (-not (Test-Name $from) -or -not (Test-Name $to)) { Send-Error $res '名前に使えない文字が入っています'; return }
        if (-not [IO.Directory]::Exists((Project-Dir $from))) { Send-Error $res '元のスライドが見つかりません' 404; return }
        if ([IO.Directory]::Exists((Project-Dir $to))) { Send-Error $res 'その名前はすでに使われています' 409; return }
        [IO.Directory]::Move((Project-Dir $from), (Project-Dir $to))
        Send-Json $res @{ ok = $true }
        return
      }

      'duplicate' {
        $from = $q['from']; $to = $q['to']
        if (-not (Test-Name $from) -or -not (Test-Name $to)) { Send-Error $res '名前に使えない文字が入っています'; return }
        if (-not [IO.Directory]::Exists((Project-Dir $from))) { Send-Error $res '元のスライドが見つかりません' 404; return }
        if ([IO.Directory]::Exists((Project-Dir $to))) { Send-Error $res 'その名前はすでに使われています' 409; return }
        $src = Project-Dir $from; $dst = Project-Dir $to
        [void][IO.Directory]::CreateDirectory($dst)
        [IO.File]::Copy((Join-Path $src 'project.json'), (Join-Path $dst 'project.json'))
        $sa = Join-Path $src 'assets'
        $da = Join-Path $dst 'assets'
        [void][IO.Directory]::CreateDirectory($da)
        if ([IO.Directory]::Exists($sa)) { foreach ($f in [IO.Directory]::GetFiles($sa)) { [IO.File]::Copy($f, (Join-Path $da ([IO.Path]::GetFileName($f)))) } }
        Send-Json $res @{ ok = $true }
        return
      }

      'remove' {
        $name = $q['name']
        if (-not (Test-Name $name)) { Send-Error $res '名前に使えない文字が入っています'; return }
        $dir = Project-Dir $name
        if (-not [IO.Directory]::Exists($dir)) { Send-Error $res 'スライドが見つかりません' 404; return }
        [void][IO.Directory]::CreateDirectory($TrashDir)
        $dest = Join-Path $TrashDir ($name + '_' + (Get-Date).ToString('yyyyMMdd-HHmmss'))
        [IO.Directory]::Move($dir, $dest)
        Send-Json $res @{ ok = $true }
        return
      }

      'presets' {
        $file = Join-Path $PresetDir 'presets.json'
        if ($method -eq 'GET') {
          $res.AddHeader('X-Preset-Ver', (Get-PresetVer $file))
          if ([IO.File]::Exists($file)) { Send-Bytes $res ([IO.File]::ReadAllBytes($file)) 'application/json; charset=utf-8' }
          else { Send-Text $res '{}' 'application/json; charset=utf-8' }
          return
        }
        $body = Read-BodyText $req
        if (-not $body.TrimStart().StartsWith('{')) { Send-Error $res 'データが正しくありません'; return }
        # 読んだときの版（ver）が付いていて、そのあとにほかの保存がファイルを書き換えていたら、書かずに断る
        # （アプリが読み直して、自分の項目だけを直して、もう一度書く。字幕とカーソルなど、別々の設定の保存で、片方が消えないように）
        $base = $q['ver']
        if ($base -and $base -ne (Get-PresetVer $file)) {
          Send-Json $res @{ error = 'プリセットがほかの保存で変わったため、読み直してから保存します'; presetChanged = $true } 409
          return
        }
        Write-TextSafe $file $body
        Send-Json $res @{ ok = $true }
        return
      }

      # 使っていない画像・動画の一覧（教材ごと）
      'assets-unused' {
        $list = New-Object System.Collections.ArrayList
        foreach ($d in [IO.Directory]::GetDirectories($SlidesDir)) {
          $n = [IO.Path]::GetFileName($d)
          if ($n.StartsWith('_') -or $n.StartsWith('.')) { continue }
          $u = Get-UnusedAssets $d
          if ($u.Count -eq 0) { continue }
          $total = [long]0
          foreach ($x in $u) { $total += [long]$x.size }
          [void]$list.Add(@{ name = $n; files = @($u.ToArray()); bytes = $total })
        }
        Send-Json $res @($list.ToArray())
        return
      }

      # 使っていない画像・動画を「_削除済み\使っていない画像・動画\（日時）\（教材の名前）」へ移す。
      # 送られてきた名前のうち、ここでもう一度調べて使っていないと分かったものだけを移す
      'assets-cleanup' {
        $name = $q['name']
        if (-not (Test-Name $name)) { Send-Error $res '名前に使えない文字が入っています'; return }
        $dir = Project-Dir $name
        if (-not [IO.Directory]::Exists($dir)) { Send-Error $res 'スライドが見つかりません' 404; return }
        $want = @{}
        foreach ($w in @(ConvertFrom-Json (Read-BodyText $req))) { if ($w) { $want[[string]$w] = $true } }
        # 1回の片付けで移したものは、同じ日時のフォルダにまとめる（日時はアプリから受け取る。正しくなければ今の日時）
        $stamp = [string]$q['stamp']
        if (-not ($stamp -match '^\d{8}-\d{6}$')) { $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss') }
        $dest = Join-Path (Join-Path (Join-Path $TrashDir '使っていない画像・動画') $stamp) $name
        $moved = 0
        $bytes = [long]0
        foreach ($x in (Get-UnusedAssets $dir)) {
          if (-not $want.ContainsKey($x.file)) { continue }
          $src = Join-Path (Join-Path $dir 'assets') $x.file
          try {
            [void][IO.Directory]::CreateDirectory($dest)
            [IO.File]::Move($src, (Join-Path $dest $x.file))
            $moved++
            $bytes += [long]$x.size
          } catch {}
        }
        Send-Json $res @{ moved = $moved; bytes = $bytes; folder = ('スライド\_削除済み\使っていない画像・動画\' + $stamp + '\' + $name) }
        return
      }

      # ---------- 保存フォルダ（いまの場所・選ぶ・確かめる・変える） ----------
      'datadir' {
        $names = Project-Names $SlidesDir
        $samples = 0
        # はじめから入っている見本（「見本：」で始まる名前と「本アプリの使い方」）しかないときは、はじめて起動したとみなす
        foreach ($n in $names) { if ($n.StartsWith('見本：') -or $n -eq '本アプリの使い方') { $samples++ } }
        # クラウドのフォルダの候補は、選ぶ画面を開くときだけ調べる（つながっていないネットワークドライブで、起動が遅くならないように）
        $cands = @()
        if ($q['candidates']) { $cands = Get-CloudCandidates }
        Send-Json $res @{ dir = $SlidesDir; isDefault = (Same-Path $SlidesDir $DefaultSlidesDir); defaultDir = $DefaultSlidesDir; configured = (Read-DataConfig).ContainsKey($PcName); exists = [IO.Directory]::Exists($SlidesDir); projects = $names.Count; samplesOnly = ($names.Count -eq $samples); candidates = $cands }
        return
      }
      'datadir-pick' {
        if ($method -ne 'POST') { Send-Error $res 'POST で送ってください' 405; return }
        $start = $q['start']
        if (-not $start) { $start = [IO.Path]::GetDirectoryName($SlidesDir) }
        $picked = Pick-Folder $start
        if ($picked) { Send-Json $res @{ path = $picked } } else { Send-Json $res @{ cancelled = $true } }
        return
      }
      'datadir-check' {
        $t = ''
        try { $t = Check-DataTarget $q['path'] } catch { Send-Error $res $_.Exception.Message; return }
        $src = Measure-Files $SlidesDir
        $tn = Project-Names $t
        $sn = Project-Names $SlidesDir
        $conf = New-Object System.Collections.ArrayList
        foreach ($n in $sn) { if ($tn -contains $n) { [void]$conf.Add($n) } }
        Send-Json $res @{ target = $t; exists = [IO.Directory]::Exists($t); hasData = (Has-SlideData $t); projects = $tn.Count; srcExists = [IO.Directory]::Exists($SlidesDir); srcProjects = $sn.Count; srcFiles = $src.files; srcBytes = $src.bytes; conflicts = $conf }
        return
      }
      # mode：move＝いまのスライドを写してから切り替える（前のフォルダは名前を変えて残す）、use＝切り替えるだけ、keep＝いまのフォルダのままにする
      'datadir-set' {
        if ($method -ne 'POST') { Send-Error $res 'POST で送ってください' 405; return }
        $mode = $q['mode']
        if ($mode -ne 'move' -and $mode -ne 'use' -and $mode -ne 'keep') { Send-Error $res '変え方が正しくありません'; return }
        $old = $SlidesDir
        $oldPreset = $PresetDir
        if ($mode -eq 'keep') {
          Save-DataConfig $old
          Send-Json $res @{ dir = $old; kept = ''; warning = '' }
          return
        }
        $t = ''
        try { $t = Check-DataTarget $q['path'] } catch { Send-Error $res $_.Exception.Message; return }
        try {
          [void][IO.Directory]::CreateDirectory($t)
          $probe = [IO.Path]::Combine($t, ('.jugyo-write-test-' + [Guid]::NewGuid().ToString('N')))
          [IO.File]::WriteAllText($probe, 'test', $Utf8)
          [IO.File]::Delete($probe)
        } catch { Send-Error $res ('このフォルダには保存できません：' + $_.Exception.Message); return }
        $oldExists = [IO.Directory]::Exists($old)
        if ($mode -eq 'move' -and $oldExists) {
          $jobs = New-Object System.Collections.ArrayList
          $srcNames = Project-Names $old
          # 教材ごとの写し先：{ もとの名前 = 写した先の名前 }（あとで、写した先がそろっているかを1件ずつ確かめる）
          $plan = [ordered]@{}
          $renamed = [ordered]@{}
          if (-not (Has-SlideData $t)) {
            [void]$jobs.Add(@{ src = $old; dst = $t; exact = $false; fresh = $false; extra = @() })
            foreach ($n in $srcNames) { $plan[$n] = $n }
          } else {
            # 移す先にもスライドがある：教材ごとに写す。削除済みは、ないものだけ写す。
            # 写し先の名前は、先に全部決めて取っておく（移す先にある名前と、ほかの教材に決めた名前は使わない）。
            # 名前がぶつからない教材は、そのままの名前。ぶつかる教材だけ「（移動）」「（移動2）」…を付ける
            $taken = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
            foreach ($e in [IO.Directory]::GetFileSystemEntries($t)) { [void]$taken.Add([IO.Path]::GetFileName($e)) }
            foreach ($n in $srcNames) { if (-not $taken.Contains($n)) { [void]$taken.Add($n); $plan[$n] = $n } }
            foreach ($n in $srcNames) {
              if ($plan.Contains($n)) { continue }
              $k = 1
              while ($true) {
                if ($k -eq 1) { $n2 = $n + '（移動）' } else { $n2 = $n + '（移動' + $k + '）' }
                if (-not $taken.Contains($n2)) { break }
                $k++
              }
              [void]$taken.Add($n2)
              $plan[$n] = $n2
              $renamed[$n] = $n2
            }
            foreach ($n in $srcNames) { [void]$jobs.Add(@{ src = [IO.Path]::Combine($old, $n); dst = [IO.Path]::Combine($t, $plan[$n]); exact = $true; fresh = $true; extra = @() }) }
            $ot = [IO.Path]::Combine($old, '_削除済み')
            if ([IO.Directory]::Exists($ot)) { [void]$jobs.Add(@{ src = $ot; dst = [IO.Path]::Combine($t, '_削除済み'); exact = $null; fresh = $false; extra = @('/XC', '/XN', '/XO') }) }
          }
          foreach ($j in $jobs) {
            # 新しく作るはずの写し先が、もうある（同期などで、あとからできた）ときは、混ぜずに止める
            if ($j.fresh -and [IO.Directory]::Exists($j.dst)) { Send-Error $res ('写す先に、同じ名前のフォルダがあとからできました（' + $j.dst + '）。いまの保存フォルダは、そのまま使えます。もう一度お試しください。'); return }
            $code = Run-Robocopy $j.src $j.dst $j.extra
            if ($code -ge 8) { Send-Error $res ('ファイルを写せませんでした（robocopy の結果：' + $code + '）。いまの保存フォルダは、そのまま使えます。'); return }
            if ($null -ne $j.exact) {
              $a = Measure-Files $j.src
              $b = Measure-Files $j.dst
              $bad = $false
              if ($j.exact) { $bad = ($b.files -ne $a.files -or $b.bytes -ne $a.bytes) } else { $bad = ($b.files -lt $a.files -or $b.bytes -lt $a.bytes) }
              if ($bad) { Send-Error $res ('写したファイルの数や大きさが、もとと合いませんでした（' + $j.src + '）。いまの保存フォルダは、そのまま使えます。'); return }
            }
          }
          # 教材が1件も欠けていないか、1件ずつ確かめる（写し先の project.json が、もとと同じ大きさであること）
          foreach ($n in $srcNames) {
            $sf = New-Object IO.FileInfo ([IO.Path]::Combine([IO.Path]::Combine($old, $n), 'project.json'))
            $df = New-Object IO.FileInfo ([IO.Path]::Combine([IO.Path]::Combine($t, $plan[$n]), 'project.json'))
            if (-not $df.Exists -or $df.Length -ne $sf.Length) { Send-Error $res ('資料「' + $n + '」を写せていませんでした。いまの保存フォルダは、そのまま使えます。'); return }
          }
          # 名前を変えて写した教材を、ほかの教材のクイズ（穴埋めの「もとにするファイル」など）が使っていたら、新しい名前に直す
          if ($renamed.Count -gt 0) {
            foreach ($n in $srcNames) {
              $f = [IO.Path]::Combine([IO.Path]::Combine($t, $plan[$n]), 'project.json')
              $txt = [IO.File]::ReadAllText($f, $Utf8)
              $txt2 = $txt
              foreach ($o in $renamed.Keys) {
                $txt2 = [regex]::Replace($txt2, ('"source"\s*:\s*"' + [regex]::Escape($o) + '"'), ('"source":"' + $renamed[$o].Replace('$', '$$') + '"'))
              }
              if ($txt2 -ne $txt) { Write-TextSafe $f $txt2 }
            }
          }
          $of = [IO.Path]::Combine($oldPreset, 'presets.json')
          $np = Presets-For $t
          $nf = [IO.Path]::Combine($np, 'presets.json')
          if ([IO.File]::Exists($of) -and -not [IO.File]::Exists($nf)) {
            [void][IO.Directory]::CreateDirectory($np)
            [IO.File]::Copy($of, $nf)
          }
        }
        # 目印（このフォルダが何のフォルダか、わかるように）
        try {
          $mk = [IO.Path]::Combine($t, $MarkerName)
          if (-not [IO.File]::Exists($mk)) {
            $txt = "このフォルダは「ひらぷ」（授業用のスライドアプリ）の保存フォルダです。`r`n" +
              "資料ごとのフォルダ（project.json と assets）、削除したもの（_削除済み）、プリセット（_プリセット）が入っています。`r`n" +
              "ほかのパソコンのアプリでも、一覧画面の「保存フォルダを変更する」でこのフォルダを選ぶと、同じスライドを使えます。`r`n" +
              "同じスライドを2台のパソコンで同時に開かないでください（同期で、片方の変更が消えることがあります）。`r`n"
            [IO.File]::WriteAllText($mk, $txt, $Utf8)
          }
        } catch {}
        Save-DataConfig $t
        $script:SlidesDir = $t
        $script:PresetDir = Presets-For $t
        $script:TrashDir = [IO.Path]::Combine($t, '_削除済み')
        $script:CountCache = @{}
        [void][IO.Directory]::CreateDirectory($script:PresetDir)
        $kept = ''
        $warn = ''
        if ($mode -eq 'move' -and $oldExists) {
          # 前の保存フォルダは消さずに、名前を変えて残す（新しいフォルダで使えたら、自分で消してもらう）
          $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
          $dest = [IO.Path]::Combine([IO.Path]::GetDirectoryName($old), ('移動前の' + [IO.Path]::GetFileName($old) + '_' + $stamp))
          try { [IO.Directory]::Move($old, $dest); $kept = $dest }
          catch { $kept = $old; $warn = '前の保存フォルダの名前を変えられませんでした（開いているファイルがあるのかもしれません）。前のフォルダは、そのままの名前で残っています。' }
          if ((Same-Path $old $DefaultSlidesDir) -and [IO.Directory]::Exists($DefaultPresetDir) -and -not (Same-Path $script:PresetDir $DefaultPresetDir)) {
            try { [IO.Directory]::Move($DefaultPresetDir, [IO.Path]::Combine($Root, ('移動前のプリセット_' + $stamp))) } catch {}
          }
        }
        Write-Host ('  ・保存先を変えました：' + $t)
        $rn = New-Object System.Collections.ArrayList
        if ($mode -eq 'move' -and $oldExists) { foreach ($o in $renamed.Keys) { [void]$rn.Add(@{ from = $o; to = $renamed[$o] }) } }
        Send-Json $res @{ dir = $t; kept = $kept; warning = $warn; renamed = $rn }
        return
      }

      'open' {
        $dir = $SlidesDir
        if ($q['name']) {
          if (-not (Test-Name $q['name'])) { Send-Error $res '名前に使えない文字が入っています'; return }
          $dir = Project-Dir $q['name']
        }
        if ([IO.Directory]::Exists($dir)) { Open-Folder $dir }
        Send-Json $res @{ ok = $true }
        return
      }

      # ---------- PowerPoint・PDFの取り込み：一時フォルダに画像を集め、最後に名前を確かめて一度に教材にする ----------
      'import-asset' {
        $tok = $q['token']; $fname = $q['file']
        if (-not ($tok -match '^[a-z0-9]{8,32}$') -or -not $fname -or $fname.IndexOfAny([char[]]'\/:*?"<>|') -ge 0 -or $fname.StartsWith('.')) { Send-Error $res 'ファイル名が正しくありません'; return }
        $dir = Join-Path (Join-Path $SlidesDir ('.import-' + $tok)) 'assets'
        [void][IO.Directory]::CreateDirectory($dir)
        # 1回の取り込みの中で同じ名前の画像が来たら断る（前の画像を上書きして、ちがう画像が出るのを防ぐ。大文字・小文字の違いも同じ名前）
        $dst = Join-Path $dir $fname
        if ([IO.File]::Exists($dst)) { Send-Error $res ('同じ名前の画像（' + $fname + '）が2つあります') 409; return }
        [IO.File]::WriteAllBytes($dst, (Read-BodyBytes $req))
        Send-Json $res @{ ok = $true }
        return
      }
      'import-commit' {
        $tok = $q['token']; $name = $q['name']
        if (-not ($tok -match '^[a-z0-9]{8,32}$')) { Send-Error $res '取り込みの番号が正しくありません'; return }
        if (-not (Test-Name $name)) { Send-Error $res '名前に使えない文字が入っています（\ / : * ? " < > | や、先頭の . _ は使えません）'; return }
        $body = Read-BodyText $req
        if (-not $body.TrimStart().StartsWith('{')) { Send-Error $res '保存するデータが正しくありません'; return }
        $tmp = Join-Path $SlidesDir ('.import-' + $tok)
        $dir = Project-Dir $name
        # この確認と移動のあいだにほかの処理は入らない（このサーバーは1件ずつ順に処理する）
        if ([IO.Directory]::Exists($dir)) {
          if ([IO.File]::Exists((Join-Path $dir 'project.json'))) { Send-Error $res "「$name」という名前のスライドがすでにあります。別の名前にしてください" 409; return }
          # 以前に途中で止まった取り込みの残り（project.json がないフォルダ）は、削除済みフォルダへ移す
          [void][IO.Directory]::CreateDirectory($TrashDir)
          [IO.Directory]::Move($dir, (Join-Path $TrashDir ($name + '_' + (Get-Date).ToString('yyyyMMdd-HHmmss') + '_取り込みの残り')))
        }
        [void][IO.Directory]::CreateDirectory((Join-Path $tmp 'assets'))
        Write-TextSafe (Join-Path $tmp 'project.json') $body
        [IO.Directory]::Move($tmp, $dir)
        Send-Json $res @{ ok = $true }
        return
      }
      'import-cancel' {
        $tok = $q['token']
        if ($tok -match '^[a-z0-9]{8,32}$') {
          $tmp = Join-Path $SlidesDir ('.import-' + $tok)
          if ([IO.Directory]::Exists($tmp)) { try { [IO.Directory]::Delete($tmp, $true) } catch {} }
        }
        Send-Json $res @{ ok = $true }
        return
      }
      default { Send-Error $res '不明な操作です' 404; return }
    }
  }

  # スライドの画像など
  if ($path.StartsWith('/files/')) {
    $rest = $path.Substring(7)
    $i = $rest.IndexOf('/')
    if ($i -lt 0) { Send-Error $res '見つかりません' 404; return }
    $name = $rest.Substring(0, $i)
    $rel = $rest.Substring($i + 1).Replace('/', '\')
    if (-not (Test-Name $name)) { Send-Error $res '見つかりません' 404; return }
    $base = Project-Dir $name
    $file = Join-Path $base $rel
    if (-not (Inside $base $file) -or -not [IO.File]::Exists($file)) { Send-Error $res '見つかりません' 404; return }
    $ext = [IO.Path]::GetExtension($file).ToLower()
    $type = $Mime[$ext]; if (-not $type) { $type = 'application/octet-stream' }
    Send-File $req $res $file $type
    return
  }

  # アプリ本体
  if ($path -eq '/' -or $path -eq '') { $path = '/index.html' }
  $file = Join-Path $AppDir ($path.TrimStart('/').Replace('/', '\'))
  if (-not (Inside $AppDir $file) -or -not [IO.File]::Exists($file) -or $file.ToLower().EndsWith('.ps1')) { Send-Error $res '見つかりません' 404; return }
  $ext = [IO.Path]::GetExtension($file).ToLower()
  $type = $Mime[$ext]; if (-not $type) { $type = 'application/octet-stream' }
  Send-Bytes $res ([IO.File]::ReadAllBytes($file)) $type
}

Write-Host ''
Write-Host '  ひらぷを起動しました。'
Write-Host "  http://localhost:$port/"
Write-Host ''
Write-Host '  ・この窓は閉じないでください（最小化はかまいません）。'
Write-Host '  ・使い終わったら、この窓を閉じると終了します。'
Write-Host "  ・保存先：$SlidesDir"
if (-not [IO.Directory]::Exists($SlidesDir)) { Write-Host '    （この保存フォルダが見つかりません。Google ドライブなどのアプリが起動しているか確かめてください）' }
Write-Host ''
Write-PortFile $port
if (-not $NoBrowser) { Start-Process "http://localhost:$port/" }

while ($listener.IsListening) {
  $ctx = $null
  try { $ctx = $listener.GetContext() } catch { break }
  try { Handle $ctx }
  catch {
    $msg = $_.Exception.Message
    Write-Host ('  エラー：' + $msg)
    try { Send-Error $ctx.Response $msg 500 } catch {}
  }
}
