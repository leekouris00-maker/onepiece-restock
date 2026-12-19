# OneMate card-matching baseline

Made by `audit/replay.py` from the saved data files, offline. Feed saved 2026-12-19 12:41 UTC. Nothing here is fixed yet: this is how the pipeline behaves today.

## 1. Deals funnel

- Listings kept in the feed: **1448** (ja: 1420, en: 28).
- Language decided by: ebay: 1020, title: 352, seller: 69, photo: 6, guess: 1.
- Photo check so far: match: 1381, unsure: 57, not looked at: 10.
- Trust grade: A: 21, B: 317, C: 1110.
- Japanese listings with no version words (never given a live sold check): 123.
- Listing age when the feed was saved: 6 to 72 hours: 199, over 72 hours: 1238, under 6 hours: 11 (the Top pick takes listings under 6 hours old, Best right now under 72).
- Published in that run: top pick 0, waiting for approval 0, Solid value 6, board rows 10 (solid: 6, fair: 4).
- Live sold checks saved: 235 (24 found no sales).

**Not recorded anywhere yet:** raw eBay search results, and what is dropped before the feed is saved (duplicates, titles with no single card number, junk titles, sellers under the feedback floor, cards under the value floor). Counting those needs a few counters in `ebay_value.run`, which is a change to a production script (Phase 2).

| Path | Kept listings | Candidates before sales | Have sold evidence | Pass every rule |
|---|---|---|---|---|
| Deals board (Fair price rules) | 1448 | 306 | 1094 | 50 (ja: 49, en: 1) |
| Solid value | 1448 | 209 | 1094 | 23 (ja: 22, en: 1) |
| Best right now (tier 2) | 1448 | 20 | 679 | 0 (none) |
| Top pick (tier 1) | 1448 | 0 | 429 | 0 (none) |

Of the listings that pass the board's rules, 8 are grade C (caution) and never fill the board; the rest are 38 different cards. The close look that follows (live eBay calls: still listed, photo, other sellers) can't be replayed offline.

### Deals board (Fair price rules): the first rule that stops each listing

| First rejection | Listings | % of kept |
|---|---|---|
| priced at or above what it's worth | 761 | 52.6% |
| no sold evidence for this exact card | 249 | 17.2% |
| title red flag (graded, damaged, lot, proxy, pre-order) | 147 | 10.2% |
| seller feedback | 138 | 9.5% |
| passes | 50 | 3.5% |
| card not worth enough | 30 | 2.1% |
| not far enough under what it's worth | 28 | 1.9% |
| postage not shown | 19 | 1.3% |
| recent sales too spread out (mixed versions) | 6 | 0.4% |
| language not confirmed | 5 | 0.3% |
| trust score too low (few sales, new seller or unmatched photo) | 5 | 0.3% |
| saving too small | 5 | 0.3% |
| too cheap to trust (card alone, before postage) | 4 | 0.3% |
| too cheap to trust | 1 | 0.1% |

### Deals board (Fair price rules): every rule each listing fails (overlapping)

A listing with no sold evidence stops there: the value rules after it can't be worked out, so they aren't counted for it.

| Rule failed | Listings | % of kept |
|---|---|---|
| priced at or above what it's worth | 940 | 64.9% |
| no sold evidence for this exact card | 354 | 24.4% |
| seller feedback | 176 | 12.2% |
| title red flag (graded, damaged, lot, proxy, pre-order) | 147 | 10.2% |
| card not worth enough | 40 | 2.8% |
| not far enough under what it's worth | 38 | 2.6% |
| postage not shown | 20 | 1.4% |
| saving too small | 11 | 0.8% |
| language not confirmed | 7 | 0.5% |
| recent sales too spread out (mixed versions) | 7 | 0.5% |
| trust score too low (few sales, new seller or unmatched photo) | 7 | 0.5% |
| too cheap to trust (card alone, before postage) | 4 | 0.3% |
| too cheap to trust | 2 | 0.1% |
| price falling | 2 | 0.1% |

