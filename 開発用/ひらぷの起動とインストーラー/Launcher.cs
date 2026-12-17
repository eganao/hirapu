// ひらぷ：起動用のプログラム（ひらぷ.exe）
//
//   ・黒い窓（PowerShell）を出さずに、保存用のサーバー（app\server.ps1）を動かす
//   ・アプリの窓を開く（Microsoft Edge か Google Chrome の「アプリ」の窓。アドレス欄やタブのない窓）
//   ・アプリの窓をすべて閉じると、サーバーも止めて終わる
//   ・動いているあいだは、通知領域（画面の右下）に「ひらぷ」のアイコンを出す（右クリックで「開く」「終了」）
//   ・2回目にダブルクリックしたときは、新しい窓を開くだけ（サーバーは1つ）
//
//   Edge と Chrome のどちらもないときは、ふだんのブラウザで開き、通知領域のアイコンの「終了」で終わる。
//   アプリの窓は、ひらぷ専用の設定（%LOCALAPPDATA%\hirapu\browser）で開く（ふだんのブラウザの設定とは分ける）。
//   記録（うまく動かないときに見る）：%LOCALAPPDATA%\hirapu\hirapu-log.txt
//
//   作り方：開発用\ひらぷの起動とインストーラー\README.txt を見てください（C# 5 の書き方だけを使う。Windows の csc.exe でも作れる）
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Management;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("ひらぷ")]
[assembly: AssemblyProduct("ひらぷ")]
[assembly: AssemblyCompany("江上直樹")]
[assembly: AssemblyCopyright("Copyright (c) 2026 江上直樹（CC BY-NC 4.0）")]
[assembly: AssemblyVersion("1.0.1.0")]
[assembly: AssemblyFileVersion("1.0.1.0")]

namespace Hirapu
{
    static class Program
    {
        public const string MutexName = "Local\\hirapu-launcher-v1";
        public const string OpenEventName = "Local\\hirapu-open-window-v1";

