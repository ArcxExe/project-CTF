# Collapsible CTF Description Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a participant-side collapse/expand toggle for competition Markdown descriptions on `/participant/competition` and `/participant/ctf`, persisted per competition in `localStorage`.

**Architecture:** Introduce a single reusable `CollapsibleDescription` component in `frontend/src/shared/ui/` that wraps `MarkdownContent`, renders an accessible toggle button (`Скрыть описание` / `Показать описание` with `ChevronUp` / `ChevronDown`), and persists hidden competition IDs as a JSON string array under one `localStorage` key. Reuse it in `ParticipantCompetitionPage` and `ParticipantCtfPage`.

**Tech Stack:** React 18, TypeScript, Tailwind CSS, `lucide-react`, Vitest, React Testing Library.

**Spec:** [2026-12-19-collapsible-ctf-description-design.md](file:///home/arcx/code/project-CTF/docs/superpowers/specs/2026-12-19-collapsible-ctf-description-design.md)

## Global Constraints

- Frontend only: no backend, API, or database changes.
- No admin setting for globally hiding descriptions.
- Empty or whitespace-only descriptions render neither the toggle button nor the description container.
- Default state is expanded (`isHidden = false`).
- Exact toggle copy: `Скрыть описание` (when visible, `ChevronUp`) and `Показать описание` (when hidden, `ChevronDown`).
- Accessibility: button has `type="button"`, `aria-expanded={!isHidden}`, and `aria-controls` pointing to the description wrapper `id`.
- Exact `localStorage` key: `ctf-hidden-competition-descriptions` storing a JSON array of competition ID strings; do not clear on logout.
- Storage read/write failures and corrupt JSON safely fall back to expanded without throwing.
- Preserve existing layout of headings, badges, and `CompetitionCountdown` on mobile and desktop, and keep existing `ParticipantCtfPage.test.tsx` passing.

## Review Focus

- Empty or whitespace-only `description` (e.g. `""`, `"   \n  "`, `null`, `undefined`) renders nothing — no dangling toggle button.
- Corrupt JSON or non-array value (e.g. `"{bad"`, `"123"`, `{"a":1}`, `[123, null]`) in `localStorage` does not crash and defaults to expanded.
- `localStorage.getItem` / `setItem` throwing (quota exceeded or restricted storage) still allows in-memory toggling without throwing.
- Two competitions mounted simultaneously toggle independently by `storageKey` (competition `id`) and persist across remounts.
- Changing `storageKey` on an already-mounted component instance refreshes the collapsed state from `localStorage` for the new competition ID.

---

### Task 1: Create `CollapsibleDescription` component

**Files:**
- Create: `frontend/src/shared/ui/CollapsibleDescription/CollapsibleDescription.tsx`
- Test: `frontend/src/shared/ui/CollapsibleDescription/CollapsibleDescription.test.tsx`

**Interfaces:**
- Consumes: `MarkdownContent` from `@/shared/ui/MarkdownContent/MarkdownContent`, `cn` from `@/shared/lib/cn`, `ChevronDown` and `ChevronUp` from `lucide-react`.
- Produces:
  ```ts
  export const HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY = "ctf-hidden-competition-descriptions";

  export interface CollapsibleDescriptionProps {
    storageKey: string;
    content?: string | null;
    compact?: boolean;
    className?: string;
  }

  export const CollapsibleDescription: (props: CollapsibleDescriptionProps) => JSX.Element | null;
  ```

- [ ] **Step 1: Write the failing unit tests in `frontend/src/shared/ui/CollapsibleDescription/CollapsibleDescription.test.tsx`**

Cover these test cases (clearing `localStorage` in `beforeEach` and restoring spies in `afterEach`):
- `returns null for empty, whitespace-only, or missing content` (`content={""}`, `"   \n "`, `null`, `undefined` -> `container` is empty, no button).
- `renders description expanded by default and toggles visibility with aria attributes` (asserts button `"Скрыть описание"` has `aria-expanded="true"` and `aria-controls` matching the wrapper containing the description text; after click asserts button `"Показать описание"` has `aria-expanded="false"` and description text is absent; after second click asserts expanded again).
- `persists collapsed state per storageKey across remounts` (collapse `"comp-1"`, keep `"comp-2"` open; unmount and remount both -> `"comp-1"` stays collapsed, `"comp-2"` stays open, `localStorage.getItem(HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY)` equals `JSON.stringify(["comp-1"])`; expanding `"comp-1"` removes it from the stored array).
- `falls back to expanded when localStorage contains corrupt JSON or non-array data` (seed `"{bad"`, `"123"`, `'{"a":true}'`, `"[1, null]"` -> renders expanded without throwing).
- `still toggles in memory when localStorage throws` (spy on `Storage.prototype.getItem` and `Storage.prototype.setItem` to throw `new Error("blocked")` -> renders expanded and toggles to hidden and back without throwing).
- `updates collapsed state when storageKey prop changes` (seed `["comp-b"]`; render with `storageKey="comp-a"` -> expanded; rerender with `storageKey="comp-b"` -> collapsed).

- [ ] **Step 2: Run the unit test to verify it fails**

Run (from `frontend/`): `npx vitest run src/shared/ui/CollapsibleDescription/CollapsibleDescription.test.tsx`
Expected: FAIL because `CollapsibleDescription.tsx` does not exist yet.

- [ ] **Step 3: Implement `CollapsibleDescription` in `frontend/src/shared/ui/CollapsibleDescription/CollapsibleDescription.tsx`**

- Define helper functions `readHiddenIds(): Set<string>` and `writeHiddenIds(ids: ReadonlySet<string>): void` inside the module using `HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY`.
  - `readHiddenIds` returns an empty `Set` if `typeof window === "undefined"`, storage throws, JSON parsing fails, or parsed value is not an array; filters elements to `typeof item === "string"`.
  - `writeHiddenIds` writes `JSON.stringify(Array.from(ids))` inside a `try/catch` that ignores errors.
- In `CollapsibleDescription`:
  - Compute `const hasContent = Boolean(content && content.trim());`
  - Initialize `isHidden` state with `() => readHiddenIds().has(storageKey)` and sync via `useEffect(() => { setIsHidden(readHiddenIds().has(storageKey)); }, [storageKey]);`
  - Generate `contentId` with `useId()`.
  - If `!hasContent`, return `null` (after hooks).
  - Toggle button styling matching the compact inline action style in `ParticipantCtfPage.tsx`:
    `"inline-flex min-h-[32px] items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"`
  - Render `<div className={cn("min-w-0", className)}>` containing the toggle button (`Скрыть описание` + `<ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />` when open, `Показать описание` + `<ChevronDown ... />` when hidden) and, when `!isHidden`, `<div id={contentId} className="mt-1"><MarkdownContent content={content} compact={compact} /></div>`.
  - On toggle click: compute `next = !isHidden`, call `setIsHidden(next)`, read current hidden set via `readHiddenIds()`, add or delete `storageKey`, and call `writeHiddenIds(ids)`.

- [ ] **Step 4: Run the unit test to verify it passes**

Run (from `frontend/`): `npx vitest run src/shared/ui/CollapsibleDescription/CollapsibleDescription.test.tsx`
Expected: PASS (all 6 test cases green).

---

### Task 2: Integrate into `ParticipantCompetitionPage` and `ParticipantCtfPage`

**Files:**
- Modify: `frontend/src/pages/ParticipantPages.tsx:311-313` (plus import)
- Modify: `frontend/src/pages/ParticipantCtfPage.tsx:650-654` (plus import)
- Modify: `frontend/src/pages/ParticipantCtfPage.test.tsx`
- Create: `frontend/src/pages/ParticipantCompetitionPage.test.tsx`

**Interfaces:**
- Consumes: `CollapsibleDescription` and `HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY` from `@/shared/ui/CollapsibleDescription/CollapsibleDescription`.

- [ ] **Step 1: Add failing integration tests**

- In `frontend/src/pages/ParticipantCtfPage.test.tsx`:
  - Call `localStorage.clear()` in `beforeEach`.
  - Add test `toggles competition description visibility independently and persists across remounts`:
    - Render two active competitions (`c1`, `c2`) with tasks and distinct descriptions.
    - Click `"Скрыть описание"` for the first competition (scoped to its header container or via `getAllByRole("button", { name: "Скрыть описание" })[0]`).
    - Assert first description is hidden, second description is still visible.
    - Unmount and re-render `ParticipantCtfPage` -> assert first description remains hidden (button `"Показать описание"` visible), second stays expanded.
    - Click `"Показать описание"` -> assert first description is visible again.
- Create `frontend/src/pages/ParticipantCompetitionPage.test.tsx`:
  - Mock `competitionsApi.getAll` and `testsApi.getPublished`.
  - Call `localStorage.clear()` in `beforeEach`.
  - Test `allows hiding and restoring competition description on ParticipantCompetitionPage with persistence`:
    - Render two competitions with distinct descriptions (and verify `"Страница соревнования"` / `"Соревнования"` renders).
    - Hide first competition's description -> assert first is hidden, second remains visible.
    - Unmount and re-render -> assert first remains hidden, second remains visible.
    - Restore first competition's description -> assert both visible.
  - Test `does not render description toggle when description is empty or whitespace`.

- [ ] **Step 2: Run page tests to verify new tests fail**

Run (from `frontend/`): `npx vitest run src/pages/ParticipantCtfPage.test.tsx src/pages/ParticipantCompetitionPage.test.tsx`
Expected: FAIL because neither page renders `CollapsibleDescription` yet.

- [ ] **Step 3: Wire `CollapsibleDescription` into both pages**

- In `frontend/src/pages/ParticipantPages.tsx`:
  - Import `CollapsibleDescription` from `@/shared/ui/CollapsibleDescription/CollapsibleDescription`.
  - Replace lines 311–313 (`{competition.description && (<MarkdownContent content={competition.description} compact />)}`) with:
    ```tsx
    <CollapsibleDescription
      storageKey={competition.id}
      content={competition.description}
      compact
    />
    ```
  - Keep `MarkdownContent` import if still used elsewhere in `ParticipantPages.tsx` (lines 503, 820 use it).
- In `frontend/src/pages/ParticipantCtfPage.tsx`:
  - Import `CollapsibleDescription` from `@/shared/ui/CollapsibleDescription/CollapsibleDescription`.
  - Replace lines 650–654 (`{competition.description && (<div className="mt-1"><MarkdownContent content={competition.description} compact /></div>)}`) with:
    ```tsx
    <CollapsibleDescription
      className="mt-1"
      storageKey={competition.id}
      content={competition.description}
      compact
    />
    ```
  - Remove unused `MarkdownContent` import from `ParticipantCtfPage.tsx` (it is only used on line 652).

- [ ] **Step 4: Run tests and production build verification**

Run (from `frontend/`):
- `npm test`
- `npm run build`
Expected: All Vitest suites pass and `tsc -b && vite build` succeeds with exit code 0.

- [ ] **Step 5: Commit changes**

Check `git status` and `git diff`, stage only task-related files (spec, plan, component + tests, modified pages + tests), and create a Conventional Commit (e.g. `feat(frontend): add collapsible CTF description toggle`). Do not push.
