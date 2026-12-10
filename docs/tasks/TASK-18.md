# TASK-18: Отношения с персонажами и фракциями мира (World Relations)

## 1. Цель задачи
Добавить в NRI Panel полноценный блок **«Отношения»** для отслеживания репутации и взаимоотношений с персонажами мира (NPC) и фракциями. Значение отношения выражается целым числом (`Int`, допустимы отрицательные, нулевые и положительные значения, где `+` — дружелюбные отношения, `0` — нейтральные, `-` — враждебность).

Отношения доступны в отдельной вкладке **«Отношения»** (у игрока и у ГМ), а личные отношения сопартийцев также видны всем игрокам на вкладке **«Партия»**. Игрок может создавать, редактировать и удалять собственные личные отношения, но общие отношения партии (`isGlobal: true`), заданные мастером, доступны игроку только для чтения.

---

## 2. Границы и требования

### 2.1. Модель данных (Prisma + SQLite)
* Enum `RelationTargetKind`:
  * `NPC` — персонаж мира;
  * `FACTION` — фракция.
* Модель `Relation`:
  * `id: String @id @default(cuid())`
  * `kind: RelationTargetKind @default(NPC)`
  * `name: String` — название персонажа/фракции
  * `comment: String @default("")` — комментарий / описание отношений
  * `value: Int @default(0)` — целочисленное значение отношения (положительное — дружелюбие, `0` — нейтрально, отрицательное — враждебность)
  * `isGlobal: Boolean @default(false)` — `true` для общих отношений партии (управляет только ГМ), `false` для личных отношений персонажа
  * `characterId: String?` — ссылка на владельца (`Character`, `onDelete: Cascade`); `null`, если `isGlobal === true`; обязательна, если `isGlobal === false`
  * `createdAt: DateTime @default(now())`
  * `updatedAt: DateTime @updatedAt`
  * Индексы `@@index([characterId])`, `@@index([isGlobal])`.
* Обратная связь `relations Relation[]` в модели `Character`.
* При удалении персонажа его личные отношения каскадно удаляются (`onDelete: Cascade`), а общие отношения партии (`isGlobal: true`, `characterId: null`) сохраняются.
* **Числовая валидация:** поле `value` валидируется **только** через `@IsInt()` (без `@Min(0)` — отрицательные и нулевые значения являются штатной игровой ситуацией).

### 2.2. Права доступа и контракты API

#### Гейммастер (`@Roles('GM')`, `403 Forbidden` для `PLAYER`, `401` без токена)
* `GET /api/gm/relations` — возвращает все отношения в кампании (и общие `isGlobal: true`, и личные всех персонажей `isGlobal: false`).
* `POST /api/gm/relations` — создание отношения:
  * поля: `kind` (`'NPC' | 'FACTION'`, default `'NPC'`), `name` (непустая строка), `comment` (опциональная строка, default `""`), `value` (`@IsInt()`, default `0`), `isGlobal` (boolean, default `false`), `characterId` (`string | null`, опционально).
  * правила целостности:
    * при `isGlobal: true` поле `characterId` не должно быть задано (или равно `null`), иначе `400 Bad Request`;
    * при `isGlobal: false` поле `characterId` обязательно и должно ссылаться на существующего персонажа, иначе `400 Bad Request`.
* `PATCH /api/gm/relations/:relationId` — обновление любого отношения (включая изменение `value`, `kind`, `name`, `comment`, а также перевод между общим `isGlobal: true` и личным `isGlobal: false` + `characterId`). Несуществующий ID -> `404 Not Found`.
* `DELETE /api/gm/relations/:relationId` — удаление любого отношения (`204 No Content`; несуществующий ID -> `404 Not Found`).

#### Игрок (`@Roles('PLAYER')`, `403 Forbidden` для `GM`, `401` без токена)
* `GET /api/relations` — возвращает:
  * все общие отношения партии (`isGlobal: true`);
  * личные отношения текущего игрока (`isGlobal: false`, `characterId === user.characterId`).
