# Arch Linux в браузере (скрытая пасхалка через `Ctrl+K`)

Дата: 2026-12-29  
Статус: утверждено  
Размер задачи: крупный проект (фронтенд + новый сервис `arch-wisp` + Nginx/Docker/CD + генератор образа `arch-vm`; Java-бэкенд не меняется)

## Цель и зачем

Добавить на CTF-платформу скрытую пасхалку и интерактивную фичу: запуск полноценного Arch Linux прямо в браузере студента с помощью WebAssembly-эмуляции (`v86`). Вся нагрузка по исполнению ОС ложится на клиентский ПК, сервер не тратит CPU/ОЗУ на пользовательские ВМ. Пользователь видит красивую живую загрузку ядра и сервисов, попадает в полноценный Arch Linux с рабочим `pacman` и выходом в сеть, а состояние своей системы сохраняет локально на своей стороне (в браузере и/или в файле), чтобы продолжить работу при следующем заходе.

## Цели, не-цели и анти-цели

**Цели:**
- Скрытая точка входа в существующей командной палитре `Ctrl+K` / `⌘K` (`CommandPalette`): невидима при пустом запросе, отсутствует в боковом меню, появляется только при явном вводе триггеров (`arch`, `arch linux`, `archlinux`, `арч`, `арч линукс`, `arch btw`, `i use arch`). Доступна обеим ролям (`participant` и `admin`).
- Полноценный запуск Arch Linux 32 в браузере через `v86` (WebAssembly) в отдельном lazy-чанке, который не утяжеляет основной сайт.
- Красивая живая загрузка ядра Linux и системных сервисов в `xterm.js` (подключённом к `ttyS0`) с цветными логами и фирменным ASCII-приветствием Arch Linux после автологина.
- Рабочая сеть внутри ВМ (`pacman -S ...`, `curl`, `git`, HTTPS) через собственный лёгкий контейнер `arch-wisp`, закрытый проверкой сессии платформы и жёсткой защитой от SSRF.
- Сохранение состояния ВМ на стороне студента: сжатый (`gzip`) снапшот в **IndexedDB** браузера (с изоляцией по `userId`, чтобы студенты за общим ПК не перезатирали друг друга), плюс экспорт/импорт файла `.archstate` на диск и сброс к чистому образу.
- Воспроизводимый Docker-генератор базового образа (`arch-vm/build-image.sh`), при этом бинарные файлы образа хранятся вне git в отдельном каталоге/томе на сервере.

**Не-цели:**
- Изменения Java-бэкенда, новые эндпоинты Spring Boot или миграции БД.
- Серверное хранение пользовательских снапшотов ВМ (все пользовательские данные ВМ живут только на стороне клиента).
- Графическая среда рабочего стола (X11/Wayland/DE) — только консольный Arch Linux в терминале.
- Поддержка 64-битных бинарников (`x86_64`) внутри эмулятора (`v86` эмулирует 32-битный x86 / `archlinux32`).

**Анти-цели (что испортит фичу):**
- Превращение VPS в открытый прокси (анонимный доступ к `arch-wisp`) или возможность SSRF из ВМ во внутреннюю Docker-сеть (`postgres:5432`, `backend:8080`, `telegram`, `arch-wisp`, cloud metadata `169.254.169.254`, `localhost`) и рассылка спама (SMTP).
- Утяжеление основного фронтенд-бандла библиотеками `v86` и `@xterm/*` для пользователей, которые никогда не открывали `/arch`.
- Спойлер пасхалки при обычном поиске в `Ctrl+K` (в частности, при вводе коротких префиксов `а`, `ар`, `a`, `ar` или слова «архив» / «аналитика»).
- Хранение бинарного файла `arch.img` в git-репозитории или его пересылка в каждом CI/CD-деплое.
- Повреждение ФС или падение ВМ при попытке загрузить старый `.archstate` поверх обновлённого базового образа сервера.

## Ограничения

