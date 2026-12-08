# Отчёт по задаче TASK-12: Production-сборка, Docker и сквозной E2E-тест

## 1. Краткое резюме

* **Production-раздача SPA и защита префиксов `/api/*` и `/uploads/*` (`backend/src/setup-app.ts`, `backend/src/main.ts`):**
  * Реализована функция `resolveStaticDir()`, читающая путь к собранному фронтенду из переменной окружения `STATIC_DIR` (по умолчанию `path.resolve(__dirname, '../../frontend/dist')`) и проверяющая наличие директории и `index.html`.
  * В `setupApp(app)` настроена единая для production (`main.ts`) и тестов (`createTestApp()`) раздача:
    * `/uploads/*` раздаётся из `UPLOAD_DIR` через `express.static`, а отсутствующие файлы в `/uploads/*` возвращают JSON `404 Not Found` (не проваливаются в SPA-фоллбэк);
    * статика SPA из `STATIC_DIR` раздаётся через `express.static`, а прочие `GET`/`HEAD`-запросы (включая `/`, `/c/:token`, `/gm/:token`) отдают `STATIC_DIR/index.html` с исключением префиксов `/api`, `/api/*`, `/uploads`, `/uploads/*` (использование SPA-middleware в `setupApp` вместо `ServeStaticModule` в `AppModule` обеспечивает 100% одинаковое поведение в `NestFactory.create` и `Test.createTestingModule().compile()`, где `@nestjs/serve-static` инициализируется с `NoopLoader` до вызова `createNestApplication()`).
  * В `backend/src/main.ts` включён `app.enableShutdownHooks()` для корректной обработки `SIGTERM`/`SIGINT` и закрытия соединений SQLite/SSE внутри контейнера.
* **Контейнеризация (`.dockerignore`, `Dockerfile`, `docker-entrypoint.sh`, `docker-compose.yml`, `backend/package.json`, `package.json`):**
  * Установлены пакеты `@nestjs/serve-static` (`^5.0.5`) и `testcontainers` (`^12.0.4`), `prisma` (`^6.19.0`) перенесена в production `dependencies` бэкенда для оффлайнового выполнения `prisma migrate deploy` при старте контейнера без установки `devDependencies`.
  * Создан `.dockerignore`, исключающий `node_modules/`, `dist/`, `.env`, `docs/`, runtime-директории `/data/`, `/uploads/`, `backend/data/`, `backend/uploads/` (без исключения исходников `backend/src/uploads/`).
  * Создан multi-stage `Dockerfile` на базе `node:22-bookworm-slim` с `openssl` и `ca-certificates`: стадии `builder` (сборка `frontend/dist` и `backend/dist`), `prod-deps` (`npm ci --omit=dev --workspace=backend` и `prisma generate`) и минимальный `runtime` с `VOLUME ["/data"]` и переменными окружения по умолчанию (`PORT=3000`, `DATABASE_URL="file:/data/db.sqlite"`, `UPLOAD_DIR="/data/uploads"`, `STATIC_DIR="/app/frontend/dist"`).
  * Создан исполняемый `docker-entrypoint.sh` (`chmod +x`), создающий `/data` и `/data/uploads`, выполняющий `npx --no-install prisma migrate deploy` в `/app/backend` и запускающий `exec node dist/main.js`.
  * Создан `docker-compose.yml` с пробросом порта, переменными окружения, именованным volume `nri_data:/data` и `healthcheck` по `/api/health`.
  * В корневой `package.json` добавлен скрипт `"start": "npm run start --workspace=backend"`.
* **Сквозные интеграционные и контейнерные E2E-тесты (`backend/test/task-12.e2e-spec.ts`):**
  * **Блок 1 (NestJS + `frontend/dist`):** проверка отдачи `index.html` для `/`, `/c/some-player-token`, `/gm/some-gm-token`, корректных MIME-типов для `.js` и `.css` ассетов из `/assets/*`, ответа `200` на `/api/health`, JSON `404` на `/api/unknown-route` (включая заголовок `Accept: text/html`) и `/uploads/missing.webp`, отдачи загруженных файлов из `UPLOAD_DIR` и штатного запуска без SPA-фоллбэка при несуществующем `STATIC_DIR`.
  * **Блок 2 (`testcontainers` поверх реального Docker-образа из `Dockerfile`):** сборка образа, запуск с пустым примонтированным `/data` и `GM_TOKEN`, ожидание `GET /api/health -> 200 { status: 'ok', db: 'ok' }`, проверка SPA HTML и JS-ассета, `404` JSON для `/api/unknown-route` и `/uploads/missing.webp`, проверка пустой БД (`GET /api/gm/characters -> []`), полный бизнес-сценарий (создание персонажа, навыка, заклинания, квеста с шагом, `level-up`, загрузка PNG-аватара и проверка скачанного `/uploads/*.webp` как `256×256` WebP через `sharp`, чтение `/api/me`, `spend-stat`, создание `PlayerNote`, проверка видимости `PlayerNote` в `GET /api/gm/characters`), остановка контейнера и запуск нового контейнера поверх того же bind-mount `/data` с подтверждением сохранности SQLite БД и файла аватара.

