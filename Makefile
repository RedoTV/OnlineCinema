COMPOSE := $(shell if command -v podman >/dev/null 2>&1 && podman compose version >/dev/null 2>&1; then echo "podman compose"; else echo "docker compose"; fi)

.PHONY: start up down reset logs ps test-backend test-frontend test build

start:
	./scripts/up.sh

up:
	$(COMPOSE) up -d --build

down:
	$(COMPOSE) down

reset:
	$(COMPOSE) down -v

ps:
	$(COMPOSE) ps

logs:
	$(COMPOSE) logs -f --tail=100

build:
	$(COMPOSE) build

test-backend:
	podman run --rm -v "$(CURDIR):/src:Z" -w /src mcr.microsoft.com/dotnet/sdk:10.0 dotnet test OnlineCinema.slnx -c Release

test-frontend:
	cd src/OnlineCinema.Web && npm run lint && npx tsc --noEmit && npm test && npm run build

test: test-backend test-frontend
