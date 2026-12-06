# TASK-05: Заметки мастера (4 уровня видимости), Блокнот игрока и вкладка «Партия»

## 1. Цель и границы задачи

**Цель:** реализовать мастерскую систему заметок о персонаже (`CharacterNote`) со строгой серверной фильтрацией по 4 уровням видимости, личный **Блокнот игрока** (`PlayerNote`: полный CRUD у владельца, `read-only` у мастера, закрыто от других игроков) и эндпоинт вкладки «Партия» (`GET /api/party`).

### Входит в задачу
* **Мастерские заметки (`CharacterNote`, `@Roles('GM')`):**
  * `POST /api/gm/characters/:id/notes` (`visibility` по умолчанию `GM_ONLY`);
  * `PATCH /api/gm/notes/:noteId` (`title`, `content`, `visibility`);
  * `PATCH /api/gm/notes/:noteId/visibility` (`visibility`);
  * `DELETE /api/gm/notes/:noteId` (`204 No Content`).
* **Блокнот игрока (`PlayerNote`, `@Roles('PLAYER')`):**
  * `POST /api/me/player-notes`;
  * `PATCH /api/me/player-notes/:noteId` (только собственные заметки);
  * `DELETE /api/me/player-notes/:noteId` (`204 No Content`, только собственные заметки).
* **Просмотр Блокнота игрока мастером (`read-only`):**
  * Включение массива `playerNotes` в ответ `GET /api/gm/characters` без каких-либо эндпоинтов модификации `PlayerNote` для роли `GM`.
* **Вкладка «Партия» (`GET /api/party`, `@Roles('PLAYER')`):**
  * Возвращает остальных персонажей партии без приватных полей листа, но с их `statusEffects` и отфильтрованными мастерскими заметками (`ALL` и `OTHERS_AND_GM`), включая поле `visibility`.
* Исчерпывающие интеграционные тесты матрицы видимости и прав доступа `task-05.e2e-spec.ts`.

### Не входит в задачу
* Квесты и шаги (`TASK-06`).
* SSE-сигналы при изменении заметок и блокнота (`TASK-07`).

---

## 2. Список создаваемых / изменяемых файлов

* `backend/src/notes/dto/character-note.dto.ts`
* `backend/src/notes/dto/update-note-visibility.dto.ts`
* `backend/src/notes/dto/player-note.dto.ts`
* `backend/src/notes/notes.service.ts`
* `backend/src/notes/gm-notes.controller.ts`
* `backend/src/notes/player-notes.controller.ts`
* `backend/src/notes/notes.module.ts`
* `backend/src/characters/party.controller.ts`
* `backend/src/characters/characters.service.ts` (проверка фильтрации `notes`, выдачи `playerNotes` и метода `getPartyForCharacter`)
* `backend/src/app.module.ts`
* `backend/test/task-05.e2e-spec.ts`

---

## 3. Детальный план реализации и контракты

### 3.1. Мастерские заметки (`CharacterNote`)
* `POST /api/gm/characters/:id/notes` (`201 Created`):
  * `title`: `@IsString() @IsNotEmpty()`
  * `content?`: `@IsOptional() @IsString()` (по умолчанию `""`)
  * `visibility?`: `@IsOptional() @IsEnum(Visibility)` (по умолчанию `GM_ONLY`)
* `PATCH /api/gm/notes/:noteId` (`200 OK`): опциональные `title`, `content`, `visibility`.
* `PATCH /api/gm/notes/:noteId/visibility` (`200 OK`): обязательное поле `visibility` (`@IsEnum(Visibility)`).
* `DELETE /api/gm/notes/:noteId` (`204 No Content`).

### 3.2. Серверная матрица видимости `CharacterNote`
* **`GET /api/gm/characters` (`GM`):** возвращаются все 4 типа (`ALL`, `OWNER_AND_GM`, `OTHERS_AND_GM`, `GM_ONLY`).
* **`GET /api/me` (`PLAYER` — владелец):** возвращаются **только** заметки с `visibility` в `['ALL', 'OWNER_AND_GM']`. Заметки `OTHERS_AND_GM` и `GM_ONLY` полностью исключаются из ответа. Поле `visibility` присутствует в каждом возвращённом объекте заметки (чтобы игрок знал, видна ли заметка всей группе или только ему и ГМ).
* **`GET /api/party` (`PLAYER` — сопартиец):** у каждого другого персонажа возвращаются **только** заметки с `visibility` в `['ALL', 'OTHERS_AND_GM']` (включая поле `visibility`). Заметки `OWNER_AND_GM` и `GM_ONLY` полностью исключаются.

