# Ракурс (OnlineCinema)

![.NET 10](https://img.shields.io/badge/.NET-10_LTS-512BD4?style=flat-square)
![React 19](https://img.shields.io/badge/React-19-20232A?style=flat-square)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791?style=flat-square)
![Podman / Docker](https://img.shields.io/badge/Containers-Podman_%7C_Docker-892CA0?style=flat-square)
![CI](https://img.shields.io/badge/CI-GitHub_Actions-181717?style=flat-square)

**Ракурс** — полнофункциональный онлайн-кинотеатр и редакционный кинопортал с гибридным каталогом (Kino API + ручное управление в PostgreSQL), векторным + AI-подбором «Кино на вечер» для одного зрителя и компаний до 5 человек, журналом со статьями и встроенным HLS/MP4-плеером.

## Быстрый перенос и запуск на любом ПК (2 команды)

Предварительно требуется только установленный **Podman** (или **Docker** с Compose v2). Никакие администраторские логины или пароли не хранятся в репозитории.

```bash
git clone -b v3/clean-slate https://github.com/RedoTV/OnlineCinema.git
cd OnlineCinema
KINO_LIVE_API="ваш_ключ_kinoapi" ./scripts/up.sh
```

Скрипт [scripts/up.sh](./scripts/up.sh) сам:
1. Создаст `.env` со случайными криптостойкими `POSTGRES_PASSWORD` и `JwtSettings__Secret`.
2. Соберёт и запустит контейнеры PostgreSQL 17, шлюз потоков `media-source`, backend ASP.NET Core 10 и nginx frontend.
3. При первом старте автоматически наполнит каталог (~450–500+ фильмов и сериалов при наличии `KINO_LIVE_API`), **20 демо-пользователей**, **13 редакционных статей**, **100+ комментариев**, оценки, закладки, таблицу лидеров и органические просмотры по базе.

После запуска откройте:
- **Сайт:** http://localhost:3000
- **Первое создание администратора:** http://localhost:3000/setup *(блокируется навсегда сразу после регистрации первого Admin)*
- **Документация API (Scalar / OpenAPI):** http://localhost:3000/scalar/v1

---

## Архитектура

```mermaid
flowchart LR
  Browser["React 19 + Vite 7 + Tailwind v4"] -->|HTTP / WebSocket :3000| Nginx["Nginx Reverse Proxy (:8080)"]
  Nginx -->|/api, /api/hubs/tonight, /scalar, /openapi| Api["ASP.NET Core 10 API (:8080)"]
  Api -->|EF Core 10| Pg["PostgreSQL 17"]
  Api -->|Anti-DDoS + L1/L2 Cache| Kino["Kino API (kinoapi.lampac.dev)"]
  Api -->|Proxy + HMAC/SSRF Guard| Media["media-source (:18118)"]
```

## Ключевые возможности

- **Умный подбор «Кино на вечер» (`System.Numerics.Tensors`) и совместные комнаты (SignalR)**
  - Использует `TensorPrimitives.CosineSimilarity` для векторного сопоставления жанровых предпочтений участников, настроения, оценок и длительности.
  - Два прозрачных режима: **«Все выбранные вместе (И)»** (строгое совпадение всех выбранных жанров одновременно) и **«Умный компромисс (ИЛИ)»** для компаний до 5 человек в сольных подборках и совместных комнатах с приглашением по ссылке (`/tonight/room/:code`) и живой синхронизацией подбора через SignalR (`/api/hubs/tonight`).
  - Встроенная аркада под формой подбора (всегда доступна + полноэкранный режим): **«Кино-Флэппи»** на Retina-векторном Canvas-движке (сольный и совместный режим в реальном времени) и **«Кино-блиц»**, а также общая таблица лидеров (`/leaderboard`).
- **Гибридный каталог и подборки с бесконечным скроллом**
  - Плавная подгрузка по скроллу (`TanStack Query` + `IntersectionObserver`) во всех разделах: `/catalog`, `/collections` (Топ-250 фильмов/сериалов, Популярные, Аниме, Календарь релизов, Последние релизы), `/news`, `/library`.
  - Anti-DDoS слой: Polly v8 resilience, `TokenBucketRateLimiter`, Single-Flight дедупликация параллельных запросов, двухуровневое кеширование (L1 Memory + L2 PostgreSQL) и курсорная инкрементальная синхронизация `/api/v1/changes`.
  - Ручной каталог с флагом `ManualOverride`, защищающим авторские правки от перезаписи внешним API.
- **Плеер (`@videojs/react` + `hls.js`) и медиатека**
  - Автоподбор онлайн-потоков, выбор озвучки/сезона/серии, кнопки пропуска заставки и титров (`skip-markers`), сохранение таймкода в PostgreSQL и раздел «Продолжить просмотр».
  - Объединённая «Моя медиатека» (`/library`) со списками (`Смотрю`, `В планах`, `Просмотрено`, `Избранное`), оценками и профилем пользователя (`/library?tab=profile` со сменой имени и пароля).
- **Редакционный журнал и админ-панель**
  - WYSIWYG-редактор `@tiptap/react` с поддержкой заголовков, цитат, списков, ссылок, предпросмотра и привязки фильмов.
  - Админ-аналитика (`Recharts`, графики просмотров, вовлечённость плеера, экспорт CSV, доступ строго для `Admin`/`Moderator`), справочники жанров/персон и модерация комментариев и пользователей.

---

## Конфигурация (`.env`)

| Переменная | Назначение | По умолчанию |
| --- | --- | --- |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Параметры PostgreSQL 17 | Создаются в `./scripts/up.sh` |
| `JwtSettings__Secret` | Секрет подписи JWT (от 32 символов) | Генерируется автоматически |
| `KINO_LIVE_API` | Ключ `https://kinoapi.lampac.dev` | Опционально (нужен для синка Kino API) |
| `SEED_DEMO_DATA` | Автонаполнение демо-пользователей, статей, комментариев и просмотров | `true` |
| `ENABLE_API_DOCS` | Включить `/scalar/v1` и `/openapi/v1.json` | `true` |
| `AI_API_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | OpenAI-совместимый нейрокуратор для «Кино на вечер» | Опционально |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Предзаданный админ при старте (если пусто — используется `/setup`) | Пусто |

Смотрите шаблон [.env.example](./.env.example).

## Полезные команды и тесты

```bash
make start          # Полный запуск в 1 команду (с автосозданием .env)
make down           # Остановить контейнеры
make reset          # Остановить и очистить тома БД (для проверки чистого старта)
make logs           # Логи контейнеров
make test-backend   # Интеграционные тесты ASP.NET Core 10 (.NET SDK контейнер)
make test-frontend  # ESLint, TypeScript, Vitest и Vite production build
```

## Структура проекта

```text
OnlineCinema/
├── .github/workflows/ci.yml   # GitHub Actions: сборка и тесты backend + frontend
├── compose.yaml               # Подъём PostgreSQL 17, media-source, API и Nginx
├── scripts/
│   ├── up.sh                  # Портативный 1-командный запуск на новом ПК
│   └── init-env.sh            # Генератор .env со случайными секретами
├── containers/                # Конфиги Nginx и media-source
├── src/
│   ├── OnlineCinema.Domain/         # Доменные сущности, перечисления, контракты сервисов и DTO
│   ├── OnlineCinema.Infrastructure/ # EF Core 10, PostgreSQL, Kino API, SignalR/AI-сервисы и сидеры
│   ├── OnlineCinema.Api/            # ASP.NET Core 10 контроллеры, Riok.Mapperly, SignalR-хабы
│   └── OnlineCinema.Web/            # React 19, TypeScript, Tailwind CSS v4, Vite 7, Canvas-аркада
└── tests/
    └── OnlineCinema.Api.Tests/# xUnit + SQLite интеграционные тесты
```
