# Card-matching audit, Phase 1 (20 Dec 2026)

> **Round 2 (later on 20 Dec): see `audit/PRINTING_SAFETY.md`.** The pooled parallels, the shared live checks and the
> cheapest-printing rule below are fixed or enforced there by one shared rule (`printing_identity.py`); none of the
> known failures listed here is left.

Branch `audit/card-matching-regression-tests`. **Nothing in the matching code is changed here.** This phase adds
tests, an offline replay tool and a baseline, so that later fixes can be measured.

The rule behind it (Lee, 12 Dec 2026): a card's sold prices must never include another printing's sales, and an
uncertain identity must never be accepted as a verified exact-printing sale.

## What's in this branch

| File | What it is |
|---|---|
| `audit/replay.py` | Offline replay and diagnostics over the saved JSON files. No network (sockets are refused), no writes to data files. |
| `audit/baseline/baseline.md`, `.json` | Its output on the data as saved on 19 Dec 2026 (feed of 12:41 UTC). The "before" picture. |
| `tests/test_audit_card_matching.py` | 12 guard tests (what works, with real titles) and 7 known failures, marked `expectedFailure`. |
| `tests/test_audit_replay.py` | The tool stays offline, changes no data file, and its breakdown agrees with the pipeline's own reasons. |
| `market-app/tests-web/unit/audit-identity.test.mjs` | The Deal Checker's printing pick: 3 passing tests, 1 known failure marked `todo`. |

Run:

    python audit/replay.py                         # print the report
    python audit/replay.py --out audit/baseline    # rewrite the baseline files
    python -m unittest tests.test_audit_card_matching tests.test_audit_replay -v
    cd market-app && node --no-warnings --import ./tests-web/unit/register.mjs --test tests-web/unit/audit-identity.test.mjs

A known failure is written as the behaviour we want. When a later phase fixes it, the test passes, unittest reports
"unexpected success" (the run goes red), and the `expectedFailure` marker comes off in the same change.

## The nine audit findings, checked against the code and data

| # | Finding | Checked | Notes |
|---|---|---|---|
| 1 | A Trafalgar Law PRB-01 gold DON!! sale under the EB05 Gold DON!! (`t:728606`, eBay 147196562754) | **In the saved data, fixed in the code** | The entry saved 18 Dec still holds it (39 "sales"). The 19 Dec check (`don_sale_why`) rejects it; `clean_old` cuts the entry to 1 sale at the next sold-prices run. Guard tests cover both. |
| 2 | The Nike three-card bundle counted for each Nike DON!! | **Confirmed, not fixed** | `don_targets` skips ids starting `x-`, so these six cards have no title check at all. Also found: a "(Japanese)" Ope Ope sale saved under the English card. Known failures 1 and 2. |
| 3 | Japanese EB05-055 Parallel 1 and 2 share one sold price | **Confirmed, wider than reported** | Parallel 1, 2 and 3 all show US$14.36 from 58 sales. 31 such pools cover 69 cards. The A$81.17 in the audit is a different number: the board's live check for "EB05-055 alt art" (US$52.50, 10 sales). So this card has two sold prices 3.7x apart, and neither belongs to one parallel. Known failure 3. |
| 4 | `top_pick.check_key` groups Japanese parallels | **Confirmed** | The key is number + version words. The feed already holds the picture each listing's photo matched (`pcheck`), unused in the key. Known failure 4. |
| 5 | `dealcheck.js` `pickVersion` defaults to the home printing | **Confirmed, deliberate (16 Dec)** | It says "We used the original set printing" and offers "Choose". But a title that names no printing still gets a price verdict against the home printing with nothing settled (the test's A$3 plain "Nami OP01-016" comes back "good"). JS `todo` test. |
| 6 | `ebay_value.en_value` picks the cheapest printing that shares the words | **Confirmed, deliberate (16 Dec)** | Cautious: it can't invent a deal. It also can't see a real deal on a dearer printing, and attaches the wrong card. 1,938 groups; in 1,214 the dearest is 10x the cheapest or more. Decision pending. Known failure 5. |
| 7 | The scanner adds the regular printing when the picture check is unsure | **Confirmed, deliberate (17 Dec)** | Stack mode, "Match the picture": the UI says so. No test added (the code is in a component). A review queue is the proposed change. |
| 8 | `checked_sold.py` writes a price with no sales list; the card page needs one | **Confirmed** | 16 of 16 checked-sold cards have a price and no "Last sold" or price guide. Known failure 6. |
| 9 | A Deal Checker verdict is saved before the photo check | **Confirmed, with a nuance** | `finish()` saves, then starts the photo check; a photo that matches or contradicts saves again over it. When the photo check is unsure or can't run, the first verdict is what stays in history. No test added (component code). |

No finding was wrong. Two were described more narrowly than the data shows (3), or without the later safeguard (5, 9).

## Found by this phase, not in the audit

1. **The 19 Dec DON!! check rejects the OP18 gold alt art DON!!'s own sales** (`t:735289`). The card is listed in
   `DON_ART` as "Luffy live", so a title must say "luffy" or "live"; sellers write "OP18 Gold Alternate Art". All 10
   saved sales are rejected, 4 of them plainly this card. It errs on the safe side (no wrong sales), but the card
   drops from 166 sales to none at the next sold-prices run. Known failure 7.
2. **Sealed products have no title check either** (46 entries). Six saved sales sit under two products at once: a
   booster box and its case, Heroines Edition and Heroines Edition Vol. 2 cases, Double Pack Set Volume 1 and 2.
3. **The Top pick is nearly impossible by construction on this feed.** It takes listings under 6 hours old: 11 of
   1,448 kept listings. None of the 1,448 reaches its sold-evidence step. Best right now (72 hours): 0 pass, 20
   candidates.
4. **The board is not short of supply on this run.** 50 listings pass the board's rules (42 once caution-grade ones
   are left out, 38 different cards); it shows 10 because of its row cap and 4 close looks a run. Solid value: 23
   pass, 6 shown.
