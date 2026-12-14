# 受講生ページ（1つのHTMLファイル）を組み立てる（公開版）
#   元のファイル：開発用/受講生ページ/（student.html・student.css・student.js・student-quiz.js）と、
#                 app/js/（core.js・render.js・fb.js）・app/css/slide.css
#   できあがり  ：受講生ページ（アップロード用）/index.html
#                 （Firebase の設定は index.html に入れず、同じ場所の firebase-config.js を読み込む）
#   使い方      ：python 開発用/受講生ページを組み立てる.py   （Python 3）
import os, sys
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
app = os.path.join(root, 'app')
src = os.path.join(here, '受講生ページ')
def rd(*p):
    with open(os.path.join(*p), encoding='utf-8') as f: return f.read()
html = rd(src, 'student.html')
scripts = [rd(app, 'js', n) for n in ['core.js', 'render.js', 'fb.js']] + [rd(src, n) for n in ['student.js', 'student-quiz.js']]
js = '\n'.join(scripts)
if '</script' in js.lower(): sys.exit('script contains </script')
if html.count('<script>\n/*@@SCRIPTS@@*/') != 1: sys.exit('student.html の形が変わっています')
html = html.replace('<script>\n/*@@SCRIPTS@@*/', '<script src="firebase-config.js"></script>\n<script>\n/*@@SCRIPTS@@*/')
html = html.replace('/*@@SLIDE_CSS@@*/', rd(app, 'css', 'slide.css')).replace('/*@@STUDENT_CSS@@*/', rd(src, 'student.css')).replace('/*@@SCRIPTS@@*/', js)
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, '受講生ページ（アップロード用）', 'index.html')
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, 'w', encoding='utf-8', newline='\n') as f: f.write(html)
print(out, len(html.encode('utf-8')), 'bytes')
