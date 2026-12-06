# TASK-03: Механика уровней и атомарного распределения характеристик

## 1. Цель и границы задачи

**Цель:** реализовать повышение уровня персонажа мастером (`POST /api/gm/characters/:id/level-up`) и атомарное распределение свободных очков характеристик самим игроком (`POST /api/me/spend-stat`) с гарантированной защитой от состояния гонки (race condition) при одновременных запросах.

### Входит в задачу
* Эндпоинт ГМ `POST /api/gm/characters/:id/level-up` (`@Roles('GM')`, `200 OK`): атомарное увеличение `level` на `+1` и `unspentStatPoints` на `+1`.
* Эндпоинт игрока `POST /api/me/spend-stat` (`@Roles('PLAYER')`, `200 OK`): валидация целевой характеристики (`strength | agility | magic`), атомарное списание 1 очка при условии `unspentStatPoints > 0` и увеличение выбранной характеристики на `+1`.
* Интеграционные тесты `task-03.e2e-spec.ts`, включая стресс-проверку конкурентных запросов (`Promise.all`).

### Не входит в задачу
* Навыки, заклинания, статус-эффекты и инвентарь (`TASK-04`).
* Рассылка SSE-сигналов при изменении уровня/статов (подключается централизованно в `TASK-07`).

---

## 2. Список создаваемых / изменяемых файлов

* `backend/src/characters/dto/spend-stat.dto.ts`
* `backend/src/characters/characters.service.ts`
* `backend/src/characters/gm-characters.controller.ts`
* `backend/src/characters/me.controller.ts`
* `backend/test/task-03.e2e-spec.ts`

---

## 3. Детальный план реализации и контракты

### 3.1. `POST /api/gm/characters/:id/level-up`
* Доступ: `@Roles('GM')`, код ответа: `200 OK` (`@HttpCode(HttpStatus.OK)`).
* Выполняет атомарный `prisma.character.update`:
  ```ts
  data: {
    level: { increment: 1 },
    unspentStatPoints: { increment: 1 },
  }
  ```
* Корректно работает из любого исходного состояния (включая нулевые и отрицательные значения `level` или `unspentStatPoints`, если ранее мастер выставил их вручную).
* При многократном вызове `unspentStatPoints` накапливаются.
* Если персонаж не существует — `404 Not Found`.
* Возвращает обновлённый объект персонажа (в том же формате, что и остальные эндпоинты ГМ).

### 3.2. `POST /api/me/spend-stat`
* Доступ: `@Roles('PLAYER')`, код ответа: `200 OK` (`@HttpCode(HttpStatus.OK)`).
* Тело (`SpendStatDto`):
  ```ts
  export const ALLOWED_STATS = ['strength', 'agility', 'magic'] as const;
  export type StatName = (typeof ALLOWED_STATS)[number];
  // @IsIn(ALLOWED_STATS) stat!: StatName;
  ```
* **Атомарное выполнение без race condition:**
  ```ts
  const result = await this.prisma.character.updateMany({
    where: {
      id: characterId,
      unspentStatPoints: { gt: 0 },
    },
    data: {
      unspentStatPoints: { decrement: 1 },
      [dto.stat]: { increment: 1 },
    },
  });

  if (result.count === 0) {
    throw new BadRequestException('Недостаточно свободных очков характеристик');
  }
  ```
  После успешного обновления возвращается актуальный лист персонажа (в формате `GET /api/me`).

---

## 4. План интеграционных тестов (`backend/test/task-03.e2e-spec.ts`)

1. **Авторизация и роли:**
   * без токена -> `401` на обоих эндпоинтах;
   * игрок вызывает `POST /api/gm/characters/:id/level-up` -> `403`;
   * ГМ вызывает `POST /api/me/spend-stat` -> `403`.
2. **Повышение уровня (`level-up`):**
   * одиночный вызов увеличивает `level` (`1 -> 2`) и `unspentStatPoints` (`0 -> 1`);
   * серия из 3 вызовов накапливает `level === 4` и `unspentStatPoints === 3`;
   * вызов для несуществующего `:id` -> `404`.
3. **Распределение очков игроком (`spend-stat`):**
   * успешное вложение по одному очку в `strength`, `agility` и `magic` (даже если исходное значение стата было отрицательным, например `-1 -> 0`);
   * попытка потратить очко при `unspentStatPoints === 0` или `unspentStatPoints === -2` -> `400 Bad Request`, статы не меняются;
   * попытка передать невалидное поле (`{ "stat": "charisma" }`, `{ "stat": "level" }`, пустое тело) -> `400 Bad Request`.
4. **Тест конкурентности (Race Condition):**
   * у персонажа `unspentStatPoints = 1`, `strength = 1`;
   * запускаются одновременно `5` параллельных HTTP-запросов `POST /api/me/spend-stat` (`{ stat: 'strength' }`) через `Promise.all`;
   * **ровно 1** запрос завершается со статусом `200`, а остальные **4** — со статусом `400`;
   * итоговое состояние в БД: `unspentStatPoints === 0`, `strength === 2` (очки никогда не уходят в минус и не начисляют лишних статов).

---

## 5. Чеклист Definition of Done (для `docs/tasks/TASK-03-result.md`)

- [ ] Изучен план `docs/tasks/TASK-03.md`, реализованы `level-up` и атомарный `spend-stat`.
- [ ] Конкурентный тест параллельных запросов подтверждает отсутствие race condition на реальной SQLite БД.
- [ ] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [ ] Проходят тесты `task-03.e2e-spec.ts` и все тесты предыдущих задач (`TASK-01`–`TASK-02`).
- [ ] Создан отчёт `docs/tasks/TASK-03-result.md` с результатами тестов и подтверждением DoD.
