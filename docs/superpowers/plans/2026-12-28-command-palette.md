# Command Palette (`Ctrl+K` / `⌘K`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a keyboard-driven command palette (`Ctrl+K` / `⌘K`, plus Russian layout `KeyK` and UI trigger button) to quickly jump to any navigation section, student, group, competition, or task for both admins and participants.

**Architecture:** Build a focused `frontend/src/features/command-palette/` feature with pure filtering/ranking helpers, a lazy TTL-cached client-side search index using existing API services (`Promise.allSettled`, zero backend changes), and a `@radix-ui/react-dialog` modal mounted inside `RoleLayout` in `AppLayout.tsx`. Selecting an admin entity navigates to the corresponding list page with `?search=<query>`, and the 4 admin pages sync their search state from the URL safely (guarding against routerless unit tests).

**Tech Stack:** React 18, TypeScript, React Router v6, `@radix-ui/react-dialog`, `lucide-react`, Tailwind CSS, Vitest + Testing Library.

**Spec:** [2026-12-28-command-palette-design.md](../specs/2026-12-28-command-palette-design.md)

## Global Constraints

- Zero backend or database changes; reuse only existing frontend API services.
- Do not add new npm dependencies (build modal on already installed `@radix-ui/react-dialog`).
- Respect role boundaries strictly: participants must never trigger `/api/admin/*` calls or receive student/group items.
- Use `Promise.allSettled` so failure of one entity API does not break other categories or navigation links.
- Cache fetched entity index in memory with a 60-second TTL, invalidated when `userId` or `role` changes.
- Detect `Ctrl+K` / `⌘K` via `(event.ctrlKey || event.metaKey) && (event.code === "KeyK" || event.key.toLowerCase() === "k")` so Russian keyboard layout (`Ctrl+Л`) works too.
- Trigger in `RoleLayout` must be a `<button>` (not a link), keeping `AppLayout.test.tsx`'s 18-link assertion intact.
- Do not touch unrelated dirty files in `frontend/src/features/seasonal/`.
- All pages reading `?search=` must tolerate rendering outside a `<Router>` (using `useInRouterContext()` or equivalent safe helper).
- Support all 4 themes via existing Tailwind semantic tokens (`bg-surface`, `bg-muted`, `bg-surface-hover`, `border-border`, `text-foreground`, `text-muted-foreground`, `text-primary`, `ring-ring`).

## Review Focus

- **Russian keyboard layout (`Ctrl+Л` / `⌘Л`)**: pressing `Ctrl` with `code: "KeyK"` and `key: "л"` must open/toggle the palette just like `key: "k"`.
- **Participant navigating with zero admin API calls**: opening the palette as a participant must call only `competitionsApi.getAll({ includeTasks: false })` and `challengesApi.getAll()`, never `studentsApi`, `groupsApi`, or `adminCompetitionsApi`.
- **Partial API failure**: when one API rejects (e.g. `studentsApi.getAll()` fails), groups, competitions, tasks, and pages still appear, plus a concise warning banner names the failed section(s).
- **Re-navigating to the same admin page with a different `?search=`**: when already on `/admin/students?search=Иванов` and selecting `Петров` via `Ctrl+K`, the search input updates to `Петров` (and clearing the input manually afterwards is not overwritten until URL search changes again).
- **Routerless unit test rendering**: rendering `StudentsPage`, `AdminGroupsPage`, `AdminTasksPage`, or `CompetitionsPage` without a `<MemoryRouter>` must not throw.

---

## File Structure