Self-check: the first overlapping reason disagreed with the pipeline's own reason for 0 listings (should be 0).

### Solid value: the first rule that stops each listing

| First rejection | Listings | % of kept |
|---|---|---|
| priced at or above what it's worth | 731 | 50.5% |
| no sold evidence for this exact card | 249 | 17.2% |
| title red flag (graded, damaged, lot, proxy, pre-order) | 147 | 10.2% |
| seller feedback | 138 | 9.5% |
| card not worth enough | 62 | 4.3% |
| not far enough under what it's worth | 47 | 3.2% |
| passes | 23 | 1.6% |
| postage not shown | 19 | 1.3% |
| trust score too low (few sales, new seller or unmatched photo) | 12 | 0.8% |
| recent sales too spread out (mixed versions) | 6 | 0.4% |
| language not confirmed | 5 | 0.3% |
| saving too small | 4 | 0.3% |
| too cheap to trust (card alone, before postage) | 4 | 0.3% |
| too cheap to trust | 1 | 0.1% |

### Solid value: every rule each listing fails (overlapping)

A listing with no sold evidence stops there: the value rules after it can't be worked out, so they aren't counted for it.

| Rule failed | Listings | % of kept |
|---|---|---|
| priced at or above what it's worth | 940 | 64.9% |
| no sold evidence for this exact card | 354 | 24.4% |
| seller feedback | 176 | 12.2% |
| title red flag (graded, damaged, lot, proxy, pre-order) | 147 | 10.2% |
| card not worth enough | 78 | 5.4% |
| not far enough under what it's worth | 76 | 5.2% |
| postage not shown | 20 | 1.4% |
| trust score too low (few sales, new seller or unmatched photo) | 17 | 1.2% |
| saving too small | 11 | 0.8% |
| language not confirmed | 7 | 0.5% |
| recent sales too spread out (mixed versions) | 7 | 0.5% |
| too cheap to trust (card alone, before postage) | 4 | 0.3% |
| too cheap to trust | 2 | 0.1% |
| price falling | 2 | 0.1% |

Self-check: the first overlapping reason disagreed with the pipeline's own reason for 0 listings (should be 0).

### Best right now (tier 2): the first rule that stops each listing

| First rejection | Listings | % of kept |
|---|---|---|
| listing too old for this tier | 864 | 59.7% |
| seller feedback | 279 | 19.3% |
| title red flag (graded, damaged, lot, proxy, pre-order) | 147 | 10.2% |
| no sold evidence for this exact card | 48 | 3.3% |
| card not worth enough | 27 | 1.9% |
| not far enough under what it's worth | 24 | 1.7% |
| postage not shown | 19 | 1.3% |
| not under the cheaper Japanese copies | 16 | 1.1% |
| Japanese asking prices too spread out | 14 | 1.0% |
| language not confirmed | 5 | 0.3% |
| too cheap to trust | 2 | 0.1% |
| lots listed but nothing selling | 2 | 0.1% |
| recent sales too spread out (mixed versions) | 1 | 0.1% |

### Top pick (tier 1): the first rule that stops each listing

| First rejection | Listings | % of kept |
|---|---|---|
| listing too old for this tier | 503 | 34.7% |
| language not confirmed | 399 | 27.6% |
| seller feedback | 378 | 26.1% |
| title red flag (graded, damaged, lot, proxy, pre-order) | 147 | 10.2% |
| postage not shown | 19 | 1.3% |
| Japanese asking prices too spread out | 2 | 0.1% |

## 2. Sold-price integrity

