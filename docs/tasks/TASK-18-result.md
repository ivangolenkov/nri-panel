# TASK-18 — Результат выполнения

## 1. Краткое резюме
Реализован полноценный блок **«Отношения»** для отслеживания взаимоотношений с персонажами мира (`NPC`) и фракциями (`FACTION`) с целочисленным значением (`value`, допустимы положительные, нулевые и отрицательные числа):
* **БД и Prisma:** добавлен enum `RelationTargetKind` (`NPC` | `FACTION`), модель `Relation` с индексами (`characterId`, `isGlobal`) и каскадным удалением (`onDelete: Cascade`) при удалении персонажа; создана миграция `20261210154750_add_relations`.
* **Backend (`RelationsModule`):**
  * Эндпоинты ГМ (`@Roles('GM')`): `GET / POST / PATCH / DELETE /api/gm/relations*` для управления общими отношениями партии (`isGlobal: true`) и личными отношениями персонажей (`isGlobal: false, characterId`), включая смену принадлежности и целочисленную валидацию `@IsInt()`.
  * Эндпоинты игрока (`@Roles('PLAYER')`): `GET /api/relations` (общие отношения партии + собственные личные) и `POST / PATCH / DELETE /api/me/relations*` (управление только своими личными отношениями; `403 Forbidden` при попытке изменить/удалить общее отношение ГМ; `404 Not Found` при попытке изменить/удалить чужое личное отношение).
  * В `GET /api/party` добавлено поле `relations` (личные отношения сопартийцев) для отображения на странице партии.
  * Добавлен SSE-сигнал инвалидации `RELATIONS_UPDATED` (при всех мутациях отношений и удалении персонажа).
  * Экспорт и восстановление сессии JSON (`GET /api/gm/session/export`, `POST /api/gm/session/import`) дополнены поддержкой массива `relations` с сохранением обратной совместимости со снимками `version: 1` без `relations`.
* **Frontend (Vue 3):**
  * В панель игрока добавлена 4-я вкладка **«Отношения»** (`RelationsTab.vue`): фильтр по типу (`Все` / `Персонажи` / `Фракции`), раздел общих отношений партии (только чтение) и раздел «Мои отношения» (добавление, быстрые `-1`/`+1`, инлайн-редактирование, удаление с подтверждением, цветная индикация `+` / `0` / `-`).
  * В `PartyMemberCard.vue` добавлен блок «Отношения» сопартийца (только чтение) с автообновлением по SSE `RELATIONS_UPDATED`.
  * В панель ГМ добавлена 3-я вкладка **«Отношения»** (`GmRelationsTab.vue`): создание общих и личных отношений, фильтры по владельцу и типу, быстрые `-1`/`+1`, редактирование (включая перевод между партией и персонажем) и удаление с подтверждением.
  * В `GmSessionRestoreModal.vue` и уведомление `GmLayoutView.vue` добавлено отображение количества отношений.

---

## 2. Созданные и изменённые файлы

### Backend
* `backend/prisma/schema.prisma` (изменён)
* `backend/prisma/migrations/20261210154750_add_relations/migration.sql` (создан)
* `backend/src/events/events.types.ts` (изменён)
* `backend/src/events/events.service.ts` (изменён)
* `backend/src/relations/dto/create-gm-relation.dto.ts` (создан)
* `backend/src/relations/dto/update-gm-relation.dto.ts` (создан)
* `backend/src/relations/dto/create-player-relation.dto.ts` (создан)
* `backend/src/relations/dto/update-player-relation.dto.ts` (создан)
* `backend/src/relations/relations.service.ts` (создан)
* `backend/src/relations/gm-relations.controller.ts` (создан)
* `backend/src/relations/player-relations.controller.ts` (создан)
* `backend/src/relations/relations.module.ts` (создан)
* `backend/src/characters/characters.service.ts` (изменён)
* `backend/src/session/dto/import-session.dto.ts` (изменён)
* `backend/src/session/session.service.ts` (изменён)
* `backend/src/app.module.ts` (изменён)
* `backend/test/task-01.e2e-spec.ts` (изменён)
* `backend/test/task-05.e2e-spec.ts` (изменён)
* `backend/test/task-17.e2e-spec.ts` (изменён)
* `backend/test/task-18.e2e-spec.ts` (создан)