- **Ресурсы VPS** (`docs/deployment.md`, `docker-compose.prod.yml`): лимит памяти для контейнера `arch-wisp` — `64m`, базовый образ на диске VPS — порядка 300–768 МБ (хранится вне git и монтируется в Nginx в режиме read-only). В `docs/deployment.md` сохранено историческое описание старого VPS (1 ГБ ОЗУ / ~9 ГБ SSD), тогда как текущие лимиты в `docker-compose.prod.yml` суммарно ~5 ГБ ОЗУ — перед первичной выкладкой образа на VPS нужно проверить `df -h` (желательно ≥ 2 ГБ свободного места с запасом на обновление образа рядом со старым). Обновление `arch-vm-data` выполняется вручную (например, через `scp`), без включения бинарника в CD.
- **Строгий CSP** в `frontend/nginx.conf` и `frontend/40-enable-tls.sh` (`script-src 'self'`, `connect-src 'self'`): допускается только точечное расширение — `'wasm-unsafe-eval'` (не `'unsafe-eval'`) и WebSocket на свой origin (`ws:` / `wss:` в HTTP-конфиге и `wss:` в HTTPS-конфиге).
- **Аутентификация платформы**: сессия передаётся через `HttpOnly`-cookie `ctf_access_token` (`Path=/`, `SameSite=Lax`, см. `backend/src/main/java/com/arcx/ctfplatform/common/security/AuthCookieService.java`), проверка валидности выполняется через существующий `GET /api/users/me`.
- **Инфраструктура и тесты**: не ломать существующие тесты (`vitest`, `gradle test`) и текущий CD-пайплайн (`.github/workflows/cd.yml`).

## Подходы

1. **Свой мини-образ Arch Linux 32 на Nginx (`hda` raw `ext4` по HTTP `Range`) + свой лёгкий `arch-wisp` (выбран)**
   - **Как устроено:** Docker-скрипт один раз собирает компактный образ `arch.img` (`ext4`), ядро `vmlinuz`, `initramfs.img` и `manifest.json`. Nginx раздаёт их со своего домена с поддержкой HTTP `Range` (`gzip off`). Для сети в `docker-compose` добавляется контейнер `arch-wisp` (`@mercuryworkshop/wisp-js`, `mem_limit: 64m`), закрытый `auth_request` и SSRF-фильтром.
   - **Плюсы:** полноценный Arch с живыми логами загрузки и своим MOTD; работают `pacman`, `curl`, `git` и HTTPS; нет зависимости от сторонних серверов и CORS; надёжная работа `save_state()` вместе с изменёнными файлами на `ext4`.
   - **Минусы:** требуется ~300–768 МБ на диске VPS под образ (вне git) и ~40–64 МБ ОЗУ под сетевой релей.

2. **Свой мини-образ Arch Linux 32 + `fetch`-бэкенд и прокси Nginx только к зеркалу `mirror.archlinux32.org`**
   - **Как устроено:** тот же образ на Nginx, но без контейнера `arch-wisp`. ВМ использует HTTP `fetch`-бэкенд, а Nginx проксирует запросы к официальному зеркалу `archlinux32` с того же origin.
   - **Плюсы:** ноль новых контейнеров и ноль расхода ОЗУ на VPS; ВМ физически не может обращаться никуда, кроме репозитория пакетов.
   - **Минусы:** работает только HTTP `pacman` — произвольный интернет (`curl https://...`, `git clone`) недоступен.

3. **Внешний образ (`copy.sh`) + публичный `wisp`-релей**
   - **Как устроено:** правки только на фронтенде и в CSP. Образ диска и сетевой релей берутся с чужих публичных серверов.
   - **Плюсы:** 0 МБ на диске и ОЗУ VPS.
   - **Минусы:** хрупко (зависимость от аптайма, лимитов и CORS сторонних сервисов), нельзя кастомизировать загрузку/MOTD, а в старых готовых образах часто протухшие ключи `pacman`.

*(Вариант `CheerpX`/WebVM был отброшен сразу: self-hosting платный, а сеть требует авторизации через Tailscale.)*

Выбран **подход 1**: он даёт полноценный Arch Linux с работающей сетью, красивой загрузкой и полной автономностью платформы при умеренных требованиях к ресурсам VPS.

## Согласованный дизайн

### 1. Скрытый триггер в `Ctrl+K` (`frontend/src/features/command-palette/`)