- Sold-price entries: **1238** (74 keep their sales with titles, 651 keep sales without titles, 513 keep only the price). Individual sales saved: 2392.
- **The same eBay sale saved under two or more different cards: 194** (different cards (no shared card number): 13, Japanese versions of one card number: 181).
  - 178466209809 “ONE PIECE Card Game DON Card Nike Air Max Plus SP Gomu Gomu Promo Sealed Japan” → `t:x-nike-gomu-ja` Gomu Gomu DON!! (Nike x One Piece) (Japanese); `u:mwozzvw172978`
  - 198667415263 “One Piece x Nike Air Max Plus Ope Ope Don Promo Card (Japanese) Limited Edition” → `t:x-nike-ope-en` Ope Ope DON!! (Nike x One Piece) (English); `t:x-nike-ope-ja` Ope Ope DON!! (Nike x One Piece) (Japanese)
  - 287782893568 (title not saved) → `t:498734` Awakening of the New Era - Booster Box; `t:498735` Awakening of the New Era - Booster Box Case
  - 306890559980 (title not saved) → `j:OP09-005_p1` Silvers Rayleigh OP09-005 (Japanese, Parallel); `j:ST03-004_p2` Gecko Moria ST03-004 (Japanese, Parallel)
  - 307252426901 “One Piece x Nike Air Max Gomu Gomu Don Promo Card (English) Limited Edition” → `t:x-nike-gomu-en` Gomu Gomu DON!! (Nike x One Piece) (English); `u:mwozzvw172978`
  - 366683562606 “NIKE x ONE PIECE 3 DON!! Cards Set Gomu Mera Ope Japanese Promo NO LUFFY” → `t:x-nike-gomu-ja` Gomu Gomu DON!! (Nike x One Piece) (Japanese); `t:x-nike-mera-ja` Mera Mera DON!! (Nike x One Piece) (Japanese); `t:x-nike-ope-ja` Ope Ope DON!! (Nike x One Piece) (Japanese); `u:mwozzvw172978`
  - 366785796113 (title not saved) → `t:666892` Extra Booster: One Piece Heroines Edition Box Case; `t:711386` Extra Booster: One Piece Heroines Edition Vol.2 - Booster Box Case
  - 366833128145 (title not saved) → `t:666892` Extra Booster: One Piece Heroines Edition Box Case; `t:711386` Extra Booster: One Piece Heroines Edition Vol.2 - Booster Box Case
  - 377577308067 “ONE PIECE TCG Nike Air Max Plus SP Gomu Gomu Don Card - English Promo Card” → `t:x-nike-gomu-en` Gomu Gomu DON!! (Nike x One Piece) (English); `u:mwozzvw172978`
  - 800877996365 (title not saved) → `t:666892` Extra Booster: One Piece Heroines Edition Box Case; `t:711386` Extra Booster: One Piece Heroines Edition Vol.2 - Booster Box Case
  - 800966146833 (title not saved) → `t:514029` Double Pack Set Volume 1 Display; `t:527062` Double Pack Set Volume 2 Display
  - 820290781453 (title not saved) → `j:EB01-046_p1` Brook EB01-046 (Japanese, Parallel); `j:EB01-048_p1` Laboon EB01-048 (Japanese, Parallel)
  - 920018645689 “ONE PIECE Card Game DON Card Nike Air Max Plus SP Gomu Gomu Promo (SEALED)” → `t:x-nike-gomu-en` Gomu Gomu DON!! (Nike x One Piece) (English); `u:mwozzvw172978`
  - 117510322680 (title not saved) → `j:OP05-073_p1` Miss Doublefinger OP05-073 (Japanese, Parallel 1); `j:OP05-073_p2` Miss Doublefinger OP05-073 (Japanese, Parallel 2)
