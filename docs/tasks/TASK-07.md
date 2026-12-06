# TASK-07: Загрузка аватаров (`sharp`) и Real-time синхронизация (SSE)

## 1. Цель и границы задачи

**Цель:** завершить backend-слой — реализовать загрузку, валидацию и конвертацию аватаров персонажей в `256×256` WebP через `sharp` с очисткой старых файлов, а также модуль real-time событий **Server-Sent Events (`GET /api/events?token=...`)** с рассылкой сигналов инвалидации при всех мутациях данных и принудительным закрытием SSE-сессий при перевыпуске токена или удалении персонажа.

### Входит в задачу
* **Загрузка и раздача аватаров:**
  * `POST /api/gm/characters/:id/avatar` (`@Roles('GM')`, `200 OK`): приём `multipart/form-data` (поле `file`), проверка MIME (`image/jpeg`, `image/png`, `image/webp`) и лимита `5 МБ`, обработка через `sharp` (`256×256`, `fit: 'cover'`, формат `webp`), сохранение в `UPLOAD_DIR`.
  * Раздача статики из `UPLOAD_DIR` по префиксу `/uploads/`.
  * Автоматическое удаление предыдущего файла аватара с диска при загрузке нового аватара и при удалении персонажа (`DELETE /api/gm/characters/:id`).
* **Real-time SSE (`EventsModule`):**
  * Эндпоинт `GET /api/events?token=<token>` (доступен `GM` и `PLAYER`, валидация query-токена, `401` при ошибке).
  * Рассылка лёгких сигналов инвалидации без приватного payload:
    * `{ "type": "CHARACTER_UPDATED", "characterId": "..." }` — при любых изменениях персонажа, его уровня/статов, навыков, заклинаний, эффектов, инвентаря, мастерских заметок, **блокнота игрока** и аватара;
    * `{ "type": "QUESTS_UPDATED" }` — при любых изменениях квестов, шагов и их порядка.
  * Периодический keep-alive сигнал/комментарий (каждые 25 секунд) для предотвращения обрыва idle-соединений.
  * Принудительный отзыв активных SSE-соединений персонажа при `POST /api/gm/characters/:id/regenerate-token` и `DELETE /api/gm/characters/:id` (отправка финального события `{ "type": "ACCESS_REVOKED" }` и закрытие потока сервером).
* Интеграционные тесты `task-07.e2e-spec.ts` (реальные изображения через `sharp` во временный `UPLOAD_DIR` и реальные открытые HTTP/SSE-соединения).

### Не входит в задачу
* Фронтенд-клиент и UI (`TASK-08`–`TASK-11`).
* Раздача собранного SPA фронтенда и Docker (`TASK-12`).

---

## 2. Список создаваемых / изменяемых файлов

* `backend/src/events/events.types.ts`
* `backend/src/events/events.service.ts`
* `backend/src/events/events.controller.ts`
* `backend/src/events/events.module.ts`
* `backend/src/uploads/avatars.service.ts`
* `backend/src/setup-app.ts` (раздача `/uploads` из `process.env.UPLOAD_DIR`)
* `backend/src/auth/token.guard.ts` (поддержка чтения `?token=...` для SSE-маршрута либо специализированный `SseTokenGuard`)
* `backend/src/characters/characters.service.ts` (интеграция с `EventsService` и `AvatarsService`)
* `backend/src/characters/gm-characters.controller.ts` (эндпоинт `POST :id/avatar`)
* `backend/src/character-items/character-items.service.ts` (эмиссия `CHARACTER_UPDATED`)
* `backend/src/notes/notes.service.ts` (эмиссия `CHARACTER_UPDATED` при мутациях `CharacterNote` и `PlayerNote`)
* `backend/src/quests/quests.service.ts` (эмиссия `QUESTS_UPDATED`)
* `backend/src/app.module.ts`
* `backend/test/helpers/test-db.ts` / `backend/test/helpers/test-app.ts` (создание и очистка временного `UPLOAD_DIR`)
* `backend/test/task-07.e2e-spec.ts`

---

## 3. Детальный план реализации и контракты

### 3.1. Загрузка и хранение аватаров (`POST /api/gm/characters/:id/avatar`)
1. Используется `FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } })`.
   * При превышении 5 МБ возвращается `413 Payload Too Large` или `400 Bad Request`.
   * При отсутствии файла или неподдерживаемом MIME (`!== 'image/jpeg' && !== 'image/png' && !== 'image/webp'`) — `400 Bad Request`.
2. Если персонаж `:id` не найден — `404 Not Found` (до записи файла на диск).
3. Буфер прогоняется через `sharp(file.buffer).resize(256, 256, { fit: 'cover' }).webp({ quality: 85 }).toBuffer()`. Если буфер повреждён и не является валидным изображением, ошибка `sharp` перехватывается и преобразуется в `400 Bad Request`.
4. Директория `process.env.UPLOAD_DIR` создаётся рекурсивно (`fs.mkdir(..., { recursive: true })`), файл сохраняется под уникальным именем `<characterId>-<cuid/uuid>.webp`.
5. В БД обновляется `avatarUrl = '/uploads/<filename>.webp'`. Если у персонажа ранее был старый файл аватара, старый файл безопасно удаляется (`fs.unlink` с игнорированием `ENOENT`).
6. При `DELETE /api/gm/characters/:id` также удаляется файл аватара удалённого персонажа и рассылается `CHARACTER_UPDATED` + закрытие SSE удалённого персонажа.

