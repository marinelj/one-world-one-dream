#!/usr/bin/env bash
# A small local Supabase (Postgres + Auth + REST + Storage) in Docker, for tests only.
# Use it where the Supabase CLI cannot run (for example a cloud container).
# On a normal computer, `npx supabase start` is the usual way.
#
#   bash web/tests/local-supabase/start.sh      # then: source /tmp/onedream-local.env
#   bash web/tests/local-supabase/start.sh stop
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
JWT_SECRET=super-secret-jwt-token-with-at-least-32-characters-long
PG_IMAGE=supabase/postgres:17.12.0.006
AUTH_IMAGE=supabase/gotrue:v2.199.0
REST_IMAGE=postgrest/postgrest:v13.0.4
STORAGE_IMAGE=supabase/storage-api:v1.98.7

if [ "${1:-}" = "stop" ]; then
  docker rm -f od-db od-auth od-rest od-storage >/dev/null 2>&1 || true
  pkill -f "$HERE/gateway.mjs" || true
  pkill -f "$HERE/fake-idp.mjs" || true
  exit 0
fi

docker info >/dev/null 2>&1 || { echo "Docker is not running (in a cloud container: nohup dockerd >/tmp/dockerd.log 2>&1 &)"; exit 1; }
docker network create od-net >/dev/null 2>&1 || true
docker rm -f od-db od-auth od-rest od-storage >/dev/null 2>&1 || true

docker run -d --name od-db --network od-net -p 54322:5432 -e POSTGRES_PASSWORD=postgres -e JWT_SECRET=$JWT_SECRET "$PG_IMAGE" >/dev/null
export PGPASSWORD=postgres
for i in $(seq 1 60); do psql -h 127.0.0.1 -p 54322 -U supabase_admin -d postgres -c 'select 1' >/dev/null 2>&1 && break; sleep 1; done
sleep 3
psql -h 127.0.0.1 -p 54322 -U supabase_admin -d postgres -q -c "alter user authenticator with password 'postgres'; alter user supabase_auth_admin with password 'postgres'; alter user postgres with password 'postgres'; alter user supabase_storage_admin with password 'postgres';"

# Behind a network that adds its own TLS certificate (a company proxy), Auth can't reach accounts.google.com to set up
# the Google button: give that certificate as EXTRA_CA=/path/to/ca.pem.
CA_ARGS=()
if [ -n "${EXTRA_CA:-}" ]; then CA_ARGS=(-v "$EXTRA_CA:/etc/ssl/extra-ca.pem:ro" -e SSL_CERT_FILE=/etc/ssl/extra-ca.pem); fi
docker run -d --name od-auth --network od-net -p 9999:9999 ${CA_ARGS[@]+"${CA_ARGS[@]}"} \
  -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL=http://127.0.0.1:54321/auth/v1 \
  -e GOTRUE_DB_DRIVER=postgres -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:postgres@od-db:5432/postgres" \
  -e GOTRUE_SITE_URL=http://localhost:3000 -e GOTRUE_URI_ALLOW_LIST="http://localhost:3000/**" \
  -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
  -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_SECRET=$JWT_SECRET \
  -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_SMTP_ADMIN_EMAIL=admin@example.com \
  -e GOTRUE_EXTERNAL_GOOGLE_ENABLED=true -e GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID=local-test-google -e GOTRUE_EXTERNAL_GOOGLE_SECRET=x \
  -e GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI=http://127.0.0.1:54321/auth/v1/callback \
  -e GOTRUE_EXTERNAL_APPLE_ENABLED=true -e GOTRUE_EXTERNAL_APPLE_CLIENT_ID=local.test.apple -e GOTRUE_EXTERNAL_APPLE_SECRET=x \
  -e GOTRUE_EXTERNAL_APPLE_REDIRECT_URI=http://127.0.0.1:54321/auth/v1/callback \
  -e GOTRUE_EXTERNAL_KEYCLOAK_ENABLED=true -e GOTRUE_EXTERNAL_KEYCLOAK_CLIENT_ID=local-test -e GOTRUE_EXTERNAL_KEYCLOAK_SECRET=x \
  -e GOTRUE_EXTERNAL_KEYCLOAK_URL=http://host.docker.internal:54400/realms/test \
  -e GOTRUE_EXTERNAL_KEYCLOAK_REDIRECT_URI=http://127.0.0.1:54321/auth/v1/callback \
  --add-host host.docker.internal:host-gateway \
  "$AUTH_IMAGE" >/dev/null
for i in $(seq 1 60); do curl -sf http://127.0.0.1:9999/health >/dev/null && break; sleep 1; done
# Auth makes its own tables (auth.users) on start; the app's tables come after.
for i in $(seq 1 30); do psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -tAc "select to_regclass('auth.users')" | grep -q users && break; sleep 1; done

# Storage makes its own schema (storage.buckets, storage.objects) on start; the films migration needs it.
eval "$(JWT_SECRET=$JWT_SECRET node "$HERE/keys.mjs" | sed 's/^/export /')"
docker run -d --name od-storage --network od-net -p 5000:5000 \
  -e ANON_KEY="$SUPABASE_PUBLISHABLE_KEY" -e SERVICE_KEY="$SUPABASE_SECRET_KEY" \
  -e AUTH_JWT_SECRET=$JWT_SECRET -e PGRST_JWT_SECRET=$JWT_SECRET \
  -e DATABASE_URL="postgres://supabase_storage_admin:postgres@od-db:5432/postgres" \
  -e STORAGE_PUBLIC_URL=http://127.0.0.1:54321 -e REQUEST_ALLOW_X_FORWARDED_PATH=true \
  -e FILE_SIZE_LIMIT=52428800 -e STORAGE_BACKEND=file -e FILE_STORAGE_BACKEND_PATH=/var/lib/storage \
  -e GLOBAL_S3_BUCKET=stub -e TENANT_ID=stub -e REGION=local -e ENABLE_IMAGE_TRANSFORMATION=false \
  "$STORAGE_IMAGE" >/dev/null
for i in $(seq 1 60); do curl -sf http://127.0.0.1:5000/status >/dev/null && break; sleep 1; done
for i in $(seq 1 30); do psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -tAc "select to_regclass('storage.objects')" | grep -q objects && break; sleep 1; done

for f in "$REPO"/supabase/migrations/*.sql; do
  psql -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f "$f"
done

docker run -d --name od-rest --network od-net -p 3001:3000 \
  -e PGRST_DB_URI="postgres://authenticator:postgres@od-db:5432/postgres" -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET=$JWT_SECRET "$REST_IMAGE" >/dev/null

pkill -f "$HERE/gateway.mjs" || true
nohup node "$HERE/gateway.mjs" >/tmp/onedream-gateway.log 2>&1 &
# Pretend Google/Apple for tests/e2e-social.cjs (Google and Apple above have fake client ids: their buttons show,
# but only the first hop to accounts.google.com / appleid.apple.com can be checked offline).
pkill -f "$HERE/fake-idp.mjs" || true
nohup node "$HERE/fake-idp.mjs" >/tmp/onedream-fake-idp.log 2>&1 &
for i in $(seq 1 30); do curl -sf http://127.0.0.1:54321/rest/v1/ >/dev/null 2>&1 && break; sleep 1; done

JWT_SECRET=$JWT_SECRET node "$HERE/keys.mjs" > /tmp/onedream-local.env
echo "Local Supabase (auth, rest, storage) is up at http://127.0.0.1:54321. Keys: /tmp/onedream-local.env"
