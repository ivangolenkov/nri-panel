# TASK-21 — Результат выполнения

## 1. Краткое резюме
Реализована локальная запись звонков партии прямо в браузере участника (ГМ или игрока) с выбором режима **«Видео + аудио (Canvas)»** или **«Только аудио»** и синхронизацией индикатора `REC` между участниками по SSE:
* **Backend (`CallModule`):**
  * Расширен `UpdateCallPresenceDto` опциональным полем `isRecording?: boolean`.
  * Расширен `CallStatusResponse` полем `activeRecorders: Array<{ identity: string; displayName: string }>` (отсортировано детерминированно: `GM` первым, далее по имени).
  * `CallService` отслеживает флаг `isRecording` в live-сессиях присутствия, рассылает SSE `CALL_UPDATED` при старте/остановке записи и автоматически очищает статус записи при выходе, истечении TTL, отзыве токена или удалении персонажа.
* **Frontend — сервис локальной записи (`call-recorder.ts` + `livekit.ts`):**
  * В `CallParticipantSnapshot` добавлены `localAudioTrack` (локальный микрофон для записи без локального эха) и `screenShareAudioTrack` (аудио демонстрации экрана).
  * Реализован `CallAudioMixer` (`Web Audio API` + нулевой silent-генератор для стабильного потока даже при всех выключенных микрофонах + динамическое подключение/отключение треков участников с учётом `participantVolumes`).
  * Реализован `CallCanvasCompositor` (`1280×720`, 24 fps, таймер в `Web Worker` с fallback на `setInterval`, скрытый контейнер `<video>` в пределах viewport для непрерывной работы `adaptiveStream` LiveKit при переключении вкладок внутри NRI Panel, отрисовка `Spotlight` + правой колонки камер/аватаров + статусов и имён).
  * Реализовано потоковое сохранение на диск через `File System Access API` (`showSaveFilePicker` → `FileSystemWritableFileStream` с мягкой обработкой отмены `AbortError`) и автоматический fallback на скачивание `Blob` в браузерах без `showSaveFilePicker`.
* **Frontend — интеграция (`call.ts`, `CallTab.vue`, `CallPersistentHost.vue`):**
  * В `useCallStore` добавлены состояние и действия записи (`startRecording`, `stopRecording`, автосинхронизация сцены, передача `isRecording` в presence/heartbeat, защита `beforeunload`, автоматическая остановка и финализация записи при выходе, разрыве или `ACCESS_REVOKED`).
  * В `CallTab.vue` добавлены кнопка записи с всплывающим окном выбора режима («Видео + аудио (Canvas)» / «Только аудио»), кнопка остановки с живым таймером, пульсирующие бейджи `REC` (для своей и чужой записи), баннеры сохранения и ошибок.
  * В `CallPersistentHost.vue` добавлены бейдж `REC` с таймером и кнопка остановки записи в плавающем мини-баре при переключении на другие вкладки.

---

## 2. Созданные и изменённые файлы

### Backend
* `backend/src/call/dto/update-call-presence.dto.ts` (изменён)
* `backend/src/call/call.controller.ts` (изменён)
* `backend/src/call/call.service.ts` (изменён)
* `backend/test/task-19.e2e-spec.ts` (обновлён тестами `isRecording` / `activeRecorders` + SSE `CALL_UPDATED` + очистка при отзыве токена)

### Frontend
* `frontend/src/types/api.ts` (изменён)
* `frontend/src/services/api.ts` (изменён)
* `frontend/src/services/livekit.ts` (изменён)
* `frontend/src/services/call-recorder.ts` (создан)
* `frontend/src/stores/call.ts` (изменён)
* `frontend/src/components/shared/CallTab.vue` (изменён)
* `frontend/src/components/shared/CallPersistentHost.vue` (изменён)
* `frontend/src/__tests__/call-recorder.spec.ts` (создан)
* `frontend/src/__tests__/call-widget.spec.ts` (дополнен тестами локальной записи, мини-бара, чужого `REC` и автосохранения при выходе)

### Документация
* `docs/tasks/TASK-21.md` (создан)
* `docs/tasks/TASK-21-result.md` (создан)
* `docs/tasks/README.md` (изменён)
* `SPEC.md` (изменён)
* `README.md` (изменён)

---

## 3. Результаты верификации

| Команда | Результат |
| :--- | :--- |
| `npm run typecheck` | PASS (`backend`: `tsc --noEmit`, `frontend`: `vue-tsc --noEmit`, 0 ошибок) |
| `npm run lint` | PASS (`backend` и `frontend` ESLint, 0 ошибок, 0 предупреждений) |
| `npm run build` | PASS (`nest build` + `vite build`, 117 модулей; `livekit-client` в отдельном lazy-чанке) |
| `npm run test:frontend` | PASS — **11/11** тестовых файлов, **49/49** тестов (включая `call-recorder.spec.ts`: 4/4 и `call-widget.spec.ts`: 4/4) |
| `npm run test --workspace=backend -- --testPathIgnorePatterns=task-12` | PASS — **12/12** интеграционных наборов, **53/53** тестов (включая `task-19.e2e-spec.ts`: 3/3) |

*(Docker/testcontainers suite `task-12.e2e-spec.ts` не запускался локально, так как требует запущенного Docker-демона.)*

---

## 4. Чеклист Definition of Done
- [x] Расширены `UpdateCallPresenceDto` (`isRecording?`), `CallStatusResponse` (`activeRecorders`) и `CallService` с SSE `CALL_UPDATED` и очисткой при выходе/отзыве.
- [x] Расширен `CallParticipantSnapshot` (`localAudioTrack`, `screenShareAudioTrack`) в `frontend/src/services/livekit.ts`.
- [x] Реализован сервис `frontend/src/services/call-recorder.ts` с режимами `'audio'` и `'video'` (Web Audio микшер + Canvas `1280×720` композитор + скрытые `<video>`-источники для работы при смене вкладок + `showSaveFilePicker` / `Blob` fallback).
- [x] Интегрирована запись в `callStore`, `CallTab.vue` (поповер выбора режима, кнопка старта/стопа, бейджи `REC`, баннер сохранения) и `CallPersistentHost.vue` (индикатор `REC` и стоп в мини-баре).
- [x] Добавлены и успешно пройдены backend и frontend тесты; `npm run typecheck`, `npm run lint`, `npm run build` и весь набор тестов проходят без регрессий.
- [x] Обновлены `docs/tasks/README.md`, `SPEC.md`, `README.md` и создан отчёт `docs/tasks/TASK-21-result.md`.
