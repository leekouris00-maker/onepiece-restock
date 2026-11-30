# Browser and database checks for Pro (1 Dec 2026)

- `spa.py web-dist` serves the built site on :8765 (any path → index.html).
- `pro_test.py`: Pro on/off, free/member: scan allowance pill and "none left", Stack locked, Pro page plans and reasons,
  locked 6M/1Y/All price history, locked export and filters, member filters (Graded). Supabase and raw files stubbed.
- `mk.py` makes a fake-camera video (`cards.y4m`); `stack_test.py` runs Chrome with it: Stack → Where should the cards go
  → two cards saved straight into a group (Regular version for the 5-version card), Finish list, Undo all.
- `shim.sql` + `scan_test.sql`: local Postgres 16 check of `supabase/2026-11-30-pro-tiers.sql` (load the whole chain first).
