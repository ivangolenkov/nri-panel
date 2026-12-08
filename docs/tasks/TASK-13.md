# TASK-13: Круговое отображение характеристик (3 сектора) и полное редактирование персонажа игроком

## 1. Цель и границы задачи

**Цель:** улучшить визуальное отображение характеристик персонажа и расширить права игрока на самостоятельное управление своим листом персонажа без участия ГМ:
1. Отображать характеристики персонажа (**Сила**, **Магия**, **Ловкость**) внутри круга, разделённого на 3 равных сектора по 120°, окрашенных в красный (Сила), синий (Магия) и зелёный (Ловкость) цвета — на листе игрока и в виде компактного live-превью в редакторе характеристик ГМ.
2. Дать игроку возможность редактировать все собственные части персонажа: имя, аватар, уровень (включая быструю кнопку `+1 уровень`), характеристики и свободные очки, статус-эффекты, навыки, известные заклинания и инвентарь — при сохранении строгой изоляции между игроками, приватности мастерских заметок и разграничения ролей.

### Входит в задачу
* **Backend (`/api/me/*`, строго `@Roles('PLAYER')`):**
  * `PATCH /api/me` — редактирование имени, уровня, характеристик (`strength`, `agility`, `magic`) и свободных очков (`unspentStatPoints`), включая нулевые и отрицательные целые значения (`@IsInt()`).
  * `POST /api/me/level-up` — повышение уровня собственного персонажа (`+1 level`, `+1 unspentStatPoints`).
  * `POST /api/me/avatar` — загрузка/замена собственного аватара (`multipart/form-data`, JPEG/PNG/WebP до 5 МБ, конвертация в `256×256` WebP через `sharp`, удаление старого файла).
  * CRUD для коллекций собственного персонажа с проверкой владения (`characterId === user.characterId`, `404` при обращении к чужим записям):
    * `POST /api/me/skills`, `PATCH /api/me/skills/:skillId`, `DELETE /api/me/skills/:skillId`;
    * `POST /api/me/spells`, `PATCH /api/me/spells/:spellId`, `DELETE /api/me/spells/:spellId`;
    * `POST /api/me/effects`, `PATCH /api/me/effects/:effectId`, `DELETE /api/me/effects/:effectId`;
    * `POST /api/me/inventory`, `PATCH /api/me/inventory/:itemId`, `DELETE /api/me/inventory/:itemId`.
  * Все мутации возвращают отфильтрованные данные (без утечки `accessToken`, `GM_ONLY` и `OTHERS_AND_GM` заметок) и отправляют SSE-сигнал `CHARACTER_UPDATED`.
* **Frontend:**
  * Переиспользуемый SVG-компонент `StatsWheel.vue` с тремя секторами по 120°: Сила (красный), Магия (синий), Ловкость (зелёный), отображением значений (включая `0` и отрицательные числа) и кнопками `+` при `unspentStatPoints > 0`.
  * Встраивание `StatsWheel.vue` в `CharacterStatsSection.vue` (основной размер) и `GmStatsEditor.vue` (компактное live-превью).
  * Расширение `playerApi` и `usePlayerStore` методами редактирования параметров, уровня, аватара, эффектов, навыков, заклинаний и инвентаря.
  * Всегда доступные элементы редактирования в секциях листа игрока (`CharacterHeader`, `CharacterStatsSection`, `CharacterSkillsSection`, `CharacterSpellsSection`, `CharacterInventorySection`).
* **Тестирование:**
  * Интеграционные e2e-тесты бэкенда (`backend/test/player-self-edit.e2e-spec.ts`) без моков, с реальной временной SQLite БД.
  * Фронтенд-тесты (`frontend/src/__tests__/player-self-edit-and-wheel.spec.ts`) и проверка отсутствия регрессий по всему проекту.

### Не входит в задачу
* Редактирование игроком мастерских заметок (`CharacterNote`), перевыпуск токена и удаление персонажа — эти действия остаются строго в зоне прав `GM`.
* Редактирование чужих персонажей или квестов игроком.

