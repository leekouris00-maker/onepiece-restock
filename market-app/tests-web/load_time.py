# First-load measurements on a mid-range phone (1 Jan 2027). Not a pass/fail test: numbers to compare before and after.
#   python3 tests-web/load_time.py <built site folder> [path to the repo] [runs]
# Serves the folder itself on :8766 with gzip (as a real host does), then opens it in Chrome at phone size with the
# processor slowed 4x and a 4G connection (9 Mbit/s down, 170 ms delay). Signed out, Supabase stubbed empty, price files
# read from the repo. First visit = nothing saved on the phone; second visit = the same phone coming back.
#   paint    first thing drawn (ms)            home     first card tiles on Home (ms)
#   blocked  time the page couldn't answer a tap: the part of each long task over 50 ms, added up (ms)
#   sent     bytes over the connection          saved    characters in the browser's small storage (limit about 5 million)
import asyncio, gzip, http.server, json, os, ssl, statistics, subprocess, sys, tempfile, threading
from playwright.async_api import async_playwright
ROOT = sys.argv[1].rstrip('/')
REPO = (sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')).rstrip('/') + '/'
RUNS = int(sys.argv[3]) if len(sys.argv) > 3 else 3
PORT = 8766
zipped = {}

class H(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(s, *a): pass
    def do_GET(s):
        p = ROOT + s.path.split('?')[0]
        if os.path.isdir(p) or not os.path.exists(p):
            p = p.rstrip('/') + '.html' if os.path.exists(p.rstrip('/') + '.html') else ROOT + '/index.html'
        body = open(p, 'rb').read()
        kind = s.guess_type(p)
        small = kind.startswith(('text/', 'application/javascript', 'application/json')) or p.endswith(('.js', '.json', '.mjs'))
        if small and 'gzip' in s.headers.get('accept-encoding', ''):
            if p not in zipped: zipped[p] = gzip.compress(body, 6)
            body = zipped[p]
        s.send_response(200); s.send_header('content-type', kind); s.send_header('content-length', str(len(body)))
        if small: s.send_header('content-encoding', 'gzip')
        s.send_header('cache-control', 'max-age=600' if '/_expo/' in p or '/assets/' in p else 'no-cache'); s.end_headers(); s.wfile.write(body)

# The price files: a stand-in for raw.githubusercontent.com on :8767 (https, its own throwaway certificate), so they
# share the slowed connection with the app's code as they do for real.
class G(H):
    def do_GET(s):
        f = REPO + s.path.split('/master/', 1)[-1].split('?')[0]
        if '/master/' not in s.path or not os.path.isfile(f):
            s.send_response(404); s.send_header('content-length', '0'); s.send_header('access-control-allow-origin', '*'); s.end_headers(); return
        if f not in zipped: zipped[f] = gzip.compress(open(f, 'rb').read(), 6)
        s.send_response(200); s.send_header('content-type', 'application/json'); s.send_header('content-encoding', 'gzip'); s.send_header('content-length', str(len(zipped[f])))
        s.send_header('access-control-allow-origin', '*'); s.send_header('cache-control', 'max-age=300'); s.end_headers(); s.wfile.write(zipped[f])

def files_server():
    d = tempfile.mkdtemp()
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', d + '/k.pem', '-out', d + '/c.pem', '-days', '2', '-subj', '/CN=raw.githubusercontent.com'], check=True, capture_output=True)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT + 1), G)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); tls.load_cert_chain(d + '/c.pem', d + '/k.pem')
    srv.socket = tls.wrap_socket(srv.socket, server_side=True)
    threading.Thread(target=srv.serve_forever, daemon=True).start()

async def handle(r):
    u = r.request.url
    if 'localhost' in u or '127.0.0.1' in u: return await r.continue_()
    if 'supabase.co' in u: return await r.fulfill(json=None) if '/rpc/' in u else await r.fulfill(json=[]) if '/rest/v1/' in u else await r.fulfill(status=404, body='')
    if 'raw.githubusercontent.com' in u: return await r.continue_()      # Chrome is told below that this name is our own stand-in server
    await r.abort()

WATCH = """() => { window.__blocked = 0; window.__home = 0;
  new PerformanceObserver(l => { for (const e of l.getEntries()) window.__blocked += Math.max(0, e.duration - 50); }).observe({ type: 'longtask', buffered: true });
  const t = setInterval(() => { if (document.querySelectorAll('a[href^="/card/"]').length >= 4 || document.querySelectorAll('[data-testid^="card-"]').length >= 4) { window.__home = performance.now(); clearInterval(t); } }, 50); }"""

async def visit(ctx, path):
    pg = await ctx.new_page()
    cdp = await ctx.new_cdp_session(pg)
    await cdp.send('Network.enable')
    await cdp.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 170, 'downloadThroughput': 9e6 / 8, 'uploadThroughput': 3e6 / 8})
    await cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    sent = [0]
    cdp.on('Network.loadingFinished', lambda e: sent.__setitem__(0, sent[0] + e.get('encodedDataLength', 0)))
    await pg.add_init_script('(' + WATCH + ')()')
    await pg.goto(f'http://localhost:{PORT}{path}', wait_until='commit')
    for _ in range(240):
        await pg.wait_for_timeout(250)
        if await pg.evaluate('window.__home > 0'): break
    await pg.wait_for_timeout(6000)                       # the quiet-moment loading of other screens counts as blocked time too
    out = await pg.evaluate("""() => ({ paint: (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0, home: window.__home, blocked: window.__blocked,
      saved: Object.keys(localStorage).reduce((n, k) => n + k.length + localStorage.getItem(k).length, 0),
      biggest: Object.keys(localStorage).map(k => [k, localStorage.getItem(k).length]).sort((a, b) => b[1] - a[1]).slice(0, 4) })""")
    out['sent'] = sent[0]
    await pg.close()
    return out

async def main():
    threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever, daemon=True).start()
    files_server()
    rows = {'first visit /': [], 'second visit /': [], 'first visit, a card page': []}
    async with async_playwright() as p:
        b = await p.chromium.launch(args=[f'--host-resolver-rules=MAP raw.githubusercontent.com 127.0.0.1:{PORT + 1}'])
        for _ in range(RUNS):
            ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, service_workers='block', ignore_https_errors=True)
            await ctx.route('**/*', handle)
            rows['first visit /'].append(await visit(ctx, '/'))
            rows['second visit /'].append(await visit(ctx, '/'))
            await ctx.close()
            ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, service_workers='block', ignore_https_errors=True)
            await ctx.route('**/*', handle)
            rows['first visit, a card page'].append(await visit(ctx, '/card/t:415183'))
            await ctx.close()
        await b.close()
    res = {}
    for name, rs in rows.items():
        m = {k: round(statistics.median(r[k] for r in rs)) for k in ('paint', 'home', 'blocked', 'sent', 'saved')}
        res[name] = m
        print(f"{name:26} paint {m['paint']:5} ms   home {m['home']:5} ms   blocked {m['blocked']:5} ms   sent {m['sent'] / 1000:7.0f} KB   saved {m['saved'] / 1e6:.2f} M chars")
    print('biggest saved:', rows['second visit /'][-1]['biggest'])
    print(json.dumps(res))

asyncio.run(main())