- В `model/commandPaletteTypes.ts` добавить новую категорию `"easter"` (с подписью, например, `"Терминал"` или `"Секрет"`), при этом `"easter"` **не** включается в `DEFAULT_EMPTY_QUERY_CATEGORIES` (при пустом поиске группа не показывается).
- На `CommandItem` опционально добавить флаг `hiddenUntilTrigger?: boolean` (или реализовать строгую фильтрацию непосредственно для `category === "easter"`).
- В `lib/filterItems.ts` для скрытой команды Arch Linux применяется строгий матчинг по нормализованному запросу (`trim`, `toLowerCase`, схлопывание пробелов, `ё -> е`):
  - **Разрешённые триггеры:** `arch`, `arch linux`, `archlinux`, `арч`, `арч линукс`, `i use arch`, `arch btw` (а также их префиксы не короче целого триггер-слова — минимум 4 символа для латиницы `arch` и 3 символа для кириллицы `арч`, при этом `арч` проверяется как целое слово или перед пробелом).
  - **Гарантия от спойлеров:** запросы `а`, `ар`, `арх`, `архив`, `аналитика`, `a`, `ar`, `arc` **не** должны показывать команду Arch Linux.
- Отображение результата в `ui/CommandPalette.tsx`: иконка `Terminal` из `lucide-react`, заголовок `Запустить Arch Linux`, подпись `Полноценный Arch Linux в браузере`, переход на `/arch`.
- В `frontend/src/widgets/AppLayout/AppLayout.tsx`: скрытый элемент добавляется в список `pages`, передаваемый в `CommandPalette`, для обеих ролей (`admin` и `participant`), но **не** добавляется в `adminGroups` / `participantGroups` (отсутствует в боковом меню).

### 2. Фронтенд-страница `/arch` (`frontend/src/features/arch-vm/`, `frontend/src/pages/ArchVmPage.tsx`)

- **Маршрут и изоляция:**
  - В `frontend/src/app/router.tsx` добавить маршрут `/arch`, защищённый `<RoleGuard allowedRoles={["admin", "participant"]}>`.
  - Маршрут рендерится **вне** `AppLayout` (полноэкранный режим, глобальный перехватчик `Ctrl+K` палитры не мешает работе в терминале).
  - Страница подключается через `React.lazy` + `Suspense`.
- **Сборка и ассеты:**
  - В `frontend/vite.config.ts` вынести `v86` и `@xterm/*` в отдельный `manualChunks` (`arch-vm-vendor`), чтобы они не попадали в основной бандл.
  - В `server.proxy` Vite добавить dev-прокси для `/ws/arch-wisp` (`ws: true`) и `/arch-vm` для локальной разработки.
  - Рантайм-файлы эмулятора (`v86.wasm`, `seabios.bin`, `vgabios.bin`) раздаются со своего origin по пути `/arch-vm-runtime/`.
- **Поток инициализации `ArchVmPage`:**
  1. Запрос `GET /arch-vm/manifest.json` (`cache: "no-store"`). Контракт манифеста:
     ```json
     {
       "imageVersion": "2026-12-29-1",
       "builtAt": "2026-12-29T12:00:00Z",
       "diskSizeBytes": 805306368,
       "memorySizeMb": 512,
       "kernelUrl": "/arch-vm/vmlinuz",
       "initrdUrl": "/arch-vm/initramfs.img",
       "diskUrl": "/arch-vm/arch.img",
       "cmdline": "root=/dev/sda1 rw console=ttyS0,115200 net.ifnames=0"
     }
     ```
     Если манифест вернул `404` или недоступен — отобразить понятный экран «Образ Arch Linux не установлен на сервере» с кнопкой возврата на дашборд.
  2. Вызов `authApi.getCurrentUser()` до открытия WebSocket-соединения `wisp`: это гарантирует свежую `HttpOnly`-cookie `ctf_access_token` (с автоматическим silent-refresh через существующий API-клиент, если 30-минутный access-токен успел истечь).
  3. Проверка сохранённого снапшота в IndexedDB (`ctf-arch-vm`, object store `snapshots`, ключ `userId`):
     - если снапшот найден и `snapshot.imageVersion === manifest.imageVersion`: показать стартовый оверлей с кнопками **«Продолжить сохранённую сессию»** (с датой и размером снапшота) и **«Запустить чистый образ»**;
     - если снапшот найден, но `imageVersion` отличается: показать предупреждение о несовместимости версии с кнопками **«Скачать старый `.archstate`»** и **«Запустить чистый образ»**;
     - если снапшота нет: сразу начать загрузку Arch Linux.
  4. Инициализация `v86`:
     - `memory_size: manifest.memorySizeMb * 1024 * 1024` (по умолчанию 512 МБ);
     - `hda: { url: manifest.diskUrl, async: true, size: manifest.diskSizeBytes }`;
     - `bzimage: { url: manifest.kernelUrl }`, `initrd: { url: manifest.initrdUrl }`, `cmdline: manifest.cmdline`;
     - `net_device: { type: "virtio", relay_url: resolveWispUrl() }` (`wisps://<host>/ws/arch-wisp/` на HTTPS, `wisp://<host>/ws/arch-wisp/` на HTTP — `v86` использует схему `wisp://` / `wisps://`, а не `ws://` / `wss://`);
     - подключение `serial0-output-byte` и `serial0_send` к `xterm.js` (`@xterm/xterm` + `@xterm/addon-fit`).
     - при ручном переподключении WebSocket-сети (после обрыва или истечения 30-минутной access-cookie) повторно вызывать `authApi.getCurrentUser()` до открытия нового соединения к `/ws/arch-wisp/`.
  5. Жизненный цикл и очистка:
     - подписка на `beforeunload`, если ВМ запущена и есть несохранённые изменения;
     - при размонтировании страницы — корректные `emulator.destroy()` и `terminal.dispose()`.