5. **The feed is 98% Japanese** (1,420 of 1,448). English listings are only kept when already well under TCGplayer
   market; why so few are found is not established here.
6. **147 kept listings (10%) carry a red-flag title** (graded, damaged, lot, proxy, pre-order). They can never be
   picked; they still take feed space and photo checks.
7. Most of the time the two sold sources agree: of 115 Japanese cards with both a live check and a sweep price, 103
   are within 1.5x. The 7 that differ by 2x or more are the shared-pool cases.

## What can't be measured offline yet

- Raw eBay search results and everything dropped before the feed is saved (duplicates, no single card number, junk
  titles, low-feedback sellers, under the value floor). `ebay_value.run` keeps no counts of these.
- The close look (still listed, photo, other sellers), which needs live eBay calls. Its outcomes are only in the
  workflow logs.

Both need small counters written by the scheduled job: a production change, so Phase 2.

## Fixed on 20 Dec 2026 (items 1 to 3 below)

- Nike DON!! cards (and any other `x-` card) now have a title check, `ebay_comps.extra_sale_why`: one raw card, the
  collaboration named, this card and none of its set-mates, and its language said. Saved entries are cleaned at the
  next sold-prices run and looked up again.
- The OP18 gold alt art DON!! keeps its own sales: a set's one gold alt art DON!! is known by set + gold + "alt art".
- Checked sold prices carry the sales they were made from (no links: a check keeps each sale's day and price only).

The baseline files in `audit/baseline/` are from before these fixes.

## Proposed Phase 2, smallest and safest first

Each is one small change with its known-failure test turning green. None is started.

1. Title check for the Nike DON!! cards and other `x-` cards (bundle and language out). Fixes known failures 1, 2.
2. OP18 gold alt art DON!!: accept set code + gold + alt art when no other DON!! of the set fits. Known failure 7.
3. `checked_sold.py` keeps the sales it used, so the card page shows its evidence. Known failure 6.
4. Sealed products: a box is not a case, Vol. 1 is not Vol. 2.
5. Counters in `ebay_value.run` and the close look, saved with the feed, so the whole funnel is visible.
6. Japanese parallels that share a pool: show the price as shared by those versions (or hide it) until the
   picture check on sold listings can split them. Fewer cards priced, none priced wrongly. Known failure 3.
7. Key live checks by the picture-matched printing. Known failure 4.
8. Decisions for Lee: the Top pick's 6-hour window; `en_value`'s cheapest rule; the Deal Checker asking instead of
   assuming; the board's row cap.
