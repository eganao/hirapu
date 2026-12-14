# ひらぷのアイコン（青い角丸の四角に白い「ひ」、右上にオレンジの点）を作る
#   使い方：python make_icon.py <フォント（太字の日本語フォント .ttc/.ttf/.otf）>   （Pillow が必要：pip install pillow）
#   できるもの：hirapu.ico（16〜256）と hirapu-<大きさ>.png（このフォルダに）
#   フォントは Noto Sans CJK JP Bold（Linux）を使って作りました。Windows なら C:\Windows\Fonts\YuGothB.ttc などでも作れます（形は少し変わります）
from PIL import Image, ImageDraw, ImageFont
import struct, io
BLUE, ORANGE, WHITE = (33, 95, 154, 255), (233, 113, 50, 255), (255, 255, 255, 255)
import sys, os
FONT = sys.argv[1] if len(sys.argv) > 1 else '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
os.chdir(os.path.dirname(os.path.abspath(__file__)))

def draw(size, small=False):
    S = 1024
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    m = 24 if not small else 0                    # 小さいアイコンは余白なしで大きく
    r = 220 if not small else 190
    d.rounded_rectangle([m, m, S - 1 - m, S - 1 - m], radius=r, fill=BLUE)
    f = ImageFont.truetype(FONT, 690 if not small else 760, index=0)
    bb = d.textbbox((0, 0), 'ひ', font=f)
    w, h = bb[2] - bb[0], bb[3] - bb[1]
    x = (S - w) / 2 - bb[0] - (40 if not small else 40)
    y = (S - h) / 2 - bb[1] + (50 if not small else 50)
    d.text((x, y), 'ひ', font=f, fill=WHITE)
    cr = 72 if not small else 104                  # オレンジの点
    cx, cy = S - m - 160, m + 160
    if small: cx, cy = S - 150, 150
    d.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=ORANGE)
    return im.resize((size, size), Image.LANCZOS)

SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
imgs = {s: draw(s, small=(s <= 32)) for s in SIZES}
for s in [16, 32, 48, 180, 192, 512]:
    draw(s, small=(s <= 32)).save('hirapu-%d.png' % s)

def dib(im):
    """32ビットの BMP（アイコン用：高さは2倍、下から上、AND マスク付き）"""
    w, h = im.size
    px = im.convert('RGBA').load()
    hdr = struct.pack('<IiiHHIIiiII', 40, w, h * 2, 1, 32, 0, 0, 0, 0, 0, 0)
    rows = b''.join(bytes(b for x in range(w) for b in (px[x, y][2], px[x, y][1], px[x, y][0], px[x, y][3])) for y in range(h - 1, -1, -1))
    mrow = ((w + 31) // 32) * 4
    mask = bytes(mrow * h)
    return hdr + rows + mask

def entries():
    out = []
    for s in SIZES:
        im = imgs[s]
        if s >= 256:
            b = io.BytesIO(); im.save(b, 'PNG'); data = b.getvalue()
        else: data = dib(im)
        out.append((s, data))
    return out

def write_ico(path):
    es = entries()
    head = struct.pack('<HHH', 0, 1, len(es))
    off = 6 + 16 * len(es)
    dirs, blobs = b'', b''
    for s, data in es:
        dirs += struct.pack('<BBBBHHII', s % 256, s % 256, 0, 0, 1, 32, len(data), off + len(blobs))
        blobs += data
    open(path, 'wb').write(head + dirs + blobs)
write_ico('hirapu.ico')
print('hirapu.ico と png を作りました')
