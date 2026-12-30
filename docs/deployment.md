# Руководство по развёртыванию (Production Deployment Guide)

Эта инструкция описывает развёртывание и обновление платформы **project-CTF** в production через [docker-compose.prod.yml](../docker-compose.prod.yml) и автоматический CI/CD на GitHub Actions.

---

## 1. Принцип двухэтапной сборки

Сборка из исходников (`./gradlew bootJar` и `npm run build`) требует заметного объёма ОЗУ (до 1.5–2 ГБ). Чтобы не перегружать сервер и не вызывать OOM Killer на небольших VPS, применяется двухэтапная схема:

1. **Сборка артефактов выполняется локально или на раннере GitHub Actions:**
   - Backend → `backend/build/libs/ctf-platform-backend-0.1.0-SNAPSHOT.jar`
   - Frontend → `frontend/dist/`
2. **На сервер отправляются готовые артефакты**, которые за секунды упаковываются в лёгкие рантайм-образы:
   - [docker-compose.prod.yml](../docker-compose.prod.yml) — production-стек с лимитами памяти и безопасными дефолтами.
   - [backend/Dockerfile.runtime](../backend/Dockerfile.runtime) — `eclipse-temurin:21-jre-alpine` + готовый `.jar`.
   - [frontend/Dockerfile.runtime](../frontend/Dockerfile.runtime) — `nginx:1.30-alpine` + готовый `dist/`, [frontend/nginx.conf](../frontend/nginx.conf) и [frontend/40-enable-tls.sh](../frontend/40-enable-tls.sh).
   - [telegram/Dockerfile](../telegram/Dockerfile) и [arch-wisp/Dockerfile](../arch-wisp/Dockerfile) — лёгкие `node:24-alpine` контейнеры без опубликованных портов.

---

## 2. Профили ресурсов и лимиты памяти

### Значения по умолчанию (`docker-compose.prod.yml`, сервер 4–6 ГБ ОЗУ)

| Сервис | Лимит памяти (env) | Ключевые параметры |
| :--- | :--- | :--- |
| **PostgreSQL 16** | `POSTGRES_MEM_LIMIT` (`1536m`) | `shared_buffers=384MB`, `work_mem=8MB`, `maintenance_work_mem=128MB`, `effective_cache_size=1536MB`, `max_connections=100` |
| **Backend (Spring Boot 4.2)** | `BACKEND_MEM_LIMIT` (`3072m`) | `G1GC`, `-Xms512m -Xmx2048m -XX:MaxMetaspaceSize=256m`, Tomcat max `100`, Hikari max `25` |
| **Frontend (Nginx 1.30)** | `FRONTEND_MEM_LIMIT` (`256m`) | Порты `80` и `443`, gzip, rate limiting, SSE без буферизации |
| **Telegram (`node:24-alpine`)** | `128m` | Без портов на хост, `read_only: true`, `cap_drop: [ALL]`, `init: true` |
| **Arch Wisp (`node:24-alpine`)** | `ARCH_WISP_MEM_LIMIT` (`64m`) | Без портов на хост, `read_only: true`, `cap_drop: [ALL]`, `init: true` |

Порт `8080` backend публикуется только на loopback (`127.0.0.1:${BACKEND_PORT:-8080}:8080`). Наружу открыты только порты Nginx (`HTTP_PORT=80`, `HTTPS_PORT=443`).

### Тюнинг под компактный VPS (1–2 ГБ ОЗУ)

Для небольшого сервера добавьте в `.env` следующие переопределения (и обязательно настройте swap, см. шаг 3.1):

```dotenv
POSTGRES_MEM_LIMIT=160m
BACKEND_MEM_LIMIT=480m
FRONTEND_MEM_LIMIT=64m
ARCH_WISP_MEM_LIMIT=64m
JAVA_TOOL_OPTIONS=-Xms128m -Xmx256m -XX:MaxMetaspaceSize=128m -XX:+UseSerialGC -Xss256k -XX:TieredStopAtLevel=1
SERVER_TOMCAT_THREADS_MAX=30
SERVER_TOMCAT_THREADS_MIN_SPARE=5
SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE=5
SPRING_DATASOURCE_HIKARI_MINIMUM_IDLE=2
```

---

## 3. Первичная настройка сервера

Подключитесь к VPS по SSH (`ssh root@<VPS_IP>`):

### 3.1. Настройка Swap (рекомендуется для VPS 1–2 ГБ ОЗУ)

