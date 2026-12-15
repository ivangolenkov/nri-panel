# TASK-19 — Встроенные WebRTC аудио/видеозвонки на базе LiveKit (Cloud и Self-Hosted)

## 1. Цель
Добавить в **NRI Panel** встроенные аудио/видеозвонки и демонстрацию экрана на базе **LiveKit** с единой реализацией, поддерживающей как **LiveKit Cloud** (бесплатный тариф Build), так и **self-hosted LiveKit** в Docker, с нативным UI без `<iframe>`, сохранением активного звонка при переключении вкладок и опциональным включением через переменные окружения.

## 2. Границы задачи
* **Опциональность:** при отсутствии переменных окружения `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` звонки корректно отключены (`enabled: false`), кнопка звонка не отображается, а существующий функционал не затрагивается.
* **БД (Prisma + SQLite):**
  * Singleton-модель `CallRoom` (`id`, `roomSlug`, `isActive`, `updatedAt`) для хранения активного статуса звонка и имени текущей комнаты.
  * Секреты LiveKit (`LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) никогда не сохраняются в БД и не попадают в экспорт/импорт сессии.
* **Backend (`CallModule`):**
  * `LiveKitTokenService` — динамическое чтение `process.env.LIVEKIT_*`, валидация конфигурации (`ws://` / `wss://`), генерация и подпись **HS256 JWT** через встроенный `node:crypto` (без сторонних библиотек).
  * Эндпоинты:
    * `GET /api/call/status` (`GM` и `PLAYER`) — возвращает `{ enabled, isActive, roomName }`.
    * `POST /api/call/token` (`GM` и `PLAYER`) — возвращает `503 Service Unavailable`, если LiveKit не настроен; иначе выдаёт свежий HS256 JWT (`url`, `token`, `roomName`, `identity`, `displayName`, `isModerator`, `expiresAt`) с метаданными роли, `characterId` и `avatarUrl`.
    * `PATCH /api/gm/call/state` (`@Roles('GM')`) — включение/выключение статуса звонка (`isActive: boolean`) с рассылкой SSE `CALL_UPDATED`.
    * `POST /api/gm/call/reset-room` (`@Roles('GM')`) — ротация `roomSlug` (создание новой комнаты) с рассылкой SSE `CALL_UPDATED`.
  * SSE: лёгкий сигнал инвалидации `{ type: 'CALL_UPDATED' }` без приватного payload.
* **Frontend (Vue 3 + `livekit-client`):**
  * `frontend/src/services/livekit.ts` — типизированная обёртка над `livekit-client` (`Room`, устройства, треки, `startAudio()`, `adaptiveStream`, `dynacast`).
  * `frontend/src/stores/call.ts` — Pinia store состояния звонка, участников, активных спикеров, громкости участников, устройств, режимов окна (`closed` / `expanded` / `minimized`) и авто-отключения при `ACCESS_REVOKED`.
  * `frontend/src/components/shared/CallWidget.vue` + `CallParticipantTile.vue`:
    * плавающая кнопка «Звонок» (с индикатором активного звонка по SSE и счётчиком участников);
    * pre-join настройки (микрофон, камера выкл. по умолчанию, выбор устройств);
    * развёрнутая панель с сеткой участников (видео или аватар персонажа с подсветкой говорящего, локальная громкость каждого участника), демонстрацией экрана, выбором устройств и мастерскими действиями (`isActive`, сброс комнаты);
    * свёрнутый мини-бар (`minimized`), позволяющий переключаться между вкладками и открывать «Кубики» без разрыва соединения.
  * Интеграция в `PlayerLayoutView.vue` и `GmLayoutView.vue`, а также обработка `CALL_UPDATED` и `ACCESS_REVOKED` в `player.ts` и `gm.ts`.
* **Инфраструктура и документация запуска:**
  * Обновление `.env.example`, `docker-compose.yml`, `docker-compose.local.yml`.
  * Создание `docker-compose.livekit.yml` (single-node self-hosted LiveKit без Redis) и `livekit.yaml.example`.
  * Создание `docs/livekit-setup.md` с подробными пошаговыми инструкциями для **LiveKit Cloud** и **Self-Hosted LiveKit** (включая Caddy/Nginx, порты фаервола, генерацию ключей и переезд Cloud ↔ Self-Hosted) и ссылка на него из `README.md`.

## 3. Контракты API и JWT

### JWT (LiveKit HS256)
* **Header:** `{ "alg": "HS256", "typ": "JWT" }`
* **Payload:**
  * `iss`: `LIVEKIT_API_KEY`
  * `sub`: `"gm"` (для `GM`) или `"player:<characterId>"` (для `PLAYER`)
  * `name`: `"Гейммастер"` или `character.name`
  * `metadata`: JSON `{ "role": "GM" | "PLAYER", "characterId": string | null, "avatarUrl": string | null }`
  * `nbf`: `now - 10`
  * `exp`: `now + ttl` (по умолчанию `14400` сек)
  * `video`: `{ "room": "<roomName>", "roomJoin": true, "canPublish": true, "canSubscribe": true, "canPublishData": false, "roomAdmin": boolean }` (`roomAdmin: true` только для `GM`)

### REST API
* `GET /api/call/status` (`GM` / `PLAYER`) → `200`: `{ enabled: boolean, isActive: boolean, roomName: string | null }`
* `POST /api/call/token` (`GM` / `PLAYER`) → `200`: `{ url, token, roomName, identity, displayName, isModerator, expiresAt }` (`503`, если LiveKit не настроен)
* `PATCH /api/gm/call/state` (`@Roles('GM')`, body `{ isActive: boolean }`) → `200`: `CallStatus`
* `POST /api/gm/call/reset-room` (`@Roles('GM')`) → `200`: `CallStatus`

## 4. План тестирования
1. **Backend интеграционные тесты (`backend/test/task-19.e2e-spec.ts`):**
   * Без `LIVEKIT_*` → `GET /api/call/status` возвращает `{ enabled: false, isActive: false, roomName: null }`, `POST /api/call/token` возвращает `503`.
   * Авторизация: `401` без токена / с невалидным или отозванным токеном; `403` для `PLAYER` на `PATCH /api/gm/call/state` и `POST /api/gm/call/reset-room`.
   * Выдача и криптографическая проверка подписи `HS256` JWT для `GM` (`roomAdmin: true`, `sub: "gm"`) и `PLAYER` (`roomAdmin: false`, `sub: "player:<id>"`, `name`, `metadata.avatarUrl`).
   * Валидация DTO на `PATCH /api/gm/call/state` (`400` на невалидное тело).
   * Ротация комнаты (`POST /api/gm/call/reset-room`) меняет `roomName`, сохраняет в SQLite и рассылает SSE `CALL_UPDATED` подключённым клиентам.
2. **Frontend тесты (`frontend/src/__tests__/call-widget.spec.ts`):**
   * Виджет скрыт при `enabled: false`.
   * Отображение кнопки и живого индикатора при `isActive: true` и обновлении по SSE `CALL_UPDATED`.
   * Вход в звонок, отображение локального и удалённых участников, подсветка говорящего, управление микрофоном/камерой, сворачивание в мини-бар с сохранением активного звонка при переключении вкладок, выход из звонка.
   * Автоматическое отключение от звонка при SSE `ACCESS_REVOKED`.
   * Мастерские кнопки управления статусом звонка и сброса комнаты.

## 5. Definition of Done (DoD)
- [ ] Добавлена модель `CallRoom` в `backend/prisma/schema.prisma`, создана и применена миграция Prisma.
- [ ] Реализован `CallModule` (`LiveKitTokenService`, `CallService`, контроллеры) и SSE-сигнал `CALL_UPDATED`.
- [ ] Реализован нативный фронтенд-клиент LiveKit (`livekit-client`, `useCallStore`, `CallWidget.vue`, `CallParticipantTile.vue`), встроенный в `PlayerLayoutView.vue` и `GmLayoutView.vue` без разрыва звонка при смене вкладок.
- [ ] Добавлены `docker-compose.livekit.yml`, `livekit.yaml.example`, `docs/livekit-setup.md` (инструкции для Cloud и Self-Hosted), обновлены `.env.example`, `docker-compose.yml`, `docker-compose.local.yml`, `README.md`.
- [ ] Написаны и проходят интеграционные тесты бэкенда (`task-19.e2e-spec.ts`) и тесты фронтенда (`call-widget.spec.ts`), все существующие тесты проходят без регрессий.
- [ ] `npm run typecheck`, `npm run lint` и `npm run build` проходят без ошибок.
- [ ] Обновлены `docs/tasks/README.md`, `SPEC.md`, `AGENTS.md` (при необходимости) и создан отчёт `docs/tasks/TASK-19-result.md`.
