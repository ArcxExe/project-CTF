# Переработка раздела «Лабораторные» и история баллов по ЛР 1–8

## 1. Контекст и проблема
- Обычные баллы лабораторных работ из игр «Додепа» (лотерея, блэкджек, рулетка, слоты, краш, CTF-drop, покер) изменяют `StudentLab.score`, но не выставляют зачёт автоматически (`is_accepted = false`). В результате возникает непонятная ситуация вроде `143/143` баллов и `0/8` зачтённых работ без допуска к аттестации.
- В БД сейчас отсутствует по-лабораторная история: таблица `lab_score_history` фиксирует только ручное изменение сводной суммы баллов (из 143). Поэтому ни студент в личном кабинете, ни админ в панели управления не видят, откуда взялись баллы за конкретную ЛР 1–8.
- В интерфейсе дублируется «Ведомость»: она открывается и в «Лабораторных» (`/participant/labs`, `/admin/labs`), и в «Ведомости / Рейтинге» (`/participant/rating`, `/admin/rating`). Кроме того, сводная таблица ЛР у студента показывает одну строку с лишними поиском и фильтром групп.

## 2. Цели, не-цели и анти-цели
**Цели:**
- Переработать `/participant/labs` в личный кабинет лабораторных работ студента без дублирования «Ведомости»: 3 KPI-карточки (сумма баллов из 143, количество зачтённых / ожидающих зачёта / несданных работ, статус допуска), фильтры по статусу (`Все`, `Ожидают зачёта`, `Не сдано`, `Зачтено`), карточки ЛР 1–8 и панель истории изменений выбранной ЛР.
- Перенести админский раздел лабораторных 3-й вкладкой (`Лабораторные и зачёты`) в `Ведомость / Рейтинг` (`/admin/rating`), убрать отдельный пункт «Лабораторные» из бокового меню админа и настроить редирект `/admin/labs` → `/admin/rating?tab=labs`.
- Реализовать админский мастер-детейл экран: список студентов (поиск по ФИО/шифру/группе, фильтр по группе, чекбокс «Ждут зачёта», сортировка по алфавиту `ru-RU`), детализация ЛР 1–8 с историей происхождения баллов, одиночное переключение «Поставить зачёт» / «Снять зачёт» с необязательным примечанием и массовая кнопка «Зачесть все с баллами» для выбранного студента.
- Ввести единый журнал `student_lab_history` с записью всех новых изменений ЛР из всех источников и выполнить отказоустойчивый однократный перенос (бэкфил) прошлых игровых событий из таблиц «Додепа».

**Не-цели:**
- Изменение формулы успеваемости `S%` или нормативов ЛР 1–8 (`10, 12, 12, 15, 24, 28, 20, 22`; максимум `143`).
- Изменение правил игр «Додепа».
- Удаление существующих эндпоинтов `/api/lab-scores` и `/api/admin/lab-scores`.

**Анти-цели:**
- Падение Flyway-миграции из-за неожиданных данных или схемы в старых игровых таблицах.
- Поломка существующих конструкторов `LabScoreService`, `GradebookService`, `AcademicResetService` в unit-тестах.

## 3. Ограничения
- PostgreSQL + Flyway миграция `V68__create_student_lab_history.sql` (после `V67__drop_icon_crops.sql`).
- Темизация строго на семантических токенах проекта (поддержка всех 4 тем), адаптивная вёрстка для мобильных и десктопа.
- Алфавитная сортировка ФИО с русской локалью (`compareStudentNames` / `Collator("ru-RU")`).
- Утверждённый пользователем визуальный прототип: `labs-redesign-mockup.html` (в артефактах сессии).

