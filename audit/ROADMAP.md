# OneMate: what exists, what is next (checked against the code 2 Jan 2027)

For picking the work up in another session. Tick a line only when it is merged, and say how it was tested.
This repository is public: nothing private belongs here (shops' permissions, member data, keys).

Status: **Done** tested · **Live data** built, waiting for real runs · **Partly** · **Blocked** on something outside the code · **Not yet**

## How it fits together
- App and website: one Expo app in `market-app/` (Expo 58, React Native Web). Website = `build-web.sh` copied to `gh-pages`. iPhone = branch `ios-app`, RevenueCat.
- Data: Python jobs on GitHub Actions write JSON into this repository (and a copy to R2); the app reads those files. Nobody's visit starts a marketplace search.
- Accounts, collections, trades, hunts: Supabase, with row level security and owner / tester checks. Website payments: Stripe.
- Switches: `*_LIVE` in `src/soon.js`, `src/ompview.js`, `src/intelview.js`, and the testers table.

## Inventory
| Brief | Status | What there is | Gap |
|---|---|---|---|
| 2 Printing safety | Done | `printing_identity.py` (one rule for every reader), photo proof, quarantine, `sealed_sales.py`, `market_intel.resolved`, `src/printingSafety.js`, `tests/test_audit_card_matching.py` | DON!! cards go by title alone (`DON_CHECK` 4, 3 Jan 2027) |
| 3 Market price | Live data | `onemate_price.py` v2, testers only | Lists, search, collections and decks still use the older figure. Australian middle exists only for the ~300 cards looked up |
| 4 Confidence | Live data | `price_confidence.py`: card page, Deal Checker | Collection, watchlist, trades, Deal Hunter, movers, grading, set cost. They follow once they use the OneMate price |
| 5 Retailers | Blocked | `shop_prices.py`, `retailer_guard.py`, `catalogue.py`, `src/shopprices.js`, `src/deckshops.jsx` (owner), restock board (testers) | Shops' permission before members see their prices. Postage, pickup, state and quantity aren't in the data |
| 6 Basket | Partly | `src/watchOffers.js baskets()`: best one or two shops for a deck, postage typed in, one copy rule | Free-postage thresholds, more than two shops, quantities, owned cards, exact-printing mode, partial baskets |
| 7 Liquidity | Partly | `market_value.liquidity` (sales 7 / 30 / 90, gap, activity word, listings), testers | Sell-through can't be known from this data. No quick-sale range |
| 8 Liquidation | Partly | `src/collectionInsights.js` (profit, sales report, fees and postage on a resale), CSV, share links | Bulk / quick-sale scenarios, percentage reliably valued, private revocable sale link |
| 9 Deal Hunter | Live data | `deal_hunter.py`, `hunt_search.py` (shared listings, call budget, dedupe), testers | Set and deck completion categories, auctions |
| 10 Anomalies | Partly | `market_value.warnings`, `printing_conflicts.py` and its owner queue, "Report a wrong result" on tester tools, unusual-move note | One report form on every card page, with a type |
| 11 Secondary | Partly | Trades hub and history, weekly report, duplicates in binders, offline start, public trade lists | Insurance PDF, release calendar, reprint alerts, auction alerts, overlap, saved baskets |
| 13 Free and Pro | Done | Accuracy warnings are free everywhere (`src/intelview.js`) | Decide what of the price is Pro before `PRICE_LIVE` |
| 14 Scale | Partly | Static files, shared ingestion, budgets | No shared guard on eBay's daily calls across jobs |

## Phases
- [x] 1. Price trust (`upgrade/price-trust`): merged and live for testers 3 Jan 2027; full test suites on the merged code
- [x] 1b. The same price in lists, search, sets, collections, decks, scans and watchlist (testers; branch `upgrade/one-price-everywhere`).
  `onemate_prices.json` (158 KB, 35 KB compressed) is written with the other price files and downloaded by testers only. `src/shown.js` puts
  the price beside the US price on each card, so members' figures, movers and history don't change. Collection also says how much of its
  value rests on a price rated moderate or better. The rating itself stays on the card's page, not in lists.
  Still on the old price: price alerts, weekly pushes and other figures worked out on the server; Japanese, DON!! and sealed products.
  Before `PRICE_LIVE` goes on for everyone: move the server figures over, and tell members once that totals may drop (`src/pricenote.jsx`).
  Undo: `git revert -m 1 <the merge>`; no database change. The leftover `onemate_prices.json` is harmless.
- [ ] 3. Basket optimiser: needs no new data for owned cards, quantities, thresholds people type in, and more shops; stays with testers until 5 is unblocked
- [ ] 4. Liquidation scenarios and the private sale link (one SQL file)
- [ ] 5. Deal Hunter categories, one report form (one SQL file)
- [ ] 2. Retailer comparison for members: waits for permission
- [ ] 6, 7. Secondary features, full regression

## Running cost of Phase 1
Measured: no extra API calls. The daily job's price step takes a few seconds more. Price files grow from 731 KB to 790 KB in total; a
card page still loads one set's file (about 6 KB on average). The log is about 31 KB on a month's first day, then only what changed.
Projected: this work costs the same for 100 or 100,000 members in jobs and API calls, because the files are shared. What grows is
downloads, and GitHub limits those per connection, which is why the R2 copy exists.
