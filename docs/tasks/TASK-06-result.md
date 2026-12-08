# Отчёт по задаче TASK-06: Квесты, ступенчатые шаги и назначения

## 1. Краткое резюме
* Реализован модуль `QuestsModule` (`backend/src/quests/quests.module.ts`), сервис `QuestsService` (`backend/src/quests/quests.service.ts`) и два контроллера:
  * `GmQuestsController` (`backend/src/quests/gm-quests.controller.ts`, `@Roles('GM')`):
    * `GET /api/gm/quests` (`200 OK`) — возвращает все квесты (сортировка `createdAt: 'desc'`) с массивом `characterIds: string[]` и полным списком шагов `steps` (включая скрытые, сортировка `sortOrder: 'asc'`).
    * `POST /api/gm/quests` (`201 Created`) — создание квеста с `title`, опциональными `description`, `status`, `isGlobal` и `characterIds`; выполняется дедупликация `characterIds` через `Set` и проверка существования всех персонажей (при отсутствии хотя бы одного — `400 Bad Request`).
    * `PATCH /api/gm/quests/:id` (`200 OK`) — обновление полей квеста и (при передаче `characterIds`) атомарная перезапись `QuestAssignment` в `prisma.$transaction`; изменение `Quest.status` не затрагивает статусы шагов `QuestStep`.
    * `DELETE /api/gm/quests/:id` (`204 No Content`) — удаление квеста с каскадным удалением шагов и назначений.
    * `POST /api/gm/quests/:id/steps` (`201 Created`) — создание шага с автоматическим `sortOrder = max(sortOrder) + 1` (или `0` для первого шага) либо явным целым `sortOrder` (включая `0` и отрицательные значения через `@IsInt()` без `@Min()`).
    * `PATCH /api/gm/steps/:stepId` (`200 OK`) — редактирование `title`, `status`, `isHidden`, `sortOrder` шага.
    * `DELETE /api/gm/steps/:stepId` (`204 No Content`) — удаление шага.
    * `PATCH /api/gm/quests/:id/steps/reorder` (`200 OK`) — проверка существования квеста (`404` при отсутствии), отсутствия дубликатов и точного совпадения `stepIds` со всеми шагами квеста (иначе `400 Bad Request`), транзакционное обновление `sortOrder = index` и возврат отсортированного списка шагов.
  * `PlayerQuestsController` (`backend/src/quests/player-quests.controller.ts`, `@Roles('PLAYER')`):
    * `GET /api/quests` (`200 OK`, `403 Forbidden` для `GM`) — выборка квестов по `OR: [{ isGlobal: true }, { assignments: { some: { characterId } } }]` (сортировка `createdAt: 'desc'`), фильтрация шагов по `isHidden: false` и сортировка по `sortOrder: 'asc'`, без полей `isHidden` и `characterIds`; квесты без открытых шагов возвращаются с `steps: []`.
* Созданы DTO-классы с валидацией: `CreateQuestDto`, `UpdateQuestDto`, `CreateQuestStepDto`, `UpdateQuestStepDto`, `ReorderQuestStepsDto`.
* Модуль `QuestsModule` подключён в `AppModule` (`backend/src/app.module.ts`).
* Написан полный набор реальных интеграционных тестов без моков в `backend/test/task-06.e2e-spec.ts` на изолированной временной SQLite БД по всем 5 пунктам плана из `docs/tasks/TASK-06.md`.

---

## 2. Созданные и изменённые файлы

### Backend (`backend/`)
* `backend/src/quests/dto/create-quest.dto.ts` (создан)
* `backend/src/quests/dto/update-quest.dto.ts` (создан)
* `backend/src/quests/dto/create-quest-step.dto.ts` (создан)
* `backend/src/quests/dto/update-quest-step.dto.ts` (создан)
* `backend/src/quests/dto/reorder-quest-steps.dto.ts` (создан)
* `backend/src/quests/quests.service.ts` (создан)
* `backend/src/quests/gm-quests.controller.ts` (создан)
* `backend/src/quests/player-quests.controller.ts` (создан)
* `backend/src/quests/quests.module.ts` (создан)
* `backend/src/app.module.ts` (изменён — импортирован `QuestsModule`)
* `backend/test/task-06.e2e-spec.ts` (создан)

### Отчётность
* `docs/tasks/TASK-06-result.md` (создан)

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
* Результат: **exit code 0**, оба пакета собраны без ошибок (`frontend`: 34 modules transformed, `dist/index.html`, `dist/assets/index-BXnqo7yu.css`, `dist/assets/index-Cgd9D5-6.js`).

### Тесты (`npm run test:backend` и `npm test`)
* Команда `npm run test:backend`: **exit code 0** (`6 passed, 6 total` suites; `30 passed, 30 total` tests, `3.023 s`).
* Команда `npm test` (`npm run test:backend && npm run test:frontend`): **exit code 0**.
  * **Backend (`jest --config ./test/jest-e2e.json`):** `6 passed, 6 total` suites; `30 passed, 30 total` tests (`2.597 s`):
    * `test/task-01.e2e-spec.ts` — passed (регрессий нет).
    * `test/task-02.e2e-spec.ts` — passed (регрессий нет).
    * `test/task-03.e2e-spec.ts` — passed (регрессий нет).
    * `test/task-04.e2e-spec.ts` — passed (регрессий нет).
    * `test/task-05.e2e-spec.ts` — passed (регрессий нет).
    * `test/task-06.e2e-spec.ts` — 5/5 passed:
      1. `1. Enforces role-based authorization on GM and player quest endpoints` — passed
      2. `2. Filters quests by isGlobal and QuestAssignment, validates characterIds, and cascades on delete` — passed
      3. `3. Hides isHidden steps from players and returns quests with 0 visible steps as steps: []` — passed
      4. `4. Keeps quest status and step statuses completely independent` — passed
      5. `5. Reorders steps atomically and validates stepIds mismatches, duplicates, and foreign steps` — passed
  * **Frontend (`vitest run`):** `1 passed (1)` file, `1 passed (1)` test (`553ms`):
    1. `App smoke test > mounts with Pinia and Vue Router and renders root view without errors` — passed

---

## 4. Чеклист Definition of Done (`docs/tasks/TASK-06.md`)

- [x] Изучен план `docs/tasks/TASK-06.md`, реализованы модули квестов, шагов и назначений.
- [x] Подтверждены фильтрация `isHidden`, показ квестов без открытых шагов и независимость статусов.
- [x] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [x] Проходят тесты `task-06.e2e-spec.ts` и все тесты задач `TASK-01`–`TASK-05`.
- [x] Создан отчёт `docs/tasks/TASK-06-result.md` с результатами тестов и подтверждением DoD.