```bash
fallocate -l 1G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=1024
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
sysctl vm.swappiness=20
free -h
```

### 3.2. Установка Docker и Docker Compose Plugin

```bash
apt-get update
apt-get install -y ca-certificates curl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list

apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    docker-ce docker-ce-cli containerd.io docker-compose-plugin
systemctl enable --now docker
```

### 3.3. Подготовка каталога и портов

```bash
systemctl stop nginx apache2 httpd 2>/dev/null || true
systemctl disable nginx apache2 httpd 2>/dev/null || true
mkdir -p /opt/project-ctf/{certs,arch-vm-data}
```

---

## 4. TLS / HTTPS и Nginx

Скрипт [frontend/40-enable-tls.sh](../frontend/40-enable-tls.sh) автоматически проверяет каталог `${TLS_CERTS_DIR:-./certs}` (монтируется в `/etc/nginx/certs:ro`):

- Если присутствуют непустые файлы `fullchain.pem` и `privkey.pem`, Nginx автоматически включает **HTTPS на порту 443** (TLSv1.2/TLSv1.3, HTTP/2, `HSTS`) и настраивает редирект **80 → 443**.
- Если сертификатов нет, работает конфигурация HTTP на порту 80 из [frontend/nginx.conf](../frontend/nginx.conf). Для такого тестового режима нужно явно указать `COOKIE_SECURE=false` в `.env`, иначе браузер не сохранит `Secure`-cookie.

Особенности конфигурации Nginx:
- `/actuator` снаружи возвращает `404`. Проверка здоровья выполняется локально через `127.0.0.1:8080/actuator/health`.
- Для SSE (`/api/leaderboard/live`, `/api/leaderboard/events`, `/api/messages/events`) отключены gzip и буферизация, а query-строка не пишется в `access.log`.
- Лимиты запросов: `auth_limit` 10 r/m (burst 5), `api_limit` 60 r/s (burst 120), `upload_limit` 12 r/m; размер тела: `submit-file` до 10 МБ, импорты (задания/студенты/лабы) до 15 МБ, материалы до 50 МБ.

---

## 5. Ручная сборка и деплой

### Шаг 1. Соберите артефакты локально

Из корня репозитория:

```bash
# 1. Backend (.jar)
./backend/gradlew -p backend bootJar --no-daemon

# 2. Frontend (dist/)
npm --prefix frontend ci
npm --prefix frontend run build
```

### Шаг 2. Упакуйте рантайм-бандл (совпадает с `.github/workflows/cd.yml`)

```bash
rm -rf /tmp/ctf-deploy /tmp/ctf-deploy.tar.gz
mkdir -p /tmp/ctf-deploy/backend/build/libs \
         /tmp/ctf-deploy/frontend \
         /tmp/ctf-deploy/telegram/tgcloud/lib \
         /tmp/ctf-deploy/arch-wisp

cp docker-compose.prod.yml /tmp/ctf-deploy/docker-compose.yml

cp backend/Dockerfile.runtime backend/Dockerfile.runtime.dockerignore /tmp/ctf-deploy/backend/
cp backend/build/libs/ctf-platform-backend-0.1.0-SNAPSHOT.jar /tmp/ctf-deploy/backend/build/libs/

cp frontend/Dockerfile.runtime frontend/Dockerfile.runtime.dockerignore \
   frontend/nginx.conf frontend/40-enable-tls.sh /tmp/ctf-deploy/frontend/
cp -r frontend/dist /tmp/ctf-deploy/frontend/dist

cp telegram/Dockerfile telegram/.dockerignore telegram/package.json \
   telegram/package-lock.json telegram/local-adapter.mjs /tmp/ctf-deploy/telegram/
cp -r telegram/server /tmp/ctf-deploy/telegram/
cp telegram/tgcloud/lib/chat.js telegram/tgcloud/lib/broadcast.js \
   telegram/tgcloud/lib/markdown.js /tmp/ctf-deploy/telegram/tgcloud/lib/

cp arch-wisp/Dockerfile arch-wisp/.dockerignore arch-wisp/package.json \
   arch-wisp/package-lock.json arch-wisp/ssrf-guard.mjs arch-wisp/server.mjs \
   /tmp/ctf-deploy/arch-wisp/

# Генерация шаблона .env со случайными секретами для первичного запуска
cat > /tmp/ctf-deploy/.env.example << EOF
SPRING_PROFILES_ACTIVE=prod
DB_NAME=ctf_platform
DB_USER=ctf_user
DB_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')
JWT_ACCESS_TOKEN_TTL=1800000
JWT_REFRESH_TOKEN_TTL=2592000000
FLAG_PEPPER=$(openssl rand -base64 32 | tr -d '\n')
CHAT_SERVER_BOT=true
CHAT_BRIDGE_SECRET=$(openssl rand -hex 32)
COOKIE_SECURE=true
SPRINGDOC_ENABLED=false
BACKEND_PORT=8080
HTTP_PORT=80
HTTPS_PORT=443
EOF
chmod 600 /tmp/ctf-deploy/.env.example

tar -czf /tmp/ctf-deploy.tar.gz -C /tmp/ctf-deploy .
scp /tmp/ctf-deploy.tar.gz root@<VPS_IP>:/opt/project-ctf/deploy.tar.gz
```