- Entries priced with **no title check at all**: custom item: 1, sealed product: 46, card outside TCGplayer (extra_cards.json): 6.
  - `u:mwozzvw172978`  (19 sales, search “one piece DON Nike Gomu Gomu DON”)
  - `t:x-nike-gomu-en` Gomu Gomu DON!! (Nike x One Piece) (English) (3 sales, search “nike one piece gomu gomu don card english”)
  - `t:x-nike-gomu-ja` Gomu Gomu DON!! (Nike x One Piece) (Japanese) (5 sales, search “nike one piece gomu gomu don card”)
  - `t:x-nike-mera-en` Mera Mera DON!! (Nike x One Piece) (English) (11 sales, search “nike one piece mera mera don card english”)
  - `t:x-nike-mera-ja` Mera Mera DON!! (Nike x One Piece) (Japanese) (2 sales, search “nike one piece mera mera don card”)
  - `t:x-nike-ope-en` Ope Ope DON!! (Nike x One Piece) (English) (63 sales, search “nike one piece ope ope don card english”)
  - `t:x-nike-ope-ja` Ope Ope DON!! (Nike x One Piece) (Japanese) (3 sales, search “nike one piece ope ope don card”)
- Saved sales that today's title check would reject: **38 sales in 8 entries** (version: 27, price: 7, junk: 2, flag: 2). These are older lookups; each is cleaned at its next lookup.
  - `t:735289` DON!! Card (Alternate Art) (Gold): 10 of 10 saved sales (entry says 166 sales, median US$6.99)
    - version: DON!! Card (Alternate Art) (Gold) [OP18] DON!! NM
    - version: One Piece TCG Gold Luffy & Loki Foil DON!! Card
  - `t:728606` DON!! Card (Gold): 9 of 10 saved sales (entry says 39 sales, median US$28.68)
    - junk: [PRE-ORDER] One Piece Luffy WT100 Leader + 10 DON!! Set Gold Foil Shonen Jump JP
    - version: DON !! Card [Gold Frame] (Trafalger Law) ONE PIECE Card The Best PRB-01 Japanese
  - `t:672818` Trafalgar Law: 6 of 10 saved sales (entry says 34 sales, median US$4.97)
    - price: One Piece TCG Trafalgar Law EB03-062 SEC English NM Heroines Edition
    - price: Trafalgar Law Foil SEC One Piece TCG Card Game EB03-062 NM
  - `t:641620|PSA 10` Monkey.D.Luffy (010) (Dodgers x ONE PIECE): 6 of 10 saved sales (entry says 35 sales, median US$2533.48)
    - version: One Piece 2025 Monkey D. Luffy EB02-010 Leader Dodgers X One Piece Night PSA 10
    - version: One Piece 2025 Monkey D. Luffy EB02-010 Dodgers X One Piece Night GEM MT PSA 10
  - `t:672740` Nefeltari Vivi (001) (Alternate Art): 2 of 10 saved sales (entry says 45 sales, median US$8.0)
    - version: Nefeltari Vivi - EB03-001 - Alternative Art Leader - One Piece - English
    - version: Nefeltari Vivi - EB03-001 - Alternative Art Leader - One Piece - English
  - `t:661704|PSA 10` Monkey.D.Luffy - ST21-014 (3rd Anniversary Treasure Campaign Pack): 2 of 2 saved sales (entry says 2 sales, median US$2719.31)
    - version: PSA 10 ONE PIECE MONKEY D. LUFFY 3RD ANNIVERSARY TREASURE CAMPAIGN ST21-014 DIET
    - version: One Piece Monkey D. Luffy 3rd Anniversary Treasure Campaign #ST21-014 PSA 10
  - `t:641620|PSA 9` Monkey.D.Luffy (010) (Dodgers x ONE PIECE): 2 of 8 saved sales (entry says 8 sales, median US$1286.31)
    - version: One Piece Monkey D. Luffy #010 Dodgers x One Piece Night EB02-010 Bandai PSA 9
    - version: 2025 One Piece X Los Angeles Dodgers Monkey D Luffy #EB02-010 PSA 9
  - `t:597067` Monkey.D.Luffy (119): 1 of 10 saved sales (entry says 20 sales, median US$6.4)
    - price: Monkey.D.Luffy OP09-119 ONE PIECE Tcg Secret Rare NM Purple
