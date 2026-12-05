#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if command -v podman >/dev/null 2>&1 && podman compose version >/dev/null 2>&1; then
  COMPOSE=(podman compose)
elif command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  echo "Ошибка: не найден podman compose или docker compose."
  exit 1
fi

gen_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$1"
  else
    tr -dc 'a-f0-9' </dev/urandom | head -c "$(( $1 * 2 ))"
  fi
}

if [ ! -f .env ]; then
  PG_PASS=$(gen_secret 18)
  JWT_SECRET=$(gen_secret 32)
  KINO_KEY="${KINO_LIVE_API:-}"

  if [ -z "$KINO_KEY" ] && [ -t 0 ]; then
    read -r -p "Kino API ключ (KINO_LIVE_API, Enter чтобы пропустить): " KINO_KEY || true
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

ADMIN_USERNAME=${ADMIN_USERNAME:-}
ADMIN_EMAIL=${ADMIN_EMAIL:-}
ADMIN_PASSWORD=${ADMIN_PASSWORD:-}

KINO_LIVE_API=${KINO_KEY:-}
KinoApi__BaseUrl=https://kinoapi.lampac.dev
KinoApi__BootstrapEnabled=true

OnlinePlayback__Enabled=true
OnlinePlayback__BaseUrl=http://media-source:18118
Storage__UploadsPath=/app/uploads
Storage__ImageCachePath=/app/cache/images
FRONTEND_URL=http://localhost:3000

AI_API_BASE_URL=${AI_API_BASE_URL:-}
AI_API_KEY=${AI_API_KEY:-}
AI_MODEL=${AI_MODEL:-gemini-2.5-flash}
AI_FALLBACK_MODEL=${AI_FALLBACK_MODEL:-deepseek-v4.1-flash-1017}
EOF
  chmod 600 .env
  echo "Создан .env со случайными криптографическими секретами."
fi

echo "Запуск стека через: ${COMPOSE[*]}"
"${COMPOSE[@]}" up -d --build

echo "Ожидаем готовности сервиса на http://localhost:3000/health/ready ..."
for _ in $(seq 1 45); do
  if curl -sf http://localhost:3000/health/ready >/dev/null 2>&1; then
    echo ""
    echo "Ракурс запущен:"
    echo "  • Сайт:              http://localhost:3000"
    echo "  • Первая настройка:  http://localhost:3000/setup"
    echo "  • API Docs (Scalar): http://localhost:3000/scalar/v1"
    exit 0
  fi
  sleep 2
done

echo "Контейнеры подняты, но /health/ready ещё инициализируется. Проверьте: ${COMPOSE[*]} logs -f"
