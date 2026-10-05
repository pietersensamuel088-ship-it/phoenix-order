#!/usr/bin/env bash
# Redeploy the production stack from the `production` branch.
# Run by .github/workflows/deploy.yml on the self-hosted runner; can also be run by hand on the server.
set -euo pipefail

DEPLOY_PATH="${DEPLOY_PATH:-/opt/phoenix-order}"
BRANCH="${DEPLOY_BRANCH:-production}"

cd "$DEPLOY_PATH"
[ -f .env ] || { echo "::error::$DEPLOY_PATH/.env is missing; copy .env.example and fill in the secrets first."; exit 1; }

echo "Updating $DEPLOY_PATH to origin/$BRANCH"
git fetch --prune origin "$BRANCH"
previous="$(git rev-parse --short HEAD)"
# Tracked files are reset to the branch; untracked files such as .env are left alone.
git reset --hard "origin/$BRANCH"
echo "Deploying $(git rev-parse --short HEAD) (was $previous)"

# Rebuild and restart the app. The Cloudflare tunnel is deliberately left out: it has nothing to
# rebuild, and recreating it (e.g. when CLOUDFLARE_TUNNEL_TOKEN is not in .env but was exported in a
# shell when it was started by hand) brings it back without a token and takes the public site down.
APP_SERVICES=(db redis api bot web backups)
# Build tray exe on deploy (soft fail; exe missing is non-fatal for api)
docker compose up -d --build tray-build || echo "::warning::Tray exe build failed; api still serves previous exe. See: docker compose logs tray-build"
docker compose up -d --build --remove-orphans "${APP_SERVICES[@]}"
# Start the tunnel only if it is not running; never replace a running one.
docker compose up -d --no-recreate cloudflared

# The API runs the database migrations on start, so wait for it to answer before calling this a success.
port="$(grep -E '^WEB_PORT=' .env | tail -1 | cut -d= -f2- | tr -d '"'"'"' ')"
url="http://localhost:${port:-8080}/api/health"
echo "Waiting for $url"
for attempt in $(seq 1 30); do
  if curl -fsS "$url" >/dev/null 2>&1; then
    break
  fi
  if [ "$attempt" = 30 ]; then
    echo "::error::The API did not become healthy."
    docker compose logs --tail 80 api
    exit 1
  fi
  sleep 3
done

if [ -z "$(docker compose ps --status running --quiet bot)" ]; then
  echo "::error::The bot container is not running."
  docker compose logs --tail 80 bot
  exit 1
fi

# Check the public site through Cloudflare too, so a dead tunnel fails the deploy instead of passing it.
public="$(grep -E '^PUBLIC_APP_URL=' .env | tail -1 | cut -d= -f2- | tr -d '"'"'"' ' | sed 's:/*$::')"
if [[ "$public" == https://* ]]; then
  echo "Checking the public site: $public/api/health"
  for attempt in $(seq 1 10); do
    if curl -fsS --max-time 10 "$public/api/health" >/dev/null 2>&1; then
      break
    fi
    if [ "$attempt" = 10 ]; then
      echo "::error::The public site is not reachable through Cloudflare (the tunnel may be down)."
      docker compose ps cloudflared
      docker compose logs --tail 30 cloudflared
      echo "::error::If the logs mention a missing or invalid token, put CLOUDFLARE_TUNNEL_TOKEN in $DEPLOY_PATH/.env and run: docker compose up -d --force-recreate cloudflared"
      exit 1
    fi
    sleep 3
  done
else
  echo "PUBLIC_APP_URL is not an https URL in .env; skipping the public site check."
fi

docker image prune -f >/dev/null
echo "Deployed $(git rev-parse --short HEAD): API healthy, bot running, public site reachable."
