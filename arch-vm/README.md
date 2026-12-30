# Arch Linux 32 (`v86`) Base Image Builder

Этот каталог содержит сборщик базового образа **Arch Linux 32 (`i686`)** для браузерного терминала-пасхалки на базе `v86`.

Сборка выполняется в непривилегированном Docker-контейнере (`mke2fs -t ext4 -d`, без `--privileged` и без loop-устройств).

## Требования

- Docker (с доступом в интернет)
- Около 5–6 ГБ свободного места на диске для временных файлов сборки и итогового sparse-образа `arch.img` (4 ГБ)

## Сборка образа

Из корня репозитория:

```bash
./arch-vm/build-image.sh
```

По умолчанию артефакты записываются в `./arch-vm-data/` (каталог добавлен в `.gitignore`):

| Файл | Назначение |
| :--- | :--- |
| `arch.img` | Образ корневой ФС `ext4` (по умолчанию `4096` МБ, sparse) |
| `vmlinuz` | Ядро Arch Linux 32 (`linux-lts`, либо fallback на `linux`) |
| `initramfs.img` | Компактный `initramfs` (~850 КБ) на базе `i686` `busybox` и распакованных модулей `ext4`/`ata_piix`/`virtio_*`/`ne2k-pci` |
| `seabios.bin` | SeaBIOS ROM (загружается из `copy/v86@d7a5364`, с fallback на пакет `seabios`) |
| `vgabios.bin` | VGA BIOS ROM (загружается из `copy/v86@d7a5364`, с fallback на пакет `seabios`) |
| `manifest.json` | Манифест совместимости и URL-ов для фронтенда (`ArchVmManifest`) |

### Переменные окружения

| Переменная | По умолчанию | Описание |
| :--- | :--- | :--- |
| `OUT_DIR` | `./arch-vm-data` | Каталог вывода артефактов |
| `DISK_SIZE_MB` | `4096` | Размер `arch.img` в МиБ |
| `MEMORY_SIZE_MB` | `256` | Объём ОЗУ виртуальной машины в МиБ (`manifest.json`) |
| `KERNEL_PKG` | `linux-lts` | Пакет ядра Arch Linux 32 (`linux-lts` или `linux`) |
| `BUILDER_IMAGE` | `ctf-arch-vm-builder` | Имя Docker-образа сборщика |

Кеш скачанных пакетов хранится в именованном Docker volume `ctf-arch-vm-pkgcache`, поэтому повторные сборки проходят значительно быстрее.

Пример кастомной сборки:

```bash
DISK_SIZE_MB=6144 MEMORY_SIZE_MB=256 OUT_DIR=./arch-vm-data ./arch-vm/build-image.sh
```

## Локальный запуск и проверка

1. Соберите образ (`./arch-vm/build-image.sh`) — каталог `./arch-vm-data/` появится в корне репозитория.
2. Поднимите стек:
   ```bash
   docker compose up -d --build
   ```
3. Откройте `http://localhost:3000/`, войдите под студентом или админом и нажмите **`Ctrl+K`** (`⌘K`):
   - На пустом поле и на запросах `а`, `ар`, `арх`, `архив`, `аналитика`, `a`, `ar`, `arc` пункта Arch Linux **не** должно быть.
   - На `arch`, `arch linux`, `archlinux` или `арч` появится **«Запустить Arch Linux»** (переход на `/arch`).
4. На `/arch` проверьте:
   - загрузку логов ядра, появление ASCII-приветствия Arch Linux и бейдж **«Сеть: Wisp»**;
   - `uname -a`, `ip addr` (`eth0`), `pacman -Sy && pacman -S cowsay` → `cowsay hi`;
   - **Сохранить** → перезагрузка страницы → **«Продолжить сохранённую сессию»**;
   - **Скачать `.archstate`** → **Сбросить** → **Загрузить `.archstate`**;
   - отсутствие ошибок CSP в консоли браузера;
   - блокировку SSRF из ВМ: `curl http://backend:8080/actuator/health` и `curl http://127.0.0.1` должны отклоняться.

## Деплой на VPS

Локально `docker-compose.yml` и `docker-compose.prod.yml` монтируют `${ARCH_VM_DIR:-./arch-vm-data}` в `/usr/share/nginx/arch-vm:ro`.

Выгрузка выполняется **один раз** (и повторно только если вы сами меняли что-то в `arch-vm/`). Обычные деплои через CD не удаляют и не перезаписывают `/opt/project-ctf/arch-vm-data/`.

```bash
ssh root@<VPS_IP> "df -h /opt/project-ctf && mkdir -p /opt/project-ctf/arch-vm-data" && \
tar -Sczf - -C arch-vm-data arch.img vmlinuz initramfs.img seabios.bin vgabios.bin \
  | ssh root@<VPS_IP> "tar -Sxzf - -C /opt/project-ctf/arch-vm-data" && \
scp arch-vm-data/manifest.json root@<VPS_IP>:/opt/project-ctf/arch-vm-data/
```

`tar -S` (`--sparse`) со сжатием gzip передаёт пустые блоки разреженного `arch.img` без копирования ~3 ГБ нулей и сохраняет его компактный размер на диске VPS (и не требует `rsync` на сервере). `manifest.json` загружается последним, только после успешной распаковки, чтобы во время обновления никто не получил новый манифест со старым/недозагруженным `arch.img`. После выгрузки nginx сразу начнёт раздавать `/arch-vm/*` (с `Accept-Ranges: bytes` и `Cache-Control: no-cache` для `manifest.json`); пересобирать контейнеры приложения не требуется.

Проверка на проде:

```bash
docker compose ps                                # arch-wisp должен быть running (без ports на хост)
curl -I https://<ДОМЕН>/arch-vm/manifest.json    # 200 OK, Cache-Control: no-cache
curl -I https://<ДОМЕН>/ws/arch-wisp/            # 401 (без cookie)
```

> **Примечание:** поле `imageVersion` в `manifest.json` включает дату и хеш артефактов. При обновлении базового образа старые сохранённые снимки в IndexedDB браузера будут помечены как несовместимые с новой версией образа.
