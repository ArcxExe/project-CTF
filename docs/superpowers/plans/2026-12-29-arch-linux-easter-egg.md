# Arch Linux в браузере (скрытая пасхалка) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Реализовать скрытую пасхалку Arch Linux в браузере (запуск по явным триггерам в `Ctrl+K`, живой `v86` + `xterm.js` терминал на `/arch`, клиентское сохранение состояния в IndexedDB и `.archstate`, собственный защищённый сетевой шлюз `arch-wisp`, конфиги Nginx/Docker/CI/CD и воспроизводимый генератор базового образа `arch-vm/`).

**Architecture:** Фронтенд лениво подгружает WebAssembly-эмулятор `v86` и `xterm.js` в отдельном чанке (`arch-vm-vendor`) на полноэкранном маршруте `/arch` вне `AppLayout`. Базовый raw `ext4` образ Arch Linux 32 раздаётся Nginx по HTTP `Range` без `gzip` из read-only директории `arch-vm-data/` (вне git). Исходящий TCP/UDP-трафик ВМ идёт через WebSocket-шлюз `arch-wisp` (`@mercuryworkshop/wisp-js/server`, лимит 64 МБ ОЗУ), закрытый Nginx `auth_request` на `GET /api/users/me` и SSRF-фильтром после DNS-резолва.

**Tech Stack:** React 18, TypeScript 5.6, Vite 5, Vitest, `v86`, `@xterm/xterm`, `@xterm/addon-fit`, Node.js 24, `@mercuryworkshop/wisp-js`, `ipaddr.js`, Nginx 1.30, Docker / Docker Compose.

