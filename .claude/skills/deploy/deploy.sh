#!/usr/bin/env bash
# Deploys the latest main. Exits 1 if nothing was deployed, 2 if the new version didn't start.
set -uo pipefail

stop() { echo "Not deployed: $*" >&2; exit 1; }

# A function, so bash has read all of it before the pull can change this file.
main() {
  local root old common
  common=$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --path-format=absolute --git-common-dir) || stop "can't find the repo."
  root=$(dirname "$common")
  cd "$root" || stop "can't open $root."
  exec 9>"$common/deploy.lock"
  flock -n 9 || stop "another deploy is running."

  [ "$(git branch --show-current)" = main ] || stop "$root is not on main."
  git fetch origin main || stop "git fetch failed."
  git merge-base --is-ancestor HEAD FETCH_HEAD || stop "local main has commits that aren't pushed."

  # Left stashed: putting them back could conflict. This skill stays, or it could stash itself.
  local paths=(. ':(exclude).claude/skills/deploy') dirty
  dirty=$(git status --porcelain -- "${paths[@]}") || stop "git status failed."
  if [ -n "$dirty" ]; then
    git stash push -q -u -m "Before deploy $(date '+%F %T')" -- "${paths[@]}" || stop "couldn't stash the uncommitted changes."
    echo "Stashed uncommitted changes. To get them back: git -C $root stash apply --index $(git rev-parse stash@{0})"
    echo "$dirty"
    [ -z "$(git status --porcelain -- "${paths[@]}")" ] || stop "there are still uncommitted changes after stashing."
  fi
  git merge --ff-only FETCH_HEAD || stop "couldn't update main."

  # Kept under a tag, so there is something to go back to.
  old=$(docker compose ps -q game) || stop "can't reach Docker."
  if [ -n "$old" ]; then
    docker tag "$(docker inspect -f '{{.Image}}' "$old")" games-game:previous || stop "couldn't keep the old image."
    local from
    from=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$old")
    [ "$from" = "$root" ] || echo "Warning: the live version came from $from. Anything in it that isn't on main goes offline." >&2
  fi

  # Built while the old server keeps running, so players are only cut off for the swap.
  docker compose build game || stop "the build failed."
  if ! docker compose up -d --no-build --wait --wait-timeout 90 game; then
    docker compose logs --tail 50 game
    [ -n "$old" ] || { echo "The new version didn't start, and there was no previous one." >&2; exit 2; }
    echo "The new version didn't start. Going back to the previous one." >&2
    if docker tag games-game:previous games-game:latest && docker compose up -d --no-build --wait --wait-timeout 90 game; then
      echo "The previous version is back." >&2
    else
      echo "The previous version didn't start either: THE SERVER IS DOWN." >&2
    fi
    exit 2
  fi

  echo "Live: $(git log -1 --format='%h %s')"
  curl -fsS -o /dev/null --retry 3 --retry-all-errors --max-time 10 https://games.lukebouch.com/ ||
    echo "Warning: the container is healthy, but https://games.lukebouch.com isn't answering." >&2
  exit 0
}
main "$@"
