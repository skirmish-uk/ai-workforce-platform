#!/usr/bin/env bash
# Production demo on a Docker host with nginx-proxy + acme-companion (docs/DEPLOY.md).
#   scripts/demo-deploy.sh up        build and (re)start everything
#   scripts/demo-deploy.sh logs      follow web + worker logs
#   scripts/demo-deploy.sh restart   recreate web + worker (picks up .env.production changes)
#   scripts/demo-deploy.sh ps|down|reset-demo|stage-repair
# Always passes .env.production for variable substitution, so ${DOMAIN} etc. never come from
# the development .env that sits next to it.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.production ] || { echo "Missing .env.production (copy .env.production.example)"; exit 1; }
# compose.local.yml (not in git) holds anything specific to one server, e.g. on a server whose own
# Caddy is the front door: services.web.ports ["127.0.0.1:3000:3000"] (docs/MOVING_SERVERS.md).
dc() { docker compose -p ai-workforce-demo -f compose.prod.yml $( [ -f compose.local.yml ] && echo "-f compose.local.yml" ) --env-file .env.production "$@"; }
case "${1:-up}" in
  # Each build leaves the previous image behind (~2 GB, untagged); 21 Dec they filled the disk and
  # stopped Postgres. After a build, remove ours (the image whose command starts apps/web), and
  # warn when the disk is getting full. Other people's images on the host are never touched.
  up)
    free=$(df -Pk / | awk 'NR==2 {print int($4/1048576)}')
    [ "$free" -lt 10 ] && echo "WARNING: only ${free} GB free on /. Builds need ~5 GB; see docs/DEPLOY.md (disk space)."
    dc up -d --build --remove-orphans && dc ps
    for id in $(docker images -f dangling=true -q); do
      docker inspect --format '{{json .Config.Cmd}}' "$id" 2>/dev/null | grep -q 'apps/web' && docker rmi "$id" >/dev/null 2>&1
    done
    true ;;
  logs) dc logs -f --tail=100 web worker ;;
  ps) dc ps ;;
  down) dc down ;;
  # Recreate (not `docker compose restart`, which keeps the old environment) so edits to
  # .env.production take effect.
  restart) dc up -d --no-build --no-deps --force-recreate web worker && dc ps ;;
  # Clear demo activity (keeps agents' tested upgrades): npm run demo:reset inside the stack.
  reset-demo) dc run --rm --no-deps setup sh -c "npx tsx scripts/reset-demo.ts ${2:-}" && dc restart worker ;;
  # Self-repair moment: Jordan's three flagged runs (DEMO.md). Run after reset-demo, 10+ min before.
  stage-repair) dc run --rm --no-deps setup sh -c "npx tsx scripts/stage-repair.ts" ;;
  # A believable morning's work for the showcase (four team cases). After stage-repair's fix is live.
  warm-demo) dc run --rm --no-deps setup sh -c "npx tsx scripts/warm-demo.ts" ;;
  # Every agent's test suite on the real model (dry runs), recorded as evaluations; extra args pass through.
  evaluate) shift; dc run --rm --no-deps setup sh -c "npx tsx scripts/evaluate-team.ts $*" ;;
  # Backups (scripts/ops/backup.sh): one now, restore the latest into a scratch database and check it, list, logs.
  backup-now) dc exec backup sh /ops/backup.sh once ;;
  restore-test) dc exec backup sh /ops/backup.sh restore-test ;;
  backups) dc exec backup sh -c 'ls -lh /backups' ;;
  backup-logs) dc logs --tail=50 backup monitor ;;
  *) echo "usage: $0 up|logs|ps|down|restart|reset-demo|stage-repair|warm-demo|evaluate|backup-now|restore-test|backups|backup-logs"; exit 1 ;;
esac