- **Different cards sharing one pool of sales** (same search words, same median, same count): 31 pools covering 69 cards.
  - US$181.88 from 31 sales, “one piece OP01-016 Nami japanese sp”: `j:OP01-016_p4`, `j:OP01-016_p9`
  - US$92.04 from 28 sales, “one piece OP14-041 Boa Hancock japanese parallel”: `j:OP14-041_p1`, `j:OP14-041_p2`
  - US$91.95 from 5 sales, “one piece OP17-062 Kaido japanese parallel”: `j:OP17-062_p1`, `j:OP17-062_p2`, `j:OP17-062_p3`
  - US$72.05 from 3 sales, “one piece OP13-091 St. Marcus Mars japanese parallel”: `j:OP13-091_p1`, `j:OP13-091_p2`
  - US$66.5 from 24 sales, “one piece OP01-016 Nami japanese parallel”: `j:OP01-016_p2`, `j:OP01-016_p3`, `j:OP01-016_p8`
  - US$60.93 from 3 sales, “one piece OP13-118 Monkey.D.Luffy japanese parallel”: `j:OP13-118_p1`, `j:OP13-118_p2`, `j:OP13-118_p3`
  - US$60.32 from 25 sales, “one piece OP11-041 Nami japanese parallel”: `j:OP11-041_p1`, `j:OP11-041_p2`
  - US$43.27 from 3 sales, “one piece OP01-060 Donquixote Doflamingo japanese parallel”: `j:OP01-060_p1`, `j:OP01-060_p2`
  - US$40.86 from 4 sales, “one piece OP18-060 Saint Gunko japanese parallel”: `j:OP18-060_p1`, `j:OP18-060_p2`
  - US$40.29 from 4 sales, “one piece OP06-001 Uta japanese parallel”: `j:OP06-001_p1`, `j:OP06-001_p2`
  - US$39.99 from 3 sales, “one piece OP01-120 Shanks japanese parallel”: `j:OP01-120_p1`, `j:OP01-120_p5`
  - US$24.98 from 11 sales, “one piece OP11-022 Shirahoshi japanese parallel”: `j:OP11-022_p1`, `j:OP11-022_p2`
  - US$24.39 from 8 sales, “one piece OP06-021 Perona japanese parallel”: `j:OP06-021_p1`, `j:OP06-021_p2`
  - US$21.38 from 3 sales, “one piece OP11-106 Zeus japanese parallel”: `j:OP11-106_p1`, `j:OP11-106_p2`
  - US$21.02 from 2 sales, “one piece OP09-118 Gol.D.Roger japanese parallel”: `j:OP09-118_p1`, `j:OP09-118_p2`
- Entries whose own saved titles read as more than one printing: 6.
  - `t:728606` DON!! Card (Gold): (no set named), EB03, EB05, OP05, PRB01, PRB02
  - `t:735289` DON!! Card (Alternate Art) (Gold): (no set named), EB05, OP17, OP18
  - `t:712904` The Dominance of God Booster Pack: (no set named), OP08, OP18
  - `t:672740` Nefeltari Vivi (001) (Alternate Art): (plain), aa
  - `t:641620|PSA 10` Monkey.D.Luffy (010) (Dodgers x ONE PIECE): (plain), promo
  - `t:641620|PSA 9` Monkey.D.Luffy (010) (Dodgers x ONE PIECE): (plain), promo