        [STAThread]
        static void Main(string[] args)
        {
            try { Native.SetProcessDPIAware(); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool created;
            using (Mutex mutex = new Mutex(true, MutexName, out created))
            {
                if (!created)
                {
                    // すでに動いている：そちらに「窓を開いて」と知らせるだけ
                    try
                    {
                        EventWaitHandle ev = EventWaitHandle.OpenExisting(OpenEventName);
                        ev.Set();
                        ev.Close();
                    }
                    catch
                    {
                        MessageBox.Show("ひらぷは、もう起動しています。", "ひらぷ", MessageBoxButtons.OK, MessageBoxIcon.Information);
                    }
                    return;
                }
                LauncherContext ctx = null;
                try
                {
                    ctx = new LauncherContext();
                    Application.Run(ctx);
                }
                catch (Exception ex)
                {
                    Log.Write("止まりました：" + ex);
                    MessageBox.Show("ひらぷを動かせませんでした。\n\n" + ex.Message, "ひらぷ", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    if (ctx != null) ctx.StopServer();
                }
                GC.KeepAlive(mutex);
            }
        }
    }

    // 記録のファイル
    static class Log
    {
        static readonly object Lock = new object();
        static StreamWriter writer;
        public static string Dir
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "hirapu"); }
        }
        public static string FilePath { get { return Path.Combine(Dir, "hirapu-log.txt"); } }
        public static void Open()
        {
            try
            {
                Directory.CreateDirectory(Dir);
                writer = new StreamWriter(FilePath, false, new UTF8Encoding(true));
                writer.AutoFlush = true;
            }
            catch { writer = null; }
        }
        public static void Write(string s)
        {
            lock (Lock)
            {
                if (writer == null) return;
                try { writer.WriteLine(DateTime.Now.ToString("HH:mm:ss") + "  " + s); } catch { }
            }
        }
        public static string Tail(int lines)
        {
            try
            {
                string[] all;
                lock (Lock)
                {
                    using (FileStream fs = new FileStream(FilePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    using (StreamReader r = new StreamReader(fs, Encoding.UTF8))
                        all = r.ReadToEnd().Replace("\r\n", "\n").Split('\n');
                }
                int from = Math.Max(0, all.Length - lines);
                return string.Join("\n", all, from, all.Length - from).Trim();
            }
            catch { return ""; }
        }
    }

    class LauncherContext : ApplicationContext
    {
        readonly string root;                 // ひらぷのフォルダ（このプログラムのあるフォルダ）
        readonly string profileDir;           // アプリの窓の専用の設定
        readonly string portFile;
        readonly NotifyIcon tray;
        readonly Control ui;                  // ほかのスレッドから、画面のスレッドで動かすため
        readonly EventWaitHandle openEvent;
        Process server;
        Job job;
        int port;
        bool usingOtherServer;                // ほかに起動していたサーバーを使う（自分では止めない）
        string browserExe;                    // Edge か Chrome（なければ null：ふだんのブラウザ）
        string browserProcessName;
        bool openWhenReady = true;
        volatile bool quitting;
        bool watching;
        DateTime startedAt = DateTime.Now;
        System.Windows.Forms.Timer startTimer;

        public LauncherContext()
        {
            root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            Log.Open();
            Log.Write("ひらぷ 1.0.1 を起動します：" + root);
            profileDir = Path.Combine(Log.Dir, "browser");
            portFile = Path.Combine(Log.Dir, "port-" + Process.GetCurrentProcess().Id + ".txt");

            ui = new Control();
            ui.CreateControl();
            GC.KeepAlive(ui.Handle);   // ほかのスレッドから BeginInvoke できるように、窓のハンドルを作っておく

            tray = new NotifyIcon();
            tray.Icon = AppIcon.Get(SystemInformation.SmallIconSize);
            tray.Text = "ひらぷ（起動しています…）";
            ContextMenuStrip menu = new ContextMenuStrip();
            ToolStripMenuItem open = new ToolStripMenuItem("ひらぷの窓を開く");
            open.Font = new Font(open.Font, FontStyle.Bold);
            open.Click += delegate { OpenWindow(); };
            menu.Items.Add(open);
            ToolStripMenuItem log = new ToolStripMenuItem("記録（うまく動かないとき）を見る");
            log.Click += delegate { try { Process.Start("notepad.exe", "\"" + Log.FilePath + "\""); } catch { } };
            menu.Items.Add(log);
            menu.Items.Add(new ToolStripSeparator());
            ToolStripMenuItem quit = new ToolStripMenuItem("ひらぷを終了");
            quit.Click += delegate { Quit(true); };
            menu.Items.Add(quit);
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += delegate { OpenWindow(); };
            tray.Visible = true;

            // 2回目のダブルクリック（別のひらぷ.exe）から「窓を開いて」と言われたとき
            openEvent = new EventWaitHandle(false, EventResetMode.AutoReset, Program.OpenEventName);
            Thread t = new Thread(delegate ()
            {
                while (!quitting)
                {
                    try { if (!openEvent.WaitOne(1000)) continue; } catch { return; }
                    if (quitting) return;
                    try { ui.BeginInvoke(new MethodInvoker(OpenWindow)); } catch { }
                }
            });
            t.IsBackground = true;
            t.Start();

            FindBrowser();
            StartServer();
        }

        // ---------- 保存用のサーバー（PowerShell）を、窓を出さずに動かす ----------
        void StartServer()
        {
            string script = Path.Combine(root, "app", "server.ps1");
            if (!File.Exists(script))
            {
                Fail("「app」フォルダの server.ps1 が見つかりません。\nひらぷ.exe は、ひらぷのフォルダ（app フォルダのあるところ）に置いたまま使ってください。\n\n探した場所：" + script);
                return;
            }
            try { if (File.Exists(portFile)) File.Delete(portFile); } catch { }
            string ps = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell\\v1.0\\powershell.exe");
            if (!File.Exists(ps)) ps = "powershell.exe";
            ProcessStartInfo psi = new ProcessStartInfo(ps,
                "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + script + "\" -NoBrowser");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            psi.WorkingDirectory = root;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.RedirectStandardInput = true;
            Encoding oem = Encoding.Default;
            try { oem = Encoding.GetEncoding(System.Globalization.CultureInfo.CurrentCulture.TextInfo.OEMCodePage); } catch { }
            psi.StandardOutputEncoding = oem;
            psi.StandardErrorEncoding = oem;
            psi.EnvironmentVariables["HIRAPU_PORTFILE"] = portFile;
            Log.Write("サーバーを起動します：" + ps + " " + psi.Arguments);
            try
            {
                server = new Process();
                server.StartInfo = psi;
                server.OutputDataReceived += delegate (object s, DataReceivedEventArgs e) { if (e.Data != null && e.Data.Trim().Length > 0) Log.Write("[server] " + e.Data); };
                server.ErrorDataReceived += delegate (object s, DataReceivedEventArgs e) { if (e.Data != null && e.Data.Trim().Length > 0) Log.Write("[server:error] " + e.Data); };
                server.Start();
                try { server.StandardInput.Close(); } catch { }
                // このプログラムが止まったときに、サーバーもいっしょに止まるようにする
                try { job = new Job(); job.Add(server); } catch (Exception ex) { Log.Write("Job を使えませんでした：" + ex.Message); }
                server.BeginOutputReadLine();
                server.BeginErrorReadLine();
            }
            catch (Exception ex)
            {
                Fail("PowerShell を起動できませんでした。\n\n" + ex.Message);
                return;
            }
            startTimer = new System.Windows.Forms.Timer();
            startTimer.Interval = 150;
            startTimer.Tick += delegate { CheckStarted(); };
            startTimer.Start();
        }

        void CheckStarted()
        {
            if (quitting) { startTimer.Stop(); return; }
            int p = ReadPort();
            if (p > 0)
            {
                startTimer.Stop();
                port = p;
                bool exited = false;
                try { exited = server.HasExited; } catch { }
                if (exited)
                {
                    usingOtherServer = true;   // ほかに起動していたサーバー（予備の起動方法など）を使う
                    Log.Write("ほかに起動しているサーバーを使います：" + port);
                }
                Log.Write("サーバーが起動しました：http://localhost:" + port + "/");
                tray.Text = "ひらぷ（右クリックで終了）";
                if (openWhenReady) OpenWindow();
                StartWatching();
                return;
            }
            bool dead = false;
            try { dead = server.HasExited; } catch { }
            if (dead)
            {
                // サーバーが止まった：ポートのファイルが書かれていないか、もう一度だけ見る
                Thread.Sleep(300);
                if (ReadPort() > 0) return;
                startTimer.Stop();
                int code = -1;
                try { code = server.ExitCode; } catch { }
                Log.Write("サーバーが止まりました（終了コード " + code + "）");
                Fail("保存用のサーバーを起動できませんでした。");
                return;
            }
            if ((DateTime.Now - startedAt).TotalSeconds > 60)
            {
                startTimer.Stop();
                Log.Write("60秒待っても起動しませんでした");
                Fail("保存用のサーバーの起動に時間がかかりすぎています。");
            }
        }

        int ReadPort()
        {
            try
            {
                if (!File.Exists(portFile)) return 0;
                string s = File.ReadAllText(portFile).Trim();
                int p;
                if (int.TryParse(s, out p) && p > 0 && p < 65536) return p;
            }
            catch { }
            return 0;
        }

        void Fail(string msg)
        {
            string tail = Log.Tail(12);
            MessageBox.Show(msg +
                "\n\n・もう一度、ひらぷ.exe をダブルクリックしてみてください。" +
                "\n・それでも起動しないときは、app フォルダの「ひらぷを起動（予備）.bat」で起動できます。" +
                (tail.Length > 0 ? "\n\n記録（" + Log.FilePath + "）の最後：\n" + tail : ""),
                "ひらぷを起動できませんでした", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Quit(false);
        }

        // ---------- アプリの窓を開く ----------
        void FindBrowser()
        {
            string[] names = { "msedge.exe", "chrome.exe" };
            foreach (string n in names)
            {
                string p = FindExe(n);
                if (p != null)
                {
                    browserExe = p;
                    browserProcessName = n;
                    Log.Write("アプリの窓に使うブラウザ：" + p);
                    return;
                }
            }
            Log.Write("Edge・Chrome が見つからないので、ふだんのブラウザで開きます");
        }

        static string FindExe(string name)
        {
            List<string> cands = new List<string>();
            foreach (RegistryHive hive in new RegistryHive[] { RegistryHive.CurrentUser, RegistryHive.LocalMachine })
            {
                foreach (RegistryView view in new RegistryView[] { RegistryView.Registry64, RegistryView.Registry32 })
                {
                    try
                    {
                        using (RegistryKey b = RegistryKey.OpenBaseKey(hive, view))
                        using (RegistryKey k = b.OpenSubKey("SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\" + name))
                        {
                            if (k != null)
                            {
                                string v = k.GetValue("") as string;
                                if (!string.IsNullOrEmpty(v)) cands.Add(v.Trim('"'));
                            }
                        }
                    }
                    catch { }
                }
            }
            string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)");
            string pf = Environment.GetEnvironmentVariable("ProgramW6432");
            if (string.IsNullOrEmpty(pf)) pf = Environment.GetEnvironmentVariable("ProgramFiles");
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string sub = name == "msedge.exe" ? "Microsoft\\Edge\\Application\\" : "Google\\Chrome\\Application\\";
            foreach (string b in new string[] { pf86, pf, local })
                if (!string.IsNullOrEmpty(b)) cands.Add(Path.Combine(b, sub + name));
            foreach (string c in cands)
            {
                try { if (File.Exists(c)) return c; } catch { }
            }
            return null;
        }

        string Url { get { return "http://localhost:" + port + "/"; } }

        void OpenWindow()
        {
            if (quitting) return;
            if (port <= 0) { openWhenReady = true; return; }
            try
            {
                if (browserExe != null)
                {
                    bool first = !Directory.Exists(profileDir);
                    string args = "--app=" + Url +
                        " --user-data-dir=\"" + profileDir + "\"" +
                        " --no-first-run --no-default-browser-check" +
                        (first ? " --start-maximized" : "");
                    Log.Write("窓を開きます：" + browserExe + " " + args);
                    Process.Start(browserExe, args);
                }
                else
                {
                    Process.Start(Url);
                    tray.ShowBalloonTip(8000, "ひらぷ",
                        "ブラウザで開きました。使い終わったら、右下の「ひらぷ」のアイコンを右クリックして「ひらぷを終了」を選んでください。", ToolTipIcon.Info);
                }
            }
            catch (Exception ex)
            {
                Log.Write("窓を開けませんでした：" + ex.Message);
                try { Process.Start(Url); } catch { }
            }
        }

        // ---------- アプリの窓が閉じられたかを見張る ----------
        // ひらぷ専用の設定（--user-data-dir）で動いているブラウザの、見えている窓を数える。
        // 一度窓が開いたあと、窓が1つもない状態が続いたら、サーバーを止めて終わる。
        void StartWatching()
        {
            if (browserExe == null || watching) return;
            watching = true;
            Thread t = new Thread(WatchLoop);
            t.IsBackground = true;
            t.Start();
        }

        void WatchLoop()
        {
            bool seen = false;
            int missing = 0, errors = 0;
            DateTime since = DateTime.Now;
            while (!quitting)
            {
                Thread.Sleep(1500);
                int n;
                try { n = CountAppWindows(); errors = 0; }
                catch (Exception ex)
                {
                    if (++errors == 3)
                    {
                        Log.Write("窓を数えられません（通知領域のアイコンの「終了」で終わってください）：" + ex.Message);
                        try { ui.BeginInvoke(new MethodInvoker(delegate {
                            tray.ShowBalloonTip(8000, "ひらぷ", "使い終わったら、右下の「ひらぷ」のアイコンを右クリックして「ひらぷを終了」を選んでください。", ToolTipIcon.Info);
                        })); } catch { }
                    }
                    if (errors >= 3) { Thread.Sleep(5000); }
                    continue;
                }
                if (n > 0) { seen = true; missing = 0; continue; }
                if (!seen)
                {
                    // 窓がまだ一度も見えていない（起動に時間がかかっている）：しばらく待つ
                    if ((DateTime.Now - since).TotalSeconds > 90)
                    {
                        Log.Write("アプリの窓が見つかりません。通知領域のアイコンから終了してください");
                        return;
                    }
                    continue;
                }
                if (++missing >= 2)
                {
                    Log.Write("アプリの窓がすべて閉じられたので、終了します");
                    try { ui.BeginInvoke(new MethodInvoker(delegate { Quit(false); })); } catch { }
                    return;
                }
            }
        }

        int CountAppWindows()
        {
            HashSet<int> pids = new HashSet<int>();
            string key = profileDir.ToLowerInvariant();
            using (ManagementObjectSearcher q = new ManagementObjectSearcher(
                "SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name = '" + browserProcessName + "'"))
            using (ManagementObjectCollection list = q.Get())
            {
                foreach (ManagementBaseObject o in list)
                {
                    using (o)
                    {
                        string cmd = o["CommandLine"] as string;
                        if (cmd != null && cmd.ToLowerInvariant().Contains(key))
                            pids.Add(Convert.ToInt32(o["ProcessId"]));
                    }
                }
            }
            if (pids.Count == 0) return 0;
            return Native.CountTopWindows(pids);
        }

        // ---------- 終わる ----------
        public void StopServer()
        {
            try
            {
                if (server != null && !usingOtherServer && !server.HasExited)
                {
                    Log.Write("サーバーを止めます");
                    server.Kill();
                    server.WaitForExit(3000);
                }
            }
            catch { }
            try { if (job != null) job.Dispose(); } catch { }
            try { if (File.Exists(portFile)) File.Delete(portFile); } catch { }
        }

        void Quit(bool closeWindows)
        {
            if (quitting) return;
            quitting = true;
            if (startTimer != null) startTimer.Stop();
            if (closeWindows && browserExe != null)
            {
                // 「終了」を選んだとき：開いているアプリの窓も閉じる（閉じる前の保存を待つ）
                try { Native.CloseWindowsOfProfile(browserProcessName, profileDir); Thread.Sleep(1500); } catch { }
            }
            StopServer();
            tray.Visible = false;
            tray.Dispose();
            try { openEvent.Close(); } catch { }
            Log.Write("終了しました");
            ExitThread();
        }
    }

    // アイコン（このプログラムに入れてある hirapu.ico）
    static class AppIcon
    {
        public static Icon Get(Size size)
        {
            try
            {
                using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("hirapu.ico"))
                    if (s != null) return new Icon(s, size);
            }
            catch { }
            try { return Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            return SystemIcons.Application;
        }
    }

    // 「このプログラムが止まったら、サーバーも止める」ための Windows の仕組み（Job オブジェクト）
    // （サーバーがさらに起動するもの（フォルダを選ぶ画面など）は、Job に入れない）
    class Job : IDisposable
    {
        IntPtr handle;
        public Job()
        {
            handle = Native.CreateJobObject(IntPtr.Zero, null);
            if (handle == IntPtr.Zero) throw new Exception("CreateJobObject");
            Native.JOBOBJECT_EXTENDED_LIMIT_INFORMATION info = new Native.JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            info.BasicLimitInformation.LimitFlags = 0x2000 /* KILL_ON_JOB_CLOSE */ | 0x1000 /* SILENT_BREAKAWAY_OK */;
            int len = Marshal.SizeOf(typeof(Native.JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
            IntPtr p = Marshal.AllocHGlobal(len);
            try
            {
                Marshal.StructureToPtr(info, p, false);
                if (!Native.SetInformationJobObject(handle, 9 /* ExtendedLimitInformation */, p, (uint)len))
                    throw new Exception("SetInformationJobObject " + Marshal.GetLastWin32Error());
            }
            finally { Marshal.FreeHGlobal(p); }
        }
        public void Add(Process p)
        {
            if (!Native.AssignProcessToJobObject(handle, p.Handle))
                throw new Exception("AssignProcessToJobObject " + Marshal.GetLastWin32Error());
        }
        public void Dispose()
        {
            if (handle != IntPtr.Zero) { Native.CloseHandle(handle); handle = IntPtr.Zero; }
        }
    }

    static class Native
    {
        [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr CreateJobObject(IntPtr attrs, string name);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint len);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
        [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);

        [StructLayout(LayoutKind.Sequential)]
        public struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }
        [StructLayout(LayoutKind.Sequential)]
        public struct IO_COUNTERS
        {
            public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount;
        }
        [StructLayout(LayoutKind.Sequential)]
        public struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hWnd);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hWnd, uint cmd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hWnd, StringBuilder buf, int max);
        [DllImport("user32.dll", EntryPoint = "GetWindowLong")] static extern int GetWindowLong32(IntPtr hWnd, int index);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr w, IntPtr l);

        // ブラウザの「窓」（タイトルがあり、見えていて、ほかの窓に付いていない、ふつうの窓）を探す
        static List<IntPtr> TopWindows(HashSet<int> pids)
        {
            List<IntPtr> found = new List<IntPtr>();
            EnumWindowsProc cb = delegate (IntPtr h, IntPtr l)
            {
                uint pid;
                GetWindowThreadProcessId(h, out pid);
                if (!pids.Contains((int)pid)) return true;
                if (!IsWindowVisible(h)) return true;
                if (GetWindow(h, 4 /* GW_OWNER */) != IntPtr.Zero) return true;
                if (GetWindowTextLength(h) == 0) return true;
                int ex = GetWindowLong32(h, -20 /* GWL_EXSTYLE */);
                if ((ex & 0x80 /* WS_EX_TOOLWINDOW */) != 0) return true;
                StringBuilder cls = new StringBuilder(64);
                GetClassName(h, cls, cls.Capacity);
                if (!cls.ToString().StartsWith("Chrome_WidgetWin")) return true;
                found.Add(h);
                return true;
            };
            EnumWindows(cb, IntPtr.Zero);
            GC.KeepAlive(cb);
            return found;
        }

        public static int CountTopWindows(HashSet<int> pids) { return TopWindows(pids).Count; }

        public static void CloseWindowsOfProfile(string processName, string profileDir)
        {
            HashSet<int> pids = new HashSet<int>();
            string key = profileDir.ToLowerInvariant();
            using (ManagementObjectSearcher q = new ManagementObjectSearcher(
                "SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name = '" + processName + "'"))
            using (ManagementObjectCollection list = q.Get())
            {
                foreach (ManagementBaseObject o in list)
                {
                    using (o)
                    {
                        string cmd = o["CommandLine"] as string;
                        if (cmd != null && cmd.ToLowerInvariant().Contains(key)) pids.Add(Convert.ToInt32(o["ProcessId"]));
                    }
                }
            }
            foreach (IntPtr h in TopWindows(pids)) PostMessage(h, 0x0010 /* WM_CLOSE */, IntPtr.Zero, IntPtr.Zero);
        }
    }
}