* `POST /api/me/relations` — создание личного отношения текущего игрока (`kind?`, `name`, `comment?`, `value?`). Сервер принудительно выставляет `isGlobal = false` и `characterId = user.characterId` (попытка передать `isGlobal` или `characterId` отклоняется `ValidationPipe` с `400 Bad Request`).
* `PATCH /api/me/relations/:relationId` — редактирование только своего личного отношения (`kind?`, `name?`, `comment?`, `value?`):
  * если запись не найдена -> `404 Not Found`;
  * если запись является общей (`isGlobal === true`) -> `403 Forbidden`;
  * если запись принадлежит другому персонажу (`characterId !== user.characterId`) -> `404 Not Found`.
* `DELETE /api/me/relations/:relationId` — удаление только своего личного отношения (`204 No Content`; `403 Forbidden` для `isGlobal === true`, `404 Not Found` для несуществующей или чужой записи).
* `GET /api/party` — в карточку каждого сопартийца (`PartyMember`) добавляется поле `relations` со всеми личными отношениями этого персонажа (`isGlobal: false`, `characterId === member.id`), чтобы все игроки видели отношения друг друга на странице партии.

### 2.3. Real-time синхронизация по SSE и экспорт/восстановление сессии
* В `SseEventPayload` добавляется сигнал инвалидации `{ type: 'RELATIONS_UPDATED' }` (без приватного payload).
* Все мутации отношений (как ГМ, так и игрока), а также удаление персонажа (`CharactersService.remove`) отправляют `RELATIONS_UPDATED`.
* При `RELATIONS_UPDATED`:
  * `usePlayerStore` молча перезагружает `loadParty({ silent: true })` (чтобы на вкладке «Партия» сразу обновлялись отношения сопартийцев) и `loadRelations({ silent: true })` (если вкладка уже инициализирована).
  * `useGmStore` молча перезагружает `loadRelations({ silent: true })` (если вкладка уже инициализирована).
* При `SESSION_RESTORED` оба стора дополнительно обновляют `relations`.
* **Сессия JSON (`TASK-17`):**
  * `GET /api/gm/session/export` включает массив `relations` в `SessionSnapshotV1`.
  * `POST /api/gm/session/import` принимает опциональный массив `relations` (сохраняя обратную совместимость со снимками без `relations`), валидирует уникальность ID и ссылочную целостность (`isGlobal` / `characterId`), атомарно заменяет таблицу `Relation` в транзакции и возвращает `counts.relations`.

### 2.4. Frontend (Vue 3)
* **Панель игрока (`PlayerLayoutView.vue`):**
  * Новая 4-я вкладка **«Отношения»** (`Персонаж`, `Партия`, `Квесты`, `Отношения`).
  * Компонент `RelationsTab.vue`:
    * Фильтр по типу: *Все / Персонажи / Фракции*.
    * Раздел **«Отношения партии (назначены ГМ)»** — отображение общих отношений (`isGlobal: true`) строго для чтения с бейджем «Вся партия», типом (Персонаж/Фракция), цветовой индикацией числа (`+` зелёный, `0` нейтральный, `-` красный) и комментарием.
    * Раздел **«Мои отношения»** — форма добавления нового отношения (тип, название, значение, комментарий), быстрые кнопки `-1` / `+1` на карточке, инлайн-редактирование и удаление с подтверждением.
  * Вкладка **«Партия» (`PartyMemberCard.vue`):**
    * Блок **«Отношения»** внутри карточки каждого сопартийца (только чтение): список личных отношений сопартийца с типом, названием, цветным значением и комментарием.
