#!/bin/sh
# Living Victoria on one small server, always on. On a fresh Ubuntu 24.04 machine, run once:
#   curl -fsSL https://raw.githubusercontent.com/aarij13406/living-victoria/main/deploy/victoria.sh -o v.sh && sudo sh v.sh
# It asks for the Cloudflare Tunnel token (not shown as you paste it), sets everything up, and starts the city.
# After that the server looks for changes on GitHub every 10 minutes and updates itself: code, feeds and a newly baked map.
#   sudo sh /opt/living-victoria/deploy/victoria.sh update     do that now
set -e
[ "$(id -u)" = 0 ] || { echo "run it with sudo"; exit 1; }
export DEBIAN_FRONTEND=noninteractive CITY=victoria
D=/opt/living-victoria REPO=https://github.com/aarij13406/living-victoria
say() { echo "$(date '+%F %T') $*"; }

update() {
  cd "$D"; exec 9>/run/living-victoria.lock; flock -n 9 || exit 0
  git fetch -q origin main; NEW=$(git rev-parse origin/main)
  [ "$NEW" != "$(cat .deployed 2>/dev/null)" ] || return 0
  say "updating to $NEW"; git reset -q --hard "$NEW"
  if [ ! -f cities/victoria/tiles.env ]; then say "the map is not baked yet: run Build Victoria on GitHub. Trying again in 10 minutes."; return 0; fi
  . ./cities/victoria/tiles.env; V=$(echo "$CITY_FILE" | sed 's/.*-\(.*\)\.tar/\1/'); MAP=
  grep -qs "\"v\":\"$V\"" web/public/city/meta.json || { sh tools/get-city.sh; rm -f release/*.tar; MAP=1; }
  # the new image is built while the old one goes on serving; if the build fails, the old one stays
  docker compose --profile tunnel build -q app; docker compose --profile tunnel up -d ${MAP:+--force-recreate} --remove-orphans
  for i in $(seq 1 36); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q app)" 2>/dev/null)" = healthy ] && { echo "$NEW" > .deployed; docker image prune -f >/dev/null; say "running $NEW"; return 0; }; sleep 5; done
  say "the city did not come up healthy:"; docker compose logs --tail 40 app; exit 1
}
if [ "$1" = update ]; then update; exit 0; fi

if [ ! -s "$D/.env.tunnel" ]; then
  printf 'Paste the Cloudflare Tunnel token, then press Enter (it stays hidden): '; stty -echo 2>/dev/null || true; read -r TOKEN < /dev/tty; stty echo 2>/dev/null || true; echo
  [ "${#TOKEN}" -gt 60 ] || { echo "that does not look like a tunnel token"; exit 1; }
fi
apt-get update -q; apt-get install -yq git curl ca-certificates ufw unattended-upgrades >/dev/null
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
systemctl enable -q --now docker; ufw allow OpenSSH >/dev/null; ufw --force enable >/dev/null; dpkg-reconfigure -f noninteractive unattended-upgrades
[ -f /swapfile ] || { fallocate -l 2G /swapfile; chmod 600 /swapfile; mkswap -q /swapfile; swapon /swapfile; echo '/swapfile none swap sw 0 0' >> /etc/fstab; }
[ -d "$D/.git" ] || git clone -q "$REPO" "$D"
cd "$D"; [ -z "$TOKEN" ] || { umask 077; echo "TUNNEL_TOKEN=$TOKEN" > .env.tunnel; umask 022; }
[ -f .env ] || cat > .env <<X
CITY=victoria
COMPOSE_PROJECT_NAME=living-victoria
PUBLIC_URL=https://victoria.uvec.ca
TRUST_PROXY=cloudflare
AIRCRAFT_PROVIDER=adsb.lol
MAX_CLIENTS=1500
MAX_CONNECTIONS=4000
X
cat > /etc/systemd/system/living-victoria.service <<X
[Unit]
Description=Update Living Victoria from GitHub
After=docker.service network-online.target
Wants=network-online.target
[Service]
Type=oneshot
ExecStart=/bin/sh $D/deploy/victoria.sh update
X
cat > /etc/systemd/system/living-victoria.timer <<X
[Unit]
Description=Look for changes to Living Victoria every 10 minutes
[Timer]
OnBootSec=2min
OnUnitInactiveSec=10min
[Install]
WantedBy=timers.target
X
systemctl daemon-reload; systemctl enable -q --now living-victoria.timer
say "first start: this takes a few minutes"; update; curl -fsS localhost:8787/api/health && echo
echo "Logs: cd $D && docker compose logs -f app     Updates: journalctl -u living-victoria"
