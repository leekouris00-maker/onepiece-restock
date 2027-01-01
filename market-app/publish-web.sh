#!/bin/sh
# Puts the built website (./web-dist) live on onemate.au, and refuses when that would undo someone else's work (1 Jan 2027).
#
#   sh build-web.sh && sh publish-web.sh "what changed, in a few words"
#   sh publish-web.sh --check        only say whether publishing is safe right now
#
# Why: on 31 Dec 2026 two chats updated the site in the same hour from different branches. Whichever published second
# would have wiped the other's update off the live site without a word. Three rules stop that:
#   1. What you publish must already be on master (so master and the live site can't drift apart).
#   2. What you publish must contain the code the live site was last published from. Every publish records it in its
#      message, "(master 1a2b3c4d)". If your code doesn't contain that commit, merge master first.
#   3. The push is a plain one, never forced: if someone else published while you were building, it is refused.
#      Build again from the newest master and publish again.
# Nothing here can be skipped with a flag on purpose. If a rule is wrong for the day, fix the cause or publish by hand.
#
# For a Cloudflare-hosted site (cloudflare/README.md) rules 1 and 2 still apply: run --check before `wrangler deploy`.
set -e
cd "$(dirname "$0")"
say() { printf '%s\n' "$*"; }
stop() { say "NOT PUBLISHED: $*" >&2; exit 1; }

REMOTE="${PUBLISH_REMOTE:-origin}"
MODE=publish; [ "$1" = "--check" ] && { MODE=check; shift; }
WHAT="$1"
[ "$MODE" = check ] || [ -n "$WHAT" ] || stop "say what changed: sh publish-web.sh \"what changed\""

git fetch -q "$REMOTE" "+refs/heads/master:refs/remotes/$REMOTE/master" "+refs/heads/gh-pages:refs/remotes/$REMOTE/gh-pages" \
  || stop "couldn't reach GitHub to see what is live"
HEAD_AT=$(git rev-parse HEAD)
MASTER_AT=$(git rev-parse "refs/remotes/$REMOTE/master")
LIVE_AT=$(git rev-parse "refs/remotes/$REMOTE/gh-pages")

# has(a, b): is commit a part of b's history? 0 yes, 1 no, 2 can't tell (b's history is cut short in this copy of the repo)
has() {
  git cat-file -e "$1^{commit}" 2>/dev/null || git fetch -q "$REMOTE" "$1" 2>/dev/null || return 2
  if git merge-base --is-ancestor "$1" "$2" 2>/dev/null; then return 0; fi
  CUTS=$(git rev-parse --git-path shallow)
  if [ -s "$CUTS" ]; then
    for c in $(cat "$CUTS"); do git merge-base --is-ancestor "$c" "$2" 2>/dev/null && return 2; done
  fi
  return 1
}

# 1. on master
if [ -n "$(git status --porcelain -- . ':!web-dist')" ]; then stop "there are changes in market-app that aren't committed. Commit them, merge to master, push, build again."; fi
set +e; has "$HEAD_AT" "$MASTER_AT"; R=$?; set -e
[ $R = 2 ] && stop "this copy of the repo has only part of the history, so it can't tell what master contains. Run: git fetch --unshallow $REMOTE master"
[ $R = 0 ] || stop "this code isn't on master yet ($(git log -1 --format='%h %s' | cut -c1-70)). Merge it into master and push first, then build and publish from master."

# 2. contains what is live
LIVE_MSG=$(git log -1 --format=%s "$LIVE_AT")
LIVE_FROM=$(printf '%s' "$LIVE_MSG" | sed -n 's/.*(master \([0-9a-f]\{7,40\}\)).*/\1/p')
if [ -z "$LIVE_FROM" ]; then
  stop "the live site's last update doesn't say which code it was built from (\"$LIVE_MSG\"). Check by hand that nothing is lost, then publish by hand once."
fi
FULL=$(git rev-parse -q --verify "$LIVE_FROM^{commit}" 2>/dev/null || true)
if [ -z "$FULL" ]; then
  # not in this copy: it may be on a branch nobody merged. Look for it among the remote's branches.
  FULL=$(git ls-remote "$REMOTE" | cut -f1 | grep "^$LIVE_FROM" | head -1)
  [ -n "$FULL" ] && git fetch -q "$REMOTE" "$FULL" 2>/dev/null || true
fi
[ -n "$FULL" ] || stop "the live site was built from commit $LIVE_FROM (\"$LIVE_MSG\"), which isn't in this copy of the repo. Run: git fetch --unshallow $REMOTE master   and try again. If it still isn't found, it was never pushed: ask whoever published it."
set +e; has "$FULL" "$HEAD_AT"; R=$?; set -e
[ $R = 2 ] && stop "this copy of the repo has only part of the history, so it can't tell whether your code contains what is live. Run: git fetch --unshallow $REMOTE master"
[ $R = 0 ] || stop "the live site has an update your code doesn't contain: \"$LIVE_MSG\". Publishing now would take it off the site. Merge that work into master first (commit $LIVE_FROM), then build and publish."

if [ "$MODE" = check ]; then say "Safe to publish: this code is on master and contains what is live (\"$LIVE_MSG\")."; exit 0; fi

[ -f web-dist/index.html ] || stop "no built site in web-dist. Run: sh build-web.sh"
SITE=$(mktemp -d)
trap 'git worktree remove --force "$SITE" >/dev/null 2>&1 || true' EXIT
git worktree add -q --detach "$SITE" "$LIVE_AT"
cp -a web-dist/. "$SITE"/                      # older builds' code files stay, so a phone still on the last version keeps working
git -C "$SITE" add -A
if git -C "$SITE" diff --cached --quiet; then say "Nothing to publish: the live site already matches this build."; exit 0; fi
git -C "$SITE" commit -q -m "Website: $WHAT (master $(git rev-parse --short=8 HEAD))"
git -C "$SITE" -c push.negotiate=true push -q "$REMOTE" HEAD:gh-pages \
  || stop "someone else published while you were building. Nothing was changed. Fetch master, merge, build and publish again."
say "Published: Website: $WHAT (master $(git rev-parse --short=8 HEAD))"