---

## 2. Список создаваемых / изменяемых файлов

### Созданы
* `backend/src/character-items/me-character-items.controller.ts`
* `backend/test/player-self-edit.e2e-spec.ts`
* `frontend/src/components/shared/StatsWheel.vue`
* `frontend/src/__tests__/player-self-edit-and-wheel.spec.ts`
* `docs/tasks/TASK-13.md`
* `docs/tasks/TASK-13-result.md`

### Изменены
* `backend/src/characters/characters.service.ts`
* `backend/src/characters/me.controller.ts`
* `backend/src/character-items/character-items.service.ts`
* `backend/src/character-items/character-items.module.ts`
* `frontend/src/services/api.ts`
* `frontend/src/stores/player.ts`
* `frontend/src/views/PlayerLayoutView.vue`
* `frontend/src/components/player/CharacterHeader.vue`
* `frontend/src/components/player/CharacterStatsSection.vue`
* `frontend/src/components/player/CharacterSkillsSection.vue`
* `frontend/src/components/player/CharacterSpellsSection.vue`
* `frontend/src/components/player/CharacterInventorySection.vue`
* `frontend/src/components/gm/GmStatsEditor.vue`
* `frontend/src/__tests__/player-sheet.spec.ts`
* `AGENTS.md`, `SPEC.md`, `docs/tasks/README.md`

---

## 3. Детальный план реализации и контракты

### 3.1. Backend: редактирование персонажа игроком (`/api/me/*`)
* Все новые маршруты защищены `@Roles('PLAYER')`: `401 Unauthorized` без валидного токена, `403 Forbidden` для токена `GM`.
* В `CharactersService` методы `updateForPlayer`, `levelUpForPlayer` и `uploadAvatarForPlayer` выполняют соответствующие операции с отправкой SSE `CHARACTER_UPDATED` и возвращают результат через `this.findMe(characterId)` — это гарантирует отсутствие `accessToken` и скрытых мастерских заметок (`GM_ONLY`, `OTHERS_AND_GM`) в ответе.
* В `CharacterItemsService` методы `update*` и `delete*` принимают опциональный `ownerCharacterId?: string`. При вызове из `MeCharacterItemsController` передаётся `requirePlayerCharacterId(user)`:
  * при обновлении проверяется принадлежность записи (`existing.characterId === ownerCharacterId`), иначе `404 NotFoundException`;
  * при удалении выполняется `deleteMany({ where: { id, characterId: ownerCharacterId } })`, при `count === 0` выбрасывается `404 NotFoundException`.
* Правило числовой валидации (`@IsInt()` без `@Min(0)`/`@Min(1)`) сохраняется для всех целочисленных полей, включая нулевые и отрицательные значения.

### 3.2. Frontend: круговой индикатор характеристик (`StatsWheel.vue`)
* SVG `viewBox="0 0 300 300"`, круг радиуса `140` с центром `(150, 150)`, разделённый на 3 сектора по `120°`:
  * верхний сектор (`-150°`…`-30°`): **Сила** (`data-stat-sector="strength"`, `data-sector-color="red"`, красный радиальный градиент);
  * правый нижний сектор (`-30°`…`+90°`): **Магия** (`data-stat-sector="magic"`, `data-sector-color="blue"`, синий радиальный градиент);
  * левый нижний сектор (`+90°`…`+210°`): **Ловкость** (`data-stat-sector="agility"`, `data-sector-color="green"`, зелёный радиальный градиент).
* Поверх секторов в центроидах размещены HTML-оверлеи с названиями, значениями (контрастное отображение для положительных, нулевых и отрицательных чисел) и кнопкой `+` (`aria-label="Повысить <Название>"`) при `canSpend = true`.
* В `GmStatsEditor.vue` отображается компактная версия `StatsWheel` (`compact`), обновляющаяся в реальном времени при вводе значений в поля формы.