- **Верхний тулбар над терминалом:**
  - Заголовок `Arch Linux (v86)`, индикатор состояния ВМ (`Загрузка` / `Работает` / `Сохранение...` / `Ошибка`) и индикатор сети (`Сеть: Wisp` / `Офлайн` + кнопка переподключения).
  - Кнопки действий:
    - **Сохранить** (в IndexedDB): `emulator.save_state()` → сжатие `gzip` через `CompressionStream("gzip")` (с fallback на сырой `Uint8Array`, если браузер не поддерживает API) → запись в IndexedDB с полями `{ userId, imageVersion, savedAt, compressed, byteLength, payload }`. При `QuotaExceededError` показать понятное сообщение и предложить скачать `.archstate`.
    - **Скачать `.archstate`**: бинарный контейнер формата:
      - 8 байт магического заголовка `ARCHVM01` (ASCII);
      - 4 байта uint32 (big-endian) — длина JSON-метаданных;
      - UTF-8 JSON `{ version: 1, imageVersion, savedAt, compressed }`;
      - сжатый (или сырой при `compressed: false`) бинарный payload `v86` state.
      Имя файла: `arch-ctf-YYYY-MM-DD.archstate`.
    - **Загрузить `.archstate`**: проверка магического заголовка, длины метаданных, версии формата и совпадения `imageVersion`; далее `emulator.stop()` → распаковка (если `compressed: true`) → `emulator.restore_state()` → `emulator.run()`, с предложением сохранить восстановленное состояние в IndexedDB.
    - **Сбросить**: модалка подтверждения → удаление снапшота текущего `userId` из IndexedDB → перезапуск ВМ с чистого образа.
    - **Выйти**: возврат на `/admin/dashboard` или `/participant/dashboard` (с подтверждением, если есть несохранённые изменения).

### 3. Сетевой релей `arch-wisp/`

