# ひらぷ.exe（起動用）と hirapu-setup-stub.exe（インストーラーの元）を作る
#   使い方：python 作る.py      （Python 3）
#   ・Windows：Windows に入っている .NET Framework の C# コンパイラ（csc.exe）を使います。ほかに入れるものはありません
#   ・Linux など：mono の mcs と、.NET Framework 4.8 の参照アセンブリ（NuGet の microsoft.netframework.referenceassemblies.net48 の
#     build/.NETFramework/v4.8）を使います。その場所を環境変数 NETFX_REF に入れてください
#   できるもの：
#     ・ひらぷのフォルダ（このフォルダの2つ上）の ひらぷ.exe と hirapu.ico
#     ・このフォルダの hirapu-setup-stub.exe（公開版を作る.py が、後ろに公開版の zip を付けて hirapu-<版>-setup.exe にする）
import os, sys, shutil, subprocess
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(os.path.dirname(here))
sys.path.insert(0, here)
import make_res

def compiler():
    if os.name == 'nt':
        win = os.environ.get('WINDIR', r'C:\Windows')
        for fw in ('Framework64', 'Framework'):
            c = os.path.join(win, 'Microsoft.NET', fw, 'v4.0.30319', 'csc.exe')
            if os.path.exists(c): return [c, '/nologo'], '/'
        sys.exit('csc.exe が見つかりません（.NET Framework 4.x が必要です）')
    ref = os.environ.get('NETFX_REF')
    if not ref or not shutil.which('mcs'): sys.exit('mcs と NETFX_REF（.NET Framework 4.8 の参照アセンブリの場所）が必要です')
    base = ['mcs', '-nostdlib', '-noconfig', '-codepage:utf8'] + ['-r:' + os.path.join(ref, n + '.dll') for n in ('mscorlib', 'System', 'System.Core')]
    return base, '-'

def build(src, res, out, refs, asm):
    cmd, o = compiler()
    # できる .exe の中の名前（アセンブリ名）は asm にする（いったん _build フォルダに作ってから移す）
    os.makedirs(os.path.join(here, '_build'), exist_ok=True)
    tmp = os.path.join(here, '_build', asm + '.exe')
    args = cmd + [o + 'langversion:5', o + 'target:winexe', o + 'platform:anycpu', o + 'optimize+',
                  o + 'win32res:' + os.path.join(here, res), o + 'resource:' + os.path.join(here, 'hirapu.ico') + ',hirapu.ico',
                  o + 'out:' + tmp]
    ref = os.environ.get('NETFX_REF')
    for r in refs: args.append(o + 'r:' + (os.path.join(ref, r) if (os.name != 'nt' and ref) else r))
    args.append(os.path.join(here, src))
    print(' '.join(args))
    subprocess.check_call(args)
    shutil.move(tmp, out)
    shutil.rmtree(os.path.join(here, '_build'), ignore_errors=True)
    print('できました：', out, os.path.getsize(out), 'bytes')

os.chdir(here)
make_res.build('hirapu.ico', 'launcher.res', 'ひらぷ', 'ひらぷ.exe')
make_res.build('hirapu.ico', 'setup.res', 'ひらぷ インストーラー', 'hirapu-setup.exe')
build('Launcher.cs', 'launcher.res', os.path.join(root, 'ひらぷ.exe'),
      ['System.Windows.Forms.dll', 'System.Drawing.dll', 'System.Management.dll'], 'hirapu')
build('Setup.cs', 'setup.res', os.path.join(here, 'hirapu-setup-stub.exe'),
      ['System.Windows.Forms.dll', 'System.Drawing.dll', 'System.Web.Extensions.dll'], 'hirapu-setup')
shutil.copyfile(os.path.join(here, 'hirapu.ico'), os.path.join(root, 'hirapu.ico'))