### 3.3. Frontend: редактирование листа игрока
* **`CharacterHeader.vue`:** загрузка/смена аватара (клиентская валидация JPEG/PNG/WebP и 5 МБ), кнопка `+1 уровень`, добавление статус-эффектов (`+ Добавить эффект`), редактирование и удаление эффектов внутри раскрытой карточки эффекта (с сохранением раскрытия описания/длительности по клику на бейдж).
* **`CharacterStatsSection.vue`:** отображение `StatsWheel`, сохранение модального подтверждения списания свободных очков (`SpendStatModal`), кнопка «Редактировать параметры» с inline-формой редактирования имени, уровня, свободных очков и характеристик.
* **`CharacterSkillsSection.vue`:** `+ Добавить навык`, быстрые кнопки `-`/`+` изменения уровня, редактирование и удаление навыков при сохранении правила форматирования уровня игрока (`0` скрыт, `+N`, `-N`) и раскрытия описания.
* **`CharacterSpellsSection.vue`:** `+ Добавить заклинание`, редактирование и удаление заклинаний.
* **`CharacterInventorySection.vue`:** `+ Добавить предмет`, быстрые кнопки `-`/`+` изменения количества, редактирование и удаление предметов.
* Кнопки редактирования/удаления элементов имеют явные `aria-label` с указанием типа и имени сущности для доступности и исключения коллизий селекторов.

---

## 4. План интеграционных и UI-тестов

### Backend (`backend/test/player-self-edit.e2e-spec.ts`)
1. Проверка `401` без токена и `403` с токеном `GM` на всех 14 новых эндпоинтах `/api/me/*`.
2. Проверка `PATCH /api/me` (включая `0` и отрицательные числа), `POST /api/me/level-up` и `POST /api/me/avatar` (реальный PNG через `sharp`) с подтверждением отсутствия `accessToken`, `GM_ONLY` и `OTHERS_AND_GM` заметок в ответах.
3. Полный CRUD (включая отрицательные целые числа) для `/api/me/skills`, `/api/me/spells`, `/api/me/effects`, `/api/me/inventory`.
4. Проверка кросс-игровой изоляции: игрок А получает `404` при попытке `PATCH`/`DELETE` навыков, заклинаний, эффектов и предметов игрока Б, данные игрока Б не изменяются.

### Frontend (`frontend/src/__tests__/player-self-edit-and-wheel.spec.ts`)
1. Проверка рендеринга 3 цветных секторов (`strength=red`, `magic=blue`, `agility=green`) и числовых значений (включая отрицательные) в `StatsWheel` на листе игрока и в редакторе ГМ.
2. Сквозной UI-сценарий игрока: `+1 уровень`, «Редактировать параметры», загрузка аватара, создание и удаление статус-эффекта, создание и быстрое `+1` навыка, создание заклинания, создание, `+1` количества и удаление предмета инвентаря.

---

## 5. Чеклист Definition of Done (для `docs/tasks/TASK-13-result.md`)

- [ ] Создан компонент `StatsWheel.vue` с кругом из 3 секторов (Сила — красный, Магия — синий, Ловкость — зелёный) и встроен на лист игрока и в редактор ГМ.
- [ ] Реализованы бэкенд-эндпоинты `/api/me/*` для полного редактирования собственного персонажа с проверкой ролей (`@Roles('PLAYER')`), проверкой владения и фильтрацией приватных данных.
- [ ] На листе игрока реализовано редактирование имени, аватара, уровня (`+1 уровень`), характеристик, свободных очков, статус-эффектов, навыков, заклинаний и инвентаря; мастерские заметки и удаление персонажа остались недоступны игроку.
- [ ] Написаны и проходят интеграционные тесты бэкенда (`player-self-edit.e2e-spec.ts`) и UI-тесты фронтенда (`player-self-edit-and-wheel.spec.ts`), все ранее написанные тесты не имеют регрессий.
- [ ] `npm run typecheck`, `npm run lint` и `npm run build` проходят без ошибок и предупреждений.
- [ ] Обновлены `AGENTS.md`, `SPEC.md`, `docs/tasks/README.md` и создан отчёт `docs/tasks/TASK-13-result.md`.
