# Moving onemate.au from GitHub Pages to Cloudflare Workers

Why: shared card links get their own name and price, card pages stop answering "404 not found" to Google, and the
site gets security headers. The app itself doesn't change. Free plan.

1. `cd market-app && sh build-web.sh && cd ../cloudflare`
2. `cp _headers robots.txt ../market-app/web-dist/ && rm -f ../market-app/web-dist/CNAME`
3. `npx wrangler login` (once), then `npx wrangler deploy`. It answers with an address ending in `workers.dev`.
4. Open that address: Home, a card page, the scanner, Privacy, sign in.
5. Only when that all works: Cloudflare > Workers > onemate > Settings > Domains & Routes > add `onemate.au` and
   `www.onemate.au`. Cloudflare replaces the four GitHub records itself. To go back: remove the domain there and put
   the records back (four A records 185.199.108-111.153 on @, CNAME www > leekouris00-maker.github.io, DNS only).

After the move, a website update is steps 1 to 3 instead of a push to gh-pages.
`data_publish.py` makes the card names (`data/names/*.json`) and the sitemap this uses, after each price update.
