# Переработка промокодов: категории баллов, оценка за экзамен, срок действия и история

## 1. Контекст и проблема
- Сейчас промокоды (`promo_codes` + `promo_code_claims`) поддерживают только 4 типа (`FIXED_ADD`, `FIXED_SUB`, `DOUBLE_COEFF`, `TEMP_MULTIPLIER`), которые влияют исключительно на CTF-баллы и пересчитываются «на лету» в `StudentScoreCalculator` (причём `DOUBLE_COEFF` и `TEMP_MULTIPLIER` дублируют друг друга).
- У промокодов нет срока действия по дате — только лимит использований `max_uses`.
- В админке колонка «Кем использован» склеивает всех студентов в одну строку через запятую и показывает дату только последнего применения. При > 3 активациях таблица становится нечитаемой и не видно, кто, когда и какой именно эффект получил.
- У студента на `/promo-code` есть только поле ввода промокода без истории активаций и без возможности распределить полученные баллы по лабораторным работам (ЛР) или контрольным точкам (КТ).

## 2. Цели, не-цели и анти-цели
**Цели:**
- Заменить набор создаваемых типов промокодов на 7 сбалансированных эффектов:
  - `+ баллы CTF` (`ADD_CTF`) и `- баллы CTF` (`SUB_CTF`);
  - `+ баллы ЛР` (`ADD_LAB`) и `- баллы ЛР` (`SUB_LAB`);
  - `+ баллы КТ` (`ADD_KT`) и `- баллы КТ` (`SUB_KT`);
  - `Оценка за экзамен` (`EXAM_GRADE`, 2–5).
- Для `+ ЛР` и `+ КТ` после активации открывать студенту меню распределения баллов (как при выигрыше в лотерее «Додеп», с переносом остатка в другие категории при заполнении текущей до максимума) и сохранять незавершённые распределения на странице `/promo-code`.
- Для `- ЛР` и `- КТ` списывать штраф автоматически со случайных ненулевых слотов выбранной категории (если на выпавшем слоте баллов меньше штрафа — добивать остаток со следующего случайного ненулевого слота категории).
- Для `EXAM_GRADE` выставлять оценку за экзамен (2–5), не понижая уже стоящую более высокую оценку (`max(текущая, новая)`).
- Добавить опциональный срок действия `expires_at` (по умолчанию промокод ограничен только `max_uses`; при заданной дате деактивируется по её наступлении).
- Добавить историю активаций по каждому промокоду в админке: до 3 применений видны прямо в строке, при > 3 применений (и по клику на ячейку/кнопку) открывается модальное окно с полной историей (ФИО, группа, дата/время, статус, детализация начисления/списания).
- Добавить на странице студента `/promo-code` блок незавершённых распределений и личную историю активированных промокодов.
- Фиксировать все изменения ЛР от промокодов в журнале `student_lab_history` с новым источником `LabHistorySource.PROMO_CODE`.

**Не-цели:**
- Множитель x2 на несколько срабатываний (решено не делать из-за высокой сложности и рисков для баланса).
- Редактирование уже созданного промокода (остаётся создание и удаление).
- Интеграция промокодов в рейтинг/статистику «Додепа» (`LotteryRatingService`) или привязка к настройкам доступа «Додепа» (`DodepAccessConfig`).

**Анти-цели:**
- Сброс или двойной учёт баллов по уже активированным старым промокодам (`FIXED_ADD`, `FIXED_SUB`, `DOUBLE_COEFF`, `TEMP_MULTIPLIER`).
- Регрессии в лотерее и мини-играх «Додепа» (не трогаем их логику и тесты).
- Возможность двойного начисления баллов при повторном/параллельном клике в модалке распределения.

## 3. Ограничения
- PostgreSQL + Flyway миграция `V70__rework_promo_codes.sql` (после `V69__dodep_access.sql`).
- Один студент по-прежнему может активировать конкретный промокод не более 1 раза (`UNIQUE (promo_code_id, student_id)`).
- Темизация строго на семантических токенах проекта (4 темы), адаптивная вёрстка.
- Обратная совместимость со старыми записями в `promo_codes` и `promo_code_claims`.

