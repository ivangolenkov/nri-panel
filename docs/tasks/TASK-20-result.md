# TASK-20 — Результат выполнения

## 1. Краткое резюме
Выполнена переработка логики и UI/UX встроенных WebRTC-звонков (LiveKit):
* **Единая постоянная комната:** удалены `POST /api/gm/call/reset-room`, `PATCH /api/gm/call/state` и кнопка «Новая комната» — кампания использует одну постоянную комнату (`LIVEKIT_ROOM_PREFIX`, по умолчанию `nri-panel`).
* **Автоматический статус `Live`:** добавлен `POST /api/call/presence` (`{ inCall, clientId }`) с серверным TTL (60 с), периодическим heartbeat (25 с), `pagehide` keepalive и немедленной очисткой при отзыве токена или удалении персонажа. Индикатор `Live` активен автоматически, пока в звонке участвует хотя бы один человек (`participantCount > 0`), изменения рассылаются по SSE `CALL_UPDATED`.
* **Глобальное закрепление спикера мастером:** добавлено поле `CallRoom.pinnedIdentity` (миграция `20261214202341_add_call_room_pinned_identity`) и эндпоинт `PATCH /api/gm/call/pin` (`@Roles('GM')`) с синхронизацией по SSE `CALL_UPDATED`.
* **Полноэкранная вкладка «Звонок» (`CallTab.vue` + `CallParticipantTile.vue` + `CallPersistentHost.vue`):**
  * Перенесена в основную навигацию игрока (`Персонаж | Партия | Квесты | Отношения | Звонок`) и ГМ (`Персонажи | Квесты | Отношения | Звонок`) и занимает весь viewport при открытии.
  * Главную (большую) часть экрана занимает закреплённый мастером участник либо текущий/последний говорящий (или активная демонстрация экрана).
  * Справа расположена колонка «окошек» камер/аватаров участников (на мобильных — компактная горизонтальная лента) с явной красной иконкой перечёркнутого микрофона при выключенном микрофоне, ползунком громкости и кнопкой закрепления у ГМ.
  * Кнопки управления микрофоном, камерой, демонстрацией экрана, выбором устройств и выходом оформлены понятными SVG-иконками.
  * При переключении на другие вкладки LiveKit-соединение и звук сохраняются, а внизу отображается компактный мини-бар с иконками и возвратом на вкладку «Звонок».
* **Запрос прав на устройства до показа селекторов:** `requestMediaPermissionsAndListDevices()` запрашивает доступ к микрофону/камере (с fallback на audio-only и освобождением временных треков) до отображения `<select>`, поэтому сразу выводятся реальные названия устройств вместо заглушек.

---

## 2. Созданные и изменённые файлы

### Backend
* `backend/prisma/schema.prisma` (изменён)
* `backend/prisma/migrations/20261214202341_add_call_room_pinned_identity/migration.sql` (создан)
* `backend/src/call/dto/update-call-state.dto.ts` (удалён)
* `backend/src/call/dto/update-call-presence.dto.ts` (создан)
* `backend/src/call/dto/update-call-pin.dto.ts` (создан)
* `backend/src/call/call.service.ts` (изменён)
* `backend/src/call/call.controller.ts` (изменён)
* `backend/src/call/gm-call.controller.ts` (изменён)
* `backend/src/characters/characters.module.ts` (изменён)
* `backend/src/characters/characters.service.ts` (изменён)
* `backend/test/task-19.e2e-spec.ts` (обновлён под единую комнату, presence и pin)

### Frontend
* `frontend/src/types/api.ts` (изменён)
* `frontend/src/services/api.ts` (изменён)
* `frontend/src/services/livekit.ts` (изменён)
* `frontend/src/stores/call.ts` (изменён)
* `frontend/src/components/shared/CallWidget.vue` (удалён)
* `frontend/src/components/shared/CallParticipantTile.vue` (изменён)
* `frontend/src/components/shared/CallTab.vue` (создан)
* `frontend/src/components/shared/CallPersistentHost.vue` (создан)
* `frontend/src/views/PlayerLayoutView.vue` (изменён)
* `frontend/src/views/GmLayoutView.vue` (изменён)
* `frontend/src/__tests__/call-widget.spec.ts` (обновлён под вкладку «Звонок», права на устройства, spotlight и pin)

### Документация
* `docs/tasks/TASK-20.md` (создан)
* `docs/tasks/TASK-20-result.md` (создан)
* `docs/tasks/README.md` (изменён)
* `docs/livekit-setup.md` (изменён)
* `SPEC.md` (изменён)
* `AGENTS.md` (изменён)
* `README.md` (изменён)

---

## 3. Результаты верификации

| Команда | Результат |
| :--- | :--- |
| `npm run typecheck` | PASS (`backend`: `tsc --noEmit`, `frontend`: `vue-tsc --noEmit`, 0 ошибок) |
| `npm run lint` | PASS (`backend` и `frontend` ESLint, 0 ошибок, 0 предупреждений) |
| `npm run build` | PASS (`nest build` + `vite build`, 116 модулей; `livekit-client` в отдельном lazy-чанке) |
| `npm run test:frontend` | PASS — **10/10** тестовых файлов, **44/44** тестов (включая `call-widget.spec.ts`: 3/3) |
| `npm run test --workspace=backend -- --testPathIgnorePatterns=task-12` | PASS — **12/12** интеграционных наборов, **53/53** тестов (включая `task-19.e2e-spec.ts`: 3/3) |

*(Docker/testcontainers suite `task-12.e2e-spec.ts` не запускался локально, так как требует запущенного Docker-демона.)*

---

## 4. Чеклист Definition of Done
- [x] Добавлено поле `pinnedIdentity` в `CallRoom` и применена миграция Prisma.
- [x] Убрана ротация комнат, реализован автоматический статус `Live` (`POST /api/call/presence` + TTL) и закрепление участника мастером (`PATCH /api/gm/call/pin`) с SSE `CALL_UPDATED`.
- [x] Реализована полноэкранная вкладка «Звонок» (`CallTab.vue`, `CallParticipantTile.vue`, `CallPersistentHost.vue`) с главной сценой (говорящий / закреплённый ГМ), правой колонкой камер, индикатором выключенного микрофона и иконками управления.
- [x] Запрос прав на камеру/микрофон выполняется до показа селекторов устройств, отображаются реальные названия устройств.
- [x] Все backend- и frontend-тесты проходят без регрессий; `npm run typecheck`, `npm run lint`, `npm run build` — PASS.
- [x] Обновлены `docs/tasks/README.md`, `SPEC.md`, `AGENTS.md`, `README.md`, `docs/livekit-setup.md` и создан отчёт `docs/tasks/TASK-20-result.md`.
