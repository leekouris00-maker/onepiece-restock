# OneMate + restock bot

This repo holds three things:

1. **OneMate**, the One Piece card price and collection app: the website at **https://onemate.au** and the iPhone app. Code in `market-app/`.
2. **The restock bot**, which watches Australian shops for One Piece (and Pokémon) stock and posts to Discord. Code is the `.py` files at the top level.
3. **The daily data jobs** (GitHub Actions) that refresh prices, eBay sold data, the meta, alerts and Stripe payments for both.

No passwords or keys are stored in this repo. They live in **GitHub › Settings › Secrets and variables › Actions**, in **Supabase**, and in `config.json` / `.env` on the PC only. Never commit a real key; if one ever gets committed, regenerate it straight away.

---

## Where everything is

| What | Where |
|---|---|
| App + website code | `market-app/` (Expo / React Native, expo-router) |
| Screens | `market-app/app/` (tabs in `app/(tabs)/`, one file per page, e.g. `pro.jsx`, `signup.jsx`, `scan.jsx`) |
| Shared code | `market-app/src/` (`data.js` prices + account, `ui.jsx` shared pieces, `theme.js` colours/fonts, `earn.js` buy links + Pro, `points.js` rewards, `ocr.js` scanner) |
| Database changes | `market-app/supabase/*.sql` (run in date order in Supabase › SQL Editor; `schema.sql` is the base) |
| Privacy policy / terms | `market-app/public/privacy.html`, `terms.html` |
| App setup guide (long) | `market-app/README.md` |
| Website build script | `market-app/build-web.sh` → `market-app/web-dist/` |
| Live website files | the **`gh-pages`** branch (served by GitHub Pages at onemate.au) |
| iPhone app code | the **`ios-app`** branch (master + app-only bits: RevenueCat, push, app.json for `au.onemate.app`) |
| Restock bot | `tcg_bot.py` (main loop), `commands_bot.py` (Discord slash commands), `auto_buy*.py`, `pokemon_watch.py`, `onepiece_instore.py`, … |
| Bot how-to | `HOW TO RUN.txt` (every version's new features and commands), `SECURITY.md` (Docker + VPN mode) |
| Bot settings (cloud copy) | `config.json` (want list, shops, limits; no webhooks) |
| Data the jobs write | `market_catalog.json`, `ebay_*.json`, `meta.json`, `price_history/`, `tcgplayer_prices.json`, … (the app and bot read these from GitHub) |
| Scheduled jobs | `.github/workflows/` |
| Tests | `tests/` (Python, bot + jobs), `market-app/tests-web/` (website) |

The **live bot on the PC** runs from `D:\TCG\Discord Bot\Discord`, not from this folder. This repo's copy is the cloud copy plus the code the PC updates from.

---

## Outside services

| Service | Used for | Where to manage it |
|---|---|---|
| GitHub Pages | hosts onemate.au | repo Settings › Pages |
| Supabase (project "Op-market", Sydney) | accounts, collections, Pro, points, restock feed | supabase.com dashboard |
| Stripe | Pro on the website (A$4.99/month, A$39.99/year) | Stripe dashboard; `stripe-sync` job matches payments |
| App Store Connect + RevenueCat | Pro inside the iPhone app | appstoreconnect.apple.com, app.revenuecat.com |
| Expo (EAS) | builds the iPhone app in the cloud | expo.dev, project `@leek00s-team/onemate` |
| Cloudflare R2 | card pictures at img.onemate.au | Cloudflare dashboard |
| Discord | bot alerts and slash commands | webhooks in GitHub Secrets / PC config |
| eBay developer, CompsAPI, TCGCSV | prices and sold data | keys in GitHub Secrets |

GitHub Secrets the jobs expect (names only): `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `STRIPE_SECRET_KEY`, `REVENUECAT_SECRET_KEY`, `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`, `EBAY_CAMPAIGN_ID`, `COMPSAPI_KEY` (or `COMPSAPI_API`), `DISCORD_WEBHOOK_*`, `HEARTBEAT_TOPIC`. Repo variable `ON_TIME_STARTS=on` means Supabase starts most jobs on time (GitHub's own schedule runs late).

---

## Scheduled jobs (`.github/workflows/`)

Times are Melbourne summer time (UTC+11). Any job can be run by hand: **Actions › pick the job › Run workflow**.

| Job | When | What it does |
|---|---|---|
| Restock alerts | every 5 min | phone notifications for new posts on the app's Restocks feed (the PC bot also runs it after each check) |
| Restock check (`main.yml`) | keeps itself running | the cloud copy of the bot, for when the PC is off (most shops refuse cloud addresses, so the PC does most of the work) |
| Watchdog | every 15 min | restarts Restock check if its chain breaks |
| Stripe sync | every 10 min | turns Stripe payments into Pro memberships |
| eBay shop | every 15 min | eBay AU auctions + Buy It Now rows for Market › Shop › eBay |
| eBay good value | every 30 min | eBay AU listings well under value (Market › Restocks, Top pick) |
| eBay deal alerts | every 2 h | deal alerts for cards people track |
| TCGplayer prices | ~7:41am, 9:53am | TCGplayer prices + daily report |
| Meta radar | ~7:41am | decks, tournaments, ban list |
| Market data prices | ~8:17am | `market_catalog.json`, the app's main prices |
| Long price history | ~8:37am | 1M–All price charts |
| Card pictures | ~8:41am | card images |
| eBay sold prices | ~8:47am | sold prices for tracked cards |
| Daily recap | ~8:27am | Discord daily recap |
| Card analytics | ~9:43am | Pro card-page numbers (liquidity, range, grading, demand) |
| Price alert notifications | ~9:07am | phone notifications for price alerts |
| Streak reminder | 7:04pm | rewards streak reminder |
| Tests | on every push | runs the test suite |
| Test Discord channels | by hand | checks every Discord webhook works |

---

## Everyday tasks

### Push your changes (PC)

Open a terminal (VS Code terminal or PowerShell) in `C:\Users\Nebula PC\onepiece-restock`:

```
git status                 # what branch you're on and what changed
git pull                   # get everyone else's changes first
git add -A                 # stage everything you changed
git commit -m "What I changed"
git push
```

- `git pull` first, every time. Other Claude sessions push here too.
- If `git push` says *rejected* / *fetch first*: run `git pull`, then `git push` again.
- If `git pull` says *conflict*: stop and ask Claude rather than guessing.
- If push says your email is private: `git config --global user.email "<your noreply address from GitHub › Settings › Emails>"`, then `git commit --amend --reset-author --no-edit` and push again.
- Switch branch: `git switch master` or `git switch ios-app` (commit or stash changes first).

### Update the website (onemate.au)

The site is the built app on the `gh-pages` branch. From `market-app/`:

```
sh build-web.sh            # builds into web-dist/ (use Git Bash on Windows)
```

then copy `web-dist/` over the `gh-pages` branch and push it. Claude usually does this step ("push gh-pages"). GitHub Pages goes live 1–2 minutes later.

### Build and send the iPhone app to TestFlight

The app's code is fixed at build time, so each website change needs merging into `ios-app` and a new build.

```
cd "C:\Users\Nebula PC\onepiece-restock"
git switch ios-app
git pull
cd market-app
npm install
npx eas-cli build -p ios --profile production --auto-submit
```

- Builds in Expo's cloud (~15–25 min), then uploads to App Store Connect by itself.
- The build number goes up automatically. If EAS says a number is already used, run it again.
- When App Store Connect finishes processing (~10–30 min), open **TestFlight** on the iPhone and tap **Update**.
- Don't upgrade `react-native-purchases` past 11.x (newer versions fail to build with CocoaPods).

### Change the database

Write a new dated file in `market-app/supabase/`, then paste it into **Supabase › SQL Editor › Run**. Files are written to be safe to run twice.

### Restock bot on the PC

See `HOW TO RUN.txt`. In short: `restart_bot.bat` to start/restart, `install_autostart.bat` once for autostart, `bot_output.log` when something looks wrong. `#bot-status` in Discord shows "Bot online".

### Run the tests

```
python -m unittest discover -s tests     # bot and jobs
```