## 4. Рассмотренные подходы
1. **Подход 1 (выбран) — Расширить `promo_codes` / `promo_code_claims` и переиспользовать публичные хелперы `LotteryService`:**
   - Одна миграция `V70`, `PromoCodeService` вызывает готовые публичные методы `LotteryService` (`applyLabMutation`, `applyKtMutation`, `computeCtfContext`, `buildBalances`, `broadcastLeaderboardUpdate`) — аналогично `BlackjackService`, `RouletteService`, `SlotService`, `CrashService`, `DropService`.
   - Минимум дублирования, нулевой риск сломать существующие игры «Додепа».
2. **Подход 2 (отклонён) — Вынести мутации балансов из `LotteryService` в новый общий `StudentBalanceMutationService`:**
   - Чище границы модулей `modifiers` и `lottery`, но требует масштабного рефакторинга 6 игровых сервисов и их тестов ради той же функциональности.
3. **Подход 3 (отброшен) — Создавать под промокод синтетический `LotterySpin`:**
   - Смешивает промокоды с рейтингом «Додепа» и ломается, когда «Додеп» отключён для группы.

## 5. Детальная архитектура

### 5.1. Схема БД (`V70__rework_promo_codes.sql`)
Изменения в `promo_codes`:
- `ALTER TABLE promo_codes ALTER COLUMN value TYPE NUMERIC(8, 2) USING value::NUMERIC(8, 2);`
- `ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;`

Изменения в `promo_code_claims`:
- `ALTER TABLE promo_code_claims ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'APPLIED';`
- `ALTER TABLE promo_code_claims ADD COLUMN IF NOT EXISTS remaining_value NUMERIC(8, 2) NOT NULL DEFAULT 0.00 CHECK (remaining_value >= 0.00);`
- `ALTER TABLE promo_code_claims ADD COLUMN IF NOT EXISTS applied_delta NUMERIC(8, 2);`
- `ALTER TABLE promo_code_claims ADD COLUMN IF NOT EXISTS previous_value NUMERIC(8, 2);`
- `ALTER TABLE promo_code_claims ADD COLUMN IF NOT EXISTS new_value NUMERIC(8, 2);`
- `ALTER TABLE promo_code_claims ADD COLUMN IF NOT EXISTS allocations JSONB NOT NULL DEFAULT '[]'::jsonb;`
- `ALTER TABLE promo_code_claims ADD COLUMN IF NOT EXISTS applied_at TIMESTAMPTZ;`
- Бэкфил для существующих строк: `UPDATE promo_code_claims SET applied_at = claimed_at WHERE applied_at IS NULL;`
- Индексы:
  - `CREATE INDEX IF NOT EXISTS idx_promo_code_claims_promo_claimed ON promo_code_claims(promo_code_id, claimed_at DESC);`
  - `CREATE INDEX IF NOT EXISTS idx_promo_code_claims_student_claimed ON promo_code_claims(student_id, claimed_at DESC);`

### 5.2. Доменная модель и обратная совместимость
- `PromoModifierType`:
  - Legacy (только для чтения и подсчёта уже существующих записей, запрещены при создании): `FIXED_ADD`, `FIXED_SUB`, `DOUBLE_COEFF`, `TEMP_MULTIPLIER`.
  - Новые: `ADD_CTF`, `SUB_CTF`, `ADD_LAB`, `SUB_LAB`, `ADD_KT`, `SUB_KT`, `EXAM_GRADE`.
  - Хелперы: `isLegacy()`, `requiresTargetSelection()` (`ADD_LAB`, `ADD_KT`), `isPenalty()` (`SUB_CTF`, `SUB_LAB`, `SUB_KT`).
