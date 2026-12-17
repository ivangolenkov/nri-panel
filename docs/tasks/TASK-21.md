# TASK-21 — Локальная запись звонка партии (Canvas видео + аудио и режим «Только аудио»)

## 1. Цель
Добавить возможность **локальной записи звонков партии** прямо на стороне любого участника звонка (ГМ или игрока) с выбором режима перед стартом:
* **«Видео + аудио»** — запись композиции звонка через скрытый `<canvas>` (`1280×720`, 24 fps: главная сцена `Spotlight` + правая колонка камер/аватаров участников + подписи и статусы) и микса всех аудиопотоков (`Web Audio API`); не захватывает другие вкладки панели и секретные заметки ГМ и не прерывается при переключении вкладок внутри NRI Panel.
* **«Только аудио»** — лёгкая запись микса всех голосов звонка (удалённые участники + локальный микрофон + аудио демонстрации экрана), стабильно работающая даже при свёрнутом окне браузера.
* **Надёжное сохранение для длинных НРИ-сессий:** потоковая запись чанков напрямую на диск через `File System Access API` (`showSaveFilePicker`) в поддерживаемых браузерах (Chrome / Edge) с безопасным fallback на скачивание `Blob`-файла в остальных браузерах (Firefox / Safari).
* **Прозрачность для партии (`REC`):** синхронизация списка активно записывающих участников через `POST /api/call/presence` + `GET /api/call/status` + SSE `CALL_UPDATED`, чтобы все в звонке видели, кто сейчас ведёт запись.

---

## 2. Границы задачи

### Backend (`backend/src/call/`)
* Расширить `UpdateCallPresenceDto` опциональным полем `isRecording?: boolean` (`@IsOptional() @IsBoolean()`).
* Расширить `CallStatusResponse` полем `activeRecorders: Array<{ identity: string; displayName: string }>` (отсортировано детерминированно: `GM` первым, далее по имени).
* В `CallService`:
  * Хранить `displayName` и `isRecording` в `ActiveCallSession` (если `inCall === false`, запись автоматически сбрасывается; если `isRecording` не передан, считается `false`).
  * При изменении состава `activeRecorders` (старт/стоп записи, выход, истечение TTL, отзыв токена или удаление персонажа) рассылать SSE-сигнал `CALL_UPDATED`.
  * При отключённом LiveKit `GET /api/call/status` возвращает `activeRecorders: []`.
* Миграции БД не требуются (статус записи — эфемерное live-состояние текущей сессии звонка, как и presence).

### Frontend (`frontend/src/`)
* **`frontend/src/types/api.ts` & `frontend/src/services/api.ts`:**
  * Добавить `ActiveRecorderInfo` (`{ identity: string; displayName: string }`) и поле `activeRecorders: ActiveRecorderInfo[]` в `CallStatus`.
  * Добавить опциональное поле `isRecording?: boolean` в payload `callApi.updatePresence(...)`.
* **`frontend/src/services/livekit.ts`:**
  * Расширить `CallParticipantSnapshot` полями `localAudioTrack: Track | null` (микрофон локального участника для подмешивания в запись без локального эха) и `screenShareAudioTrack: Track | null` (аудио демонстрации экрана).
* **`frontend/src/services/call-recorder.ts` (новый сервис):**
  * Поддержка двух режимов: `RecordingMode = 'audio' | 'video'`.
  * Автоматический выбор поддерживаемого MIME-типа `MediaRecorder` (`audio/webm;codecs=opus` / `audio/mp4` для аудио; `video/webm;codecs=vp9,opus` / `vp8,opus` / `video/mp4` для видео) и расширения файла.
  * **Web Audio API микшер:** объединяет удалённые аудиотреки (с учётом `participantVolumes`), локальный микрофон (gain `1.0`, только в поток записи — без эха) и звук скриншаринга, плюс нулевой silent-генератор, чтобы поток не прерывался, когда все микрофоны выключены. Поддерживает динамическое подключение/отключение треков при входе/выходе участников, мьюте и смене микрофона.
  * **Canvas-композитор (для `mode === 'video'`):**
    * Разрешение `1280×720`, 24 fps, таймер отрисовки через `Web Worker` (с fallback на `setInterval`).
    * Поддерживает скрытый невидимый контейнер с примонтированными `<video>`-источниками для всех активных видео/скриншар-треков, чтобы `adaptiveStream` LiveKit не усыплял камеры при уходе со вкладки «Звонок» на другие вкладки NRI Panel.
    * Отрисовывает макет `Spotlight + правая колонка участников`, живое видео камер / демонстрации экрана, кэшированные аватары (или инициалы), имена, бейдж `ГМ`, рамку активного спикера/закрепления и иконку выключенного микрофона.
  * **Хранение записи:**
    * Если браузер поддерживает `window.showSaveFilePicker`, диалог выбора файла вызывается сразу в user gesture при старте, а чанки `MediaRecorder` последовательно дописываются в `FileSystemWritableFileStream` (отмена диалога пользователем `AbortError` мягко отменяет старт без ошибки).
    * Иначе (Firefox / Safari) чанки собираются в `Blob[]`, а при остановке запускается скачивание файла.
  * Инъекция тестовой фабрики `setCallRecorderFactory(...)` для детерминированных UI-тестов в Vitest без моков модульного графа.