- Самостоятельный Node.js-сервис в каталоге `arch-wisp/` (по аналогии с `telegram/`): базовый образ `node:24-alpine`, зависимость `@mercuryworkshop/wisp-js` (`@mercuryworkshop/wisp-js/server`; старый пакет `@mercuryworkshop/wisp-server-node` помечен deprecated).
- Слушает только внутри Docker-сети (`0.0.0.0:8085`, без публикации `ports:` на хост).
- Ограничения безопасности контейнера: `init: true`, `read_only: true`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, `mem_limit: ${ARCH_WISP_MEM_LIMIT:-64m}`, запуск от непривилегированного пользователя (`USER node`).
- **SSRF-защита (`arch-wisp/ssrf-guard.mjs`):**
  - Валидация hostname и каждого IP-адреса **после DNS-резолва** с передачей проверенного IP/lookup-хука в TCP/UDP-сокет для защиты от DNS rebinding.
  - Блокируемые IPv4-диапазоны: `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `224.0.0.0/4`, `240.0.0.0/4`.
  - Блокируемые IPv6-диапазоны: `::/128`, `::1/128`, `fc00::/7`, `fe80::/10`, `ff00::/8`; IPv4-mapped адреса `::ffff:*` разбираются и проверяются по правилам IPv4.
  - Блокируемые имена хостов: одноуровневые имена без точки (`localhost`, `postgres`, `backend`, `frontend`, `telegram`, `arch-wisp` и любые другие), а также суффиксы `.local`, `.internal`, `.localhost`.
  - Блокируемые порты: по умолчанию `25` (SMTP); дополнительно настраивается через env `WISP_BLOCKED_PORTS` (например, `25,465,587`).
- **Лимиты и healthcheck:**
  - `WISP_MAX_STREAMS_PER_CONN=32` (максимум одновременных потоков на одно WebSocket-соединение);
  - `WISP_MAX_CONNECTIONS=64` (максимум одновременных WebSocket-соединений);
  - `GET /healthz` → `200 ok` (используется для Docker `healthcheck`).
- **Тесты:** unit-тесты `arch-wisp/ssrf-guard.test.mjs` через встроенный `node --test`.

### 4. Nginx, CSP, Docker Compose и CD

- **`frontend/nginx.conf` и `frontend/40-enable-tls.sh`:**
  - Обе конфигурации обновляются зеркально (с учётом различия `ws: wss:` в HTTP-конфиге и `wss:` в HTTPS-конфиге).
  - На уровне `http` объявить новую зону лимита подключений: `limit_conn_zone $binary_remote_addr zone=arch_wisp_perip:1m;`.
  - Добавить upstream `arch_wisp { server arch-wisp:8085; }` (либо `resolver 127.0.0.11 valid=30s;` + переменная в `proxy_pass`, чтобы Nginx не падал на старте при задержке запуска `arch-wisp`).
  - Точечно обновить заголовок `Content-Security-Policy`:
    - `script-src 'self' 'wasm-unsafe-eval'`;
    - `connect-src 'self' ws: wss:` в `frontend/nginx.conf` и `connect-src 'self' wss:` в `frontend/40-enable-tls.sh`;
    - `worker-src 'self' blob:` (добавить, если понадобится для `v86`).
  - Внутренний location проверки авторизации:
    ```nginx
    location = /_arch_auth {
        internal;
        proxy_pass http://ctf_backend/api/users/me;
        proxy_pass_request_body off;
        proxy_set_header Content-Length "";
        proxy_set_header Cookie $http_cookie;
    }
    ```
  - WebSocket-прокси к `arch-wisp`:
    ```nginx
    location /ws/arch-wisp/ {
        auth_request /_arch_auth;
        limit_conn arch_wisp_perip 40;
        limit_conn_status 429;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_pass http://arch_wisp/wisp/;
    }
    ```
    Лимит `arch_wisp_perip 40` (вместо жёсткого `4`) выбран с учётом того, что студенты в аудитории могут работать за одним NAT-IP (в существующем конфиге для API/SSE задано `perip 200`), при этом общий лимит `WISP_MAX_CONNECTIONS=64` на контейнере ограничивает нагрузку на `arch-wisp`.
  - Раздача статического образа ВМ (без `auth_request`, так как образ обезличенный, а проверка сессии на каждый HTTP `Range`-чанк перегружала бы Tomcat/HikariCP):
    ```nginx
    location ^~ /arch-vm/ {
        alias /usr/share/nginx/arch-vm/;
        gzip off;
        add_header Accept-Ranges bytes always;
        add_header Cache-Control "public, max-age=86400" always;
        add_header X-Content-Type-Options "nosniff" always;
    }
    location = /arch-vm/manifest.json {
        alias /usr/share/nginx/arch-vm/manifest.json;
        add_header Cache-Control "no-cache" always;
        add_header X-Content-Type-Options "nosniff" always;
    }
    ```
    Отключение `gzip` для бинарных файлов образа обязательно для корректной работы HTTP `Range`-запросов `v86`; при добавлении `add_header` внутри `location` Nginx не наследует заголовки уровня `server`, поэтому нужные security-заголовки дублируются (включая `Strict-Transport-Security` в `40-enable-tls.sh`). При необходимости можно дополнительно задать `limit_rate` для защиты от выкачивания образа на максимальной скорости канала.
- **`docker-compose.yml` и `docker-compose.prod.yml`:**
  - Добавить сервис `arch-wisp` (сборка `./arch-wisp`, лимит `64m`, `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, `init: true`).
  - В сервис `frontend` добавить volume `${ARCH_VM_DIR:-./arch-vm-data}:/usr/share/nginx/arch-vm:ro` и зависимость от `arch-wisp`.