- `PromoCodeClaimStatus`: `APPLIED`, `PENDING_TARGET`.
- `PromoCode.value`: тип меняется с `Integer` на `BigDecimal` (`precision = 8, scale = 2`).
- `PromoCode.expiresAt`: `Instant` (nullable).
- `PromoCodeClaim.allocations`: `@JdbcTypeCode(SqlTypes.JSON) @Column(name = "allocations", columnDefinition = "jsonb", nullable = false)` со списком `LotteryAllocation` (`source`, `slot`, `delta`, `previousValue`, `newValue`).
- `StudentScoreCalculator` (`calculateCtfScore` и `calculateSummedCtfScore`):
  - Обрабатывает **только** legacy-типы (`FIXED_ADD`, `FIXED_SUB`, `DOUBLE_COEFF`, `TEMP_MULTIPLIER`), читая `promo.getValue().intValue()`.
  - Все 7 новых типов игнорируются в `StudentScoreCalculator`, поскольку их эффект уже применён напрямую к `ScoreAdjustment`, `StudentLab`, `Student.manualKt*` или `Student.examScore`.
- `LabHistorySource`: добавить `PROMO_CODE` с `isSystemSource() == true` (автор записи в журнале — «Система»). На фронтенде добавить `PROMO_CODE: { label: "Промокод", tone: "info" }` в `frontend/src/features/labs/labSourceMeta.ts`.
- `AdminDashboardController`: `activePromoCodesCount` считает только промокоды со статусом `ACTIVE` (`usedCount < maxUses && (expiresAt == null || expiresAt.isAfter(now))`).

### 5.3. Валидация при создании промокода (`POST /api/admin/promo-codes`)
- Нормализация кода: `trim().toUpperCase()`, проверка уникальности.
- Запрет legacy-типов: если `modifierType.isLegacy()` → `400` (`"Устаревший тип промокода недоступен для создания"`).
- Валидация `value` (обязательно, `> 0`):
  - `EXAM_GRADE`: целое число от `2` до `5`.
  - `ADD_CTF`, `SUB_CTF`: целое число от `1` до `10000`.
  - `ADD_LAB`, `SUB_LAB`: число `> 0` и `<= 143` (не более 2 знаков после запятой).
  - `ADD_KT`, `SUB_KT`: число `> 0` и `<= 100` (не более 2 знаков после запятой).
- `maxUses`: целое `>= 1` (по умолчанию `1`).
- `expiresAt`: опционально (`Instant`). Если задано и `!expiresAt.isAfter(now)` → `400` (`"Дата окончания действия должна быть в будущем"`).

### 5.4. Вычисляемый статус промокода
Приоритет (наше решение для консистентности UI):
1. `usedCount >= maxUses` → `EXHAUSTED` («Исчерпан»)
2. `expiresAt != null && !expiresAt.isAfter(now)` → `EXPIRED` («Истёк»)
3. Иначе → `ACTIVE` («Активен»)

### 5.5. Логика активации и применения (`PromoCodeService`)
**Проверки при активации (`redeemCode(userId, code)`):**
1. Пустой код → `IllegalArgumentException("Промокод не найден или введён неверно")`.
2. Блокировка студента `studentRepository.findByUserIdWithLock(userId)` + проверка статуса (`PENDING_BINDING_VERIFICATION`, `BLOCKED`, `DISQUALIFIED`).
3. Блокировка промокода `promoCodeRepository.findByCodeForUpdate(normalizedCode)`.
4. Повторная активация этим студентом (`existsByPromoCodeIdAndStudentId`) → `IllegalStateException("Вы уже использовали этот промокод ранее")`.
5. Проверка срока действия (`expiresAt != null && !expiresAt.isAfter(now)`) → `IllegalStateException("Срок действия этого промокода истёк")`.
6. Проверка лимита (`usedCount >= maxUses`) → `IllegalStateException("Лимит использований этого промокода исчерпан")`.

**Выполнение эффекта по типу:**
- **Legacy-типы** (если в БД остался старый неиспользованный промокод): сохраняется `claim` со статусом `APPLIED`, `appliedAt = now`, дальнейший расчёт идёт как раньше через `StudentScoreCalculator`.
- **`ADD_CTF`**:
  - `CtfContext ctx = lotteryService.computeCtfContext(student);`
  - `int addPts = Math.max(1, val.setScale(0, RoundingMode.HALF_UP).intValue());`
  - Создаётся `ScoreAdjustment(studentId, ctx.activeCompId(), +addPts, "Промокод " + promo.getCode())`.
  - `claim`: `status = APPLIED`, `appliedDelta = +addPts`, `previousValue = ctx.ctfScore()`, `newValue = ctx.ctfScore() + addPts`, `allocations = [LotteryAllocation(CTF, null, +addPts, prev, next)]`, `appliedAt = now`.
