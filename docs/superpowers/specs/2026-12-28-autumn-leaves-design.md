# Осенний листопад (1 октября — 30 ноября)

## Цель
Добавить осенний сезонный эффект поверх интерфейса на **1 октября — 30 ноября** включительно (сразу перед зимним снегом с 1 декабря по 31 января), с тем же поведением, адаптацией под 4 темы и личным переключателем отключения.

## Что входит
- **Расписание сезонов:**
  - `autumn` (листья): **1 октября — 30 ноября** (`month === 9 || month === 10`), ключ вида `"autumn-2026"`.
  - `winter` (снег): **1 декабря — 31 января** (`month === 11 || month === 0`), ключ вида `"winter-2026-2027"`.
  - Вне сезонов (1 февраля — 30 сентября): эффект и кнопка полностью скрыты.
- **Визуал осени (выбран пользователем в интерактивном макете — Вариант 1):** мягкие полупрозрачные силуэты листьев (янтарный, охра, терракотовый, приглушённый бордовый), которые медленно кружатся и покачиваются на `<canvas>` (`fixed inset-0 z-[35] pointer-events-none`, `aria-hidden="true"`).
- **Раздельное сохранение выбора:** отключение сохраняется по каждому сезону отдельно в `localStorage` под ключом `ctf_seasonal_disabled` (JSON-объект `{ autumn?: string; winter?: string }`). Выключенный листопад не отключает зимний снег, и в следующем году оба появляются снова автоматически. Поддерживается обратная совместимость с уже записанным `ctf_snow_disabled_season` (например, `"2026-2027"` -> `"winter-2026-2027"`).
- **Единый переключатель (`SeasonalToggle`):** использует иконку `Leaf` осенью и `Snowflake` зимой, размещён в тех же местах рядом с `ThemeToggle`.
- **Производительность и доступность:** пауза на скрытой вкладке (`document.hidden`), полное отключение при `prefers-reduced-motion: reduce`, автоматическая перепроверка сезона при `focus`, `visibilitychange` и раз в час.

## Решения реализации
- Обобщить `frontend/src/features/snow/` в `frontend/src/features/seasonal/`:
  - `lib/season.ts` (`getActiveSeason`, `SeasonalEffect`, `ActiveSeason`)
  - `model/seasonalStore.ts` (`useSeasonalStore`, `SEASONAL_DISABLED_KEY`, `LEGACY_SNOW_DISABLED_SEASON_KEY`)
  - `ui/SeasonalToggle.tsx` (`full | compact | icon`)
  - `ui/SeasonalOverlay.tsx` (отрисовка листьев и снежинок с адаптацией под `warm`, `graphite`, `dark`, `light`)
- Обновить подключения в `main.tsx`, `AppLayout.tsx`, `LoginPage.tsx`, `ParticipantPages.tsx` и удалить устаревшую папку `frontend/src/features/snow/`.