### Шаг 3. Распакуйте и перезапустите на сервере

```bash
ssh root@<VPS_IP> "cd /opt/project-ctf && mkdir -p certs arch-vm-data && tar -xzf deploy.tar.gz && chmod +x frontend/40-enable-tls.sh && rm -f deploy.tar.gz && [ ! -f .env ] && cp .env.example .env && chmod 600 .env; docker compose up -d --build && docker image prune -f"
```

Данные PostgreSQL хранятся в томе `postgres_data`, загруженные файлы — в `uploads_data`, зашифрованные настройки Telegram-бота — в `telegram_data`. При обычном `docker compose up -d --build` все данные сохраняются, а новые миграции Flyway накатываются автоматически.

> **Важно:** для первого входа на чистой prod-БД задайте в `.env` переменные `ADMIN_INITIAL_EMAIL`, `ADMIN_INITIAL_USERNAME` и `ADMIN_INITIAL_PASSWORD` (демо-аккаунты принудительно отключены).

---

## 6. Полезные команды на сервере

В каталоге `/opt/project-ctf`:

| Задача | Команда |
| :--- | :--- |
| Статус контейнеров | `docker compose ps` |
| Потребление ОЗУ и CPU | `docker stats --no-stream` |
| Логи backend | `docker compose logs -f --tail=100 backend` |
| Логи telegram / arch-wisp | `docker compose logs -f --tail=50 telegram arch-wisp` |
| Перезапуск backend | `docker compose restart backend` |
| Проверка здоровья API | `curl -fsS http://127.0.0.1:8080/actuator/health` |
| Очистка старых образов | `docker image prune -f` |
| Бэкап БД | `docker compose exec -T postgres pg_dump -U ctf_user ctf_platform > backup.sql` |
| Полный сброс БД (удаляет данные!) | `docker compose down -v && docker compose up -d` |

---

## 7. Автоматический CI/CD (GitHub Actions)

### 7.1. CI (`.github/workflows/ci.yml`)
Запускается на `push` и `pull_request` в `master`, а также вручную:
- **Telegram (`telegram`):** `npm ci --ignore-scripts`, `npm test` и `docker build .` на Node.js 24.
- **Arch Wisp (`arch-wisp`):** `npm ci --ignore-scripts`, `npm test` и `docker build .` на Node.js 24.
- **Backend (`backend`):** тесты с сервисным контейнером PostgreSQL 16 (`./gradlew test`) и сборка `bootJar` на Java 21.
- **Frontend (`frontend`):** `npm ci` и сборка `npm run build` (включая `tsc -b`) на Node.js 26.
- **Docker (`docker`):** валидация `docker-compose.yml`, `docker-compose.chat-local.yml`, `backend/docker-compose.yml`, `docker-compose.prod.yml` (включая негативные проверки на отсутствие `DB_PASSWORD` и `FLAG_PEPPER`), плюс сборка runtime (и при изменениях — полных) образов без публикации.

### 7.2. CD (`.github/workflows/cd.yml`)
Запускается после успешного `CI` на `push` в `master` или вручную из ветки `master`:
1. Забирает готовые `backend-bootjar` и `frontend-dist` из CI (или собирает их заново при ручном запуске).
2. Упаковывает `docker-compose.prod.yml`, `backend`, `frontend`, `telegram` (включая `markdown.js`) и `arch-wisp`.
3. Доставляет архив по SCP на VPS, проверяет `.env` (не перезаписывая существующий), при отсутствии автоматически генерирует `FLAG_PEPPER` и `CHAT_BRIDGE_SECRET`.
4. Пересобирает и поднимает контейнеры (`docker compose up -d --build`), чистит старые образы и проверяет `http://127.0.0.1:${BACKEND_PORT:-8080}/actuator/health`, а также статус running у `telegram` и `arch-wisp`.

