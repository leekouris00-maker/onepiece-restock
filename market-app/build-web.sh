#!/bin/sh
# Builds the website version into ./web-dist, ready for GitHub Pages at https://onemate.au/
set -e
# Public connection details (safe to publish: the publishable key only allows what the row rules allow)
export EXPO_PUBLIC_SUPABASE_URL="${EXPO_PUBLIC_SUPABASE_URL:-https://drcrswtieglukyfgotgj.supabase.co}"
export EXPO_PUBLIC_SUPABASE_ANON_KEY="${EXPO_PUBLIC_SUPABASE_ANON_KEY:-sb_publishable_QnzxIZSLZgBLS13xNo2png_JMYeP7FB}"
rm -rf web-dist
CI=1 npx expo export --platform web --output-dir web-dist
python3 - <<'PY'
p='web-dist/index.html'; s=open(p).read()
# iPhones zoom in on their own when you tap a small text box unless zooming is capped; the cap doesn't stop pinching there.
# On Android it does stop pinching, so it's added on iPhones and iPads only (30 Dec 2026).
tags=('<script>/iPhone|iPad|Macintosh.*Mobile/.test(navigator.userAgent)&&(document.querySelector("meta[name=viewport]").content+=", maximum-scale=1")</script>'
 '<meta name="impact-site-verification" value="e6569d2e-99ef-4999-9abd-995c87ece3d0">'   # TCGplayer affiliate program (Impact) site check
 '<meta name="apple-mobile-web-app-capable" content="yes">'
 '<meta name="mobile-web-app-capable" content="yes">'
 '<meta name="apple-mobile-web-app-status-bar-style" content="black">'
 '<meta name="apple-mobile-web-app-title" content="OneMate">'
 '<meta name="theme-color" content="#0a0a09">'
 '<link rel="apple-touch-icon" href="/apple-touch-icon.png">'
 '<link rel="icon" href="/favicon.ico" sizes="any">'
 '<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">'
 '<link rel="manifest" href="/manifest.json">'
 '<style>html,body{background:#0a0a09;margin:0}</style>'
 # what search results and shared links (Messages, Discord, Instagram, Facebook) show
 '<meta name="description" content="One Piece Card Game prices in A$ for every English and Japanese set and promo. Scan and track your collection, find eBay deals and follow the meta.">'
 '<meta property="og:type" content="website"><meta property="og:site_name" content="OneMate"><meta property="og:url" content="https://onemate.au/">'
 '<meta property="og:title" content="OneMate · One Piece card prices and collection">'
 '<meta property="og:description" content="Prices for every One Piece set and promo in A$, a camera scanner, your collection, eBay deals and the meta.">'
 '<meta property="og:image" content="https://onemate.au/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
 '<meta name="twitter:card" content="summary_large_image">')
import glob, os
# Fonts the app waits for before it draws: ask for them straight away, alongside the app's code
USED=('Geist_400Regular.','Geist_500Medium.','Geist_600SemiBold.','GeistMono_500Medium.')
fonts=sorted([f for f in glob.glob('web-dist/assets/**/Geist*.ttf', recursive=True) if os.path.basename(f).startswith(USED)]+glob.glob('web-dist/assets/**/Ionicons.*.ttf', recursive=True))
# Open the connections to the card-picture server and the database while the app's code loads
import os as _os
tags+='<link rel="preconnect" href="https://tcgplayer-cdn.tcgplayer.com"><link rel="preconnect" href="https://img.onemate.au"><link rel="preconnect" href="https://wsrv.nl"><link rel="preconnect" href="'+_os.environ['EXPO_PUBLIC_SUPABASE_URL']+'" crossorigin>'
# The small fonts (scripts/webfonts.py) take the place of the full ones, under the same names: browsers go by what's in
# the file, not by its ending. A new icon that isn't in the small icon font yet: that build keeps the full one.
import subprocess, shutil
small_icons=subprocess.run(['python3','scripts/webfonts.py','--check']).returncode==0
for f in fonts:
    w='webfonts/'+os.path.basename(f).split('.')[0]+'.woff2'
    if os.path.exists(w) and (small_icons or 'Ionicons' not in w): shutil.copyfile(w,f)
