# CTF Platform Frontend

Клиентское SPA-приложение платформы **project-CTF**, построенное по методологии **Feature-Sliced Design (FSD)**.

## Стек

- **React 18.3**, **TypeScript 5.6**, **Vite 5.4**
- **React Router DOM 6**, **Zustand 5**
- **Tailwind CSS 3.4**, CSS Modules / CSS Variables, **Radix UI**, **Lucide React**
- **React Markdown** (`remark-gfm`, `remark-breaks`, `rehype-highlight`)
- **xterm.js** + **v86** (опциональный браузерный терминал Arch Linux 32)
- **Three.js** (визуальные эффекты)
- **Vitest 3** + **React Testing Library**

## Команды

```bash
cd frontend
npm ci
npm run dev      # запускает predev (sync-v86-assets.mjs) и Vite dev-сервер
npm test         # прогон unit/component тестов через Vitest
npm run build    # проверка типов (tsc -b) и production-сборка в dist/
npm run preview  # локальный предпросмотр собранного dist/
```

## Структура (`src/`)

```text
src/
├── app/         # Инициализация, маршрутизация (router.tsx), глобальные стили и темы
├── pages/       # Страницы (/admin/*, /participant/*, /arch, /login, /register)
├── widgets/     # Композиционные блоки разметки (AppLayout)
├── features/    # Бизнес-фичи (auth, academic, analytics, arch-vm, attendance, audit,
│                # challenges, command-palette, ctf, gradebook, labs, materials,
│                # messaging, notifications, promo, schedule, students, tests, theme,
│                # wrapped и опциональные игровые модули)
├── entities/    # Бизнес-сущности и их состояние
└── shared/      # Переиспользуемый UI-kit, API-клиент с auto-refresh, типы и утилиты
```

## Основные разделы

- **Администрирование (`/admin/*`):** дашборд, студенты, группы, потоки, соревнования, задачи, тесты, ведомость и лабы, посещаемость/расписание, материалы, аналитика, шкалы оценок, промокоды, сообщения, аудит, Wrapped, AI-поддержка, игровые настройки.
- **Участник (`/participant/*`):** дашборд, профиль, соревнования, CTF-задачи, прохождение тестов, рейтинг и лабы, материалы, расписание, промокоды, сообщения, уведомления, поддержка, Wrapped.
- **Опциональный терминал (`/arch`):** браузерная ВМ Arch Linux 32 (`v86`), вызывается через `Ctrl+K` → `arch`. Требует собранных артефактов в `arch-vm-data/` (см. [arch-vm/README.md](../arch-vm/README.md)).

## Production-образы и Nginx

В production статика `dist/` обслуживается контейнером `nginx:1.30-alpine` ([Dockerfile.runtime](Dockerfile.runtime)):
- Проксирует `/api/*` и SSE-потоки на `backend:8080`.
- Автоматически включает HTTPS на `:443` при наличии сертификатов в `/etc/nginx/certs` ([40-enable-tls.sh](40-enable-tls.sh)).
- Проверяет сессию через `auth_request /_arch_auth` для `/ws/arch-wisp/` и `/arch-wisp/dns-query`.
- Раздаёт `/arch-vm/*` с поддержкой byte-range (`Accept-Ranges: bytes`).
