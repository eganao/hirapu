// ひらぷ：インストーラー（hirapu-<版>-setup.exe）とアンインストーラー（hirapu-uninstall.exe /uninstall）
//
//   ・管理者の権限はいらない（このユーザーだけに入れる：%LOCALAPPDATA%\Programs\hirapu）
//   ・保存フォルダ（はじめは ドキュメント\ひらぷ）を選んでもらい、アプリの「保存先.json」に書く
//   ・見本のスライド（「本アプリの使い方」など）を保存フォルダに写す（同じ名前のものがあれば写さない）
//   ・スタートメニューとデスクトップに「ひらぷ」を作り、「設定 → アプリ」から消せるようにする
//   ・入れ直し（上書き）のときは、保存先.json と Firebase の設定（firebase-config.js）を残す
//
//   中に入れる zip（公開版の zip）は、このプログラムの後ろに付ける（公開版を作る.py が付ける）：
//     [このプログラム][zip][zip の長さ（8バイト）]["HIRAPUZ1"（8バイト）]
//   後ろに何も付いていないときは、アンインストーラーとしてだけ使える
//
//   作り方：開発用\ひらぷの起動とインストーラー\README.txt を見てください（C# 5 の書き方だけを使う）
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;   // DeflateStream（System.dll にあるもの。zip は下の MiniZip で読む）
using System.Reflection;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("ひらぷ インストーラー")]
[assembly: AssemblyProduct("ひらぷ")]
[assembly: AssemblyCompany("江上直樹")]
[assembly: AssemblyCopyright("Copyright (c) 2026 江上直樹（CC BY-NC 4.0）")]
[assembly: AssemblyVersion("1.0.1.0")]
[assembly: AssemblyFileVersion("1.0.1.0")]

namespace HirapuSetup
{
    static class Info
    {
        public const string Name = "ひらぷ";
        public const string Version = "1.0.1";
        public const string Publisher = "江上直樹";
        public const string Url = "https://eganao.static.jp/hirapu/";
        public const string ZipTop = "ひらぷ/";
        public const string RegKey = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\hirapu";
        public const string LauncherMutex = "Local\\hirapu-launcher-v1";
        public const string ExeName = "ひらぷ.exe";
        public const string UninstallExe = "hirapu-uninstall.exe";

