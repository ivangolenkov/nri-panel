# TASK-19 — Результат выполнения

## 1. Краткое резюме
Реализованы встроенные WebRTC аудио/видеозвонки и демонстрация экрана на базе **LiveKit** с единым кодом для **LiveKit Cloud** и **self-hosted LiveKit**:
* **БД и Prisma:** добавлена singleton-модель `CallRoom` (`id`, `roomSlug`, `isActive`, `updatedAt`) и создана миграция `20261213011006_add_call_room`.
* **Backend (`CallModule`):**
  * `LiveKitTokenService` динамически читает `process.env.LIVEKIT_*` и подписывает стандартные LiveKit `HS256` JWT через встроенный `node:crypto` (без лишних зависимостей), передавая метаданные роли, `characterId` и `avatarUrl` и выдавая `roomAdmin: true` только ГМ.
  * Реализованы эндпоинты `GET /api/call/status`, `POST /api/call/token` (`GM` и `PLAYER`; graceful degradation `enabled: false` / `503` без `LIVEKIT_*`), а также мастерские `PATCH /api/gm/call/state` и `POST /api/gm/call/reset-room` (`@Roles('GM')`).
  * Добавлен лёгкий SSE-сигнал инвалидации `CALL_UPDATED`.
* **Frontend (Vue 3 + `livekit-client`):**
  * Реализована ленивая загрузка `livekit-client` (отдельный чанк — 0 КБ лишней загрузки, пока звонок не используется) в `frontend/src/services/livekit.ts` и Pinia store `frontend/src/stores/call.ts` (`shallowRef` + `markRaw` для безопасной работы с треками).
  * Созданы компоненты `CallWidget.vue` и `CallParticipantTile.vue`, встроенные на уровне layout в `PlayerLayoutView.vue` и `GmLayoutView.vue`: плавающая кнопка «Звонок» с live-индикатором, pre-join с выключенной камерой по умолчанию и выбором устройств, сетка участников с видео/аватарами, подсветкой говорящего и локальной громкостью, демонстрация экрана, свёрнутый мини-бар (звонок и звук сохраняются при переключении вкладок) и автоматический `disconnect()` при SSE `ACCESS_REVOKED`.
* **Инфраструктура и документация запуска:**
  * Обновлены `.env.example`, `.gitignore`, `docker-compose.yml`, `docker-compose.local.yml`.
  * Созданы `docker-compose.livekit.yml`, `livekit.yaml.example` и подробное руководство `docs/livekit-setup.md` для обоих вариантов (LiveKit Cloud и Self-Hosted LiveKit, включая Caddy/Nginx, порты фаервола и миграцию Cloud ↔ Self-Hosted).

---

## 2. Созданные и изменённые файлы

### Backend
* `backend/prisma/schema.prisma` (изменён)
* `backend/prisma/migrations/20261213011006_add_call_room/migration.sql` (создан)
* `backend/src/events/events.types.ts` (изменён)
* `backend/src/events/events.service.ts` (изменён)
* `backend/src/call/dto/update-call-state.dto.ts` (создан)
* `backend/src/call/livekit-token.service.ts` (создан)
* `backend/src/call/call.service.ts` (создан)
* `backend/src/call/call.controller.ts` (создан)
* `backend/src/call/gm-call.controller.ts` (создан)
* `backend/src/call/call.module.ts` (создан)
* `backend/src/app.module.ts` (изменён)
* `backend/test/task-01.e2e-spec.ts` (изменён)
* `backend/test/task-19.e2e-spec.ts` (создан)

### Frontend
* `frontend/package.json` (изменён — добавлен `livekit-client`)
* `package-lock.json` (изменён)
* `frontend/src/types/api.ts` (изменён)
* `frontend/src/services/api.ts` (изменён)
* `frontend/src/services/sse.ts` (изменён)
* `frontend/src/services/livekit.ts` (создан)
* `frontend/src/stores/call.ts` (создан)
* `frontend/src/stores/player.ts` (изменён)
* `frontend/src/stores/gm.ts` (изменён)
* `frontend/src/components/shared/CallParticipantTile.vue` (создан)
* `frontend/src/components/shared/CallWidget.vue` (создан)
* `frontend/src/views/PlayerLayoutView.vue` (изменён)
* `frontend/src/views/GmLayoutView.vue` (изменён)
* `frontend/src/__tests__/call-widget.spec.ts` (создан)

### Инфраструктура и документация
* `.env.example` (изменён)
* `.gitignore` (изменён)
* `docker-compose.yml` (изменён)
* `docker-compose.local.yml` (изменён)
* `docker-compose.livekit.yml` (создан)
* `livekit.yaml.example` (создан)
* `docs/livekit-setup.md` (создан)
* `docs/tasks/TASK-19.md` (создан)
* `docs/tasks/TASK-19-result.md` (создан)
* `docs/tasks/README.md` (изменён)
* `SPEC.md` (изменён)
* `AGENTS.md` (изменён)
* `README.md` (изменён)

---

## 3. Результаты верификации

| Команда | Результат |
| :--- | :--- |
| `npm run typecheck` | PASS (`backend`: `tsc --noEmit`, `frontend`: `vue-tsc --noEmit`, 0 ошибок) |
| `npm run lint` | PASS (`backend` и `frontend` ESLint, 0 ошибок, 0 предупреждений) |
| `npm run build` | PASS (`nest build` + `vite build`, 114 модулей; `livekit-client` вынесен в отдельный lazy-чанк) |
| `npm run test:frontend` | PASS — **10/10** тестовых файлов, **44/44** тестов (включая `call-widget.spec.ts`: 3/3) |
| `npm run test --workspace=backend -- --testPathIgnorePatterns=task-12` | PASS — **12/12** интеграционных наборов, **53/53** тестов (включая `task-19.e2e-spec.ts`: 3/3) |

*(Docker/testcontainers suite `task-12.e2e-spec.ts` не запускался локально в данном прогоне, так как требует запущенного Docker-демона.)*

---

## 4. Чеклист Definition of Done
- [x] Добавлена модель `CallRoom` в `backend/prisma/schema.prisma`, создана и применена миграция Prisma.
- [x] Реализован `CallModule` (`LiveKitTokenService`, `CallService`, контроллеры) и SSE-сигнал `CALL_UPDATED`.
- [x] Реализован нативный фронтенд-клиент LiveKit (`livekit-client`, `useCallStore`, `CallWidget.vue`, `CallParticipantTile.vue`), встроенный в `PlayerLayoutView.vue` и `GmLayoutView.vue` без разрыва звонка при смене вкладок.
- [x] Добавлены `docker-compose.livekit.yml`, `livekit.yaml.example`, `docs/livekit-setup.md` (инструкции для Cloud и Self-Hosted), обновлены `.env.example`, `docker-compose.yml`, `docker-compose.local.yml`, `README.md`.
- [x] Написаны и проходят интеграционные тесты бэкенда (`task-19.e2e-spec.ts`) и тесты фронтенда (`call-widget.spec.ts`), все существующие тесты проходят без регрессий.
- [x] `npm run typecheck`, `npm run lint` и `npm run build` проходят без ошибок.
- [x] Обновлены `docs/tasks/README.md`, `SPEC.md`, `AGENTS.md` и создан отчёт `docs/tasks/TASK-19-result.md`.
