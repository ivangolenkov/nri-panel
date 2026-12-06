# TASK-01: Инициализация монорепозитория и инфраструктуры БД

## 1. Цель и границы задачи

**Цель:** развернуть структуру монорепозитория на базе `npm workspaces` (`backend/` и `frontend/`), настроить NestJS 11 + Prisma 6 + SQLite (`WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, `connection_limit = 1`), применить полную схему БД из раздела 4 `SPEC.md`, реализовать эндпоинт `/api/health`, каркас Vue 3 + Tailwind CSS v4 + Vitest и инфраструктуру интеграционных тестов бэкенда на реальной изолированной SQLite БД.

### Входит в задачу
* Корневой `package.json` с `workspaces: ["backend", "frontend"]` и едиными скриптами (`build`, `typecheck`, `lint`, `test`, `test:backend`, `test:frontend`, `dev`), а также `.env.example`.
* **Backend (`backend/`):**
  * NestJS 11, TypeScript (`strict: true`, `noImplicitAny: true`), ESLint.
  * Общая функция инициализации `setupApp(app: INestApplication)` (префикс `/api`, глобальный `ValidationPipe`), используемая и в `main.ts`, и в интеграционных тестах.
  * `PrismaModule` (глобальный) и `PrismaService` с автоматическим добавлением `connection_limit=1` к URL SQLite и выполнением прагм `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`.
  * Полная схема `backend/prisma/schema.prisma` (все модели и `enum` из раздела 4 `SPEC.md`, включая `PlayerNote`) и первая миграция `init` на чистой БД (без `seed.ts` и без предсозданных персонажей/заклинаний).
  * Публичный эндпоинт `GET /api/health` с реальной проверкой запроса к SQLite.
* **Frontend (`frontend/`):**
  * Vue 3 (`<script setup lang="ts">`), Vite (с dev-прокси `/api` и `/uploads` на `http://localhost:3000`), Pinia, Vue Router 4, Tailwind CSS v4 (`@tailwindcss/vite`).
  * Настройка Vitest + `@testing-library/vue` + `jsdom` и базовый smoke-тест рендера `App.vue`.
* **Инфраструктура интеграционных тестов (`backend/test/`):**
  * Хелпер `test-db.ts` для создания уникальной временной SQLite БД в `os.tmpdir()`, применения миграций Prisma и удаления файлов `.db`, `.db-wal`, `.db-shm` после тестов.
  * Интеграционный сьют `task-01.e2e-spec.ts` без моков.

### Не входит в задачу
* Авторизация (`TokenGuard`, `RolesGuard`) и бизнес-эндпоинты персонажей (`TASK-02`–`TASK-06`).
* Любые предсозданные сид-данные (`seed.ts` создавать не нужно).
* SSE и загрузка аватаров (`TASK-07`).
* Бизнес-экраны игрока и мастера (`TASK-08`–`TASK-11`).
* Dockerfile и `@nestjs/serve-static` (`TASK-12`).

---

## 2. Список создаваемых / изменяемых файлов

### Корень репозитория
* `.env.example` (`DATABASE_URL`, `GM_TOKEN`, `PORT`, `UPLOAD_DIR`)
* `package.json`

### Backend (`backend/`)
* `backend/package.json`
* `backend/tsconfig.json`
* `backend/tsconfig.build.json`
* `backend/nest-cli.json`
* `backend/eslint.config.mjs`
* `backend/prisma/schema.prisma`
* `backend/prisma/migrations/<timestamp>_init/migration.sql`
* `backend/src/setup-app.ts`
* `backend/src/main.ts`
* `backend/src/app.module.ts`
* `backend/src/prisma/prisma.module.ts`
* `backend/src/prisma/prisma.service.ts`
* `backend/src/health/health.module.ts`
* `backend/src/health/health.controller.ts`
* `backend/test/jest-e2e.json`
* `backend/test/helpers/test-db.ts`
* `backend/test/helpers/test-app.ts`
* `backend/test/task-01.e2e-spec.ts`

### Frontend (`frontend/`)
* `frontend/package.json`
* `frontend/tsconfig.json`
* `frontend/eslint.config.mjs`
* `frontend/vite.config.ts`
* `frontend/vitest.config.ts`
* `frontend/index.html`
* `frontend/src/assets/main.css`
* `frontend/src/router/index.ts`
* `frontend/src/App.vue`
* `frontend/src/main.ts`
* `frontend/src/__tests__/app.spec.ts`

---

## 3. Детальный план реализации и контракты

### 3.1. Конфигурация `.env.example`
```dotenv
PORT=3000
DATABASE_URL="file:./data/db.sqlite"
GM_TOKEN="change-me-gm-secret-token"
UPLOAD_DIR="./data/uploads"
```

### 3.2. `PrismaService` и прагмы SQLite
1. При инициализации `PrismaService` читает `process.env.DATABASE_URL` в конструкторе (`super({ datasources: { db: { url: normalizeSqliteUrl(process.env.DATABASE_URL) } } })`), чтобы каждый тестовый раннер мог подставлять свой изолированный файл БД без реимпорта модулей.
2. Функция `normalizeSqliteUrl(url)` добавляет параметр `connection_limit=1` (через `?` или `&`), если он ещё не задан. Это гарантирует, что `PRAGMA foreign_keys = ON` применяется к единственному соединению пула.
3. В `onModuleInit()`:
   ```ts
   await this.$connect();
   await this.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
   await this.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
   await this.$executeRawUnsafe('PRAGMA busy_timeout = 5000;');
   ```
4. В `onModuleDestroy()` выполняется `await this.$disconnect()`.

### 3.3. Контракт `GET /api/health`
* Публичный эндпоинт без авторизации.
* Выполняет `SELECT 1` через `PrismaService.$queryRaw`.
* Ответ `200 OK`:
  ```json
  { "status": "ok", "db": "ok" }
  ```

### 3.4. Общая настройка `setupApp(app)`
В `backend/src/setup-app.ts`:
* `app.setGlobalPrefix('api');`
* `app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));`

### 3.5. Хелпер тестовой БД (`backend/test/helpers/test-db.ts`)
* Создаёт уникальную временную папку в `os.tmpdir()` (например, `nri-panel-test-<uuid>`).
* Формирует `DATABASE_URL = file:<tempDir>/test.sqlite`.
* Прогоняет `npx prisma migrate deploy` с этим `DATABASE_URL`.
* Предоставляет функцию `cleanup()`, удаляющую временную директорию со всеми файлами SQLite (`.sqlite`, `-wal`, `-shm`).

---

## 4. План интеграционных тестов

### Backend (`backend/test/task-01.e2e-spec.ts`)
1. **Healthcheck:** `GET /api/health` возвращает `200` и `{ status: 'ok', db: 'ok' }`.
2. **Чистая БД после миграций:** все таблицы (`Character`, `Skill`, `Spell`, `StatusEffect`, `InventoryItem`, `CharacterNote`, `PlayerNote`, `Quest`, `QuestStep`, `QuestAssignment`) созданы и содержат `0` записей.
3. **Прагмы SQLite:**
   * `PRAGMA journal_mode;` возвращает `'wal'`;
   * `PRAGMA foreign_keys;` возвращает `1` (или `1n`);
   * `PRAGMA busy_timeout;` возвращает `5000` (или `5000n`).
4. **Значения по умолчанию модели `Character`:** создание персонажа только с полем `name` выставляет `level = 1`, `strength = 1`, `agility = 1`, `magic = 1`, `unspentStatPoints = 0` и генерирует непустой уникальный `accessToken`.
5. **Каскадное удаление (`onDelete: Cascade`):**
   * Создаётся `Character` со связанными `Skill`, `Spell`, `StatusEffect`, `InventoryItem`, `CharacterNote`, `PlayerNote` и назначением `QuestAssignment` на `Quest` с `QuestStep`.
   * При удалении `Character` все его дочерние записи (`Skill`, `Spell`, `StatusEffect`, `InventoryItem`, `CharacterNote`, `PlayerNote`, `QuestAssignment`) автоматически удаляются из БД, а сам `Quest` остаётся.
   * При удалении `Quest` автоматически удаляются его `QuestStep`.

### Frontend (`frontend/src/__tests__/app.spec.ts`)
1. Приложение монтируется с Pinia и Vue Router и корректно рендерит базовый корневой компонент без ошибок.

---

## 5. Чеклист Definition of Done (для `docs/tasks/TASK-01-result.md`)

- [ ] Изучен план `docs/tasks/TASK-01.md`, созданы все предусмотренные файлы монорепозитория.
- [ ] Схема `backend/prisma/schema.prisma` полностью соответствует разделу 4 `SPEC.md` (включая `PlayerNote`), миграция `init` создана, предсозданных сид-данных нет.
- [ ] `npm run typecheck`, `npm run lint`, `npm run build` в корне проходят без ошибок для `backend` и `frontend`.
- [ ] Все интеграционные тесты `backend/test/task-01.e2e-spec.ts` (на реальной SQLite без моков) и smoke-тест `frontend` проходят успешно.
- [ ] Создан отчёт `docs/tasks/TASK-01-result.md` с выводом прогона тестов и подтверждением всех пунктов DoD.
