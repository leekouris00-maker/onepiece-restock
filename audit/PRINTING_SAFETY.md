# Printing safety, round 2 (20 Dec 2026)

Branches: `upgrade/printing-safety` (the work, on the 19 Dec data it started from) and `upgrade/printing-safety-rc`
(the same commits merged with master `a14d72c`, sold prices re-quarantined on master's 20 Dec data).
**Nothing is merged, deployed or run against production. master, ios-app and gh-pages are untouched. No SQL.**

Lee's rule: every catalogue printing has its own sold-price identity. EB05-055 Parallel 1, 2 and 3 never share sales
unless each transaction has been verified against its own printing. Never the cheapest or the most common version.

## 1. What was actually wrong

The first patch (on master since 20 Dec) only changed the Deal Checker's table and the app's Deal Checker. On master
today, as measured by `python printing_identity.py` on its data:

- **56 pools cover 126 cards** on card pages (the same search, median and count saved under 2 to 4 printings), and
  the Deals board, Solid value and Top pick still read them. 214 eBay sales are saved under two or more cards.
- A further ~90 cards hold near-copies of a sibling's pool looked up on another day (Zoro OP01-025 Parallel:
  US$50.25 from 26 sales; its twin: US$49.99 from 25).
- 64 "Limited product" and promo printings carry the ORDINARY card's sales: the sweep read a printing's words from
  its version column only, so a Premium Card Collection or Jump mail-in card had "no words" and took every
  plain-titled sale (Zoro OP01-001 PCC 25th Anniversary and Zoro OP01-001 Jump mail-in: both US$5.25 from the same 5
  sales of the starter card).