### 7.3. Секреты GitHub Actions

Добавляются в **Repository → Settings → Secrets and variables → Actions** (или в Environment `production`):

| Имя | Тип | Обязательно | Описание |
| :--- | :--- | :---: | :--- |
| `VPS_HOST` | Secret | Да | IP-адрес или домен VPS |
| `VPS_USER` | Secret | Да | SSH-пользователь (например, `root`) |
| `VPS_SSH_KEY` | Secret | Один из двух | Приватный SSH-ключ (имеет приоритет над паролем) |
| `VPS_PASSWORD` | Secret | Один из двух | Пароль SSH (используется через `sshpass`) |
| `VPS_PORT` | Secret | Нет | SSH-порт (по умолчанию `22`) |
| `VPS_SSH_KNOWN_HOSTS` | Secret | Да | Вывод `ssh-keyscan -p <PORT> <HOST>` (`StrictHostKeyChecking=yes`) |
| `VPS_DEPLOY_PATH` | Variable / Secret | Нет | Каталог деплоя на VPS (по умолчанию `/opt/project-ctf`) |
| `VPS_ENV_FILE` | Secret | Нет | Содержимое `.env` для создания на новом сервере, если файла ещё нет |

> Пока не заданы `VPS_HOST`, `VPS_USER`, `VPS_SSH_KNOWN_HOSTS` и один из `VPS_SSH_KEY`/`VPS_PASSWORD`, автоматический CD мягко пропускается с предупреждением.

---

## 8. Бот Telegram на сервере

Контейнер `telegram` включён по умолчанию в `docker-compose.prod.yml` (`CHAT_SERVER_BOT=true`). CD автоматически генерирует `CHAT_BRIDGE_SECRET`, если его ещё нет в `.env`.

После развёртывания войдите под `ADMIN` по HTTPS и откройте **Сообщения → Настройки → Бот и прокси**:
1. Выберите **Через прокси** (HTTP/HTTPS с CONNECT или SOCKS5) либо **Прямое подключение**.
2. Вставьте токен Bot API из BotFather — имя бота определится автоматически через `getMe`.
3. При необходимости укажите HTTPS-адрес платформы для кнопок в Telegram-уведомлениях.

Подробнее: [telegram/README.md](../telegram/README.md).

---

## 9. Опциональный образ Arch Linux 32 (`arch-vm-data/`)

Браузерный терминал (`v86`) использует статические артефакты образа, которые **не хранятся в git** и **не пересобираются на VPS**. Собирайте их локально:

```bash
./arch-vm/build-image.sh
```

Скрипт создаёт `./arch-vm-data/` (`arch.img` по умолчанию **4096 МиБ** sparse, `vmlinuz`, компактный `initramfs.img`, `seabios.bin`, `vgabios.bin`, `manifest.json`). Настройки и чек-лист проверки описаны в [arch-vm/README.md](../arch-vm/README.md).

### Выгрузка на VPS

Обычные деплои через CD не удаляют и не перезаписывают `/opt/project-ctf/arch-vm-data/`. Для первичной выгрузки (или обновления образа) используйте sparse `tar` поверх SSH — он не передаёт пустые блоки разреженного `arch.img` и не требует `rsync`:

```bash
ssh root@<VPS_IP> "df -h /opt/project-ctf && mkdir -p /opt/project-ctf/arch-vm-data" && \
tar -Sczf - -C arch-vm-data arch.img vmlinuz initramfs.img seabios.bin vgabios.bin \
  | ssh root@<VPS_IP> "tar -Sxzf - -C /opt/project-ctf/arch-vm-data" && \
scp arch-vm-data/manifest.json root@<VPS_IP>:/opt/project-ctf/arch-vm-data/
```

`manifest.json` загружается последним, чтобы никто не поймал новый манифест со старым или недозагруженным `arch.img`. Перезапускать контейнеры после копирования не требуется.

### Быстрая проверка на проде

```bash
docker compose ps                                # arch-wisp running (без ports на хост)
curl -I https://<ДОМЕН>/arch-vm/manifest.json    # 200 OK, Cache-Control: no-cache
curl -I https://<ДОМЕН>/ws/arch-wisp/            # 401 (без cookie)
```
