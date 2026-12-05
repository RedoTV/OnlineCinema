#!/usr/bin/env bash
set -euo pipefail

if [ -f .env ]; then
  echo ".env already exists. Remove or rename it first if you want to regenerate."
  exit 1
fi

gen_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$1"
  else
    tr -dc 'a-f0-9' </dev/urandom | head -c "$(( $1 * 2 ))"
  fi
}

PG_PASS=$(gen_secret 18)
JWT_SECRET=$(gen_secret 32)

read -r -p "Kino API key (KINO_LIVE_API, Enter to skip for now): " KINO_KEY || true
read -r -p "Initial admin email (Enter to configure via /setup web screen): " ADMIN_EMAIL || true
ADMIN_PASS=""
if [ -n "${ADMIN_EMAIL:-}" ]; then
  read -r -s -p "Initial admin password (min 8 chars): " ADMIN_PASS || true
  echo ""
fi

cat > .env <<EOF
POSTGRES_DB=onlinecinema
POSTGRES_USER=cinema
POSTGRES_PASSWORD=${PG_PASS}
POSTGRES_PORT=5432

ASPNETCORE_ENVIRONMENT=Production
ConnectionStrings__DefaultConnection=Host=db;Port=5432;Database=onlinecinema;Username=cinema;Password=${PG_PASS}
ENABLE_API_DOCS=true
SEED_DEMO_DATA=true

JwtSettings__Secret=${JWT_SECRET}
JwtSettings__Issuer=OnlineCinema
JwtSettings__Audience=OnlineCinemaUsers
JwtSettings__ExpirationMinutes=10080

ADMIN_USERNAME=admin
ADMIN_EMAIL=${ADMIN_EMAIL:-}
ADMIN_PASSWORD=${ADMIN_PASS:-}

KINO_LIVE_API=${KINO_KEY:-}
KinoApi__BaseUrl=https://kinoapi.lampac.dev
KinoApi__BootstrapEnabled=true

OnlinePlayback__Enabled=true
OnlinePlayback__BaseUrl=http://media-source:18118
Storage__UploadsPath=/app/uploads
Storage__ImageCachePath=/app/cache/images
FRONTEND_URL=http://localhost:3000

AI_API_BASE_URL=
AI_API_KEY=
AI_MODEL=gemini-2.5-flash
AI_FALLBACK_MODEL=deepseek-v4.1-flash-1017
EOF

chmod 600 .env
echo "Created .env with fresh cryptographic secrets. Run: podman compose up -d --build"