- Create: `frontend/src/features/command-palette/model/commandPaletteTypes.ts` — item, group, category, and index state types.
- Create: `frontend/src/features/command-palette/lib/filterItems.ts` — normalization, multi-token matching, prefix-over-substring ranking, per-category limit.
- Create: `frontend/src/features/command-palette/lib/filterItems.test.ts` — unit tests for filtering and ranking.
- Create: `frontend/src/features/command-palette/model/searchIndex.ts` — lazy TTL-cached loader (`60_000` ms) with `Promise.allSettled`, user/role isolation, and entity-to-item mapping.
- Create: `frontend/src/features/command-palette/model/searchIndex.test.ts` — unit tests for admin/participant isolation, caching, TTL expiry, user switch reset, and partial failures.
- Create: `frontend/src/features/command-palette/ui/CommandPalette.tsx` — Radix Dialog UI, global hotkey listener, trigger button export, keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Esc`), auto-scroll, loading/empty/partial-error states.
- Create: `frontend/src/features/command-palette/ui/CommandPalette.test.tsx` — component tests for hotkey (`k` and Russian `KeyK`/`л`), keyboard navigation, empty state, partial error banner, new-window page items, and participant/admin navigation targets.
- Create: `frontend/src/shared/lib/useUrlSearchQuery.ts` — tiny safe hook returning the current URL `search` query param (`""` outside a Router).
- Create: `frontend/src/shared/lib/useUrlSearchQuery.test.ts` — tests inside Router, on param change, and outside Router.
- Modify: `frontend/src/widgets/AppLayout/AppLayout.tsx` — mount `CommandPalette` in `RoleLayout`, place desktop trigger button in `aside` and compact icon trigger in mobile `header` (and desktop `header` for participant if needed), pass role-scoped nav groups (plus `/participant/notifications` for participants).
- Modify: `frontend/src/widgets/AppLayout/AppLayout.test.tsx` — verify trigger button renders and `Ctrl+K` opens palette without breaking existing nav-link assertions.
- Modify: `frontend/src/pages/StudentsPage.tsx` — sync `search` state from `useUrlSearchQuery()`.
- Modify: `frontend/src/pages/CompetitionsPage.tsx` — sync `filters.search` state from `useUrlSearchQuery()`.
- Modify: `frontend/src/pages/AdminPages.tsx` — sync `search` state from `useUrlSearchQuery()` in `AdminGroupsPage` and `AdminTasksManagerPage`.
- Test: add `?search=` sync tests in `StudentsPage.test.tsx`, `CompetitionsPage.test.tsx`, `AdminGroupsPage.test.tsx`, and `AdminTasksPage.test.tsx`.

---

### Task 1: Types and pure filtering/ranking (`filterItems`)

**Files:**
- Create: `frontend/src/features/command-palette/model/commandPaletteTypes.ts`
- Create: `frontend/src/features/command-palette/lib/filterItems.ts`
- Test: `frontend/src/features/command-palette/lib/filterItems.test.ts`

**Interfaces:**
- Produces:
  - `export type CommandCategory = "page" | "student" | "group" | "competition" | "task";`
  - `export interface CommandItem { id: string; category: CommandCategory; title: string; subtitle?: string; keywords?: string[]; to: string; newWindow?: boolean; sectionLabel?: string; }`
  - `export interface CommandGroup { category: CommandCategory; label: string; items: CommandItem[]; }`
  - `export const CATEGORY_LABELS: Record<CommandCategory, string>;`
  - `export const CATEGORY_ORDER: readonly CommandCategory[];`
  - `export const filterCommandItems = (items: readonly CommandItem[], query: string, options?: { perCategoryLimit?: number; emptyQueryCategories?: readonly CommandCategory[] }): CommandGroup[];`

- [ ] **Step 1: Write `commandPaletteTypes.ts`**

Define `CommandCategory`, `CommandItem`, `CommandGroup`, `CATEGORY_ORDER = ["page", "student", "group", "competition", "task"]`, and Russian `CATEGORY_LABELS` (`page: "Разделы"`, `student: "Студенты"`, `group: "Группы"`, `competition: "Соревнования"`, `task: "Задания"`). Also define `SearchIndexSnapshot` (`items: CommandItem[]`, `errors: string[]`, `loadedAt: number`).

- [ ] **Step 2: Write failing tests in `filterItems.test.ts`**

```ts
describe("filterCommandItems", () => {
  it("returns only pages when query is empty or whitespace", () => {
    // pages + students + groups in input -> only "page" group returned, all pages kept
  });

  it("matches case-insensitively across title, subtitle, and keywords with multi-token queries", () => {
    // query "иван иб-21" matches student { title: "Иванов Иван", subtitle: "ИБ-21 • STD-10" }
  });

  it("ranks exact title match above prefix match above substring match", () => {
    // input order: ["СуперCTF", "CTF", "CTF 2026"] with query "ctf" -> ["CTF", "CTF 2026", "СуперCTF"]
  });

  it("limits results per entity category (default 6) while keeping all matching categories ordered", () => {
    // 10 matching students -> group.items.length === 6
  });

  it("returns empty array when nothing matches", () => {
    // query "несуществующий_запрос" -> []
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/features/command-palette/lib/filterItems.test.ts`
Expected: FAIL because `filterItems.ts` does not exist.

- [ ] **Step 4: Implement `filterItems.ts`**

Implement `normalizeQuery`, token splitting on whitespace (every token must match the combined searchable string of `title`, `subtitle`, `sectionLabel`, and `keywords`), scoring (`0` exact title, `1` title startsWith full query, `2` all tokens match title prefix/word boundary, `3` title includes full query, `4` combined text matches all tokens; tie-break by `title.localeCompare(b, "ru")`), default `perCategoryLimit = 6`, default `emptyQueryCategories = ["page"]`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd frontend && npx vitest run src/features/command-palette/lib/filterItems.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add frontend/src/features/command-palette/model/commandPaletteTypes.ts frontend/src/features/command-palette/lib/filterItems.ts frontend/src/features/command-palette/lib/filterItems.test.ts
git commit -m "feat(frontend): add command palette types and filtering helpers"
```

---

### Task 2: Lazy TTL-cached search index (`searchIndex.ts`)

**Files:**
- Create: `frontend/src/features/command-palette/model/searchIndex.ts`
- Test: `frontend/src/features/command-palette/model/searchIndex.test.ts`

**Interfaces:**
- Consumes: `CommandItem`, `SearchIndexSnapshot` from `commandPaletteTypes.ts`; `studentsApi`, `groupsApi`, `adminCompetitionsApi`, `competitionsApi`, `challengesApi`.
- Produces:
  - `export const SEARCH_INDEX_TTL_MS = 60_000;`
  - `export interface SearchIndexScope { userId: string; role: "admin" | "participant"; }`
  - `export const loadCommandSearchIndex = (scope: SearchIndexScope, options?: { force?: boolean; now?: number }): Promise<SearchIndexSnapshot>;`
  - `export const resetCommandSearchIndexCache = (): void;`
  - `export const mapStudentToCommandItem = (student: Student): CommandItem;`
  - `export const mapGroupToCommandItem = (group: Group): CommandItem;`
  - `export const mapCompetitionToCommandItem = (comp: Competition, role: "admin" | "participant"): CommandItem;`
  - `export const mapTaskToCommandItem = (task: Challenge, role: "admin" | "participant"): CommandItem;`

Mapping rules:
- Admin student: `title: student.fullName`, `subtitle: [student.group, student.studentCode || student.nickname].filter(Boolean).join(" • ")`, `keywords: [student.studentCode, student.nickname, student.email, student.stream, student.group].filter(Boolean)`, `to: /admin/students?search=${encodeURIComponent(student.fullName || student.studentCode || "")}`.
- Admin group: `title: group.name`, `to: /admin/groups?search=${encodeURIComponent(group.name)}`.
- Competition:
  - admin: `to: /admin/competitions?search=${encodeURIComponent(comp.title)}`, `subtitle: statusLabel`.
  - participant: `to: /participant/competitions/${encodeURIComponent(comp.id)}`, `subtitle: statusLabel`.
- Task:
  - admin: `to: /admin/tasks?search=${encodeURIComponent(task.title)}`, `subtitle: [task.taskCode, task.category, `${task.baseScore} б.`].filter(Boolean).join(" • ")`, `keywords: [task.taskCode, task.category, task.bankId, task.pool].filter(Boolean)`.
  - participant: `to: /participant/tasks/${encodeURIComponent(task.id)}`, `subtitle: [task.category, `${task.baseScore} б.`].filter(Boolean).join(" • ")`.

- [ ] **Step 1: Write failing tests in `searchIndex.test.ts`**

```ts
describe("loadCommandSearchIndex", () => {
  it("fetches students, groups, admin competitions, and tasks for admin", async () => {
    // asserts all 4 admin services called, maps URLs to /admin/*?search=...
  });

  it("fetches only public competitions and challenges for participant (never admin APIs)", async () => {
    // asserts competitionsApi.getAll({ includeTasks: false }) and challengesApi.getAll() called
    // asserts studentsApi.getAll, groupsApi.getAll, adminCompetitionsApi.getAll NOT called
    // maps URLs to /participant/competitions/:id and /participant/tasks/:id
  });

  it("reuses cached snapshot within 60s TTL and refreshes after TTL expires", async () => {
    // call with now=1000, now=59_999 (same call count), now=61_001 (refetched)
  });

  it("invalidates cache when userId or role changes", async () => {
    // call for user a1/admin, then user u2/participant -> refetches and drops admin items
  });

  it("preserves successful categories and reports failed category names when one API rejects", async () => {
    // studentsApi.getAll rejects; groups, competitions, tasks still returned; errors contains "Студенты"
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/features/command-palette/model/searchIndex.test.ts`
Expected: FAIL because `searchIndex.ts` does not exist.

- [ ] **Step 3: Implement `searchIndex.ts`**

Use module-level cache `{ key: string; snapshot: SearchIndexSnapshot } | null` and an `inFlight` promise keyed by `${scope.userId}:${scope.role}` to deduplicate concurrent opens. Use `Promise.allSettled` for each role's fetch list, collecting human-readable failed labels (`"Студенты"`, `"Группы"`, `"Соревнования"`, `"Задания"`). Do not cache forever if all requests failed (still store timestamp so a failed open doesn't spam, or only cache partial/success — keep TTL 60s for simplicity unless `force: true`).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd frontend && npx vitest run src/features/command-palette/model/searchIndex.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/features/command-palette/model/searchIndex.ts frontend/src/features/command-palette/model/searchIndex.test.ts
git commit -m "feat(frontend): add lazy TTL-cached command palette search index"
```

---

### Task 3: Safe URL query hook (`useUrlSearchQuery`) and admin page `?search=` sync

**Files:**
- Create: `frontend/src/shared/lib/useUrlSearchQuery.ts`
- Test: `frontend/src/shared/lib/useUrlSearchQuery.test.ts`
- Modify: `frontend/src/pages/StudentsPage.tsx` (near `search` state)
- Modify: `frontend/src/pages/CompetitionsPage.tsx` (near `filters` state)
- Modify: `frontend/src/pages/AdminPages.tsx` (in `AdminGroupsPage` and `AdminTasksManagerPage`)
- Test: `frontend/src/pages/StudentsPage.test.tsx`, `frontend/src/pages/CompetitionsPage.test.tsx`, `frontend/src/pages/AdminGroupsPage.test.tsx`, `frontend/src/pages/AdminTasksPage.test.tsx`

**Interfaces:**
- Produces: `export const useUrlSearchQuery = (paramName = "search"): string;` — returns `""` when outside a Router (`useInRouterContext() === false`), otherwise reads `new URLSearchParams(useLocation().search).get(paramName) ?? ""`.

Wait — React hooks rule: we cannot call `useLocation()` conditionally! So implement two tiny wrappers or read via a small helper component? Better: split `useUrlSearchQuery` or use `useContext(UNSAFE_LocationContext)`? Simplest, 100% idiomatic, zero conditional hooks: check `useInRouterContext()` in a small hook isn't safe for conditional `useLocation()`, whereas calling `useContext` on `UNSAFE_LocationContext` OR checking `typeof window !== "undefined"` when not in router IS safe! Wait — in `react-router-dom` v6, `UNSAFE_LocationContext` is always imported and callable unconditionally, returning `null` outside a Router and `{ location }` inside a Router! Let's verify in Step 2 with a unit test (inside `MemoryRouter` and outside any Router). Actually, let's check if `AdminPages.tsx` already handles `useInRouterContext()` — let's keep `useUrlSearchQuery` clean and test both modes directly.

- [ ] **Step 1: Write failing tests in `useUrlSearchQuery.test.ts`**

Test:
1. Returns `""` when rendered outside any Router (does not throw).
2. Returns decoded value of `?search=...` inside `MemoryRouter`.
3. Updates when router navigates from `/admin/students?search=Иванов` to `/admin/students?search=Петров`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/shared/lib/useUrlSearchQuery.test.ts`
Expected: FAIL because file does not exist.

- [ ] **Step 3: Implement `useUrlSearchQuery.ts`**

Use `UNSAFE_LocationContext` from `react-router-dom` via `useContext` (always unconditional, returns `location?.search` inside any Router and `""` outside a Router). Parse with `new URLSearchParams(search).get(paramName) ?? ""`.

- [ ] **Step 4: Run `useUrlSearchQuery.test.ts`**

Run: `cd frontend && npx vitest run src/shared/lib/useUrlSearchQuery.test.ts`
Expected: PASS

- [ ] **Step 5: Wire `useUrlSearchQuery()` into `StudentsPage.tsx`, `CompetitionsPage.tsx`, `AdminGroupsPage`, and `AdminTasksManagerPage`**

On each of the 4 pages:
- Track `const urlSearch = useUrlSearchQuery();` and initialize search state from `urlSearch`.
- Add a `useEffect` that updates local search state only when `urlSearch` actually changes from its previous value (`prevUrlSearchRef`), so manually clearing the search box on the page is never overwritten by a stale `?search=` param, while navigating to `/admin/students?search=Петров` while already on `/admin/students?search=Иванов` updates the input immediately.
  - `StudentsPage`: `setSearch(urlSearch)`
  - `AdminGroupsPage`: `setSearch(urlSearch)`
  - `AdminTasksManagerPage`: `setSearch(urlSearch)`
  - `CompetitionsPage`: `setFilters((current) => ({ ...current, search: urlSearch }))`

- [ ] **Step 6: Add focused `?search=` sync tests**

Add one concise test to each of `StudentsPage.test.tsx`, `CompetitionsPage.test.tsx`, `AdminGroupsPage.test.tsx`, and `AdminTasksPage.test.tsx` verifying that initial `?search=...` populates the search input and filters visible items.

- [ ] **Step 7: Run affected page tests**

Run: `cd frontend && npx vitest run src/shared/lib/useUrlSearchQuery.test.ts src/pages/StudentsPage.test.tsx src/pages/CompetitionsPage.test.tsx src/pages/AdminGroupsPage.test.tsx src/pages/AdminTasksPage.test.tsx`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add frontend/src/shared/lib/useUrlSearchQuery.ts frontend/src/shared/lib/useUrlSearchQuery.test.ts frontend/src/pages/StudentsPage.tsx frontend/src/pages/CompetitionsPage.tsx frontend/src/pages/AdminPages.tsx frontend/src/pages/StudentsPage.test.tsx frontend/src/pages/CompetitionsPage.test.tsx frontend/src/pages/AdminGroupsPage.test.tsx frontend/src/pages/AdminTasksPage.test.tsx
git commit -m "feat(frontend): sync admin list search inputs from URL query"
```

---

### Task 4: `CommandPalette` UI component and `AppLayout` integration

**Files:**
- Create: `frontend/src/features/command-palette/ui/CommandPalette.tsx`
- Test: `frontend/src/features/command-palette/ui/CommandPalette.test.tsx`
- Modify: `frontend/src/widgets/AppLayout/AppLayout.tsx`
- Test: `frontend/src/widgets/AppLayout/AppLayout.test.tsx`

**Interfaces:**
- Consumes: `CommandItem`, `CommandGroup` from `commandPaletteTypes.ts`; `filterCommandItems` from `filterItems.ts`; `loadCommandSearchIndex`, `SearchIndexScope` from `searchIndex.ts`.
- Produces:
  - `export const isMacPlatform = (): boolean;`
  - `export const CommandPaletteTrigger = ({ onClick, variant, className }: { onClick: () => void; variant?: "full" | "icon"; className?: string }) => JSX.Element;`
  - `export interface CommandPaletteProps { open: boolean; onOpenChange: (open: boolean) => void; pages: CommandItem[]; scope: SearchIndexScope | null; }`
  - `export const CommandPalette = (props: CommandPaletteProps) => JSX.Element;`

Behavioral details:
- Global `keydown` listener inside `CommandPalette`: when `(event.ctrlKey || event.metaKey) && (event.code === "KeyK" || event.key.toLowerCase() === "k")` (and `!event.altKey && !event.shiftKey`), calls `event.preventDefault()` and toggles `onOpenChange(!open)`.
- On open: clears query, resets `activeIndex = 0`, focuses search input, and triggers `loadCommandSearchIndex(scope)` if `scope` is present.
- Renders grouped results via `@radix-ui/react-dialog` (`Dialog.Portal`, `Dialog.Overlay`, `Dialog.Content` with `Dialog.Title` sr-only or subtle heading).
- Shows subtle spinner/status when loading entities in background (`Загружаем данные...`), without hiding page navigation items.
- Shows concise warning banner when `errors.length > 0` (e.g. `Не удалось загрузить: Студенты`).
- Shows `Ничего не найдено` when query is non-empty, not loading, and `flatItems.length === 0`.
- Keyboard inside input: `ArrowDown` / `ArrowUp` cycle `activeIndex` through flattened items (with `scrollIntoView({ block: "nearest" })`), `Enter` activates selected item, `Esc` closes via Radix Dialog.
- Mouse hover updates `activeIndex`; clicking selects item.
- Activation: if `item.newWindow`, calls `window.open(item.to, "_blank", "noopener")`; otherwise calls `navigate(item.to)`. Always closes palette (`onOpenChange(false)`).
- Footer hints: `↑↓ выбор`, `Enter перейти`, `Esc закрыть`.
- In `AppLayout.tsx`:
  - `RoleLayout` accepts `role: "admin" | "participant"` (passed by `AdminLayout` and `ParticipantLayout`).
  - Converts `groups` nav items into `CommandItem[]` (for participant, also appends `/participant/notifications` «Уведомления» if not already present).
  - Places `<CommandPaletteTrigger variant="full" />` inside desktop `aside` right below the brand header, and `<CommandPaletteTrigger variant="icon" />` inside mobile `header` (right before `NotificationBell` / theme toggles).
  - Passes `scope={currentUser ? { userId: currentUser.id, role } : null}` to `<CommandPalette />`.

- [ ] **Step 1: Write failing tests in `CommandPalette.test.tsx`**

```ts
describe("CommandPalette", () => {
  it("opens on Ctrl+K, Meta+K, and Russian layout Ctrl+Л (code KeyK)", async () => {
    // fireEvent.keyDown(window, { ctrlKey: true, code: "KeyK", key: "л" }) -> dialog visible
  });

  it("navigates with ArrowDown/ArrowUp and Enter to the selected item", async () => {
    // ArrowDown moves active index, Enter calls navigate with target route and closes
  });

  it("opens newWindow items in a new tab instead of SPA navigation", async () => {
    // spies on window.open, expects ("/participant/lottery", "_blank", "noopener")
  });

  it("shows empty state when query matches nothing and shows partial error notice when a category fails", async () => {
    // mocks loadCommandSearchIndex returning errors: ["Студенты"] and checks banner text
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/features/command-palette/ui/CommandPalette.test.tsx`
Expected: FAIL because `CommandPalette.tsx` does not exist.

- [ ] **Step 3: Implement `CommandPalette.tsx`**

Keep component clean, accessible (`role="listbox"`, `role="option"`, `aria-selected`, `aria-activedescendant`, `aria-label="Поиск по платформе"`), themed with existing semantic tokens.

- [ ] **Step 4: Run `CommandPalette.test.tsx`**

Run: `cd frontend && npx vitest run src/features/command-palette/ui/CommandPalette.test.tsx`
Expected: PASS

- [ ] **Step 5: Integrate `CommandPalette` and triggers into `AppLayout.tsx` and update `AppLayout.test.tsx`**

Add a test in `AppLayout.test.tsx` verifying:
- trigger button (`Поиск...` / `aria-label="Открыть быстрый поиск"`) is present;
- pressing `Ctrl+K` opens the command palette listing admin pages (or participant pages without calling admin APIs).

- [ ] **Step 6: Run full frontend test suite and production build**

Run: `cd frontend && npm test && npm run build`
Expected: All Vitest tests PASS and `tsc -b && vite build` succeeds with zero errors.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/features/command-palette/ui/CommandPalette.tsx frontend/src/features/command-palette/ui/CommandPalette.test.tsx frontend/src/widgets/AppLayout/AppLayout.tsx frontend/src/widgets/AppLayout/AppLayout.test.tsx
git commit -m "feat(frontend): add Ctrl+K command palette to app layout"
```

---

## Self-Review Check

1. **Spec coverage:** Hotkey `Ctrl+K`/`⌘K` + `KeyK` (Russian `Л`), UI trigger in sidebar and mobile header, Radix Dialog, zero new deps, zero backend changes, role separation (admin 4 APIs vs participant 2 public APIs), `Promise.allSettled` partial errors, 60s TTL cache invalidated on user/role change, 4 admin pages `?search=` sync with routerless guard, participant direct links `/participant/competitions/:id` and `/participant/tasks/:id`, `newWindow` handling for Додеп, `/participant/notifications` included for participants. All covered.
2. **Type consistency:** `CommandCategory`, `CommandItem`, `CommandGroup`, `SearchIndexSnapshot`, `SearchIndexScope`, `filterCommandItems`, `loadCommandSearchIndex`, `useUrlSearchQuery`, `CommandPalette`, `CommandPaletteTrigger` match across all tasks.
3. **Review Focus:** All 5 edge cases (Russian `KeyK`, participant zero admin APIs, partial API failure, re-navigating same page with different `?search=`, routerless rendering) have explicit tests in their owning tasks.
