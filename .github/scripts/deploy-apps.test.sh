#!/usr/bin/env bash
# Tests deploy-apps.sh against throwaway repos, with `gh` replaced by a fake that reads statuses from files.
set -euo pipefail

SCRIPT=$(cd "$(dirname "$0")" && pwd)/deploy-apps.sh
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
export GITHUB_REPOSITORY=me/apps WAIT_SECONDS=1 POLL_SECONDS=0.2 STATUSES=$WORK/statuses
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
mkdir "$WORK/bin"
cat >"$WORK/bin/gh" <<'GH'
#!/usr/bin/env bash
# gh api repos/me/apps/commits/<sha>/status?per_page=100 --jq '… "Vercel – <app>" …'
[[ -z ${GH_DOWN:-} ]] || exit 1
sha=${2#*/commits/}; sha=${sha%%/*}
app=${4#*Vercel – }; app=${app%%\"*}
if [[ -f $STATUSES/$app.$sha ]]; then cat "$STATUSES/$app.$sha"; else cat "$STATUSES/$app" 2>/dev/null || true; fi
GH
chmod +x "$WORK/bin/gh"
export PATH=$WORK/bin:$PATH

failures=0
check() { # <what> <expected> <actual>
  if [[ $2 == "$3" ]]; then echo "ok    $1"; else echo "FAIL  $1: expected '$2', got '$3'"; failures=1; fi
}

# A repo with every app live on its first commit.
fresh() {
  rm -rf "$WORK/origin" "$WORK/repo" "$STATUSES"
  mkdir "$STATUSES"
  git init -q --bare -b main "$WORK/origin"
  git clone -q "$WORK/origin" "$WORK/repo" 2>/dev/null
  cd "$WORK/repo"
  git checkout -q -B main
  mkdir -p src riseset/src riseset/docs woodshed/src
  touch src/a riseset/src/a riseset/docs/a woodshed/src/a
  commit
  for app in movie-night riseset woodshed; do
    git push -q origin "main:production/$app"
    echo 'success Deployment has completed' >"$STATUSES/$app"
  done
  git fetch -q
  first=$(git rev-parse HEAD)
}
commit() { git add -A; git commit -q --allow-empty -m change; git push -q origin main; git fetch -q; }
run() { code=0; output=$("$SCRIPT" "$@" 2>&1) || code=$?; git fetch -q; }
# Which apps' branches moved off the first commit.
moved() {
  local app out=''
  for app in movie-night riseset woodshed; do
    [[ $(git rev-parse "origin/production/$app") == "$first" ]] || out+="$app "
  done
  echo "${out% }"
}

fresh; echo 1 >woodshed/src/a; commit; run changed
check 'a change in one app deploys only it' woodshed "$(moved)"
check 'and passes' 0 "$code"
check 'with the files on main' '' "$(git diff origin/main origin/production/woodshed)"
check 'in a commit Vercel has not seen' 1 "$([[ $(git rev-parse origin/main) != "$(git rev-parse origin/production/woodshed)" ]] && echo 1)"

fresh; echo 1 >src/a; commit; run changed
check 'a change at the root deploys only Movie Night' movie-night "$(moved)"

fresh; echo 1 >README.md; echo 1 >riseset/CLAUDE.md; echo 1 >riseset/docs/a; mkdir -p docs .github; echo 1 >docs/a; echo 1 >.github/a; commit; run changed
check 'docs and workflows deploy nothing' '' "$(moved)"
check 'and pass' 0 "$code"

fresh; echo 1 >riseset/src/a; commit; echo 1 >README.md; commit; run changed
check 'a change skipped by an earlier run still deploys' riseset "$(moved)"

fresh; echo 'failure Deployment rate limited' >"$STATUSES/riseset"; echo 1 >riseset/src/a; commit; run changed
check 'a failed deploy fails the run' 1 "$code"
check 'and says why' 1 "$(grep -c 'riseset did not deploy: Deployment rate limited' <<<"$output")"
echo 'success Deployment has completed' >"$STATUSES/riseset"
failed_at=$(git rev-parse origin/production/riseset)
echo 'failure Deployment rate limited' >"$STATUSES/riseset.$failed_at"
run changed
check 'and is tried again, even with nothing new on main' 1 "$([[ $(git rev-parse origin/production/riseset) != "$failed_at" ]] && echo 1)"
check 'with the same files' '' "$(git diff origin/main origin/production/riseset)"
check 'and then passes' 0 "$code"
run changed
check 'and is then left alone' 1 "$(grep -c 'riseset: unchanged' <<<"$output")"
echo 1 >woodshed/src/a; echo 2 >riseset/src/a; commit; run changed
check 'the next change still deploys after that' '' "$(git diff origin/main origin/production/riseset)"

fresh; rm "$STATUSES/woodshed"; echo 1 >woodshed/src/a; commit; run changed
check 'no word from Vercel fails the run' 1 "$code"

fresh; run woodshed
check 'one app can be deployed unchanged' woodshed "$(moved)"
fresh; run all
check 'so can all of them' 'movie-night riseset woodshed' "$(moved)"

fresh; git push -q origin :production/riseset; git fetch -q --prune; run changed
check 'a missing production branch is made' '' "$(git diff origin/main origin/production/riseset)"
check 'without deploying the others' riseset "$(moved)"

fresh; echo 1 >riseset/src/a; commit
printf '#!/bin/sh\nexit 1\n' >"$WORK/origin/hooks/pre-receive"; chmod +x "$WORK/origin/hooks/pre-receive"; run changed
check 'a push that is refused fails the run' 1 "$code"
check 'and says so at once' 1 "$(grep -c 'riseset did not deploy: its production branch could not be pushed' <<<"$output")"

fresh; echo 1 >riseset/src/a; commit
printf '#!/bin/sh\n[ "$5" = commit-tree ] && exit 1\nexec %s "$@"\n' "$(command -v git)" >"$WORK/bin/git"; chmod +x "$WORK/bin/git"; hash -r; run changed
rm "$WORK/bin/git"; hash -r; git fetch -q --prune
check 'a commit that cannot be made fails the run' 1 "$code"
check 'and leaves the production branch alone' "$first" "$(git rev-parse origin/production/riseset)"

fresh; echo 'pending Vercel is deploying your app' >"$STATUSES/riseset"; run changed
check 'an app still deploying is waited for' 1 "$code"
check 'and not deployed twice' '' "$(moved)"

fresh; echo 1 >riseset/src/a; commit; run changed; one=$(git rev-parse origin/production/riseset); echo 2 >riseset/src/a; commit; run changed
check 'earlier deploys stay on the branch' 0 "$(git merge-base --is-ancestor "$one" origin/production/riseset; echo $?)"

fresh; export GH_DOWN=1; run changed; unset GH_DOWN
check 'GitHub failing to answer fails the run' 1 "$code"
check 'and deploys nothing' '' "$(moved)"

fresh; run nonsense
check 'an unknown app is refused' 2 "$code"

exit "$failures"