## 4. Рассмотренные подходы
1. **Агрегация «на лету» из 7 игровых таблиц (отброшен):** не хранит правки ведомости, защиту ЛР, импорт и примечания преподавателя к зачётам, усложняет и замедляет чтение.
2. **Подход B — `student_lab_history` только для новых событий:** максимально простая миграция, но у уже существующих студентов не будет видно истории их текущих игровых баллов.
3. **Подход A (выбран) — `student_lab_history` + осторожный бэкфил прошлых игр:** единая быстрая таблица истории, запись всех новых событий и изолированный отказоустойчивый перенос исторических записей из 7 игровых таблиц.

## 5. Детальная архитектура

### 5.1. Схема `student_lab_history` и безопасная миграция `V68__create_student_lab_history.sql`
Таблица:
- `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`
- `student_id UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE`
- `lab_number INTEGER NOT NULL CHECK (lab_number BETWEEN 1 AND 8)`
- `source VARCHAR(32) NOT NULL`
- `old_score NUMERIC(8,2)`
- `new_score NUMERIC(8,2)`
- `delta NUMERIC(8,2) NOT NULL DEFAULT 0`
- `old_accepted BOOLEAN`
- `new_accepted BOOLEAN`
- `reason TEXT NOT NULL`
- `actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL`
- `actor_name VARCHAR(120)`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

Индексы:
- `idx_student_lab_history_student_lab ON student_lab_history(student_id, lab_number, created_at DESC)`
- `idx_student_lab_history_student_created ON student_lab_history(student_id, created_at DESC)`

