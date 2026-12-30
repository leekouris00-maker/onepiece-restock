# OneMate on the App Store (and Google Play)

Built 8 Dec 2026 on the `ios-app` branch. The app is the same code as onemate.au, built as a real iPhone / Android app
with Expo. What's different in the app:

- **Scanner:** the phone's own camera and text reader (Apple Vision on iPhone, ML Kit on Android) instead of the
  website's tesseract. Same card matching. Photo button picks from your library. Light button works. Binder-page
  scanning stays website-only for now (it's owner-only there anyway).
- **Notifications:** real app notifications (Expo push). Saved in the same `push_subs` table; `push_alerts.py` sends
  them, so price alerts, ban list, meta, streak and restock alerts all reach the app too. Tapping one opens its page.
- **Pro:** sold through Apple (and Google Play) in-app purchase, via RevenueCat. Apple requires this for
  subscriptions sold in an app. The website keeps Stripe. Whichever you buy, Pro works on both, because both write to
  the same `members` table. The app never shows the Stripe price or links.
- **Sharing:** copy decklist, share links, export CSV, import CSV and the bounty poster all use the phone's own
  clipboard, share sheet and Files.

Everything below is a one-time setup. Steps marked **(you)** need your accounts, so only you can do them.

---

## 1. Apple Developer Program (you, A$149 a year)

1. developer.apple.com/programs/enroll → sign in with your Apple ID → **Individual / Sole Proprietor**.
   The App Store shows your legal name as the seller. (An organisation account needs a D-U-N-S number and a company.)
2. Pay. Approval usually takes a day or two; you get an email.

## 2. App Store Connect (you, ~30 min)

1. appstoreconnect.apple.com → **Agreements, Tax, and Banking** → accept the **Paid Apps** agreement, add your
   bank account and the tax forms (Australian tax info with your ABN; the US W-8BEN form). Subscriptions can't
   be sold until this says **Active**.
2. Apply for the **App Store Small Business Program** (developer.apple.com/app-store/small-business-program):
   Apple then takes 15% instead of 30%.
3. **Apps → + → New App:** iOS, name **OneMate**, language English (Australia), bundle ID **au.onemate.app**
   (register it under Certificates, IDs & Profiles → Identifiers if it isn't in the list; or let the first EAS build
   in step 6 create it), SKU `onemate`.
4. In the app → **Monetization → Subscriptions:** make a group **OneMate Pro**, then two subscriptions:
   - `onemate_pro_1m`: 1 month, **A$4.99**
   - `onemate_pro_1y`: 1 year, **A$39.99**

   For each: a display name ("Pro monthly" / "Pro yearly"), a description, and a review screenshot (a screenshot
   of the Pro page is fine).

## 3. RevenueCat (you, free to start)

RevenueCat checks Apple's and Google's receipts and tells the app and the database who has Pro.

1. app.revenuecat.com → sign up → new project **OneMate**.
2. **Apps → + App Store app:** bundle ID `au.onemate.app`. It asks for an **In-App Purchase key** (App Store Connect
   → Users and Access → Integrations → In-App Purchase → generate, download the .p8) and an **App Store Connect API key**.
   Follow its on-screen steps.
3. **Products:** import `onemate_pro_1m` and `onemate_pro_1y`.
4. **Entitlements → + `pro`** → attach both products.
5. **Offerings → default** → add packages **Monthly** (`onemate_pro_1m`) and **Annual** (`onemate_pro_1y`).
6. **API keys:**
   - the **public iOS key** (starts `appl_`): paste it into `market-app/eas.json` → `EXPO_PUBLIC_RC_IOS_KEY`
     (safe to publish; or send it to Claude).
   - a **secret key** (starts `sk_`): never in chat or the repo. It goes in two places: step 4 and GitHub
     (Settings → Secrets and variables → Actions → New secret `REVENUECAT_SECRET_KEY`).

## 4. Supabase (you, 5 min)

1. SQL Editor → paste `market-app/supabase/2026-12-08-app-store.sql` → Run (allows Apple / Google memberships).
2. **Edge Functions → Deploy a new function → Via editor:** name it `iap-check`, paste
   `market-app/supabase/functions/iap-check/index.ts`, **Deploy**. Then turn "Verify JWT with legacy secret" off and Save: the function checks sign-in itself, and the project uses the new publishable keys.
3. **Edge Functions → Secrets:** add `REVENUECAT_SECRET_KEY` = the `sk_` key.

The "Stripe sync" workflow now also runs `iap_sync.py` every 10 minutes, so renewals, cancellations and refunds from
Apple / Google reach the database (it does nothing until the GitHub secret is added).

## 5. Expo account (you, free)

Sign up at expo.dev. Builds run in Expo's cloud, so no Mac is needed. The free plan includes a monthly allowance
of builds, which is plenty for this.

## 6. Build and send to TestFlight (you, on your PC)

Needs Node.js (nodejs.org, LTS) and Git.

```
git clone https://github.com/leekouris00-maker/onepiece-restock
cd onepiece-restock/market-app
git checkout ios-app
npm install
npx eas-cli login
npx eas-cli init            # first time only: links the project to your Expo account (commit the change it makes to app.json)
npx eas-cli build --platform ios --profile production
```

The first build asks you to sign in to your Apple account and sets up the certificates itself. When it's done (about
15–25 minutes):

