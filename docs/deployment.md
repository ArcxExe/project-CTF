# Руководство по развертыванию (Deployment Guide) — VPS 1 ГБ ОЗУ

## Бот Telegram на сервере платформы

В комплект поставки входит контейнер `telegram` (`CHAT_SERVER_BOT=true` по умолчанию в `docker-compose.prod.yml`). При деплое через CD секрет `CHAT_BRIDGE_SECRET` генерируется автоматически в серверном `.env`, если его там ещё нет. Редактировать `.env` вручную для запуска бота больше не требуется.

После развёртывания войдите под `ADMIN` по HTTPS и откройте **Сообщения → Настройки → Бот и прокси**:
1. Выберите **Через прокси** (HTTP/HTTPS/SOCKS5) или **Прямое подключение**.
2. Вставьте токен Bot API из BotFather — имя бота определится автоматически через `getMe`.
3. При необходимости укажите HTTPS-адрес платформы для кнопок в Telegram-уведомлениях.

Переменные `CHAT_BOT_USERNAME` и `CHAT_PLATFORM_URL` в `.env` остаются необязательными и могут использоваться для жёсткой фиксации имени бота и адреса по умолчанию. Дополнительные входящие порты открывать не нужно. [Подробная инструкция по смене прокси и подключению преподавателей](../telegram/README.md).

Эта заметка описывает процесс развертывания и обновления платформы **project-CTF** на виртуальном сервере (VPS) с ограниченными ресурсами (**1 ГБ ОЗУ**, 1 vCPU, ~9 ГБ SSD).

---

## 1. Главный принцип: почему собираем локально

Сборка проекта из исходников (`gradle bootJar` и `npm run build`) требует до **1–1.5 ГБ ОЗУ**. На сервере с 1 ГБ ОЗУ прямая сборка через обычный `docker-compose.yml` приведет к нехватке памяти (OOM Killer) и зависанию сервера.

Поэтому используется двухэтапная схема:
1. **Тяжелая компиляция выполняется локально** (на рабочей машине разработчика):
   * Backend компилируется в `backend/build/libs/ctf-platform-backend-0.1.0-SNAPSHOT.jar`.
   * Frontend собирается в статику `frontend/dist/`.