* **`frontend/src/stores/call.ts`:**
  * Состояние записи: `recordingSupported`, `recordingStatus`, `recordingMode`, `recordingDurationSeconds`, `recordingBytesWritten`, `recordingStorageBackend`, `recordingFileName`, `recordingError`, `lastSavedRecording`, `isRecording`, `activeRecorders`.
  * Экшены: `startRecording(mode)`, `stopRecording()`, `clearRecordingError()`, `clearLastSavedRecording()`.
  * Реактивная синхронизация `participants`, `spotlight`, `participantVolumes` в активный рекордер прямо внутри store (живёт при смене любых вкладок).
  * Автоматическая остановка и финализация записи при `leaveCall()`, разрыве LiveKit (`onDisconnected`) и `reset()` (`ACCESS_REVOKED`), предупреждение `beforeunload` при активной записи, передача `isRecording` в `POST /api/call/presence` и heartbeat.
* **`frontend/src/components/shared/CallTab.vue`:**
  * Кнопка записи в нижней панели управления звонком (`call-record-btn`) с всплывающим окном выбора режима (`call-record-popover`): **«Видео + аудио»** (Canvas, с честной подсказкой про вкладки и сворачивание окна) и **«Только аудио»** + кнопка **«Начать запись»** (`call-record-start-btn`).
  * Во время записи — активная красная кнопка остановки (`call-record-stop-btn`) с таймером, пульсирующий бейдж `REC` на сцене (длительность + размер файла + режим) и индикатор `REC`, если запись ведёт другой участник партии.
  * Баннеры успешного сохранения файла и ошибок записи.
* **`frontend/src/components/shared/CallPersistentHost.vue`:**
  * Отображение компактного индикатора `REC` (с таймером при собственной записи и кнопкой остановки) в плавающем мини-баре при переключении на другие вкладки панели.

---

## 3. План тестирования

1. **Backend интеграционные тесты (`backend/test/task-19.e2e-spec.ts`):**
   * При отключённом LiveKit `GET /api/call/status` включает `activeRecorders: []`.
   * Валидация DTO `POST /api/call/presence`: небулевый `isRecording` → `400 Bad Request`.
   * Установка `isRecording: true` добавляет участника (`identity`, `displayName`) в `activeRecorders` и рассылает SSE `CALL_UPDATED`; `isRecording: false` и выход `inCall: false` убирают его из `activeRecorders` и снова шлют `CALL_UPDATED`.
   * При перевыпуске токена/удалении персонажа он также удаляется из `activeRecorders`.
2. **Frontend тесты (`frontend/src/__tests__/call-widget.spec.ts` и/или `frontend/src/__tests__/call-recorder.spec.ts`):**
   * Unit/service тесты утилит рекордера (`pickSupportedMimeType`, `formatRecordingDuration`, `formatRecordingBytes`, `buildRecordingFilename`, безопасная обработка `AbortError` при отмене `showSaveFilePicker`, fallback на скачивание `Blob`).
   * UI-тесты вкладки «Звонок» и мини-бара:
     * открытие поповера записи, выбор режима **«Видео + аудио»** и **«Только аудио»**, запуск записи с передачей выбранного режима;
     * отправка `POST /api/call/presence` с `isRecording: true`, отображение индикатора `REC` в `CallTab` и мини-баре `CallPersistentHost` при переключении вкладок (без прерывания записи);
     * отображение чужого индикатора записи (`activeRecorders` от SSE `CALL_UPDATED`);
     * остановка записи → отправка `isRecording: false` и показ баннера сохранённого файла;
     * автоматическая остановка и финализация записи при выходе из звонка или `ACCESS_REVOKED`.

---

## 4. Definition of Done (DoD)
- [ ] Расширены `UpdateCallPresenceDto` (`isRecording?`), `CallStatusResponse` (`activeRecorders`) и `CallService` с SSE `CALL_UPDATED` и очисткой при выходе/отзыве.
- [ ] Расширен `CallParticipantSnapshot` (`localAudioTrack`, `screenShareAudioTrack`) в `frontend/src/services/livekit.ts`.
- [ ] Реализован сервис `frontend/src/services/call-recorder.ts` с режимами `'audio'` и `'video'` (Web Audio микшер + Canvas `1280×720` композитор + скрытые `<video>`-источники для работы при смене вкладок + `showSaveFilePicker` / `Blob` fallback).
- [ ] Интегрирована запись в `callStore`, `CallTab.vue` (поповер выбора режима, кнопка старта/стопа, бейджи `REC`, баннер сохранения) и `CallPersistentHost.vue` (индикатор `REC` и стоп в мини-баре).
- [ ] Добавлены и успешно пройдены backend и frontend тесты; `npm run typecheck`, `npm run lint`, `npm run build` и весь набор тестов проходят без регрессий.
- [ ] Обновлены `docs/tasks/README.md`, `SPEC.md`, `AGENTS.md`, `README.md` и создан отчёт `docs/tasks/TASK-21-result.md`.
