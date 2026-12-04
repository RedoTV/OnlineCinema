.PHONY: up down logs ps test-backend test-frontend build

up:
	podman compose up -d --build

down:
	podman compose down

ps:
	podman compose ps

logs:
	podman compose logs -f --tail=100

build:
	podman compose build

test-backend:
	podman run --rm -v "$(CURDIR):/src" -w /src mcr.microsoft.com/dotnet/sdk:10.0 dotnet test OnlineCinema.slnx -c Release

test-frontend:
	cd src/OnlineCinema.Web && npm run lint && npx tsc --noEmit && npm test && npm run build
