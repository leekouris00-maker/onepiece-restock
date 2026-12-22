"""Coverage and eligibility numbers for one checkout (20 Dec 2026). Offline.
    python audit/printing-safety/metrics.py <folder with the code and data> <label>
Run it on `git archive <commit> | tar -x -C <dir> --exclude=market-app` for an older commit, and on the repository root for now."""
import json,sys,collections,os,time
root=sys.argv[1]; label=sys.argv[2]
sys.path.insert(0,root); os.chdir(root)
import top_pick as tp, ebay_value as ev
out={'label':label}
try:
    import printing_identity as pid
    comps=tp.load_comps(root); raw=tp.load_comps(root,raw=True)['items']
except ImportError:
    pid=None; comps=tp.load_comps(root); raw=comps['items']
items=comps['items']
def priced(e,n=1): return isinstance(e,dict) and not e.get('none') and e.get('median') is not None and (e.get('v') or 0)>=2 and (e.get('count') or 0)>=n
J=[k for k in items if k.startswith('j:') and '|' not in k]; T=[k for k in items if k.startswith('t:') and '|' not in k]
out['ja_card_prices_any']=sum(priced(items[k]) for k in J); out['ja_card_prices_3plus']=sum(priced(items[k],3) for k in J)
out['en_card_prices_any']=sum(priced(items[k]) for k in T); out['en_card_prices_3plus']=sum(priced(items[k],3) for k in T)
# pools on what readers see
pools=collections.defaultdict(list)
for k,e in items.items():
    if priced(e) and '|' not in k: pools[(e.get('q'),e.get('median'),e.get('count'))].append(k)
P=[v for v in pools.values() if len(v)>1]; out['pools']=len(P); out['pool_cards']=sum(len(v) for v in P)
# funnel
data=json.load(open('ebay_value.json')); cat=json.load(open('market_catalog.json'))
checks=tp.load_checks(root); supply=json.load(open('supply_history.json')) if os.path.exists('supply_history.json') else {}
now=float(data['updated']); fx=float(cat['meta'].get('fx') or 1.5); rows=tp.catalog_rows(cat)
live=[x for x in data['items'] if not x.get('gone')]
others={x['id']:ev.feed_copies(x,live) for x in live}
res=collections.Counter(); why=collections.Counter()
for x in live:
    s=tp.sold_for(x,2,comps,checks,fx,now,tp.KEEP_CHECK_DAYS)
    res['listings']+=1; res['with_sold_value']+= s is not None
    for name,fn in (('board',lambda: tp.solid(x,rows,comps,fx,now,others[x['id']],supply,checks,rules=ev.BOARD)),('solid',lambda: tp.solid(x,rows,comps,fx,now,others[x['id']],supply,checks)),
                    ('best_now_72h',lambda: tp.assess(x,2,rows,comps,fx,now,supply,checks)),('top_pick_6h',lambda: tp.assess(x,1,rows,comps,fx,now,supply,checks))):
        sc,f=fn(); res[name]+= sc is not None
        if name=='board' and sc is None and str(f).startswith('printing'): why['printing not confirmed']+=1
out.update(res); out['board_rejected_printing']=why['printing not confirmed']
print(json.dumps(out))
