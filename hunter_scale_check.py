"""Offline replay using the checkout's catalogue, feeds and scheduler. No network calls."""
from collections import Counter
from unittest.mock import patch
from urllib.parse import parse_qs
import time
import deal_hunter as h
import hunt_search as hs
import push_alerts as push


def simulate(n, unique, cat, config, nums):
    profiles = [{"id": str(i), "user_id": str(i), "filters": {
        "lang": "en", "targets": {"numbers": [nums[i % unique]]}}} for i in range(n)]
    demand = hs.demand_from(profiles, {}, {}, cat)
    assert len(demand) == unique and sum(d["users"] for d in demand.values()) == n
    state, first, days = {}, {}, Counter()
    for hour in range(168):
        now = 1800000000 + hour*3600
        budget = min(hs.PER_RUN, hs.DAY_BUDGET-days[hour//24])
        plan = h.plan_searches(demand, state, budget, now, config)
        assert len({p["unit"] for p in plan}) == len(plan) <= budget
        for p in plan:
            u = p["unit"]
            first.setdefault(u, hour+1)
            h.search_done(state, u, now, True, listings=1, hits=1)
        days[hour//24] += len(plan)
    assert max(days.values()) <= hs.DAY_BUDGET
    print(n, unique, days[0], sum(demand[u]["users"] for u in first if first[u]<=24),
          max(first.values()) if len(first)==unique else "incomplete",
          sum(demand[u]["users"] for u,s in state.items() if now-s["last_ok"] < config["hunt_seen_max_age_h"]*3600))
    return profiles


def replay(profiles):
    writes, covered = Counter(), set()
    def sb(method, path, body=None, prefer=None):
        table, query = path.split("?", 1)
        if method == "GET":
            if table=="hunting_profiles":
                start = int(parse_qs(query)["offset"][0])
                return profiles[start:start+1000]
            if table=="app_settings":
                return [{"value": True}]
            return []
        writes[table, method] += 1
        if table=="hunt_coverage":
            assert all(r["ok"] for r in body)
            covered.update(r["profile_id"] for r in body)
        if method=="POST" and table=="hunt_recommendations":
            assert len(body)<=100 and all(r["profile_id"]==r["user_id"] for r in body)
        if method=="PATCH":
            assert "last_checked=lt." in query and "status=eq.live" in query
    feed = h.load_feeds()
    start = time.monotonic()
    with patch.object(push, "sb", sb), patch.object(h.dt, "datetime", wraps=h.dt.datetime) as clock:
        clock.now.return_value = h.dt.datetime.fromtimestamp(feed["updated"],h.dt.timezone.utc)
        assert h.run(write=True, out=lambda *_: None)==len(profiles)
    assert covered=={p["id"] for p in profiles}
    print("Offline replay", len(covered), "profiles",len(feed["items"]),"listings",
          round(time.monotonic()-start,2),"seconds",dict(writes))


if __name__=="__main__":
    cat = h.load_catalogue()
    nums = sorted({p["num"] for p in cat.p.values() if p["lang"]=="en"})
    print("members unique calls_day1 reached_day1 first_sweep_hours fresh_under_8h_at_end")
    for n,u in [(1000,100),(1200,480),(1200,1200),(2000,2000)]:
        profiles = simulate(n,u,cat,h.config()[0],nums)
    replay(profiles)
    replay([dict(p,filters={}) for p in profiles])
