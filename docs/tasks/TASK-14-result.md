# Отчёт по задаче TASK-14: GitHub Actions CI/CD для публикации образа в GHCR и `docker-compose.yml` на готовом образе

## 1. Краткое резюме

* **GitHub Actions CI/CD (`.github/workflows/ci-cd.yml`):**
  * Настроен двухэтапный pipeline (`ci` -> `docker`), запускаемый на `push` в `main`, теги `v*.*.*`, `pull_request` в `main` и ручной запуск `workflow_dispatch`.
  * Джоба `ci` (`Verify & Test`) выполняет `npm ci`, `prisma generate`, `npm run typecheck`, `npm run lint`, `npm run build`, интеграционные тесты бэкенда (`--testPathIgnorePatterns=task-12.e2e-spec.ts`) и тесты фронтенда (`npm run test:frontend`).
  * Джоба `docker` (`Build & Push Docker Image`, `needs: ci`, права `packages: write`) использует Buildx и кеш `type=gha`:
    * на `pull_request` собирает образ `linux/amd64` без публикации (`push: false`);
    * на `push` / тегах / `workflow_dispatch` авторизуется в `ghcr.io` через `secrets.GITHUB_TOKEN`, генерирует теги (`latest` для `main`, ветка, semver `{{version}}` и `{{major}}.{{minor}}`, `sha-<commit>`) и OCI-лейбл `org.opencontainers.image.source` (для привязки пакета к репозиторию), собирает multi-arch образ (`linux/amd64,linux/arm64`) и пушит его в `ghcr.io/${{ github.repository }}` (`ghcr.io/ivangolenkov/nri-panel`).
* **Docker Compose (`docker-compose.yml` и `docker-compose.local.yml`):**
  * Прежний `docker-compose.yml` с секцией `build:` перенесён в `docker-compose.local.yml` для локальной сборки из исходников.
  * Новый `docker-compose.yml` использует готовый образ `ghcr.io/ivangolenkov/nri-panel:${IMAGE_TAG:-latest}` (без `build:`), сохраняя проброс порта `${PORT:-3000}:3000`, переменные окружения, volume `nri_data:/data`, `restart: unless-stopped` и `healthcheck`.
* **Вспомогательные конфиги и документация:**
  * В `.dockerignore` добавлена директория `.github/` (чтобы правки workflow не сбрасывали кеш Docker-слоёв).
  * В `.env.example` добавлена переменная `IMAGE_TAG="latest"`.
  * Оформлены `docs/tasks/TASK-14.md` и `docs/tasks/TASK-14-result.md`, обновлены `docs/tasks/README.md` и `SPEC.md`.

---

## 2. Созданные и изменённые файлы

### Созданы
* `.github/workflows/ci-cd.yml`
* `docker-compose.local.yml`
* `docs/tasks/TASK-14.md`
* `docs/tasks/TASK-14-result.md`

### Изменены
* `docker-compose.yml`
* `.dockerignore`
* `.env.example`
* `docs/tasks/README.md`
* `SPEC.md`

---

## 3. Результаты проверки и прогона тестов

Все проверки выполнены после финальных изменений:

### Валидация YAML и структуры Compose
* Команда: проверка парсинга `.github/workflows/ci-cd.yml`, `docker-compose.yml`, `docker-compose.local.yml` через `js-yaml` и проверка отсутствия `build` / наличия `image: ghcr.io/ivangolenkov/nri-panel:...` в `docker-compose.yml`.
* Результат: **exit code 0** (`YAML OK`, `ASSERTIONS OK`).

### Валидация Docker Compose (`docker compose config`)
* Команда: `docker compose -f docker-compose.yml config --quiet && docker compose -f docker-compose.local.yml config --quiet`
* Результат: **exit code 0** (`COMPOSE_OK`).

### Проверка типов, линтер и сборка
* Команда: `npm run typecheck && npm run lint && npm run build`
* Результат: **exit code 0** (0 ошибок, 0 предупреждений; `backend` и `frontend` успешно собраны).

### Тесты монорепозитория
* **Backend (`npm run test --workspace=backend -- --testPathIgnorePatterns=task-12.e2e-spec.ts`):** **exit code 0** — `8 passed, 8 total` suites; `38 passed, 38 total` tests (`4.065 s`).
* **Frontend (`npm run test:frontend`):** **exit code 0** — `6 passed (6)` test files; `33 passed (33)` tests (`1.74 s`).

---

## 4. Чеклист Definition of Done (`docs/tasks/TASK-14.md`)

- [x] Создан workflow `.github/workflows/ci-cd.yml` с CI-проверками (`typecheck`, `lint`, `build`, тесты) и сборкой/публикацией образа в GHCR (`ghcr.io/<repo>`).
- [x] Исходный `docker-compose.yml` с локальной сборкой переименован в `docker-compose.local.yml`.
- [x] Новый `docker-compose.yml` использует готовый образ из GHCR (`ghcr.io/ivangolenkov/nri-panel:${IMAGE_TAG:-latest}`) без локальной сборки.
- [x] Обновлены `.dockerignore` и `.env.example`.
- [x] Провалидированы YAML-конфиги и успешно пройдены `typecheck`, `lint`, `build` и тесты проекта.
- [x] Обновлены `docs/tasks/README.md`, `SPEC.md` и создан отчёт `docs/tasks/TASK-14-result.md`.