2. **На VPS отправляются уже готовые артефакты**, которые упаковываются в легкие рантайм-образы за пару секунд:
   * [docker-compose.prod.yml](file:///home/arcx/code/project-CTF/docker-compose.prod.yml) — оптимизированный стек с лимитами памяти.
   * [backend/Dockerfile.runtime](file:///home/arcx/code/project-CTF/backend/Dockerfile.runtime) — только `eclipse-temurin:21-jre-alpine` + готовый `.jar`.
   * [frontend/Dockerfile.runtime](file:///home/arcx/code/project-CTF/frontend/Dockerfile.runtime) — только `nginx:1.30-alpine` + готовая папка `dist/` и [frontend/nginx.conf](file:///home/arcx/code/project-CTF/frontend/nginx.conf).

---

## 2. Оптимизации под 1 ГБ ОЗУ

В файле [docker-compose.prod.yml](file:///home/arcx/code/project-CTF/docker-compose.prod.yml) применены следующие настройки:

* **Backend (Spring Boot 4 / Java 21) — ~310 МБ в рантайме (лимит 480 МБ):**
  * `JAVA_TOOL_OPTIONS`: `-Xms128m -Xmx256m -XX:MaxMetaspaceSize=128m -XX:+UseSerialGC -Xss256k -XX:TieredStopAtLevel=1`
    * `SerialGC` расходует минимум памяти на метаданные сборщика мусора (в отличие от `G1GC`).
    * `-Xss256k` уменьшает размер стека каждого потока с 1 МБ до 256 КБ.
    * `-XX:TieredStopAtLevel=1` отключает тяжелую C2 JIT-компиляцию, ускоряя старт и экономя ОЗУ.
  * `SERVER_TOMCAT_THREADS_MAX: 30` (вместо 200 по умолчанию).
  * `SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE: 5` (вместо 10 по умолчанию).
  * `SPRING_PROFILES_ACTIVE: prod` (отключает подробный вывод каждого SQL-запроса в консоль).
* **PostgreSQL 16 (`postgres:16-alpine`) — ~40 МБ в рантайме (лимит 160 МБ):**
  * Параметры запуска: `shared_buffers=64MB`, `work_mem=4MB`, `maintenance_work_mem=32MB`, `max_connections=25`.
* **Frontend (`nginx:1.30-alpine`) — ~2.5 МБ в рантайме (лимит 64 МБ):**
  * Раздает статику и проксирует `/api/` и `/actuator/` на `backend:8080`.
  * Проброшены порты `80` (основной HTTP) и `3000`.
  * В [frontend/nginx.conf](file:///home/arcx/code/project-CTF/frontend/nginx.conf) и [frontend/40-enable-tls.sh](file:///home/arcx/code/project-CTF/frontend/40-enable-tls.sh) отключена буферизация для SSE (без query в access log). Лимиты: API 60 r/s (burst 120), auth 10 r/m, upload 12 r/m; CTF `submit-file` до 10 МБ, импорты (задания/студенты/лабы) до 15 МБ, материалы до 50 МБ.
  * Для prod-сессий (`HttpOnly` cookie + CSRF): `COOKIE_SECURE` по умолчанию `true` (требует HTTPS; для локального/plain HTTP нужно явно задать `COOKIE_SECURE=false`). Для HMAC-хеширования флагов в `prod` обязателен отдельный `FLAG_PEPPER` (отличный от `JWT_SECRET`).
* **Telegram (`telegram`, `node:24-alpine`) — лимит 128 МБ:**
  * Отдельный контейнер без опубликованных портов, с `read_only: true`, `cap_drop: [ALL]` и `init: true`.

---

## 3. Первичная настройка нового сервера (выполняется 1 раз)

Если вы переезжаете на новый чистый VPS, подключитесь к нему по SSH (`ssh root@<IP_СЕРВЕРА>`) и выполните:

### 3.1. Настройка Swap (обязательно до 2 ГБ)
```bash
fallocate -l 1G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=1024
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
sysctl vm.swappiness=20
free -h
```

### 3.2. Установка Docker (минимальный набор без лишних пакетов)
На небольших дисках (8–10 ГБ) важно ставить Docker с флагом `--no-install-recommends`, чтобы не тянуть тяжелые зависимости:
```bash
# Если на сервере Debian 11 (bullseye), переключаем репозитории на архивные:
sed -i 's|http://security.debian.org/debian-security|http://archive.debian.org/debian-security|g' /etc/apt/sources.list || true
sed -i 's|http://deb.debian.org/debian|http://archive.debian.org/debian|g' /etc/apt/sources.list || true

apt-get -o Acquire::Check-Valid-Until=false update
apt-get install -y ca-certificates curl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list

apt-get -o Acquire::Check-Valid-Until=false update
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    docker-ce docker-ce-cli containerd.io docker-compose-plugin
systemctl enable --now docker
```

### 3.3. Освобождение 80 порта и создание папки проекта
```bash
systemctl stop nginx apache2 httpd 2>/dev/null || true
systemctl disable nginx apache2 httpd 2>/dev/null || true
mkdir -p /opt/project-ctf
```

---

## 4. Как деплоить и обновлять приложение (пошагово)

Когда вы внесли изменения в код на своем компьютере и хотите обновить версию на сервере:

### Шаг 1. Соберите артефакты локально (на вашем ПК)
Из корня проекта `/home/arcx/code/project-CTF`:
```bash
# 1. Сборка Backend (.jar)
./backend/gradlew -p backend bootJar --no-daemon

# 2. Сборка Frontend (dist/)
npm --prefix frontend run build
```

### Шаг 2. Упакуйте только нужные для рантайма файлы и отправьте на VPS
```bash
# Создаем временную папку со сборкой
rm -rf /tmp/ctf-deploy
mkdir -p /tmp/ctf-deploy/backend/build/libs /tmp/ctf-deploy/frontend

cp docker-compose.prod.yml /tmp/ctf-deploy/docker-compose.yml
mkdir -p /tmp/ctf-deploy/telegram/tgcloud/lib
cp telegram/{Dockerfile,.dockerignore,package.json,package-lock.json,local-adapter.mjs} /tmp/ctf-deploy/telegram/
cp -r telegram/server /tmp/ctf-deploy/telegram/
cp telegram/tgcloud/lib/{chat.js,broadcast.js} /tmp/ctf-deploy/telegram/tgcloud/lib/
cp backend/Dockerfile.runtime /tmp/ctf-deploy/backend/Dockerfile.runtime
cp backend/build/libs/ctf-platform-backend-0.1.0-SNAPSHOT.jar /tmp/ctf-deploy/backend/build/libs/
cp frontend/Dockerfile.runtime frontend/nginx.conf /tmp/ctf-deploy/frontend/
cp -r frontend/dist /tmp/ctf-deploy/frontend/

# Создаем базовый .env, если на сервере его еще нет.
# Секреты генерируются случайно; не используйте dev-значения из репозитория.
cat > /tmp/ctf-deploy/.env.example << EOF
SPRING_PROFILES_ACTIVE=prod
DB_NAME=ctf_platform
DB_USER=ctf_user
DB_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')
JWT_ACCESS_TOKEN_TTL=3600000
FLAG_PEPPER=$(openssl rand -base64 32 | tr -d '\n')
BACKEND_PORT=8080
FRONTEND_PORT=3000
EOF
chmod 600 /tmp/ctf-deploy/.env.example

# Архивация и отправка по SCP
tar -czf /tmp/ctf-deploy.tar.gz -C /tmp/ctf-deploy .
scp /tmp/ctf-deploy.tar.gz root@<VPS_IP>:/opt/project-ctf/deploy.tar.gz
```

### Шаг 3. Распакуйте и перезапустите контейнеры на сервере
```bash
ssh root@<VPS_IP> "cd /opt/project-ctf && tar -xzf deploy.tar.gz && rm -f deploy.tar.gz && [ ! -f .env ] && cp .env.example .env && chmod 600 .env; docker compose up -d --build"
```
*(База данных PostgreSQL хранится в Docker-томе `postgres_data`, поэтому при обычном `docker compose up -d --build` все данные сохраняются, а новые миграции Flyway накатываются автоматически).*

---

## 5. Полезные команды для управления на сервере

Подключитесь к серверу (`ssh root@<VPS_IP>`) и перейдите в папку `/opt/project-ctf`:

| Задача | Команда |
| :--- | :--- |
| **Проверить статус контейнеров** | `docker compose ps` |
| **Посмотреть потребление ОЗУ и CPU** | `docker stats --no-stream` |
| **Посмотреть логи Backend в реальном времени** | `docker compose logs -f --tail=100 backend` |
| **Перезапустить только Backend** | `docker compose restart backend` |
| **Проверить здоровье API** | `curl http://localhost/actuator/health` |
| **Очистить старые неиспользуемые образы Docker** | `docker image prune -f` |
| **Сделать бэкап базы данных в файл** | `docker compose exec -T postgres pg_dump -U ctf_user ctf_platform > backup.sql` |
| **Полный сброс БД (удаление тома)** | `docker compose down -v && docker compose up -d` |

---

## 6. Автоматический CI/CD через GitHub Actions

В репозитории настроены два workflow в папке `.github/workflows/`:

### 6.1. CI (`.github/workflows/ci.yml`)
Запускается на каждый `push` и `pull_request` в ветку `master`, а также вручную (`workflow_dispatch`):
* **Backend:** прогон unit-тестов (`./gradlew test --no-daemon`) и сборка `bootJar` на Java 21 (с кэшированием Gradle и сохранением отчета тестов при падении).
* **Frontend:** установка зависимостей (`npm ci`), проверка типов TypeScript и сборка Vite (`npm run build`) на Node.js 26.
* **Docker & Compose:** валидация `docker-compose.yml` и `docker-compose.prod.yml` (`docker compose config --quiet`) и тестовая сборка как полных образов (`backend/Dockerfile`, `frontend/Dockerfile`), так и прод-рантайм образов (`backend/Dockerfile.runtime`, `frontend/Dockerfile.runtime`) (без публикации).

### 6.2. CD (`.github/workflows/cd.yml`)
Запускается автоматически после успешного завершения `CI` на `push` в `master`, а также вручную через **Actions → CD → Run workflow** (разрешён только из ветки `master`):
1. Собирает `bootJar` и `frontend/dist` прямо на раннере GitHub Actions (не нагружая VPS с 1 ГБ ОЗУ).
2. Упаковывает рантайм-артефакты (`docker-compose.prod.yml`, `Dockerfile.runtime`, `.jar`, `nginx.conf`, `dist/`) в архив.
3. Доставляет архив на VPS по `scp`, пересобирает легкие рантайм-контейнеры (`docker compose up -d --build`), чистит старые образы и проверяет `http://127.0.0.1/actuator/health`.

### 6.3. Настройка секретов для включения CD

Добавьте секреты в **GitHub Repository → Settings → Secrets and variables → Actions** (или в Environment `production`):

| Имя | Тип | Обязательно | Описание |
| :--- | :--- | :---: | :--- |
| `VPS_HOST` | Secret | Да | IP-адрес или домен VPS |
| `VPS_USER` | Secret | Да | Пользователь SSH (например, `root`) |
| `VPS_SSH_KEY` | Secret | Один из двух | Приватный SSH-ключ (приоритетнее пароля, если заданы оба) |
| `VPS_PASSWORD` | Secret | Один из двух | Пароль SSH для `VPS_USER` (используется через `sshpass`, если нет `VPS_SSH_KEY`) |
| `VPS_PORT` | Secret | Нет | SSH-порт (по умолчанию `22`) |
| `VPS_SSH_KNOWN_HOSTS` | Secret | Да | Вывод `ssh-keyscan -p <PORT> <HOST>` для строгой проверки ключа хоста (`StrictHostKeyChecking=yes`) |
| `VPS_DEPLOY_PATH` | Variable / Secret | Нет | Путь к каталогу деплоя на VPS (по умолчанию `/opt/project-ctf`) |
| `VPS_ENV_FILE` | Secret | Нет | Содержимое `.env` для автоматического создания на новом VPS, если файл еще отсутствует (существующий `.env` на сервере не перезаписывается) |

> **Безопасность:** на серверах, инициализированных по старой инструкции, немедленно замените `JWT_SECRET` (`openssl rand -base64 48`), `FLAG_PEPPER` (`openssl rand -base64 32`, обязательно отличается от `JWT_SECRET`) и `DB_PASSWORD` в `/opt/project-ctf/.env` (CD не перезаписывает существующий `.env`). Backend с профилем `prod` не стартует, если `JWT_SECRET` совпадает с публичным dev-значением или если `FLAG_PEPPER` не задан / совпадает с `JWT_SECRET`.

> **Важно:** перед первым автоматическим деплоем на VPS должен существовать файл `/opt/project-ctf/.env` с `JWT_SECRET` и `FLAG_PEPPER` (либо задан секрет `VPS_ENV_FILE`). Пока не заданы `VPS_HOST`, `VPS_USER`, `VPS_SSH_KNOWN_HOSTS` и хотя бы один из `VPS_SSH_KEY` / `VPS_PASSWORD`, автоматический запуск CD после CI мягко пропускается с предупреждением и не ломает статус сборки.

---

## 7. Базовый образ Arch Linux 32 (`arch-vm-data/`)

Браузерный терминал-пасхалка (`v86`) использует статические артефакты образа, которые **не хранятся в git** и **не пересобираются на VPS**. Собирайте их локально **один раз** (или повторно только если меняли `arch-vm/`):

```bash
./arch-vm/build-image.sh
```

Скрипт создаёт `./arch-vm-data/` (`arch.img` 1024 МБ, `vmlinuz`, компактный `initramfs.img`, `seabios.bin`, `vgabios.bin`, `manifest.json`). Настройки (`DISK_SIZE_MB`, `MEMORY_SIZE_MB`, `OUT_DIR`, `KERNEL_PKG`) и чек-лист локальной проверки (`docker compose up -d --build` → `Ctrl+K` → `arch`) описаны в [arch-vm/README.md](../arch-vm/README.md).

### Выгрузка на VPS (после первого CD с этой фичей)

Обычные деплои через CD **не** удаляют и не перезаписывают `/opt/project-ctf/arch-vm-data/` (CD только создаёт каталог `mkdir -p arch-vm-data`, обновляет `arch-wisp` и проверяет, что контейнер запущен). Заливать образ вручную нужно один раз — и затем только при обновлении самого `arch-vm/`:

```bash
ssh root@<VPS_IP> "df -h /opt/project-ctf && mkdir -p /opt/project-ctf/arch-vm-data"
scp arch-vm-data/arch.img arch-vm-data/vmlinuz arch-vm-data/initramfs.img arch-vm-data/seabios.bin arch-vm-data/vgabios.bin root@<VPS_IP>:/opt/project-ctf/arch-vm-data/
scp arch-vm-data/manifest.json root@<VPS_IP>:/opt/project-ctf/arch-vm-data/
```

`manifest.json` загружается последним, чтобы во время обновления никто не поймал новый манифест со старым/недозагруженным `arch.img`. Контейнер `frontend` монтирует `${ARCH_VM_DIR:-./arch-vm-data}` в `/usr/share/nginx/arch-vm:ro` и раздаёт файлы с поддержкой byte-range (`Accept-Ranges: bytes`). Перезапускать контейнеры после копирования новых файлов не требуется.

### Быстрая проверка на проде

```bash
docker compose ps                                # arch-wisp running (без портов на хост)
curl -I https://<ДОМЕН>/arch-vm/manifest.json    # 200 OK, Cache-Control: no-cache
curl -I https://<ДОМЕН>/ws/arch-wisp/            # 401 (без cookie)
```
