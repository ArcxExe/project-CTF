# Responsive UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Выполнить спокойный современный редизайн UI платформы `project-CTF` и полноценно адаптировать кабинеты студента и администратора под мобильные телефоны (`375px+`), планшеты (`768px+`) и десктопы (`1024px+`) в ветке `exp/ui-redesign-responsive`.

**Architecture:** Подключаем Tailwind CSS v3 + `tailwind-merge` + `lucide-react` + `@radix-ui/react-dialog` / `@radix-ui/react-dropdown-menu` поверх существующих CSS-переменных светлой и тёмной тем (`variables.css` + `[data-theme="dark"]`). Базовый сброс `reset.css` оборачивается в `@layer base` для безопасного сосуществования с утилитами Tailwind и легаси-CSS. Сначала обновляются токены, 11 компонентов `shared/ui` и оболочка `AppLayout`, затем экраны мигрируются поэтапно (студент → базовые экраны админки → тяжёлые матрицы и конструктор тестов) с прогоном `npm test` и `npm run build` на каждой задаче.

**Tech Stack:** React 18.3.1, TypeScript 5.6.3, Vite 5.4.10, Tailwind CSS 3.4, PostCSS, Autoprefixer, tailwind-merge, lucide-react, @radix-ui/react-dialog, @radix-ui/react-dropdown-menu, Vitest + React Testing Library + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-07-ui-redesign-responsive-design.md`

## Global Constraints

- Ветка: `exp/ui-redesign-responsive` (от `master`); локальные коммиты в стиле Conventional Commits; без `git push` без явного запроса пользователя.
- Совместимость стека и CI: Node `20` (в CI), Vite `5.4.10`, React `18.3.1`, TypeScript `5.6.3`; команда `cd frontend && npm run build` (`tsc -b && vite build`) должна проходить без ошибок после каждой задачи.
- Безопасность CSS-каскада: `frontend/src/app/styles/reset.css` обёрнут в `@layer base`, чтобы `* { margin: 0; }` не перебивал утилиты отступов Tailwind (`m-*`, `mx-auto`, `mt-*`).
- Обратная совместимость `shared/ui`: все существующие публичные пропсы `Button`, `Input`, `Card`, `Badge`, `Modal`, `DataTable`, `PageHeader`, `Loader`, `Toaster` и экспорты страниц из `frontend/src/app/router.tsx` сохраняются.
- Никаких изменений бэкенда, API-контрактов, маршрутов, RBAC (`RoleGuard`), логики таймера/автосабмита/черновиков тестов (`ParticipantTestRunnerPage.tsx`), алгоритмов расчёта оценок/посещаемости и экспорта CSV/XLSX.
- Равноценная поддержка светлой (`:root`) и тёмной (`[data-theme="dark"]`) тем без захардкоженных тёмных фонов в светлой теме и неопределённых CSS-переменных (`--card-bg`, `--radius`).
- Все пользовательские подписи интерфейса остаются на русском языке; touch-таргеты на мобильных `>= 40–44px`; целевые брейкпоинты проверки: `375×812`, `768×1024`, `1440×900` с `scrollWidth <= innerWidth`.

## Review Focus

1. **Конфликт каскада `reset.css` и `cn()` с утилитами Tailwind:** неслоёный `* { margin: 0; }` или отсутствие `tailwind-merge` тихо ломает `mx-auto` / переопределение классов в `Card` и `Button` → закреплено в Task 1 (`cn.test.ts` + `@layer base` в `reset.css`).
2. **Битый или недоступный `localStorage` в `themeStore`:** при приватном режиме браузера или невалидном значении в `localStorage` тема должна безопасно откатываться на `"light"` без исключения → закреплено в Task 1 (`themeStore.test.ts`).
3. **Переполнение или зависание `Modal` / `Drawer` на узком экране (`375×812`):** закрытие по `Escape` и автозакрытие мобильного `Drawer` при смене маршрута не должны оставлять заблокированный скролл или открытый оверлей → закреплено в Task 2 (`Modal.test.tsx`) и Task 3 (`AppLayout.test.tsx`).
4. **Регрессия выбора ответов или отправки теста в `ParticipantTestRunnerPage`:** переработка разметки карточек ответов и липкого таймера не должна нарушать single-select для `RADIO`, multi-select для `CHECKBOX` и вызов `submitAttempt` → закреплено в Task 5 (`ParticipantTestRunnerPage.test.tsx`).
5. **Хардкод тёмных фонов в `GradebookView` и потеря действий в мобильном режиме `AttendancePage`:** в ведомости не должно оставаться `rgba(30, 41, 59, 0.85)`, а мобильный режим «По занятию» обязан вызывать те же API-методы отметки статуса и массовой отметки, что и матрица → закреплено в Task 8 (`GradebookView.test.tsx` и `AttendancePage.test.tsx`).

---

## File Structure

- **Конфигурация и фундамент (Task 1):**
  - `frontend/package.json` — зависимости Tailwind v3, Radix, Lucide, Vitest, скрипт `"test": "vitest run"`.
  - `frontend/tailwind.config.ts`, `frontend/postcss.config.js`, `frontend/vitest.config.ts`, `frontend/src/test/setup.ts` — конфигурация Tailwind, PostCSS и тестового окружения.
  - `frontend/src/app/styles/tailwind.css`, `reset.css`, `variables.css`, `global.css`, `frontend/src/main.tsx` — слои Tailwind, токены тем, `@layer base`.
  - `frontend/src/shared/lib/cn.ts` (+ `cn.test.ts`), `frontend/src/features/theme/model/themeStore.ts` (+ `themeStore.test.ts`), `frontend/src/features/theme/ui/ThemeToggle.tsx`.
- **Общие компоненты (Task 2):**
  - `frontend/src/shared/ui/{Button,Input,Card,Badge,PageHeader,Loader,Modal,Toaster,DataTable,MarkdownContent,MarkdownEditor}/*` + `Modal.test.tsx`, `DataTable.test.tsx`.
- **Оболочка и Auth (Task 3):**
  - `frontend/src/widgets/AppLayout/AppLayout.tsx`, `AppLayout.css`, `AppLayout.test.tsx`.
  - `frontend/src/pages/LoginPage.tsx`, `NotFoundPage.tsx`, `ParticipantPages.tsx` (`RegisterPage`).
- **Кабинет студента (Tasks 4–5):**
  - `frontend/src/pages/ParticipantProfilePage.tsx`, `ParticipantPages.tsx`, `ParticipantTestRunnerPage.tsx` (+ `.test.tsx`), `ParticipantCtfPage.tsx`, `pages.css`.
- **Админка (Tasks 6–9):**
  - Базовые: `DashboardPage.tsx`, `AdminProgressPage.tsx`, `StudentsPage.tsx`, `AcademicResetModal.tsx`/`.css`, `CompetitionsPage.tsx`, `AdminGradingScalePage.tsx`, `AdminPages.tsx`.
  - Тяжёлые: `frontend/src/features/attendance/ui/AttendanceMobileSessionView.tsx`, `AttendancePage.tsx`/`.css` (+ `.test.tsx`); `frontend/src/features/gradebook/GradebookMobileCards.tsx`, `GradebookView.tsx` (+ `.test.tsx`); `frontend/src/features/tests/ui/TestConstructorModal.tsx` (+ `.test.tsx`); `AdminAnalyticsPage.tsx`.

---

### Task 1: Фундамент Tailwind v3, Radix, Lucide, Vitest и сохранение темы

**Files:**
- Modify: `frontend/package.json`
- Create: `frontend/tailwind.config.ts`, `frontend/postcss.config.js`, `frontend/vitest.config.ts`, `frontend/src/test/setup.ts`, `frontend/src/app/styles/tailwind.css`
- Modify: `frontend/src/app/styles/reset.css`, `frontend/src/app/styles/variables.css`, `frontend/src/app/styles/global.css`, `frontend/src/main.tsx`
- Modify: `frontend/src/shared/lib/cn.ts`
- Modify: `frontend/src/features/theme/model/themeStore.ts`, `frontend/src/features/theme/ui/ThemeToggle.tsx`
- Test: `frontend/src/shared/lib/cn.test.ts`, `frontend/src/features/theme/model/themeStore.test.ts`

**Interfaces:**
- Consumes: нет (базовая задача).
- Produces:
  - `cn(...values: ClassValue[]): string` в `frontend/src/shared/lib/cn.ts` (объединяет классы через `twMerge(clsx(...values))`).
  - `useThemeStore` в `frontend/src/features/theme/model/themeStore.ts` (`theme`, `toggleTheme`, `syncTheme`, с безопасной записью/чтением `localStorage["ctf_theme"]` и дефолтом `"light"`).
  - `ThemeToggle({ compact?: boolean })` в `frontend/src/features/theme/ui/ThemeToggle.tsx`.
  - Токены Tailwind в `frontend/tailwind.config.ts` (`darkMode: ["selector", '[data-theme="dark"]']`, цвета `bg`, `surface`, `surface-hover`, `muted`, `border`, `foreground`, `muted-foreground`, `primary`, `primary-hover`, `danger`, `success`, `warning`, `ring`).

- [ ] **Step 1: Установить зависимости и настроить Vitest / Tailwind**

```bash
cd frontend && npm install tailwindcss@^3.4.17 postcss autoprefixer tailwind-merge lucide-react @radix-ui/react-dialog @radix-ui/react-dropdown-menu
cd frontend && npm install -D vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event
```

Добавить в `frontend/package.json` в `"scripts"`: `"test": "vitest run"`.
Создать `frontend/postcss.config.js`, `frontend/tailwind.config.ts` (content `./index.html`, `./src/**/*.{ts,tsx}`, `darkMode: ["selector", '[data-theme="dark"]']`, проброс CSS-переменных), `frontend/vitest.config.ts` (окружение `jsdom`, алиас `@ -> ./src`, `setupFiles: ["./src/test/setup.ts"]`) и `frontend/src/test/setup.ts` (`import "@testing-library/jest-dom/vitest"`).

- [ ] **Step 2: Написать падающие тесты для `cn` и `themeStore`**

```ts
// frontend/src/shared/lib/cn.test.ts
import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("merges conflicting Tailwind utility classes keeping the last one", () => {
    expect(cn("px-4 py-2", "px-6")).toBe("py-2 px-6");
    expect(cn("bg-surface text-foreground", false && "hidden", "text-primary")).toBe(
      "bg-surface text-primary",
    );
  });
});
```

```ts
// frontend/src/features/theme/model/themeStore.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useThemeStore } from "./themeStore";

