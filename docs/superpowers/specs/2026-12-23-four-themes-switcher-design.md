# 4 темы оформления и капсульный переключатель

## Цель
Добавить 2 более естественных тёмных фона (`graphite` и `warm`), сохранив текущую тёмную (`dark`) и светлую (`light`) темы, и заменить одиночную кнопку переключения на капсульный 4-позиционный переключатель по макету пользователя (с выровненными по центру иконками).

## Что входит
- 4 темы (порядок в переключателе слева направо):
  1. `warm` — **Тёплый уголь** (`Flame`): `--bg: #141413`, `--bg-elevated: #1c1b1a`, `--bg-muted: #252422`, `--surface-hover: #2e2d29`, `--input-bg: #111110`, `--border: #302f2c`, `--input-border: #3d3b37`, `--text: #eceae6`, `--text-secondary: #a19e97`, `--primary: #60a5fa`, `--primary-foreground: #111110`.
  2. `graphite` — **Графит** (`Diamond`): `--bg: #0e0f11`, `--bg-elevated: #18191c`, `--bg-muted: #202227`, `--surface-hover: #272a30`, `--input-bg: #121316`, `--border: #2a2d35`, `--input-border: #363a44`, `--text: #f0f1f4`, `--text-secondary: #9a9fa9`, `--primary: #5b9df9`, `--primary-foreground: #0b1220`.
  3. `dark` — **Ночная (старая)** (`Moon`): текущая палитра `#0b1120` без изменений, плюс `color-scheme: dark`.
  4. `light` — **Светлая** (`Sun`): текущая палитра без изменений.
- Не входит: переработка светлой и старой тёмной палитр, изменение `danger`-кнопок и прочих акцентов вне нужных для `graphite`/`warm`.
- Анти-цель: сдвинутые от центра иконки, мигание светлой темы при загрузке страницы, сломанные `dark:*` классы в новых тёмных темах.

## Рассмотренные подходы
- **Выпадающий список (dropdown)** — компактнее на мобилке, но требует 2 кликов и не соответствует макету пользователя.
- **Капсула из 4 иконок (выбрано)** — переключение в 1 клик, точное совпадение с макетами для сайдбара и экрана входа. На узкой мобильной шапке (360px) остаётся компактная кнопка циклического переключения, а полная капсула добавляется в выдвижное меню.

## Решения реализации
- `frontend/src/features/theme/model/themeStore.ts`: `Theme = "light" | "dark" | "graphite" | "warm"`, добавить `setTheme(theme)`, сохранить `toggleTheme()` и ключ `localStorage` `ctf_theme`.
- `frontend/src/features/theme/ui/ThemeToggle.tsx`: `variant="full" | "compact" | "cycle"` (сохраняя `compact` для обратной совместимости), `role="radiogroup"` / `role="radio"` / `aria-checked`, `grid-cols-4` и `inline-flex items-center justify-center` для строгой центровки иконок.
- `frontend/src/widgets/AppLayout/AppLayout.tsx`: общий для админа и студента — полная капсула в сайдбаре и в мобильном drawer, `cycle` в мобильной шапке.
- `frontend/src/pages/LoginPage.tsx` и `frontend/src/pages/ParticipantPages.tsx` (регистрация): компактная капсула справа от логотипа `CTF Platform`.
- `frontend/tailwind.config.ts`: `darkMode: ["selector", ':is([data-theme="dark"], [data-theme="graphite"], [data-theme="warm"])']`.
- `frontend/src/app/styles/variables.css`: `color-scheme: dark` для всех трёх тёмных тем, новые блоки `[data-theme="graphite"]` и `[data-theme="warm"]`.
- `frontend/src/shared/ui/MarkdownContent/MarkdownContent.css` и `frontend/src/pages/attendance.css`: согласованные цвета кода, бейджа `excused` и тени sticky-колонки для `graphite` и `warm`.
- `frontend/src/main.tsx`: синхронный вызов `useThemeStore.getState().syncTheme()` до `ReactDOM.createRoot(...).render(...)` (вместо inline-скрипта в `index.html`, который заблокирован CSP `script-src 'self'` в `frontend/nginx.conf`).
- Обновить тесты `themeStore.test.ts` и `ThemeToggle.test.tsx`.

## На усмотрение исполнителя
- Конкретные оттенки `hljs-*` для `graphite` и `warm` (на базе существующей схемы, чтобы сохранить контраст).
- Детали отступов и размеров капсулы (в рамках `h-8 w-8` для compact и `h-9` для full).