- **`.github/workflows/cd.yml`:**
  - Добавить упаковку `arch-wisp/` в `/tmp/ctf-deploy/arch-wisp/` (по аналогии с `telegram/`).
  - На VPS выполнять `mkdir -p arch-vm-data` **без** очистки содержимого `arch-vm-data` при деплое.
  - После `docker compose up -d --build` проверять, что контейнер `arch-wisp` находится в статусе `running`.
- **`.gitignore`:**
  - Добавить `arch-vm-data/`, чтобы бинарные образы не попали в репозиторий.

### 5. Генератор базового образа Arch Linux 32 (`arch-vm/`)

- Структура каталога: `arch-vm/Dockerfile`, `arch-vm/build-image.sh`, `arch-vm/rootfs-overlay/`, `arch-vm/README.md`.
- Сборка выполняется в Docker на базе `archlinux:latest` с `pacman` (`Architecture = i686`) и зеркалами `mirror.archlinux32.org` (работает нативно на `x86_64` Linux-хосте разработчика).
- Размер диска `arch.img`: переменная `DISK_SIZE_MB`, по умолчанию `768` МБ (базовая система ~280–350 МБ + ~400 МБ свободного места для `pacman -S ...`).
- Базовый состав пакетов: `base`, `pacman`, `archlinux32-keyring`, `linux` или `linux-lts`, `dhcpcd`, `iproute2`, `curl`, `ca-certificates`, `nano`, `vim`, `bash`, `procps-ng`, `which`.
- Настройка образа (`rootfs-overlay/`):
  - автоподнятие сетевого интерфейса `eth0` через `dhcpcd`;
  - автологин на `ttyS0` (115200 baud) без гашения экрана;
  - цветной `/etc/motd` с ASCII-логотипом Arch Linux и краткой подсказкой (например, как установить пакеты через `pacman` и сохранить сессию).
- Выходные артефакты в `arch-vm-data/`: `arch.img`, `vmlinuz`, `initramfs.img`, `manifest.json`.

## Принятые решения по умолчанию (для проверки)

- **Консоль:** `xterm.js`, подключённый к serial-порту `ttyS0`, вместо VGA-canvas 80×25 (чёткий шрифт, копипаст, ресайз на весь экран и живые логи загрузки).
- **Формат диска:** raw `ext4` (`arch.img`) с ленивой загрузкой по HTTP `Range` вместо 9p-файловой системы (корректные права доступа/симлинки для `pacman` и надёжное сохранение всех изменённых файлов в `save_state()`).
- **Изоляция сохранений:** IndexedDB с ключом по `userId` (чтобы пользователи за одним общим ПК не перезатирали сессии друг друга).
- **Формат экспорта:** бинарный контейнер `.archstate` с заголовком `ARCHVM01` и проверкой `imageVersion`.
- **Сетевая политика:** разрешён публичный интернет (TCP/UDP) для `pacman`, `curl`, `git`, HTTPS; заблокированы порт `25` (SMTP) и все приватные/служебные/Docker-адреса.
- **Доступность пасхалки:** открывается через `Ctrl+K` и для `admin`, и для `participant`.
- **Раздача образа `/arch-vm/`:** без `auth_request` (образ обезличенный, а авторизация на каждый HTTP `Range`-чанк нагружала бы бэкенд); закрывается только сетевой шлюз `/ws/arch-wisp/`.
- **Лимит подключений к `arch-wisp`:** `limit_conn arch_wisp_perip 40` (с расчётом на работу группы студентов за одним NAT-IP аудитории) и глобальный `WISP_MAX_CONNECTIONS=64`.
- **Выкладка образа на VPS:** вручную (`scp`) в `arch-vm-data/`, без включения бинарного образа в CD.

## Что остаётся на усмотрение исполнителя

- Точная визуальная вёрстка тулбара и палитра терминала в рамках CSS-переменных текущей темы платформы.
- Выбор конкретного init-механизма внутри образа (`systemd` vs упрощённый `openrc`/init-скрипт, если `systemd` в `v86` грузится слишком медленно; целевой ориентир — холодный старт до shell не дольше ~20–30 секунд с наглядными `[ OK ]`-строками загрузки).
- Выбор между установкой `v86` из npm или vendored `libv86.js` + `v86.wasm` (в зависимости от того, какой вариант стабильнее экспортирует `wisp`-бэкенд и TypeScript-типы).
- Реализация синхронизации размера окна терминала (`stty rows/cols`) после `fitAddon.fit()`.
