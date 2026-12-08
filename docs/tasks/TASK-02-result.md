# Отчёт по задаче TASK-02: Авторизация по токенам и базовый CRUD персонажей

## 1. Краткое резюме
* Реализован `AuthModule` с типами `AuthUser`/`UserRole`/`AuthenticatedRequest`, декораторами `@Public()`, `@Roles('GM' | 'PLAYER')`, `@CurrentUser()`, сервисом `AuthService` (переиспользуемый метод `resolveToken(token)` с чтением `process.env.GM_TOKEN` в рантайме и поиском `Character` по `accessToken`), а также глобальными `TokenGuard` (заголовок `X-Access-Token`) и `RolesGuard`, подключёнными через `APP_GUARD` в `AppModule` в строгом порядке `TokenGuard` -> `RolesGuard`.
* На `HealthController` добавлен декоратор `@Public()`, сохраняющий публичный доступ к `GET /api/health`.
* Реализован `CharactersModule`:
  * DTO `CreateCharacterDto` и `UpdateCharacterDto` с обрезкой пробелов и проверкой непустого имени (`@IsString() @IsNotEmpty()`) и строгой целочисленной валидацией `@IsInt()` (без `@Min(0)` / `@Min(1)`), разрешающей `0` и отрицательные целые значения для `level`, `strength`, `agility`, `magic`, `unspentStatPoints`.
  * `GmCharactersController` (`@Roles('GM')`): `GET /api/gm/characters` (сортировка `createdAt: 'asc'`, все связи), `POST /api/gm/characters` (`201`), `PATCH /api/gm/characters/:id` (`200`, `404`), `DELETE /api/gm/characters/:id` (`204`, `404`), `POST /api/gm/characters/:id/regenerate-token` (`200`, `@HttpCode(HttpStatus.OK)`, генерация криптостойкого `accessToken` через `randomBytes(24).toString('base64url')`, `404`).
  * `MeController` (`@Roles('PLAYER')`): `GET /api/me` (`200`), возвращающий лист текущего персонажа без поля `accessToken`, со всеми вложенными коллекциями и фильтрацией `notes` по `visibility IN ('ALL', 'OWNER_AND_GM')`; при запросе с `GM_TOKEN` возвращается `403 Forbidden`.
* Написаны реальные интеграционные тесты без моков в `backend/test/task-02.e2e-spec.ts` на изолированной временной SQLite БД по всем 6 пунктам плана.

---

## 2. Созданные и изменённые файлы

### Backend (`backend/`)
* `backend/src/auth/auth.types.ts` (создан)
* `backend/src/auth/public.decorator.ts` (создан)
* `backend/src/auth/roles.decorator.ts` (создан)
* `backend/src/auth/current-user.decorator.ts` (создан)
* `backend/src/auth/auth.service.ts` (создан)
* `backend/src/auth/token.guard.ts` (создан)
* `backend/src/auth/roles.guard.ts` (создан)
* `backend/src/auth/auth.module.ts` (создан)
* `backend/src/health/health.controller.ts` (изменён — добавлен `@Public()`)
* `backend/src/characters/dto/create-character.dto.ts` (создан)
* `backend/src/characters/dto/update-character.dto.ts` (создан)
* `backend/src/characters/characters.service.ts` (создан)
* `backend/src/characters/gm-characters.controller.ts` (создан)
* `backend/src/characters/me.controller.ts` (создан)
* `backend/src/characters/characters.module.ts` (создан)
* `backend/src/app.module.ts` (изменён — подключены `AuthModule`, `CharactersModule` и глобальные `APP_GUARD`: `TokenGuard`, `RolesGuard`)
* `backend/test/task-02.e2e-spec.ts` (создан)

### Отчётность
* `docs/tasks/TASK-02-result.md` (создан)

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
* Результат: **exit code 0**, оба пакета собраны без ошибок (`frontend`: 34 modules transformed, `dist/index.html`, `dist/assets/*.css`, `dist/assets/*.js`).

### Тесты (`npm run test:backend` и `npm test`)
* Команда `npm run test:backend`: **exit code 0** (`2 passed, 2 total` suites; `11 passed, 11 total` tests, `2.691 s`).
* Команда `npm test` (`npm run test:backend && npm run test:frontend`): **exit code 0**.
  * **Backend (`jest --config ./test/jest-e2e.json`):** `2 passed, 2 total` suites; `11 passed, 11 total` tests (`2.048 s`):
    * `test/task-01.e2e-spec.ts` — 5/5 passed (регрессий нет).
    * `test/task-02.e2e-spec.ts` — 6/6 passed:
      1. `1. Public access is preserved on GET /api/health without X-Access-Token` — passed
      2. `2. Returns 401 Unauthorized when X-Access-Token is missing, empty or invalid` — passed
      3. `3. Enforces strict role isolation with 403 Forbidden` — passed
      4. `4. GM CRUD characters: create, list, update (including 0 and negative ints), validation 400 and 404` — passed
      5. `5. GET /api/me returns only own character sheet without accessToken and filters notes` — passed
      6. `6. Regenerating token and deleting character revoke old accessToken immediately` — passed
  * **Frontend (`vitest run`):** `1 passed (1)` file, `1 passed (1)` test (`544 ms`):
    1. `App smoke test > mounts with Pinia and Vue Router and renders root view without errors` — passed

---

## 4. Чеклист Definition of Done (`docs/tasks/TASK-02.md`)

- [x] Изучен план `docs/tasks/TASK-02.md`, реализованы `AuthModule` и базовый `CharactersModule`.
- [x] Отрицательные и нулевые целые значения статов в `PATCH /api/gm/characters/:id` разрешены, нецелые и лишние поля отклоняются с `400`.
- [x] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [x] Проходят новые тесты `task-02.e2e-spec.ts` и регрессионные тесты `task-01.e2e-spec.ts`.
- [x] Создан отчёт `docs/tasks/TASK-02-result.md` с результатами тестов и подтверждением DoD.
