# TASK-02: Авторизация по токенам и базовый CRUD персонажей

## 1. Цель и границы задачи

**Цель:** реализовать систему авторизации по секретным токенам (`TokenGuard`, `RolesGuard`, декораторы `@Roles` и `@CurrentUser`), полный базовый CRUD персонажей для Гейммастера (включая перевыпуск `accessToken` и поддержку любых целых чисел при правке статов) и эндпоинт получения собственного листа игрока `GET /api/me`.

### Входит в задачу
* Модуль авторизации (`AuthModule`):
  * чтение `GM_TOKEN` из переменных окружения в рантайме;
  * `TokenGuard`: проверка заголовка `X-Access-Token` (с заделом под проверку query `?token=...` или выделением общего метода `resolveToken(token)` для будущего SSE в `TASK-07`);
  * декоратор `@Public()` (для `GET /api/health`);
  * декоратор `@Roles('GM' | 'PLAYER')` и `RolesGuard`;
  * типизированный декоратор `@CurrentUser()`.
* Модуль персонажей (`CharactersModule`):
  * `GET /api/gm/characters` — список всех персонажей со всеми связями;
  * `POST /api/gm/characters` — создание персонажа мастером;
  * `PATCH /api/gm/characters/:id` — редактирование имени, уровня, характеристик и `unspentStatPoints` (целочисленная валидация `@IsInt()` без ограничений на отрицательные значения);
  * `DELETE /api/gm/characters/:id` — удаление персонажа (`204 No Content`);
  * `POST /api/gm/characters/:id/regenerate-token` — перевыпуск `accessToken`;
  * `GET /api/me` — получение своего листа игроком (`@Roles('PLAYER')`).
* Полный набор интеграционных тестов `task-02.e2e-spec.ts` на реальной SQLite БД.

### Не входит в задачу
* `POST /api/gm/characters/:id/level-up` и `POST /api/me/spend-stat` (`TASK-03`).
* CRUD навыков, заклинаний, эффектов и инвентаря (`TASK-04`).
* CRUD заметок, блокнота игрока и `GET /api/party` (`TASK-05`).
* Загрузка аватаров и SSE-уведомления (`TASK-07`).

---

## 2. Список создаваемых / изменяемых файлов

* `backend/src/auth/auth.types.ts`
* `backend/src/auth/public.decorator.ts`
* `backend/src/auth/roles.decorator.ts`
* `backend/src/auth/current-user.decorator.ts`
* `backend/src/auth/token.guard.ts`
* `backend/src/auth/roles.guard.ts`
* `backend/src/auth/auth.module.ts`
* `backend/src/health/health.controller.ts` (добавление `@Public()`)
* `backend/src/characters/dto/create-character.dto.ts`
* `backend/src/characters/dto/update-character.dto.ts`
* `backend/src/characters/characters.service.ts`
* `backend/src/characters/gm-characters.controller.ts`
* `backend/src/characters/me.controller.ts`
* `backend/src/characters/characters.module.ts`
* `backend/src/app.module.ts`
* `backend/test/task-02.e2e-spec.ts`

---

## 3. Детальный план реализации и контракты

### 3.1. Логика `TokenGuard` и `RolesGuard`
1. Если маршрут помечен `@Public()`, `TokenGuard` сразу пропускает запрос.
2. Иначе `TokenGuard` читает заголовок `x-access-token` (строка, непустая). Если заголовка нет или он пустой — `401 Unauthorized`.
3. Если токен совпадает с непустым `process.env.GM_TOKEN` — в `request.user` записывается `{ role: 'GM' }`.
4. Иначе выполняется поиск персонажа в Prisma по `where: { accessToken: token }`:
   * если найден — в `request.user` записывается `{ role: 'PLAYER', characterId: character.id }`;
   * если не найден — `401 Unauthorized`.
5. `RolesGuard` проверяет метаданные `@Roles(...)`. Если роль пользователя не входит в разрешённые — `403 Forbidden`.

### 3.2. Контракты эндпоинтов ГМ (`@Roles('GM')`)

* **`GET /api/gm/characters` (`200 OK`)**
  Возвращает массив всех персонажей (сортировка `createdAt: 'asc'`), включая `accessToken` и связанные массивы (`skills`, `spells`, `statusEffects`, `inventory`, `notes`, `playerNotes`).
* **`POST /api/gm/characters` (`201 Created`)**
  * Тело (`CreateCharacterDto`):
    * `name`: `@IsString() @IsNotEmpty()` (с trim или проверкой непустой строки).
    * Опционально при создании можно передать стартовые целые поля `level`, `strength`, `agility`, `magic`, `unspentStatPoints` (`@IsOptional() @IsInt()`), иначе действуют дефолты БД (`1, 1, 1, 1, 0`).
  * Возвращает созданного персонажа (включая сгенерированный `accessToken` и пустые связанные коллекции).