Гарантии безопасности бэкфила:
- Создание таблицы и индексов выполняется обычным DDL (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`).
- Бэкфил каждого из 7 источников оборачивается в собственный блок `DO $$ BEGIN ... EXCEPTION WHEN OTHERS THEN RAISE WARNING 'student_lab_history backfill skipped for <source>: %', SQLERRM; END $$;`. В PostgreSQL это создаёт неявный savepoint: ошибка в одном источнике откатывает только его вставки и пишет предупреждение в лог, не ломая миграцию БД.
- Внутри каждого блока:
  - проверка `to_regclass('public.<table>') IS NOT NULL`;
  - `INNER JOIN students s ON s.id = t.student_id` (защита от сиротских строк);
  - проверка `lab_number BETWEEN 1 AND 8`;
  - проверка `jsonb_typeof(col) = 'array'` перед `jsonb_array_elements`;
  - regex-валидация строковых значений JSON перед приведением типов (`~ '^[1-8]$'`, `~ '^-?[0-9]+(\.[0-9]+)?$'`).

Правила переноса по таблицам:
- **`lottery_spins` (`LOTTERY`):**
  1. Списание ставки при `stake_source = 'LAB'` и `stake_slot BETWEEN 1 AND 8` (`delta = -stake_amount`).
  2. Элементы `allocations`, где `source = 'LAB'` или (`source IS NULL` и `reward_type IN ('ADD_LAB', 'SUB_LAB')`) — с `previousValue`, `newValue`, `delta`.
  3. Fallback для старых записей с пустым `allocations`, `status = 'APPLIED'`, `reward_type IN ('ADD_LAB', 'SUB_LAB')`, `target_slot BETWEEN 1 AND 8`, `COALESCE(applied_delta, 0) <> 0`.
- **`blackjack_rounds` (`BLACKJACK`), `roulette_spins` (`ROULETTE`, колонка `total_delta`), `slot_rounds` (`SLOTS`), `crash_rounds` (`CRASH`):**
  - Поскольку `RoundScores.transfer()` прибавляет переносы к общей `delta` раунда, дельта основного слота (`stake_source = 'LAB'`, `finished_at IS NOT NULL` для раундов с завершением) вычисляется как `round_delta - COALESCE(sum(transfers.delta), 0)` и вставляется только если `<> 0`.
  - Элементы массива `transfers` с `source = 'LAB'` вставляются отдельными строками со своими `previousValue`, `newValue`, `delta`.
- **`ctf_drop_openings` (`DROP`):**
  1. Оплата кейса при `source = 'LAB'`: по элементам `charges` (`{slot, amount}` → `delta = -amount`), либо fallback по `source_slot` и `-price`, если `charges` пуст или отсутствует.
  2. Распределения `allocations` (`{slot, delta}`) при `prize IN ('ADD_LAB', 'SUB_LAB')`.
  3. `prize = 'LAB_MAX' AND NOT pending AND target BETWEEN 1 AND 8` → `delta = COALESCE(gained, 0)`, `new_accepted = TRUE`.
  4. `prize = 'LAB_ONE' AND NOT pending AND target BETWEEN 1 AND 8` → `delta = -COALESCE(lost, 0)`, `new_accepted = FALSE`.
  - Массовые сбросы `LAB_ALL`/`BOTH_ALL` без послотовой разбивки не угадываются.
- **`poker_ledger` (`POKER`):**
  - События `DEPOSIT`, `RETURN`, `PROFIT`, где `detail->>'title' ~ '^ЛР [1-8]$'` и `detail->>'points'` — положительное число (`-points` для `DEPOSIT`, `+points` для `RETURN`/`PROFIT`).
- Если у студента по ЛР `score > 0` или `accepted = true`, но записей в `student_lab_history` нет (например, балл выставлен в ведомости до `V68`), синтетические записи в БД не создаются — UI показывает спокойную плашку «Оценка выставлена до включения детального журнала изменений».

### 5.2. Запись новых событий в рантайме
- Enum `LabHistorySource`: `GRADEBOOK`, `DEFENSE`, `IMPORT`, `ADMIN_CREDIT`, `ADMIN_REVOKE`, `LOTTERY`, `BLACKJACK`, `ROULETTE`, `SLOTS`, `CRASH`, `DROP`, `POKER`.
- Сущность `StudentLabHistory` и репозиторий `StudentLabHistoryRepository` (выборка по `studentId` с сортировкой `createdAt DESC`, удаление по `studentId`, `studentIdIn`, `deleteAllHistory`).
- Обратная совместимость конструкторов: в `LabScoreService`, `GradebookService` и `AcademicResetService` существующие конструкторы сохраняются без изменений; `StudentLabHistoryRepository` подключается через `@Autowired(required = false)` + сеттер (для тестов).
- Точки записи (строго по одной записи на операцию, без дублирования):
  - `GradebookService.updateStudentGradebook` → `GRADEBOOK` (для каждой ЛР, где изменился `score` на `>= 0.005` или изменился `accepted`).
  - `GradebookService.updateLabDetail` → `DEFENSE` (с параметрами выполнения, защиты и коэффициента в `reason`; внутренний вызов `recordLab` помечается перегрузкой без повторного логирования).
  - `StudentImportService` → `IMPORT` («Импорт ведомости»).
  - `LabScoreService.setEligibility` → `ADMIN_CREDIT` / `ADMIN_REVOKE` для затронутых ЛР.
  - `LotteryService.applyLabMutation` и `awardFullLabCredit` получают перегрузки с `(LabHistorySource source, String reason)`:
    - `LotteryService` (ставка и награда/штраф колеса) → `LOTTERY`;
    - `RoundScores` (`settle` и `transfer`) → `BLACKJACK` / `ROULETTE` / `SLOTS` / `CRASH`;
    - `DropService` (оплата, начисление/списание, `LAB_MAX`, сброс `LAB_ONE`/`LAB_ALL`/`BOTH_ALL`) → `DROP`;
    - `PokerExchange` (взнос, возврат, вывод профита и авто-восстановление потерянного зачёта `recoverable`) → `POKER`.
- `AcademicResetService` и `StudentService.deleteStudent` также очищают записи `student_lab_history`.

### 5.3. Новые эндпоинты и правила зачёта
- `GET /api/labs/me` (`STUDENT`): возвращает `StudentLabsOverviewDto` для текущего авторизованного активного студента. Для непривязанных / `PENDING_BINDING_VERIFICATION` / `BLOCKED` возвращает `404` (аналогично `/api/gradebook/me`), UI показывает понятное пустое состояние. В записях истории для студента скрывается `actorUserId`, а имена преподавателей/админов отдаются обобщённо как `"Преподаватель"` (`"Система"` для игр).
- `GET /api/admin/labs/students` (`ADMIN`, `INSTRUCTOR`): список всех студентов с `studentId`, `fullName`, `studentCode`, `groupId`, `groupName`, `status`, `totalScore`, `lPercent`, `acceptedLabsCount`, `pendingConfirmationCount`, `notStartedCount`, `isEligible` и краткими ячейками ЛР 1–8 (отсортировано по алфавиту `ru-RU`).
- `GET /api/admin/labs/students/{studentId}` (`ADMIN`, `INSTRUCTOR`): полный `StudentLabsOverviewDto` выбранного студента с историей по всем 8 ЛР и реальным `actorName`.
- `PUT /api/admin/labs/students/{studentId}/labs/{labNumber}/credit` (`ADMIN`, `INSTRUCTOR`): тело `{ accepted: boolean, reason?: string }`. Создаёт или обновляет `StudentLab` (не перезаписывая существующий `score`, `rawScore`, `defenseScore`, `penaltyCoefficient`), выставляет `isAccepted = accepted`, сбрасывает `LabScore.manualEligibilityOverride = false` и пересчитывает `isEligible` по правилу `8/8` (сохраняя `LabScore.manualScoreOverride`, если он был включён, чтобы подтверждение зачёта не меняло баллы), пишет `ADMIN_CREDIT` / `ADMIN_REVOKE` в `student_lab_history` и `AuditService`, вызывает `broadcastAfterBulkUpdate()`, возвращает обновлённый `StudentLabsOverviewDto`.
- `POST /api/admin/labs/students/{studentId}/accept-all-scored` (`ADMIN`, `INSTRUCTOR`): тело `{ reason?: string }`. Ставит `isAccepted = true` всем ЛР `1..8` студента, где `score > 0 && !accepted`, пишет `ADMIN_CREDIT` для каждой изменённой ЛР и пересчитывает допуск `8/8` по тому же правилу, что и `PUT .../credit` (сброс `LabScore.manualEligibilityOverride = false`, сохранение `LabScore.manualScoreOverride`, вызов `AuditService` и `broadcastAfterBulkUpdate()`). Возвращает `StudentLabsOverviewDto`. *(Инженерное решение по итогам ревью спецификации: оба эндпоинта используют один общий хелпер пересчёта допуска.)*

### 5.4. Фронтенд
- `AppLayout.tsx`: убрать `/admin/labs` из `adminGroups` (обновить `AppLayout.test.tsx`). У студента `/participant/labs` остаётся отдельным пунктом меню.
- `router.tsx`: заменить элемент маршрута `/admin/labs` на `<Navigate to="/admin/rating?tab=labs" replace />`.
- `AdminRatingPage`: 3 вкладки (`gradebook`, `labs`, `ctf`). Безопасное чтение `?tab=labs` без падения при рендере вне `<MemoryRouter>` (для совместимости с `AdminRatingPage.test.tsx`). Вкладка `labs` рендерит `AdminLabsCreditsTab`: список студентов с поиском, фильтром группы, чекбоксом «Ждут зачёта», шапкой студента, кнопкой «Зачесть все с баллами», сеткой ЛР 1–8, переключением зачёта с примечанием и историей.
- `ParticipantLabsPage`: убрать дублирующую вкладку «Ведомость» и старую сводную таблицу; рендерить 3 KPI-карточки, фильтры по статусу (`Все`, `Ожидают зачёта`, `Не сдано`, `Зачтено`), карточки ЛР 1–8 и панель деталей с пояснением статуса и историей изменений.

## 6. Что остаётся на усмотрение разработчика
- Разделение UI-подкомпонентов внутри `frontend/src/features/labs/`.
- Конкретные иконки `lucide-react`, тексты пустых состояний и уведомлений (toasts).
- Точная вёрстка мобильного переключения между списком студентов и карточкой выбранного студента в админ-вкладке.
