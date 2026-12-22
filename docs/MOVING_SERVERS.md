# Moving the demo to a new server

Done once, on 22 Dec 2026: from `pastasmp` to `eape` (78.18.47.127). The old server's stack is down,
with its volumes kept as a fallback; the steps below are what was followed.

Everything needed to build and run the site is in git: `Dockerfile`, `compose.prod.yml`,
`scripts/demo-deploy.sh`, `scripts/ops/` (nightly backup and monitor) and `.env.production.example`.
What is **not** in git, and has to be carried over by hand:

| What | Where on the old server | Why it isn't in git |
|---|---|---|
| `.env.production` | `/srv/demo/.env.production` | Secrets: API keys, site password, `NEXTAUTH_SECRET`, `CREDENTIALS_ENCRYPTION_KEY`. The repo is public. |
| The database | Docker volume `ai-workforce-demo_postgres` | Live data: agents and their upgrades, runs, patients, notes. |
| Nightly backups | Docker volume `ai-workforce-demo_backups` | Seven days of `pg_dump` files. |
| Redis | Docker volume `ai-workforce-demo_redis` | This month's voice-usage counts and cached greeting audio. Optional: losing it resets the counts and re-voices the greetings once. |

A copy of all four was taken on 21 Dec 2026 to the maintainer's computer, outside the repo
(`~/Documents/ai-workforce-server-backup-2026-12-21/`). Take a fresh one right before moving, so
nothing done since is lost (commands below).

**Keep `CREDENTIALS_ENCRYPTION_KEY` exactly as it is.** Connection passwords and tokens in the
database are encrypted with it; a new key means reconnecting every integration.

## What the new server needs

- Docker with the compose plugin.
- **nginx-proxy + acme-companion** on an external Docker network called `rproxy` (the site has no
  host ports; the proxy routes `khkewhglkw.site` to the `web` container by its `VIRTUAL_HOST`, and
  acme-companion gets the certificate from `LETSENCRYPT_HOST`). If the new server uses a different
  proxy (Caddy, Traefik, plain nginx), point it at the `web` container's port 3000 and remove the
  `rproxy` network from `compose.prod.yml`.
- The domain's DNS (`khkewhglkw.site` and `www.`) pointed at the new server. Switch it last.
- At least 20 GB free where Docker keeps images, for builds and their cache; the data itself is
  under 20 MB. **Docker 29+ keeps images in containerd** (`/var/lib/containerd` by default), not in
  Docker's own data-root: if `/var` is a small partition, move containerd's `root` too, or the first
  build fails with "no space left on device" (22 Dec 2026, on a 5 GB `/var`).

Nothing else on the old server belongs to this project: `landing` (playfernwick.com), the
minecraft/wiki/docs/changelogs containers and `/srv/rproxy` are other people's.
`/srv/demo/compose.proxy-draft.yml` is an old draft for another site and isn't needed.

## Steps

On the **old** server, last thing before the move (stops changes, then dumps):

```bash
cd /srv/demo
docker compose -p ai-workforce-demo -f compose.prod.yml --env-file .env.production stop web worker
docker exec ai-workforce-demo-postgres-1 pg_dump -U postgres -d ai_workforce -Fc > /tmp/ai_workforce.dump
docker exec ai-workforce-demo-redis-1 redis-cli SAVE && docker cp ai-workforce-demo-redis-1:/data/dump.rdb /tmp/dump.rdb
```

Copy `/tmp/ai_workforce.dump`, `/tmp/dump.rdb` and `/srv/demo/.env.production` to the new server.

On the **new** server:

```bash
git clone git@github.com:skirmish-uk/ai-workforce-platform.git /srv/demo && cd /srv/demo
git checkout feat/agent-operating-system        # until PR #1 is merged
cp /path/to/.env.production . && chmod 600 .env.production
docker network create rproxy 2>/dev/null || true   # only if the proxy doesn't create it

dc() { docker compose -p ai-workforce-demo -f compose.prod.yml --env-file .env.production "$@"; }
dc up -d postgres redis                         # databases only, nothing seeds yet
docker cp /path/to/ai_workforce.dump ai-workforce-demo-postgres-1:/tmp/ai_workforce.dump
docker exec ai-workforce-demo-postgres-1 pg_restore -U postgres -d ai_workforce --clean --if-exists --no-owner /tmp/ai_workforce.dump

# Optional: voice-usage counts and cached greetings
dc stop redis && docker cp /path/to/dump.rdb ai-workforce-demo-redis-1:/data/dump.rdb && dc start redis

scripts/demo-deploy.sh up                       # builds, applies the schema (no data loss), starts everything
curl -u demo:<site password> https://khkewhglkw.site/api/health   # after DNS points here
```

Then check: sign in, open an agent, start a voice call with Ava, and run
`scripts/demo-deploy.sh backup-now` and `restore-test` so the nightly backups work on the new box.
Once it all works, stop the old stack (`scripts/demo-deploy.sh down` on the old server).

## Outside services that don't care where the server is

Anthropic, OpenAI, Cartesia (including any cloned voices) and Deepgram/Speechmatics are reached
with the keys in `.env.production`; nothing is tied to the old server's address. If Google or
Microsoft sign-in is ever set up, their redirect URIs use the domain, not the server, so they keep
working after the DNS switch.