### 3.2. Архитектура `EventsService` и `GET /api/events`
1. `GET /api/events?token=<token>`:
   * Если `token` не передан или невалиден — `401 Unauthorized` (обычный HTTP-ответ до открытия SSE-потока).
   * Если валиден — создаётся RxJS `Observable<MessageEvent>`, привязанный к метаданным клиента `{ clientId, role, characterId, token }`.
   * При закрытии HTTP-соединения клиентом (`req.on('close', ...)`) подписка и таймер keep-alive корректно очищаются (чтобы не было утечек памяти и зависших таймеров в тестах).
2. Типы отправляемых JSON-сообщений (`event.data`):
   * `{ type: 'CONNECTED', role: 'GM' | 'PLAYER' }` (опциональное стартовое событие подтверждения подписки);
   * `{ type: 'CHARACTER_UPDATED', characterId: string }`;
   * `{ type: 'QUESTS_UPDATED' }`;
   * `{ type: 'ACCESS_REVOKED' }` — отправляется персональным соединениям при отзыве их токена или удалении их персонажа, после чего поток завершается (`subject.complete()` / `res.end()`).

### 3.3. Покрытие мутаций событиями
* **`CHARACTER_UPDATED` (`characterId`):**
  * `POST / PATCH / DELETE /api/gm/characters(/:id)`
  * `POST /api/gm/characters/:id/level-up`
  * `POST /api/gm/characters/:id/avatar`
  * `POST /api/me/spend-stat`
  * `POST / PATCH / DELETE` для `Skill`, `Spell`, `StatusEffect`, `InventoryItem`, `CharacterNote` (включая `PATCH .../visibility`), а также `PlayerNote` (`POST / PATCH / DELETE /api/me/player-notes`).
* **`QUESTS_UPDATED`:**
  * `POST / PATCH / DELETE /api/gm/quests(/:id)`
  * `POST / PATCH / DELETE` шагов квеста и `PATCH /api/gm/quests/:id/steps/reorder`.

---

## 4. План интеграционных тестов (`backend/test/task-07.e2e-spec.ts`)

1. **Загрузка и конвертация аватаров:**
   * генерация реального PNG-изображения `600×400` в тесте через `sharp`, загрузка на `POST /api/gm/characters/:id/avatar` -> `200`, `avatarUrl` оканчивается на `.webp`;
   * `GET <avatarUrl>` отдаёт `200`, `Content-Type: image/webp`, а метаданные возвращённого изображения через `sharp` подтверждают размер ровно `256×256`;
   * повторная загрузка нового аватара удаляет предыдущий `.webp` файл с диска;
   * удаление персонажа удаляет его `.webp` файл с диска;
   * загрузка текстового файла / битого буфера / файла `> 5 МБ` / вызов игроком (`403`) отклоняются корректными кодами ошибок.
2. **Авторизация SSE:**
   * `GET /api/events` без `?token=` или с неверным токеном возвращает `401`;
   * подключение с `GM_TOKEN` и с `accessToken` игрока устанавливает поток `text/event-stream` (`200`).
3. **Доставка событий инвалидации в реальном времени:**
   * при открытом SSE-соединении изменение статов/навыков/заметок мастера доставляет событие `CHARACTER_UPDATED` с нужным `characterId` и **без** утечки содержимого заметки в самом событии;
   * добавление записи в `PlayerNote` игроком доставляет `CHARACTER_UPDATED` подключённому ГМ;
   * создание/изменение квеста или шага доставляет `QUESTS_UPDATED`.
4. **Отзыв доступа активной SSE-сессии:**
   * игрок подключён к `GET /api/events?token=<old_token>`;
   * ГМ вызывает `POST /api/gm/characters/:id/regenerate-token` (и отдельно проверяется `DELETE /api/gm/characters/:id`);
   * клиент игрока получает сигнал `ACCESS_REVOKED` и его HTTP SSE-поток автоматически закрывается сервером.

---

## 5. Чеклист Definition of Done (для `docs/tasks/TASK-07-result.md`)

- [ ] Изучен план `docs/tasks/TASK-07.md`, реализованы загрузка аватаров (`sharp` WebP 256×256) и `EventsModule` (`@Sse`).
- [ ] Нет утечек памяти и незакрытых таймеров/потоков после завершения e2e-тестов (`jest` завершается чисто без `--forceExit`).
- [ ] `npm run typecheck`, `npm run lint`, `npm run build` проходят без ошибок.
- [ ] Проходят тесты `task-07.e2e-spec.ts` и все тесты задач `TASK-01`–`TASK-06`.
- [ ] Создан отчёт `docs/tasks/TASK-07-result.md` с результатами тестов и подтверждением DoD.