* **Панель гейммастера (`GmLayoutView.vue`):**
  * Новая 3-я вкладка **«Отношения»** (`Персонажи`, `Квесты`, `Отношения`).
  * Компонент `GmRelationsTab.vue`:
    * Фильтры по принадлежности (*Все / Вся партия / конкретный персонаж*) и по типу (*Все / Персонажи / Фракции*).
    * Форма создания отношения с выбором: «Для всей партии» (`isGlobal: true`) или конкретный персонаж (`characterId`), типом (`NPC` / `FACTION`), названием, числом (включая отрицательные) и комментарием.
    * Карточки отношений с бейджем принадлежности («Вся партия» или имя персонажа), быстрыми кнопками `-1` / `+1`, полным редактированием (включая смену принадлежности) и удалением с подтверждением.
  * `GmSessionRestoreModal.vue` и уведомление о восстановлении отображают количество отношений в предпросмотре и результате.

---

## 3. Затрагиваемые файлы

### Backend
* `backend/prisma/schema.prisma` + новая миграция Prisma (`add_relations`)
* `backend/src/events/events.types.ts`, `backend/src/events/events.service.ts`
* `backend/src/relations/dto/create-gm-relation.dto.ts`
* `backend/src/relations/dto/update-gm-relation.dto.ts`
* `backend/src/relations/dto/create-player-relation.dto.ts`
* `backend/src/relations/dto/update-player-relation.dto.ts`
* `backend/src/relations/relations.service.ts`
* `backend/src/relations/gm-relations.controller.ts`
* `backend/src/relations/player-relations.controller.ts`
* `backend/src/relations/relations.module.ts`
* `backend/src/characters/characters.service.ts` (включение `relations` в `getPartyForCharacter`, эмиссия `emitRelationsUpdated()` при удалении персонажа)
* `backend/src/session/dto/import-session.dto.ts`, `backend/src/session/session.service.ts`
* `backend/src/app.module.ts`
* `backend/test/task-01.e2e-spec.ts` (актуализация списка таблиц и каскадного удаления)
* `backend/test/task-18.e2e-spec.ts` (интеграционные тесты `TASK-18`)

### Frontend
* `frontend/src/types/api.ts`
* `frontend/src/utils/formatters.ts`
* `frontend/src/services/api.ts`, `frontend/src/services/sse.ts`
* `frontend/src/stores/player.ts`, `frontend/src/stores/gm.ts`
* `frontend/src/components/player/RelationsTab.vue`
* `frontend/src/components/player/PartyMemberCard.vue`
* `frontend/src/components/gm/GmRelationsTab.vue`
* `frontend/src/components/gm/GmSessionRestoreModal.vue`
* `frontend/src/views/PlayerLayoutView.vue`, `frontend/src/views/GmLayoutView.vue`
* `frontend/src/__tests__/relations.spec.ts`

### Документация
* `docs/tasks/TASK-18.md`, `docs/tasks/TASK-18-result.md`, `docs/tasks/README.md`, `SPEC.md`, `AGENTS.md`.

---

## 4. План интеграционного тестирования

### Backend (`backend/test/task-18.e2e-spec.ts`)
1. **Авторизация и изоляция ролей:**
   * `401 Unauthorized` без токена / с невалидным токеном на `/api/relations`, `/api/me/relations`, `/api/gm/relations`.
   * `403 Forbidden` для `PLAYER` на `/api/gm/relations*`.
   * `403 Forbidden` для `GM` на `GET /api/relations` и `/api/me/relations*`.
2. **CRUD для ГМ:**
   * Создание общего отношения (`isGlobal: true`) и личного отношения персонажа (`isGlobal: false, characterId`), включая отрицательные (`-5`), нулевые (`0`) и положительные (`+7`) значения, оба типа (`NPC` и `FACTION`).
   * Валидация ошибок `400 Bad Request`: `isGlobal: true` с непустым `characterId`; `isGlobal: false` без `characterId` или с несуществующим `characterId`; нецелое `value` (`1.5`); пустое `name`; неверный `kind`.
   * Редактирование (включая смену значения на отрицательное и перевод между `isGlobal: true` и личным персонажем) и удаление (`204`).