- **`SUB_CTF`**:
  - `CtfContext ctx = lotteryService.computeCtfContext(student);`
  - `int req = Math.max(1, val.setScale(0, RoundingMode.HALF_UP).intValue());`
  - `int subPts = Math.min(Math.max(0, ctx.ctfScore()), req);`
  - Если `subPts > 0`, создаётся `ScoreAdjustment(studentId, ctx.activeCompId(), -subPts, "Штраф по промокоду " + promo.getCode())`.
  - `claim`: `status = APPLIED`, `appliedDelta = -subPts`, `previousValue = ctx.ctfScore()`, `newValue = ctx.ctfScore() - subPts`, `allocations = subPts > 0 ? [LotteryAllocation(CTF, null, -subPts, prev, next)] : []`, `appliedAt = now`.
- **`EXAM_GRADE`**:
  - `int grade = Math.max(2, Math.min(5, val.setScale(0, RoundingMode.HALF_UP).intValue()));`
  - `Integer prev = student.getExamScore();`
  - Если `prev == null || grade > prev`: обновляем `student.setExamScore(grade)` и сохраняем. Иначе оставляем `prev` без изменений (оценку не понижаем).
  - `int effective = (prev != null && prev > grade) ? prev : grade;`
  - `claim`: `status = APPLIED`, `previousValue = prev`, `newValue = effective`, `appliedDelta = (prev == null ? effective : effective - prev)`, `appliedAt = now`.
  - В ответе понятное сообщение (установлена/повышена оценка или сохранена текущая более высокая).
- **`ADD_LAB`, `ADD_KT`**:
  - `claim`: `status = PENDING_TARGET`, `remainingValue = promo.getValue()`, `appliedDelta = 0`, `allocations = []`, `appliedAt = null`.
  - Срока истечения на распределение плюсов нет (как и в лотерее для `ADD_LAB`/`ADD_KT`). Студент может распределить баллы сразу в модалке или позже на странице `/promo-code`.
- **`SUB_LAB`** (случайное списание по ЛР):
  - Получаем все `StudentLab` студента с `score > 0.005`, перемешиваем через инъектируемый `Random` (для тестируемости).
  - Пока `remaining > 0.005` и есть ненулевые ЛР: берём следующую случайную ЛР, списываем `deduct = min(prev, remaining)` через `lotteryService.applyLabMutation(student, labNum, newScore, true, LabHistorySource.PROMO_CODE, "Штраф по промокоду " + promo.getCode())`, добавляем `LotteryAllocation(LAB, labNum, -deduct, prev, newScore)`.
  - `claim`: `status = APPLIED`, `remainingValue = 0`, `appliedDelta = -totalDeducted`, `appliedAt = now`.
  - Если на всех ЛР `0` — `appliedDelta = 0`, `allocations = []`, сообщение: `"Промокод активирован, но списать нечего — в лабораторных 0 баллов"`.
- **`SUB_KT`** (случайное списание по КТ):
  - Получаем текущие баллы КТ 1–4 через `lotteryService.buildBalances(student, ctx).kts()`.
  - Фильтруем слоты с `current > 0.005`, перемешиваем через `Random`, жадно списываем `deduct = min(prev, remaining)` через `lotteryService.applyKtMutation(student, ktSlot, newScore)`, записываем `LotteryAllocation(KT, ktSlot, -deduct, prev, newScore)`.
  - `claim`: `status = APPLIED`, `remainingValue = 0`, `appliedDelta = -totalDeducted`, `appliedAt = now`.

