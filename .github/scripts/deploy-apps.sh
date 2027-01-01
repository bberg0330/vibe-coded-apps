#!/usr/bin/env bash
# Deploys to production by moving each app's `production/<app>` branch, which is
# the branch its Vercel project tracks, up to main.
#
#   deploy-apps.sh changed   apps whose files differ from what is live, or whose last deploy failed
#   deploy-apps.sh all       every app, changed or not
#   deploy-apps.sh <app>     one app, changed or not
#
# Needs: a full checkout, GH_TOKEN and GITHUB_REPOSITORY. Fails if a deploy does.
set -euo pipefail

APPS=(movie-night riseset woodshed)
WAIT_SECONDS=${WAIT_SECONDS:-600}
POLL_SECONDS=${POLL_SECONDS:-10}

# The files an app is built from. Movie Night is the repo root, so it is everything that isn't another app's.
paths_of() {
  case $1 in
    movie-night) printf '%s\n' . ':(exclude)riseset' ':(exclude)woodshed' ':(exclude).github' ':(exclude).claude' ':(exclude).agents' ;;
    *) printf '%s\n' "$1" ;;
  esac
  printf '%s\n' ':(exclude,glob)**/*.md' ':(exclude,glob)**/docs/**'
}

# "<state> <description>" that Vercel last reported for an app on a commit, or nothing.
vercel_status() {
  gh api "repos/$GITHUB_REPOSITORY/commits/$2/status?per_page=100" \
    --jq ".statuses[] | select(.context == \"Vercel – $1\") | \"\(.state) \(.description)\""
}

is_live() {
  local app=$1 target=$2 live status paths
  live=$(git rev-parse -q --verify "refs/remotes/origin/production/$app") || return 1
  mapfile -t paths < <(paths_of "$app")
  git diff --quiet "$live" "$target" -- "${paths[@]}" || return 1
  status=$(vercel_status "$app" "$live")
  [[ $status == success* ]]
}

# Prints the commit it pushed.
push_app() {
  local app=$1 commit=$2 live
  live=$(git rev-parse -q --verify "refs/remotes/origin/production/$app") || live=''
  # Vercel deploys on a push, so deploying the same commit again takes a new, empty one.
  if [[ $live == "$commit" ]]; then
    commit=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
      commit-tree "$commit^{tree}" -p "$commit" -m "Deploy $app again")
  fi
  # Forced, because that empty commit isn't on main.
  git push --quiet --force origin "$commit:refs/heads/production/$app" >&2
  echo "$commit"
}

wait_for() {
  local app=$1 commit=$2 status='' deadline=$((SECONDS + WAIT_SECONDS))
  while ((SECONDS < deadline)); do
    status=$(vercel_status "$app" "$commit") || status=''
    case $status in
      success*) echo "$app: live"; return 0 ;;
      failure* | error*) echo "::error::$app did not deploy: ${status#* }"; return 1 ;;
    esac
    sleep "$POLL_SECONDS"
  done
  echo "::error::$app did not deploy: Vercel said nothing final in $WAIT_SECONDS seconds (last: ${status:-nothing})"
  return 1
}

main() {
  local wanted=${1:-changed} target app failed=0
  local -A pushed=()
  case " ${APPS[*]} changed all " in
    *" $wanted "*) ;;
    *) echo "::error::Unknown app: $wanted"; return 2 ;;
  esac
  target=$(git rev-parse refs/remotes/origin/main)

  for app in "${APPS[@]}"; do
    if [[ $wanted == changed ]]; then
      if is_live "$app" "$target"; then
        echo "$app: unchanged"
        continue
      fi
    elif [[ $wanted != all && $wanted != "$app" ]]; then
      continue
    fi
    echo "$app: deploying"
    if ! pushed[$app]=$(push_app "$app" "$target"); then
      echo "::error::$app did not deploy: its production branch could not be pushed"
      unset "pushed[$app]"
      failed=1
    fi
  done

  for app in "${!pushed[@]}"; do
    wait_for "$app" "${pushed[$app]}" || failed=1
  done
  return "$failed"
}

main "$@"
