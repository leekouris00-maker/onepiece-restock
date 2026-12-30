# Market › Decks and Meta when the phone's saved meta.json is old (16 Dec 2026): the newer file shows by itself, without
# a reload; a failed download says so and Try again works; an empty file gets an honest message.
# Serve web-dist with spa.py first. RAW: folder with market_catalog.json, meta.json (with decks), game.json…
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pick_test import RAW, run, goto, has, lacks, shot

M = json.load(open(RAW + 'meta.json')); ALL = 'All ' + str(len(M['decks']))
EMPTY = json.dumps({**M, 'decks': [], 'updated': '2026-12-14T20:41:08+00:00'})
OLD = 'The first decklists arrive'

def saved(txt):     # what the phone has saved from before (None = nothing)
    async def f(pg):
        await pg.add_init_script("if (!sessionStorage.seeded) { sessionStorage.seeded = 1; " + (f"localStorage.setItem('cache:meta.json', {json.dumps(txt)});" if txt else "localStorage.removeItem('cache:meta.json');") + " }")
        return True
    return f
def net(mode, wait=0):   # what the download does: ok / empty / fail
    async def f(pg):
        async def h(route):
            if wait: await asyncio.sleep(wait)
            if mode == 'fail': return await route.abort()
            await route.fulfill(body=EMPTY if mode == 'empty' else json.dumps(M), content_type='application/json')
        await pg.unroute('**/meta.json*'); await pg.route('**/meta.json*', h); return True
    return f
def pause(ms):
    async def f(pg): await pg.wait_for_timeout(ms); return True
    return f
def tap(t):
    async def f(pg): await pg.get_by_role('button', name=t).first.click(); await pg.wait_for_timeout(1500); return True
    return f
D = lambda w=5000: (lambda pg: goto(pg, '/market?tab=decks', w))
FULL = has('By leader', 'of top 8s', ALL)

async def loading(pg):      # shapes where the decks will land (30 Dec 2026: was the word Loading…)
    return True if await pg.get_by_test_id('loading').count() else 'no loading shapes'
async def main():
    ok = []
    ok.append(await run('saved copy empty, slow network', True, True, [('saved', saved(EMPTY)), ('net', net('ok', 9)), ('open', D()),
        ('loading, not "none"', loading), ('no false message', lacks(OLD, 'No decklists right now', 'didn’t load')), ('wait', pause(9000)), ('decks appear without a reload', FULL), ('shot', shot('df-full'))]))
    ok.append(await run('saved copy empty, download fails', True, True, [('saved', saved(EMPTY)), ('net', net('fail')), ('open', D()),
        ('says so', has('Decklists didn’t load', 'Try again')), ('shot', shot('df-fail')), ('still offline', tap('Try again')), ('says so again', has('Decklists didn’t load')),
        ('back online', net('ok')), ('try again', tap('Try again')), ('decks', FULL)]))
    ok.append(await run('nothing saved, download fails', True, True, [('saved', saved(None)), ('net', net('fail')), ('open', D()), ('says so', has('Decklists didn’t load')),
        ('meta tab', lambda pg: goto(pg, '/market?tab=meta', 5000)), ('meta says so', has('Tournament results didn’t load', 'Try again')), ('shot', shot('df-metafail')),
        ('back online', net('ok')), ('try again', tap('Try again')), ('meta fills', has('Latest rule change', 'to beat'))]))
    ok.append(await run('first visit', True, True, [('saved', saved(None)), ('net', net('ok')), ('open', D()), ('decks', FULL)]))
    ok.append(await run('good saved copy, offline', True, True, [('saved', saved(json.dumps(M))), ('net', net('fail')), ('open', D()), ('saved decks show', FULL), ('no error', lacks('didn’t load'))]))
    ok.append(await run('really no decks', True, True, [('saved', saved(None)), ('net', net('empty')), ('open', D()), ('honest', has('No decklists right now')), ('not an error', lacks('Try again', OLD))]))
    ok.append(await run('deck link, old saved copy', True, True, [('saved', saved(EMPTY)), ('net', net('ok', 6)), ('open', lambda pg: goto(pg, '/topdeck/' + M['decks'][0]['id'], 4500)),
        ('not "rolled off"', lacks('rolled off')), ('wait', pause(7000)), ('deck opens', has(M['decks'][0]['leader'])), ('still fine', lacks('rolled off'))]))
    ok.append(await run('computer', True, True, [('saved', saved(EMPTY)), ('net', net('ok', 2)), ('open', D(8000)), ('decks', FULL), ('shot', shot('df-wide'))], width=1440))
    sys.exit(0 if all(ok) else 1)
asyncio.run(main())
