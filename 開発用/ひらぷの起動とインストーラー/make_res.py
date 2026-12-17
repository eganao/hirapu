# Windows のプログラム（.exe）に入れるもの（アイコン・マニフェスト・版の情報）を、.res ファイルにまとめる
#   使い方：python make_res.py <アイコン.ico> <出力.res> <説明> <元のファイル名>
#   例    ：python make_res.py hirapu.ico launcher.res "ひらぷ" "ひらぷ.exe"
#   C# のコンパイラ（csc /win32res: または mcs -win32res:）で .exe に入れる
import struct, sys

VERSION = (1, 0, 1, 0)
COMPANY = '江上直樹'
PRODUCT = 'ひらぷ'
COPYRIGHT = 'Copyright (c) 2026 江上直樹（CC BY-NC 4.0）'

MANIFEST = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity version="1.0.1.0" name="hirapu.app" type="win32"/>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security>
      <requestedPrivileges>
        <requestedExecutionLevel level="asInvoker" uiAccess="false"/>
      </requestedPrivileges>
    </security>
  </trustInfo>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application>
      <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/>
      <supportedOS Id="{1f676c76-80e1-4239-95bb-83d0f6d0da78}"/>
      <supportedOS Id="{4a2f28e3-53b9-4441-ba9c-d69d4a4a6e38}"/>
      <supportedOS Id="{35138b9a-5d96-4fbd-8e2d-a2440225f93a}"/>
    </application>
  </compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true</dpiAware>
    </windowsSettings>
  </application>
  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/>
    </dependentAssembly>
  </dependency>
</assembly>
'''


def pad4(b):
    return b + b'\0' * ((4 - len(b) % 4) % 4)


def res_entry(rtype, rid, data, lang=0x0411, flags=0x1030):
    """.res の1件（型・番号は数で指定）"""
    hdr = struct.pack('<HHHH', 0xFFFF, rtype, 0xFFFF, rid)
    hdr += struct.pack('<IHHII', 0, flags, lang, 0, 0)
    head = struct.pack('<II', len(data), 8 + len(hdr)) + hdr
    return pad4(head + data)


def read_ico(path):
    b = open(path, 'rb').read()
    _, typ, n = struct.unpack_from('<HHH', b, 0)
    assert typ == 1
    out = []
    for i in range(n):
        w, h, cc, _, planes, bpp, size, off = struct.unpack_from('<BBBBHHII', b, 6 + 16 * i)
        out.append((w, h, cc, planes, bpp, b[off:off + size]))
    return out


def vs_node(key, value=b'', wtype=1, children=(), vlen=None):
    data = struct.pack('<HHH', 0, 0, wtype) + key.encode('utf-16le') + b'\0\0'
    data = pad4(data) + value
    for c in children:
        data = pad4(data) + c
    if vlen is None:
        vlen = len(value) // 2 if wtype == 1 else len(value)
    return struct.pack('<HH', len(data), vlen) + data[4:]


def vs_string(key, val):
    v = val.encode('utf-16le') + b'\0\0'
    return vs_node(key, v, 1, (), len(v) // 2)


def version_info(desc, filename):
    a, b, c, d = VERSION
    ms, ls = (a << 16) | b, (c << 16) | d
    fixed = struct.pack('<13I', 0xFEEF04BD, 0x00010000, ms, ls, ms, ls, 0x3F, 0, 0x00040004, 1, 0, 0, 0)
    vs = '%d.%d.%d.%d' % VERSION
    strings = [
        vs_string('CompanyName', COMPANY),
        vs_string('FileDescription', desc),
        vs_string('FileVersion', vs),
        vs_string('InternalName', filename),
        vs_string('LegalCopyright', COPYRIGHT),
        vs_string('OriginalFilename', filename),
        vs_string('ProductName', PRODUCT),
        vs_string('ProductVersion', '%d.%d.%d' % VERSION[:3]),
    ]
    table = vs_node('041104b0', b'', 1, strings, 0)
    sfi = vs_node('StringFileInfo', b'', 1, [table], 0)
    var = vs_node('Translation', struct.pack('<HH', 0x0411, 1200), 0, (), 4)
    vfi = vs_node('VarFileInfo', b'', 1, [var], 0)
    return vs_node('VS_VERSION_INFO', fixed, 0, [sfi, vfi], len(fixed))


def build(ico, out, desc, filename):
    res = pad4(struct.pack('<IIHHHHIHHII', 0, 32, 0xFFFF, 0, 0xFFFF, 0, 0, 0, 0, 0, 0))
    icons = read_ico(ico)
    group = struct.pack('<HHH', 0, 1, len(icons))
    for i, (w, h, cc, planes, bpp, data) in enumerate(icons, 1):
        res += res_entry(3, i, data)                      # RT_ICON
        group += struct.pack('<BBBBHHIH', w, h, cc, 0, planes, bpp, len(data), i)
    res += res_entry(14, 1, group)                        # RT_GROUP_ICON
    res += res_entry(16, 1, version_info(desc, filename), flags=0x0030)   # RT_VERSION
    res += res_entry(24, 1, MANIFEST.encode('utf-8'), lang=0, flags=0x0030)  # RT_MANIFEST
    open(out, 'wb').write(res)


if __name__ == '__main__':
    build(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4])
