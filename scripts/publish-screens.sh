#!/usr/bin/env bash
# Commits one run's screenshots to the screenshots branch, under pr-<number>/<sha>/, so the
# ReviewLane PR comment can show them. Runs in its own job, which never runs PR code.
# Usage: publish-screens.sh <downloaded evidence dir> <branch>   (needs GH_TOKEN and GITHUB_REPOSITORY)
set -euo pipefail
src=$1; branch=${2:-reviewlane-screens}
PR=$(sed -n 's/^PR=\([0-9]\+\)$/\1/p' "$src/publish.env"); SHA=$(sed -n 's/^SHA=\([0-9a-f]\{40\}\)$/\1/p' "$src/publish.env")
[ -n "$PR" ] && [ -n "$SHA" ] || { echo "No PR number or commit in publish.env"; exit 1; }
work=$(mktemp -d); cd "$work"; git init -q
git config user.name 'github-actions[bot]'; git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
auth="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)"
url="${GITHUB_SERVER_URL:-https://github.com}/$GITHUB_REPOSITORY.git"
for try in 1 2 3 4 5; do
  if git -c http.extraheader="$auth" fetch -q --depth 1 "$url" "$branch" 2>/dev/null; then git checkout -q -B "$branch" FETCH_HEAD
  else git checkout -q --orphan "$branch"; git rm -rqf . 2>/dev/null || true; fi
  mkdir -p "pr-$PR/$SHA"; find "$src" -maxdepth 1 -name '*.png' -exec cp {} "pr-$PR/$SHA/" \;
  git add -A; git diff --cached --quiet && { echo "Screenshots already published"; exit 0; }
  git commit -qm "ReviewLane screenshots for PR #$PR at ${SHA:0:7}"
  # Several PRs publish at once; on a race, start again from the branch's new tip.
  git -c http.extraheader="$auth" push -q "$url" "HEAD:$branch" && { echo "Published to $branch/pr-$PR/$SHA"; exit 0; }
  sleep $((try * 3))
done
echo "Could not publish the screenshots"; exit 1
