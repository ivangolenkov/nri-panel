# TASK-17: Экспорт и восстановление сессии в JSON для гейммастера

## 1. Цель задачи
Добавить в панель гейммастера (ГМ) возможность полностью экспортировать текущее состояние игровой сессии в один самодостаточный JSON-файл и восстанавливать сессию из такого JSON-файла с атомарной заменой данных в БД, сохранением аватаров и синхронизацией подключённых клиентов по SSE.

---

## 2. Границы и требования

### 2.1. Формат снимка сессии (`SessionSnapshotV1`)
* Версионированный JSON-объект (`version: 1`, `exportedAt: ISO-8601`).
* Включает полное состояние сессии:
  * `characters`: все персонажи (`id`, `name`, `accessToken`, `level`, `strength`, `agility`, `magic`, `unspentStatPoints`, `avatarDataUrl`, `createdAt`, `updatedAt`) и все вложенные коллекции:
    * `skills` (`id`, `name`, `description`, `level`);
    * `spells` (`id`, `name`, `description`);
    * `statusEffects` (`id`, `name`, `description`, `kind`, `duration`);
    * `inventory` (`id`, `name`, `quantity`, `description`);
    * `notes` (`id`, `title`, `content`, `visibility`, `createdAt`, `updatedAt`);
    * `playerNotes` (`id`, `title`, `content`, `createdAt`, `updatedAt`).
  * `quests`: все квесты (`id`, `title`, `description`, `status`, `isGlobal`, `createdAt`, `updatedAt`, `characterIds`, `steps` с `id`, `sortOrder`, `title`, `status`, `isHidden`).
  * `diceRolls`: история бросков кубиков и случайных чисел (`id`, `rollerRole`, `characterId`, `rollerName`, `kind`, `formula`, `results`, `modifier`, `total`, `isPrivate`, `label`, `createdAt`).
* **Аватары в снимке:**
  * При экспорте существующий файл аватара из `UPLOAD_DIR` кодируется в `avatarDataUrl` (`data:image/webp;base64,...`). Если файл отсутствует или аватара нет, записывается `null`.
  * При импорте каждый непустой `avatarDataUrl` валидируется (разрешённые MIME: `webp`, `png`, `jpeg`, размер до 5 МБ) и перекодируется через `sharp` в `256×256` WebP до начала транзакции БД.

### 2.2. Контракты API (строго `@Roles('GM')`)
* `GET /api/gm/session/export` — возвращает полный снимок `SessionSnapshotV1` (`200 OK`, `Cache-Control: no-store`). Для `PLAYER` возвращает `403 Forbidden`, без токена — `401 Unauthorized`.
* `POST /api/gm/session/import` — принимает `SessionSnapshotV1` (допускает крупные снимки с встроенными аватарами — лимит JSON тела увеличен до `15mb`), строго валидирует структуру, целочисленные поля (`@IsInt()`, включая нулевые и отрицательные значения), уникальность идентификаторов и `accessToken`, ссылочную целостность (`quest.characterIds`, `diceRoll.characterId`) и валидность `avatarDataUrl`.
  * Атомарно заменяет содержимое БД в одной транзакции Prisma (`prisma.$transaction`).
  * При любой ошибке валидации или записи в БД текущее состояние БД и файлы на диске остаются нетронутыми (временно записанные новые аватары откатываются).
  * После успешного коммита старые файлы аватаров удаляются с диска.
  * Возвращает `200 OK` с `{ restored: true, counts: { characters, quests, diceRolls, avatars } }`.

### 2.3. Real-time синхронизация по SSE
* В `SseEventPayload` добавляется лёгкий сигнал инвалидации `{ type: 'SESSION_RESTORED' }` (без приватного payload).
* После успешного восстановления сессии:
  * активные SSE-соединения игроков (`PLAYER`), чей `accessToken` отсутствует в восстановленной сессии или привязан к другому `characterId`, немедленно отзываются (`ACCESS_REVOKED`) и закрываются;
  * всем оставшимся подключённым клиентам (`GM` и сохранившим доступ игрокам) отправляется `{ type: 'SESSION_RESTORED' }`;
  * клиенты при получении `SESSION_RESTORED` молча перезагружают актуальные данные (ГМ — персонажей, квесты, броски; игрок — свой лист, партию, квесты, броски).

### 2.4. Frontend (Панель гейммастера)
* В шапке `GmLayoutView.vue` добавляются действия:
  * **«Экспорт JSON»** — запрашивает `GET /api/gm/session/export` и скачивает файл `nri-session-YYYY-MM-DD_HH-mm.json`, отображает статус успешного экспорта.
  * **«Восстановить»** — открывает модальное окно `GmSessionRestoreModal.vue`:
    * предупреждение о полной замене текущей сессии;
    * выбор `.json` файла, клиентский предпросмотр содержимого (версия, дата экспорта, количество и имена персонажей, количество квестов и бросков) и мгновенное сообщение об ошибке при некорректном файле;
    * кнопка подтверждения «Восстановить сессию» с индикатором загрузки, отображением ошибок сервера и автоматическим обновлением всех сторов (`characters`, `quests`, `rolls`) после успеха.

---

## 3. Затрагиваемые файлы

