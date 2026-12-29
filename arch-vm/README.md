# Arch Linux 32 (`v86`) Base Image Builder

Этот каталог содержит сборщик базового образа **Arch Linux 32 (`i686`)** для браузерного терминала-пасхалки на базе `v86`.

Сборка выполняется в непривилегированном Docker-контейнере (`mke2fs -t ext4 -d`, без `--privileged` и без loop-устройств).

## Требования

- Docker (с доступом в интернет)
- Около 2–3 ГБ свободного места на диске для временных файлов сборки и итогового `arch.img`

## Сборка образа

Из корня репозитория:

```bash
./arch-vm/build-image.sh
```

По умолчанию артефакты записываются в `./arch-vm-data/` (каталог добавлен в `.gitignore`):

| Файл | Назначение |
| :--- | :--- |
| `arch.img` | Образ корневой ФС `ext4` (по умолчанию `768` МБ) |
| `vmlinuz` | Ядро Arch Linux 32 (`linux-lts`, либо fallback на `linux`) |
| `initramfs.img` | `initramfs` без `autodetect` (с драйверами IDE/virtio/`ext4` для `v86`) |
| `seabios.bin` | SeaBIOS ROM (загружается из `copy/v86@d7a5364`, с fallback на пакет `seabios`) |
| `vgabios.bin` | VGA BIOS ROM (загружается из `copy/v86@d7a5364`, с fallback на пакет `seabios`) |
| `manifest.json` | Манифест совместимости и URL-ов для фронтенда (`ArchVmManifest`) |

### Переменные окружения

| Переменная | По умолчанию | Описание |
| :--- | :--- | :--- |
| `OUT_DIR` | `./arch-vm-data` | Каталог вывода артефактов |
| `DISK_SIZE_MB` | `768` | Размер `arch.img` в МиБ |
| `MEMORY_SIZE_MB` | `256` | Объём ОЗУ виртуальной машины в МиБ (`manifest.json`) |
| `KERNEL_PKG` | `linux-lts` | Пакет ядра Arch Linux 32 (`linux-lts` или `linux`) |
| `BUILDER_IMAGE` | `ctf-arch-vm-builder` | Имя Docker-образа сборщика |

Пример кастомной сборки:

```bash
DISK_SIZE_MB=1024 MEMORY_SIZE_MB=256 OUT_DIR=./arch-vm-data ./arch-vm/build-image.sh
```

## Деплой на VPS

Локально `docker-compose.yml` и `docker-compose.prod.yml` монтируют `${ARCH_VM_DIR:-./arch-vm-data}` в `/usr/share/nginx/arch-vm:ro`.

Чтобы выгрузить собранный образ на сервер:

```bash
ssh root@<VPS_IP> "mkdir -p /opt/project-ctf/arch-vm-data"
scp -r arch-vm-data/* root@<VPS_IP>:/opt/project-ctf/arch-vm-data/
```

После выгрузки nginx сразу начнёт раздавать `/arch-vm/*` (с `Accept-Ranges: bytes` и `Cache-Control: no-cache` для `manifest.json`); пересобирать контейнеры приложения не требуется.

> **Примечание:** поле `imageVersion` в `manifest.json` включает дату и хеш артефактов. При обновлении базового образа старые сохранённые снимки в IndexedDB браузера будут помечены как несовместимые с новой версией образа.