---

## 2. Созданные и изменённые файлы

### Созданы
* `.dockerignore`
* `Dockerfile`
* `docker-entrypoint.sh`
* `docker-compose.yml`
* `backend/test/task-12.e2e-spec.ts`
* `docs/tasks/TASK-12-result.md`

### Изменены
* `package.json`
* `package-lock.json`
* `backend/package.json`
* `backend/src/setup-app.ts`
* `backend/src/main.ts`

---

## 3. Результаты проверки и прогона тестов

Все проверки выполнены после финальных правок кода:

### Проверка типов (`npm run typecheck`)
* Команда: `npm run typecheck` (`tsc --noEmit` в `backend`, `vue-tsc --noEmit` в `frontend`)
* Результат: **exit code 0**, ошибок нет.

### Линтер (`npm run lint`)
* Команда: `npm run lint` (`eslint "{src,test}/**/*.ts"` в `backend`, `eslint "src/**/*.{ts,vue}" vite.config.ts vitest.config.ts` в `frontend`)
* Результат: **exit code 0**, ошибок и предупреждений нет.

### Сборка (`npm run build`)
* Команда: `npm run build` (`nest build` в `backend`, `vite build` в `frontend`)
* Результат: **exit code 0**, оба пакета собраны (`frontend`: `95 modules transformed`, `dist/index.html`, `dist/assets/index-bBOOOamC.css`, `dist/assets/index-B8ejvECy.js`).

### Валидация Docker Compose (`docker compose config --quiet`)
* Команда: `docker compose config --quiet`
* Результат: **exit code 0**.

### Полный прогон всех тестов монорепозитория (`npm test`)
* Команда: `npm test` (`npm run test:backend && npm run test:frontend`)
* Результат: **exit code 0**:
  * **Backend (`jest --config ./test/jest-e2e.json`):** `8 passed, 8 total` suites; `37 passed, 37 total` tests (`48.537 s`):
    * `test/task-01.e2e-spec.ts` — passed (`11.997 s`)
    * `test/task-02.e2e-spec.ts` — passed (`12.209 s`)
    * `test/task-03.e2e-spec.ts` — passed (`11.922 s`)
    * `test/task-04.e2e-spec.ts` — passed (`12.479 s`)
    * `test/task-05.e2e-spec.ts` — passed (`12.229 s`)
    * `test/task-06.e2e-spec.ts` — passed (`12.348 s`)
    * `test/task-07.e2e-spec.ts` — passed (`12.329 s`)
    * `test/task-12.e2e-spec.ts` — passed (`47.548 s`)
  * **Frontend (`vitest run`):** `5 passed (5)` test files; `31 passed (31)` tests (`6.12s`):
    * `src/__tests__/app.spec.ts` — `1/1 passed`
    * `src/__tests__/player-sheet.spec.ts` — `11/11 passed`
    * `src/__tests__/player-party-quests.spec.ts` — `6/6 passed`
    * `src/__tests__/gm-characters.spec.ts` — `8/8 passed`
    * `src/__tests__/gm-quests.spec.ts` — `5/5 passed`

---

## 4. Чеклист Definition of Done (`docs/tasks/TASK-12.md`)

- [x] Изучен план `docs/tasks/TASK-12.md`, настроены production-раздача SPA, `Dockerfile` и `docker-compose.yml`.
- [x] Несуществующие маршруты `/api/*` и `/uploads/*` гарантированно возвращают `404`, а `/c/:token` и `/gm/:token` отдают SPA.
- [x] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [x] Сквозной контейнерный тест `task-12.e2e-spec.ts` (`testcontainers`) и все тесты задач `TASK-01`–`TASK-11` успешно проходят.
- [x] Создан финальный отчёт `docs/tasks/TASK-12-result.md` с подтверждением всех пунктов DoD.