tags+=''.join('<link rel="preload" as="font" type="font/ttf" crossorigin href="/'+os.path.relpath(f,'web-dist').replace(os.sep,'/')+'">' for f in fonts)
s=s.replace('</head>', tags+'</head>',1)
s=s.replace('content="width=device-width, initial-scale=1, shrink-to-fit=no"','content="width=device-width, initial-scale=1, viewport-fit=cover"')
open(p,'w').write(s); open('web-dist/404.html','w').write(s); open('web-dist/.nojekyll','w').write(''); open('web-dist/CNAME','w').write('onemate.au\n')
import json
# The screens people open most (the five tabs, card and item pages, the scanner): the app loads their code ahead of time
# (src/preload.js). Only these: loading every screen's code took more of the phone's time than it saved.
FIRST=('index-','search-','market-','portfolio-','account-','[k]-','[id]-','scan-')
chunks=[os.path.basename(f) for f in glob.glob('web-dist/_expo/static/js/web/*.js')]
screens=sorted((c for c in chunks if c.startswith(FIRST)), key=lambda c: (next(i for i,f in enumerate(FIRST) if c.startswith(f)), c))
page=open(p).read()
assert page.count('</head>')==1
# file names only: src/update.js spots a new version by the code-file paths in the page, which must stay the page's own scripts
page=page.replace('</head>', '<script>window.__screens='+json.dumps(screens)+'</script></head>',1)
open(p,'w').write(page); open('web-dist/404.html','w').write(page)
# A file of its own for each page with a fixed address (src/pagetitles.json). GitHub Pages answers any address it has no
# file for with "404 not found" plus the app: it looks right to a person, but Google leaves such pages out and shared
# links get no preview. Same page, same code files; only the name, description and address differ.
import html
for path,info in json.load(open('src/pagetitles.json')).items():
    name=info[0] if info[0].startswith('OneMate') else info[0]+' · OneMate'
    q=page
    def swap(a,b):
        global q
        assert q.count(a)==1,(path,a)
        q=q.replace(a,b)
    swap('<title>OneMate</title>','<title>'+html.escape(name)+'</title>')
    swap('content="OneMate · One Piece card prices and collection"','content="'+html.escape(name)+'"')
    swap('<meta property="og:url" content="https://onemate.au/">','<meta property="og:url" content="https://onemate.au'+path+'">')
    if len(info)>1:
        swap('<meta name="description" content="One Piece Card Game prices in A$ for every English and Japanese set and promo. Scan and track your collection, find eBay deals and follow the meta.">','<meta name="description" content="'+html.escape(info[1])+'">')
        swap('<meta property="og:description" content="Prices for every One Piece set and promo in A$, a camera scanner, your collection, eBay deals and the meta.">','<meta property="og:description" content="'+html.escape(info[1])+'">')
    open('web-dist'+path+'.html','w').write(q)
# Offline copy: tell the service worker every screen's code file of this build, so it saves them all when it installs
built=sorted('_expo/static/js/web/'+os.path.basename(f) for f in glob.glob('web-dist/_expo/static/js/web/*.js'))
sw=open('web-dist/sw.js').read()
assert sw.count('const PRECACHE = [];')==1
open('web-dist/sw.js','w').write(sw.replace('const PRECACHE = [];', 'const PRECACHE = '+json.dumps(built)+';'))
PY
# Card scanner: the text reader (tesseract.js) runs on the phone; ship its files with the site so
# nothing depends on another website. Only the LSTM engines are used (no legacy engine).
mkdir -p web-dist/ocr
cp node_modules/tesseract.js/dist/tesseract.min.js node_modules/tesseract.js/dist/worker.min.js web-dist/ocr/
CORE=$(node -p "require('path').dirname(require.resolve('tesseract.js-core/package.json', { paths: [require('path').dirname(require.resolve('tesseract.js/package.json'))] }))")
cp "$CORE"/tesseract-core-lstm.wasm.js "$CORE"/tesseract-core-simd-lstm.wasm.js "$CORE"/tesseract-core-relaxedsimd-lstm.wasm.js web-dist/ocr/
cp node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz web-dist/ocr/
# The scanner's main reader (PP-OCRv6 on ONNX Runtime, src/scanreader.js). The engine is gzipped here and unpacked on
# the phone, so its size doesn't depend on the web host. New model or engine: use a new folder name (pp2), because
# phones keep these files for good.
mkdir -p web-dist/ocr/pp1
cp scanner/pp-worker.mjs scanner/pp-core.mjs scanner/rec-ascii-1.onnx scanner/MODEL_LICENSES.md scanner/LICENSE-APACHE-2.0.txt node_modules/onnxruntime-web/dist/ort.wasm.bundle.min.mjs web-dist/ocr/pp1/
gzip -9nc node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm > web-dist/ocr/pp1/ort.wasm.gz
