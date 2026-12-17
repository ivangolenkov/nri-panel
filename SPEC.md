# Техническое задание: Веб-панель для словесной НРИ (NRI Panel)

## 1. Обзор проекта и стек технологий

Веб-приложение для сопровождения словесной настольной ролевой игры. Обеспечивает синхронизированный в реальном времени просмотр листов персонажей, личного блокнота, партии и журнала квестов для игроков, а также единую панель управления кампанией для гейммастера (ГМ).

### Технологический стек
* **Монорепозиторий:** `npm workspaces` (`backend/`, `frontend/`), Node.js 22 LTS, TypeScript (`strict: true`).
* **Backend:** **NestJS 11**.
* **База данных и ORM:** **SQLite** (`journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, `connection_limit = 1`) + **Prisma ORM 6.x**.
* **Real-time:** **Server-Sent Events (SSE)** через встроенный в NestJS `@Sse()` и RxJS `Subject` (с keep-alive heartbeat и принудительным закрытием сессий при отзыве токена).
* **Обработка изображений:** `sharp` (ресайз аватаров до `256×256` WebP).
* **Frontend:** **Vue 3** (`<script setup>`, Composition API, TypeScript), **Vite**, **Pinia**, **Vue Router**, **Tailwind CSS v4** (`@tailwindcss/vite`).
* **Тестирование:** Jest + Supertest (интеграционные тесты бэкенда с реальной БД и поднятым приложением), Vitest + Vue Testing Library (интеграционные и компонентные тесты фронтенда), `testcontainers` (сквозной E2E-тест Docker-образа).
* **Деплой и CI/CD:** единый multi-stage `Dockerfile`. Собранная статика фронтенда (`dist/`) и загруженные аватары раздаются самим NestJS (с исключением префиксов `/api` и `/uploads`). Данные хранятся в примонтированной локальной директории `./data:/data` (`/data/db.sqlite` и `/data/uploads/`). GitHub Actions (`.github/workflows/ci-cd.yml`) запускает CI-проверки, собирает multi-arch образ и публикует его в GHCR (`ghcr.io/ivangolenkov/nri-panel`). Основной `docker-compose.yml` запускает готовый образ из GHCR, а локальная сборка вынесена в `docker-compose.local.yml`.

---

## 2. Правила работы для AI-агента (Workflow и Definition of Done)

Вся разработка ведётся строго итеративно — **по одной атомарной задаче за раз**. Запрещено реализовывать несколько задач в одном шаге или пропускать этап тестирования и документирования.

**Обязательное правило для новых доработок (ad-hoc запросов пользователя):** любой новый запрос пользователя на новую фичу, доработку или изменение поведения оформляется агентом **автоматически, без напоминаний**, как следующая по порядку задача `TASK-NN` (создаётся `docs/tasks/TASK-NN.md`, добавляется запись в `docs/tasks/README.md`, синхронизируются `SPEC.md` и `AGENTS.md`, а по завершении пишется `docs/tasks/TASK-NN-result.md`).

### Обязательный цикл выполнения каждой задачи (`TASK-XX`)
1. **Изучение или оформление плана задачи:** перед написанием кода агент изучает готовую спецификацию задачи в `docs/tasks/TASK-XX.md` и инструкции в `AGENTS.md` (а для новой доработки — сначала создаёт `docs/tasks/TASK-NN.md` и регистрирует её в `docs/tasks/README.md`).
2. **Реализация:** написание кода строго в рамках плана `docs/tasks/TASK-XX.md`.
3. **Интеграционное тестирование:**
   * Каждая задача обязана быть покрыта интеграционными тестами.
   * **Запрещено мокировать базу данных и бизнес-сервисы** в интеграционных тестах. Тесты должны поднимать реальный экземпляр NestJS-приложения (или Docker-окружение через `testcontainers` при тестировании контейнеризации/E2E) и работать с реальной изолированной SQLite-базой с применёнными миграциями Prisma.
   * Проверяются как успешные сценарии (happy path), так и ошибки авторизации (`401`/`403`), валидации (`400`) и краевые случаи (например, гонки при списании очков и изоляция владения).
4. **Синхронизация спецификаций и отчётность:** после успешного прогона всех тестов и линтера агент обновляет `SPEC.md` / `AGENTS.md` / `docs/tasks/README.md` (при изменении контрактов, UI или правил) и создаёт файл `docs/tasks/TASK-XX-result.md`, содержащий:
   * краткое описание сделанного;
   * список изменённых файлов;
   * вывод/результаты прогона интеграционных тестов;
   * заполненный чеклист соответствия **Definition of Done**.

### Definition of Done (DoD) для каждой задачи
- [ ] Изучен (или создан для новой доработки) план задачи `docs/tasks/TASK-XX.md`, все его требования соблюдены.
- [ ] Код соответствует требованиям ТЗ, типизирован (TypeScript `strict: true`, без `any`).
- [ ] Написаны и успешно проходят интеграционные тесты на реальном окружении.
- [ ] Все ранее написанные тесты проекта продолжают проходить (нет регрессий).
- [ ] Проект собирается без ошибок (`npm run build` / `npm run typecheck`) и проходит линтер (`npm run lint`).
- [ ] Обновлены `docs/tasks/README.md`, `SPEC.md` и `AGENTS.md` (если менялись контракты/инварианты) и создан файл `docs/tasks/TASK-XX-result.md` с подтверждением всех пунктов DoD.

---

## 3. Роли и авторизация

Регистрация, логины и пароли отсутствуют. Доступ осуществляется по секретным токенам:
* **Гейммастер (`GM`):** единый токен задаётся через переменную окружения `GM_TOKEN`. URL панели: `/gm/<GM_TOKEN>`. Полные права на управление кампанией и чтение заметок блокнота игроков (без права редактирования блокнота игрока).
* **Игрок (`PLAYER`):** уникальный `accessToken` в таблице `Character`. URL панели: `/c/<character_token>`. Доступ только к своему персонажу, собственному блокноту, вкладке партии (с фильтрацией) и своим/общим квестам.

### Механизм проверки (NestJS Guards)
* Для REST API токен передаётся в заголовке `X-Access-Token`.
* Для SSE (`GET /api/events`) токен передаётся в query-параметре `?token=...`.
* `TokenGuard` определяет роль и кладёт в `request.user` объект `{ role: 'GM' }` или `{ role: 'PLAYER', characterId: string }`. При отсутствующем или невалидном токене возвращается `401 Unauthorized`.
* `RolesGuard` с декоратором `@Roles('GM')` или `@Roles('PLAYER')` разграничивает эндпоинты:
  * эндпоинты `/api/gm/*` доступны строго `GM` (`403 Forbidden` для `PLAYER`);
  * эндпоинты `/api/me*`, `/api/party`, `/api/quests` доступны строго `PLAYER` (`403 Forbidden` для `GM`);
  * SSE-поток `GET /api/events` доступен обеим ролям (`GM` и `PLAYER`).
* При перевыпуске `accessToken` персонажа или удалении персонажа активные SSE-соединения этого токена принудительно закрываются сервером, а фронтенд игрока переходит на экран недействительной ссылки.

---

## 4. Модель данных (Prisma + SQLite)

База данных при развёртывании стартует пустой (без предсозданных сид-персонажей или заклинаний) — все сущности создаются через интерфейс.

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}

enum Visibility {
  ALL
  OWNER_AND_GM
  OTHERS_AND_GM
  GM_ONLY
}

enum EffectKind {
  BUFF
  DEBUFF
  NEUTRAL
}

enum QuestStatus {
  ACTIVE
  COMPLETED
  FAILED
}

enum RelationTargetKind {
  NPC
  FACTION
}

model Character {
  id                String            @id @default(cuid())
  name              String
  avatarUrl         String?
  accessToken       String            @unique @default(cuid())
  level             Int               @default(1)
  strength          Int               @default(1)
  agility           Int               @default(1)
  magic             Int               @default(1)
  unspentStatPoints Int               @default(0)
  createdAt         DateTime          @default(now())
  updatedAt         DateTime          @updatedAt

  skills            Skill[]
  spells            Spell[]
  statusEffects     StatusEffect[]
  inventory         InventoryItem[]
  notes             CharacterNote[]
  playerNotes       PlayerNote[]
  questAssignments  QuestAssignment[]
  relations         Relation[]
}

model Skill {
  id          String    @id @default(cuid())
  characterId String
  character   Character @relation(fields: [characterId], references: [id], onDelete: Cascade)
  name        String
  description String    @default("")
  level       Int       @default(0)
}

model Spell {
  id          String    @id @default(cuid())
  characterId String
  character   Character @relation(fields: [characterId], references: [id], onDelete: Cascade)
  name        String
  description String    @default("")
}

model StatusEffect {
  id          String     @id @default(cuid())
  characterId String
  character   Character  @relation(fields: [characterId], references: [id], onDelete: Cascade)
  name        String
  description String     @default("")
  kind        EffectKind @default(NEUTRAL)
  duration    String?
}

model InventoryItem {
  id          String    @id @default(cuid())
  characterId String
  character   Character @relation(fields: [characterId], references: [id], onDelete: Cascade)
  name        String
  quantity    Int       @default(1)
  description String    @default("")
}

model CharacterNote {
  id          String     @id @default(cuid())
  characterId String
  character   Character  @relation(fields: [characterId], references: [id], onDelete: Cascade)
  title       String
  content     String     @default("")
  visibility  Visibility @default(GM_ONLY)
  createdAt   DateTime   @default(now())
  updatedAt   DateTime   @updatedAt
}

model PlayerNote {
  id          String    @id @default(cuid())
  characterId String
  character   Character @relation(fields: [characterId], references: [id], onDelete: Cascade)
  title       String
  content     String    @default("")
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
}

model Quest {
  id          String            @id @default(cuid())
  title       String
  description String            @default("")
  status      QuestStatus       @default(ACTIVE)
  isGlobal    Boolean           @default(false)
  createdAt   DateTime          @default(now())
  updatedAt   DateTime          @updatedAt
  steps       QuestStep[]
  assignments QuestAssignment[]
}

model QuestStep {
  id        String      @id @default(cuid())
  questId   String
  quest     Quest       @relation(fields: [questId], references: [id], onDelete: Cascade)
  sortOrder Int         @default(0)
  title     String
  status    QuestStatus @default(ACTIVE)
  isHidden  Boolean     @default(false)
}

model QuestAssignment {
  questId     String
  characterId String
  quest       Quest     @relation(fields: [questId], references: [id], onDelete: Cascade)
  character   Character @relation(fields: [characterId], references: [id], onDelete: Cascade)

  @@id([questId, characterId])
}

model Relation {
  id          String             @id @default(cuid())
  kind        RelationTargetKind @default(NPC)
  name        String
  comment     String             @default("")
  value       Int                @default(0)
  isGlobal    Boolean            @default(false)
  characterId String?
  character   Character?         @relation(fields: [characterId], references: [id], onDelete: Cascade)
  createdAt   DateTime           @default(now())
  updatedAt   DateTime           @updatedAt

  @@index([characterId])
  @@index([isGlobal])
}

model CallRoom {
  id             String   @id @default("default")
  roomSlug       String   @default("main")
  isActive       Boolean  @default(false)
  pinnedIdentity String?
  updatedAt      DateTime @updatedAt
}
```

---

## 5. Функциональные требования и бизнес-логика

### 5.1. Персонажи, характеристики и числовая валидация
* Персонажи создаются и удаляются мастером из интерфейса; редактировать параметры собственного персонажа (имя, уровень, характеристики, свободные очки, аватар) может как мастер, так и сам игрок (с изоляцией по своему `characterId`).
* У каждого персонажа 3 характеристики: **Сила (`strength`)**, **Ловкость (`agility`)**, **Магия (`magic`)**.
* **Правило валидации чисел:** все целочисленные поля при создании и ручной правке мастером или игроком (`level`, `strength`, `agility`, `magic`, `unspentStatPoints`, `Skill.level`, `InventoryItem.quantity`, `QuestStep.sortOrder`, `Relation.value`) ограничиваются только проверкой на целое число (`@IsInt()`). Отрицательные и нулевые значения допустимы.
* **Повышение уровня:** эндпоинты `POST /api/gm/characters/:id/level-up` (для ГМ) и `POST /api/me/level-up` (для игрока) атомарно увеличивают `level` на `+1` и `unspentStatPoints` на `+1`. При многократном повышении очки накапливаются.
* **Распределение очка игроком:** игрок отправляет запрос `spend-stat` с выбранной характеристикой. Операция **обязательно выполняется атомарно** (условный `updateMany` с `where: { id, unspentStatPoints: { gt: 0 } }` в транзакции), чтобы исключить race condition при двойном клике. Если `unspentStatPoints <= 0`, возвращается `400 Bad Request`.

### 5.2. Навыки
* Создаются, редактируются и удаляются мастером (`/api/gm/*`) и самим владельцем персонажа (`/api/me/skills*`, строго в пределах собственного `characterId`).
* Новый навык создаётся с `level = 0` по умолчанию (можно указать любое целое число).
* **Правило отображения на фронтенде:**
  * В интерфейсе **игрока**: если `level === 0`, цифра не выводится (только название, например: *«Стрельба из лука»*). Если `level > 0`, выводится со знаком `+` (*«Стрельба из лука +1»*). Если `level < 0`, выводится со знаком `-` (*«Стрельба из лука -1»*).
  * В интерфейсе **ГМ**: рядом с кнопками `-` и `+` значение `0` отображается (приглушённым цветом), чтобы мастер видел текущее состояние.

### 5.3. Известные заклинания
* Отдельный список в листе персонажа (`Spell`: `name` и опциональное `description`).
* Создаётся, редактируется и удаляется мастером и самим владельцем персонажа.

### 5.4. Статус-эффекты и инвентарь
* **Статус-эффекты:** создаются, редактируются и удаляются мастером и самим владельцем персонажа. Имеют тип (`BUFF` — зелёный, `DEBUFF` — красный, `NEUTRAL` — серый) и опциональную текстовую длительность.
* **Инвентарь:** список предметов (`name`, `quantity`, `description`). Управляется мастером и самим владельцем персонажа.

### 5.5. Система заметок мастера и личный Блокнот игрока

#### Мастерские заметки (`CharacterNote`) с 4 уровнями видимости
Привязаны к персонажу. Создаются, редактируются и удаляются только мастером, который может в любой момент менять их `visibility`.

**Матрица доступа (фильтрация СТРОГО на бэкенде):**

| `visibility` | ГМ | Владелец персонажа (`GET /api/me`) | Другие игроки (`GET /api/party`) |
| :--- | :---: | :---: | :---: |
| `ALL` | Да | Да | Да |
| `OWNER_AND_GM` | Да | Да | Нет |
| `OTHERS_AND_GM` | Да | Нет | Да |
| `GM_ONLY` | Да | Нет | Нет |

* Недоступные текущему пользователю заметки не должны попадать в JSON-ответ.
* Для доступных заметок поле `visibility` передаётся клиенту: игрок видит понятный индикатор, видна ли заметка всей партии (`ALL`), только ему и мастеру (`OWNER_AND_GM`), либо скрыта от владельца (`OTHERS_AND_GM` во вкладке «Партия»).

#### Блокнот игрока (`PlayerNote`)
* Отдельный список заметок (`title`, `content`), управляемый **только самим игроком** (создание, редактирование, удаление своих записей).
* **Права доступа к блокноту:**
  * **Владелец (`PLAYER`):** полный CRUD над своими `PlayerNote` (попытка изменить или удалить чужую заметку возвращает `404`/`403`).
  * **Гейммастер (`GM`):** видит массив `playerNotes` в карточке персонажа **строго в режиме чтения** (`read-only`). Эндпоинты изменения/удаления `PlayerNote` мастеру недоступны.
  * **Другие игроки (`GET /api/party`):** не имеют доступа к `playerNotes` сопартийцев.

### 5.6. Квесты и ступенчатые шаги
* Квест может быть общим (`isGlobal: true` — виден всем игрокам) или назначенным одному/нескольким персонажам (`QuestAssignment`, передаётся массивом `characterIds: string[]` при создании и обновлении квеста).
* Квест содержит упорядоченный список шагов (`QuestStep`, сортировка по `sortOrder`).
* Шаги с `isHidden: true` видны только ГМ и исключаются из ответов игрокам. Если у активного квеста нет шагов или все шаги скрыты, сам квест (заголовок, описание, статус) всё равно отображается назначенным игрокам с пустым списком шагов.
* Статус квеста (`ACTIVE`, `COMPLETED`, `FAILED`) и статусы его шагов управляются **независимо**: смена статуса квеста не перезаписывает статусы шагов.

### 5.7. Аватары
* Загрузка через `multipart/form-data` (`POST /api/gm/characters/:id/avatar` для ГМ и `POST /api/me/avatar` для игрока).
* Валидация: только изображения (`image/jpeg`, `image/png`, `image/webp`), размер до 5 МБ.
* Обработка через `sharp`: ресайз до `256×256` (cover), конвертация в `WebP`, сохранение в директорию `UPLOAD_DIR` и раздача по `/uploads/<filename>.webp`. Старый файл при замене аватара или при удалении персонажа удаляется с диска.

### 5.8. Real-time (SSE)
* Эндпоинт `GET /api/events?token=...` держит открытое SSE-соединение и отправляет периодический keep-alive пинг (каждые 25–30 секунд).
* Чтобы исключить утечку приватных данных (`GM_ONLY`, `OTHERS_AND_GM`, `isHidden`, `playerNotes`), сервер широковещательно отправляет **только лёгкие сигналы инвалидации** без полезной нагрузки:
  * `{ "type": "CHARACTER_UPDATED", "characterId": "..." }` (включая мутации блокнота игрока, чтобы у ГМ обновлялся read-only блокнот)
  * `{ "type": "QUESTS_UPDATED" }`
  * `{ "type": "RELATIONS_UPDATED" }`
* Клиент (Pinia) при получении сигнала повторно запрашивает актуальные данные через свой авторизованный `GET`-эндпоинт.
* При вызове `regenerate-token` или `DELETE /api/gm/characters/:id` сервер отправляет сигнал отзыва/закрывает активные SSE-соединения отозванного токена.

### 5.9. Отношения с персонажами и фракциями мира (`Relation`)
* Каждая запись об отношении имеет тип (`NPC` — персонаж мира, `FACTION` — фракция), название (`name`), комментарий (`comment`) и целочисленное значение (`value`, `@IsInt()`): положительные значения обозначают дружелюбие, `0` — нейтралитет, отрицательные — враждебность.
* Отношение может быть **общим для всей партии** (`isGlobal: true`, `characterId: null`) или **личным для конкретного персонажа** (`isGlobal: false`, `characterId` указывает на владельца).
* **Права доступа и видимость:**
  * Все игроки видят общие отношения партии (`GET /api/relations`) и личные отношения всех сопартийцев на вкладке «Партия» (`GET /api/party`, поле `relations`).
  * Игрок может создавать, редактировать и удалять **только собственные личные отношения** (`/api/me/relations*`). Попытка изменить/удалить общее отношение партии (`isGlobal: true`) возвращает `403 Forbidden`, чужое личное отношение — `404 Not Found`.
  * Гейммастер имеет полный CRUD над всеми отношениями (`/api/gm/relations*`), включая общие отношения партии и перевод отношений между режимом «Вся партия» и конкретным персонажем.
  * При удалении персонажа его личные отношения каскадно удаляются, а общие отношения партии сохраняются.

### 5.10. Встроенные WebRTC-звонки на базе LiveKit (`CallRoom`)
* Звонки работают по единому коду как с **LiveKit Cloud**, так и с **self-hosted LiveKit** (переключение — через переменные окружения `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) в **одной постоянной комнате** кампании (`LIVEKIT_ROOM_PREFIX`, по умолчанию `nri-panel`).
* **Опциональность:** при отсутствии `LIVEKIT_*` функция аккуратно отключена (`GET /api/call/status` возвращает `{ enabled: false, isActive: false, participantCount: 0, roomName: null, pinnedIdentity: null, activeRecorders: [] }`, `POST /api/call/token`, `POST /api/call/presence` и `PATCH /api/gm/call/pin` возвращают `503 Service Unavailable`, вкладка «Звонок» скрыта в UI).
* **Подпись токенов:** бэкенд подписывает стандартный LiveKit `HS256` JWT через `node:crypto` с метаданными роли, `characterId` и `avatarUrl`; права `roomAdmin: true` выдаются только `GM`. Секреты LiveKit не сохраняются в БД и не попадают в экспорт/импорт сессии.
* **Автоматический статус `Live`, закрепление спикера и индикатор записи (`REC`):** статус `isActive` определяется автоматически (`participantCount > 0`) на основе live-присутствия участников (`POST /api/call/presence` с `{ inCall, clientId, isRecording? }`, heartbeat и серверным TTL 60 с). Singleton-модель `CallRoom` хранит `pinnedIdentity` — участника, которого ГМ закрепил на главном экране (`PATCH /api/gm/call/pin`). Список участников, ведущих локальную запись (`activeRecorders: [{ identity, displayName }]`), отдаётся в `GET /api/call/status`; изменения `participantCount`, `isActive`, `pinnedIdentity` и `activeRecorders` рассылаются через лёгкий SSE-сигнал `CALL_UPDATED`.
* **Локальная запись звонка в браузере:** любой участник звонка (ГМ или игрок) может запустить локальную запись в одном из двух режимов — **«Видео + аудио (Canvas)»** (`1280×720`, 24 fps: главная сцена `Spotlight` + правая колонка камер/аватаров + микс всех голосов через `Web Audio API`; не захватывает другие вкладки панели и заметки ГМ и не прерывается при переключении вкладок внутри NRI Panel) или **«Только аудио»** (лёгкий аудио-микс всех участников). В поддерживаемых Chromium-браузерах запись пишется потоково на диск через `File System Access API` (`showSaveFilePicker`), в остальных — сохраняется как `Blob`-скачивание по завершении.
* **Отзыв доступа:** при перевыпуске токена или удалении персонажа сервер очищает его присутствие/закрепление/статус записи в звонке, а клиент игрока при `ACCESS_REVOKED` по SSE немедленно финализирует локальную запись и отключается от LiveKit (`disconnect()`).

---

## 6. Контракты API

### Общие (`PLAYER` или `GM`)
* `GET /api/health` — публичный healthcheck приложения и SQLite (`{ status: 'ok', db: 'ok' }`).
* `GET /api/events?token=<token>` — SSE-поток событий инвалидации (`CHARACTER_UPDATED`, `QUESTS_UPDATED`, `RELATIONS_UPDATED`, `ROLLS_UPDATED`, `CALL_UPDATED`, `SESSION_RESTORED`, `ACCESS_REVOKED`).
* `GET /api/call/status` — статус встроенных звонков LiveKit (`{ enabled, isActive, participantCount, roomName, pinnedIdentity, activeRecorders }`).
* `POST /api/call/token` — выдача подписанного LiveKit HS256 JWT для подключения текущего пользователя (`GM` или `PLAYER`; `503`, если LiveKit не настроен).
* `POST /api/call/presence` — обновление live-присутствия и статуса локальной записи текущего участника (`{ inCall: boolean, clientId: string, isRecording?: boolean }`, автоматический статус `Live` при `participantCount > 0`, синхронизация `activeRecorders` и рассылка SSE `CALL_UPDATED`).
* `GET /api/rolls` — история видимых пользователю бросков дайсов и случайных чисел (до 100 последних; ГМ видит все, игрок — открытые + свои закрытые).
* `POST /api/rolls` — выполнить бросок дайсов (`kind: 'DICE'`, `sides: 2..1000`, `count?: 1..100`, `modifier?: -10000..10000`) или сгенерировать случайное число (`kind: 'RANGE'`, `min`, `max`, `min <= max`), с флагом `isPrivate` и опциональным комментарием `label`. Генерация выполняется на сервере через `crypto.randomInt`.
* `DELETE /api/rolls` — очистка истории бросков (строго `@Roles('GM')`).

### Игрок (`@Roles('PLAYER')`)
* `GET /api/me` — полный лист текущего персонажа (характеристики, навыки, заклинания, эффекты, инвентарь, отфильтрованные мастерские заметки с полем `visibility`, личные `playerNotes`).
* `PATCH /api/me` — редактирование имени, уровня, характеристик (`strength`, `agility`, `magic`) и свободных очков (`unspentStatPoints`) собственного персонажа (возвращает отфильтрованную проекцию `GET /api/me`).
* `POST /api/me/level-up` — `+1 level`, `+1 unspentStatPoints` для собственного персонажа.
* `POST /api/me/avatar` — загрузка/смена аватара собственного персонажа.
* `POST /api/me/spend-stat` — тело `{ "stat": "strength" | "agility" | "magic" }`.
* `POST /api/me/skills`, `PATCH /api/me/skills/:skillId`, `DELETE /api/me/skills/:skillId` — управление собственными навыками (с проверкой владения).
* `POST /api/me/spells`, `PATCH /api/me/spells/:spellId`, `DELETE /api/me/spells/:spellId` — управление собственными заклинаниями (с проверкой владения).
* `POST /api/me/effects`, `PATCH /api/me/effects/:effectId`, `DELETE /api/me/effects/:effectId` — управление собственными статус-эффектами (с проверкой владения).
* `POST /api/me/inventory`, `PATCH /api/me/inventory/:itemId`, `DELETE /api/me/inventory/:itemId` — управление собственным инвентарём (с проверкой владения).
* `POST /api/me/player-notes` — создание заметки в блокноте игрока (`{ "title": string, "content"?: string }`).
* `PATCH /api/me/player-notes/:noteId` — редактирование своей заметки блокнота.
* `DELETE /api/me/player-notes/:noteId` — удаление своей заметки блокнота.
* `GET /api/party` — список остальных персонажей (исключая текущего): имя, аватар, уровень, статус-эффекты, отфильтрованные заметки `ALL` и `OTHERS_AND_GM` с полем `visibility` и личные отношения (`relations`) сопартийца (без характеристик, навыков, заклинаний, инвентаря и блокнота игрока).
* `GET /api/quests` — личные и глобальные квесты игрока (без скрытых шагов `isHidden: true`).
* `GET /api/relations` — общие отношения партии (`isGlobal: true`) и личные отношения текущего игрока (`isGlobal: false, characterId === me`).
* `POST /api/me/relations`, `PATCH /api/me/relations/:relationId`, `DELETE /api/me/relations/:relationId` — управление собственными личными отношениями (`403` на общих отношениях ГМ, `404` на чужих личных отношениях).

### Гейммастер (`@Roles('GM')`)
* `GET /api/gm/characters` — все персонажи со всеми связями, всеми мастерскими заметками и `playerNotes` (для чтения).
* `POST /api/gm/characters` — создание персонажа.
* `PATCH /api/gm/characters/:id` — редактирование имени, уровня, статов, `unspentStatPoints`.
* `DELETE /api/gm/characters/:id` — удаление персонажа.
* `POST /api/gm/characters/:id/level-up` — `+1 level`, `+1 unspentStatPoints`.
* `POST /api/gm/characters/:id/regenerate-token` — перевыпуск `accessToken`.
* `POST /api/gm/characters/:id/avatar` — загрузка аватара.
* `POST /api/gm/characters/:id/skills`, `PATCH /api/gm/skills/:skillId`, `DELETE /api/gm/skills/:skillId`.
* `POST /api/gm/characters/:id/spells`, `PATCH /api/gm/spells/:spellId`, `DELETE /api/gm/spells/:spellId`.
* `POST /api/gm/characters/:id/effects`, `PATCH /api/gm/effects/:effectId`, `DELETE /api/gm/effects/:effectId`.
* `POST /api/gm/characters/:id/inventory`, `PATCH /api/gm/inventory/:itemId`, `DELETE /api/gm/inventory/:itemId`.
* `POST /api/gm/characters/:id/notes`, `PATCH /api/gm/notes/:noteId`, `PATCH /api/gm/notes/:noteId/visibility`, `DELETE /api/gm/notes/:noteId`.
* `GET /api/gm/quests`, `POST /api/gm/quests`, `PATCH /api/gm/quests/:id`, `DELETE /api/gm/quests/:id` (в `POST`/`PATCH` поддерживается `characterIds: string[]`).
* `POST /api/gm/quests/:id/steps`, `PATCH /api/gm/steps/:stepId`, `DELETE /api/gm/steps/:stepId`, `PATCH /api/gm/quests/:id/steps/reorder`.
* `GET /api/gm/relations`, `POST /api/gm/relations`, `PATCH /api/gm/relations/:relationId`, `DELETE /api/gm/relations/:relationId` — управление всеми отношениями (общими `isGlobal: true` и личными по `characterId`).
* `GET /api/gm/session/export` — экспорт полной игровой сессии в версионированный JSON (`version: 1`): персонажи (с токенами доступа, всеми коллекциями, заметками, блокнотами и встроенными WebP-аватарами в `avatarDataUrl`), квесты с шагами/назначениями, отношения (`relations`) и история бросков (`Cache-Control: no-store`).
* `POST /api/gm/session/import` — атомарное восстановление сессии из JSON-снимка (`version: 1`) с полной валидацией, перекодировкой встроенных аватаров через `sharp`, очисткой старых аватаров, отзывом SSE-доступа у отсутствующих/изменённых токенов игроков и рассылкой `SESSION_RESTORED`.
* `PATCH /api/gm/call/pin` — закрепление или открепление участника на главном экране звонка для всей партии (`{ identity: string | null }`) с рассылкой SSE `CALL_UPDATED`.

---

## 7. Требования к Frontend (Vue 3)

* **Адаптивность:** Mobile-first для интерфейса игрока (основной сценарий — смартфон за столом), удобный десктопный дашборд для ГМ.
* **Маршруты и обработка доступа:**
  * `/c/:token` — панель игрока (вкладки: *Персонаж*, *Партия*, *Квесты*, *Отношения*, а при настроенном LiveKit — полноэкранная вкладка *Звонок*).
  * `/gm/:token` — панель мастера (вкладки: *Персонажи*, *Квесты*, *Отношения*, а при настроенном LiveKit — полноэкранная вкладка *Звонок*).
  * При невалидном или отозванном токене (`401` / закрытие доступа) выводится понятный экран «Ссылка недействительна или доступ закрыт».
* **Панель игрока:**
  * Шапка: аватар (с загрузкой/сменой), имя, уровень, кнопка `+1 уровень`, бейджи статус-эффектов (с раскрытием описания и длительности по клику, добавлением, редактированием и удалением эффектов).
  * Характеристики: круговое отображение (`StatsWheel`), разделённое на 3 цветных сектора — **Сила** (красный), **Магия** (синий), **Ловкость** (зелёный). При `unspentStatPoints > 0` — заметный баннер и кнопки `+` внутри секторов с модальным подтверждением выбора; также доступна форма «Редактировать параметры» для прямого изменения имени, уровня, характеристик и свободных очков.
  * Навыки (с соблюдением правила скрытия `0` и знаков `+`/`-`, быстрыми `-`/`+` и полным CRUD), Известные заклинания (полный CRUD), Инвентарь (полный CRUD и быстрые `-`/`+` количества).
  * Заметки мастера о персонаже (только чтение, с бейджем видимости: видна всем или только владельцу и ГМ).
  * **Блокнот игрока:** список собственных заметок игрока с возможностью создавать, редактировать и удалять записи.
  * Вкладка «Партия»: карточки сопартийцев с их аватарами, уровнями, эффектами, видимыми заметками (с индикацией уровня видимости) и личными отношениями сопартийцев (только чтение).
  * Вкладка «Квесты»: фильтры *Активные / Выполненные / Проваленные*, визуальные статусы открытых шагов.
  * Вкладка «Отношения»: фильтр *Все / Персонажи / Фракции*, раздел общих отношений партии (только чтение, назначены ГМ) и раздел «Мои отношения» (создание, быстрые `-1`/`+1`, редактирование, удаление, цветная индикация `+` / `0` / `-`).
* **Панель мастера:**
  * Дашборд персонажей: создание и удаление персонажей, быстрая кнопка `+1 уровень`, копирование ссылки игрока, перевыпуск токена, загрузка аватара.
  * Детальное редактирование персонажа: статы (с компактным live-превью круга `StatsWheel`, включая отрицательные значения), навыки (`-`/`+` с отображением `0`), создание/редактирование/удаление заклинаний, статус-эффектов, инвентаря и мастерских заметок с выбором видимости (`ALL`, `OWNER_AND_GM`, `OTHERS_AND_GM`, `GM_ONLY`).
  * Просмотр **Блокнота игрока** внутри карточки персонажа в режиме `read-only` (без кнопок редактирования и удаления).
  * Конструктор квестов: управление квестами, шагами, порядком (`reorder`), флагом `isHidden`, независимыми статусами и назначением («Всем» или чекбоксы персонажей).
  * Вкладка «Отношения»: управление общими отношениями партии и личными отношениями персонажей (фильтры по владельцу и типу `NPC`/`FACTION`, быстрые `-1`/`+1`, полный CRUD и смена принадлежности).
  * Экспорт и восстановление сессии в JSON: кнопки «Экспорт JSON» (скачивание полного снимка кампании) и «Восстановить» (модальное окно выбора `.json`-файла, предпросмотра содержимого и подтверждения полной замены сессии).
* **Встроенные WebRTC-звонки (LiveKit, опционально):**
  * Отдельная полноэкранная вкладка **«Звонок»** (`CallTab.vue`) с индикатором `Live`, появляющимся автоматически, когда в звонке есть хотя бы один участник.
  * До отображения выбора микрофона и камеры на экране pre-join запрашиваются разрешения браузера, чтобы отображались реальные устройства.
  * Раскладка во время звонка: большую часть экрана занимает текущий/последний говорящий либо участник, закреплённый мастером; справа — колонка «окошек» камер участников с явным индикатором выключенного микрофона, индивидуальной громкостью и кнопкой закрепления у ГМ; снизу — панель управления иконками (микрофон, камера, демонстрация экрана, локальная запись с выбором режима «Видео + аудио (Canvas)» / «Только аудио», устройства, выход).
  * При переключении на другие вкладки соединение, звук и локальная запись сохраняются (`CallPersistentHost.vue`), а внизу отображается компактный мини-бар с иконками, индикатором `REC` (и кнопкой остановки своей записи) и быстрым возвратом на вкладку «Звонок».

---

## 8. Декомпозиция на атомарные задачи (Roadmap)

Агент выполняет задачи строго по порядку, соблюдая цикл из раздела 2 (`plan -> code -> real DB/UI tests -> result`):

1. **`TASK-01`: Инициализация монорепозитория и инфраструктуры БД.**
   * Настройка `npm workspaces` (`backend/`, `frontend/`), корневых скриптов сборки/линтера/тестов, `.gitignore`, `.env.example`.
   * Настройка `backend/` (NestJS 11, TypeScript `strict: true`, `PrismaService` с `WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, `connection_limit = 1`, полная схема `prisma/schema.prisma` и первая миграция на чистой БД без сидов, `GET /api/health`).
   * Настройка `frontend/` (Vue 3 + Vite с dev-прокси `/api` и `/uploads` + Pinia + Vue Router + Tailwind CSS v4 + Vitest).
   * Инфраструктура интеграционных тестов бэкенда (`test-db.ts` на временном файле SQLite без моков) и тесты `TASK-01` (healthcheck, прагмы SQLite, каскадное удаление всех связанных сущностей).

2. **`TASK-02`: Авторизация по токенам и базовый CRUD персонажей.**
   * `TokenGuard` (`X-Access-Token`), `RolesGuard` (`@Roles('GM')`, `@Roles('PLAYER')`).
   * CRUD персонажей для ГМ (`GET / POST / PATCH / DELETE /api/gm/characters`), перевыпуск токена (`POST /api/gm/characters/:id/regenerate-token`), валидация целочисленных полей (`@IsInt()`, включая `<= 0`).
   * Эндпоинт `GET /api/me` для игрока (`403` для `GM`).
   * Интеграционные тесты ролей, прав доступа (`200`/`400`/`401`/`403`/`404`) и отзыва старого токена.

3. **`TASK-03`: Механика уровней и атомарного распределения характеристик.**
   * `POST /api/gm/characters/:id/level-up` (`+1 level`, `+1 unspentStatPoints`).
   * `POST /api/me/spend-stat` (атомарное списание очка при `unspentStatPoints > 0` и `+1` к выбранному стату).
   * Интеграционные тесты, включая проверку конкурентных запросов (защита от race condition при параллельных вызовах).

4. **`TASK-04`: Навыки, известные заклинания, статус-эффекты и инвентарь.**
   * Мастерский CRUD для `Skill` (default `0`, поддержка отрицательных уровней), `Spell`, `StatusEffect` (`BUFF`/`DEBUFF`/`NEUTRAL`), `InventoryItem`.
   * Включение всех коллекций в `GET /api/me` и `GET /api/gm/characters`.
   * Интеграционные тесты CRUD, числовой валидации и каскадного удаления.

5. **`TASK-05`: Заметки мастера (4 уровня видимости), Блокнот игрока и вкладка «Партия».**
   * Мастерский CRUD для `CharacterNote` и смена `visibility` (`ALL`, `OWNER_AND_GM`, `OTHERS_AND_GM`, `GM_ONLY`).
   * Эндпоинты игрока для личного блокнота (`POST / PATCH / DELETE /api/me/player-notes`), включение `playerNotes` в `GET /api/me` и в режиме чтения в `GET /api/gm/characters`.
   * Эндпоинт `GET /api/party` (остальные персонажи без статов/навыков/заклинаний/инвентаря/блокнота, но со статус-эффектами и заметками `ALL` и `OTHERS_AND_GM` с полем `visibility`).
   * Исчерпывающие интеграционные тесты матрицы видимости заметок для всех ролей и изоляции чужого блокнота игрока (включая запрет редактирования для ГМ и чужих игроков).

6. **`TASK-06`: Квесты, ступенчатые шаги и назначения.**
   * Мастерский CRUD квестов (`isGlobal`, назначение через `characterIds: string[]`), шагов (`sortOrder`, `isHidden`, независимые статусы) и `PATCH /api/gm/quests/:id/steps/reorder`.
   * Эндпоинт игрока `GET /api/quests` (фильтрация скрытых шагов, отображение квестов с 0 открытых шагов).
   * Интеграционные тесты назначений, пересортировки, скрытия `isHidden` и независимости статусов квеста и шагов.

7. **`TASK-07`: Загрузка и обработка аватаров + Real-time SSE.**
   * Загрузка аватаров через `sharp` (`256×256` WebP, лимит 5 МБ, очистка старого файла при замене и при удалении персонажа, раздача `/uploads`).
   * `EventsModule` (`GET /api/events?token=...`, keep-alive пинг, рассылка `CHARACTER_UPDATED` и `QUESTS_UPDATED` при мутациях ГМ и блокнота игрока, принудительное закрытие SSE-соединений при `regenerate-token` и удалении персонажа).
   * Интеграционные тесты загрузки/конвертации изображений и реального SSE-потока.

8. **`TASK-08`: Frontend — Ядро (API, SSE, роутинг) и вкладка «Персонаж» игрока.**
   * Роутинг (`/c/:token`, `/gm/:token`, экран недействительной/отозванной ссылки), HTTP-клиент, Pinia-сторы с подпиской на SSE и реакцией на отзыв токена.
   * Mobile-first экран листа персонажа: шапка, аватар, раскрывающиеся статус-эффекты, характеристики + модалка траты очков, навыки (скрытие `0`, знаки `+`/`-`), заклинания, инвентарь, заметки ГМ с бейджами видимости и CRUD **Блокнота игрока**.
   * Интеграционные тесты компонентов и сторов (Vitest + Vue Testing Library).

9. **`TASK-09`: Frontend — Вкладки игрока «Партия» и «Квесты».**
   * Вкладка «Партия»: карточки сопартийцев с эффектами и доступными заметками (с индикацией уровня видимости).
   * Вкладка «Квесты»: фильтры по статусу (*Активные / Выполненные / Проваленные*), отображение шагов (включая квесты без открытых шагов), живое обновление по SSE.
   * Тесты вкладок и сторов (Vitest).

10. **`TASK-10`: Frontend — Панель ГМ: Управление партией и редактор персонажа.**
    * Дашборд персонажей: создание/удаление персонажей, быстрый `+1 уровень`, копирование ссылки игрока, перевыпуск токена, загрузка аватара.
    * Детальный редактор листа персонажа: ручная правка статов (включая отрицательные значения), навыки (`-`/`+` с показом `0`), создание/редактирование/удаление заклинаний, статус-эффектов, инвентаря, мастерских заметок с переключением 4 уровней видимости, а также **просмотр Блокнота игрока (`read-only`)**.
    * Тесты панели ГМ (Vitest).

11. **`TASK-11`: Frontend — Панель ГМ: Конструктор квестов.**
    * Создание/редактирование/удаление квестов, переключение статусов, режим «Всем» (`isGlobal`) и назначение персонажам через чекбоксы.
    * Управление шагами квеста: добавление, редактирование, независимые статусы, скрытие (`isHidden`) и изменение порядка (`reorder`).
    * Тесты конструктора квестов (Vitest).

12. **`TASK-12`: Production-сборка, Docker и сквозной E2E-тест.**
    * Настройка раздачи собранного SPA (`frontend/dist`) и `/uploads` через `@nestjs/serve-static` с исключением `/api`.
    * Единый multi-stage `Dockerfile` и `docker-compose.yml` с volume `/data`.
    * Сквозной интеграционный/E2E-тест поднятого контейнера через `testcontainers`.

13. **`TASK-13`: Круговое отображение характеристик (3 цветных сектора) и полное редактирование персонажа игроком.**
    * Компонент `StatsWheel.vue` с кругом из 3 секторов (Сила — красный, Магия — синий, Ловкость — зелёный) на листе игрока и как компактное превью в редакторе ГМ.
    * Эндпоинты `/api/me/*` (`PATCH /api/me`, `POST /api/me/level-up`, `POST /api/me/avatar`, CRUD для `skills`, `spells`, `effects`, `inventory`) с проверкой владения и фильтрацией приватных данных.
    * Полное редактирование всех частей своего персонажа на листе игрока (кроме мастерских заметок, перевыпуска токена и удаления персонажа) и интеграционные/UI-тесты.

14. **`TASK-14`: GitHub Actions CI/CD (GHCR) и `docker-compose.yml` на готовом образе.**
    * Workflow `.github/workflows/ci-cd.yml`: прогон CI (`typecheck`, `lint`, `build`, backend/frontend тесты), сборка multi-arch Docker-образа (`linux/amd64,linux/arm64`) и публикация в `ghcr.io/<repo>` при `push` в `main` / тегах `v*.*.*` / `workflow_dispatch`.
    * Разделение Docker Compose: `docker-compose.yml` использует готовый образ `ghcr.io/ivangolenkov/nri-panel:${IMAGE_TAG:-latest}`, а локальная сборка из `Dockerfile` перенесена в `docker-compose.local.yml`.

15. **`TASK-15`: Пользовательский `README.md` со скриншотами интерфейса и инструкциями запуска.**
    * Снятие актуальных скриншотов интерфейса игрока и ГМ (`docs/screenshots/*.png`) на реальном запущенном приложении с временной БД.
    * Оформление корневого `README.md`: описание проекта и возможностей, скриншоты интерфейса, инструкции запуска (GHCR `docker-compose.yml`, локальная Docker-сборка `docker-compose.local.yml`, dev-режим на Node.js 22 LTS), справочник переменных окружения и команд.

16. **`TASK-16`: Броски дайсов (D&D) и генератор случайных чисел (в открытую и в закрытую).**
    * Модель `DiceRoll` + миграция Prisma, серверная генерация через `crypto.randomInt`, `GET/POST/DELETE /api/rolls` с матрицей видимости и таргетированным SSE `ROLLS_UPDATED`.
    * Плавающая кнопка и выдвижная панель `DiceRollerDrawer.vue` для игрока и ГМ (пресеты `d4`–`d100`, произвольные грани, количество, модификатор, диапазон `[min..max]`, открытый/закрытый режим, живая история) + интеграционные и UI-тесты.

17. **`TASK-17`: Экспорт и восстановление сессии в JSON для гейммастера.**
    * Эндпоинты `GET /api/gm/session/export` и `POST /api/gm/session/import` (`@Roles('GM')`, JSON-лимит `15mb`): полный версионированный снимок `version: 1` (персонажи со всеми коллекциями и встроенными `avatarDataUrl`, квесты с шагами/назначениями, история бросков), строгая валидация и атомарная замена в транзакции Prisma.
    * Согласование активных SSE-потоков (`ACCESS_REVOKED` для отсутствующих/изменённых токенов игроков) и широковещательный сигнал `SESSION_RESTORED`, кнопки «Экспорт JSON» и модальное окно `GmSessionRestoreModal.vue` с предпросмотром + интеграционные и UI-тесты.

18. **`TASK-18`: Отношения с персонажами и фракциями мира (World Relations).**
    * Модель `Relation` + enum `RelationTargetKind` (`NPC` / `FACTION`) и миграция Prisma, целочисленное значение `value` (`@IsInt()`, `+` дружелюбие / `0` нейтрально / `-` враждебность), разделение на общие отношения партии (`isGlobal: true`) и личные отношения персонажей (`characterId`).
    * Эндпоинты `/api/gm/relations*` (`@Roles('GM')`), `/api/relations` и `/api/me/relations*` (`@Roles('PLAYER')`), включение личных отношений сопартийцев в `GET /api/party`, SSE-сигнал `RELATIONS_UPDATED` и поддержка `relations` в экспорте/импорте сессии JSON.
    * Вкладки «Отношения» у игрока (`RelationsTab.vue`) и у ГМ (`GmRelationsTab.vue`), блок отношений сопартийцев в `PartyMemberCard.vue` + интеграционные и UI-тесты.

19. **`TASK-19`: Встроенные WebRTC-звонки на базе LiveKit (Cloud и Self-Hosted).**
    * Модель `CallRoom` + миграция Prisma, модуль `CallModule` (`LiveKitTokenService` с подписью HS256 JWT на `node:crypto`, `/api/call/*`, `/api/gm/call/*`) и SSE-сигнал `CALL_UPDATED`.
    * Нативный фронтенд-клиент на `livekit-client` (lazy-load чанк) + авто-отключение при `ACCESS_REVOKED`.
    * Шаблоны и документация для обоих вариантов запуска: `docker-compose.livekit.yml`, `livekit.yaml.example`, `docs/livekit-setup.md` + интеграционные и UI-тесты.

20. **`TASK-20`: Полноэкранная вкладка «Звонок», единая комната, автоматический `Live`, закрепление спикера ГМ и реальный список устройств.**
    * Убрана ротация комнат — используется одна постоянная комната кампании; добавлено поле `CallRoom.pinnedIdentity` (+ миграция Prisma), эндпоинты `POST /api/call/presence` (автоматический `Live` при `participantCount > 0` с серверным TTL и очисткой при отзыве/удалении персонажа) и `PATCH /api/gm/call/pin` с рассылкой SSE `CALL_UPDATED`.
    * Звонок перенесён в отдельную полноэкранную вкладку **«Звонок»** (`CallTab.vue` + `CallParticipantTile.vue` + `CallPersistentHost.vue`): крупная сцена говорящего или закреплённого мастером участника, правая колонка камер с иконкой выключенного микрофона, управление иконками и запрос прав на устройства до показа списка выбора устройств.

21. **`TASK-21`: Локальная запись звонка партии (Canvas видео + аудио и режим «Только аудио»).**
    * Расширены `POST /api/call/presence` (`isRecording?: boolean`) и `GET /api/call/status` (`activeRecorders`) для синхронизации индикатора `REC` между участниками партии по SSE `CALL_UPDATED`.
    * Реализован локальный браузерный рекордер `call-recorder.ts` (`Web Audio API` микшер всех участников + `Canvas` `1280×720` композитор со скрытыми `<video>`-источниками для непрерывной работы при смене вкладок внутри панели + потоковое сохранение на диск через `showSaveFilePicker` с fallback на скачивание `Blob`).
    * В `CallTab.vue` и `CallPersistentHost.vue` добавлены выбор режима записи («Видео + аудио (Canvas)» / «Только аудио»), кнопка старта/стопа с таймером, бейджи `REC` (своей и чужой записи), баннер сохранённого файла и автосохранение при выходе или отзыве доступа.