**Пошаговое распределение (`applyTarget(userId, claimId, targetSlot, targetSource)`):**
- Блокируем студента (`findByUserIdWithLock`) и заявку (`findByIdForUpdate` с `PESSIMISTIC_WRITE`).
- Проверяем принадлежность `claim.studentId == student.id`, статус `PENDING_TARGET`, тип `ADD_LAB` или `ADD_KT`.
- Правила целевого слота и переноса остатка идентичны `LotteryService.applyTargetToSpin`:
  - Родная категория: `LAB` для `ADD_LAB`, `KT` для `ADD_KT`.
  - Перенос в другую категорию (`effectiveSource != nativeSource`) разрешён только когда в родной категории не осталось свободной ёмкости (все 8 ЛР на максимуме для `ADD_LAB`, либо все настроенные КТ на максимуме / КТ не настроены для `ADD_KT`).
  - `LAB`: проверяем `1..8`, `maxTotal - prev > 0.005`, начисляем `min(remaining, maxTotal - prev)` через `lotteryService.applyLabMutation(student, slot, newScore, false, LabHistorySource.PROMO_CODE, reason)`.
  - `KT`: проверяем `1..4`, `kt.selectableForAdd` и `max - prev > 0.005`, начисляем через `lotteryService.applyKtMutation(student, slot, newScore)`.
  - `CTF` (перенос остатка): `int addPts = Math.max(1, (int) Math.round(remaining))` → `ScoreAdjustment(..., "Промокод " + code + " (перенос остатка)")`, полностью закрывает остаток.
- Добавляем шаг в `claim.allocations`, обновляем `appliedDelta` и `remainingValue`. Если `remainingValue <= 0.005` (или был перенос в CTF) — переводим `status = APPLIED`, `remainingValue = 0`, `appliedAt = now`.
- Вызываем `leaderboardService.broadcastUpdate()` и возвращаем обновлённый `claim` + свежие `balances`.

**Удаление промокода (`DELETE /api/admin/promo-codes/{id}`):**
- Удаляет промокод и его `promo_code_claims` (как сейчас). Для новых типов промокодов уже начисленные/списанные баллы и оценки за экзамен не откатываются (по аналогии с удалением наград лотереи). В подтверждении удаления в админке явно предупреждаем об этом, если `usedCount > 0`.

### 5.6. REST API контракты

**Админ (`/api/admin/promo-codes`):**
- `GET /api/admin/promo-codes` → `List<PromoCodeResponse>`:
  - `id`, `code`, `modifierType`, `value` (`BigDecimal`), `maxUses`, `usedCount`, `expiresAt` (`Instant | null`), `status` (`"ACTIVE" | "EXHAUSTED" | "EXPIRED"`),
  - `recentClaims`: до 3 последних активаций (`List<PromoCodeClaimDto>`, отсортированных по `claimedAt DESC`),
  - совместимые поля `isUsed`, `usedByStudentId`, `usedByStudentName`, `usedAt` можно оставить либо заменить на `recentClaims` в едином PR (фронтенд и бэкенд в одном репозитории).
- `GET /api/admin/promo-codes/{id}/claims` → `List<PromoCodeClaimDto>`:
  - Полная история применений промокода (`claimedAt DESC`): `id`, `promoCodeId`, `code`, `modifierType`, `value`, `studentId`, `studentName` (ФИО студента, fallback username), `groupName`, `claimedAt`, `appliedAt`, `status`, `remainingValue`, `appliedDelta`, `previousValue`, `newValue`, `allocations`.
  - Если промокод не найден → `404`.
- `POST /api/admin/promo-codes` → `PromoCodeResponse` (принимает `code`, `modifierType`, `value`, `maxUses`, `expiresAt`).
- `DELETE /api/admin/promo-codes/{id}` → `204`.

**Студент (`/api/promo-codes`):**
- `GET /api/promo-codes/my-state` → `StudentPromoStateDto`:
  - `balances`: `StudentLotteryBalancesDto` (CTF, ЛР 1–8, КТ 1–4, `examScore`),
  - `pendingClaims`: `List<PromoCodeClaimDto>` (заявки со статусом `PENDING_TARGET`, `claimedAt ASC`),
  - `history`: `List<PromoCodeClaimDto>` (все активации студента, `claimedAt DESC`).
- `POST /api/promo-codes/redeem` → `RedeemPromoCodeResponse`:
  - `accepted`, `message`, `bonusPoints`, `bonusAttempts`, `claim` (`PromoCodeClaimDto`), `balances` (`StudentLotteryBalancesDto`).
- `POST /api/promo-codes/claims/{claimId}/apply-target`:
  - Запрос: `{ targetSlot: Integer | null, targetSource: LotteryStakeSource | null }`.
  - Ответ: `ApplyPromoTargetResponse(claim, balances)`.
