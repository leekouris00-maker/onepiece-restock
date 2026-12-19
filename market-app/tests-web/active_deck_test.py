# Active deck (19 Dec 2026): Market › Meta → Your deck. Pick the deck you play; the cards its leader's published lists
# run that yours doesn't show as possible upgrades, each with the card of yours it could replace.
# Serve web-dist with spa.py first. RAW: the repo root (meta.json with "profiles" for Rocks.D.Xebec, 5+ lists).
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pick_test import RAW, UID, run, has, lacks, shot

M = json.load(open(RAW + 'meta.json'))
L = 'OP17-039'
PROF = next(p for p in M['profiles'] if p['id'] == L)
N = PROF['lists']
# Lee's Rocks list of 18 Nov: runs Kaido and Don Marlon where most lists now run OP17-042 and OP17-052
ROCKS = [[L, 1]] + [[n, 4] for n in ['OP17-118', 'OP17-046', 'OP17-048', 'OP17-040', 'OP17-049', 'OP17-045', 'OP17-054', 'OP17-055', 'OP17-056', 'OP08-051', 'OP08-052', 'OP08-042']] + [['OP17-044', 2]]
THREE = [[('OP01-006' if n == 'OP08-051' else n), c] for n, c in ROCKS]      # a third card of the lists' swapped out
FEW = next((p for p in M['profiles'] if 0 < p['lists'] < 5), None)
FEW_DECK = next((d['cards'] for d in M['decks'] if FEW and d['key'] == FEW['id']), None)
IN = lambda num: next(c[1] for c in PROF['cards'] if c[0] == num)
def dk(i, name, cards): return {'id': i, 'name': name, 'cards': cards, 'note': '', 'position': 0}

def open_(path, decks, active='', wait=6000):
    # decks start on the device (the stand-in database has none) and move to the account on load, so put them back each time
    async def f(pg):
        # first visit: open any page of the site so its storage can be filled before the real one loads
        if 'localhost' not in pg.url: await pg.goto('http://localhost:8765/about'); await pg.wait_for_timeout(2500)
        await pg.evaluate('([k, v, a]) => { localStorage.setItem(k, v); localStorage.setItem("pref:activeDeck", a); }', ['decks:' + UID, json.dumps(decks), json.dumps(active)])
        await pg.goto('http://localhost:8765' + path); await pg.wait_for_timeout(wait); return True
    return f
async def tap(pg, label, wait=1400):
    await pg.get_by_role('button', name=label, exact=False).first.click(); await pg.wait_for_timeout(wait); return True
async def tap_text(pg, t, wait=1400):
    await pg.get_by_text(t, exact=False).first.click(); await pg.wait_for_timeout(wait); return True
async def active_is(pg, want):
    v = await pg.evaluate('localStorage.getItem("pref:activeDeck")'); return True if v == json.dumps(want) else v

async def main():
    ok = []
    two = [dk('d1', 'Rocks test', ROCKS), dk('d2', 'Other deck', THREE)]
    ok.append(await run('member', True, True, [
        ('meta, none active', open_('/market?tab=meta', two)),
        ('asks which deck', has('Your deck', 'Which deck are you playing?', 'Rocks test', 'Other deck')), ('nothing flagged yet', lacks('In place of')),
        ('shot', shot('ad-pick')),
        ('pick it', lambda pg: tap(pg, 'Rocks test')), ('saved', lambda pg: active_is(pg, 'd1')),
        ('upgrades', has('Active · ', 'core Xebec cards', '2 possible upgrades', f'In {IN("OP17-042")} of {N} Xebec lists', f'In {IN("OP17-052")} of {N} Xebec lists', 'usually ', 'In place of', 'you run 4', f'Compared with {N} published Xebec decklists', 'not a rule')),
        ('ban check uses it', has('active deck')),
        ('shot', shot('ad-upgrades')),
        ('tap an upgrade', lambda pg: tap(pg, 'Possible upgrade:')), ('card sheet', has('FOUND IN', 'Prices and versions')), ('shot', shot('ad-sheet')),
        ('close', lambda pg: tap(pg, 'Close')),
        ('change', lambda pg: tap(pg, 'Change your active deck')), ('sheet lists decks', has('Active deck', 'No active deck', 'Your decks', '51 cards')), ('shot', shot('ad-change')),
        ('other deck', lambda pg: tap(pg, 'Other deck')), ('three now', has('3 possible upgrades')), ('plain names', lacks('[Finalist]', '(Online Regional')), ('saved 2', lambda pg: active_is(pg, 'd2')),
        ('change again', lambda pg: tap(pg, 'Change your active deck')), ('none', lambda pg: tap(pg, 'No active deck')),
        ('back to asking', has('Which deck are you playing?')), ('cleared', lambda pg: active_is(pg, '')),
        ('decks list', open_('/mydecks', two, 'd1', 5000)), ('badge on one', has('ACTIVE', 'Rocks test', 'Other deck')), ('shot', shot('ad-list')),
        ('active deck page', open_('/mydeck/d1', two, 'd1', 5000)), ('line on its page', has('ACTIVE', '2 possible upgrades from the meta')), ('shot', shot('ad-deckpage')),
        ('to meta', lambda pg: tap(pg, 'Your active deck: see possible upgrades', 3000)), ('lands on meta', has('Your deck', '2 possible upgrades', 'What’s winning')),
        ('other deck page', open_('/mydeck/d2', two, 'd1', 5000)), ('offers to set', has('Set as active deck')), ('not marked', lacks('possible upgrades from the meta')),
        ('set it', lambda pg: tap(pg, 'Set as active deck')), ('now active', has('ACTIVE', '3 possible upgrades from the meta')), ('saved 3', lambda pg: active_is(pg, 'd2')),
        ('more', lambda pg: tap(pg, 'More')), ('stop', lambda pg: tap(pg, 'Stop using as active deck')), ('offers again', has('Set as active deck')), ('cleared 2', lambda pg: active_is(pg, '')),
        ('deleted deck', open_('/market?tab=meta', [dk('d2', 'Other deck', THREE)], 'gone')), ('asks again', has('Which deck are you playing?')),
        ('no decks', open_('/market?tab=meta', [], '')), ('invites', has('Your deck', 'Add your deck', 'which of your cards it could replace')), ('shot', shot('ad-empty')),
        ('complete list', open_('/market?tab=meta', [dk('d3', 'Stock list', next(d['cards'] for d in M['decks'] if d['key'] == L))], 'd3')),
        ('says so or flags', lambda pg: has('Active · ')(pg)),
    ] + ([('few lists', open_('/market?tab=meta', [dk('d4', 'Few', FEW_DECK)], 'd4')), ('says too few', has(f'Only {FEW["lists"]} ', 'too few to call any card an upgrade')), ('shot', shot('ad-few'))] if FEW_DECK else [])))
    ok.append(await run('free', True, False, [
        ('meta', open_('/market?tab=meta', two, 'd2')), ('first two, then Pro', has('3 possible upgrades', '1 more possible upgrade for this deck, with Pro')), ('shot', shot('ad-free')),
    ]))
    ok.append(await run('pro off', False, False, [('meta', open_('/market?tab=meta', two, 'd2')), ('all three', has('3 possible upgrades')), ('no lock', lacks('with Pro'))]))
    ok.append(await run('wide', True, True, [('meta', open_('/market?tab=meta', two, 'd1')), ('panel', has('Your deck', '2 possible upgrades', 'In place of')), ('shot', shot('ad-wide'))], width=1440))
    sys.exit(0 if all(ok) else 1)

asyncio.run(main())
