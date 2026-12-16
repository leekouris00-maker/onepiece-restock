# "At the shops" on a deck (16 Dec 2026): a tournament decklist and Deck price show which shops have the cards,
# the cost there, the cards one by one and a link that fills the shop's cart. Fresh, old and too-old readings.
# Serve web-dist with spa.py first. REPO: the repo folder (market_catalog.json, meta.json, shop_prices.json).
import asyncio, json, os, shutil, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
REPO = os.environ.get('REPO', os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')) + '/')
RAWDIR = '/tmp/raw-deckshops/'
os.environ['RAW'] = RAWDIR
from pick_test import run, goto, has, lacks, shot

SP = json.load(open(REPO + 'shop_prices.json'))
M = json.load(open(REPO + 'meta.json'))
SHOP = SP['shops'][0]['name']
def cover(dk): return sum(n for num, n in dk['cards'] if any(e[0] == 0 for e in SP['cards'].get(num, [])))
DK = max(M['decks'], key=lambda d: (0 < cover(d) < sum(n for _, n in d['cards']), cover(d)))      # most covered, with something missing
COUNT, GOT = sum(n for _, n in DK['cards']), cover(DK)
COST = round(sum(n * next(e[1] for e in SP['cards'][num] if e[0] == 0) for num, n in DK['cards'] if any(e[0] == 0 for e in SP['cards'].get(num, []))), 2)
MONEY = 'A$' + f'{COST:,.2f}'

def raw(age_hours):
    shutil.rmtree(RAWDIR, ignore_errors=True); os.makedirs(RAWDIR)
    for f in os.listdir(REPO):
        if f.endswith('.json') and f != 'shop_prices.json': os.symlink(REPO + f, RAWDIR + f)
    sp = json.loads(json.dumps(SP)); sp['shops'][0]['read'] = int(time.time() - age_hours * 3600)
    json.dump(sp, open(RAWDIR + 'shop_prices.json', 'w'))

async def tap(pg, label, wait=1200):
    await pg.get_by_role('button', name=label, exact=False).first.click(); await pg.wait_for_timeout(wait); return True
async def cart_opened(pg):
    await pg.wait_for_timeout(800)
    hit = [u for u in pg.opened if u.startswith(SP['shops'][0]['base'] + '/cart/')]
    if not hit: return pg.opened[-3:]
    pairs = hit[-1].split('/cart/')[1].split(',')
    return True if sum(int(p.split(':')[1]) for p in pairs) == GOT else hit[-1][:200]
async def type_deck(pg):
    await pg.get_by_label('Decklist').fill('\n'.join(f'{n}x{num}' for num, n in DK['cards'])); await pg.wait_for_timeout(1500); return True

async def main():
    ok = []
    raw(2)
    ok.append(await run('fresh', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)),
        ('section', has('At the shops', SHOP, f'{GOT} of {COUNT} cards in stock', MONEY, 'Prices read 2 h ago', 'plus the shop’s postage', f'Fill a cart at {SHOP}', 'See the cards', 'OneMate isn’t paid by these shops')),
        ('no need chip when nothing is owned', lacks('Only what I’m missing', 'Check the shop before')),
        ('shot', shot('shops-deck')),
        ('see the cards', lambda pg: tap(pg, 'See the cards')), ('list', has('Hide the cards', 'Not in stock there', ' each')),
        ('shot', shot('shops-cards')),
        ('cart', lambda pg: tap(pg, 'Fill a cart at')), ('cart link has every covered copy', cart_opened),
        ('deck price', lambda pg: goto(pg, '/deck', 5000)), ('paste', type_deck),
        ('section on Deck price', has('At the shops', SHOP, f'{GOT} of {COUNT} cards in stock', MONEY)),
        ('shot', shot('shops-deckprice')),
    ]))
    ok.append(await run('fresh wide', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)), ('section', has('At the shops', f'{GOT} of {COUNT} cards in stock')),
        ('see the cards', lambda pg: tap(pg, 'See the cards')), ('shot', shot('shops-wide')),
    ], width=1440))
    raw(4 * 24)
    ok.append(await run('read 4 days ago', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)),
        ('says so', has('At the shops', 'Prices read 4 days ago. Check the shop before you count on them.')), ('shot', shot('shops-stale')),
    ]))
    raw(9 * 24)
    ok.append(await run('read 9 days ago', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)), ('page is there', has('Whole deck', 'Watch the deck')), ('no section', lacks('At the shops', SHOP)),
    ]))
    os.remove(RAWDIR + 'shop_prices.json')
    ok.append(await run('no file', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)), ('page is there', has('Whole deck')), ('no section', lacks('At the shops')),
    ]))
    sys.exit(0 if all(ok) else 1)

asyncio.run(main())