### 3.3. Блокнот игрока (`PlayerNote`)
* `POST /api/me/player-notes` (`201 Created`, `@Roles('PLAYER')`):
  * `title`: `@IsString() @IsNotEmpty()`
  * `content?`: `@IsOptional() @IsString()` (по умолчанию `""`)
  * Привязывается к `currentUser.characterId`.
* `PATCH /api/me/player-notes/:noteId` (`200 OK`, `@Roles('PLAYER')`):
  * Ищет заметку по `id`. Если заметка не существует **или** `note.characterId !== currentUser.characterId` — возвращает `404 Not Found`.
* `DELETE /api/me/player-notes/:noteId` (`204 No Content`, `@Roles('PLAYER')`):
  * Аналогичная проверка принадлежности текущему персонажу (`404 Not Found` для чужих или несуществующих ID).
* **Доступ ГМ к блокноту:**
  * ГМ получает `403 Forbidden` при попытке вызвать `POST / PATCH / DELETE /api/me/player-notes*`.
  * При этом в `GET /api/gm/characters` у каждого персонажа присутствует массив `playerNotes` (отсортированный по `createdAt: 'desc'`) для чтения.

### 3.4. Контракт `GET /api/party` (`@Roles('PLAYER')`, `200 OK`)
* Возвращает массив остальных персонажей (`id !== currentUser.characterId`), отсортированный по `createdAt: 'asc'`.
* Строгий состав полей каждого элемента (через `select` в Prisma):
  ```json
  {
    "id": "...",
    "name": "...",
    "avatarUrl": null,
    "level": 1,
    "statusEffects": [...],
    "notes": [
      {
        "id": "...",
        "title": "...",
        "content": "...",
        "visibility": "ALL",
        "createdAt": "...",
        "updatedAt": "..."
      }
    ]
  }
  ```
* Поля `accessToken`, `strength`, `agility`, `magic`, `unspentStatPoints`, `skills`, `spells`, `inventory`, `playerNotes` в ответ **не попадают**.

---

## 4. План интеграционных тестов (`backend/test/task-05.e2e-spec.ts`)

1. **Полная проверка матрицы из 4 уровней `Visibility`:**
   * Создаются 2 персонажа (`Игрок А` и `Игрок Б`). У `Игрока А` мастер создаёт 4 заметки по одной каждого типа (`ALL`, `OWNER_AND_GM`, `OTHERS_AND_GM`, `GM_ONLY`).
   * `GET /api/gm/characters` видит все 4 заметки.
   * `Игрок А` в `GET /api/me` видит ровно 2 заметки (`ALL`, `OWNER_AND_GM`) вместе с их полем `visibility`, и не видит `OTHERS_AND_GM` и `GM_ONLY`.
   * `Игрок Б` в `GET /api/party` у карточки `Игрока А` видит ровно 2 заметки (`ALL`, `OTHERS_AND_GM`) вместе с их полем `visibility`, и не видит `OWNER_AND_GM` и `GM_ONLY`.
2. **Динамическая смена видимости (`PATCH /api/gm/notes/:noteId/visibility`):**
   * Переключение заметки из `GM_ONLY` в `OWNER_AND_GM`, затем в `OTHERS_AND_GM` мгновенно меняет выдачу `GET /api/me` и `GET /api/party`.
3. **Изоляция `GET /api/party`:**
   * Запрашивающий игрок не присутствует в собственном списке `/api/party`.
   * В объектах сопартийцев отсутствуют `accessToken`, статы, навыки, заклинания, инвентарь и `playerNotes`.
   * Вызов `GET /api/party` с `GM_TOKEN` возвращает `403`.
4. **Блокнот игрока (`PlayerNote`) и read-only для ГМ:**
   * `Игрок А` создаёт, редактирует и удаляет заметки своего блокнота (`201`, `200`, `204`) и видит их в `GET /api/me`.
   * `Игрок Б` пытается отредактировать или удалить заметку блокнота `Игрока А` -> `404` (запись остаётся нетронутой).
   * `Игрок Б` не видит блокнот `Игрока А` в `GET /api/party`.
   * `GM` видит заметки блокнота `Игрока А` в `GET /api/gm/characters`, но получает `403` при любой попытке вызвать `POST / PATCH / DELETE /api/me/player-notes*`.

---

## 5. Чеклист Definition of Done (для `docs/tasks/TASK-05-result.md`)

- [ ] Изучен план `docs/tasks/TASK-05.md`, реализованы `CharacterNote`, `PlayerNote` и `GET /api/party`.
- [ ] Строго проверены все 4 режима видимости мастерских заметок и read-only режим блокнота игрока для ГМ.
- [ ] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [ ] Проходят тесты `task-05.e2e-spec.ts` и все тесты задач `TASK-01`–`TASK-04`.
- [ ] Создан отчёт `docs/tasks/TASK-05-result.md` с результатами тестов и подтверждением DoD.
