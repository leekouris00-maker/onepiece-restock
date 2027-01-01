# Browser and database checks for Pro (1 Dec 2026)

- `spa.py web-dist` serves the built site on :8765 (any path → index.html).
- `pro_test.py`: Pro on/off, free/member: scan allowance pill and "none left", Stack locked, Pro page plans and reasons,
  locked 6M/1Y/All price history, locked export and filters, member filters (Graded). Supabase and raw files stubbed.
- `mk.py` makes a fake-camera video (`cards.y4m`); `stack_test.py` runs Chrome with it: Stack → Where should the cards go
  → two cards saved straight into a group (Regular version for the 5-version card), Finish list, Undo all.
- `shim.sql` + `scan_test.sql`: local Postgres 16 check of `supabase/2026-11-30-pro-tiers.sql` (load the whole chain first).

## Looks, quests and the binder studio (15 Dec 2026)

- `unit/`: rules that don't need a browser (bundle pricing, the daily quest cap, crates, the 7-day ladder, binder style
  defaults, missing-card prices). No packages needed:
  `node --no-warnings --import ./tests-web/unit/register.mjs --test tests-web/unit/*.test.mjs`
- `looks_quests_test.sql`: local Postgres 16 check of `supabase/2026-12-15d-looks-quests.sql` (load `shim.sql`, then
  `schema.sql`, `watchlist.sql` and every dated file in order; `2026-12-08d-on-time-starts.sql` needs pg_cron, so skip it
  and make an empty `cron.job` table first).
- `looks_quests_test.py`: the shop, Rewards and the binder studio in Chrome, phone and computer, plus bind_v 0.

## Meta "Found in" (15 Dec 2026)

