# Отчёт по задаче TASK-16: Броски дайсов (D&D) и генератор случайных чисел (в открытую и в закрытую)

## 1. Краткое резюме

* **База данных (Prisma + SQLite):**
  * В `backend/prisma/schema.prisma` добавлены enum `RollKind` (`DICE`, `RANGE`), модель `DiceRoll` (с каскадной связью на `Character`) и индексы по `createdAt` и `characterId`.
  * Создана миграция `backend/prisma/migrations/20261208220518_add_dice_rolls/migration.sql` и перегенерирован Prisma Client.
* **Backend (`backend/src/rolls/` + `EventsService`):**
  * Реализован `RollsModule` (`GET /api/rolls`, `POST /api/rolls`, `DELETE /api/rolls` с `@Roles('GM')`).
  * Все случайные значения генерируются на сервере криптостойким `crypto.randomInt` без смещения:
    * режим `DICE`: любые грани `2..1000` (включая все стандартные D&D `d4`, `d6`, `d8`, `d10`, `d12`, `d20`, `d100`), количество кубиков `1..100`, модификатор `-10000..10000` (включая отрицательные);
    * режим `RANGE`: произвольный целочисленный диапазон `min..max` (`-1_000_000..1_000_000`, с валидацией `min <= max`).
  * Строгая серверная фильтрация истории (`GET /api/rolls`): `GM` видит все броски; `PLAYER` видит открытые броски и только свои закрытые (закрытые броски ГМ и других игроков не попадают в ответ).
  * Таргетированная SSE-инвалидация `ROLLS_UPDATED` в `EventsService`: закрытый бросок ГМ уведомляет только ГМ, закрытый бросок игрока — только ГМ и самого игрока, открытый бросок и очистка — всех клиентов.
* **Frontend:**
  * Обновлены типы (`types/api.ts`), клиент (`rollsApi` в `services/api.ts`), парсер SSE (`services/sse.ts`) и обработчики SSE в `usePlayerStore` и `useGmStore`.
  * Создан Pinia-стор `useRollsStore` (`stores/rolls.ts`) с ленивой загрузкой при открытии панели, счётчиком непрочитанных бросков и синхронизацией по SSE.
  * Создана плавающая кнопка «Кубики» + выдвижная панель `DiceRollerDrawer.vue`, встроенная в `PlayerLayoutView.vue` и `GmLayoutView.vue`: пресеты `d4`–`d100`, произвольные грани/количество/модификатор, генератор случайного числа `[От..До]`, переключатель «В открытую» / «В закрытую», комментарий, подсветка крита (`20`) / провала (`1`) на `d20` и кнопка «Очистить историю» для ГМ.
* **Документация и скриншоты:**
  * Оформлены `docs/tasks/TASK-16.md` и `docs/tasks/TASK-16-result.md`, обновлены `docs/tasks/README.md`, `SPEC.md`, `AGENTS.md` и корневой `README.md` (подробно описаны броски дайсов D&D, генератор случайных чисел и режимы видимости).
  * Пересняты актуальные скриншоты интерфейса в `docs/screenshots/` (с плавающей кнопкой «Кубики») и добавлен новый скриншот `docs/screenshots/dice-roller.png` с открытой панелью бросков и живой историей.

---

## 2. Созданные и изменённые файлы

### Созданы
* `backend/prisma/migrations/20261208220518_add_dice_rolls/migration.sql`
* `backend/src/rolls/dto/create-roll.dto.ts`
* `backend/src/rolls/rolls.controller.ts`
* `backend/src/rolls/rolls.service.ts`
* `backend/src/rolls/rolls.module.ts`
* `backend/test/task-16.e2e-spec.ts`
* `frontend/src/stores/rolls.ts`
* `frontend/src/components/shared/DiceRollerDrawer.vue`
* `frontend/src/__tests__/dice-roller.spec.ts`
* `docs/screenshots/dice-roller.png`
* `docs/tasks/TASK-16.md`
* `docs/tasks/TASK-16-result.md`

### Изменены
* `backend/prisma/schema.prisma`
* `backend/src/app.module.ts`
* `backend/src/events/events.types.ts`
* `backend/src/events/events.service.ts`
* `backend/test/task-01.e2e-spec.ts`
* `frontend/src/types/api.ts`
* `frontend/src/services/api.ts`
* `frontend/src/services/sse.ts`
* `frontend/src/stores/player.ts`
* `frontend/src/stores/gm.ts`
* `frontend/src/views/PlayerLayoutView.vue`
* `frontend/src/views/GmLayoutView.vue`
* `docs/screenshots/player-character.png`
* `docs/screenshots/player-party.png`
* `docs/screenshots/player-quests.png`
* `docs/screenshots/gm-characters.png`
* `docs/screenshots/gm-quests.png`
* `SPEC.md`
* `AGENTS.md`
* `README.md`
* `docs/tasks/README.md`

---

## 3. Результаты проверки и прогона тестов

Все проверки выполнены после финальных правок кода:

### Проверка типов (`npm run typecheck`)
* Команда: `npm run typecheck`
* Результат: **exit code 0**, ошибок нет.

### Линтер (`npm run lint`)
* Команда: `npm run lint`
* Результат: **exit code 0**, 0 ошибок, 0 предупреждений.

### Сборка (`npm run build`)
* Команда: `npm run build`
* Результат: **exit code 0** (`backend` и `frontend` собраны, `100 modules transformed`).

### Интеграционные тесты бэкенда
* Команда: `npm run test --workspace=backend -- --testPathIgnorePatterns=task-12.e2e-spec.ts`
* Результат: **exit code 0** — **9 passed, 9 total** suites; **42 passed, 42 total** tests (`4.446 s`), включая:
  * `test/task-16.e2e-spec.ts` — `4/4 passed` (`401`/`403`, броски D&D/кастомных дайсов и диапазонов, матрица видимости, очистка ГМ и таргетированный SSE `ROLLS_UPDATED`);
  * `test/task-01.e2e-spec.ts` … `test/task-07.e2e-spec.ts`, `test/player-self-edit.e2e-spec.ts` — без регрессий.

### Тесты фронтенда (`npm run test:frontend`)
* Команда: `npm run test:frontend` (`vitest run`)
* Результат: **exit code 0** — **7 passed (7)** test files; **35 passed (35)** tests (`1.75 s`), включая `src/__tests__/dice-roller.spec.ts` (`2/2 passed`).

---

## 4. Чеклист Definition of Done (`docs/tasks/TASK-16.md`)

- [x] Добавлена модель `DiceRoll` в Prisma и создана миграция SQLite.
- [x] Реализованы эндпоинты `GET /api/rolls`, `POST /api/rolls` (криптостойкий `crypto.randomInt`, режимы `DICE` и `RANGE`) и `DELETE /api/rolls` (`@Roles('GM')`) со строгой серверной фильтрацией приватных бросков.
- [x] Реализован таргетированный SSE-сигнал `ROLLS_UPDATED` без утечки факта закрытых бросков посторонним игрокам.
- [x] Реализована плавающая кнопка и панель `DiceRollerDrawer.vue` для игрока и ГМ с пресетами D&D, произвольными гранями, генератором случайного числа, режимами «в открытую» / «в закрытую» и живой историей.
- [x] Написаны и проходят интеграционные тесты бэкенда (`task-16.e2e-spec.ts`) и фронтенда (`dice-roller.spec.ts`), все существующие тесты не имеют регрессий.
- [x] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [x] Обновлены `SPEC.md`, `AGENTS.md`, `README.md`, `docs/tasks/README.md` и создан отчёт `docs/tasks/TASK-16-result.md`.