* **`PATCH /api/gm/characters/:id` (`200 OK`)**
  * Тело (`UpdateCharacterDto`): все поля опциональны:
    * `name?: string` (`@IsOptional() @IsString() @IsNotEmpty()`)
    * `level?: number` (`@IsOptional() @IsInt()`)
    * `strength?: number` (`@IsOptional() @IsInt()`)
    * `agility?: number` (`@IsOptional() @IsInt()`)
    * `magic?: number` (`@IsOptional() @IsInt()`)
    * `unspentStatPoints?: number` (`@IsOptional() @IsInt()`)
    * *Важно:* нулевые и отрицательные целые значения валидны! Дробные числа, строки и лишние поля (`forbidNonWhitelisted`) возвращают `400 Bad Request`.
  * Если персонаж не найден — `404 Not Found`.
* **`DELETE /api/gm/characters/:id` (`204 No Content`)**
  * Удаляет персонажа (со всеми каскадными данными). Если не найден — `404 Not Found`.
* **`POST /api/gm/characters/:id/regenerate-token` (`200 OK`, `@HttpCode(200)`)**
  * Генерирует новый криптостойкий/уникальный токен (отличный от предыдущего), сохраняет его в `accessToken` и возвращает обновлённого персонажа. Если персонаж не найден — `404 Not Found`.

### 3.3. Контракт `GET /api/me` (`@Roles('PLAYER')`, `200 OK`)
* Возвращает лист текущего персонажа (`request.user.characterId`):
  * поля: `id`, `name`, `avatarUrl`, `level`, `strength`, `agility`, `magic`, `unspentStatPoints`, `createdAt`, `updatedAt`;
  * вложенные коллекции: `skills`, `spells`, `statusEffects`, `inventory`, `notes` (отфильтрованные по `visibility: { in: ['ALL', 'OWNER_AND_GM'] }`), `playerNotes`.
  * Поле `accessToken` в ответе не возвращается (или исключается при маппинге).
* Если к `GET /api/me` обращается `GM` — возвращается `403 Forbidden`.

---

## 4. План интеграционных тестов (`backend/test/task-02.e2e-spec.ts`)

1. **Публичный доступ сохраняется:** `GET /api/health` без заголовка `X-Access-Token` по-прежнему возвращает `200`.
2. **Ошибки `401 Unauthorized`:**
   * запрос к `/api/gm/characters` и `/api/me` без заголовка `X-Access-Token` -> `401`;
   * запрос с несуществующим токеном -> `401`.
3. **Разграничение ролей `403 Forbidden`:**
   * игрок с валидным `accessToken` вызывает `GET / POST / PATCH / DELETE /api/gm/characters` и `regenerate-token` -> везде `403`;
   * ГМ с `GM_TOKEN` вызывает `GET /api/me` -> `403`.
4. **CRUD персонажей для ГМ:**
   * создание персонажа `POST /api/gm/characters` -> `201`, проверка дефолтных статов и уникального `accessToken`;
   * чтение списка `GET /api/gm/characters` -> `200`;
   * обновление `PATCH /api/gm/characters/:id` с положительными, нулевыми и **отрицательными** целыми значениями (`strength: -2`, `level: 0`, `unspentStatPoints: -1`) -> `200`, значения сохраняются в БД;
   * валидация `400`: пустое имя `""`, дробное число `1.5`, строка вместо числа, неизвестное поле в теле запроса;
   * `404` при `PATCH`, `DELETE`, `regenerate-token` для несуществующего `:id`.
5. **Чтение своего листа игроком (`GET /api/me`):**
   * игрок получает `200` со своими данными (и не получает данные чужих персонажей).
6. **Перевыпуск токена и удаление персонажа:**
   * после `POST /api/gm/characters/:id/regenerate-token` старый `accessToken` на `GET /api/me` возвращает `401`, а новый возвращает `200`;
   * после `DELETE /api/gm/characters/:id` токен удалённого персонажа на `GET /api/me` возвращает `401`.

---

## 5. Чеклист Definition of Done (для `docs/tasks/TASK-02-result.md`)

- [ ] Изучен план `docs/tasks/TASK-02.md`, реализованы `AuthModule` и базовый `CharactersModule`.
- [ ] Отрицательные и нулевые целые значения статов в `PATCH /api/gm/characters/:id` разрешены, нецелые и лишние поля отклоняются с `400`.
- [ ] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [ ] Проходят новые тесты `task-02.e2e-spec.ts` и регрессионные тесты `task-01.e2e-spec.ts`.
- [ ] Создан отчёт `docs/tasks/TASK-02-result.md` с результатами тестов и подтверждением DoD.
