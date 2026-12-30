# Meta "Found in" (15 Dec 2026): tap a card in Market › Meta → a sheet with the decks it's found in; tap a leader →
# what its decks run; the card page's "Found in … decks ›" line; Market › Decks with every published list.
# Serve web-dist with spa.py first. RAW: folder with a meta.json that has "profiles", "played", "decks" (with "top").
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pick_test import RAW, run, goto, has, lacks, shot

M = json.load(open(RAW + 'meta.json'))
CAT = json.load(open(RAW + 'market_catalog.json'))
TOP = M['played'][0]['num']
PROF = M['profiles'][0]
CORE = PROF['cards'][0][0]
KEY = 't:' + next(c[0] for c in CAT['cards'] if str(c[2]).upper() == CORE and c[5] == 'card')
N_FOUND = sum(1 for p in M['profiles'] if any(c[0] == TOP for c in p['cards']))

async def tap(pg, label, wait=1400):
    await pg.get_by_role('button', name=label, exact=False).first.click(); await pg.wait_for_timeout(wait); return True
async def tap_label(pg, label, wait=1400):
    await pg.get_by_label(label, exact=False).first.click(timeout=8000); await pg.wait_for_timeout(wait); return True
async def tap_text(pg, t, wait=1400):
    await pg.get_by_text(t, exact=False).first.click(); await pg.wait_for_timeout(wait); return True

async def main():
    ok = []
    ok.append(await run('member', True, True, [
        ('meta tab', lambda pg: goto(pg, '/market?tab=meta&part=cards', 6000)),
        ('new panel', has('Most played cards', 'Tap one to see which decks it’s found in', 'found in ')),
        ('shot', shot('fi-meta')),
        ('tap top card', lambda pg: tap(pg, ': which decks play it')),
        ('card sheet', has('FOUND IN', f'{N_FOUND} deck', ' decks', ' lists', 'usually ', 'Prices and versions', 'published decklists in online events')),
        ('shot', shot('fi-card')),
        # 18 Dec 2026: tap the sheet's picture → the card full size over the sheet; tap it away → the sheet is still there
        ('big picture', lambda pg: tap_label(pg, 'See the picture full size')), ('big picture open', lambda pg: pg.get_by_label('Close the big picture').first.is_visible()),
        ('shot', shot('fi-zoom')),
        ('close big picture', lambda pg: tap_label(pg, 'Close the big picture')), ('sheet still there', has('FOUND IN', 'Prices and versions')),
        ('into a leader', lambda pg: tap(pg, ' decks: in ')),
        ('leader sheet', has('LEADER', 'Of all players', 'Win rate', 'Core cards', 'In 80%+ of its', 'decklist')),
        ('shot', shot('fi-leader')),
        ('back', lambda pg: tap(pg, 'Back')), ('card again', has('FOUND IN', 'Prices and versions')),
        ('close', lambda pg: tap(pg, 'Close')),
        ('leaders part', lambda pg: tap(pg, 'Leaders')), ('table', has('of all players')), ('leader from table', lambda pg: tap(pg, ': what its decks run')), ('leader sheet 2', has('LEADER', 'Of all players')),
        ('shot', shot('fi-leader2')),
        ('to decklists', lambda pg: tap(pg, ' decklist', 2500)),
        ('decks tab filtered', has('Placed well', 'All ' + str(len(M['decks'])))),
        ('shot', shot('fi-decks')),
        ('card page', lambda pg: goto(pg, '/card/' + KEY, 6000)), ('found in line', has('Found in ', ' decks')),
        ('open from card', lambda pg: tap_text(pg, 'Found in ')), ('sheet on card page', has('FOUND IN', PROF['name'] + ' decks')),
        ('shot', shot('fi-cardpage')),
    ]))
    ok.append(await run('wide', True, True, [
        ('meta tab', lambda pg: goto(pg, '/market?tab=meta&part=cards', 6000)), ('panels', has('Most played cards', 'In more decks, price not up', 'In more decks lately')),
        ('tap top card', lambda pg: tap(pg, ': which decks play it')), ('card sheet', has('FOUND IN', 'Prices and versions')), ('shot', shot('fi-wide')),
    ], width=1440))
    sys.exit(0 if all(ok) else 1)

asyncio.run(main())