### Backend
* `backend/src/setup-app.ts` — увеличение лимита JSON тела (`15mb`) для импорта снимков с аватарами.
* `backend/src/uploads/avatars.service.ts` — методы `readAvatarAsDataUrl`, `decodeAndValidateAvatarDataUrl`, `writeProcessedAvatar`.
* `backend/src/events/events.types.ts` — событие `SESSION_RESTORED`.
* `backend/src/events/events.service.ts` — методы `emitSessionRestored()` и `reconcilePlayerSessions(...)`.
* `backend/src/session/dto/import-session.dto.ts` — DTO валидации снимка `SessionSnapshotV1`.
* `backend/src/session/session.service.ts` — логика экспорта и атомарного восстановления сессии.
* `backend/src/session/session.controller.ts` — `GET /api/gm/session/export`, `POST /api/gm/session/import`.
* `backend/src/session/session.module.ts` — NestJS-модуль сессии.
* `backend/src/app.module.ts` — регистрация `SessionModule`.
* `backend/test/task-17.e2e-spec.ts` — интеграционные тесты на реальной SQLite БД и временном `UPLOAD_DIR`.

### Frontend
* `frontend/src/types/api.ts` — типы `SessionSnapshot`, `RestoreSessionResult`, событие SSE `SESSION_RESTORED`.
* `frontend/src/services/api.ts` — `gmApi.exportSession` и `gmApi.importSession`.
* `frontend/src/services/sse.ts` — парсинг `SESSION_RESTORED`.
* `frontend/src/stores/gm.ts` — экшены `exportSession`, `importSession`, обработка SSE `SESSION_RESTORED`.
* `frontend/src/stores/player.ts` — обработка SSE `SESSION_RESTORED`.
* `frontend/src/components/gm/GmSessionRestoreModal.vue` — модальное окно выбора файла, предпросмотра и подтверждения восстановления.
* `frontend/src/views/GmLayoutView.vue` — кнопки «Экспорт JSON» и «Восстановить», уведомление об успехе и подключение модального окна.
* `frontend/src/__tests__/gm-session-backup.spec.ts` — тесты экспорта, валидации/восстановления и реакции на `SESSION_RESTORED`.

### Документация
* `docs/tasks/TASK-17.md`, `docs/tasks/TASK-17-result.md`, `docs/tasks/README.md`, `SPEC.md`, `AGENTS.md`, `README.md`.

---

## 4. План интеграционного тестирования

### Backend (`backend/test/task-17.e2e-spec.ts`)
1. Авторизация и роли: `401` без токена / с невалидным токеном; `403` для `PLAYER` на `GET /api/gm/session/export` и `POST /api/gm/session/import`.
2. Полный round-trip экспорта и восстановления:
   * создание 2 персонажей (включая отрицательные статы/навыки/количество предметов, заклинания, эффекты, мастерские заметки всех 4 уровней видимости, блокнот игрока и загруженный аватар), 2 квестов (глобального и персонального со скрытыми/открытыми шагами) и бросков кубиков (открытого и закрытого);
   * экспорт в JSON и проверка полноты снимка (включая `avatarDataUrl` и `accessToken`);
   * изменение/удаление данных в текущей БД (создание лишнего персонажа, изменение имени, очистка бросков);
   * импорт сохранённого снимка и проверка полного восстановления всех сущностей, связей, отрицательных чисел, `accessToken`, доступности восстановленного аватара по `/uploads/...` и удаления старых файлов аватаров с диска;
   * проверка возможности восстановления пустой сессии и крупного снимка (`> 100 KB`).
3. Валидация и откат при ошибках:
   * неверная версия (`version: 2`), дублирующиеся `id`/`accessToken`, битая ссылка `quest.characterIds` / `diceRoll.characterId`, повреждённый `avatarDataUrl` -> `400 Bad Request`, при этом текущая БД и текущие файлы аватаров не изменяются.
4. SSE при восстановлении:
   * подключённые GM, «выживший» игрок и «удалённый» (отсутствующий в снимке) игрок;
   * после `POST /api/gm/session/import`: «удалённый» игрок получает `ACCESS_REVOKED` и разрыв потока, а GM и «выживший» игрок получают `SESSION_RESTORED`.

### Frontend (`frontend/src/__tests__/gm-session-backup.spec.ts`)
1. Кнопка «Экспорт JSON» в панели ГМ вызывает `GET /api/gm/session/export`, формирует скачивание `.json`-файла и показывает сообщение об успехе.
2. Модальное окно «Восстановить»:
   * при загрузке битого JSON или JSON с неверной структурой выводит понятную ошибку и блокирует отправку;
   * при загрузке валидного снимка показывает предпросмотр (персонажи, квесты, броски), по подтверждению отправляет `POST /api/gm/session/import`, перезагружает сторы (`characters`, `quests`, `rolls`) и отображает результат.
3. Реакция `usePlayerStore` и `useGmStore` на SSE-событие `SESSION_RESTORED` (обновление всех данных).

---

## 5. Чеклист Definition of Done
- [ ] Реализованы `GET /api/gm/session/export` и `POST /api/gm/session/import` (`@Roles('GM')`) с поддержкой встроенных аватаров (`sharp`), строгой валидацией (с разрешением отрицательных целых чисел) и атомарным восстановлением в транзакции Prisma.
- [ ] Реализована безопасная синхронизация SSE: `reconcilePlayerSessions` (`ACCESS_REVOKED` для отсутствующих/изменённых токенов) и `SESSION_RESTORED` для оставшихся клиентов.
- [ ] Реализован UI экспорта и восстановления сессии в панели ГМ (`GmLayoutView.vue` + `GmSessionRestoreModal.vue`) с предпросмотром и подтверждением.
- [ ] Написаны и проходят интеграционные тесты бэкенда (`task-17.e2e-spec.ts`) и тесты фронтенда (`gm-session-backup.spec.ts`), все ранее написанные тесты проходят без регрессий.
- [ ] `npm run typecheck`, `npm run lint` и `npm run build` проходят без ошибок.
- [ ] Обновлены `SPEC.md`, `AGENTS.md`, `README.md`, `docs/tasks/README.md` и создан отчёт `docs/tasks/TASK-17-result.md`.
