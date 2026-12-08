# Отчёт по задаче TASK-03: Механика уровней и атомарного распределения характеристик

## 1. Краткое резюме
* Добавлен DTO `SpendStatDto` (`backend/src/characters/dto/spend-stat.dto.ts`) с константой `ALLOWED_STATS = ['strength', 'agility', 'magic'] as const`, типом `StatName` и валидатором `@IsIn(ALLOWED_STATS)`.
* В `CharactersService` (`backend/src/characters/characters.service.ts`) реализованы методы:
  * `levelUp(id)` — атомарное увеличение `level` на `+1` и `unspentStatPoints` на `+1` через `prisma.character.update` (работает из нулевых и отрицательных значений, возвращает `404 Not Found` при отсутствии персонажа, отдаёт персонажа в формате ГМ со всеми связями);
  * `spendStat(characterId, stat)` — атомарное условное обновление через `prisma.character.updateMany({ where: { id: characterId, unspentStatPoints: { gt: 0 } }, data: { unspentStatPoints: { decrement: 1 }, ...STAT_INCREMENT_DATA[stat] } })`, при `result.count === 0` выбрасывается `BadRequestException` (`400 Bad Request`), при успехе возвращается актуальный лист персонажа через `findMe(characterId)` (формат `GET /api/me`).
* В `GmCharactersController` добавлен эндпоинт `POST /api/gm/characters/:id/level-up` (`@Roles('GM')`, `@HttpCode(HttpStatus.OK)`).
* В `MeController` добавлен эндпоинт `POST /api/me/spend-stat` (`@Roles('PLAYER')`, `@HttpCode(HttpStatus.OK)`).
* Написаны реальные интеграционные тесты без моков в `backend/test/task-03.e2e-spec.ts` на изолированной временной SQLite БД по всем 4 пунктам плана `TASK-03.md`, включая тест конкурентных параллельных запросов (`Promise.all` из 5 запросов при `unspentStatPoints = 1`).

---

## 2. Созданные и изменённые файлы

### Backend (`backend/`)
* `backend/src/characters/dto/spend-stat.dto.ts` (создан)
* `backend/src/characters/characters.service.ts` (изменён — добавлены `levelUp` и `spendStat`)
* `backend/src/characters/gm-characters.controller.ts` (изменён — добавлен `POST /api/gm/characters/:id/level-up`)
* `backend/src/characters/me.controller.ts` (изменён — добавлен `POST /api/me/spend-stat`)
* `backend/test/task-03.e2e-spec.ts` (создан)

### Отчётность
* `docs/tasks/TASK-03-result.md` (создан)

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
* Команда `npm run test:backend`: **exit code 0** (`3 passed, 3 total` suites; `15 passed, 15 total` tests, `2.263 s`).
* Команда `npm test` (`npm run test:backend && npm run test:frontend`): **exit code 0**.
  * **Backend (`jest --config ./test/jest-e2e.json`):** `3 passed, 3 total` suites; `15 passed, 15 total` tests (`2.123 s`):
    * `test/task-01.e2e-spec.ts` — 5/5 passed (регрессий нет).
    * `test/task-02.e2e-spec.ts` — 6/6 passed (регрессий нет).
    * `test/task-03.e2e-spec.ts` — 4/4 passed:
      1. `1. Enforces auth (401) and role isolation (403) on level-up and spend-stat` — passed
      2. `2. GM level-up atomically increments level and unspentStatPoints (including accumulation, negative values and 404)` — passed
      3. `3. Player spend-stat updates strength/agility/magic, returns /api/me format and rejects invalid payloads or empty points with 400` — passed
      4. `4. Concurrent spend-stat requests prevent race conditions (1 succeeds with 200, 4 fail with 400)` — passed
  * **Frontend (`vitest run`):** `1 passed (1)` file, `1 passed (1)` test (`437ms`):
    1. `App smoke test > mounts with Pinia and Vue Router and renders root view without errors` — passed

---

## 4. Чеклист Definition of Done (`docs/tasks/TASK-03.md`)

- [x] Изучен план `docs/tasks/TASK-03.md`, реализованы `level-up` и атомарный `spend-stat`.
- [x] Конкурентный тест параллельных запросов подтверждает отсутствие race condition на реальной SQLite БД.
- [x] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [x] Проходят тесты `task-03.e2e-spec.ts` и все тесты предыдущих задач (`TASK-01`–`TASK-02`).
- [x] Создан отчёт `docs/tasks/TASK-03-result.md` с результатами тестов и подтверждением DoD.
