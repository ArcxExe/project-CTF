# Arch Wisp Relay (`arch-wisp/`)

Лёгкий сервис на **Node.js 24**, обеспечивающий сетевой доступ для опциональной браузерной виртуальной машины **Arch Linux 32 (`v86`)** по протоколу **Wisp** поверх WebSocket и **DNS-over-HTTPS (DoH)**.

## Эндпоинты

- `WS /wisp/` — мультиплексирование TCP/UDP потоков из гостевой ВМ (точное совпадение URL без query-строки).
- `POST /dns-query` — DoH-прокси (`application/dns-message`, до 4 КБ) для разрешения доменных имён внутри ВМ.
- `GET /healthz` — проверка живости сервиса (`200 ok`).

## Безопасность

- В Compose сервис **не публикует порты на хост** и работает в `read_only` контейнере с `cap_drop: [ALL]` и `no-new-privileges:true`.
- Доступ через Nginx (`/ws/arch-wisp/` и `/arch-wisp/dns-query`) открыт только авторизованным пользователям (`auth_request /_arch_auth` → `backend /api/users/me`).
- Модуль [ssrf-guard.mjs](ssrf-guard.mjs) блокирует:
  - приватные, loopback, link-local, multicast, ULA, NAT64 и иные служебные IPv4/IPv6 CIDR-диапазоны;
  - однометочные имена хостов и суффиксы `.local`, `.internal`, `.localhost`;
  - запрещённые порты (по умолчанию SMTP `25`).
- Для заблокированных доменных запросов на `/dns-query` возвращается ответ DNS `REFUSED` (`RCODE=5`).

## Переменные окружения

| Переменная | По умолчанию | Описание |
| :--- | :--- | :--- |
| `PORT` | `8085` | Порт HTTP/WebSocket сервера внутри контейнера |
| `HOST` | `0.0.0.0` | Адрес привязки |
| `WISP_MAX_CONNECTIONS` | `64` | Максимум одновременных WebSocket-подключений |
| `WISP_MAX_STREAMS_PER_CONN` | `32` | Лимит потоков на одно подключение |
| `WISP_BLOCKED_PORTS` | `25` | Список заблокированных портов через запятую |
| `WISP_DNS_SERVERS` | `1.1.1.1,8.8.8.8` | Upstream DNS-серверы для `/dns-query` |

## Проверка и запуск

```bash
cd arch-wisp
npm ci --ignore-scripts
npm test
npm start
```

Сборка Docker-образа:

```bash
docker build -t ctf-arch-wisp arch-wisp
```

Сборка образа ВМ описана в [arch-vm/README.md](../arch-vm/README.md).
