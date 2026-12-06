# TASK-06: Квесты, ступенчатые шаги и назначения

## 1. Цель и границы задачи

**Цель:** реализовать систему квестов (`Quest`), ступенчатых шагов (`QuestStep` с поддержкой `sortOrder`, `isHidden` и пересортировки `reorder`) и назначений квестов всей партии (`isGlobal: true`) либо выбранным персонажам (`QuestAssignment`), а также клиентский эндпоинт журнала квестов `GET /api/quests`.

### Входит в задачу
* **Мастерские эндпоинты квестов (`@Roles('GM')`):**
  * `GET /api/gm/quests` — все квесты со всеми шагами (включая скрытые) и списком назначенных `characterIds`;
  * `POST /api/gm/quests` — создание квеста с опциональным `characterIds: string[]`;
  * `PATCH /api/gm/quests/:id` — редактирование заголовка, описания, статуса, `isGlobal` и перезапись `characterIds: string[]`;
  * `DELETE /api/gm/quests/:id` (`204 No Content`, каскадное удаление шагов и назначений).
* **Мастерские эндпоинты шагов (`@Roles('GM')`):**
  * `POST /api/gm/quests/:id/steps` — добавление шага (автоматический `sortOrder` в конец списка, если не передан явно);
  * `PATCH /api/gm/steps/:stepId` — редактирование заголовка, статуса, `isHidden`, `sortOrder`;
  * `DELETE /api/gm/steps/:stepId` (`204 No Content`);
  * `PATCH /api/gm/quests/:id/steps/reorder` — атомарное обновление порядка шагов по массиву `stepIds`.
* **Эндпоинт игрока (`@Roles('PLAYER')`):**
  * `GET /api/quests` — глобальные и назначенные текущему персонажу квесты с фильтрацией `isHidden: false` и сортировкой шагов по `sortOrder`.
* Интеграционные тесты `task-06.e2e-spec.ts`.

### Не входит в задачу
* Рассылка SSE-сигнала `QUESTS_UPDATED` (`TASK-07`).

---

## 2. Список создаваемых / изменяемых файлов

* `backend/src/quests/dto/create-quest.dto.ts`
* `backend/src/quests/dto/update-quest.dto.ts`
* `backend/src/quests/dto/create-quest-step.dto.ts`
* `backend/src/quests/dto/update-quest-step.dto.ts`
* `backend/src/quests/dto/reorder-quest-steps.dto.ts`
* `backend/src/quests/quests.service.ts`
* `backend/src/quests/gm-quests.controller.ts`
* `backend/src/quests/player-quests.controller.ts`
* `backend/src/quests/quests.module.ts`
* `backend/src/app.module.ts`
* `backend/test/task-06.e2e-spec.ts`

---

## 3. Детальный план реализации и контракты

### 3.1. Управление квестами и назначениями (`Quest` + `QuestAssignment`)
* `CreateQuestDto`:
  * `title`: `@IsString() @IsNotEmpty()`
  * `description?`: `@IsOptional() @IsString()` (по умолчанию `""`)
  * `status?`: `@IsOptional() @IsEnum(QuestStatus)` (`ACTIVE | COMPLETED | FAILED`, по умолчанию `ACTIVE`)
  * `isGlobal?`: `@IsOptional() @IsBoolean()` (по умолчанию `false`)
  * `characterIds?`: `@IsOptional() @IsArray() @IsString({ each: true })`
* В `POST` и `PATCH`:
  * Если передан `characterIds`, убираются дубликаты (`Set`) и проверяется существование всех указанных персонажей в таблице `Character`. Если хотя бы один `characterId` не существует — `400 Bad Request`.
  * При `PATCH /api/gm/quests/:id` с полем `characterIds` старые записи `QuestAssignment` этого квеста удаляются и создаются новые в одной транзакции Prisma (`$transaction`).
  * **Независимость статусов:** изменение `Quest.status` (например, на `COMPLETED` или `FAILED`) **не меняет** поля `status` у существующих `QuestStep`.
* Формат ответа квеста для ГМ (`GET / POST / PATCH /api/gm/quests`):
  ```json
  {
    "id": "...",
    "title": "...",
    "description": "...",
    "status": "ACTIVE",
    "isGlobal": false,
    "characterIds": ["char_1", "char_2"],
    "steps": [
      {
        "id": "...",
        "questId": "...",
        "sortOrder": 0,
        "title": "...",
        "status": "ACTIVE",
        "isHidden": false
      }
    ],
    "createdAt": "...",
    "updatedAt": "..."
  }
  ```

