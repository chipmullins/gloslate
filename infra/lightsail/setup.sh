#!/bin/bash
# Sets up a new Lightsail server (Ubuntu 24.04) for Gloslate. Safe to run twice.
#   sudo bash setup.sh
# It installs everything but does NOT start the app. Order afterwards:
#   gloslate-import   gloslate-keys   gloslate-restore "LINK"   gloslate-golive
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
export DEBIAN_FRONTEND=noninteractive

echo "== Swap"
if [ ! -f /swapfile ]; then fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap /swapfile >/dev/null; fi
grep -q '^/swapfile ' /proc/swaps || swapon /swapfile || echo "(no swap; carrying on)"
grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab

echo "== Docker and tools"
apt-get update -qq
apt-get install -y -qq docker.io docker-compose-v2 unattended-upgrades curl openssl dnsutils >/dev/null
systemctl enable --now docker
[ -x /snap/bin/aws ] || snap install aws-cli --classic

echo "== Folders and commands"
install -d -m 700 /data /data/env /opt/tabitat

# --- Import the settings and secrets from another server (encrypted paste) ---
cat > /usr/local/sbin/gloslate-import <<'EOS'
#!/bin/bash
set -euo pipefail
umask 077
[ -e /data/env/live ] && { echo "This server is already live. Not importing."; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
echo "Paste the block from the old server, including the END line:"
while IFS= read -r line; do
  line=${line%$'\r'}; [ "$line" = END ] && break; printf '%s\n' "$line"
done > "$tmp/in"
echo "Now the passphrase you chose on the old server."
openssl enc -d -aes-256-cbc -pbkdf2 -a -in "$tmp/in" -out "$tmp/env.tgz" \
  || { echo "Couldn't unlock it: wrong passphrase, or part of the block is missing."; exit 1; }
mkdir "$tmp/env"; tar xzf "$tmp/env.tgz" -C "$tmp/env"
for f in server.env production.server.env production.secrets.env ghcr; do
  [ -s "$tmp/env/$f" ] || { echo "Missing $f in the block. Nothing was changed."; exit 1; }
done
rm -f "$tmp/env/live"
cp "$tmp"/env/* /data/env/
# compose.yml names the staging files too, so they have to exist.
touch /data/env/staging.server.env /data/env/staging.secrets.env
chmod 600 /data/env/*
echo "Imported: $(ls /data/env | tr '\n' ' ')"
EOS

# --- AWS access key (Lightsail can't use the old server's role) ---
cat > /usr/local/sbin/gloslate-keys <<'EOS'
#!/bin/bash
set -euo pipefail
umask 077
[ -s /data/env/production.server.env ] || { echo "Run gloslate-import first."; exit 1; }
# Nothing is shown for either one, so pasting both lines at once can't leave the secret on screen.
read -rsp "Access key ID (won't show): " id; echo
read -rsp "Secret access key (won't show): " secret; echo
[ -n "$id" ] && [ -n "$secret" ] || { echo "Both are needed."; exit 1; }
export AWS_ACCESS_KEY_ID=$id AWS_SECRET_ACCESS_KEY=$secret AWS_REGION=$(sed -n 's/^AWS_REGION=//p' /data/env/server.env)
/snap/bin/aws sts get-caller-identity --query Arn --output text \
  || { echo "AWS refused that key. Nothing saved. A brand new key can take a minute to work."; exit 1; }
# Only the web app reads these files (the database and Caddy don't).
for f in /data/env/production.server.env /data/env/staging.server.env; do
  sed -i '/^AWS_ACCESS_KEY_ID=/d;/^AWS_SECRET_ACCESS_KEY=/d' "$f"
  printf 'AWS_ACCESS_KEY_ID=%s\nAWS_SECRET_ACCESS_KEY=%s\n' "$id" "$secret" >> "$f"
done
bucket=$(sed -n 's/^S3_BUCKET=//p' /data/env/production.server.env)
/snap/bin/aws s3 ls "s3://$bucket" >/dev/null && echo "Saved. It can reach $bucket."
EOS

# --- Updater: same as the old server's, plus --files-only and a "live" switch ---
cat > /usr/local/bin/tabitat-update <<'EOS'
#!/bin/bash
set -uo pipefail
only=${1:-}
[ "$only" = --files-only ] || [ -e /data/env/live ] || { echo "Not live yet (gloslate-golive starts the app)."; exit 0; }
exec 9> /run/tabitat-update.lock; flock 9 # one update at a time
cd /opt/tabitat || exit 1
{ read -r user; read -r token; } < /data/env/ghcr || exit 1
IMG=ghcr.io/$user/tabitat-api
echo "$token" | docker login ghcr.io -u "$user" --password-stdin >/dev/null 2>&1 || echo "registry login failed"
have=()
for t in staging production; do docker pull -q "$IMG:$t" >/dev/null 2>&1 && have+=("$t"); done
[[ " ${have[*]} " == *" production "* ]] || { echo "Couldn't download the production app image. Is the GitHub token still valid?"; exit 1; }
cid=$(docker create "$IMG:production")
old=$(sha256sum Caddyfile 2>/dev/null)
for f in compose.yml Caddyfile; do docker cp "$cid:/rails/deploy/$f" "$f.new" >/dev/null && mv "$f.new" "$f"; done
docker rm "$cid" >/dev/null
touch staging.env
for t in "${have[@]}"; do
  cid=$(docker create "$IMG:$t"); docker cp "$cid:/rails/deploy/$t.env" "$t.env" >/dev/null; docker rm "$cid" >/dev/null
  mkdir -p "/data/pg-$t"
done
mkdir -p /data/caddy
[ "$only" = --files-only ] && { echo "Files ready."; exit 0; }
services=(caddy)
for t in "${have[@]}"; do
  grep -q '^POSTGRES_PASSWORD=.' "/data/env/$t.secrets.env" && services+=("$t-db" "$t-web")
done
docker compose up -d --remove-orphans "${services[@]}"
[ "$old" != "$(sha256sum Caddyfile)" ] && docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1
docker image prune -f >/dev/null
EOS

# --- Restore a backup into a fresh production database. Repeatable until live. ---
cat > /usr/local/sbin/gloslate-restore <<'EOS'
#!/bin/bash
set -euo pipefail
[ $# = 1 ] || { echo 'Usage: sudo gloslate-restore "LINK"   (keep the quotes)'; exit 1; }
[ -e /data/env/live ] && { echo "This server is live. Refusing to replace its database."; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
curl -fsS -o "$tmp/db.sql.gz" "$1" || { echo "Download failed. The link may have expired; make a new one."; exit 1; }
gunzip -t "$tmp/db.sql.gz" || { echo "That file isn't a complete backup."; exit 1; }
gunzip -c "$tmp/db.sql.gz" | tail -n 20 | grep 'PostgreSQL database cluster dump complete' >/dev/null \
  || { echo "That backup is cut short. Use another one."; exit 1; }
/usr/local/bin/tabitat-update --files-only
cd /opt/tabitat
docker rm -f tabitat-production-web tabitat-production-db >/dev/null 2>&1 || true
rm -rf /data/pg-production; mkdir -p /data/pg-production
docker compose up -d production-db
echo -n "Waiting for Postgres"
for i in $(seq 1 60); do
  # Over TCP on purpose: the first-boot temporary server only answers on its socket.
  docker exec tabitat-production-db pg_isready -q -h 127.0.0.1 -U tabitat && break
  [ "$i" = 60 ] && { echo " it never started."; exit 1; }
  echo -n .; sleep 2
done; echo
gunzip -c "$tmp/db.sql.gz" | docker exec -i tabitat-production-db psql -q -U tabitat -d postgres > "$tmp/out" 2> "$tmp/err" \
  || { echo "Restore stopped early:"; tail -5 "$tmp/err"; exit 1; }
bad=$(grep -E 'ERROR:|FATAL:' "$tmp/err" | grep -vE 'role "tabitat" already exists|database "tabitat_production" already exists' || true)
[ -z "$bad" ] || { echo "Restore had errors:"; echo "$bad" | head -20; exit 1; }
echo "Restored. Compare these with the old server:"
docker exec tabitat-production-db psql -v ON_ERROR_STOP=1 -U tabitat -d tabitat_production -c \
  "select (select count(*) from users) users, (select count(*) from households) households, (select count(*) from ledger_events) ledger"
EOS

# --- Go live: app first, then wait for DNS, then HTTPS and the updater ---
cat > /usr/local/sbin/gloslate-golive <<'EOS'
#!/bin/bash
set -euo pipefail
grep -q '^AWS_ACCESS_KEY_ID=' /data/env/production.server.env || { echo "Run gloslate-keys first."; exit 1; }
n=$(docker exec tabitat-production-db psql -At -U tabitat -d tabitat_production -c 'select count(*) from users' 2>/dev/null || echo 0)
[ "$n" -gt 0 ] || { echo "The database is empty. Run gloslate-restore first."; exit 1; }
if [ ! -e /data/env/live ]; then
  echo "This starts the real app, including reminders and scheduled bills."
  read -rp "Is the app on the OLD server stopped, and was the backup you restored made after that? (yes/no) " a
  [ "$a" = yes ] || { echo "Stopped. Nothing started."; exit 1; }
fi
cd /opt/tabitat
docker compose up -d production-db production-web
echo -n "Starting the app"
for i in $(seq 1 60); do
  ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' tabitat-production-web 2>/dev/null || true)
  [ -n "$ip" ] && curl -fs -m 5 -o /dev/null -H 'Host: gloslate.app' -H 'X-Forwarded-Proto: https' "http://$ip/up" && break
  [ "$i" = 60 ] && { echo " it isn't answering. Look at: docker logs --tail 50 tabitat-production-web"; exit 1; }
  echo -n .; sleep 3
done
touch /data/env/live
me=$(curl -fsS -4 https://checkip.amazonaws.com)
echo; echo "The app is running. Now switch DNS to $me (CloudShell). Waiting for it..."
points_here() { [ "$(dig +short +time=3 A "$1" @1.1.1.1 || true)" = "$me" ]; }
until points_here gloslate.app && points_here api.gloslate.app; do sleep 10; done
/usr/local/bin/tabitat-update
systemctl enable --now tabitat-update.timer
echo "Live. Open https://app.gloslate.app (certificates can take a minute)."
EOS

# --- Nightly backups to the same bucket, 03:15 UTC, only once live ---
cat > /usr/local/bin/tabitat-backup <<'EOS'
#!/bin/bash
set -euo pipefail
[ -e /data/env/live ] || { echo "Not live; no backup made."; exit 0; }
AWS_ACCESS_KEY_ID=$(sed -n 's/^AWS_ACCESS_KEY_ID=//p' /data/env/production.server.env)
AWS_SECRET_ACCESS_KEY=$(sed -n 's/^AWS_SECRET_ACCESS_KEY=//p' /data/env/production.server.env)
AWS_REGION=$(sed -n 's/^AWS_REGION=//p' /data/env/server.env)
export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_REGION
files=$(sed -n 's/^S3_BUCKET=//p' /data/env/production.server.env)
bucket=tabitat-backups-${files##*-}
for c in $(docker ps --format '{{.Names}}' | grep -E '^tabitat-(staging|production)-db$'); do
  docker exec "$c" pg_dumpall -U tabitat | gzip | \
    /snap/bin/aws s3 cp - "s3://$bucket/$c/$(date -u +%Y-%m-%dT%H%M).sql.gz" --only-show-errors
  echo "$(date -u +%FT%TZ) backed up $c"
done
EOS
chmod 755 /usr/local/bin/tabitat-update /usr/local/bin/tabitat-backup /usr/local/sbin/gloslate-*
echo '15 3 * * * root /usr/local/bin/tabitat-backup >> /var/log/tabitat-backup.log 2>&1' > /etc/cron.d/tabitat-backup

cat > /etc/systemd/system/tabitat-update.service <<'EOS'
[Unit]
Description=Update Gloslate from GitHub's registry
After=docker.service network-online.target
[Service]
Type=oneshot
ExecStart=/usr/local/bin/tabitat-update
EOS
cat > /etc/systemd/system/tabitat-update.timer <<'EOS'
[Unit]
Description=Check for a new Gloslate every 2 minutes
[Timer]
OnBootSec=30s
OnUnitActiveSec=2min
[Install]
WantedBy=timers.target
EOS
systemctl daemon-reload
echo; echo "Ready. The app is not running yet. Next: sudo gloslate-import"
