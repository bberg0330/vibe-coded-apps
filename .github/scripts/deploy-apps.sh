#!/usr/bin/env bash
# Deploys to production by pushing main's files to an app's `production/<app>`
# branch, which is the branch its Vercel project deploys from.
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
  local other
  if [[ $1 == movie-night ]]; then
    printf '%s\n' . ':(exclude).github' ':(exclude).claude' ':(exclude).agents'
    for other in "${APPS[@]}"; do
      [[ $other == movie-night ]] || printf '%s\n' ":(exclude)$other"
    done
  else
    printf '%s\n' "$1"
  fi
  printf '%s\n' ':(exclude,glob)**/*.md' ':(exclude,glob)**/docs/**'
}

# "<state> <description>" that Vercel last reported for an app on a commit, or nothing.
vercel_status() {
  gh api "repos/$GITHUB_REPOSITORY/commits/$2/status?per_page=100" \
    --jq ".statuses[] | select(.context == \"Vercel – $1\") | \"\(.state) \(.description)\""
}

# The functions below are called where `set -e` has no effect, so each step that can fail says what then.

# 0 if an app is live as it is on the target, 1 if it isn't, 2 if GitHub couldn't say,
# 3 if that version is still being deployed.
is_live() {
  local app=$1 target=$2 live status paths
  live=$(git rev-parse -q --verify "refs/remotes/origin/production/$app") || return 1
  mapfile -t paths < <(paths_of "$app")
  git diff --quiet "$live" "$target" -- "${paths[@]}" || return 1
  status=$(vercel_status "$app" "$live") || return 2
  case $status in
    success*) return 0 ;;
    pending*) return 3 ;;
    *) return 1 ;;
  esac
}

# Prints the commit it pushed: a new one with the target's files, because Vercel
# skips a commit it has already seen on another branch, such as main. Its parents
# are the commit on main and the last deploy, so every deploy stays on the branch.
push_app() {
  local app=$1 target=$2 live commit
  live=$(git rev-parse -q --verify "refs/remotes/origin/production/$app") || live=''
  commit=$(git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
    commit-tree "$target^{tree}" -p "$target" ${live:+-p "$live"} -m "Deploy $app: $(git log -1 --format=%s "$target")") || return 1
  git push --quiet origin "$commit:refs/heads/production/$app" >&2 || return 1
  echo "$commit"
}

wait_for() {
  local app=$1 commit=$2 deadline=$3 status=''
  while true; do
    status=$(vercel_status "$app" "$commit") || status=''
    case $status in
      success*) echo "$app: live"; return 0 ;;
      failure* | error*) echo "::error::$app did not deploy: ${status#* }"; return 1 ;;
    esac
    ((SECONDS < deadline)) || break
    sleep "$POLL_SECONDS"
  done
  echo "::error::$app did not deploy: Vercel said nothing final in $WAIT_SECONDS seconds (last: ${status:-nothing})"
  return 1
}

main() {
  local wanted=${1:-changed} target app live failed=0 deadline
  local -A pushed=()
  case " ${APPS[*]} changed all " in
    *" $wanted "*) ;;
    *) echo "::error::Unknown app: $wanted"; return 2 ;;
  esac
  target=$(git rev-parse refs/remotes/origin/main)

  for app in "${APPS[@]}"; do
    if [[ $wanted == changed ]]; then
      live=0
      is_live "$app" "$target" || live=$?
      if ((live == 0)); then
        echo "$app: unchanged"
        continue
      elif ((live == 2)); then
        # Deploying anyway could use up the day's deployments on apps that haven't changed.
        echo "::error::$app was not checked: GitHub did not say whether its last deploy worked"
        failed=1
        continue
      elif ((live == 3)); then
        echo "$app: still deploying"
        pushed[$app]=$(git rev-parse "refs/remotes/origin/production/$app")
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

  # One deadline for all, so that every app is reported before the job's own time limit.
  deadline=$((SECONDS + WAIT_SECONDS))
  for app in "${!pushed[@]}"; do
    wait_for "$app" "${pushed[$app]}" "$deadline" || failed=1
  done
  return "$failed"
}

main "$@"