### 3.2. Шаги квеста и пересортировка (`QuestStep`)
* `POST /api/gm/quests/:id/steps` (`201 Created`):
  * `title`: `@IsString() @IsNotEmpty()`
  * `status?`: `@IsOptional() @IsEnum(QuestStatus)` (по умолчанию `ACTIVE`)
  * `isHidden?`: `@IsOptional() @IsBoolean()` (по умолчанию `false`)
  * `sortOrder?`: `@IsOptional() @IsInt()` (если не передан — вычисляется как `max(sortOrder) + 1`, либо `0` для первого шага; при явной передаче разрешены любые целые числа).
* `PATCH /api/gm/quests/:id/steps/reorder` (`200 OK`):
  * Тело: `{ "stepIds": string[] }` (`@IsArray() @IsString({ each: true })`).
  * Проверяет, что `stepIds` не содержит дубликатов и в точности совпадает с множеством всех `id` шагов данного квеста `:id`. При любом расхождении — `400 Bad Request` (если сам квест не найден — `404`).
  * В транзакции присваивает шагам `sortOrder = index` (`0, 1, 2, ...`) и возвращает обновлённый массив шагов по порядку.

### 3.3. Контракт `GET /api/quests` (`@Roles('PLAYER')`, `200 OK`)
* Выбирает квесты по условию:
  `OR: [{ isGlobal: true }, { assignments: { some: { characterId: currentUser.characterId } } }]`
* Сортировка квестов: `createdAt: 'desc'`.
* В каждом квесте:
  * массив `steps` содержит только шаги с `isHidden: false`, отсортированные по `sortOrder: 'asc'`;
  * внутреннее поле `isHidden` и список `characterIds` других игроков в клиентский ответ не включаются;
  * если у квеста `0` шагов или все шаги имеют `isHidden: true`, квест **всё равно возвращается** игроку с `steps: []`.

---

## 4. План интеграционных тестов (`backend/test/task-06.e2e-spec.ts`)

1. **Авторизация и роли:**
   * игрок (`PLAYER`) получает `403` на все `/api/gm/quests*` и `/api/gm/steps*`;
   * ГМ (`GM`) получает `403` на `GET /api/quests`.
2. **Видимость квестов по назначениям и `isGlobal`:**
   * квест с `isGlobal: true` виден всем игрокам (`Игрок А`, `Игрок Б`, `Игрок В`);
   * квест с `isGlobal: false` и `characterIds: [А, Б]` виден `А` и `Б`, но не виден `В`;
   * обновление `PATCH /api/gm/quests/:id` с `characterIds: [В]` убирает квест у `А` и `Б` и открывает его `В`;
   * передача несуществующего `characterId` в `POST`/`PATCH` возвращает `400`.
3. **Скрытые шаги (`isHidden`) и пустые шаги:**
   * у квеста 3 шага (`isHidden: false`, `true`, `false`): ГМ видит все 3, игрок в `GET /api/quests` видит ровно 2 открытых;
   * если все шаги скрыты (`isHidden: true`) или шагов ещё нет — игрок видит сам квест с `steps: []`.
4. **Независимость статусов квеста и шагов:**
   * у квеста 1 шаг `COMPLETED` и 1 шаг `ACTIVE`; перевод самого квеста в `FAILED` (или `COMPLETED`) оставляет статусы обоих шагов неизменными.
5. **Сортировка и `reorder`:**
   * `PATCH /api/gm/quests/:id/steps/reorder` меняет порядок шагов, и новый порядок отражается и у ГМ, и у игрока;
   * передача неполного списка шагов, дубликатов или чужого `stepId` возвращает `400`.

---

## 5. Чеклист Definition of Done (для `docs/tasks/TASK-06-result.md`)

- [ ] Изучен план `docs/tasks/TASK-06.md`, реализованы модули квестов, шагов и назначений.
- [ ] Подтверждены фильтрация `isHidden`, показ квестов без открытых шагов и независимость статусов.
- [ ] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [ ] Проходят тесты `task-06.e2e-spec.ts` и все тесты задач `TASK-01`–`TASK-05`.
- [ ] Создан отчёт `docs/tasks/TASK-06-result.md` с результатами тестов и подтверждением DoD.
