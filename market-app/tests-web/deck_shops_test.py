# "Buy the cards" on a deck (16 Dec 2026): a tournament decklist and Deck price show an eBay search for every card
# (always), and which shops have the cards, the cost there and a link that fills the shop's cart (only while the
# shop readings are fresh: fresh, old and too-old readings are tried).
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
async def open_one(pg):
    await pg.get_by_role('link', name='Find 1 × ', exact=False).first.click(); await pg.wait_for_timeout(800); return True
async def ebay_opened(pg):
    await pg.wait_for_timeout(800)
    hit = [u for u in pg.opened if u.startswith('https://www.ebay.com.au/sch/i.html?_nkw=one%20piece%20')]
    num = DK['cards'][0][0]
    return True if hit and 'LH_BIN=1' in hit[-1] and '_sop=15' in hit[-1] else pg.opened[-3:]
N_CARDS = len(DK['cards'])
EBAY = ('Buy the cards', 'eBay Australia', f'{N_CARDS} cards to find ({COUNT} copies)', 'Find each card on eBay')
async def type_deck(pg):
    await pg.get_by_label('Decklist').fill('\n'.join(f'{n}x{num}' for num, n in DK['cards'])); await pg.wait_for_timeout(1500); return True

async def main():
    ok = []
    raw(2)
    ok.append(await run('owner fresh', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)),
        ('section', has(*EBAY, SHOP, f'{GOT} of {COUNT} cards in stock', MONEY, 'Prices read 2 h ago', 'plus the shop’s postage', f'Fill a cart at {SHOP}', 'See the cards', 'OneMate isn’t paid by these shops')),
        ('find on eBay', lambda pg: tap(pg, 'Find each card on eBay')), ('eBay rows', has('Hide the eBay searches', 'market ', ' each')), ('shot', shot('shops-ebay')),
        ('open one', open_one), ('went to an eBay search', ebay_opened),
        ('no need chip when nothing is owned', lacks('Only what I’m missing', 'Check the shop before')),
        ('shot', shot('shops-deck')),
        ('see the cards', lambda pg: tap(pg, 'See the cards')), ('list', has('Hide the cards', 'Not in stock there', ' each')),
        ('shot', shot('shops-cards')),
        ('cart', lambda pg: tap(pg, 'Fill a cart at')), ('cart link has every covered copy', cart_opened),
        ('deck price', lambda pg: goto(pg, '/deck', 5000)), ('paste', type_deck),
        ('section on Deck price', has(*EBAY, SHOP, f'{GOT} of {COUNT} cards in stock', MONEY)),
        ('shot', shot('shops-deckprice')),
    ], owner=True))
    ok.append(await run('fresh wide', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)), ('section', has(*EBAY, f'{GOT} of {COUNT} cards in stock')),
        ('see the cards', lambda pg: tap(pg, 'See the cards')), ('shot', shot('shops-wide')),
    ], width=1440, owner=True))
    ok.append(await run('member: eBay only while the shops are switched off', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)), ('eBay', has('Whole deck', *EBAY)), ('no shop', lacks(SHOP, 'in stock', 'Fill a cart')),
        ('find on eBay', lambda pg: tap(pg, 'Find each card on eBay')), ('open one', open_one), ('went to an eBay search', ebay_opened), ('shot', shot('shops-member')),
    ]))
    raw(4 * 24)
    ok.append(await run('read 4 days ago', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)),
        ('says so', has(*EBAY, 'Prices read 4 days ago. Check the shop before you count on them.')), ('shot', shot('shops-stale')),
    ], owner=True))
    raw(9 * 24)
    ok.append(await run('read 9 days ago', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)), ('eBay still there', has('Whole deck', 'Watch the deck', *EBAY)), ('no shop', lacks(SHOP, 'in stock', 'isn’t paid by these shops')),
    ], owner=True))
    os.remove(RAWDIR + 'shop_prices.json')
    ok.append(await run('no file', True, True, [
        ('deck', lambda pg: goto(pg, '/topdeck/' + DK['id'], 7000)), ('eBay still there', has('Whole deck', *EBAY)), ('no shop', lacks(SHOP, 'in stock')),
        ('find on eBay', lambda pg: tap(pg, 'Find each card on eBay')), ('open one', open_one), ('went to an eBay search', ebay_opened),
    ]))
    sys.exit(0 if all(ok) else 1)

asyncio.run(main())