**Spec:** [2026-12-29-arch-linux-easter-egg-design.md](file:///home/arcx/code/project-CTF/docs/superpowers/specs/2026-12-29-arch-linux-easter-egg-design.md)

## Global Constraints

- Java-бэкенд и миграции БД не изменяются; авторизация `/ws/arch-wisp/` выполняется через Nginx `auth_request` на существующий `GET /api/users/me` по `HttpOnly`-cookie `ctf_access_token`.
- В `frontend/nginx.conf` и `frontend/40-enable-tls.sh` CSP расширяется точечно: только `'wasm-unsafe-eval'` (запрещён `'unsafe-eval'`), WebSocket (`ws: wss:` в HTTP-конфиге и `wss:` в HTTPS-конфиге), `worker-src 'self' blob:` при необходимости. Оба файла обновляются зеркально.
- `v86` и `@xterm/*` не должны попадать в основной бандл — только lazy-маршрут `/arch` + `manualChunks` (`arch-vm-vendor`).
- Бинарные файлы образа (`arch-vm-data/`) не коммитятся в git и не включаются в CD-архив; на VPS сохраняются между деплоями.
- Контейнер `arch-wisp`: `node:24-alpine`, `USER node`, `init: true`, `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`, `mem_limit: ${ARCH_WISP_MEM_LIMIT:-64m}`, без публикации портов на хост.
- Лимиты подключений: Nginx `limit_conn arch_wisp_perip 40`, сервис `WISP_MAX_CONNECTIONS=64`, `WISP_MAX_STREAMS_PER_CONN=32`.

## Review Focus

1. **Спойлер пасхалки в `Ctrl+K`** (Task 1): запросы `""`, `"а"`, `"ар"`, `"арх"`, `"архив"`, `"аналитика"`, `"a"`, `"ar"`, `"arc"` не должны показывать команду Arch Linux; `"arch"`, `"arch linux"`, `"archlinux"`, `"арч"`, `"арч линукс"`, `"arch btw"`, `"i use arch"` должны её показывать.
2. **Битый / слишком большой заголовок `.archstate` или старая `imageVersion`** (Tasks 2 и 5): повреждённый файл, обрезанный буфер, фейковая длина заголовка > 64 КиБ или несовпадающий `imageVersion` должны отклоняться с понятной ошибкой на русском без падения страницы и без остановки текущей ВМ.
3. **Переполнение квоты IndexedDB (`QuotaExceededError`) и общий ПК в компьютерном классе** (Tasks 3 и 5): при `QuotaExceededError` пользователь получает понятное предупреждение с предложением скачать `.archstate`; снапшоты разных `userId` в одном браузере полностью изолированы.
4. **Обход SSRF и DNS rebinding в `arch-wisp`** (Task 6): блокировка `127.0.0.1`, `::1`, `::ffff:127.0.0.1`, `::ffff:169.254.169.254`, `169.254.169.254`, `10.0.0.1`, `172.17.0.2`, `192.168.1.1`, `100.64.0.1`, одноуровневых имён (`postgres`, `backend`, `localhost`, `localhost.`), `.local`/`.internal`, домена, резолвящегося в приватный IP, и порта `25`.
5. **Nginx HTTP `Range` + security-заголовки + протухшая 30-минутная сессия** (Tasks 5 и 7): `/arch-vm/` отдаётся с `gzip off`, `Accept-Ranges: bytes` и сохранёнными security-заголовками (включая `Strict-Transport-Security` в TLS-конфиге); перед стартом и перед ручным переподключением Wisp вызывается `authApi.getCurrentUser()`.

## File Structure

- **Command palette trigger:** `frontend/src/features/command-palette/model/commandPaletteTypes.ts`, `frontend/src/features/command-palette/lib/filterItems.ts`, `frontend/src/features/command-palette/ui/CommandPalette.tsx`, `frontend/src/widgets/AppLayout/AppLayout.tsx` (+ existing tests).
- **Arch VM core:** `frontend/src/features/arch-vm/model/archVmTypes.ts`, `frontend/src/features/arch-vm/lib/archStateCodec.ts`, `frontend/src/features/arch-vm/lib/archSnapshotStore.ts`, `frontend/src/features/arch-vm/lib/archVmConfig.ts`, `frontend/src/features/arch-vm/lib/v86Runtime.ts`, `frontend/src/features/arch-vm/ui/ArchVmTerminal.tsx`.
- **Arch VM page & routing:** `frontend/src/pages/ArchVmPage.tsx`, `frontend/src/pages/ArchVmPage.test.tsx`, `frontend/src/app/router.tsx`.
- **Frontend build & assets:** `frontend/package.json`, `frontend/package-lock.json`, `frontend/scripts/sync-v86-assets.mjs`, `frontend/vite.config.ts`.
- **Wisp relay service:** `arch-wisp/package.json`, `arch-wisp/package-lock.json`, `arch-wisp/ssrf-guard.mjs`, `arch-wisp/server.mjs`, `arch-wisp/Dockerfile`, `arch-wisp/.dockerignore`, `arch-wisp/ssrf-guard.test.mjs`, `arch-wisp/server.test.mjs`.
- **Infra & CI/CD:** `frontend/nginx.conf`, `frontend/40-enable-tls.sh`, `docker-compose.yml`, `docker-compose.prod.yml`, `.github/workflows/ci.yml`, `.github/workflows/cd.yml`, `.gitignore`.
- **Image generator & docs:** `arch-vm/Dockerfile`, `arch-vm/build-image.sh`, `arch-vm/rootfs-overlay/...`, `arch-vm/README.md`, `docs/deployment.md`.

---

### Task 1: Скрытый триггер Arch Linux в командной палитре (`Ctrl+K`)

**Files:**
- Modify: `frontend/src/features/command-palette/model/commandPaletteTypes.ts`
- Modify: `frontend/src/features/command-palette/lib/filterItems.ts`
- Modify: `frontend/src/features/command-palette/ui/CommandPalette.tsx`
- Modify: `frontend/src/widgets/AppLayout/AppLayout.tsx`
- Test: `frontend/src/features/command-palette/lib/filterItems.test.ts`
- Test: `frontend/src/features/command-palette/ui/CommandPalette.test.tsx`
- Test: `frontend/src/widgets/AppLayout/AppLayout.test.tsx`

**Interfaces:**
- Produces:
  - `CommandCategory` расширен значением `"easter"` (лейбл `"Терминал"`).
  - `CommandItem.triggerQueries?: readonly string[]` (необязательное поле для скрытых команд).
  - `matchesEasterTrigger(normalizedQuery: string, triggers: readonly string[]): boolean` (экспорт из `filterItems.ts`).
  - `ARCH_EASTER_COMMAND_ITEM: CommandItem` (экспорт из `commandPaletteTypes.ts`, `id: "easter:/arch"`, `category: "easter"`, `title: "Запустить Arch Linux"`, `subtitle: "Полноценный Arch Linux в браузере"`, `to: "/arch"`, `triggerQueries: ["arch", "arch linux", "archlinux", "арч", "арч линукс", "arch btw", "i use arch"]`).

- [ ] **Step 1: Write failing tests in `filterItems.test.ts`, `CommandPalette.test.tsx`, and `AppLayout.test.tsx`**

В `filterItems.test.ts` добавить проверку анти-спойлера и точных триггеров:
```ts
it("hides easter items on empty query and non-trigger prefixes like архив or arc", () => {
  const items = [...sampleItems, ARCH_EASTER_COMMAND_ITEM];
  for (const query of ["", "   ", "а", "ар", "арх", "архив", "аналитика", "a", "ar", "arc"]) {
    const ids = filterCommandItems(items, query).flatMap((g) => g.items.map((i) => i.id));
    expect(ids).not.toContain(ARCH_EASTER_COMMAND_ITEM.id);
  }
});

it("shows easter item for explicit Arch triggers regardless of case and extra spaces", () => {
  const items = [...sampleItems, ARCH_EASTER_COMMAND_ITEM];
  for (const query of ["arch", "ARCH Linux", "archlinux", "арч", "арч   линукс", "arch btw", "i use arch"]) {
    const groups = filterCommandItems(items, query);
    expect(groups.flatMap((g) => g.items.map((i) => i.id))).toContain(ARCH_EASTER_COMMAND_ITEM.id);
  }
});
```
В `CommandPalette.test.tsx` проверить: ввод `arch linux` показывает опцию `"Запустить Arch Linux"`, клик/`Enter` переходит на `/arch`; при пустом поиске `"Запустить Arch Linux"` отсутствует.
В `AppLayout.test.tsx` проверить: пункт Arch Linux отсутствует в боковом меню (для обеих ролей), но находится через палитру `Ctrl+K` по запросу `"арч"`.

- [ ] **Step 2: Run tests to verify failure**

Run: `cd frontend && npx vitest run src/features/command-palette src/widgets/AppLayout/AppLayout.test.tsx`
Expected: FAIL (`ARCH_EASTER_COMMAND_ITEM` is not exported / easter item not rendered).

- [ ] **Step 3: Implement category `"easter"`, strict trigger matcher, icon, and wiring**

- В `commandPaletteTypes.ts`: добавить `"easter"` в `CommandCategory`, `CATEGORY_ORDER` (последним), `CATEGORY_LABELS` (`easter: "Терминал"`), добавить `triggerQueries?: readonly string[]` в `CommandItem`, экспортировать `ARCH_EASTER_COMMAND_ITEM`.
- В `filterItems.ts`: оставить `DEFAULT_EMPTY_QUERY_CATEGORIES = ["page"]`. Реализовать `matchesEasterTrigger(normalizedQuery, triggers)`: точное совпадение с любым нормализованным триггером либо совпадение по границе слова (для латиницы запрос начинается с `arch` длиной >= 4, для кириллицы — равен `арч` или начинается с `арч `). Не использовать обычный `scoreItem` для элементов с `triggerQueries` / `category === "easter"`.
- В `CommandPalette.tsx`: добавить `easter: Terminal` (из `lucide-react`) в `CATEGORY_ICONS`.
- В `AppLayout.tsx`: в `buildCommandPages` добавлять `ARCH_EASTER_COMMAND_ITEM` для обеих ролей (`admin` и `participant`), **не** добавляя его в `adminGroups` / `participantGroups`.

- [ ] **Step 4: Run tests to verify pass**

Run: `cd frontend && npx vitest run src/features/command-palette src/widgets/AppLayout/AppLayout.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/features/command-palette frontend/src/widgets/AppLayout/AppLayout.tsx frontend/src/widgets/AppLayout/AppLayout.test.tsx
git commit -m "feat(command-palette): add hidden Arch Linux trigger"
```

---

### Task 2: Типы, сжатие (`gzip`) и бинарный кодек `.archstate` (`ARCHVM01`)

**Files:**
- Create: `frontend/src/features/arch-vm/model/archVmTypes.ts`
- Create: `frontend/src/features/arch-vm/lib/archStateCodec.ts`
- Test: `frontend/src/features/arch-vm/lib/archStateCodec.test.ts`

**Interfaces:**
- Produces:
  - `ArchVmManifest`: `{ imageVersion: string; builtAt: string; diskSizeBytes: number; memorySizeMb: number; kernelUrl: string; initrdUrl: string; diskUrl: string; cmdline: string }`
  - `ArchSnapshotMeta`: `{ userId: string; imageVersion: string; savedAt: string; compressed: boolean; byteLength: number }`
  - `ArchSnapshotRecord`: `ArchSnapshotMeta & { payload: ArrayBuffer }`
  - `ArchStateFileMeta`: `{ version: 1; imageVersion: string; savedAt: string; compressed: boolean }`
  - `ArchStateFormatError extends Error`
  - `compressStateBytes(raw: ArrayBuffer): Promise<{ bytes: Uint8Array; compressed: boolean }>`
  - `decompressStateBytes(bytes: Uint8Array, compressed: boolean): Promise<ArrayBuffer>`
  - `encodeArchStateFile(meta: ArchStateFileMeta, payload: Uint8Array): Blob`
  - `decodeArchStateFile(buffer: ArrayBuffer): { meta: ArchStateFileMeta; payload: Uint8Array }`
  - `buildArchStateFilename(date?: Date): string` (`arch-ctf-YYYY-MM-DD.archstate`)

- [ ] **Step 1: Write failing tests in `archStateCodec.test.ts`**

Проверить:
- Round-trip `encodeArchStateFile` → `decodeArchStateFile` сохраняет `meta` и `payload` байт-в-байт.
- Магический заголовок — первые 8 байт ASCII `ARCHVM01`, затем uint32 BE длина JSON.
- `decodeArchStateFile` выбрасывает `ArchStateFormatError` на русском для: буфера короче 12 байт, неверного магического заголовка, длины метаданных `0` или `> 65536`, обрезанного JSON, неверного `meta.version !== 1`, пустого `meta.imageVersion`.
- `compressStateBytes` / `decompressStateBytes`: при наличии `CompressionStream`/`DecompressionStream` выполняют gzip round-trip (`compressed: true`); при их отсутствии (стаб в тесте) прозрачно делают fallback с `compressed: false`.
- `buildArchStateFilename(new Date("2026-12-29T10:00:00Z"))` возвращает `"arch-ctf-2026-12-29.archstate"`.

- [ ] **Step 2: Run test to verify failure**

Run: `cd frontend && npx vitest run src/features/arch-vm/lib/archStateCodec.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `archVmTypes.ts` and `archStateCodec.ts`**

- Вынести константы `ARCH_STATE_MAGIC = "ARCHVM01"`, `ARCH_STATE_FORMAT_VERSION = 1`, `MAX_METADATA_BYTES = 65536`.
- Валидировать `buffer.byteLength >= 12 + metaLength` через `DataView`, разбирать UTF-8 JSON через `TextDecoder("utf-8", { fatal: true })`, проверять типы полей.
- Использовать `new Blob([magic, lenBuf, metaBytes, payload], { type: "application/octet-stream" })`.

- [ ] **Step 4: Run test to verify pass**

Run: `cd frontend && npx vitest run src/features/arch-vm/lib/archStateCodec.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/features/arch-vm/model/archVmTypes.ts frontend/src/features/arch-vm/lib/archStateCodec.ts frontend/src/features/arch-vm/lib/archStateCodec.test.ts
git commit -m "feat(arch-vm): add .archstate ARCHVM01 binary codec and gzip helpers"
```

---

### Task 3: Клиентское хранилище снапшотов в IndexedDB (`userId`-изоляция)

**Files:**
- Create: `frontend/src/features/arch-vm/lib/archSnapshotStore.ts`
- Test: `frontend/src/features/arch-vm/lib/archSnapshotStore.test.ts`

**Interfaces:**
- Consumes: `ArchSnapshotRecord` from `../model/archVmTypes`.
- Produces:
  - `ARCH_VM_DB_NAME = "ctf-arch-vm"`, `ARCH_VM_STORE_NAME = "snapshots"`, `ARCH_VM_DB_VERSION = 1`.
  - `ArchStorageQuotaError extends Error`.
  - `ArchSnapshotStore`: `{ loadSnapshot(userId: string): Promise<ArchSnapshotRecord | null>; saveSnapshot(record: ArchSnapshotRecord): Promise<void>; deleteSnapshot(userId: string): Promise<void> }`.
  - `createArchSnapshotStore(idb?: IDBFactory): ArchSnapshotStore`.

- [ ] **Step 1: Write failing tests in `archSnapshotStore.test.ts`**

Реализовать лёгкий in-memory mock `IDBFactory` прямо в тестовом файле (без лишних dev-зависимостей) и проверить:
- `saveSnapshot` + `loadSnapshot` сохраняют и читают запись для `user-1`.
- Изоляция по `userId`: запись для `user-1` не видна при `loadSnapshot("user-2")`, а `deleteSnapshot("user-1")` не удаляет запись `user-2`.
- `saveSnapshot` при `DOMException("...", "QuotaExceededError")` отклоняет промис с `ArchStorageQuotaError` и понятным русским сообщением.
- `loadSnapshot` возвращает `null` для отсутствующего ключа.

- [ ] **Step 2: Run test to verify failure**

Run: `cd frontend && npx vitest run src/features/arch-vm/lib/archSnapshotStore.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `archSnapshotStore.ts`**

Открывать БД `ctf-arch-vm` (версия `1`), в `onupgradeneeded` создавать object store `snapshots` с `keyPath: "userId"`. При ошибке записи/транзакции с `name === "QuotaExceededError"` (включая `tx.error`) бросать `ArchStorageQuotaError("Недостаточно места в хранилище браузера. Скачайте файл .archstate, чтобы не потерять прогресс.")`.

- [ ] **Step 4: Run test to verify pass**

Run: `cd frontend && npx vitest run src/features/arch-vm/lib/archSnapshotStore.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/features/arch-vm/lib/archSnapshotStore.ts frontend/src/features/arch-vm/lib/archSnapshotStore.test.ts
git commit -m "feat(arch-vm): add user-scoped IndexedDB snapshot store"
```

---

### Task 4: Конфиг манифеста, адаптер `v86` + `xterm.js`, ассеты рантайма и Vite-чанкинг

**Files:**
- Modify: `frontend/package.json`
- Modify: `frontend/package-lock.json`
- Create: `frontend/scripts/sync-v86-assets.mjs`
- Modify: `frontend/vite.config.ts`
- Modify: `.gitignore` (добавить `frontend/public/arch-vm-runtime/` — копируется из `node_modules`)
- Create: `frontend/src/features/arch-vm/lib/archVmConfig.ts`
- Create: `frontend/src/features/arch-vm/lib/v86Runtime.ts`
- Test: `frontend/src/features/arch-vm/lib/archVmConfig.test.ts`

**Interfaces:**
- Consumes: `ArchVmManifest` from `../model/archVmTypes`.
- Produces:
  - `ArchManifestMissingError extends Error`.
  - `fetchArchManifest(fetchFn?: typeof fetch): Promise<ArchVmManifest>`.
  - `resolveWispRelayUrl(loc?: Pick<Location, "protocol" | "host">): string` (`https:` → `wisps://${host}/ws/arch-wisp/`, иначе `wisp://${host}/ws/arch-wisp/`).
  - `ArchVmController`: `{ saveState(): Promise<ArrayBuffer>; restoreState(raw: ArrayBuffer): Promise<void>; sendSerialInput(data: string): void; reconnectNetwork(): void; stop(): Promise<void>; run(): Promise<void>; destroy(): Promise<void> }`.
  - `createV86ArchController(options: { manifest: ArchVmManifest; relayUrl: string; onSerialByte: (byte: number) => void; onEmulatorReady?: () => void; onNetworkStatus?: (status: "connected" | "disconnected") => void; onError?: (err: Error) => void; initialState?: ArrayBuffer }): Promise<ArchVmController>`.

- [ ] **Step 1: Install `v86`, `@xterm/xterm`, `@xterm/addon-fit` and inspect `node_modules/v86` layout**

Run: `cd frontend && npm install v86 @xterm/xterm @xterm/addon-fit && ls -la node_modules/v86 node_modules/v86/build node_modules/v86/bios 2>/dev/null || true`
Проверить точные имена экспорта (`V86` vs `V86Starter`) и пути к `v86.wasm`, `seabios.bin`, `vgabios.bin` (если какого-то BIOS-файла нет в npm-пакете `v86`, зафиксировать и скопировать / либо вернуть статус через `enter_plan_mode`).

- [ ] **Step 2: Write failing tests in `archVmConfig.test.ts`**

Проверить:
- `resolveWispRelayUrl({ protocol: "https:", host: "ctf.example.com" })` === `"wisps://ctf.example.com/ws/arch-wisp/"`.
- `resolveWispRelayUrl({ protocol: "http:", host: "127.0.0.1:3000" })` === `"wisp://127.0.0.1:3000/ws/arch-wisp/"`.
- `fetchArchManifest` вызывает `fetch("/arch-vm/manifest.json", { cache: "no-store" })` и возвращает провалидированный `ArchVmManifest`.
- `fetchArchManifest` при `404` бросает `ArchManifestMissingError`.
- `fetchArchManifest` при невалидном JSON или отсутствии обязательных полей (`imageVersion`, `diskSizeBytes`, `kernelUrl`, `initrdUrl`, `diskUrl`, `cmdline`) бросает ошибку с понятным сообщением.

- [ ] **Step 3: Implement `archVmConfig.ts`, `v86Runtime.ts`, `sync-v86-assets.mjs`, and update `vite.config.ts` / `package.json` / `.gitignore`**

- В `frontend/scripts/sync-v86-assets.mjs`: копировать `v86.wasm`, `seabios.bin`, `vgabios.bin` из `node_modules/v86` в `frontend/public/arch-vm-runtime/` (с `mkdirSync(..., { recursive: true })`).
- В `frontend/package.json`: добавить `"predev": "node scripts/sync-v86-assets.mjs"` и `"prebuild": "node scripts/sync-v86-assets.mjs"`.
- В `.gitignore`: добавить `frontend/public/arch-vm-runtime/`.
- В `frontend/vite.config.ts`:
  - добавить `ARCH_VM_VENDOR_PATTERNS = ["/v86/", "/@xterm/"]` и возвращать чанк `"arch-vm-vendor"` в `manualChunks`;
  - добавить dev-прокси для `/ws/arch-wisp` (`ws: true`, `target: "http://127.0.0.1:8085"`, `rewrite: (p) => p.replace(/^\/ws\/arch-wisp/, "/wisp")`) и `/arch-vm` (если локальный раздатчик запущен).
- В `v86Runtime.ts`: динамический `import("v86")`, настройка `memory_size: manifest.memorySizeMb * 1024 * 1024`, `hda: { url: manifest.diskUrl, async: true, size: manifest.diskSizeBytes }`, `bzimage: { url: manifest.kernelUrl }`, `initrd: { url: manifest.initrdUrl }`, `cmdline: manifest.cmdline`, `net_device: { type: "virtio", relay_url: relayUrl }`, `wasm_path: "/arch-vm-runtime/v86.wasm"`, `bios: { url: "/arch-vm-runtime/seabios.bin" }`, `vga_bios: { url: "/arch-vm-runtime/vgabios.bin" }`, `autostart: !initialState`. При передаче `initialState` вызвать `restore_state(initialState)` после `emulator-ready` и затем `run()`. Подключить `serial0-output-byte` → `onSerialByte` и `serial0_send`.

- [ ] **Step 4: Run tests and production build to verify chunk isolation**

Run: `cd frontend && npx vitest run src/features/arch-vm && npm run build && ls -lh dist/assets/arch-vm-vendor* dist/arch-vm-runtime/`
Expected: PASS; `arch-vm-vendor-*.js` существует как отдельный чанк, в `dist/arch-vm-runtime/` лежат `v86.wasm`, `seabios.bin`, `vgabios.bin`.

- [ ] **Step 5: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/scripts/sync-v86-assets.mjs frontend/vite.config.ts frontend/src/features/arch-vm .gitignore
git commit -m "feat(arch-vm): add v86 runtime adapter, manifest loader, and chunk split"
```

---

### Task 5: Полноэкранная страница `/arch`, тулбар, терминал и маршрутизация

**Files:**
- Create: `frontend/src/features/arch-vm/ui/ArchVmTerminal.tsx`
- Create: `frontend/src/pages/ArchVmPage.tsx`
- Create: `frontend/src/pages/ArchVmPage.test.tsx`
- Modify: `frontend/src/app/router.tsx`

**Interfaces:**
- Consumes:
  - `ArchVmManifest`, `ArchSnapshotRecord` from `../features/arch-vm/model/archVmTypes`
  - `compressStateBytes`, `decompressStateBytes`, `encodeArchStateFile`, `decodeArchStateFile`, `buildArchStateFilename`, `ArchStateFormatError` from `../features/arch-vm/lib/archStateCodec`
  - `createArchSnapshotStore`, `ArchStorageQuotaError` from `../features/arch-vm/lib/archSnapshotStore`
  - `fetchArchManifest`, `ArchManifestMissingError`, `resolveWispRelayUrl` from `../features/arch-vm/lib/archVmConfig`
  - `createV86ArchController`, `ArchVmController` from `../features/arch-vm/lib/v86Runtime`
  - `authApi.getCurrentUser()` from `@/shared/api/services/auth`
  - `useAuthStore` from `@/features/auth/model/authStore`
  - `useToastStore` from `@/entities/notification/model/toastStore`
  - `Modal` from `@/shared/ui/Modal/Modal`
- Produces:
  - `ArchVmTerminal`: компонент-обёртка над `@xterm/xterm` + `@xterm/addon-fit` (импортирует `@xterm/xterm/css/xterm.css`), передаёт наружу императивный handle `{ writeBytes(byte: number): void; writeText(text: string): void; clear(): void; focus(): void }`.
  - `ArchVmPage` (named + default export).
  - Маршрут `/arch` в `router.tsx` под `<RoleGuard allowedRoles={["admin", "participant"]}>` **вне** `AppLayout`.

- [ ] **Step 1: Write failing tests in `ArchVmPage.test.tsx`**

Замокать `fetchArchManifest`, `createV86ArchController`, `createArchSnapshotStore`, `authApi.getCurrentUser`, `ArchVmTerminal` и проверить:
1. При `ArchManifestMissingError` отображается сообщение `"Образ Arch Linux не установлен на сервере"` и кнопка возврата на дашборд.
2. Без сохранённого снапшота сразу вызываются `authApi.getCurrentUser()` и `createV86ArchController`.
3. При наличии валидного снапшота с совпадающим `imageVersion` показан оверлей с кнопками `"Продолжить сохранённую сессию"` и `"Запустить чистый образ"` (эмулятор не стартует до выбора).
4. При наличии снапшота с устаревшим `imageVersion` показано предупреждение и кнопки `"Скачать старый .archstate"` и `"Запустить чистый образ"`.
5. Нажатие `"Сохранить"` вызывает `saveState()` и `store.saveSnapshot(...)` с `userId`; при `ArchStorageQuotaError` показывает ошибку с предложением скачать `.archstate`.
6. Импорт `.archstate` с несовпадающим `imageVersion` или битым содержимым показывает ошибку и **не** вызывает `controller.stop()` / `restoreState()`.
7. Подтверждение в модалке `"Сбросить"` вызывает `store.deleteSnapshot(userId)` и перезапускает ВМ с чистого образа.
8. Кнопка `"Переподключить сеть"` повторно вызывает `authApi.getCurrentUser()` до `controller.reconnectNetwork()`.
9. При размонтировании вызывается `controller.destroy()`.

- [ ] **Step 2: Run test to verify failure**

Run: `cd frontend && npx vitest run src/pages/ArchVmPage.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `ArchVmTerminal.tsx`, `ArchVmPage.tsx`, and wire `/arch` in `router.tsx`**

- `ArchVmTerminal.tsx`: монтирует `Terminal` с `convertEol: false`, `cursorBlink: true`, моноширинным шрифтом и тёмной палитрой в духе Arch Linux; подключает `FitAddon` + `ResizeObserver` и пробрасывает `onData`. При размонтировании отключает `ResizeObserver` и вызывает `terminal.dispose()`.
- `ArchVmPage.tsx`: полноэкранный layout (`h-screen w-screen flex flex-col overflow-hidden`), верхний тулбар со статусом ВМ (`Загрузка` / `Работает` / `Сохранение...` / `Ошибка`), статусом сети (`Сеть: Wisp` / `Офлайн` + кнопка `"Переподключить сеть"`), кнопками `"Сохранить"`, `"Скачать .archstate"`, `"Загрузить .archstate"` (скрытый `<input type="file" accept=".archstate">`), `"Сбросить"` (через `Modal`), `"Выйти"` (возврат на `/admin/dashboard` или `/participant/dashboard` по роли с подтверждением при несохранённых изменениях). Подписка на `beforeunload`, если ВМ запущена и есть несохранённые изменения.
- `router.tsx`: ленивый импорт `ArchVmPage` и маршрут `{ path: "/arch", element: <RoleGuard allowedRoles={["admin", "participant"]}>{withSuspense(<ArchVmPage />)}</RoleGuard> }` на верхнем уровне `children` (вне `AppLayout`).

- [ ] **Step 4: Run full frontend tests and build**

Run: `cd frontend && npm test && npm run build`
Expected: PASS; `dist/` собирается без ошибок TypeScript.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/features/arch-vm/ui/ArchVmTerminal.tsx frontend/src/pages/ArchVmPage.tsx frontend/src/pages/ArchVmPage.test.tsx frontend/src/app/router.tsx
git commit -m "feat(arch-vm): add fullscreen /arch terminal page with state persistence"
```

---

### Task 6: Сетевой шлюз `arch-wisp` с SSRF-фильтром и лимитами

**Files:**
- Create: `arch-wisp/package.json`
- Create: `arch-wisp/package-lock.json`
- Create: `arch-wisp/ssrf-guard.mjs`
- Create: `arch-wisp/server.mjs`
- Create: `arch-wisp/Dockerfile`
- Create: `arch-wisp/.dockerignore`
- Test: `arch-wisp/ssrf-guard.test.mjs`
- Test: `arch-wisp/server.test.mjs`

**Interfaces:**
- Produces (`ssrf-guard.mjs`):
  - `parseBlockedPorts(raw?: string): Set<number>` (по умолчанию `new Set([25])`).
  - `isBlockedHostname(hostname: string): boolean`.
  - `isBlockedIp(ip: string): boolean`.
  - `createSafeDnsLookup(lookupFn?: typeof dns.promises.lookup, options?: { blockedPorts?: Set<number> }): (hostname: string) => Promise<string>`.
- Produces (`server.mjs`):
  - `createArchWispServer(config?: { port?: number; host?: string; maxConnections?: number; maxStreamsPerConn?: number; blockedPorts?: Set<number> }): http.Server`.
  - HTTP `GET /healthz` → `200 text/plain "ok"`.
  - WS upgrade `/wisp/` → `wisp.routeRequest(req, socket, head)` с проверкой `maxConnections` (при превышении возвращает `HTTP/1.1 503 Service Unavailable`).
  - Экспортируемый запуск сервера только когда модуль запущен напрямую (`import.meta.url === pathToFileURL(process.argv[1]).href`).

- [ ] **Step 1: Initialize `arch-wisp/package.json` and install `@mercuryworkshop/wisp-js` + `ipaddr.js`**

Создать `arch-wisp/package.json` (`"type": "module"`, `"scripts": { "start": "node server.mjs", "test": "node --test *.test.mjs" }`) и выполнить:
Run: `cd arch-wisp && npm install @mercuryworkshop/wisp-js ipaddr.js`

- [ ] **Step 2: Write failing tests in `ssrf-guard.test.mjs` and `server.test.mjs`**

В `ssrf-guard.test.mjs` проверить:
- `isBlockedIp` возвращает `true` для `0.0.0.0`, `10.0.0.1`, `100.64.0.1`, `127.0.0.1`, `169.254.169.254`, `172.16.0.1`, `172.17.0.2`, `192.0.0.1`, `192.168.1.1`, `198.18.0.1`, `224.0.0.1`, `240.0.0.1`, `::`, `::1`, `fc00::1`, `fe80::1`, `ff02::1`, `::ffff:127.0.0.1`, `::ffff:169.254.169.254`.
- `isBlockedIp` возвращает `false` для публичных `1.1.1.1`, `8.8.8.8`, `93.184.216.34`, `2606:2800:220:1:248:1893:25c8:1946`.
- `isBlockedHostname` возвращает `true` для `localhost`, `localhost.`, `postgres`, `backend`, `frontend`, `telegram`, `arch-wisp`, `db.internal`, `printer.local`, `foo.localhost`, `""`.
- `isBlockedHostname` возвращает `false` для `mirror.archlinux32.org`, `archlinux32.org`, `example.com`.
- `createSafeDnsLookup` с моком `lookupFn`, возвращающим приватный IP (имитация DNS rebinding), отклоняет запрос.
- `parseBlockedPorts` возвращает `{25}` по умолчанию и `{25, 465, 587}` для `"25, 465, 587"`.

В `server.test.mjs` проверить:
- `GET /healthz` возвращает `200` с телом `"ok"`.
- Upgrade на неизвестный путь (не `/wisp/`) закрывает сокет.
- `maxConnections` ограничивает количество одновременных WebSocket-соединений и отдаёт `503`.

- [ ] **Step 3: Run tests to verify failure**

Run: `cd arch-wisp && npm test`
Expected: FAIL (modules not found).

- [ ] **Step 4: Implement `ssrf-guard.mjs`, `server.mjs`, `Dockerfile`, `.dockerignore`**

- `ssrf-guard.mjs`: использовать `ipaddr.js` для точного разбора IPv4, IPv6 и `ipv4-mapped` (`addr.kind() === "ipv6" && addr.isIPv4MappedAddress()` → `addr.toIPv4Address()`), сверяя со всеми CIDR-диапазонами из спеки.
- `server.mjs`: настроить `wisp.options`:
  - `allow_private_ips = false`;
  - `allow_loopback_ips = false`;
  - `allow_direct_ip = true` (для уже проверенных публичных IP; при необходимости проверять прямые IP через `hostname_whitelist`/кастомный `dns_method` + `isBlockedIp`);
  - `dns_method = createSafeDnsLookup(...)` (возвращает проверенный публичный IP, исключая DNS rebinding);
  - `port_blacklist = [...blockedPorts]`;
  - `hostname_blacklist` для одноуровневых имён и `.local`/`.internal`/`.localhost`;
  - лимит потоков `maxStreamsPerConn` (если `@mercuryworkshop/wisp-js` экспортирует соответствующую опцию — выставить её; иначе ограничить через обёртку на уровне WebSocket-фреймов/соединения);
  - счётчик активных WS-соединений против `maxConnections`.
- `Dockerfile`: по образцу `telegram/Dockerfile` (`FROM node:24-alpine`, `npm ci --omit=dev --ignore-scripts --no-audit --no-fund`, `COPY ssrf-guard.mjs server.mjs ./`, `USER node`, `EXPOSE 8085`, `CMD ["node", "server.mjs"]`).

- [ ] **Step 5: Run tests and Docker build**

Run: `cd arch-wisp && npm test && docker build -t ctf-arch-wisp:check .`
Expected: PASS; Docker-образ успешно собирается.

- [ ] **Step 6: Commit**

```bash
git add arch-wisp
git commit -m "feat(arch-wisp): add SSRF-guarded Wisp WebSocket relay service"
```

---

### Task 7: Nginx, CSP, Docker Compose, CI и CD

**Files:**
- Modify: `frontend/nginx.conf`
- Modify: `frontend/40-enable-tls.sh`
- Modify: `docker-compose.yml`
- Modify: `docker-compose.prod.yml`
- Modify: `.github/workflows/ci.yml`
- Modify: `.github/workflows/cd.yml`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: сервис `arch-wisp` на порту `8085` (Task 6), `/arch-vm/` каталог (`${ARCH_VM_DIR:-./arch-vm-data}`).
- Produces: маршруты Nginx `/_arch_auth`, `/ws/arch-wisp/`, `/arch-vm/manifest.json`, `/arch-vm/`; compose-сервис `arch-wisp`; CI-джоба `arch-wisp`; CD-упаковка `arch-wisp/`.

- [ ] **Step 1: Update `frontend/nginx.conf` and `frontend/40-enable-tls.sh` identically**

В обоих файлах:
- Добавить `limit_conn_zone $binary_remote_addr zone=arch_wisp_perip:1m;` и `upstream arch_wisp { server arch-wisp:8085; }`.
- Точечно обновить CSP:
  - `frontend/nginx.conf`: `script-src 'self' 'wasm-unsafe-eval'; ... connect-src 'self' ws: wss:; ... worker-src 'self' blob:;`
  - `frontend/40-enable-tls.sh`: `script-src 'self' 'wasm-unsafe-eval'; ... connect-src 'self' wss:; ... worker-src 'self' blob:;`
  - **Не** добавлять `'unsafe-eval'`.
- Добавить `location = /_arch_auth`, `location /ws/arch-wisp/` (`auth_request /_arch_auth;`, `limit_conn arch_wisp_perip 40;`, WebSocket upgrade-заголовки, `proxy_buffering off;`, `proxy_read_timeout 3600s;`, `proxy_send_timeout 3600s;`, `proxy_pass http://arch_wisp/wisp/;`).
- Добавить `location = /arch-vm/manifest.json` (`Cache-Control "no-cache"`) и `location ^~ /arch-vm/` (`alias /usr/share/nginx/arch-vm/;`, `gzip off;`, `Accept-Ranges bytes`, `Cache-Control "public, max-age=86400"`), продублировав нужные security-заголовки (`X-Content-Type-Options`, и `Strict-Transport-Security` в `40-enable-tls.sh`).

- [ ] **Step 2: Update `docker-compose.yml`, `docker-compose.prod.yml`, `.github/workflows/ci.yml`, `.github/workflows/cd.yml`, and `.gitignore`**

- В `docker-compose.yml` и `docker-compose.prod.yml`: добавить сервис `arch-wisp` (`build: ./arch-wisp`, `init: true`, `restart: unless-stopped`, `read_only: true`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, `mem_limit: ${ARCH_WISP_MEM_LIMIT:-64m}`, без `ports:`); в `frontend` добавить volume `${ARCH_VM_DIR:-./arch-vm-data}:/usr/share/nginx/arch-vm:ro` и `depends_on: [backend, arch-wisp]`.
- В `.github/workflows/ci.yml`: добавить джобу `arch-wisp` по аналогии с `telegram` (`npm ci --ignore-scripts`, `npm test`, `docker build .`).
- В `.github/workflows/cd.yml`: скопировать `arch-wisp/{Dockerfile,.dockerignore,package.json,package-lock.json,ssrf-guard.mjs,server.mjs}` в `/tmp/ctf-deploy/arch-wisp/`; на VPS добавить `mkdir -p arch-vm-data` (не удалять его содержимое!) и очищать/распаковывать `arch-wisp`; после `docker compose up -d --build` проверить, что `arch-wisp` в статусе `running`.
- В `.gitignore`: добавить `arch-vm-data/`.

- [ ] **Step 3: Validate Nginx configs and Docker Compose files**

Run:
```bash
docker compose -f docker-compose.yml config --quiet
JWT_SECRET=Y2ktZHVtbXktc2VjcmV0LWtleS1hdC1sZWFzdC0zMi1ieXRlcw== DB_PASSWORD=ci-dummy-db-password FLAG_PEPPER=ci-dummy-flag-pepper docker compose -f docker-compose.prod.yml config --quiet
docker run --rm -v "$PWD/frontend/nginx.conf:/etc/nginx/conf.d/default.conf:ro" --entrypoint sh nginx:1.30-alpine -c "sed -i 's/server backend:8080;/server 127.0.0.1:8080;/' /etc/nginx/conf.d/default.conf || true; nginx -t"
```
*(Для `nginx -t` передать временную копию с заменёнными upstream-именами на `127.0.0.1`, чтобы проверка синтаксиса работала без запущенной Docker-сети, и прогнать аналогично сгенерированный конфиг из `40-enable-tls.sh`.)*
Expected: Exit code 0 для всех проверок.

- [ ] **Step 4: Commit**

```bash
git add frontend/nginx.conf frontend/40-enable-tls.sh docker-compose.yml docker-compose.prod.yml .github/workflows/ci.yml .github/workflows/cd.yml .gitignore
git commit -m "chore(infra): add arch-wisp relay, CSP wasm-unsafe-eval, and /arch-vm nginx routes"
```

---

### Task 8: Генератор базового образа Arch Linux 32 (`arch-vm/`) и документация деплоя

**Files:**
- Create: `arch-vm/Dockerfile`
- Create: `arch-vm/build-image.sh`
- Create: `arch-vm/rootfs-overlay/etc/motd`
- Create: `arch-vm/rootfs-overlay/etc/pacman.conf`
- Create: `arch-vm/rootfs-overlay/etc/pacman.d/mirrorlist`
- Create: `arch-vm/rootfs-overlay/etc/profile.d/arch-ctf.sh`
- Create: `arch-vm/rootfs-overlay/sbin/init-arch-ctf`
- Create: `arch-vm/README.md`
- Modify: `docs/deployment.md`

**Interfaces:**
- Produces: скрипт `arch-vm/build-image.sh`, генерирующий в `OUT_DIR` (по умолчанию `./arch-vm-data`):
  - `arch.img` (`ext4`, размер `DISK_SIZE_MB`, по умолчанию `768` МБ, создаётся через `mke2fs -t ext4 -d /rootfs` — без `--privileged` и без loop-устройств);
  - `vmlinuz`;
  - `initramfs.img`;
  - `manifest.json` по контракту Task 2 (`imageVersion`, `builtAt`, `diskSizeBytes`, `memorySizeMb`, `kernelUrl`, `initrdUrl`, `diskUrl`, `cmdline`).

- [ ] **Step 1: Create `arch-vm/` builder files and rootfs overlay**

- `arch-vm/Dockerfile`: на базе `archlinux:latest`, ставит `e2fsprogs`, `arch-install-scripts`, `cpio`, `gzip`, `jq`.
- `arch-vm/rootfs-overlay/etc/pacman.conf`: `Architecture = i686`, `SigLevel = Required DatabaseOptional`, репозитории `core`, `extra`, `community` через `Include = /etc/pacman.d/mirrorlist`.
- `arch-vm/rootfs-overlay/etc/pacman.d/mirrorlist`: зеркала `https://mirror.archlinux32.org/$arch/$repo` и резервное `https://de.mirror.archlinux32.org/$arch/$repo`.
- `arch-vm/rootfs-overlay/etc/motd`: цветной ASCII-логотип Arch Linux (`i686 / v86`) и краткие подсказки (`pacman -Sy && pacman -S cowsay`, сохранение сессии в верхнем тулбаре).
- `arch-vm/rootfs-overlay/etc/profile.d/arch-ctf.sh`: вывод `/etc/motd` при интерактивном входе и удобный `PS1` + `export TERM=xterm-256color`.
- `arch-vm/rootfs-overlay/sbin/init-arch-ctf`: быстрый init-скрипт (с красивыми зелёными `[  OK  ]` строками загрузки: монтирование `/proc`, `/sys`, `/dev`, `/dev/pts`, `/run`, `/tmp`, настройка loopback и `dhcpcd eth0` в фоне, вывод `uname -a` и автологин root на `ttyS0`).
- `arch-vm/build-image.sh`: собирает rootfs Arch Linux 32 (`base`, `pacman`, `archlinux32-keyring`, `linux-lts` или `linux`, `dhcpcd`, `iproute2`, `curl`, `ca-certificates`, `nano`, `vim`, `bash`, `procps-ng`, `which`), накладывает `rootfs-overlay/`, копирует `vmlinuz` и `initramfs.img`, создаёт `arch.img` через `mke2fs -t ext4 -d`, считает `diskSizeBytes` и `imageVersion`, пишет `manifest.json`.
- `arch-vm/README.md` и короткая секция в `docs/deployment.md`: как собрать образ локально и выгрузить его на VPS через `scp` в `/opt/project-ctf/arch-vm-data/`.

- [ ] **Step 2: Validate shell script and builder image**

Run: `bash -n arch-vm/build-image.sh && docker build -t ctf-arch-vm-builder ./arch-vm`
Expected: PASS (exit code 0).

- [ ] **Step 3: Commit**

```bash
git add arch-vm docs/deployment.md
git commit -m "feat(arch-vm): add Arch Linux 32 image builder and deployment docs"
```