- `POST /api/promo-codes/claim` остаётся как thin wrapper над `redeemCode` для обратной совместимости (если есть внешние/тестовые вызовы).

### 5.7. Фронтенд
Рекомендуется вынести экраны и компоненты промокодов в `frontend/src/features/promo/` (а в `AdminPages.tsx` и `ParticipantPages.tsx` оставить тонкие обёртки), чтобы не раздувать 3200-строчный `AdminPages.tsx`.

**Админка (`AdminPromoCodesManagerPage` → `AdminPromoCodesView`):**
- Панель фильтров: поиск (по коду, типу и студентам из превью) + фильтр статуса (`Все`, `Активные`, `Истекшие`, `Исчерпанные`).
- Колонки таблицы:
  1. `Код` (моноширинный).
  2. `Эффект` (читаемое название типа + значение: например, `+3 ЛР`, `-2 КТ`, `+50 CTF`, `Экзамен: 5`; legacy-типы тоже отображаются корректно с пометкой «устаревший»).
  3. `Статус` (бейдж `Активен` / `Истёк` / `Исчерпан`).
  4. `Срок действия` (`До ДД.ММ.ГГГГ ЧЧ:ММ` или `Без срока`).
  5. `Использования` (`X из Y`).
  6. `История применений`:
     - `usedCount === 0`: «Не использован».
     - `usedCount <= 3`: компактный список 1–3 активаций (`ФИО · ДД.ММ ЧЧ:ММ`), кликабельный для просмотра подробностей.
     - `usedCount > 3`: превью 3 последних активаций + заметная кнопка «Все применения (N)», открывающая модалку с полной историей (`GET /api/admin/promo-codes/{id}/claims`): ФИО, группа, дата/время, статус (`Применён` / `Ожидает распределения`) и краткая расшифровка результата (`ЛР 2: +2, ЛР 3: +1`, `Экзамен: 4 → 5`, `ЛР 4: -2`, и т.п.).
  7. `Действия`: кнопка «История» (при `usedCount > 0`) и «Удалить».
- Модалка создания промокода:
  - Код (автоматический uppercase).
  - Тип бонуса (только 7 новых типов).
  - Значение (адаптивно под тип: для `EXAM_GRADE` — селект/кнопки `2 / 3 / 4 / 5`; для `CTF` — целое `min=1 step=1`; для `LAB`/`KT` — дробное `min=0.5 step=0.5` с возможностью ввода до 2 знаков).
  - Лимит использований (`min=1`, по умолчанию `1`).
  - Необязательное поле «Действует до» (`datetime-local`; если пусто — действует только по лимиту использований). Конвертация локального времени браузера в ISO UTC (`new Date(val).toISOString()`).

**Студент (`PromoCodePage` → `ParticipantPromoCodesView`):**
- Карточка ввода промокода.
- При активации `ADD_LAB` / `ADD_KT` сразу открывается модальное окно `PromoScoreDistributionModal` (точный UX распределения из лотереи: прогресс, уже распределённые бейджи, карточки ЛР 1–8 / КТ 1–4 с превью «Станет: X / Y (остаток Z)», автоматическая разблокировка переноса остатка в соседние категории и CTF при заполнении родной категории до максимума).
- Если у студента есть незавершённые распределения (`pendingClaims.length > 0`) — выше истории отображается заметная карточка-напоминание с кнопкой «Распределить баллы», открывающей модалку для выбранного промокода.
- Карточка «Мои промокоды» (история активаций студента: код, эффект, дата активации, статус, расшифровка куда начислились/откуда списались баллы или какая оценка выставлена).

### 5.8. Что остаётся на усмотрение исполнителя
- Точная вёрстка и компонентная разбивка внутри `frontend/src/features/promo/`.
- Тексты toast-уведомлений (на русском языке, в стиле существующих уведомлений проекта).
- Добавление helper-методов в `PromoCodeClaimRepository` (включая `findByIdForUpdate` и запросы выборки по `promoCodeId` / `studentId` с сортировкой `ORDER BY claimedAt DESC`).