- Four parts of the system each had their own way from a title to a card (the sweep's sale check, the board's live
  check key, checked sold prices, the Deal Checker's table) and they disagreed.
- Of the saved sales of ambiguous cards that already had a photo result, **47 were photographed as a different
  printing** than the card they were saved under (55 were proven right).

## 2. The fix: one rule, in one file

`printing_identity.py` is the only place that decides which catalogue printing a sale or a listing belongs to.

| Term | Meaning |
|---|---|
| twins | Printings of one number and language whose sale titles read the same (same version words, same chase words). English siblings whose TCGplayer prices differ 2x or more are not twins: the existing price rule splits those sale by sale. |
| proof | A sale counts for a card with twins only when the sale's own photo matched that card's artwork and beat every other printing's (`sold_photo.py`). The entry then carries `xp` and `pv`. |
| guard | Every reader of sold prices goes through `printing_identity.guard` (`top_pick.load_comps`): an unproven twin, an entry sharing a sale with another card, a pool, or a promo looked up under the old word reading is on hold. |
| quarantine | Held entries move to `ebay_quarantine.json` (kept 120 days, nothing deleted). Sales the saved photo results already prove stay as a smaller, proven entry. The card goes first in the lookup queue. |
| resolve | Title words (+ the printing a listing's photo shows exactly, `pcheck.k`) -> one printing, or none with a reason. |

Who uses it: `ebay_comps.py` (sale check, proof, queue), `top_pick.py` (`sold_for`, `printing_unconfirmed`: Top pick,
Best right now, Solid value, the board), `ebay_value.py` (photo results now record the exact printing),
`checked_sold.py`, `deal_check_data.py`, `card_signals.py`, `push_alerts.py`, `audit/replay.py`. In the app,
`src/comps.js` refuses a pool in an old cached file and `src/pricestatus.js` words every missing price.

Also fixed on the way: a title with two card numbers is no longer a sale of each; a Flagship or Championship prize
is checked for those words; "parallel" alone means the number's only parallel (or its box topper); a number with one
printing is that printing whatever the title leaves out.

## 3. Before and after

A = the branch on the 19 Dec data (the data Lee's table used). B = the release candidate on master's 20 Dec data.

| Metric | A before | A after first patch | A now | B master today | B release candidate |
|---|---|---|---|---|---|
| Japanese Deal Checker prices | 252 | 178 | **264** | 269 | 266 |
| English Deal Checker prices | 61 | 61 | 60 | 61 | 60 |
| Japanese card-page eBay prices (3+ sales) | 326 | 326 | 232 | 384 | 233 |
| Japanese card-page eBay entries (any count) | 537 | 537 | 362 | 627 | 365 |
| English card-page eBay prices (3+ sales) | 125 | 125 | 116 | 121 | 116 |
| Deal Checker verdicts on the feed's listings | 1,067 | 739 | **784** | 787 | 787 |
| ...no verdict, but one step away | 0 | 73 | 331 | 66 | 322 |
| Listings with a sold value (board rules) | 1,104 | 1,104 | 940 | 1,120 | 937 |
| Listings resolved to one catalogue printing | not checked | not checked | 1,127 of 1,449 | not checked | 1,116 of 1,443 |
| Pools / cards in a pool (what readers see) | 50 / 115 | 50 / 115 | **0 / 0** | 56 / 126 | **0 / 0** |
| Sales saved under 2+ cards | 194 | 194 | 11 | 214 | 8 |
| Deals board: listings that pass | 48 | 48 | 40 | 53 | 44 |
| Solid value: listings that pass | 25 | 25 | 21 | 24 | 20 |
| Best right now (72 h): pass | 2 | 2 | 2 | 3 | 2 |
| Top pick (6 h): pass | 0 | 0 | 0 | 0 | 0 |
| Known test failures | 3 | 3 | **0** | | 0 |

Notes.
- Lee's figures (254 / 179, 1,074 / 740) are the same measurements a few feed runs apart.
- "One step away" (B): 145 choose a printing from thumbnails, 66 tap English or Japanese, 20 type the postage, 91
  have asking prices shown as information. A verdict still needs that printing's own proven sales.
- The 11 / 8 sales still under two cards are not card printings: sealed box vs case, Double Pack Vol. 1 vs 2, and a
  member's custom item beside a Nike card. Reported by the audit, not held.
- Card-page coverage is the real cost: about 150 Japanese cards lose a price that was never theirs alone. They are
  first in the queue and come back, one printing at a time, as their sales are photo-proven.
- Top pick stays at 0 for the reason the audit gave (the 6-hour window), not because of this work.
- **Collection valuation.** The test collection behind A$774 -> A$433 is not in the repository, so its split was not
  re-run. The app now makes the split itself: under the total, "5 of 7 cards successfully valued. 2 cards awaiting
  verified pricing." (and "n cards with no price yet" for cards that never had one).
- **Scanner confirmation frequency** is not recorded anywhere, so there is no before or after. Scanner code is
  unchanged. See section 7.

Reproduce: `python printing_identity.py`, `python audit/printing-safety/metrics.py <folder> <label>`,
`node audit/printing-safety/verdicts.mjs <dealcheck.js> <deal_check.json> <ebay_value.json>`,
`python audit/printing-safety/classify_jp.py`.

## 4. The lost Japanese prices, one by one

Full list: `audit/printing-safety/jp_price_classification.md` (data A). Of the 74 the first patch removed:

| Class | Count | What it means |
|---|---|---|
| Safely recovered | 29 | 25 back under the same key, 4 moved to the catalogue's own words (OP07-021, OP09-005, ST16-004, ST18-001 "parallel" is their SP). |
| Requires additional evidence | 14 | The catalogue has no printing with those words (OP17-062 "SP" and "manga": its three parallels aren't linked to English names yet; OP16-095 "promo": no promo printing listed; "SP wanted" titles), or the card's sales are on hold. |
| Incorrectly pooled | 31 | The words fit 2 to 4 printings (EB05-055, OP01-016 alt art and SP, OP05-119 and its reprints) or listing photos under one title group show different printings. |
| Genuinely unavailable | 0 | |

Plus 61 printings that never had a key of their own now have one (mostly SP and manga printings filed as "_p2").

**Nike Ope Ope.** English: 63 sales were saved, 10 with titles. 8 pass today's title check (US$127.50 median); out:
one Japanese copy (US$45) and one title that names no language. It now shows on those 8 and is first in line for a
full lookup. Japanese: 2 of 3 pass (the three-card bundle is out), so it shows 2 sales and "Not enough sales to
estimate a reliable price".

**Nami OP11-054 anniversary.** One catalogue printing has that word (`OP11-054_p2`, 3rd Anniversary Set), so the
words are not ambiguous. It is withheld because listings titled "anniversary" photo-match three different pictures
and the recorded sales disagree: A$124 median from 9 "anniversary" sales, A$236 from 5 "anniversary promo" sales.
The likely cause is a shared artwork (a stamped copy scores level with the parallel it was made from). The block
now counts only exact photo matches, so it lifts by itself if that is the cause, and stays if two different cards
really are sold under that title. Classified: requires additional evidence.

## 5. Messages and the Deal Checker

Card page, "Last sold on eBay": Price update pending / Multiple printings detected / Exact artwork could not be
confirmed / No matching sales found / No recent verified sales / Not enough sales to estimate a reliable price. The
refresh button shows only when a new lookup could change the answer (not for a card already first in the queue, not
for two printings with one artwork, not for a card checked in the last 3 days).

Deal Checker: Japanese twins get the printing chooser with pictures and no price until one is chosen; a language
conflict gets the English / Japanese tap; missing postage gets a box (GST added for overseas, marked "entered by
you", never the "sure" verdict); asking prices are labelled as information. No verdict was restored automatically.

## 6. Known failures, each investigated

| Was | Now |
|---|---|
| One sale counted for two Japanese parallels | Fixed: the title check answers "ambiguous"; only the sale's photo can place it. Ordinary test. |
| A live sold check shared by two parallels | The wanted fix ("key the check by the photo's printing") would not help: the check's sales are still chosen by title. Enforced instead: a pooled check is never used when the words fit several printings. Ordinary test. |
| English listing valued as the cheapest printing | `en_value` keeps that cautious provisional value, but such a listing can't be a Top pick, Solid value or board row, and uses no sold check, until its photo names the printing. Ordinary test. |
| `board_test.py` | Its fixtures existed only in /tmp. Rebuilt by `tests-web/board_fixtures.py`. 18 checks had also been failing since 17 Dec, when the board became testers-only; the test now checks that (`LOCK_LIVE = False`). 163 pass. |
| `pick_test.py`, `pro_pick_card_test.py` | **Still failing, not caused by this work.** Both need a hand-made English pick (A$119.45 delivered, 14 sales at A$175, "28% under") that no longer exists, and both assert the free-account lock that was switched off on 17 Dec. Not rebuilt. |

Results on the release candidate: Python 1,326 tests OK (14 skipped); JS unit 99; `tests/*.mjs` 67; browser
`board_test` 163, `deal_check_test` 144, `printing_safety_test` 24, `collection_insights_test` 92, `value_photo_test`
and `value_lang_test` OK. Not run here: `stack_test.py` (needs the fake-camera video) and the SQL tests (nothing in
this work touches SQL).

## 7. Scanner (investigated, behaviour unchanged)

- In Stack mode with "Match the picture", a number with one printing still needs a picture match; an unsure match
  opens the chooser. 648 of 3,024 English numbers (21%) have a single printing.
- The number can be confirmed independently (two separate reads, and the picture check not pointing at a look-alike
  number). **The language cannot**: the scanner's list is the English catalogue, and "EN / JP" is whatever the member
  last chose when saving. A Japanese card scanned in an English session has the same number and, on the Japanese
  side, often several parallels.
- So automatic confirmation is safe only after the scanner reads the language off the card (kana in the text box, as
  `photo_lang.py` does for listings) or the member locks the language for that stack. Proposed rule: one printing in
  that language + the number read on two frames + no look-alike number matched + language read or locked -> add
  without the chooser, marked "added by number". Needs a counter of how often the chooser opens to measure the gain.

## 8. Staged release (not started)

**Stage 1: pricing jobs and data. The website does not change.**
1. Merge `upgrade/printing-safety-rc` into master (re-merge master first if it has moved; one hand conflict,
   `ebay_comps.py`, and the data files are regenerated with `python printing_identity.py --apply`,
   `python checked_sold.py`, `python deal_check_data.py`).
2. Set the repository variable `SOLD_PHOTO_SECONDS=1800` for the first week and run "eBay sold prices" once by hand.
3. Run "Card signals" once by hand as well. The saved signals file still shows the pooled sales as each card's
   liquidity (Nami EB05-055 Parallel 1: "58 in 90d, High liquidity"); the job rebuilds it from the guarded prices,
   and a card on hold then has no liquidity reading instead of a borrowed one. It was not regenerated on the branch
   because a rebuild on another day also rewrites 2,200 unrelated lifecycle fields.
4. Check: `python printing_identity.py` prints 0 pools and 0 entries to hold; the job log shows "photo-proven" and
   "ON HOLD" lines; the deals feed log shows photo results being re-made (60 a run).

Backwards compatibility with the site that is live during stage 1 (checked against master's app code):
- A held entry is a marker with `v: 1` and no price. The live site already ignores entries under `v: 2`, so the card
  shows its old "not fetched yet" line and no price. Proven entries are ordinary entries with two extra fields.
- `deal_check.json` keeps `printingSchema: 2`. A Japanese twin row now carries its printings; the live Deal Checker
  (testers only) lists them with one blank first row until stage 3. Cosmetic.
- No database change. No new secret. `ebay_quarantine.json` is a new file the site never reads.

**Stage 2: two or three days of runs.** Watch card-page coverage climb back (`metrics.py`), board rows, alert volume.

**Stage 3: website.** Build master and publish to gh-pages the usual way; then ios-app (cherry-pick, Lee's build).

**Rollback.**
- Website: republish the previous gh-pages commit (`c3d0fd8` today).
- Jobs: `git revert -m 1 <the merge>` on master. If data commits after the merge make the data files conflict, take
  master's and run `python printing_identity.py --restore`, which puts every held entry back from
  `ebay_quarantine.json` exactly as it was (entries looked up since are left alone).
- Database: nothing to undo.

**Running costs.** No new service. One-off: about 290 CompsAPI searches to look the held cards up again (Starter
plan, 5,000 a month, 1,689 used by 18 Dec; the daily cap of 250 means two runs, with the ordinary sweep waiting a
day or two). Ongoing: twin cards need up to 14 sale photos per lookup instead of only when a title was unclear, all
free downloads; at the default 540 s a run the first pass takes roughly 1 to 2 weeks, at 1,800 s about 3 to 5 days
(the job's limit is 40 minutes). Actions minutes cost nothing on a public repository; on a private one this is about
20 extra minutes a day for a week. These are estimates from the code's limits, not billing data.

## 9. Decisions for Lee

1. **Same-artwork reprints** (12 Japanese cards, e.g. Luffy OP05-119 and its two reprints, 49 sales): no photo can
   ever tell them apart. Held as "Multiple printings detected". The alternative is an explicit list of reprints
   priced as one group. Default kept: held.
2. **Catalogue gaps** behind the 14 "requires evidence" prices (OP17-062's parallels, a missing OP16-095 promo). A
   safe way to close them: when every exact photo match for a title group names one printing, propose that link to
   the owner for approval.
3. **Graded copies of twin cards** get no eBay price (photo matching on slabs isn't reliable).
4. **Market intelligence** (`market_value.resolve_shared`, on master) has its own shared-sale rule. It should call
   `printing_identity` so the ledger and the card page can never disagree. Not done here.
5. **Owner dashboard**: master's `printing_conflicts.py` monitors; this file enforces. The dashboard could read
   `ebay_quarantine.json` to show what is on hold and why.
6. The scanner rule in section 7.

## 10. Limits

- Nothing was looked up: no CompsAPI or eBay call was possible from here. How many held cards come back, and how
  fast, is only known after stage 1 runs.
- Photo proof needs OpenCV in the job (it is installed with `continue-on-error`). Without it nothing is proven and
  twin cards stay held: safe, but no recovery.
- A listing's exact printing (`pcheck.k`) only exists for photo results made after stage 1, so twin listings are
  off the board until re-checked (about half a day at 60 a run).