### Frontend
* `frontend/src/types/api.ts` (изменён)
* `frontend/src/utils/formatters.ts` (изменён)
* `frontend/src/services/api.ts` (изменён)
* `frontend/src/services/sse.ts` (изменён)
* `frontend/src/stores/player.ts` (изменён)
* `frontend/src/stores/gm.ts` (изменён)
* `frontend/src/components/player/RelationsTab.vue` (создан)
* `frontend/src/components/player/PartyMemberCard.vue` (изменён)
* `frontend/src/components/gm/GmRelationsTab.vue` (создан)
* `frontend/src/components/gm/GmSessionRestoreModal.vue` (изменён)
* `frontend/src/views/PlayerLayoutView.vue` (изменён)
* `frontend/src/views/GmLayoutView.vue` (изменён)
* `frontend/src/__tests__/relations.spec.ts` (создан)

### Документация
* `docs/tasks/TASK-18.md` (создан)
* `docs/tasks/TASK-18-result.md` (создан)
* `docs/tasks/README.md` (изменён)
* `SPEC.md` (изменён)
* `AGENTS.md` (изменён)

---

## 3. Результаты верификации

| Команда | Результат |
| :--- | :--- |
| `npm run typecheck` | PASS (`backend`: `tsc --noEmit`, `frontend`: `vue-tsc --noEmit`, 0 ошибок) |
| `npm run lint` | PASS (`backend` и `frontend` ESLint, 0 ошибок, 0 предупреждений) |
| `npm run build` | PASS (`nest build` + `vite build`, 106 модулей) |
| `npm run test:frontend` | PASS — **9/9** тестовых файлов, **41/41** тестов (включая `relations.spec.ts`: 3/3) |
| `npm run test --workspace=backend -- --testPathIgnorePatterns=task-12` | PASS — **11/11** интеграционных наборов, **50/50** тестов (включая `task-18.e2e-spec.ts`: 4/4) |

*(Docker/testcontainers suite `task-12.e2e-spec.ts` не запускался локально в данном прогоне, так как требует запущенного Docker-демона.)*

---

## 4. Чеклист Definition of Done
- [x] Добавлена модель `Relation` и enum `RelationTargetKind` в `schema.prisma`, создана и применена миграция Prisma.
- [x] Реализованы эндпоинты `/api/gm/relations*`, `/api/relations`, `/api/me/relations*` с полным соблюдением правил валидации (`@IsInt()`, включая отрицательные числа) и разграничением прав (игрок правит только свои личные отношения, не может править `isGlobal: true` и чужие).
- [x] В `GET /api/party` добавлены личные отношения сопартийцев; добавлен SSE-сигнал `RELATIONS_UPDATED` и поддержка `relations` в экспорте/восстановлении сессии JSON.
- [x] Реализованы вкладка «Отношения» у игрока (`RelationsTab.vue`), блок отношений сопартийцев в `PartyMemberCard.vue` и вкладка «Отношения» у ГМ (`GmRelationsTab.vue`).
- [x] Написаны и успешно проходят интеграционные тесты бэкенда (`task-18.e2e-spec.ts`) и UI-тесты фронтенда (`relations.spec.ts`), все ранее написанные тесты проходят без регрессий.
- [x] `npm run typecheck`, `npm run lint` и `npm run build` проходят без ошибок.
- [x] Обновлены `docs/tasks/README.md`, `SPEC.md`, `AGENTS.md` и создан отчёт `docs/tasks/TASK-18-result.md`.
