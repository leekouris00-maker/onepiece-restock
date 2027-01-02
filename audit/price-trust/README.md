# Price trust: Phase 1 (2 Jan 2027)

Branch `upgrade/price-trust`. Testers only, like the OneMate price itself (`PRICE_LIVE = false`). No database change, no new
secret, no new dependency, no extra API call.

## What was wrong, measured on the saved sales
1. **Sealed products were valued from unread sales.** A search for a booster box also returns packs, cases, Japanese boxes and
   cards. Since 1 Jan a sealed lookup reads every title, but the ledger still held 1,160 older rows and used them: 204 sealed
   products had a price in the files resting on them. Those prices missed by 61%. Card pages don't lead with a sealed OneMate
   price, but Market intelligence, the Deal Hunter's values and the price engine's own calibration read the same ledger.
2. **The confidence word said nothing.** Every English group was "Moderate", from cards that later sold within 9% of the price
   to cards that missed by 66%.
3. **A card's own sales could stand alone against every guide from three sale days up,** however far apart they were.

## What changed
| File | Change |
|---|---|
| `price_confidence.py` (new) | The one place that rates a price, and decides when there is none. Every rule and what was tested is at its top |
| `market_intel.py` | A sealed sale counts only if its own title passed `sealed_sales.py`, remembered per sale and per version of those rules. Old rows stay on record |
| `ebay_comps.py` | A sealed lookup hands every sale that passed to the ledger (it kept five). The ledger opens in the run's own folder |
| `onemate_price.py` | Version 2: the rating, a likely range, Australian and overseas middles, like-for-like change over 7 / 30 / 90 days, why a card has no price, a daily log (`onemate_price_log/`: about 30 KB on a month's first day, then only what changed) |
| `deal_check_data.py`, `src/dealcheck.js` | A card with no rated price, or a low one, never gets a firm "good price" |
| `src/ompview.js`, `onemateprice.jsx`, `marketintel.jsx`, `app/card/[k].jsx` | One confidence word a page with its reason; the rest behind "More about this price"; no "Good buy" line or buying guide on a low rating |

## Did it get more accurate?
On the same cards and days: **no, the same** (`benchmark.md`). What improved is which prices are given and what is said about them.

| English | Before | After |
|---|---|---|
| Typical miss, same cards and days | 11.9% | 11.9% |
| Runs high by | 2.5% | 2.5% |
| Past prices no longer given (28 of 2,214, 17 cards) | missed by 66% | no price, and it says why |
| Cards priced from their own sales today | 824 (sealed included) | 534 rated + 115 shown as estimates |

Japanese: 696 cards priced from their own sales, now 354. 309 had sales on one or two days only and now show those sales instead of
a price; 28 had sales too far apart. Those past prices missed by 27%.

**Overvaluation.** TCGplayer's figure ran 12.8% high, what members' card pages lead with today 6.7% high, the OneMate price 2.5% high.

**False bargains** (a later sale 10%+ under the price that was no saving at all): OneMate 19.3%, today's card page 24.5%, TCGplayer 31.2%.

**Does the word hold up?** Each past price rated only from what was known that day, then held against what followed (English):

| Rating | Past prices | Typical miss | Landed in the range shown (50% is right) |
|---|---|---|---|
| Very high | 38 | 5.1% | 47% |
| High | 338 | 10.1% | 52% |
| Moderate | 852 | 12.9% | 51% |
| Low | 35 | 11.1% | 51% |

"Low" is a rating for cards outside what has been seen; 35 is too few to say it is wrong or right. Japanese has too little history
to run this check, so every rated Japanese price says "Low" until it can.

Limits: checks are weekly and overlap, so they aren't independent. Three months of history, all in a falling market. The replay
assumes a sale was known the day it happened; in practice a card is looked up every few weeks. Cards with many sales dominate.

Tested and left out because it didn't help: how closely price guides agree with the sales, price level, printings sharing a number,
share of photo-matched sales. The Australian share of sales couldn't be tested: about 1 in 15 raw sales has a known place.

## DON!! cards (3 Jan 2027)
Their sales were 3 to 20 times apart because the title check (`ebay_comps.don_sale_why`) let in Japanese copies that don't say so,
other DON!! cards with the same character, "Don Krieg" decks, shoes and sets that come with a DON!!, and Chinese copies. Read from 192
real titles on 18 cards; the rules and the reasons are above `DON_CHECK` in `ebay_comps.py`, the titles in `tests/test_don_sold.py`.
The ledger counts a DON!! sale only when its title passed the rules in force.

## Run it
    python onemate_price.py --dry                  # the whole report, writes nothing
    python audit/price-trust/compare.py            # before and after on the same sales
    python -m unittest tests.test_price_confidence
    python onemate_price.py && cd market-app && sh build-web.sh && python tests-web/spa.py web-dist &  python tests-web/onemate_price_test.py /tmp

## Going live, and back
1. Merge into master. The next "eBay sold prices" job (8:47am) rebuilds the files; until then the app reads the old ones and looks as it did.
2. Publish the website. The site that is live now reads the new files without a change (checked on all 8,375 entries).
3. ios-app: nothing breaks if it isn't merged. Its code has no OneMate price yet.
Back: `git revert` the commits. `onemate_price_log/` can stay. The ledger's extra `sv2` marks are ignored by the older code.
