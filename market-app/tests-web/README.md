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
