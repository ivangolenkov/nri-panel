# TASK-12: Production-сборка, Docker и сквозной E2E-тест

## 1. Цель и границы задачи

**Цель:** подготовить проект к боевому развёртыванию в одном самодостаточном контейнере — настроить раздачу собранной статики фронтенда (`frontend/dist`) из NestJS с поддержкой SPA-роутинга (`/c/:token`, `/gm/:token`) без перехвата `/api/*` и `/uploads/*`, написать multi-stage `Dockerfile`, `docker-compose.yml` и сквозной E2E-тест поднятого контейнера через `testcontainers`.

### Входит в задачу
* **Раздача SPA из NestJS:**
  * подключение `@nestjs/serve-static` (либо аккуратного SPA-fallback middleware для собранной директории `STATIC_DIR` / `frontend/dist`), отдающего `index.html` для клиентских маршрутов `/c/:token` и `/gm/:token`;
  * строгая защита префиксов `/api/*` и `/uploads/*`: запрос к несуществующему API-эндпоинту или несуществующему файлу в `/uploads/*` обязан возвращать честный `404`, а **не** `200 OK` с `index.html`.
* **Контейнеризация:**
  * `.dockerignore`;
  * multi-stage `Dockerfile` на базе Node 22 LTS (с поддержкой нативных зависимостей Prisma и `sharp`):
    1. установка зависимостей и сборка `frontend` (`dist/`);
    2. генерация Prisma Client и сборка `backend` (`dist/`);
    3. финальный легковесный runtime-образ с entrypoint-скриптом, который создаёт `/data` и `/data/uploads`, прогоняет `npx prisma migrate deploy` и запускает сервер NestJS;
  * `docker-compose.yml` с пробросом порта, переменными окружения (`GM_TOKEN`, `DATABASE_URL=file:/data/db.sqlite`, `UPLOAD_DIR=/data/uploads`) и именованным/локальным volume `/data`.
* **Сквозной интеграционный и контейнерный тест:**
  * проверка SPA-маршрутизации и исключения `/api/*` + `/uploads/*` в приложении;
  * сквозной E2E-тест реального собранного Docker-образа через `testcontainers` (`task-12.e2e-spec.ts`): старт контейнера с пустым `/data`, проверка автоприменения миграций, отдачи SPA, полного сценария *ГМ создаёт персонажа, заклинание, квест и загружает аватар → Игрок читает лист, тратит очко статов и пишет в блокнот → ГМ видит блокнот*, а также сохранности SQLite и файла аватара на volume.

---

## 2. Список создаваемых / изменяемых файлов

* `.dockerignore`
* `Dockerfile`
* `docker-compose.yml`
* `docker-entrypoint.sh`
* `backend/src/app.module.ts` / `backend/src/setup-app.ts` (раздача `STATIC_DIR` / `frontend/dist` с исключением `/api` и `/uploads`)
* `backend/test/task-12.e2e-spec.ts`
* `package.json` (скрипты сборки/проверки production и E2E)

---

## 3. Детальный план реализации и контракты

### 3.1. Правила раздачи статики и SPA-фоллбэка
* Путь к собранному фронтенду задаётся через переменную `STATIC_DIR` (по умолчанию `path.resolve(__dirname, '../../frontend/dist')`), и подключается, если директория существует (чтобы в обычных backend e2e-тестах без предварительной сборки фронта приложение стартовало мгновенно).
* Маршрутизация запросов:
  1. `/api/*` -> контроллеры NestJS (несуществующий маршрут возвращает JSON `404 Not Found`);
  2. `/uploads/*` -> статические файлы из `UPLOAD_DIR` (несуществующий файл возвращает `404 Not Found`);
  3. существующие ассеты из `STATIC_DIR` (`/assets/*.js`, `/assets/*.css`, `favicon.ico`) -> отдаются напрямую с корректными MIME-заголовками;
  4. все прочие `GET`-маршруты (включая `/`, `/c/:token`, `/gm/:token`) -> отдают `STATIC_DIR/index.html` (`200 OK`, `text/html`).

### 3.2. Конфигурация Docker (`Dockerfile` и `docker-compose.yml`)
* Базовый образ: `node:22-bookworm-slim` (с установленным `openssl`, необходимым для движка Prisma 6, и рабочей поддержкой prebuilt-бинарей `sharp`).
* В `docker-entrypoint.sh`:
  ```sh
  #!/bin/sh
  set -e
  mkdir -p /data/uploads
  cd /app/backend
  npx prisma migrate deploy
  exec node dist/main.js
  ```
* Переменные окружения контейнера по умолчанию:
  * `PORT=3000`
  * `DATABASE_URL="file:/data/db.sqlite"`
  * `UPLOAD_DIR="/data/uploads"`
  * `STATIC_DIR="/app/frontend/dist"`
  * `GM_TOKEN` — обязательный секрет из окружения / `.env`.

---

## 4. План интеграционных и E2E-тестов (`backend/test/task-12.e2e-spec.ts`)

1. **Проверка маршрутизации SPA vs API/Uploads:**
   * `GET /c/some-token` и `GET /gm/some-token` возвращают `200` и HTML собранного Vue-приложения;
   * `GET /api/unknown-route` возвращает `404` JSON (не `index.html`);
   * `GET /uploads/missing.webp` возвращает `404` (не `index.html`).
2. **Сквозной тест Docker-контейнера через `testcontainers`:**
   * сборка образа из `Dockerfile` и запуск контейнера с примонтированной временной директорией на `/data` и заданным `GM_TOKEN`;
   * ожидание готовности по `GET /api/health -> 200 { status: 'ok', db: 'ok' }`;
   * проверка чистой стартовой БД (`GET /api/gm/characters` возвращает `[]`);
   * полный бизнес-сценарий поверх живого контейнера:
     1. ГМ создаёт персонажа, добавляет заклинание, навык и квест, повышает уровень и загружает аватар;
     2. скачивание загруженного `/uploads/*.webp` из контейнера возвращает валидный `256×256` WebP;
     3. Игрок по выданному `accessToken` получает лист (`GET /api/me`), тратит очко характеристики (`spend-stat`) и создаёт запись в блокноте (`POST /api/me/player-notes`);
     4. ГМ видит запись блокнота игрока в `GET /api/gm/characters`;
   * перезапуск контейнера поверх того же volume `/data` подтверждает полную сохранность БД SQLite и файла аватара.

---

## 5. Чеклист Definition of Done (для `docs/tasks/TASK-12-result.md`)

- [ ] Изучен план `docs/tasks/TASK-12.md`, настроены production-раздача SPA, `Dockerfile` и `docker-compose.yml`.
- [ ] Несуществующие маршруты `/api/*` и `/uploads/*` гарантированно возвращают `404`, а `/c/:token` и `/gm/:token` отдают SPA.
- [ ] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [ ] Сквозной контейнерный тест `task-12.e2e-spec.ts` (`testcontainers`) и все тесты задач `TASK-01`–`TASK-11` успешно проходят.
- [ ] Создан финальный отчёт `docs/tasks/TASK-12-result.md` с подтверждением всех пунктов DoD.