- `meta_found_in_test.py`: Market › Meta → Most played cards → tap a card (sheet: the decks it's found in) → into a
  leader (sheet: share, record, core cards) → back; leader from the What's winning table → its decklists in
  Market › Decks; the card page's "Found in … decks ›" line. RAW needs a meta.json with `profiles`, `played` and
  `decks` (with `top`), i.e. one written by meta_radar.py from 15 Dec 2026 on.

## Fresh decks behind an old saved copy (16 Dec 2026)

- `decks_fresh_test.py`: Market › Decks, Meta and a deck link when the phone's saved meta.json is old, empty or missing,
  and the download is slow, fails or works.

## Scanner: the picture check (17 Dec 2026)

- `unit/artmatch.test.mjs`: the matcher on test-drawn cards. New: a stamped prize version against the plain one, a
  see-through "SAMPLE" on our picture (found and left out), both together, and the number check (`matchNumber`).
- `scan_picture_test.py`: the built site in Chrome, through Scanner › Library with cards the test draws and our picture
  store swapped for them: the alternate art goes first; a stamp names the version; a number read one digit off is put
  right by the picture ("Read as OP10-014, but the picture is this card."); a picture that is none of them gets a
  warning; a typed number is never compared with the camera. Needs `/tmp/cam/cards.y4m` from `mk.py`.
- The accuracy figures in `src/artmatch.js` come from a bench on real card pictures (img.onemate.au), which can't
  live in a public repository. How it was made is in the project note `scanner-exact-card-2026-12-17.md`.

## Verified trades and consignment (18 Dec 2026)

- `unit/desk.test.mjs`: the fee table, commission and payout, who sees what on a trade, the trackers, the payment link.
- `verified_consign_test.sql`: local Postgres 16 check of `supabase/2026-12-18-verified-consign.sql` on the whole chain
  (as for looks_quests): testers only while closed, a verified trade from request to done (cards, accept, fees, paid,
  address only after paying, posting, a failed card and the other side's choice, sent, received), a consignment from
  ask to payout (A$50 to A$1,000, never under the floor, 15% / member 10%, a return undoes the sale), owner-only steps.
- `verified_consign_test.py`: Chrome at phone width with a stand-in database. Free account (1 binder, Put up for trade,
  none of the desk shown), a free tester and a Pro tester (trade walked to the end, consignment asked), the owner's
  Trade desk (tick and pass, accept, setup).

## Market › Trades (18 Dec 2026)

- `trades_hub_test.sql`: local Postgres 16 check of `supabase/2026-12-18c-trades-hub.sql` on the whole chain (same
  loading order as above): wanted cards (12 at most, catalogue cards only), matches both ways, the feed, hidden / blocked /
  banned people, the binder photo (send, owner yes / no, the badge and what keeps or removes it) and the trust counts.
- `trades_hub_test.py`: the built site in Chrome with a stand-in database (`RAW` = the repo root): the Trades tab in
  Market, matches, wanted cards, the feed, signed out, before the SQL, trust lines, My trade QR › Binder sighted and
  Owner stats › Binder photos.
- `tests/test_binder_photo_alerts.py` (repo root): the owner's phone notification for new binder photos.

## Active deck and possible upgrades (19 Dec 2026)

- `unit/upgrades.test.mjs`: the rules in `src/upgrades.js` (which cards count as an upgrade, which of yours each could
  replace, short decks, banned cards, too few lists).
- `active_deck_test.py`: the built site in Chrome (`RAW` = the repo root): Market › Meta → Your deck with no decks, with
  decks and none active, picking one, the upgrades and the card sheet, changing and clearing it; the ACTIVE badge in
  Collection › Decks; a deck's own page (set as active, the upgrades line, stop); a leader with too few lists; a free
  account while Pro is on (first two, then the Pro line), Pro off, and computer width.

## Printing safety (20 Dec 2026)

- `unit/pricestatus.test.mjs`: why a card has no sold price and when a refresh can help, the collection's "x of y
  valued" line, on-hold markers, the pool guard for an old cached file, and the Deal Checker's printing chooser,
  language tap, typed postage and information-only asking prices.
- `board_fixtures.py`: makes the folder `board_test.py` reads as RAW (five feeds + links to the repository's data),
  the same way every time: `python tests-web/board_fixtures.py /tmp/raw/`. The hand-made files it replaces are gone.
- `board_test.py`: the board is testers-only since 17 Dec, so a free tester sees every row and a non-tester sees no
  board (`LOCK_LIVE = False`; the old lock checks are kept for when it comes back).
- `printing_safety_test.py`: card pages of a held card, a card with photo-proven sales and a card with one or two;
  Home's coverage line. Phone and computer widths, on the repository's own data.
- `deal_check_test.py`: missing postage and mixed languages now end in a typed postage / a language tap and then
  the usual printing confirmation.
- `pick_test.py` and `pro_pick_card_test.py` still need their own hand-made pick (see audit/PRINTING_SAFETY.md).

## Offline copy, page addresses and dates (25 Dec 2026)

- `unit/websitepass.test.mjs`: the price date as an Australian sees it, set links by code, "out" vs "released".
- `offline_pages_test.py`: the privacy policy and terms never replace the saved app, a spoiled saved copy mends itself,
  both open without signal, pages have their own file and name, and a wrong address gets our own page.

## Rank medals and the poster (27 Dec 2026)

- `ranks_test.py`: the poster at all six ranks and under looks of every kind (papers, stamps, pins, borders, Haki, Devil
  Fruits, a long name), the rank ladder, a rank's sheet, Customise, the rank-up moment (never on first sight, once per
  rank) and the medals on Rewards. Second argument: any card-shaped PNG to stand in for the card picture.

## Cards moving between binder pockets (27 Dec 2026)

- `binder_motion_test.py`: the built site in Chrome (serve `web-dist` with `spa.py` first): drag to an empty pocket and onto
  a card, tap to swap, Undo, two quick moves, a card dropped outside, taking one out, a finger drag to the next page, and
  "reduce motion". After each it checks the order and that no copy or hidden card is left behind. Records video to `SHOTS`.

## Scanner in English and Japanese (28 Dec 2026)

- `unit/scanlang.test.mjs`: which cards a number is looked up in, and swapping between sure twins only.
- `scan_language_test.py`: the built site in Chrome: the English / Japanese switch, Library, the picture check, switching
  in the results, a number only Japan has, adding, the live camera with Stack into a group, and a mixed stack.
  Build with `build-web.sh` (a plain `expo export` has no text reader) and make `/tmp/cam/cards.y4m` with `mk.py`.

## Trade desk gaps (28 Dec 2026)

- `desk_gaps_test.sql`: local Postgres 16 check of `supabase/2026-12-28-desk-gaps.sql` on the whole chain (an empty `cron.job`
  first, as for looks_quests): each of the six gaps tried as an attack (accepting a list that changed, values from the
  phone, going ahead with a fake, unsaved checks, blocked and banned pairs, one card in two trades, photos).
- `verified_consign_test.sql` and `.py` and `unit/desk.test.mjs` follow the new rules.
- `tests/test_desk_prices.py` (repo root): the card values the fee and cap are worked out from.

## Closing an account with deals open (28 Dec 2026)

- `account_delete_test.sql`: local Postgres 16 check of `supabase/2026-12-28b-account-delete.sql`: an account closed at
  every stage of a verified trade and a consignment, both traders gone, a login deleted from the dashboard, and what is
  forgotten 90 days on. `verified_consign_test.py` checks the warning on Help and privacy and the owner's desk.

Ships and trunks (28 Dec 2026, testers only)
- `ships_test.sql`: local Postgres 16 check of `supabase/2026-12-28c-ships.sql` on the whole chain: trunks (each card once, held
  and hidden cards left off, nothing private), testers only, the harbour's order, offers, a changed offer, counter-offers.
- `ships_test.py` (RAW=<repo root>/): the harbour, a ship, a trunk, an offer, a counter-offer, your own ship, a member who
  isn't a tester, and before the SQL. `ONLY=visit` runs one case. `unit/ships.test.mjs`: names, sums, trunk order.
- The pictures come from `art/ship`: `python3 ship.py -- navy F_s_navy.png 1200 900 64` (also canvas, black, crimson),
  `python3 trunk.py -- closed|open|front F_t_open.png 1100 1100 96` (run in that folder; needs `pip install bpy`), then `pack.py`.

Card photos and trading in person (28 Dec 2026, testers only)
- `meet_test.sql`: local Postgres 16 check of `supabase/2026-12-28d-meet-in-person.sql` on the whole chain: who can add and see
  photos, copies refused, plans, codes (wrong, own, expired, guessed), finishing, collection update, tidying. `shim.sql`'s
  storage.objects gained `metadata` and `created_at`, as on Supabase.
- `meet_test.py` (RAW=<repo root>/): every screen, with a QR code played through Chrome's fake camera. `unit/meets.test.mjs`,
  `../tests/test_meet_alerts.py`.
- `two_phones_test.py`: two signed-in browsers trade with each other on a real local database (`DB=two`, a fresh chain; then
  `grant select, insert, delete on storage.objects to authenticated`): ship, offer, accept, photos, plan, codes, collections.

## Page refinements (30 Dec 2026)

- `unit/insight.test.mjs`: the sums behind each page's opening sentence (`src/insight.js`): names split from versions,
  event countdowns, promos owned, the deck closest to finished, eBay against TCGplayer, deals on the watchlist, the
  "Your cards, right now" counts on the Pro page.
- `meta_test.py` and `meta_found_in_test.py` open Meta's parts with `&part=cards` or by tapping the chips; the value
  tests open each row's Details, and check that warnings show without it.

## Design polish (30 Dec 2026)

- `design_polish_test.py`: how the site moves and lines up. Sheets leave the way they came (tap outside, drag, Escape, a
  choice made) and don't pull the page under them; a tapped card's picture travels to its page; the bar takes the title
  over on scroll; the sidebar stays on every page on a computer; pages hold still as they load. `RAW` = the repo root.
- `standin.py`: the stand-in signed-in account it uses (14 real cards and prices; real pictures from img.onemate.au when
  they can be reached). Good for screenshots too.

## Site polish: page names, real links, signed-out pages, the computer's side menu (30 Dec 2026)

- `unit/sitepolish.test.mjs`: what a page is called (a card, a set, Market's tabs), the addresses links use (the sitemap's),
  every set link opening its own set in today's catalogue, which clicks are the browser's, and that no page outside the
  owner's own tells anyone to "run supabase/….sql" (it must go through `src/setup.js`).
- `site_polish_test.py`: the built site in Chrome, signed out, phone and computer (57 checks): tabs, tiles, sets and menu
  rows are links that open inside the app; Ctrl-click opens a new tab; card, set and Market-tab names; Deal alerts, Points
  history and Set progress say what they're for with a sign-in button; one side menu beside every page on a computer
  (not the scanner, sign-up or reset), and it survives narrowing the window.

## Cards saved before signing up (1 Jan 2027)

- `unit/guest.test.mjs`: the 10-card limit (cards, not entries), edits and Undo on a full list, moving into an account once.
- `guest_test.py`: the built site in Chrome with a stand-in database that keeps `owned` rows (`RAW` = the repo root). A
  visitor adds cards with no account (nothing is sent, no points or scan counts), the 11th asks for an account, signing up
  moves them, an account that already has cards is asked first (Add them / Remove them), a move that already happened or
  failed, and computer width.

## Owner dashboard › At a glance (1 Jan 2027)

- `../tests/owner-overview-sql.mjs` (PGlite): `supabase/2027-01-01b-owner-overview.sql` on cut-down copies of the tables it reads:
  owner only, the right Melbourne day, the days before for comparison, all time, the 400-day cap, coming back, cards and
  scans, who has Pro, store money, what is waiting, and a database where the later files haven't been run.
- `../tests/owner-glance.mjs`: the sums in `src/ownerglance.js` (periods, weekly columns, axis numbers, changes, the Pro
  split, deals in plain groups, listings to deals, is everything running, waiting for you).
- `owner_test.py`: now starts on At a glance (tiles, charts, pointing at a column, Show the numbers, 90 days by the week,
  Today, the glance SQL not run). `SHOT_H=5600` gets the whole page into one picture, `SHOT_X=2` doubles its sharpness,
  `ONLY=owner-phone` runs one case.

## Price check: pick the item, sealed products (1 Jan 2027)
- `price_check_test.py`: the checker opens on "Pick the item". A sealed box found by name and judged on its own checked
  sales (Good price / Overpriced / Fair with GST from overseas), saved and listed under "Checked by you"; a sealed
  product with no checked sales and a price list from before sealed products (Can't tell, market price for information);
  a Japanese parallel picked by number; a sealed product's page opening the checker with it picked; not a tester.
  `ONLY=box` runs one case. The older tests open `/check?mode=paste` (the paste tab).
- `unit/dealcheck.test.mjs`: `verdictPicked` (a box, a product with no sales, mixed sales, an old price list, a card
  that shares its row with another printing). Python: `tests/test_sealed_sales.py` (which sold titles count for a box,
  a pack, a case, a deck, a double pack, a tournament pack; the sold job asking for titles and re-looking old entries).

## Launch quality: first-load speed, price-file storage, accessibility, publishing (1 Jan 2027)

- `load_time.py <built site folder> [repo] [runs]`: numbers, not pass/fail. A first visit, a second visit and a card link
  on a mid-range phone (processor slowed 4x, 4G): first paint, Home's cards, time the page couldn't answer a tap, bytes
  sent, characters in the small storage. Serves the folder itself (port 8766) and the price files over the same slowed
  connection. Run it on the build before and after a change. The figures of 1 Jan are in `audit/LAUNCH_QUALITY.md`.
- `load_speed_test.py`: the behaviour behind those numbers, on the built site: the name shows before the code runs, the
  six price files and the first screens' code are asked for straight away and only once, they are saved in the browser
  database (nothing in the small storage), a phone that saved them the old way is moved over, a visit with no connection
  to the price files still draws, a card link gets the card page's code early, no empty heading.
- `a11y_test.py`: axe (WCAG 2.0 to 2.2 A and AA, and best practice) over 15 pages at phone and computer size.
  Needs `node_modules` (axe-core is a development dependency).
- `hscroll_test.py` now opens the poster's Customise panel first and says PASS or FAIL (it had crashed since the looks
  moved behind that button, and only ever printed what it saw).
- `unit/loadspeed.test.mjs`: the storage move (`src/bigstore.js`), the early downloads' hand-over, the search index
  made in bursts.
- `../../tests/test_publish_guard.py`: `publish-web.sh` against throwaway repositories (no network): publishes from
  master and records the commit; refuses a branch, uncommitted changes, a live update the code doesn't contain (the
  31 Dec case) and a live update that doesn't name its commit.