```
npx eas-cli submit --platform ios --latest
```

Install **TestFlight** from the App Store on your iPhone. The build shows up there within about 30 minutes.

## 7. Test it on your iPhone (TestFlight)

- [ ] Sign in, see prices, open a card, your collection is there
- [ ] **Scanner:** allow the camera, scan a few cards (English and Japanese), try Stack, the light, Photo
- [ ] **Notifications:** Profile → Phone notifications → on. Then in GitHub run "Price alert notifications" with `test`
      ticked: the test notification arrives; tapping it opens the app
- [ ] **Pro:** with Pro switched on, open Pro → buy monthly. TestFlight purchases are free test purchases
      (they renew much faster than real ones). Pro should switch on within seconds, on the website too.
      Then **Restore purchases**.
- [ ] Copy a decklist, share a group link, export CSV (Save to Files), import a CSV, share the bounty poster
- [ ] Forgot password opens onemate.au/reset in Safari (expected for now)
- [ ] Delete account works (make a throwaway account for this)

## 8. The App Store listing (you, ~1 hour)

In App Store Connect → your app → the version page:

- **Screenshots:** 6.9-inch iPhone screenshots are required (take them on your iPhone from TestFlight: Home, a card
  page, the scanner, Collection, Market). Avoid Bandai artwork filling the screenshot; card thumbnails in lists are fine.