        public static string InstallDir
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs\\hirapu"); }
        }
        public static string AppDataDir
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "hirapu"); }
        }
        public static string PcName
        {
            get { string n = Environment.GetEnvironmentVariable("COMPUTERNAME"); return string.IsNullOrEmpty(n) ? Environment.MachineName : n; }
        }
        public static string StartMenuLink { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Name + ".lnk"); } }
        public static string DesktopLink { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Name + ".lnk"); } }
    }

    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool uninstall = false, fromTemp = false;
            foreach (string a in args)
            {
                if (string.Equals(a, "/uninstall", StringComparison.OrdinalIgnoreCase)) uninstall = true;
                if (string.Equals(a, "/fromtemp", StringComparison.OrdinalIgnoreCase)) fromTemp = true;
            }
            try
            {
                byte[] payload = Payload.Read();
                if (uninstall || payload == null) return Uninstaller.Run(fromTemp);
                Application.Run(new SetupForm(payload));
                return 0;
            }
            catch (Exception ex)
            {
                MessageBox.Show("エラーが起きました。\n\n" + ex.Message, Info.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }
        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    }

    // このプログラムの後ろに付けた zip を読む
    static class Payload
    {
        static readonly byte[] Magic = Encoding.ASCII.GetBytes("HIRAPUZ1");
        public static long StubLength;
        public static byte[] Read()
        {
            string self = Assembly.GetExecutingAssembly().Location;
            using (FileStream fs = new FileStream(self, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                StubLength = fs.Length;
                if (fs.Length < 16) return null;
                byte[] tail = new byte[16];
                fs.Seek(-16, SeekOrigin.End);
                ReadAll(fs, tail);
                for (int i = 0; i < 8; i++) if (tail[8 + i] != Magic[i]) return null;
                long len = BitConverter.ToInt64(tail, 0);
                if (len <= 0 || len > fs.Length - 16) return null;
                StubLength = fs.Length - 16 - len;
                byte[] zip = new byte[len];
                fs.Seek(StubLength, SeekOrigin.Begin);
                ReadAll(fs, zip);
                return zip;
            }
        }
        static void ReadAll(Stream s, byte[] buf)
        {
            int got = 0;
            while (got < buf.Length) { int n = s.Read(buf, got, buf.Length - got); if (n <= 0) throw new EndOfStreamException(); got += n; }
        }
        // アンインストーラーとして置く（後ろの zip を除いたもの）
        public static void WriteStub(string path)
        {
            string self = Assembly.GetExecutingAssembly().Location;
            using (FileStream src = new FileStream(self, FileMode.Open, FileAccess.Read, FileShare.Read))
            using (FileStream dst = new FileStream(path, FileMode.Create, FileAccess.Write))
            {
                byte[] buf = new byte[65536];
                long left = StubLength;
                while (left > 0)
                {
                    int n = src.Read(buf, 0, (int)Math.Min(buf.Length, left));
                    if (n <= 0) break;
                    dst.Write(buf, 0, n);
                    left -= n;
                }
            }
        }
    }

    static class Util
    {
        public static Font UiFont(float size, FontStyle style)
        {
            foreach (string name in new string[] { "Yu Gothic UI", "Meiryo UI", "Meiryo" })
            {
                try
                {
                    Font f = new Font(name, size, style);
                    if (f.Name == name) return f;
                    f.Dispose();
                }
                catch { }
            }
            return new Font(SystemFonts.MessageBoxFont.FontFamily, size, style);
        }

        public static Icon AppIcon(int size)
        {
            try
            {
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("hirapu.ico"))
                    if (s != null) return new Icon(s, size, size);
            }
            catch { }
            try { return Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location); } catch { return null; }
        }

        public static bool LauncherRunning()
        {
            Mutex m;
            try
            {
                if (Mutex.TryOpenExisting(Info.LauncherMutex, out m)) { m.Close(); return true; }
            }
            catch (UnauthorizedAccessException) { return true; }
            catch { }
            return false;
        }

        // ひらぷが動いていたら、終了してもらう（false：やめる）
        public static bool AskToCloseLauncher(IWin32Window owner)
        {
            while (LauncherRunning())
            {
                DialogResult r = MessageBox.Show(owner,
                    "ひらぷが起動しています。\n\nひらぷの窓を閉じるか、画面の右下（通知領域）の「ひらぷ」のアイコンを右クリックして「ひらぷを終了」を選んでから、「再試行」を押してください。",
                    Info.Name, MessageBoxButtons.RetryCancel, MessageBoxIcon.Warning);
                if (r != DialogResult.Retry) return false;
                Thread.Sleep(800);
            }
            return true;
        }

        // 保存先.json：{ "dataDirs": { "パソコンの名前": "フォルダ" } }
        public static Dictionary<string, object> ReadConfig(string file)
        {
            try
            {
                if (File.Exists(file))
                {
                    JavaScriptSerializer js = new JavaScriptSerializer();
                    Dictionary<string, object> d = js.Deserialize<Dictionary<string, object>>(File.ReadAllText(file, Encoding.UTF8));
                    if (d != null) return d;
                }
            }
            catch { }
            return new Dictionary<string, object>();
        }
        public static string ConfiguredDataDir(string installDir)
        {
            Dictionary<string, object> cfg = ReadConfig(Path.Combine(installDir, "保存先.json"));
            object dd;
            if (!cfg.TryGetValue("dataDirs", out dd)) return null;
            Dictionary<string, object> dirs = dd as Dictionary<string, object>;
            if (dirs == null) return null;
            foreach (KeyValuePair<string, object> kv in dirs)
            {
                if (string.Equals(kv.Key, Info.PcName, StringComparison.OrdinalIgnoreCase))
                {
                    string v = kv.Value as string;
                    if (v == null) return null;
                    return v.Length == 0 ? Path.Combine(installDir, "スライド") : v;
                }
            }
            return null;
        }
        public static void WriteConfig(string installDir, string dataDir)
        {
            string file = Path.Combine(installDir, "保存先.json");
            Dictionary<string, object> cfg = ReadConfig(file);
            Dictionary<string, object> dirs = null;
            object dd;
            if (cfg.TryGetValue("dataDirs", out dd)) dirs = dd as Dictionary<string, object>;
            if (dirs == null) { dirs = new Dictionary<string, object>(); cfg["dataDirs"] = dirs; }
            string key = Info.PcName;
            foreach (string k in new List<string>(dirs.Keys))
                if (string.Equals(k, key, StringComparison.OrdinalIgnoreCase)) dirs.Remove(k);
            dirs[key] = dataDir;
            JavaScriptSerializer js = new JavaScriptSerializer();
            File.WriteAllText(file, js.Serialize(cfg), new UTF8Encoding(false));
        }

        public static void CreateShortcut(string lnk, string target, string workDir, string icon, string desc)
        {
            Type t = Type.GetTypeFromProgID("WScript.Shell");
            object shell = Activator.CreateInstance(t);
            try
            {
                object sc = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
                Type st = sc.GetType();
                st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { target });
                st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workDir });
                st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { icon + ",0" });
                st.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { desc });
                st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
                System.Runtime.InteropServices.Marshal.FinalReleaseComObject(sc);
            }
            finally { System.Runtime.InteropServices.Marshal.FinalReleaseComObject(shell); }
        }

        public static void DeleteTree(string dir)
        {
            if (!Directory.Exists(dir)) return;
            foreach (string f in Directory.GetFiles(dir, "*", SearchOption.AllDirectories))
            {
                try { File.SetAttributes(f, FileAttributes.Normal); } catch { }
            }
            Directory.Delete(dir, true);
        }

        public static bool SamePath(string a, string b)
        {
            return string.Equals(Path.GetFullPath(a).TrimEnd('\\'), Path.GetFullPath(b).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
        }
        public static bool UnderPath(string child, string parent)
        {
            return Path.GetFullPath(child).TrimEnd('\\').StartsWith(Path.GetFullPath(parent).TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);
        }
    }

    // zip を読む（.NET の ZipArchive を使わず、どの .NET Framework 4.x でも動くように、DeflateStream だけを使う）
    static class MiniZip
    {
        public class Entry { public string Name; public int Method; public long CompSize, Size, LocalOffset; public uint Crc; public DateTime Time; }

        static int U16(byte[] b, long p) { return b[p] | (b[p + 1] << 8); }
        static uint U32(byte[] b, long p) { return (uint)(b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)); }

        public static List<Entry> List(byte[] z)
        {
            long eocd = -1;
            for (long i = z.Length - 22; i >= Math.Max(0, z.Length - 22 - 65535); i--)
                if (U32(z, i) == 0x06054b50) { eocd = i; break; }
            if (eocd < 0) throw new Exception("zip の形が正しくありません");
            int count = U16(z, eocd + 10);
            long p = U32(z, eocd + 16);
            List<Entry> list = new List<Entry>();
            for (int i = 0; i < count; i++)
            {
                if (U32(z, p) != 0x02014b50) throw new Exception("zip の形が正しくありません（目次）");
                int flags = U16(z, p + 8);
                Entry e = new Entry();
                e.Method = U16(z, p + 10);
                int time = U16(z, p + 12), date = U16(z, p + 14);
                e.Crc = U32(z, p + 16);
                e.CompSize = U32(z, p + 20);
                e.Size = U32(z, p + 24);
                int nlen = U16(z, p + 28), xlen = U16(z, p + 30), clen = U16(z, p + 32);
                e.LocalOffset = U32(z, p + 42);
                Encoding enc = (flags & 0x800) != 0 ? Encoding.UTF8 : Encoding.GetEncoding(437);
                e.Name = enc.GetString(z, (int)p + 46, nlen);
                try { e.Time = new DateTime(1980 + (date >> 9), (date >> 5) & 15, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2); }
                catch { e.Time = DateTime.Now; }
                list.Add(e);
                p += 46 + nlen + xlen + clen;
            }
            return list;
        }

        public static byte[] Read(byte[] z, Entry e)
        {
            long p = e.LocalOffset;
            if (U32(z, p) != 0x04034b50) throw new Exception("zip の形が正しくありません：" + e.Name);
            long data = p + 30 + U16(z, p + 26) + U16(z, p + 28);
            byte[] outb = new byte[e.Size];
            if (e.Method == 0) Array.Copy(z, data, outb, 0, e.Size);
            else if (e.Method == 8)
            {
                using (DeflateStream ds = new DeflateStream(new MemoryStream(z, (int)data, (int)e.CompSize), CompressionMode.Decompress))
                {
                    int got = 0;
                    while (got < outb.Length) { int n = ds.Read(outb, got, outb.Length - got); if (n <= 0) break; got += n; }
                    if (got != outb.Length) throw new Exception("zip を読めませんでした：" + e.Name);
                }
            }
            else throw new Exception("この zip の圧縮の方法には対応していません：" + e.Name);
            if (Crc32(outb) != e.Crc) throw new Exception("zip の中身がこわれています：" + e.Name);
            return outb;
        }

        static uint[] table;
        static uint Crc32(byte[] b)
        {
            if (table == null)
            {
                uint[] t = new uint[256];
                for (uint i = 0; i < 256; i++)
                {
                    uint c = i;
                    for (int k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
                    t[i] = c;
                }
                table = t;
            }
            uint crc = 0xFFFFFFFFu;
            foreach (byte x in b) crc = table[(crc ^ x) & 0xFF] ^ (crc >> 8);
            return crc ^ 0xFFFFFFFFu;
        }
    }

    // ---------- インストール ----------
    class Installer
    {
        public string DataDir;
        public bool DesktopIcon;
        public Action<int, string> Progress;
        readonly byte[] zip;
        static readonly string[] Keep = { "app/js/firebase-config.js", "受講生ページ（アップロード用）/firebase-config.js" };

        public Installer(byte[] zip) { this.zip = zip; }

        public static string ReadLicense(byte[] zip)
        {
            try
            {
                foreach (MiniZip.Entry e in MiniZip.List(zip))
                    if (e.Name == Info.ZipTop + "LICENSE.txt")
                    {
                        string t = Encoding.UTF8.GetString(MiniZip.Read(zip, e));
                        return t.Length > 0 && t[0] == '\uFEFF' ? t.Substring(1) : t;
                    }
            }
            catch { }
            return "";
        }

        public void Run()
        {
            string dir = Info.InstallDir;
            Progress(2, "準備しています…");
            Directory.CreateDirectory(dir);

            // 入れ直しのとき：残すもの（Firebase の設定）を覚えてから、前のファイルを消す
            Dictionary<string, byte[]> kept = new Dictionary<string, byte[]>();
            foreach (string k in Keep)
            {
                string p = Path.Combine(dir, k.Replace('/', '\\'));
                if (File.Exists(p)) kept[k] = File.ReadAllBytes(p);
            }
            foreach (string d in Directory.GetDirectories(dir))
            {
                string n = Path.GetFileName(d);
                if (n == "スライド" || n == "プリセット") continue;   // はじめの保存フォルダに戻していたときのスライド
                Util.DeleteTree(d);
            }
            foreach (string f in Directory.GetFiles(dir))
            {
                string n = Path.GetFileName(f);
                if (n == "保存先.json") continue;
                try { File.SetAttributes(f, FileAttributes.Normal); File.Delete(f); } catch { }
            }

            // zip から写す
            long total = 0;
            List<MiniZip.Entry> appFiles = new List<MiniZip.Entry>();
            List<MiniZip.Entry> samples = new List<MiniZip.Entry>();
            foreach (MiniZip.Entry e in MiniZip.List(zip))
            {
                if (!e.Name.StartsWith(Info.ZipTop) || e.Name.EndsWith("/")) continue;
                string rel = e.Name.Substring(Info.ZipTop.Length);
                if (rel.StartsWith("スライド/")) samples.Add(e);
                else if (rel.StartsWith("プリセット/")) continue;
                else appFiles.Add(e);
            }
            int done = 0, all = appFiles.Count;
            foreach (MiniZip.Entry e in appFiles)
            {
                string rel = e.Name.Substring(Info.ZipTop.Length);
                string target = SafeTarget(dir, rel);
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                File.WriteAllBytes(target, kept.ContainsKey(rel) ? kept[rel] : MiniZip.Read(zip, e));
                total += e.Size;
                if (++done % 10 == 0) Progress(5 + 80 * done / Math.Max(1, all), "ファイルを写しています…（" + done + "／" + all + "）");
            }

            // 見本のスライドを保存フォルダへ（同じ名前の資料がすでにあれば写さない）
            Progress(86, "見本のスライドを保存フォルダに写しています…");
            Directory.CreateDirectory(DataDir);
            Dictionary<string, bool> skip = new Dictionary<string, bool>();
            foreach (MiniZip.Entry e in samples)
            {
                string rel = e.Name.Substring((Info.ZipTop + "スライド/").Length);
                int slash = rel.IndexOf('/');
                string top = slash < 0 ? rel : rel.Substring(0, slash);
                bool sk;
                if (!skip.TryGetValue(top, out sk))
                {
                    sk = Directory.Exists(Path.Combine(DataDir, top)) || File.Exists(Path.Combine(DataDir, top));
                    skip[top] = sk;
                }
                if (sk) continue;
                string target = SafeTarget(DataDir, rel);
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                File.WriteAllBytes(target, MiniZip.Read(zip, e));
                // 一覧の並び（新しい順）が zip の中の時刻どおりになるように
                try { File.SetLastWriteTime(target, e.Time); } catch { }
            }

            Progress(92, "設定を書いています…");
            Util.WriteConfig(dir, DataDir);
            Payload.WriteStub(Path.Combine(dir, Info.UninstallExe));

            string exe = Path.Combine(dir, Info.ExeName);
            string ico = Path.Combine(dir, "hirapu.ico");
            if (!File.Exists(ico)) ico = exe;
            Progress(95, "スタートメニューにアイコンを作っています…");
            try { Util.CreateShortcut(Info.StartMenuLink, exe, dir, ico, "ひらぷ（授業用のスライドを作って発表する）"); } catch { }
            if (DesktopIcon) { try { Util.CreateShortcut(Info.DesktopLink, exe, dir, ico, "ひらぷ（授業用のスライドを作って発表する）"); } catch { } }
            else { try { if (File.Exists(Info.DesktopLink)) File.Delete(Info.DesktopLink); } catch { } }

            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Info.RegKey))
            {
                string un = "\"" + Path.Combine(dir, Info.UninstallExe) + "\" /uninstall";
                k.SetValue("DisplayName", Info.Name);
                k.SetValue("DisplayVersion", Info.Version);
                k.SetValue("Publisher", Info.Publisher);
                k.SetValue("DisplayIcon", ico);
                k.SetValue("InstallLocation", dir);
                k.SetValue("UninstallString", un);
                k.SetValue("QuietUninstallString", un);
                k.SetValue("URLInfoAbout", Info.Url);
                k.SetValue("HelpLink", Info.Url);
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                k.SetValue("EstimatedSize", (int)Math.Min(int.MaxValue, total / 1024), RegistryValueKind.DWord);
                k.SetValue("InstallDate", DateTime.Now.ToString("yyyyMMdd"));
            }
            Progress(100, "終わりました");
        }

        // zip の中の名前から、写す先を決める（フォルダの外に出ないように確かめる）
        static string SafeTarget(string baseDir, string rel)
        {
            string t = Path.GetFullPath(Path.Combine(baseDir, rel.Replace('/', '\\')));
            if (!Util.UnderPath(t, baseDir)) throw new Exception("zip の中の名前が正しくありません：" + rel);
            return t;
        }
    }

    // ---------- インストールの画面 ----------
    class SetupForm : Form
    {
        readonly byte[] zip;
        readonly Panel[] pages = new Panel[4];
        int page;
        readonly Button back = new Button(), next = new Button(), cancel = new Button();
        readonly TextBox dataBox = new TextBox();
        readonly CheckBox desktop = new CheckBox(), launch = new CheckBox();
        readonly ProgressBar bar = new ProgressBar();
        readonly Label status = new Label(), doneText = new Label();
        bool installing, installed;
        readonly Font font, bold, big;

        public SetupForm(byte[] zip)
        {
            this.zip = zip;
            font = Util.UiFont(9.75f, FontStyle.Regular);
            bold = Util.UiFont(9.75f, FontStyle.Bold);
            big = Util.UiFont(14f, FontStyle.Bold);
            SuspendLayout();
            AutoScaleDimensions = new SizeF(96F, 96F);
            AutoScaleMode = AutoScaleMode.Dpi;
            Font = font;
            Text = "ひらぷ ver" + Info.Version + " のインストール";
            Icon ic = Util.AppIcon(32);
            if (ic != null) Icon = ic;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = true;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(600, 440);

            // 上の帯
            Panel head = new Panel();
            head.SetBounds(0, 0, 600, 74);
            head.BackColor = Color.White;
            PictureBox pic = new PictureBox();
            pic.SetBounds(20, 13, 48, 48);
            pic.SizeMode = PictureBoxSizeMode.Zoom;
            try { Icon big48 = Util.AppIcon(48); if (big48 != null) pic.Image = big48.ToBitmap(); } catch { }
            head.Controls.Add(pic);
            Label t1 = new Label();
            t1.Text = "ひらぷ（ひらくプレゼンテーション）";
            t1.Font = big;
            t1.ForeColor = Color.FromArgb(33, 95, 154);
            t1.SetBounds(80, 12, 500, 30);
            head.Controls.Add(t1);
            Label t2 = new Label();
            t2.Text = "ver" + Info.Version + "　授業用のスライドを作って、そのまま発表できるアプリ";
            t2.ForeColor = Color.DimGray;
            t2.SetBounds(82, 44, 500, 22);
            head.Controls.Add(t2);
            Controls.Add(head);
            Label line = new Label();
            line.BorderStyle = BorderStyle.Fixed3D;
            line.SetBounds(0, 74, 600, 2);
            Controls.Add(line);

            for (int i = 0; i < pages.Length; i++)
            {
                pages[i] = new Panel();
                pages[i].SetBounds(24, 88, 552, 290);
                pages[i].Visible = i == 0;
                Controls.Add(pages[i]);
            }
            BuildWelcome(pages[0]);
            BuildOptions(pages[1]);
            BuildProgress(pages[2]);
            BuildDone(pages[3]);

            Label line2 = new Label();
            line2.BorderStyle = BorderStyle.Fixed3D;
            line2.SetBounds(0, 386, 600, 2);
            Controls.Add(line2);
            back.Text = "< 戻る";
            back.SetBounds(276, 398, 96, 30);
            back.Click += delegate { Go(page - 1); };
            next.SetBounds(378, 398, 96, 30);
            next.Click += delegate { Next(); };
            cancel.Text = "キャンセル";
            cancel.SetBounds(486, 398, 96, 30);
            cancel.Click += delegate { Close(); };
            Controls.Add(back);
            Controls.Add(next);
            Controls.Add(cancel);
            AcceptButton = next;
            ResumeLayout(false);
            Go(0);
            ActiveControl = next;
        }

        static Label Text1(Control parent, string text, int x, int y, int w, int h)
        {
            Label l = new Label();
            l.Text = text;
            l.SetBounds(x, y, w, h);
            parent.Controls.Add(l);
            return l;
        }

        void BuildWelcome(Panel p)
        {
            Label a = Text1(p, "ひらぷ ver" + Info.Version + " を、このパソコンに入れます。", 0, 0, 552, 22);
            a.Font = bold;
            Text1(p, "・入れる場所：" + Info.InstallDir + "\n" +
                     "　（このユーザーだけに入れます。管理者の権限はいりません）\n" +
                     "・使うには Microsoft Edge か Google Chrome が必要です（Windows には Edge が入っています）。\n" +
                     "・ライセンス：クリエイティブ・コモンズ 表示-非営利 4.0（CC BY-NC 4.0）", 0, 28, 552, 82);
            TextBox lic = new TextBox();
            lic.Multiline = true;
            lic.ReadOnly = true;
            lic.ScrollBars = ScrollBars.Vertical;
            lic.BackColor = Color.White;
            lic.Text = Installer.ReadLicense(zip).Replace("\r\n", "\n").Replace("\n", "\r\n");
            lic.SetBounds(0, 116, 552, 170);
            p.Controls.Add(lic);
        }

        void BuildOptions(Panel p)
        {
            Label a = Text1(p, "スライドの保存フォルダ", 0, 0, 552, 22);
            a.Font = bold;
            Text1(p, "作ったスライドを保存するフォルダです。Google ドライブや OneDrive（パソコン用のアプリ）のフォルダを選ぶと、ほかのパソコンでも同じスライドを使えます。あとで、ひらぷの一覧画面の「保存フォルダを変更する」でも変えられます。", 0, 26, 552, 60);
            string cur = Util.ConfiguredDataDir(Info.InstallDir);
            dataBox.Text = cur ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "ひらぷ");
            dataBox.SetBounds(0, 92, 452, 26);
            p.Controls.Add(dataBox);
            Button browse = new Button();
            browse.Text = "参照…";
            browse.SetBounds(460, 90, 92, 30);
            browse.Click += delegate { Browse(); };
            p.Controls.Add(browse);
            if (cur != null) Text1(p, "（前にインストールしたときの保存フォルダです）", 0, 122, 552, 20).ForeColor = Color.DimGray;
            Text1(p, "見本のスライド（「本アプリの使い方」など）を、このフォルダに入れます（同じ名前のものがあるときは入れません）。", 0, 148, 552, 40);
            desktop.Text = "デスクトップに「ひらぷ」のアイコンを作る";
            desktop.Checked = true;
            desktop.SetBounds(0, 200, 552, 26);
            p.Controls.Add(desktop);
            Text1(p, "スタートメニューにも「ひらぷ」を作ります。", 18, 228, 534, 22).ForeColor = Color.DimGray;
        }

        void BuildProgress(Panel p)
        {
            Label a = Text1(p, "インストールしています…", 0, 0, 552, 22);
            a.Font = bold;
            bar.SetBounds(0, 60, 552, 24);
            bar.Minimum = 0;
            bar.Maximum = 100;
            p.Controls.Add(bar);
            status.SetBounds(0, 92, 552, 40);
            p.Controls.Add(status);
        }

        void BuildDone(Panel p)
        {
            Label a = Text1(p, "インストールが終わりました", 0, 0, 552, 24);
            a.Font = bold;
            doneText.SetBounds(0, 32, 552, 170);
            p.Controls.Add(doneText);
            launch.Text = "ひらぷを起動する";
            launch.Checked = true;
            launch.SetBounds(0, 214, 552, 26);
            p.Controls.Add(launch);
        }

        void Browse()
        {
            using (FolderBrowserDialog d = new FolderBrowserDialog())
            {
                d.Description = "スライドを保存するフォルダを選んでください（中に「ひらぷ」フォルダを作ります）";
                d.ShowNewFolderButton = true;
                try
                {
                    string cur = dataBox.Text.Trim();
                    if (Directory.Exists(cur)) d.SelectedPath = cur;
                    else if (Directory.Exists(Path.GetDirectoryName(cur))) d.SelectedPath = Path.GetDirectoryName(cur);
                }
                catch { }
                if (d.ShowDialog(this) != DialogResult.OK) return;
                dataBox.Text = ResolveTarget(d.SelectedPath);
            }
        }

        // 選んだフォルダから、実際に保存するフォルダを決める（アプリの「保存フォルダを変更する」と同じ考え方）：
        // 空のフォルダ・「ひらぷ」という名前のフォルダ・スライドの入っているフォルダはそのまま。ほかは中に「ひらぷ」を作る
        static string ResolveTarget(string picked)
        {
            string full = Path.GetFullPath(picked).TrimEnd('\\');
            string name = Path.GetFileName(full);
            if (name == "ひらぷ" || name == "授業スライド") return full;
            try
            {
                if (Directory.Exists(full))
                {
                    if (Directory.GetFileSystemEntries(full).Length == 0) return full;
                    foreach (string d in Directory.GetDirectories(full))
                        if (File.Exists(Path.Combine(d, "project.json"))) return full;
                }
            }
            catch { }
            return Path.Combine(full.Length <= 3 ? full + "\\" : full, "ひらぷ");
        }

        void Go(int p)
        {
            if (p < 0 || p >= pages.Length) return;
            page = p;
            for (int i = 0; i < pages.Length; i++) pages[i].Visible = i == p;
            back.Visible = p == 1;
            next.Text = p == 0 ? "次へ >" : p == 1 ? "インストール" : "完了";
            next.Enabled = p != 2;
            cancel.Visible = p < 2;
        }

        void Next()
        {
            if (page == 0) { Go(1); return; }
            if (page == 1) { StartInstall(); return; }
            if (page == 3)
            {
                if (launch.Checked)
                {
                    try
                    {
                        ProcessStartInfo psi = new ProcessStartInfo(Path.Combine(Info.InstallDir, Info.ExeName));
                        psi.WorkingDirectory = Info.InstallDir;
                        Process.Start(psi);
                    }
                    catch (Exception ex) { MessageBox.Show(this, "ひらぷを起動できませんでした。\n" + ex.Message, Info.Name); }
                }
                Close();
            }
        }

        void StartInstall()
        {
            string data = dataBox.Text.Trim().Trim('"');
            try
            {
                if (data.Length == 0 || !Path.IsPathRooted(data)) throw new Exception("保存フォルダの場所を、ドライブから（例：C:\\Users\\…）入力してください。");
                data = Path.GetFullPath(data).TrimEnd('\\');
                if (data.Length <= 3) throw new Exception("ドライブの一番上は選べません。フォルダを選んでください。");
                if (Util.SamePath(data, Info.InstallDir) || Util.UnderPath(data, Info.InstallDir))
                    throw new Exception("アプリを入れる場所の中は、保存フォルダにできません。");
                Directory.CreateDirectory(data);
            }
            catch (Exception ex)
            {
                MessageBox.Show(this, "この保存フォルダは使えません。\n\n" + ex.Message, Info.Name, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            if (!Util.AskToCloseLauncher(this)) return;
            bool upgrade = Directory.Exists(Info.InstallDir);
            Installer ins = new Installer(zip);
            ins.DataDir = data;
            ins.DesktopIcon = desktop.Checked;
            ins.Progress = delegate (int v, string s)
            {
                BeginInvoke(new MethodInvoker(delegate { bar.Value = Math.Max(0, Math.Min(100, v)); status.Text = s; }));
            };
            installing = true;
            Go(2);
            Thread t = new Thread(delegate ()
            {
                Exception err = null;
                try { ins.Run(); } catch (Exception ex) { err = ex; }
                BeginInvoke(new MethodInvoker(delegate
                {
                    installing = false;
                    if (err != null)
                    {
                        MessageBox.Show(this, "インストールできませんでした。\n\n" + err.Message, Info.Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
                        Go(1);
                        return;
                    }
                    installed = true;
                    doneText.Text = (upgrade ? "ひらぷを新しくしました。" : "ひらぷを入れました。") + "\n\n" +
                        "・起動するには、デスクトップかスタートメニューの「ひらぷ」をクリックします。\n" +
                        "・使い終わったら、ひらぷの窓を閉じると終わります。\n" +
                        "・スライドの保存フォルダ：" + data + "\n" +
                        "・はじめての方は、一覧画面の「本アプリの使い方」をご覧ください。\n\n" +
                        "アンインストールは、Windows の「設定」→「アプリ」から「ひらぷ」を選んでください（保存したスライドは消えません）。";
                    Go(3);
                }));
            });
            t.IsBackground = false;
            t.Start();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (installing) { e.Cancel = true; return; }
            if (!installed && page < 2 && e.CloseReason == CloseReason.UserClosing)
            {
                if (MessageBox.Show(this, "インストールをやめますか？", Info.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) e.Cancel = true;
            }
            base.OnFormClosing(e);
        }
    }

    // ---------- アンインストール ----------
    static class Uninstaller
    {
        public static int Run(bool fromTemp)
        {
            string dir = Info.InstallDir;
            string self = Assembly.GetExecutingAssembly().Location;
            // インストール先の中から動いているときは、一時フォルダに写してから動かす（自分自身を消せるように）
            if (!fromTemp && Util.UnderPath(self, dir))
            {
                string tmp = Path.Combine(Path.GetTempPath(), "hirapu-uninstall-" + DateTime.Now.Ticks + ".exe");
                File.Copy(self, tmp, true);
                ProcessStartInfo psi = new ProcessStartInfo(tmp, "/uninstall /fromtemp");
                psi.WorkingDirectory = Path.GetTempPath();
                Process.Start(psi);
                return 0;
            }
            if (!Directory.Exists(dir) && Registry.CurrentUser.OpenSubKey(Info.RegKey) == null)
            {
                MessageBox.Show("ひらぷは、このパソコン（このユーザー）には入っていません。", Info.Name, MessageBoxButtons.OK, MessageBoxIcon.Information);
                ScheduleSelfDelete(self, fromTemp);
                return 0;
            }
            string data = Directory.Exists(dir) ? Util.ConfiguredDataDir(dir) : null;
            if (MessageBox.Show("ひらぷをアンインストールしますか？\n\n保存したスライドは消しません" +
                (data != null ? "（保存フォルダ：" + data + "）" : "") + "。",
                Info.Name + " のアンインストール", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
            {
                ScheduleSelfDelete(self, fromTemp);
                return 0;
            }
            if (!Util.AskToCloseLauncher(null)) { ScheduleSelfDelete(self, fromTemp); return 0; }

            List<string> errors = new List<string>();
            try { if (File.Exists(Info.StartMenuLink)) File.Delete(Info.StartMenuLink); } catch (Exception ex) { errors.Add(ex.Message); }
            try { if (File.Exists(Info.DesktopLink)) File.Delete(Info.DesktopLink); } catch (Exception ex) { errors.Add(ex.Message); }
            try { Registry.CurrentUser.DeleteSubKeyTree(Info.RegKey, false); } catch (Exception ex) { errors.Add(ex.Message); }

            // はじめの保存フォルダ（インストール先の「スライド」）にスライドがあるときは、それと設定を残す
            bool keepSlides = false;
            string slides = Path.Combine(dir, "スライド");
            try { keepSlides = Directory.Exists(slides) && Directory.GetFileSystemEntries(slides).Length > 0; } catch { keepSlides = true; }
            if (Directory.Exists(dir))
            {
                foreach (string d in Directory.GetDirectories(dir))
                {
                    string n = Path.GetFileName(d);
                    if (keepSlides && (n == "スライド" || n == "プリセット")) continue;
                    try { Util.DeleteTree(d); } catch (Exception ex) { errors.Add(ex.Message); }
                }
                foreach (string f in Directory.GetFiles(dir))
                {
                    if (keepSlides && Path.GetFileName(f) == "保存先.json") continue;
                    try { File.SetAttributes(f, FileAttributes.Normal); File.Delete(f); } catch (Exception ex) { errors.Add(ex.Message); }
                }
                if (!keepSlides) { try { Directory.Delete(dir, false); } catch { } }
            }
            // アプリの窓の設定と記録（%LOCALAPPDATA%\hirapu）
            try { Util.DeleteTree(Info.AppDataDir); } catch { }

            string msg = "ひらぷをアンインストールしました。";
            if (data != null && !Util.UnderPath(data, dir)) msg += "\n\n保存したスライドは残してあります：\n" + data;
            if (keepSlides) msg += "\n\nインストール先の「スライド」フォルダにスライドがあったので、残してあります：\n" + slides;
            if (errors.Count > 0) msg += "\n\n一部のファイルを消せませんでした（あとで手で消してください）：\n" + string.Join("\n", errors.ToArray());
            MessageBox.Show(msg, Info.Name, MessageBoxButtons.OK, errors.Count > 0 ? MessageBoxIcon.Warning : MessageBoxIcon.Information);
            ScheduleSelfDelete(self, fromTemp);
            return 0;
        }

        // 一時フォルダに写した自分を、終わったあとに消す
        static void ScheduleSelfDelete(string self, bool fromTemp)
        {
            if (!fromTemp) return;
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 > nul & del /f /q \"" + self + "\"");
                psi.CreateNoWindow = true;
                psi.UseShellExecute = false;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(psi);
            }
            catch { }
        }
    }
}