3. **CRUD и права для игрока + вкладка «Партия»:**
   * `GET /api/relations` возвращает общие отношения партии + личные отношения самого игрока (и не включает личные отношения других игроков).
   * `GET /api/party` возвращает личные отношения всех сопартийцев (и не включает общие отношения партии в `member.relations`).
   * `POST /api/me/relations` создаёт личное отношение текущего игрока (отклоняет попытку передать `isGlobal` или `characterId` с `400`).
   * `PATCH` / `DELETE /api/me/relations/:id`:
     * успешно редактирует/удаляет своё личное отношение (включая отрицательные значения);
     * попытка изменить или удалить общее отношение ГМ (`isGlobal: true`) возвращает `403 Forbidden`;
     * попытка изменить или удалить личное отношение другого персонажа возвращает `404 Not Found`.
4. **Каскадное удаление, SSE и экспорт/импорт сессии:**
   * Удаление персонажа каскадно удаляет его личные отношения, сохраняя общие (`isGlobal: true`).
   * Мутации отношений (и ГМ, и игрока) отправляют SSE-сигнал `RELATIONS_UPDATED`.
   * `GET /api/gm/session/export` и `POST /api/gm/session/import` корректно сохраняют и восстанавливают общие и личные отношения (включая отрицательные значения), а старые снимки без поля `relations` импортируются без ошибок.

### Frontend (`frontend/src/__tests__/relations.spec.ts`)
1. **Игрок — вкладка «Отношения»:**
   * Отображение общих отношений партии (только чтение, без кнопок редактирования/удаления) и личных отношений с цветным форматированием (`+`, `0`, `-`) и фильтром по типу (`Персонажи` / `Фракции`).
   * Создание нового личного отношения (включая отрицательное значение), быстрое изменение `-1`/`+1`, редактирование и удаление.
   * Живое обновление при SSE `RELATIONS_UPDATED`.
2. **Игрок — вкладка «Партия»:**
   * Отображение личных отношений сопартийцев внутри `PartyMemberCard.vue` (только чтение) и обновление по SSE `RELATIONS_UPDATED`.
3. **ГМ — вкладка «Отношения»:**
   * Создание общего отношения партии и личного отношения персонажа, фильтрация по принадлежности и типу, быстрые `-1`/`+1`, редактирование и удаление.
   * Живое обновление при SSE `RELATIONS_UPDATED`.

---

## 5. Чеклист Definition of Done
- [ ] Добавлена модель `Relation` и enum `RelationTargetKind` в `schema.prisma`, создана и применена миграция Prisma.
- [ ] Реализованы эндпоинты `/api/gm/relations*`, `/api/relations`, `/api/me/relations*` с полным соблюдением правил валидации (`@IsInt()`, включая отрицательные числа) и разграничением прав (игрок правит только свои личные отношения, не может править `isGlobal: true` и чужие).
- [ ] В `GET /api/party` добавлены личные отношения сопартийцев; добавлен SSE-сигнал `RELATIONS_UPDATED` и поддержка `relations` в экспорте/восстановлении сессии JSON.
- [ ] Реализованы вкладка «Отношения» у игрока (`RelationsTab.vue`), блок отношений сопартийцев в `PartyMemberCard.vue` и вкладка «Отношения» у ГМ (`GmRelationsTab.vue`).
- [ ] Написаны и успешно проходят интеграционные тесты бэкенда (`task-18.e2e-spec.ts`) и UI-тесты фронтенда (`relations.spec.ts`), все ранее написанные тесты проходят без регрессий.
- [ ] `npm run typecheck`, `npm run lint` и `npm run build` проходят без ошибок.
- [ ] Обновлены `docs/tasks/README.md`, `SPEC.md`, `AGENTS.md` и создан отчёт `docs/tasks/TASK-18-result.md`.
