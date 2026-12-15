# Настройка WebRTC-звонков (LiveKit) в NRI Panel

В **NRI Panel** встроены аудио/видеозвонки и демонстрация экрана на базе **LiveKit** с нативным интерфейсом (без `<iframe>`), сохранением активного звонка при переключении вкладок, подсветкой говорящего и индивидуальной громкостью участников.

Звонки **опциональны**: если переменные окружения `LIVEKIT_*` не заданы, кнопка звонка скрыта, а остальная панель работает как обычно.

> **Единый код для Cloud и Self-Hosted:** переключение между **LiveKit Cloud** и **self-hosted LiveKit** выполняется заменой всего **3 переменных окружения** (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) без изменений кода или базы данных.

---

## Общие требования (для обоих вариантов)

* **HTTPS обязателен в production.** Браузеры разрешают доступ к микрофону и камере (`getUserMedia`) только на `https://` (или `http://localhost` для локальной разработки).
* Если панель работает за reverse proxy (Caddy / Nginx / Traefik), убедитесь, что заголовок `Permissions-Policy` не запрещает `microphone`, `camera` и `display-capture`.

---

## Вариант А: LiveKit Cloud (быстрый старт, 0% нагрузки на VPS)

Бесплатный тариф **Build** на [cloud.livekit.io](https://cloud.livekit.io) не требует банковской карты, действует с жёстким лимитом (*hard cap* — непредвиденных списаний нет) и включает:
* **5 000 participant-minutes** в месяц (~16,5 часов игры для 5 человек или ~13,8 часов для 6 человек);
* **50 ГБ** исходящего трафика в месяц;
* до **100** одновременных участников.

### Пошаговая настройка
1. Зарегистрируйтесь на [cloud.livekit.io](https://cloud.livekit.io) и создайте новый проект (план **Build**).
2. Откройте **Settings → Keys** (или экран быстрого старта) и создайте ключ (**Add New Key**).
3. Скопируйте три значения и добавьте их в `.env` рядом с `docker-compose.yml`:
   ```env
   LIVEKIT_URL="wss://<your-project>.livekit.cloud"
   LIVEKIT_API_KEY="APIxxxxxxxxxxxx"
   LIVEKIT_API_SECRET="ваш-секрет-из-консоли-livekit"
   # Опционально:
   LIVEKIT_ROOM_PREFIX="nri-panel"
   LIVEKIT_TOKEN_TTL_SECONDS="14400"
   ```
4. Перезапустите контейнер `nri-panel`:
   ```bash
   docker compose up -d
   ```
5. Обновите страницу панели игрока или ГМ — в навигации появится отдельная полноэкранная вкладка **«Звонок»** (индикатор `Live` на ней загорается автоматически, как только в звонок заходит хотя бы один участник).

---

## Вариант Б: Self-Hosted LiveKit на собственном VPS

Подходит, если нужен **полный контроль без лимитов по минутам и трафику**. Single-node LiveKit без Redis работает в одном лёгком Go-контейнере (~150–300 МБ RAM).

### Ориентировочные требования к VPS (1 комната на 5–8 человек)
| Режим | CPU | RAM | Трафик за 4 ч игры |
| :--- | :--- | :--- | :--- |
| Только голос | 1 vCPU (~5–15% нагрузки) | ~100–200 МБ | ~0.3–0.5 ГБ |
| Голос + видео (480p) | 1–2 vCPU (лучше 2 vCPU) | ~200–350 МБ | ~15–30 ГБ |

### Шаг 1. Подготовьте домен и ключи
1. Направьте A-запись поддомена (например, `livekit.yourdomain.com`) на белый IPv4 вашего VPS.
2. Сгенерируйте пару `API Key` / `API Secret`:
   ```bash
   docker run --rm livekit/livekit-server generate-keys
   ```
   *(Альтернативно: `echo "API$(openssl rand -hex 8): $(openssl rand -base64 32)"` — секрет должен быть не короче 32 символов.)*

### Шаг 2. Создайте `livekit.yaml` и настройте `.env`
1. Скопируйте шаблон конфигурации:
   ```bash
   cp livekit.yaml.example livekit.yaml
   ```
2. Откройте `livekit.yaml`, вставьте сгенерированную пару в секцию `keys:` и укажите ваш домен в `turn.domain` (или отключите TURN через `turn.enabled: false`, если все участники подключаются без жёстких NAT).
3. Пропишите те же ключи и URL в `.env`:
   ```env
   LIVEKIT_URL="wss://livekit.yourdomain.com"
   LIVEKIT_API_KEY="APIxxxxxxxxxxxx"
   LIVEKIT_API_SECRET="ваш-сгенерированный-секрет"
   ```

### Шаг 3. Откройте порты в фаерволе VPS
| Порт | Протокол | Назначение |
| :--- | :--- | :--- |
| `80`, `443` | TCP | HTTPS / WSS сигналинг (reverse proxy) |
| `7881` | TCP | WebRTC TCP fallback (если у клиента заблокирован UDP) |
| `7882` | UDP | Основной медиапоток WebRTC (`rtc.udp_port`) |
| `3478` | UDP | Встроенный TURN (если `turn.enabled: true`) |
| `5349` | TCP | Встроенный TURNS / TLS (опционально для строгих корпоративных сетей) |

Пример для `ufw`:
```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 7881/tcp
sudo ufw allow 7882/udp
sudo ufw allow 3478/udp
sudo ufw allow 5349/tcp
```

### Шаг 4. Настройте Reverse Proxy (WSS → `127.0.0.1:7880`)

#### Пример для Caddy (`Caddyfile`)
```caddyfile
panel.yourdomain.com {
    reverse_proxy 127.0.0.1:3000
}

livekit.yourdomain.com {
    reverse_proxy 127.0.0.1:7880
}
```

#### Пример для Nginx
```nginx
server {
    listen 443 ssl http2;
    server_name livekit.yourdomain.com;

    ssl_certificate     /etc/letsencrypt/live/livekit.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/livekit.yourdomain.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:7880;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400s;
    }
}
```

### Шаг 5. Запустите NRI Panel вместе с LiveKit
В репозитории уже подготовлен оверлей [`docker-compose.livekit.yml`](../docker-compose.livekit.yml):
```bash
docker compose -f docker-compose.yml -f docker-compose.livekit.yml up -d
```
*(Для локальной сборки из исходников используйте `docker compose -f docker-compose.local.yml -f docker-compose.livekit.yml up -d --build`.)*

Проверьте логи LiveKit:
```bash
docker logs -f nri-livekit
```

---

## Переезд между LiveKit Cloud и Self-Hosted

1. Замените значения `LIVEKIT_URL`, `LIVEKIT_API_KEY` и `LIVEKIT_API_SECRET` в `.env`.
2. При переходе на self-hosted запустите стек с `-f docker-compose.livekit.yml`; при переходе обратно на Cloud остановите `nri-livekit` и перезапустите `docker compose up -d`.
3. Все данные кампании, персонажи, квесты и настройки комнаты сохраняются без изменений.
