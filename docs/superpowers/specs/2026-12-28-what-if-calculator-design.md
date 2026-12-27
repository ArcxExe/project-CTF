# Калькулятор «Что если?» на дашборде студента

## Назначение и цель
Развитие карточки «Прогресс и цель до следующей оценки» на [ParticipantDashboardPage.tsx](file:///home/arcx/code/project-CTF/frontend/src/pages/ParticipantDashboardPage.tsx): студент раскрывает встроенную панель с ползунками и мгновенно видит прогноз итогового рейтинга `S`, долей `L%`/`K%`/`C%` и оценки по шкале своей группы/потока.

## Состав (goals / non-goals / anti-goals)
- **Входит:**
  - Кнопка **«Калькулятор „Что если?“»** внутри карточки прогресса, раскрывающая панель с ползунками (по умолчанию свёрнута, чтобы не перегружать дашборд).
  - 3 ползунка (с синхронным числовым вводом): **ЛР** (`0..labMax`, по умолчанию `143`), **КТ** (`0..ktMax`), **CTF** (`0..ctfNorm`).
  - Переключатель **«Все 8 ЛР зачтены»** (влияет на допуск `isEligible`, инициализируется текущим значением студента).
  - Мгновенный пересчёт `S = 0.50·L% + 0.25·K% + 0.25·C%`, порогов `3/4/5`, остатков баллов до следующей оценки и итоговой оценки с пометкой **«Прогноз»** и кнопкой **«Сбросить»**.
  - Учёт правил курса: без допуска (не все 8 ЛР зачтены) — недопуск; для «5» дополнительно нужно `L% ≥ 60%` и `K% ≥ 60%`; если у студента уже выставлена оценка за экзамен (`examScore`), дополнительно показывается `max(накопительная, экзамен)`.
- **Не входит:**
  - Отдельный ползунок «доп. баллы» (в платформе отдельного веса нет: корректировки и промокоды идут в ЛР, КТ или CTF).
  - Сохранение сценариев на сервере и изменение реальных баллов студента.
  - Отдельный выбор предполагаемой оценки за экзамен (не требуется на этом этапе).
- **Анти-цели:**
  - Нельзя показывать расходящийся с ведомостью расчёт (например, хардкодить `ctfNorm = 40`, `ktMax = 100` или шкалу `50/70/85`, если для группы/потока настроены свои значения).

## Ограничения
- Формула должна совпадать с [StudentScoreCalculator.java](file:///home/arcx/code/project-CTF/backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentScoreCalculator.java) и [GradingService.java](file:///home/arcx/code/project-CTF/backend/src/main/java/com/arcx/ctfplatform/academic/service/GradingService.java).
- Сохранить обратную совместимость конструкторов `StudentDashboardResponse` для существующих тестов.
- Для статусов `UNLINKED`, `PENDING_BINDING_VERIFICATION`, `BLOCKED`, `DISQUALIFIED` кнопка калькулятора скрывается (решение по умолчанию).

## Рассмотренные подходы (Approaches)
1. **Расширить `/api/student/dashboard` + мгновенный расчёт на фронте (выбран):**
   - Бэкенд отдаёт реальные параметры студента и нормализованную шкалу оценивания потока/группы; фронт считает прогноз чистой функцией без сетевых запросов.
   - *Плюс:* мгновенный отклик ползунков, нулевая нагрузка на API.
   - *Минус:* логика применения шкалы дублируется на фронте — страхуем юнит-тестами на граничные случаи.
2. **Серверный расчёт через отдельный эндпоинт:**
   - *Плюс:* единый источник правды.
   - *Минус:* задержка при перетаскивании ползунков и лишние запросы ради простой арифметики.
3. **Только текущие данные дашборда без правки бэкенда:**
   - Отброшен, так как в ответе нет `ktMax`, `ctfNorm` и `isEligible`.

## Архитектура решения

### Backend
- [GradingService.java](file:///home/arcx/code/project-CTF/backend/src/main/java/com/arcx/ctfplatform/academic/service/GradingService.java): добавить метод `resolveScaleIntervals(UUID flowId, List<GradingScale> preloadedScales)`, возвращающий отсортированный список интервалов `{ minScore, maxScore, grade }`, уже приведённых к процентам `0..100` (общая логика с `calculateGrade`).
- [StudentDashboardResponse.java](file:///home/arcx/code/project-CTF/backend/src/main/java/com/arcx/ctfplatform/academic/dto/StudentDashboardResponse.java): добавить поля (с перегрузкой конструктора для обратной совместимости):
  - `double ktMax`
  - `int ctfNorm`
  - `boolean isEligible`
  - `double lPercent`
  - `double kPercent`
  - `double cPercent`
  - `Integer examScore`
  - `List<GradingScaleInterval> gradingScale` (record `{ double minScore, double maxScore, int grade }`)
- [StudentDashboardService.java](file:///home/arcx/code/project-CTF/backend/src/main/java/com/arcx/ctfplatform/academic/service/StudentDashboardService.java): заполнять новые поля из `GradebookRowDto` (если `maxTotalKt <= 0` — запасное значение `100.0`; `ctfNorm` через `sanitizeCtfNorm`) и из `gradingService.resolveScaleIntervals(flowId, allValidScales)`.

### Frontend
- [studentDashboard.ts](file:///home/arcx/code/project-CTF/frontend/src/shared/api/services/studentDashboard.ts): добавить опциональные поля в `StudentDashboardResponse` и тип `GradingScaleInterval`.
- `frontend/src/features/grading/whatIfCalculator.ts` — чистая логика:
  - `calculateWhatIf(input, context)` -> `lPercent`, `kPercent`, `cPercent`, `sScore`, `cumulativeGrade` (`number | null` при недопуске), `finalGrade`, `nextGrade`, `pointsToNextGrade`, `gradeTargets`, `missingHonorsCondition` (когда `S` хватает на «5», но `L% < 60` или `K% < 60`).
  - Повторяет граничные правила `GradingService.calculateGrade` (терпимость разрыва `1.0 + 1e-9`, выбор высшего интервала с `min <= s` при попадании в зазор, фолбэк `50/70/85` при пустом `gradingScale`).
  - Для CTF ползунок ограничен `[0, ctfNorm]`; если текущий `ctfScore > ctfNorm`, при инициализации зажимается до `ctfNorm` с поясняющей подписью, что выше нормы `C%` уже 100%.
- `frontend/src/features/grading/WhatIfCalculator.tsx` — компактная раскрывающаяся панель:
  - 3 строки: ползунок `<input type="range">` + компактный `<input type="number">` + текущий вклад в `%` и `S`.
  - Чекбокс/переключатель «Все 8 ЛР зачтены» с подсказкой о допуске.
  - Индикация условий для «5» (`L% ≥ 60%`, `K% ≥ 60%`) и примечание, если уже есть `examScore`.
  - Кнопка «Сбросить» (активна, когда значения отличаются от реальных).
- [ParticipantDashboardPage.tsx](file:///home/arcx/code/project-CTF/frontend/src/pages/ParticipantDashboardPage.tsx):
  - Кнопка «Калькулятор „Что если?“» в шапке карточки прогресса.
  - При активном режиме и изменённых значениях: бейдж «Прогноз», прогресс-бар, итоговый балл `S` и карточки целей `3/4/5` отображают прогнозные значения (плюс дельта к текущему `S`, например `+6.40`), а при закрытии или нажатии «Сбросить» возвращаются к реальным.

## Тестирование
- Backend: расширить [StudentDashboardServiceTest.java](file:///home/arcx/code/project-CTF/backend/src/test/java/com/arcx/ctfplatform/academic/service/StudentDashboardServiceTest.java) (проверка `ktMax`, `ctfNorm`, `isEligible`, `lPercent`/`kPercent`/`cPercent`, `examScore` и flow-specific `gradingScale` с дробными коэффициентами).
- Frontend:
  - `whatIfCalculator.test.ts`: формула `S`, дефолтная и кастомная шкалы (включая зазоры и границы), правило `L≥60% && K≥60%` для «5», недопуск без 8 ЛР, `ctfScore > ctfNorm`, `examScore` override.
  - Расширить [ParticipantDashboardPage.test.tsx](file:///home/arcx/code/project-CTF/frontend/src/pages/ParticipantDashboardPage.test.tsx): раскрытие калькулятора, пересчёт оценки при изменении ползунков/инпутов, переключение допуска, сброс, скрытие кнопки при неактивном `bindingStatus`.

## Что остаётся на усмотрение исполнителя
- Точные отступы, иконки и адаптивная вёрстка ползунков в существующих дизайн-токенах Tailwind.
- Шаг ползунков (`1` для ЛР/CTF, `0.5` для КТ либо `1` в зависимости от `ktMax`).
