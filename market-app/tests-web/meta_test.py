# Meta tab (6 Dec 2026): Before it spikes (Pro: free sees 2) and Matchups. Serve web-dist with spa.py first.
# RAW: folder with meta.json (with "matchups"), game.json, market_catalog.json…
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pick_test import run, goto, has, lacks, shot

async def tap_chip(pg, t):
    await pg.get_by_role('button', name=t, exact=True).first.click(); await pg.wait_for_timeout(1200); return True

async def main():
    ok = []
    ok.append(await run('member', True, True, [
        ('meta tab', lambda pg: goto(pg, '/market?tab=meta', 6000)),
        ('spikes panel', has('Before it spikes', 'top lists', 'Online events only')),
        ('matchups panel', has('Matchups', 'overall', 'vs Buggy', 'ties count as half')),
        ('no pro note', lacks('more cards before they spike')),
        ('shot', shot('meta-member')),
        ('pick Buggy', lambda pg: tap_chip(pg, 'Buggy')), ('Buggy view', has('Buggy: ', 'vs Luffy' if False else 'vs Monkey.D.Luffy')),
        ('shot', shot('meta-buggy')),
    ]))
    ok.append(await run('free', True, False, [
        ('meta tab', lambda pg: goto(pg, '/market?tab=meta', 6000)), ('locked note', has('Before it spikes', 'with Pro')),
        ('shot', shot('meta-free')),
    ]))
    ok.append(await run('wide', True, True, [('meta tab', lambda pg: goto(pg, '/market?tab=meta', 6000)), ('panels', has('Before it spikes', 'Matchups')), ('shot', shot('meta-wide'))], width=1440))
    sys.exit(0 if all(ok) else 1)

asyncio.run(main())
