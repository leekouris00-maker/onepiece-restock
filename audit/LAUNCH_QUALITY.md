# Launch quality: first-load speed, price-file storage, accessibility, publishing (1 Jan 2027)

Branch `upgrade/launch-quality`. Website only: the iPhone app's code bundle is the same file with and without this work.
Nothing here is live until the branch is merged into master and published.

## What was measured, and how

`market-app/tests-web/load_time.py`: the built site in Chrome at phone size, processor slowed 4x and a 4G connection
(9 Mbit/s, 170 ms delay), nothing saved on the phone, signed out. The price files travel over the same slowed connection
as the app's code. Each figure is the middle of three visits; the two builds were measured back to back, twice.
"Before" is the build that was live on onemate.au at 9:21pm on 1 Jan (master 95b6626).

| | Before | After |
|---|---|---|
| First visit: something on screen | 2.3 s | 0.4 s |
| First visit: Home's cards on screen | 3.8 s | 3.4 s |
| First visit: time the page can't answer a tap | 1.13 s | 0.65 s |
| A card link, first visit: something on screen | 2.8 s | 0.4 s |
| A card link, first visit: the card and its versions | 4.3 s | 3.8 s |
| A card link, first visit: time the page can't answer a tap | 1.8 s | 1.3 s |
| Coming back: Home's cards on screen | 3.3 s | 3.4 s (no change) |
| Coming back: time the page can't answer a tap | 1.2 s | 0.9 s |
| Characters in the browser's small storage (limit about 5 million) | 2.66 to 2.79 million | about 200 |
| Bytes sent on a first visit | 1,638 KB | 1,632 KB |

Not improved: how long a returning visitor waits for Home's cards, and the size of the download. The two big code
files are mostly the framework the app is built on (1.1 MB of the 2.5 MB) and the database library; making those
smaller is a rebuild, not a tidy-up.

## What changed

1. **Something to look at straight away.** The page used to be empty until all its code had arrived and started. It now
   shows the name on the app's background from its first bytes (`build-web.sh`), and the app removes that when it draws.
2. **Price files asked for at once.** The first request for prices used to leave about 2.5 s into a first visit, after
   the code had arrived. The page's first lines now ask for all six files straight away when the phone has none saved
   (`build-web.sh`, `takeEarly` in `src/files.js`). The three files that used to wait for the first three are asked for
   together with them.
3. **The first screens' code asked for at once**, instead of one file after another once the main code has run.
4. **Code starts when it is first used** (`metro.config.js`, website only). Every screen's helpers used to start up
   before the first screen could draw.
5. **The search index is made in short bursts** (`src/find.js`). Made in one go, it held a mid-range phone for about
   a third of a second a few seconds after opening.
6. **Price files are kept in the browser's database, not its small storage** (`src/bigstore.js`). They had reached
   2.8 of the small storage's 5 million characters, which is also where the sign-in is kept: filling it would have
   stopped prices saving and could have signed people out. Files saved the old way are moved over the first time they
   are read. A browser with no database keeps the old way.
7. **The small icon font can't silently fall back to the full one.** A new icon name anywhere in the code made the next
   build ship the 390 KB font instead of the 46 KB one. Master was in that state on 1 Jan (the word "walk" in a Python
   file), so the next publish would have added 344 KB to every first visit. The build now remakes the small font itself.
8. **Fonts that fail to load no longer leave a blank page**: the app draws with the phone's own font.
9. **Accessibility.** `tests-web/a11y_test.py` (axe, 15 pages, phone and computer) found 188 problems: 177 were a
   spoken name that didn't contain the words on the row or button (so "tap Home" by voice failed), 6 were an empty
   heading in the top bar, 5 were pages with no main heading. Now 0. Rows and tiles are named by what is written on
   them; page titles are heading 1 and section titles heading 2.
10. **Publishing can't undo someone else's work.** `market-app/publish-web.sh` refuses code that isn't on master or that
    doesn't contain what is live, and never force-pushes. `CLAUDE.md` at the top of the repository tells every chat to
    use it. `cloudflare/deploy.sh` does the same for Cloudflare.
11. **`hscroll_test.py` works again** and now says PASS or FAIL (14 checks).

## What was already done by another chat (found while reading the code)

- The price files already have a second home on Cloudflare storage (`img.onemate.au/data/`, `data_publish.py`,
  `src/files.js`, 30 Dec). Its publishing job ran at 9:13pm and 9:43pm on 1 Jan and the copy was 20 minutes old when
  checked. Whether browsers are allowed to read it from onemate.au could not be checked from here.
- The Cloudflare move is built (`cloudflare/`): card and set pages answer 200, shared links carry the card's name and
  price, a sitemap and a robots file. A dry run of the packaging against this branch's build passes (492 files).

## Checks

- Python: 1,611 tests pass (8 new, `tests/test_publish_guard.py`).
- App rules without a browser: 211 pass (12 new, `tests-web/unit/loadspeed.test.mjs`).
- New browser checks: `load_speed_test.py` 28 of 28, `a11y_test.py` 30 page views with 0 problems.
- Existing browser checks, all 61, run against untouched master and against this branch on the same machine: none got
  worse. 29 pass cleanly on master here; the same 29 and `hscroll_test.py` pass on this branch; the other 31 fail the
  same way on both (most need a camera stand-in, a local database or fixtures this machine doesn't have). Two needed their own lines updated:
  `design_polish_test.py` looked for the side menu by its old spoken name, and `hscroll_test.py` as above.
- `site_polish_test.py` 57 of 57. The Cloudflare worker's 3 tests pass and its page rewriting works on the new page.
- iPhone: the exported code bundle has the same content hash with and without `metro.config.js`.

## Not done, and why

- **The Cloudflare switch itself.** It needs the owner's Cloudflare login and a DNS change (`cloudflare/README.md`).
- **A faster return visit.** Reading and unpacking the saved price files could start while the code loads, as the
  downloads now do on a first visit. Worth measuring next.
- **A smaller download.** See above: it means replacing or splitting the framework's share.
- **Accessibility beyond the 15 pages swept**, and anything axe can't judge (reading order, focus after a sheet closes).
- **The welcome tour** opens for a signed-in person whose collection takes more than 1.5 s to arrive. Seen while fixing
  `hscroll_test.py`; not changed.

## Going back

Each change is separate. The quickest full undo is to revert the branch's merge commit and publish again. To undo
only the "code starts when first used" setting, delete `market-app/metro.config.js` and rebuild. Price files moved into
the database are not lost by going back: the old code downloads them again on the next visit.
