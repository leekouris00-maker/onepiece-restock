#!/bin/sh
# One website update once onemate.au is on Cloudflare (1 Jan 2027). From anywhere:
#   sh cloudflare/deploy.sh "what changed, in a few words"
#   sh cloudflare/deploy.sh --dry "…"     build and check everything, send nothing
# 1. builds the site; 2. refuses if the code isn't on master or doesn't contain what is live (market-app/publish-web.sh);
# 3. records the update on gh-pages, as before, which also keeps GitHub's copy ready to go back to; 4. sends it to Cloudflare.
# Needs `npx wrangler login` once on this computer.
set -e
cd "$(dirname "$0")/../market-app"
DRY=; [ "$1" = "--dry" ] && { DRY=1; shift; }
[ -n "$1" ] || { echo "say what changed: sh cloudflare/deploy.sh \"what changed\"" >&2; exit 1; }
sh publish-web.sh --check
sh build-web.sh
[ -n "$DRY" ] || sh publish-web.sh "$1"
cp ../cloudflare/_headers ../cloudflare/robots.txt web-dist/
rm -f web-dist/CNAME                            # GitHub's own file; Cloudflare would serve it as a page
cd ../cloudflare
if [ -n "$DRY" ]; then npx --yes wrangler deploy --dry-run; else npx --yes wrangler deploy; fi
