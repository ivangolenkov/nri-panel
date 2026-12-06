# TASK-04: Навыки, известные заклинания, статус-эффекты и инвентарь

## 1. Цель и границы задачи

**Цель:** реализовать мастерские CRUD-эндпоинты для управления навыками (`Skill`), заклинаниями (`Spell`), статус-эффектами (`StatusEffect`) и предметами инвентаря (`InventoryItem`), а также гарантировать корректную выдачу этих коллекций в `GET /api/me` и `GET /api/gm/characters`.

### Входит в задачу
* Мастерские эндпоинты (`@Roles('GM')`):
  * **Навыки (`Skill`):**
    * `POST /api/gm/characters/:id/skills` (`level` по умолчанию `0`, допустимы любые целые числа, включая отрицательные);
    * `PATCH /api/gm/skills/:skillId`;
    * `DELETE /api/gm/skills/:skillId` (`204 No Content`).
  * **Заклинания (`Spell`):**
    * `POST /api/gm/characters/:id/spells`;
    * `PATCH /api/gm/spells/:spellId`;
    * `DELETE /api/gm/spells/:spellId` (`204 No Content`).
  * **Статус-эффекты (`StatusEffect`):**
    * `POST /api/gm/characters/:id/effects` (`kind`: `BUFF | DEBUFF | NEUTRAL`, по умолчанию `NEUTRAL`; `duration` опционален);
    * `PATCH /api/gm/effects/:effectId`;
    * `DELETE /api/gm/effects/:effectId` (`204 No Content`).
  * **Инвентарь (`InventoryItem`):**
    * `POST /api/gm/characters/:id/inventory` (`quantity` по умолчанию `1`, допустимы любые целые числа `@IsInt()`);
    * `PATCH /api/gm/inventory/:itemId`;
    * `DELETE /api/gm/inventory/:itemId` (`204 No Content`).
* Возврат упорядоченных списков `skills`, `spells`, `statusEffects`, `inventory` в `GET /api/me` и `GET /api/gm/characters`.
* Интеграционные тесты `task-04.e2e-spec.ts`.

### Не входит в задачу
* Заметки (`CharacterNote`), Блокнот игрока (`PlayerNote`) и `GET /api/party` (`TASK-05`).
* Рассылка SSE-сигналов (`TASK-07`).
* Правило визуального форматирования навыка `level === 0` / `+N` / `-N` (реализуется на фронтенде в `TASK-08`/`TASK-10`; API всегда возвращает числовой `level`).

---

## 2. Список создаваемых / изменяемых файлов

* `backend/src/character-items/dto/skill.dto.ts`
* `backend/src/character-items/dto/spell.dto.ts`
* `backend/src/character-items/dto/status-effect.dto.ts`
* `backend/src/character-items/dto/inventory-item.dto.ts`
* `backend/src/character-items/character-items.service.ts`
* `backend/src/character-items/gm-character-items.controller.ts`
* `backend/src/character-items/character-items.module.ts`
* `backend/src/characters/characters.service.ts` (проверка детерминированной сортировки вложенных коллекций)
* `backend/src/app.module.ts`
* `backend/test/task-04.e2e-spec.ts`

---

## 3. Детальный план реализации и контракты

### 3.1. Правила валидации DTO и ответы

1. **Навыки (`Skill`):**
   * `POST /api/gm/characters/:id/skills` (`201 Created`):
     * `name`: `@IsString() @IsNotEmpty()`
     * `description?`: `@IsOptional() @IsString()` (по умолчанию `""`)
     * `level?`: `@IsOptional() @IsInt()` (по умолчанию `0`; отрицательные числа вроде `-2` разрешены)
   * `PATCH /api/gm/skills/:skillId` (`200 OK`): опциональные `name`, `description`, `level` (`@IsInt()`).
   * `DELETE /api/gm/skills/:skillId` (`204 No Content`).

2. **Заклинания (`Spell`):**
   * `POST /api/gm/characters/:id/spells` (`201 Created`):
     * `name`: `@IsString() @IsNotEmpty()`
     * `description?`: `@IsOptional() @IsString()` (по умолчанию `""`)
   * `PATCH /api/gm/spells/:spellId` (`200 OK`): опциональные `name`, `description`.
   * `DELETE /api/gm/spells/:spellId` (`204 No Content`).