describe("useThemeStore", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    useThemeStore.setState({ theme: "light" });
  });

  it("persists theme toggle to localStorage and data-theme attribute", () => {
    useThemeStore.getState().toggleTheme();
    expect(useThemeStore.getState().theme).toBe("dark");
    expect(localStorage.getItem("ctf_theme")).toBe("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });

  it("falls back safely to light when localStorage contains invalid value or throws", () => {
    localStorage.setItem("ctf_theme", "invalid-theme");
    useThemeStore.getState().syncTheme();
    expect(useThemeStore.getState().theme).toBe("light");

    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(() => useThemeStore.getState().syncTheme()).not.toThrow();
    expect(useThemeStore.getState().theme).toBe("light");
    spy.mockRestore();
  });
});
```

- [ ] **Step 3: Запустить тесты и убедиться, что они падают**

Run: `cd frontend && npm test`
Expected: FAIL (`cn` не схлопывает `px-4` и `px-6`; `themeStore` не сохраняет/не читает `ctf_theme`).

- [ ] **Step 4: Реализовать `cn`, `themeStore`, `ThemeToggle`, `tailwind.css` и слои CSS**

- В `frontend/src/shared/lib/cn.ts`: заменить реализацию на `twMerge(clsx(...values))`.
- В `frontend/src/features/theme/model/themeStore.ts`: добавить безопасное чтение/запись `localStorage.getItem("ctf_theme")` (`try/catch`, валидация `"light" | "dark"`, иначе `"light"`); при `syncTheme()` восстанавливать тему из `localStorage` и выставлять `data-theme`.
- В `frontend/src/features/theme/ui/ThemeToggle.tsx`: добавить опциональный проп `compact?: boolean`, использовать `Sun` / `Moon` из `lucide-react` и `aria-label="Переключить тему"`.
- В `frontend/src/app/styles/reset.css`: обернуть весь сброс в `@layer base { ... }`.
- В `frontend/src/app/styles/variables.css`: обновить спокойную палитру (`--bg`, `--bg-elevated`, `--bg-muted`, `--surface-hover`, `--text`, `--text-secondary`, `--primary`, `--primary-hover`, `--danger`, `--success`, `--warning`, `--border`, `--ring`) для `:root` и `[data-theme="dark"]`, сохранить совместимые имена переменных.
- Создать `frontend/src/app/styles/tailwind.css` (`@tailwind base; @tailwind components; @tailwind utilities;`) и подключить его в `frontend/src/main.tsx` до `global.css`. В `global.css` добавить `tabular-nums` для `.tabular-nums` и базовые стили body/контейнеров.

- [ ] **Step 5: Прогнать тесты и сборку**

Run: `cd frontend && npm test && npm run build`
Expected: PASS (все тесты пройдены, `tsc -b && vite build` без ошибок).

- [ ] **Step 6: Зафиксировать изменения**

```bash
git add frontend/package.json frontend/package-lock.json frontend/tailwind.config.ts frontend/postcss.config.js frontend/vitest.config.ts frontend/src/test/setup.ts frontend/src/app/styles/ frontend/src/main.tsx frontend/src/shared/lib/cn.ts frontend/src/shared/lib/cn.test.ts frontend/src/features/theme/
git commit -m "feat(frontend): setup tailwind v3 tokens, radix primitives, and theme persistence"
```

---

### Task 2: Обновление слоя `shared/ui` (11 компонентов + адаптивные Modal и DataTable)

**Files:**
- Modify: `frontend/src/shared/ui/Button/Button.tsx`, `Button.css`
- Modify: `frontend/src/shared/ui/Input/Input.tsx`, `Input.css`
- Modify: `frontend/src/shared/ui/Card/Card.tsx`, `Card.css`
- Modify: `frontend/src/shared/ui/Badge/Badge.tsx`, `Badge.css`
- Modify: `frontend/src/shared/ui/PageHeader/PageHeader.tsx`, `PageHeader.css`
- Modify: `frontend/src/shared/ui/Loader/Loader.tsx`, `Loader.css`
- Modify: `frontend/src/shared/ui/Modal/Modal.tsx`, `Modal.css`
- Modify: `frontend/src/shared/ui/Toaster/Toaster.tsx`, `Toaster.css`
- Modify: `frontend/src/shared/ui/DataTable/DataTable.tsx`, `DataTable.css`
- Modify: `frontend/src/shared/ui/MarkdownContent/MarkdownContent.tsx`, `MarkdownContent.css`
- Modify: `frontend/src/shared/ui/MarkdownEditor/MarkdownEditor.tsx`, `MarkdownEditor.css`
- Test: `frontend/src/shared/ui/Modal/Modal.test.tsx`, `frontend/src/shared/ui/DataTable/DataTable.test.tsx`

**Interfaces:**
- Consumes: `cn`, Tailwind-токены из Task 1, `@radix-ui/react-dialog`, `lucide-react`.
- Produces:
  - `ButtonProps`: сохраняет `variant`, `fullWidth`, добавляет `size?: "sm" | "md"`.
  - `BadgeProps`: сохраняет `tone`, добавляет `className?: string`.
  - `ModalProps`: `{ open: boolean; title: string; onClose: () => void; size?: "md" | "lg" | "xl"; children?: ReactNode }`.
  - `DataTableProps<T>`: `{ columns: Column<T>[]; rows: T[]; emptyLabel?: string; rowClassName?: (row: T) => string; mobileLayout?: "cards" | "scroll" }` (по умолчанию `"cards"`).

- [ ] **Step 1: Написать падающие тесты для `Modal` и `DataTable`**

```tsx
// frontend/src/shared/ui/Modal/Modal.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

describe("Modal", () => {
  it("renders dialog with title, closes on Escape and close button", async () => {
    const onClose = vi.fn();
    render(
      <Modal open title="Редактирование" onClose={onClose}>
        <p>Содержимое окна</p>
      </Modal>,
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Редактирование")).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
```

```tsx
// frontend/src/shared/ui/DataTable/DataTable.test.tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DataTable } from "./DataTable";

describe("DataTable", () => {
  const columns = [
    { key: "name", title: "Студент" },
    { key: "score", title: "Баллы" },
  ];
  const rows = [{ name: "Иван Петров", score: 42 }];

  it("renders both desktop table and mobile cards by default", () => {
    const { container } = render(<DataTable columns={columns} rows={rows} />);
    expect(container.querySelector("table")).toBeInTheDocument();
    expect(container.querySelector("[data-testid='datatable-cards']")).toBeInTheDocument();
    expect(screen.getAllByText("Иван Петров").length).toBeGreaterThanOrEqual(2);
  });

  it("omits mobile cards when mobileLayout='scroll'", () => {
    const { container } = render(<DataTable columns={columns} rows={rows} mobileLayout="scroll" />);
    expect(container.querySelector("table")).toBeInTheDocument();
    expect(container.querySelector("[data-testid='datatable-cards']")).not.toBeInTheDocument();
  });

  it("renders emptyLabel when rows are empty", () => {
    render(<DataTable columns={columns} rows={[]} emptyLabel="Пусто" />);
    expect(screen.getAllByText("Пусто").length).toBeGreaterThanOrEqual(1);
  });
});
```

- [ ] **Step 2: Запустить тесты и убедиться, что они падают**

Run: `cd frontend && npm test`
Expected: FAIL (`Modal` не имеет `role="dialog"` / Escape / кнопки `aria-label="Закрыть"`, `DataTable` не рендерит `datatable-cards`).

- [ ] **Step 3: Обновить 11 компонентов `shared/ui`**

- `Modal.tsx` / `Modal.css`: перенести на `@radix-ui/react-dialog` (`Dialog.Root`, `Dialog.Portal`, `Dialog.Overlay`, `Dialog.Content`, `Dialog.Title`, `Dialog.Close` с `X` из `lucide-react` и `aria-label="Закрыть"`). На `< 640px` ширина `w-[calc(100vw-24px)]`, `max-h-[90dvh]`, фиксированный header + скроллируемое body.
- `DataTable.tsx` / `DataTable.css`: десктоп/планшет (`hidden md:block` или всегда при `mobileLayout="scroll"`) — аккуратная таблица в `overflow-x-auto` рамке; мобильный при `mobileLayout="cards"` (`md:hidden`, `data-testid="datatable-cards"`) — список карточек с парой «заголовок колонки → значение» (поддержка `column.render` и `rowClassName`).
- `Button`, `Input`, `Card`, `Badge`, `PageHeader`, `Loader`, `Toaster`, `MarkdownContent`, `MarkdownEditor`: спокойный дизайн на токенах темы, `focus-visible` кольца, `min-h-[40px]` (`44px` для мобильных кнопок действий), `inset-x-3 bottom-3 sm:left-auto sm:right-4 sm:bottom-4` для `Toaster` с иконками статуса, `overflow-x-auto` для таблиц/кода в `MarkdownContent`.

- [ ] **Step 4: Прогнать тесты и сборку**

Run: `cd frontend && npm test && npm run build`
Expected: PASS.

- [ ] **Step 5: Зафиксировать изменения**

```bash
git add frontend/src/shared/ui/
git commit -m "feat(frontend): redesign shared ui components with mobile modal and card table"
```

---

### Task 3: Адаптивная оболочка `AppLayout` (Desktop Sidebar + Mobile Drawer + Topbar) и Auth-страницы

**Files:**
- Modify: `frontend/src/widgets/AppLayout/AppLayout.tsx`, `frontend/src/widgets/AppLayout/AppLayout.css`
- Modify: `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/NotFoundPage.tsx`, `frontend/src/pages/ParticipantPages.tsx` (`RegisterPage`)
- Test: `frontend/src/widgets/AppLayout/AppLayout.test.tsx`

**Interfaces:**
- Consumes: `ThemeToggle`, `Button`, `Input`, `Modal`, `Card`, `@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu`, `lucide-react`.
- Produces: сохраняет экспорты `AdminLayout`, `ParticipantLayout`, `LoginPage`, `RegisterPage`, `NotFoundPage`.

- [ ] **Step 1: Написать падающий тест для `AppLayout`**

```tsx
// frontend/src/widgets/AppLayout/AppLayout.test.tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
import { ParticipantLayout } from "./AppLayout";

describe("AppLayout", () => {
  const logout = vi.fn();

  beforeEach(() => {
    logout.mockReset();
    useAuthStore.setState({
      currentUser: {
        id: "u1",
        fullName: "Тест Студент",
        email: "s@example.com",
        role: "participant",
      } as never,
      logout,
    });
  });

  it("opens mobile navigation drawer and closes it after navigating to another route", async () => {
    render(
      <MemoryRouter initialEntries={["/participant/profile"]}>
        <Routes>
          <Route path="/participant" element={<ParticipantLayout />}>
            <Route path="profile" element={<div>Профиль экран</div>} />
            <Route path="ctf" element={<div>CTF экран</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const openBtn = screen.getByRole("button", { name: "Открыть меню навигации" });
    await userEvent.click(openBtn);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();

    const ctfLink = screen.getAllByRole("link", { name: /CTF/i }).find((el) => dialog.contains(el));
    expect(ctfLink).toBeDefined();
    await userEvent.click(ctfLink!);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByText("CTF экран")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `cd frontend && npm test`
Expected: FAIL (кнопка `Открыть меню навигации` не найдена).

- [ ] **Step 3: Реализовать новый `AppLayout` и обновить Auth-страницы**

- В `AppLayout.tsx` / `AppLayout.css`:
  - На `lg:` (`>= 1024px`) — sticky сайдбар `260px` со сгруппированными пунктами админки (4 группы: «Обзор», «Учебный процесс», «Соревнования и контент», «Оценки и аналитика») и 7 пунктами студента, с иконками `lucide-react`.
  - На `< 1024px` — sticky шапка `56px` с кнопкой бургер-меню (`aria-label="Открыть меню навигации"`), названием активного раздела/платформы, `ThemeToggle compact`, и `DropdownMenu` пользователя («Сменить пароль», «Выйти»). Выдвижной левый `Drawer` (`@radix-ui/react-dialog`) автоматически закрывается при изменении `location.pathname`.
  - Модальное окно смены пароля использует обновлённый `Modal` без inline-стилей.
- В `LoginPage.tsx`, `RegisterPage` (`ParticipantPages.tsx`), `NotFoundPage.tsx`: спокойная центрированная карточка с адаптивными отступами и кнопками на `375px`.

- [ ] **Step 4: Прогнать тесты и сборку**

Run: `cd frontend && npm test && npm run build`
Expected: PASS.

- [ ] **Step 5: Зафиксировать изменения**

```bash
git add frontend/src/widgets/AppLayout/ frontend/src/pages/LoginPage.tsx frontend/src/pages/NotFoundPage.tsx frontend/src/pages/ParticipantPages.tsx
git commit -m "feat(frontend): add responsive app shell drawer and redesign auth pages"
```

---

### Task 4: Кабинет студента (Часть 1) — Профиль, Соревнование, Тесты, Рейтинг, Лабораторные, Промокод

**Files:**
- Modify: `frontend/src/pages/ParticipantProfilePage.tsx`
- Modify: `frontend/src/pages/ParticipantPages.tsx` (`ParticipantCompetitionPage`, `ParticipantTestPage`, `ParticipantRatingPage`, `ParticipantLabsPage`, `PromoCodePage`)
- Modify: `frontend/src/pages/pages.css`

**Interfaces:**
- Consumes: `Card`, `Badge`, `DataTable`, `PageHeader`, `Button`, `Input`, `Loader`.
- Produces: сохраняет все именованные экспорты `ParticipantProfilePage` и `ParticipantPages`.

- [ ] **Step 1: Адаптировать `ParticipantProfilePage.tsx`**

Убрать все 43 inline-стиля в пользу Tailwind-классов: адаптивная сетка метрик `grid-cols-1 sm:grid-cols-2 xl:grid-cols-3`, читаемая инфо-сетка с переносом длинных токенов/email на `375px`, адаптивные карточки прогресса по ЛР и КТ.

- [ ] **Step 2: Адаптировать `ParticipantCompetitionPage`, `ParticipantTestPage`, `ParticipantRatingPage`, `ParticipantLabsPage`, `PromoCodePage` в `ParticipantPages.tsx`**

Заменить inline-стили на адаптивные тулбары (`flex-col sm:flex-row`), карточки и `DataTable` (рейтинг и таблицы с поддержкой карточного мобильного вида), полноширинные кнопки действий на мобильных.

- [ ] **Step 3: Прогнать тесты и сборку**

Run: `cd frontend && npm test && npm run build`
Expected: PASS.

- [ ] **Step 4: Зафиксировать изменения**

```bash
git add frontend/src/pages/ParticipantProfilePage.tsx frontend/src/pages/ParticipantPages.tsx frontend/src/pages/pages.css
git commit -m "feat(frontend): adapt participant profile, competition, labs, rating, and promo pages"
```

---

### Task 5: Кабинет студента (Часть 2) — Test Runner и CTF / Страница задания

**Files:**
- Modify: `frontend/src/pages/ParticipantTestRunnerPage.tsx`
- Modify: `frontend/src/pages/ParticipantCtfPage.tsx`
- Modify: `frontend/src/pages/ParticipantPages.tsx` (`ParticipantTaskPage`)
- Modify: `frontend/src/pages/pages.css`
- Test: `frontend/src/pages/ParticipantTestRunnerPage.test.tsx`

**Interfaces:**
- Consumes: `Card`, `Badge`, `Button`, `Input`, `PageHeader`, `MarkdownContent`, `testsApi`.
- Produces: сохраняет `ParticipantTestRunnerPage`, `ParticipantCtfPage`, `ParticipantTaskPage`.

- [ ] **Step 1: Написать падающий тест для `ParticipantTestRunnerPage`**

```tsx
// frontend/src/pages/ParticipantTestRunnerPage.test.tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
import { testsApi } from "@/shared/api/services/tests";
import { ParticipantTestRunnerPage } from "./ParticipantTestRunnerPage";

vi.mock("@/shared/api/services/tests", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/api/services/tests")>();
  return {
    ...actual,
    testsApi: {
      ...actual.testsApi,
      getPublished: vi.fn(),
      getAttempts: vi.fn(),
      startQuiz: vi.fn(),
      getQuestions: vi.fn(),
      saveDraft: vi.fn(),
      submitAttempt: vi.fn(),
    },
  };
});

describe("ParticipantTestRunnerPage", () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({ currentUser: { id: "u1", fullName: "Студент", role: "participant" } as never });
    vi.mocked(testsApi.getPublished).mockResolvedValue([
      { id: "t1", title: "Тест 1", description: "", status: "published", durationMinutes: 20, totalPoints: 20 } as never,
    ]);
    vi.mocked(testsApi.getAttempts).mockResolvedValue([]);
    vi.mocked(testsApi.startQuiz).mockResolvedValue({
      id: "att1",
      quizId: "t1",
      status: "IN_PROGRESS",
      remainingSeconds: 600,
    } as never);
    vi.mocked(testsApi.getQuestions).mockResolvedValue([
      {
        id: "q1",
        text: "Вопрос 1",
        type: "RADIO",
        points: 10,
        ordering: 1,
        options: [
          { id: "o1", text: "Вариант А", ordering: 1 },
          { id: "o2", text: "Вариант Б", ordering: 2 },
        ],
      } as never,
      {
        id: "q2",
        text: "Вопрос 2",
        type: "CHECKBOX",
        points: 10,
        ordering: 2,
        options: [
          { id: "o3", text: "Чек 1", ordering: 1 },
          { id: "o4", text: "Чек 2", ordering: 2 },
        ],
      } as never,
    ]);
    vi.mocked(testsApi.submitAttempt).mockResolvedValue({
      id: "att1",
      quizId: "t1",
      status: "COMPLETED",
      score: 20,
      maxScore: 20,
    } as never);
  });

  it("renders sticky status bar, updates answered count on selection, and submits attempt", async () => {
    render(
      <MemoryRouter initialEntries={["/participant/test/t1"]}>
        <Routes>
          <Route path="/participant/test/:testId" element={<ParticipantTestRunnerPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("Вопрос 1")).toBeInTheDocument());
    expect(screen.getByTestId("test-runner-sticky-bar")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Вариант А"));
    await userEvent.click(screen.getByText("Чек 1"));
    await userEvent.click(screen.getByText("Чек 2"));
    await userEvent.click(screen.getByRole("button", { name: /Завершить тест/i }));

    await waitFor(() => {
      expect(testsApi.submitAttempt).toHaveBeenCalledWith("att1", {
        answers: { q1: ["o1"], q2: ["o3", "o4"] },
      });
    });
  });
});
```

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `cd frontend && npm test`
Expected: FAIL (`data-testid="test-runner-sticky-bar"` отсутствует).

- [ ] **Step 3: Обновить UI `ParticipantTestRunnerPage`, `ParticipantCtfPage` и `ParticipantTaskPage`**

- `ParticipantTestRunnerPage.tsx`: **сохранить всю логику таймера, `TimerAnchor`, `autoSubmit` и `localStorage`-черновиков**. Добавить липкую верхнюю панель (`data-testid="test-runner-sticky-bar"`) с оставшимся временем (`tabular-nums`) и счётчиком отвеченных вопросов; крупные тач-карточки вариантов (`min-h-[48px]`) для `RADIO`/`CHECKBOX`; удобные кнопки перемещения вверх/вниз или выбора порядка для `SEQUENCE` на мобильном.
- `ParticipantCtfPage.tsx`: адаптивный тулбар фильтров (поиск, пилюли статуса, сортировка в 1 колонку на `< 1024px`), горизонтально прокручиваемая лента тем, адаптивная сетка/лента карточек.
- `ParticipantTaskPage` (`ParticipantPages.tsx`): одноколоночная вёрстка на мобильном с заметной формой отправки флага, адаптивным `MarkdownContent` и блоками подсказок.

- [ ] **Step 4: Прогнать тесты и сборку**

Run: `cd frontend && npm test && npm run build`
Expected: PASS.

- [ ] **Step 5: Зафиксировать изменения**

```bash
git add frontend/src/pages/ParticipantTestRunnerPage.tsx frontend/src/pages/ParticipantTestRunnerPage.test.tsx frontend/src/pages/ParticipantCtfPage.tsx frontend/src/pages/ParticipantPages.tsx frontend/src/pages/pages.css
git commit -m "feat(frontend): redesign participant test runner and ctf pages for mobile"
```

---

### Task 6: Админка — Базовые страницы (Часть 1: Dashboard, Прогресс, Студенты, Соревнования, Шкала оценок)

**Files:**
- Modify: `frontend/src/pages/DashboardPage.tsx`, `frontend/src/pages/AdminProgressPage.tsx`, `frontend/src/pages/StudentsPage.tsx`
- Modify: `frontend/src/features/academic/ui/AcademicResetModal.tsx`, `AcademicResetModal.css`
- Modify: `frontend/src/pages/CompetitionsPage.tsx`, `frontend/src/pages/AdminGradingScalePage.tsx`

**Interfaces:**
- Consumes: `DataTable`, `Modal`, `Card`, `Badge`, `PageHeader`, `Button`, `Input`, `Loader`.
- Produces: сохраняет экспорты `DashboardPage`, `AdminProgressPage`, `StudentsPage`, `CompetitionsPage`, `AdminGradingScalePage`, `AcademicResetModal`.

- [ ] **Step 1: Мигрировать `DashboardPage.tsx`, `AdminProgressPage.tsx`, `StudentsPage.tsx` и `AcademicResetModal.tsx`**

Заменить 19 inline-стилей в `StudentsPage.tsx` (включая `width: "200px"`), адаптировать фильтры (`grid-cols-1 sm:grid-cols-2 lg:flex`), формы модалок и таблицы через `DataTable`; адаптировать `AcademicResetModal` под узкие экраны.

- [ ] **Step 2: Мигрировать `CompetitionsPage.tsx` и `AdminGradingScalePage.tsx`**

Убрать 22 inline-стиля в `CompetitionsPage.tsx` и 12 в `AdminGradingScalePage.tsx`, перевести сетки форм на `grid-cols-1 md:grid-cols-2`, обеспечить комфортную ширину таблиц/карточек на `375px`.

- [ ] **Step 3: Прогнать тесты и сборку**

Run: `cd frontend && npm test && npm run build`
Expected: PASS.

- [ ] **Step 4: Зафиксировать изменения**

```bash
git add frontend/src/pages/DashboardPage.tsx frontend/src/pages/AdminProgressPage.tsx frontend/src/pages/StudentsPage.tsx frontend/src/features/academic/ui/ frontend/src/pages/CompetitionsPage.tsx frontend/src/pages/AdminGradingScalePage.tsx
git commit -m "feat(frontend): adapt admin dashboard, progress, students, competitions, and grading scales"
```

---

### Task 7: Админка — Базовые страницы (Часть 2: Группы, Потоки, Задания, Лабы, Промокоды, Обёртка Рейтинга и Список Тестов)

**Files:**
- Modify: `frontend/src/pages/AdminPages.tsx` (все менеджеры и страницы, кроме модалки конструктора вопросов теста, которая выносится в Task 9)

**Interfaces:**
- Consumes: `DataTable`, `Modal`, `Card`, `Badge`, `PageHeader`, `Button`, `Input`, `MarkdownEditor`.
- Produces: сохраняет `AdminGroupsPage`, `AdminStreamsPage`, `AdminTestsPage`, `AdminTasksPage`, `AdminRatingPage`, `AdminPromoCodesPage`, `AdminLabsPage`, `testStatusLabels`.

- [ ] **Step 1: Перевести тулбары, фильтры, формы модалок и таблицы в `AdminPages.tsx` на адаптивные классы**

Убрать фиксированные inline `minWidth` (`220px`, `160px`, `130px`, `120px`) и жёсткие flex/grid inline-стили; использовать единые адаптивные сетки `grid-cols-1 sm:grid-cols-2 lg:flex` для фильтров и `grid-cols-1 md:grid-cols-2` для форм создания/редактирования; заменить эмодзи-кнопки в таблицах/списках на `lucide-react` иконки с `aria-label`.

- [ ] **Step 2: Прогнать тесты и сборку**

Run: `cd frontend && npm test && npm run build`
Expected: PASS.

- [ ] **Step 3: Зафиксировать изменения**

```bash
git add frontend/src/pages/AdminPages.tsx
git commit -m "feat(frontend): adapt admin groups, streams, tasks, labs, promo codes, and tests list"
```

---

### Task 8: Тяжёлые экраны админки — Посещаемость (`AttendancePage`) и Ведомость (`GradebookView`)

**Files:**
- Create: `frontend/src/features/attendance/ui/AttendanceMobileSessionView.tsx`
- Modify: `frontend/src/pages/AttendancePage.tsx`, `frontend/src/pages/attendance.css`
- Create: `frontend/src/features/gradebook/GradebookMobileCards.tsx`
- Modify: `frontend/src/features/gradebook/GradebookView.tsx`
- Test: `frontend/src/pages/AttendancePage.test.tsx`, `frontend/src/features/gradebook/GradebookView.test.tsx`

**Interfaces:**
- Consumes: `Card`, `Badge`, `Button`, `Input`, `Modal`, `PageHeader`, `@radix-ui/react-dropdown-menu`, `lucide-react`.
- Produces:
  - `AttendanceMobileSessionView` в `frontend/src/features/attendance/ui/AttendanceMobileSessionView.tsx`.
  - `GradebookMobileCards` в `frontend/src/features/gradebook/GradebookMobileCards.tsx`.
  - Сохраняет `AdminAttendancePage` и `GradebookView`.

- [ ] **Step 1: Написать падающие тесты для `AttendancePage` и `GradebookView`**

```tsx
// frontend/src/pages/AttendancePage.test.tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { attendanceApi } from "@/shared/api/services/attendance";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { AdminAttendancePage } from "./AttendancePage";

vi.mock("@/shared/api/services/attendance");
vi.mock("@/shared/api/services/groups");
vi.mock("@/shared/api/services/streams");

describe("AdminAttendancePage", () => {
  beforeEach(() => {
    vi.mocked(groupsApi.getAll).mockResolvedValue([{ id: "g1", name: "ИБ-101" } as never]);
    vi.mocked(streamsApi.getAll).mockResolvedValue([]);
    vi.mocked(attendanceApi.getSheet).mockResolvedValue([
      {
        studentId: "s1",
        rowNumber: 1,
        pairNumber: 1,
        fullName: "Алиса Смирнова",
        lectures: {},
        practices: {},
        lectureComments: {},
        practiceComments: {},
        lecturesPresentCount: 0,
        practicesPresentCount: 0,
        excusedCount: 0,
        attendancePercent: 0,
      } as never,
    ]);
    vi.mocked(attendanceApi.markAttendance).mockResolvedValue({} as never);
  });

  it("supports mobile 'По занятию' mode marking student status via the same API", async () => {
    render(<AdminAttendancePage />);
    await waitFor(() => expect(screen.getAllByText("Алиса Смирнова").length).toBeGreaterThan(0));

    await userEvent.click(screen.getByRole("button", { name: "По занятию" }));
    const mobileView = screen.getByTestId("attendance-mobile-session");
    expect(mobileView).toBeInTheDocument();

    const presentBtn = screen.getByRole("button", { name: /Присутствовал.*Алиса Смирнова/i });
    await userEvent.click(presentBtn);

    await waitFor(() => {
      expect(attendanceApi.markAttendance).toHaveBeenCalledWith(
        expect.objectContaining({
          studentId: "s1",
          sessionType: "LECTURE",
          cycleNumber: 1,
          status: "PRESENT",
        }),
      );
    });
  });
});
```

```tsx
// frontend/src/features/gradebook/GradebookView.test.tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gradebookApi } from "@/shared/api/services/gradebook";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { GradebookView } from "./GradebookView";

vi.mock("@/shared/api/services/gradebook");
vi.mock("@/shared/api/services/groups");
vi.mock("@/shared/api/services/streams");

describe("GradebookView", () => {
  beforeEach(() => {
    vi.mocked(groupsApi.getAll).mockResolvedValue([{ id: "g1", name: "ИБ-101" } as never]);
    vi.mocked(streamsApi.getAll).mockResolvedValue([]);
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([
      {
        studentId: "s1",
        rowNumber: 1,
        pairNumber: 1,
        fullName: "Борис Волков",
        groupName: "ИБ-101",
        labsTotal: 32,
        ktTotal: 25,
        totalScore: 57,
        gradeLabel: "Хорошо",
      } as never,
    ]);
  });

  it("renders without hardcoded dark rgba(30, 41, 59, 0.85) header and supports mobile cards mode", async () => {
    const { container } = render(<GradebookView editable />);
    await waitFor(() => expect(screen.getAllByText("Борис Волков").length).toBeGreaterThan(0));

    expect(container.innerHTML).not.toContain("rgba(30, 41, 59, 0.85)");
    await userEvent.click(screen.getByRole("button", { name: "Карточки" }));
    expect(screen.getByTestId("gradebook-mobile-cards")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Запустить тесты и убедиться, что они падают**

Run: `cd frontend && npm test`
Expected: FAIL (`По занятию`, `Карточки` и отсутствие хардкода не выполняются).

- [ ] **Step 3: Реализовать `AttendanceMobileSessionView`, `GradebookMobileCards` и обновить `AttendancePage` / `GradebookView`**

- `AttendancePage.tsx` / `attendance.css` / `AttendanceMobileSessionView.tsx`:
  - На десктопе/планшете сохраняется быстрая матрица (клик-цикл, ПКМ-меню с ограничением по границам окна, двойной клик для комментария, массовый `+`), добавляется `position: sticky; left: 0` для колонки ФИО и комфортные ячейки.
  - На мобильных (`< 768px`) по умолчанию активен режим **«По занятию»** (`data-testid="attendance-mobile-session"`) с переключателем на **«Таблица»**; кнопки выбора статуса имеют `aria-label` вида `Присутствовал — ${row.fullName}`, крупные тач-кнопки `П` / `Н` / `У` / `Очистить` и кнопку примечания.
- `GradebookView.tsx` / `GradebookMobileCards.tsx`:
  - Убрать `rgba(30, 41, 59, 0.85)` и 56 inline-стилей, заменить на токены темы (`bg-muted`, `border-border`).
  - Добавить sticky-колонку ФИО в таблице и переключатель **«Карточки»** (`data-testid="gradebook-mobile-cards"`, по умолчанию на `< 768px`) ↔ **«Таблица»** с открытием детального редактирования баллов по клику.

- [ ] **Step 4: Прогнать тесты и сборку**

Run: `cd frontend && npm test && npm run build`
Expected: PASS.

- [ ] **Step 5: Зафиксировать изменения**

```bash
git add frontend/src/features/attendance/ frontend/src/pages/AttendancePage.tsx frontend/src/pages/attendance.css frontend/src/pages/AttendancePage.test.tsx frontend/src/features/gradebook/
git commit -m "feat(frontend): add responsive attendance session view and gradebook cards"
```

---

### Task 9: Тяжёлые экраны админки — Конструктор тестов и Аналитика + финальная кросс-вьюпортная проверка

**Files:**
- Create: `frontend/src/features/tests/ui/TestConstructorModal.tsx`
- Modify: `frontend/src/pages/AdminPages.tsx` (подключить `TestConstructorModal`)
- Modify: `frontend/src/pages/AdminAnalyticsPage.tsx`
- Test: `frontend/src/features/tests/ui/TestConstructorModal.test.tsx`

**Interfaces:**
- Consumes: `Modal`, `Button`, `Input`, `Loader`, `Badge`, `lucide-react` (`Pencil`, `Trash2`, `Plus`).
- Produces: `TestConstructorModal` (на `lg:` 2 колонки с `max-h-[75dvh]`; на `< 1024px` вкладки **«Вопросы»** / **«Варианты ответа»**), сохраняет `AdminTestsPage` и `AdminAnalyticsPage`.

- [ ] **Step 1: Написать падающий тест для `TestConstructorModal`**

```tsx
// frontend/src/features/tests/ui/TestConstructorModal.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TestConstructorModal } from "./TestConstructorModal";

describe("TestConstructorModal", () => {
  it("switches between 'Вопросы' and 'Варианты ответа' tabs and uses accessible icon buttons", async () => {
    const onEditQuestion = vi.fn();
    const onDeleteQuestion = vi.fn();
    const onSelectQuestion = vi.fn();

    render(
      <TestConstructorModal
        open
        title="Конструктор вопросов: Итоговый тест"
        onClose={vi.fn()}
        questions={[
          {
            id: "q1",
            text: "Что такое XSS?",
            type: "RADIO",
            points: 5,
            ordering: 1,
            options: [{ id: "o1", text: "Межсайтовый скриптинг", isCorrect: true, ordering: 1 }],
          } as never,
        ]}
        selectedQuestionId="q1"
        isQuestionsLoading={false}
        onSelectQuestion={onSelectQuestion}
        onStartEditQuestion={onEditQuestion}
        onDeleteQuestion={onDeleteQuestion}
        questionPanelFooter={<div>Форма вопроса</div>}
        optionsPanel={<div>Панель вариантов</div>}
      />,
    );

    expect(screen.getByRole("tab", { name: "Вопросы" })).toBeInTheDocument();
    const optionsTab = screen.getByRole("tab", { name: "Варианты ответа" });
    await userEvent.click(optionsTab);
    expect(optionsTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Панель вариантов")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Редактировать вопрос" }));
    expect(onEditQuestion).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Удалить вопрос" }));
    expect(onDeleteQuestion).toHaveBeenCalledWith("q1");
  });
});
```

- [ ] **Step 2: Запустить тест и убедиться, что он падает**

Run: `cd frontend && npm test`
Expected: FAIL (модуль `TestConstructorModal` не найден).

- [ ] **Step 3: Реализовать `TestConstructorModal` и обновить `AdminAnalyticsPage.tsx`**

- `TestConstructorModal.tsx`: на `lg:` (`>= 1024px`) — двухколоночная сетка `grid-cols-[1.2fr_1fr]` с `max-h-[75dvh]` (без жёстких `height: 580px`), на `< 1024px` — вкладки `role="tablist"` (**«Вопросы»** / **«Варианты ответа»**) с автопереключением на «Варианты ответа» при выборе вопроса; иконки `Pencil` / `Trash2` из `lucide-react` вместо `✏️`/`❌`, корректные токены `--bg-elevated` / `--radius-sm` вместо `var(--card-bg)` / `var(--radius)`.
- Подключить `TestConstructorModal` в `AdminPages.tsx`.
- В `AdminAnalyticsPage.tsx`: убрать все 72 inline-стиля, перевести фильтры, карточки метрик, графики (с горизонтальным скроллом при множестве столбцов) и таблицы на Tailwind-классы и токены темы.

- [ ] **Step 4: Финальная проверка тестов, сборки и аудита inline-стилей**

Run: `cd frontend && npm test && npm run build`
Expected: PASS.
Run: `grep -rn "style={{" frontend/src | wc -l`
Expected: только единичные динамические инлайн-стили (прогресс-бары, высота столбцов графика, позиция контекстного меню) без жёстких макетных ширины/высоты/сеток.
Проверить ключевые экраны в браузере на `375×812`, `768×1024`, `1440×900` в светлой и тёмной темах (`scrollWidth <= innerWidth`).

- [ ] **Step 5: Зафиксировать изменения**

```bash
git add frontend/src/features/tests/ frontend/src/pages/AdminPages.tsx frontend/src/pages/AdminAnalyticsPage.tsx
git commit -m "feat(frontend): adapt test constructor modal and admin analytics page"
```
