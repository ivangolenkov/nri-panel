# TASK-14: GitHub Actions CI/CD для публикации образа в GHCR и `docker-compose.yml` на готовом образе

## 1. Цель и границы задачи

**Цель:** автоматизировать проверку кода и публикацию Docker-образа проекта в GitHub Container Registry (`ghcr.io/ivangolenkov/nri-panel`) через GitHub Actions, а также перевести основной `docker-compose.yml` на использование готового собранного образа из registry (вынеся локальную сборку в отдельный `docker-compose.local.yml`).

### Входит в задачу
* **GitHub Actions CI/CD (`.github/workflows/ci-cd.yml`):**
  * триггеры: `push` в `main`, публикация тегов `v*`, `pull_request` в `main`, ручной запуск `workflow_dispatch`;
  * джоба `ci`: установка зависимостей (`npm ci`), генерация Prisma Client, `npm run typecheck`, `npm run lint`, `npm run build`, интеграционные тесты бэкенда (без Docker-in-Docker `task-12.e2e-spec.ts`) и тесты фронтенда (`npm run test:frontend`);
  * джоба `docker` (`needs: ci`): сборка multi-stage `Dockerfile` через Buildx с кешированием `type=gha`:
    * на `pull_request`: только проверочная сборка (`push: false`, `linux/amd64`);
    * на `push` в `main` / теги `v*` / `workflow_dispatch`: авторизация в `ghcr.io` через `GITHUB_TOKEN` (`packages: write`), генерация тегов (`latest` для ветки по умолчанию, имя ветки, semver-теги, `sha-...`) и OCI-лейблов (включая `org.opencontainers.image.source` для привязки пакета к репозиторию), multi-arch сборка (`linux/amd64,linux/arm64`) и публикация в `ghcr.io/${{ github.repository }}`.
* **Docker Compose:**
  * переименование текущего `docker-compose.yml` (со сборкой `build:`) в `docker-compose.local.yml`;
  * создание нового `docker-compose.yml`, который запускает готовый образ `ghcr.io/ivangolenkov/nri-panel:${IMAGE_TAG:-latest}` без секции `build`, сохраняя порты, переменные окружения, volume `nri_data:/data`, политику `restart: unless-stopped` и `healthcheck`;
  * добавление `.github/` в `.dockerignore` и опциональной переменной `IMAGE_TAG` в `.env.example`.
* **Документация и верификация:**
  * проверка валидности YAML для workflow и обоих compose-файлов (`docker compose config --quiet` при наличии Docker CLI / YAML-валидация);
  * регрессионный прогон `typecheck`, `lint`, `build`, frontend- и backend-тестов;
  * обновление `docs/tasks/README.md`, `SPEC.md` и создание отчёта `docs/tasks/TASK-14-result.md`.

### Не входит в задачу
* Настройка автоматического SSH-деплоя на конкретный удалённый сервер (достаточно публикации образа в GHCR и готового `docker-compose.yml`).
* Изменение бизнес-логики приложения или схемы БД.

---

## 2. Список создаваемых / изменяемых файлов

### Созданы
* `.github/workflows/ci-cd.yml`
* `docker-compose.local.yml` (переименованный исходный `docker-compose.yml` для локальной сборки)
* `docs/tasks/TASK-14.md`
* `docs/tasks/TASK-14-result.md`

### Изменены
* `docker-compose.yml` (переведён на `image: ghcr.io/ivangolenkov/nri-panel:${IMAGE_TAG:-latest}`)
* `.dockerignore` (добавлено `.github/`)
* `.env.example` (добавлена опциональная переменная `IMAGE_TAG=latest`)
* `docs/tasks/README.md`
* `SPEC.md`

---

## 3. Детальный план реализации и контракты

### 3.1. GitHub Actions (`.github/workflows/ci-cd.yml`)
* Имя образа в registry: `ghcr.io/${{ github.repository }}` (для текущего репозитория — `ghcr.io/ivangolenkov/nri-panel`). `docker/metadata-action@v5` автоматически приводит имя репозитория к нижнему регистру, как требует GHCR.
* Безопасность прав:
  * на уровне workflow: `permissions: { contents: read }`;
  * на уровне джобы `docker`: `permissions: { contents: read, packages: write }`.
* Тегирование образа через `docker/metadata-action@v5`:
  * `latest` — для default branch (`main`);
  * `type=ref,event=branch` — имя ветки;
  * `type=semver,pattern={{version}}` и `{{major}}.{{minor}}` — для тегов `vX.Y.Z`;
  * `type=sha,prefix=sha-` — неизменяемый тег по коммиту.
* Кеширование слоёв Docker: `cache-from: type=gha` и `cache-to: type=gha,mode=max`.

### 3.2. `docker-compose.yml` и `docker-compose.local.yml`
* **`docker-compose.yml`** (production / готовый образ из GHCR):
  * использует `image: ghcr.io/ivangolenkov/nri-panel:${IMAGE_TAG:-latest}`;
  * не содержит секции `build`;
  * сохраняет все настройки runtime: порт `${PORT:-3000}:3000`, переменные окружения (`PORT`, `DATABASE_URL`, `UPLOAD_DIR`, `STATIC_DIR`, `GM_TOKEN`), volume `nri_data:/data`, `restart: unless-stopped` и `healthcheck`.
* **`docker-compose.local.yml`** (локальная сборка из исходников):
  * содержит исходную конфигурацию с `build: { context: ., dockerfile: Dockerfile }`.

---

## 4. План верификации

1. Проверка корректности синтаксиса `.github/workflows/ci-cd.yml`, `docker-compose.yml` и `docker-compose.local.yml`.
2. Проверка конфигурации обоих compose-файлов (`docker compose -f docker-compose.yml config --quiet` и `docker compose -f docker-compose.local.yml config --quiet`), а также проверка отсутствия ключа `build` в `docker-compose.yml` и наличия `image: ghcr.io/ivangolenkov/nri-panel:...`.
3. Регрессионный прогон `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:frontend` и интеграционных тестов бэкенда.

---

## 5. Чеклист Definition of Done (для `docs/tasks/TASK-14-result.md`)

- [ ] Создан workflow `.github/workflows/ci-cd.yml` с CI-проверками (`typecheck`, `lint`, `build`, тесты) и сборкой/публикацией образа в GHCR (`ghcr.io/<repo>`).
- [ ] Исходный `docker-compose.yml` с локальной сборкой переименован в `docker-compose.local.yml`.
- [ ] Новый `docker-compose.yml` использует готовый образ из GHCR (`ghcr.io/ivangolenkov/nri-panel:${IMAGE_TAG:-latest}`) без локальной сборки.
- [ ] Обновлены `.dockerignore` и `.env.example`.
- [ ] Провалидированы YAML-конфиги и успешно пройдены `typecheck`, `lint`, `build` и тесты проекта.
- [ ] Обновлены `docs/tasks/README.md`, `SPEC.md` и создан отчёт `docs/tasks/TASK-14-result.md`.
