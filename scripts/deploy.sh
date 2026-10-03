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

docker compose up -d --build --remove-orphans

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

docker image prune -f >/dev/null
echo "Deployed $(git rev-parse --short HEAD): API healthy, bot running."
