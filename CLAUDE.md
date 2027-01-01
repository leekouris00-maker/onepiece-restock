# OneMate: notes for any Claude session working in this repository

Several chats work on this repository at the same time. These few rules keep them from undoing each other's work.

## Putting the website live

- Never copy a build onto `gh-pages` by hand. Use `market-app/publish-web.sh` (or `cloudflare/deploy.sh` once
  onemate.au is on Cloudflare). It refuses to publish code that isn't on `master`, or that doesn't contain the code
  the live site was last built from, and it never force-pushes. On 31 Dec 2026 two chats published from different
  branches within minutes; the second would have wiped the first off the live site.
- Order: work on a branch named `upgrade/<topic>` or `fix/<topic>`, merge into the newest `master`, push `master`,
  then `cd market-app && sh build-web.sh && sh publish-web.sh "what changed"`.
- If the script refuses, fix the cause (usually: merge the other chat's work into `master` first). Don't go around it.
- `master` is the source, `gh-pages` is the built website, `ios-app` is the iPhone app. None of them follows another
  automatically.

## Before saying a change is done

- Python: `python3 -m unittest discover -s tests` from the repository root.
- App rules without a browser: `cd market-app && node --no-warnings --import ./tests-web/unit/register.mjs --test tests-web/unit/*.test.mjs`
- The built website in a browser: `market-app/tests-web/README.md` lists each check and what it needs.
- Changes that could affect loading: run `tests-web/load_time.py` on the build before and after.

## Writing

Comments, commit messages and reports in this repository are written in plain words, say why a thing is the way it
is, and carry the date. Keep to that.
