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
if not small_icons:
    # 1 Jan 2027: a new icon name in the code used to mean this build quietly shipped the full icon font (390 KB instead
    # of 46 KB) until someone ran the script. Now the build makes the small fonts again itself (needs fonttools and
    # brotli); only if that can't be done does it keep the full one, and says so loudly.
    made=subprocess.run(['python3','scripts/webfonts.py']).returncode==0
    small_icons=made and subprocess.run(['python3','scripts/webfonts.py','--check']).returncode==0
    print('SMALL FONTS MADE AGAIN: commit market-app/webfonts/' if small_icons else '!! FULL ICON FONT SHIPPED (390 KB): pip install fonttools brotli, then python3 scripts/webfonts.py')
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
# --- First-load speed (1 Jan 2027) ---------------------------------------------------------------------------------
# 1. The price files are asked for by the page's first lines, while the app's code is still downloading, when this
#    device has none saved (src/data.js takeEarly). Before, the first request left only after all the code had arrived
#    and started: about 2.5 s into a first visit on a mid-range phone. Same two places and the same order as src/files.js.
# 2. The code of the layouts and of the screen being opened is asked for at the same time too, instead of one after
#    another once the main code has run. Names only, joined to their folder in the browser: src/update.js reads the
#    code-file paths written in the page to spot a new version, and those must stay the page's own three scripts.
# 3. Something to look at straight away (the name, on the app's background) instead of an empty page until the code
#    runs. app/_layout.jsx removes it when the app draws.
import re
files_js=open('src/files.js').read(); data_js=open('src/data.js').read()
GITHUB=re.search(r"export const GITHUB = '([^']+)'", files_js).group(1); OWN=re.search(r"export const OWN = '([^']+)'", files_js).group(1)
assert "const KEY = 'files:own'" in files_js and "export const MARK = 'big:'" in open('src/bigstore.js').read()
EARLY=['market_catalog.json','ebay_comps.json','jp_catalog.json','ebay_checked_sold.json','jp_cardmarket.json','card_images.json']
for n in EARLY: assert "loadJSON('"+n+"', fresh)" in data_js, n
layouts=sorted(c for c in chunks if c.startswith('_layout-'))
first_lines=('<script>window.__layouts='+json.dumps(layouts)+';(function(){'
 'try{var L=localStorage,b=L.getItem("files:own")==="1"?'+json.dumps(OWN)+':'+json.dumps(GITHUB)+',h="?h="+Math.floor(Date.now()/36e5),e=window.__early={};'
 +json.dumps(EARLY)+'.forEach(function(n){if(L.getItem("big:cache:"+n)||L.getItem("cache:"+n))return;'
 'e[n]=fetch(b+n+h).then(function(r){return r.ok?r.text():null}).catch(function(){return null})})}catch(x){}'
 'try{var p=location.pathname.split("/")[1]||"index",w=p==="card"?"[k]-":p+"-",s=(window.__screens||[]).filter(function(n){return n.indexOf(w)===0});'
 'window.__layouts.concat(s.length===1?s:[]).forEach(function(n){var l=document.createElement("link");l.rel="preload";l.as="script";l.href="/_expo/static/"+"js/web/"+n;document.head.appendChild(l)})}catch(x){}'
 '})()</script>')
assert '_expo/static/js/web/' not in first_lines
page=page.replace('</head>', first_lines+'</head>',1)
SHELL=('<div id="first" style="position:fixed;top:0;right:0;bottom:0;left:0;z-index:1;display:flex;flex-direction:column;align-items:center;justify-content:center;'
 'background:#0a0a09;color:#f4f2ed;font:600 24px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;pointer-events:none">OneMate'
 '<div style="margin-top:10px;font-weight:400;font-size:14px;color:#aba89f">One Piece card prices in A$</div></div>')
assert page.count('<div id="root"></div>')==1
page=page.replace('<div id="root"></div>', '<div id="root"></div>'+SHELL,1)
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
# 1 Jan 2027: the way to put this build live. Publishing by hand let two chats overwrite each other on 31 Dec 2026.
echo 'Built web-dist. To put it live: sh publish-web.sh "what changed"   (on Cloudflare: sh ../cloudflare/deploy.sh "what changed")'