3. **Статус-эффекты (`StatusEffect`):**
   * `POST /api/gm/characters/:id/effects` (`201 Created`):
     * `name`: `@IsString() @IsNotEmpty()`
     * `description?`: `@IsOptional() @IsString()` (по умолчанию `""`)
     * `kind?`: `@IsOptional() @IsEnum(EffectKind)` (`BUFF` | `DEBUFF` | `NEUTRAL`, по умолчанию `NEUTRAL`)
     * `duration?`: `@IsOptional() @IsString()` (при `PATCH` также допускать `null`, чтобы очистить длительность: `@ValidateIf((_, v) => v !== null) @IsString()`)
   * `PATCH /api/gm/effects/:effectId` (`200 OK`).
   * `DELETE /api/gm/effects/:effectId` (`204 No Content`).

4. **Инвентарь (`InventoryItem`):**
   * `POST /api/gm/characters/:id/inventory` (`201 Created`):
     * `name`: `@IsString() @IsNotEmpty()`
     * `quantity?`: `@IsOptional() @IsInt()` (по умолчанию `1`; `0` и отрицательные целые разрешены)
     * `description?`: `@IsOptional() @IsString()` (по умолчанию `""`)
   * `PATCH /api/gm/inventory/:itemId` (`200 OK`).
   * `DELETE /api/gm/inventory/:itemId` (`204 No Content`).

5. **Обработка `404 Not Found`:**
   * Если при `POST /api/gm/characters/:id/...` персонаж `:id` не найден — `404 Not Found`.
   * Если при `PATCH` или `DELETE` целевая запись (`skillId`, `spellId`, `effectId`, `itemId`) не найдена — `404 Not Found`.

---

## 4. План интеграционных тестов (`backend/test/task-04.e2e-spec.ts`)

1. **Защита прав доступа:**
   * игрок (`PLAYER`) получает `403` на все эндпоинты создания/изменения/удаления навыков, заклинаний, эффектов и предметов;
   * запросы без токена получают `401`.
2. **Полный цикл `Skill`:**
   * создание без `level` выставляет `level === 0`;
   * обновление `level` на `+3` и на `-2` проходит успешно (`200`);
   * нецелый `level: 1.5` возвращает `400`;
   * удаление навыка возвращает `204` и убирает его из `GET /api/me`.
3. **Полный цикл `Spell`:**
   * создание заклинания у персонажа из интерфейса API, редактирование названия/описания, удаление.
4. **Полный цикл `StatusEffect`:**
   * создание с дефолтным `kind === 'NEUTRAL'` и явными `BUFF` / `DEBUFF` + `duration`;
   * очистка `duration: null` через `PATCH`;
   * невалидный `kind: 'MAGIC'` возвращает `400`;
   * удаление возвращает `204`.
5. **Полный цикл `InventoryItem`:**
   * создание с дефолтным `quantity === 1`, изменение `quantity` (включая `0` и отрицательное значение), удаление.
6. **Отображение в листе игрока и ГМ + ошибки `404`:**
   * `GET /api/me` и `GET /api/gm/characters` возвращают созданные коллекции только того персонажа, которому они принадлежат;
   * обращения к несуществующему `characterId` или несуществующим `skillId/spellId/effectId/itemId` возвращают `404`.

---

## 5. Чеклист Definition of Done (для `docs/tasks/TASK-04-result.md`)

- [ ] Изучен план `docs/tasks/TASK-04.md`, реализован CRUD для `Skill`, `Spell`, `StatusEffect`, `InventoryItem`.
- [ ] Соблюдено правило числовой валидации (`@IsInt()` без запрета отрицательных значений).
- [ ] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [ ] Проходят тесты `task-04.e2e-spec.ts` и все тесты задач `TASK-01`–`TASK-03`.
- [ ] Создан отчёт `docs/tasks/TASK-04-result.md` с результатами тестов и подтверждением DoD.