- **Description, keywords, support URL** `https://onemate.au`, **privacy policy URL** `https://onemate.au/privacy.html`.
- **App Privacy** (the "nutrition label"). Data linked to the user, used for App Functionality, not for tracking:
  Contact Info → Email; Identifiers → User ID; Purchases → Purchase History; User Content → Photos, Other User
  Content (collection); Usage Data → Product Interaction (also Analytics, because of the owner stats counts).
  Not linked to the user, for App Functionality: Diagnostics → Crash Data and Other Diagnostic Data (since 30 Dec 2026
  the app counts its own errors: the error's words, the page and the version, no account).
  **No** data is used for tracking.
- **Age rating:** answer the questionnaire (no gambling: the spin wheel was removed; points can't be bought) → 4+.
- **App Review information:** make a demo account (for example review@onemate.au, a few cards in its collection,
  **no** gifted Pro so the reviewer can test the purchase) and give the email and password. Notes:
  "OneMate is a price tracker and collection manager for the One Piece Card Game. Prices come from TCGplayer and
  eBay. Not affiliated with Bandai. Pro is an auto-renewing subscription sold with in-app purchase; Restore
  Purchases is on the Pro page. No physical card is needed to test: Search finds any card and adds it to the
  collection, and the scanner's Library button reads a card from a photo. A few tools still in testing (Ships, card photos, trading in person, the Deal
  Checker) are switched on only for accounts we invite, so the demo account doesn't show them. Sign-in is email and password only."
  (Change that last sentence once Continue with Apple and Google are switched on in Supabase.)
- Attach the two subscriptions to the version (Monetization section on the version page), then **Submit for Review**.
  The first review usually takes 1–3 days.

**Stripe in the app (checked 15 Dec 2026):** keep Pro on Apple in-app purchase for now. The Federal Court ordered
Apple (22 Oct 2026, Epic v Apple) to allow other payment methods and links for Australian accounts from 1 Mar 2027,
but Apple is appealing and asking for a stay, and its review rules for Australia haven't changed yet. Look again
once the stay is decided.

**Risk to know about:** Apple guideline 5.2.1 (intellectual property). Showing card pictures from TCGplayer is
normal for price apps (Collectr, TCGplayer's own app), but if Apple asks for proof of permission, the fallback is
to show your own photos / no pictures in the app. Keep One Piece art out of the app name, icon and screenshots.

## 8b. Fixing the app after it's out (since 30 Dec 2026)

Small fixes reach every iPhone without a new build or an Apple review. On your PC, on the newest `ios-app`:

```
cd market-app
npm run update-app -- "Fixed the blank trade page"
```

It checks the branch, builds the app with eas.json's settings, checks them, and sends it. People get it the second time they
open the app. It only reaches builds made **after** 30 Dec 2026, so build 1.0.0 again before you submit it.

- **Fine to send:** bug fixes, wording, layout, prices.
- **Needs a new build and review:** new features, a new package with its own phone code, or any change to `app.json`.
  Raise `"version"` in `app.json` for those: an update only goes to builds with the same version number.
- **Undo a bad one:** `npx eas-cli update:rollback`

## 9. Google Play (later, US$25 once)

Same code: `npx eas-cli build --platform android --profile production`.

1. play.google.com/console → personal account → US$25 → identity check.
2. A new personal account must run a **closed test with at least 12 testers for 14 days in a row** before going
   public: start it as soon as the first Android build exists.
3. RevenueCat → add a Play Store app (`au.onemate.app`, a Google service account, its steps) → same products,
   entitlement `pro` and offering → its public key (`goog_`): add `"EXPO_PUBLIC_RC_ANDROID_KEY": "goog_…"` to build.base.env in `eas.json` (EAS refuses an empty value).
4. Play Console → Monetize → Subscriptions: `onemate_pro_1m` A$4.99 and `onemate_pro_1y` A$39.99.

## What's where (for Claude)

- `src/camera.native.jsx` / `src/camera.jsx`: the app's camera + text reader (`expo-camera`, `expo-text-extractor`);
  app/scan.jsx uses them when `appCamera`.
- `src/device.native.js` / `src/device.js`: clipboard, share sheet, files, poster picture, haptics.
- `src/push.native.js`: Expo push token saved as `{ endpoint: 'expo:<token>', expo }`; `push_alerts.send()` sends
  those through `send_expo`.
- `src/iap.native.js` / `src/iap.js`: RevenueCat; app/pro.jsx shows `AppBuy` when `iapApp`.
- `supabase/functions/iap-check`: Edge Function the app calls after a purchase/restore; `iap_sync.py` keeps the rows
  current. Logic kept in step in both (`memberFromRC` / `member_from_rc`).
- `supabase/2026-12-08-app-store.sql`: members.source allows 'apple' / 'google'; gift Pro never overrides them.
- Identity: bundle ID / package `au.onemate.app`, scheme `onemate`, slug `onemate`.