- Checked sold prices under card pages: 16 cards, 16 of them with no list of sales (the card page shows “Last sold” only when an entry carries its sales).
- Live sold check keys: exactly one catalogue version: 133, 2+ catalogue versions share these words: 25, plain card (no version words): 17, English (keyed by product): 21, no catalogue version: 39.
- **Two sold prices for one Japanese card** (the board's live check and the daily sweep on the card's page, both with 3+ sales): 115 card-and-check pairs; 12 differ by 1.5x or more, 7 by 2x or more.
  - `j:ST10-006_p3`: check `ja|ST10-006|promo` US$176.12 (12 sales) vs sweep US$4.46 (4 sales): 39.5x
  - `j:EB03-001_p2`: check `ja|EB03-001|aa` US$6.47 (9 sales) vs sweep US$27.39 (6 sales): 4.2x
  - `j:EB05-055_p1`: check `ja|EB05-055|aa` US$52.5 (10 sales) vs sweep US$14.36 (58 sales): 3.7x
  - `j:EB05-055_p2`: check `ja|EB05-055|aa` US$52.5 (10 sales) vs sweep US$14.36 (58 sales): 3.7x
  - `j:EB05-055_p3`: check `ja|EB05-055|aa` US$52.5 (10 sales) vs sweep US$14.36 (58 sales): 3.7x
  - `j:OP06-119_p1`: check `ja|OP06-119|aa` US$43.49 (4 sales) vs sweep US$17.12 (7 sales): 2.5x
  - `j:EB04-007_p1`: check `ja|EB04-007|aa` US$24.99 (6 sales) vs sweep US$48.83 (4 sales): 2.0x
  - `j:OP01-016_p3`: check `ja|OP01-016|aa` US$125.0 (13 sales) vs sweep US$66.5 (24 sales): 1.9x

## 3. Cards that titles alone cannot tell apart

- Japanese: 876 groups (2107 cards on 722 numbers) share a number and the same version words.
  - ST01-006 (plain): 8 cards (j:ST01-006, j:ST01-006_p1, j:ST01-006_p2, j:ST01-006_p4, j:ST01-006_p6, j:ST01-006_p7…)
  - ST01-007 (plain): 8 cards (j:ST01-007, j:ST01-007_p1, j:ST01-007_p2, j:ST01-007_p3, j:ST01-007_p5, j:ST01-007_p6…)
  - ST01-011 (plain): 7 cards (j:ST01-011, j:ST01-011_p1, j:ST01-011_p2, j:ST01-011_p4, j:ST01-011_p6, j:ST01-011_r1…)
  - ST03-008 (plain): 7 cards (j:ST03-008, j:ST03-008_p1, j:ST03-008_p3, j:ST03-008_p4, j:ST03-008_p5, j:ST03-008_r1…)
- English: 445 groups (1009 cards on 395 numbers) share a number and the same version words.
  - OP03-102 tournament: 5 cards (t:510726, t:539186, t:539187, t:539189, t:539190)
  - P-001 tournament: 5 cards (t:503023, t:544770, t:544771, t:544773, t:544774)
  - ST01-005 (plain): 4 cards (t:288234, t:416474, t:599777, t:602799)
  - ST01-014 (plain): 4 cards (t:288243, t:419678, t:599784, t:602803)
- English deal-finding (`ebay_value.en_value`) values a listing as the **cheapest** printing that shares its title words: 1938 groups; in 1762 the dearest printing is 2x the cheapest or more, in 1214 it is 10x or more. The chase-word and reprint checks that run afterwards stop a listing whose title names the dearer printing; a title that names nothing is valued as the cheapest, so a real deal on a dearer printing is never seen as one.
  - OP05-091 (plain): US$0.79 (Rebecca (Reprint)) to US$12368.0 (Rebecca (October Championship 2024 Online Regional))
  - OP15-109 (plain): US$0.29 (Nico Robin (Luffy Deck)) to US$3865.0 (Nico Robin (CS26-27 Regionals Season 2 Top 16))
  - OP13-002 (plain): US$0.2 (Portgas.D.Ace (002)) to US$2026.36 (Portgas.D.Ace (Large Scale Extra Grand Battle 2026))
  - OP09-050 (plain): US$0.4 (Nami (050)) to US$3803.59 (Nami (Championship 25-26 Regionals Season 1))
  - OP15-108 (plain): US$0.28 (Nami (Luffy Deck)) to US$2317.45 (Nami (CS26-27 Regionals Season 2 Top 64))
  - OP03-116 (plain): US$0.17 (Shirahoshi (OP03-116) (Reprint)) to US$1196.12 (Shirahoshi (October Championship 2024 Online Regional))
- Deal Checker table: 1938 of 4381 English rows are shared by two or more printings.

