#!/usr/bin/env bash
# Personal TV – own server setup (docs/KURULUM-IPHONE-SUNUCU.md).
# Run on a fresh Ubuntu server as root:
#   curl -fsSL https://raw.githubusercontent.com/nextlevelcorp/Personal-IPTV/main/server/kurulum.sh | bash
# Running it again updates the app and keeps your settings.
set -euo pipefail

DIR=/opt/personal-tv
REPO=https://github.com/nextlevelcorp/Personal-IPTV.git
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
ask() { local v; read -r -p "$1: " v </dev/tty; printf '%s' "$v"; }
ask_secret() { local v; read -r -s -p "$1: " v </dev/tty; echo >/dev/tty; printf '%s' "$v"; }

[ "$(id -u)" = 0 ] || { echo "Bu betiği root olarak çalıştır (başına sudo ekle)."; exit 1; }

say "1/5 Sistem güncelleniyor ve gerekli araçlar kuruluyor"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git curl ufw unattended-upgrades >/dev/null
dpkg-reconfigure -f noninteractive unattended-upgrades >/dev/null 2>&1 || true
if ! command -v docker >/dev/null; then curl -fsSL https://get.docker.com | sh >/dev/null; fi

say "2/5 Uygulama indiriliyor"
if [ -d "$DIR/.git" ]; then git -C "$DIR" pull -q --ff-only; else git clone -q --depth 1 "$REPO" "$DIR"; fi

if [ ! -f "$DIR/.env" ]; then
  say "3/5 Ayarlar (yalnızca bu sunucuda saklanır)"
  echo "IPTV sağlayıcının gerçek adresi, http:// ve port ile (ör. http://ornek.com:8080)."
  SERVER=$(ask "Sunucu adresi")
  USER_=$(ask "IPTV kullanıcı adı")
  PASS=$(ask_secret "IPTV şifresi (yazarken görünmez)")
  echo "iPhone'da gireceğin erişim şifresi. Boş bırakırsan güçlü bir şifre oluştururum."
  ACCESS=$(ask_secret "Erişim şifresi (en az 12 karakter)")
  if [ -z "$ACCESS" ]; then ACCESS=$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-20); GENERATED=1; fi
  if [ "${#ACCESS}" -lt 12 ]; then echo "Erişim şifresi en az 12 karakter olmalı. Betiği yeniden çalıştır."; exit 1; fi
  case "$SERVER$USER_$PASS$ACCESS" in *"'"*) echo "Değerlerde tek tırnak (') olamaz. Betiği yeniden çalıştır."; exit 1;; esac
  IP=$(curl -4 -fsS https://api.ipify.org)
  DOMAIN="${IP//./-}.sslip.io"
  umask 077
  cat > "$DIR/.env" <<ENV
XTREAM_SERVER='$SERVER'
XTREAM_USER='$USER_'
XTREAM_PASS='$PASS'
ACCESS_PASSWORD='$ACCESS'
DOMAIN='$DOMAIN'
ENV
  chmod 600 "$DIR/.env"
else
  say "3/5 Önceki ayarlar korunuyor ($DIR/.env)"
  DOMAIN=$(grep '^DOMAIN=' "$DIR/.env" | cut -d= -f2- | tr -d "'")
fi

say "4/5 Güvenlik duvarı (yalnızca SSH, 80 ve 443 açık)"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443 >/dev/null
ufw --force enable >/dev/null

say "5/5 Uygulama başlatılıyor (ilk seferde 3-5 dakika sürebilir)"
docker compose -f "$DIR/server/compose.yml" up -d --build --remove-orphans
docker image prune -f >/dev/null

for i in $(seq 1 60); do
  if curl -fsS -o /dev/null "https://$DOMAIN/"; then OK=1; break; fi
  sleep 3
done

say "Hazır!"
echo "iPhone'da Safari ile aç:  https://$DOMAIN"
if [ "${GENERATED:-0}" = 1 ]; then echo "Erişim şifren:  $ACCESS   (bunu bir yere not al)"; fi
[ "${OK:-0}" = 1 ] || echo "Not: Sertifika birkaç dakika içinde hazır olur. Adres hemen açılmazsa 5 dakika sonra tekrar dene."
