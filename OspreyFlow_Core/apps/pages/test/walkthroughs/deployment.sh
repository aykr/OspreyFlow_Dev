#!/usr/bin/env bash
# The pack walkthroughs' deployment (owner ruling R200, 9 December 2026), for CI's `pack-walkthroughs` job:
#   deployment.sh up     install a fresh local-lite deployment by the operator's own command, built from this checkout, with the
#                        demo accounts and the three demo packs (`install.yaml`); then hand the walkthroughs the demo analyst's
#                        sign-in (the password masked in the log)
#   deployment.sh down   remove it, its data volumes and its folder
# The deployment is installed by name (`--name`), under a home folder of its own (OSPREY_WALK_HOME, in the run's temporary space),
# so it never touches the checkout's `osprey.yaml` or the runner user's own deployments, and every run starts from nothing. Docker's
# own settings stay the runner user's (DOCKER_CONFIG). Needs OSPREY_WALK_NAME, OSPREY_WALK_ORIGIN and OSPREY_WALK_HOME.
set -euo pipefail

name="${OSPREY_WALK_NAME:?}"
origin="${OSPREY_WALK_ORIGIN:?}"
walk_home="${OSPREY_WALK_HOME:?}"
core="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"

export DOCKER_CONFIG="${DOCKER_CONFIG:-$HOME/.docker}"
export HOME="$walk_home"
mkdir -p "$HOME"
cd "$core"

ospreyflow() { PYTHONPATH=cli "$core/.venv/bin/python" -m ospreyflow.main "$@"; }

case "${1:-}" in
up)
  ospreyflow install --mode lite --name "$name" --address "$origin" --build \
    --config apps/pages/test/walkthroughs/install.yaml
  env_file="$HOME/.ospreyflow/deployments/$name/deployment.env"
  password="$(grep -m1 '^OSPREY_DEMO_ANALYST_PASSWORD=' "$env_file" | cut -d= -f2-)"
  if [ -z "$password" ]; then
    echo "No demo analyst password in $env_file: the install made no demo accounts" >&2
    exit 1
  fi
  if [ -n "${GITHUB_ENV:-}" ]; then
    echo "::add-mask::$password"
    { echo "OSPREY_WALK_USER=osprey-demo-analyst"; echo "OSPREY_WALK_PASSWORD=$password"; } >> "$GITHUB_ENV"
  fi
  ;;
down)
  ospreyflow uninstall --name "$name" --yes || true
  rm -rf "$walk_home" || true
  ;;
*)
  echo "usage: deployment.sh up|down" >&2
  exit 2
  ;;
esac
