# Дизайн: Расписание занятий, самоотметка «О» и динамическое количество пар по группе

**Дата:** 2026-12-29  
**Статус:** Утверждён пользователем  
**Ветка:** `feat/schedule-and-dynamic-attendance`

## 1. Цель и мотивация
Преподаватель должен удобно планировать занятия (лекции и практики/лабы) с датой, временем, аудиторией, описанием и прикреплёнными материалами курса, а также задавать произвольное количество лекций и практик для каждой группы (по умолчанию `8` и `8`). Студент получает отдельную вкладку «Расписание», уведомления (тост на сайте и в Telegram-бот), экспорт в Google Calendar и Apple Calendar (`.ics`), карточку текущей пары на главной и возможность отметиться на занятии во время его проведения (метка **«О»** синего цвета в журнале преподавателя).

## 2. Ключевые решения
- **Подход:** Подход A — расширение `AcademicGroup` (`lectures_count`, `practices_count`), расширение `AttendanceStatus` значением `SELF_MARKED`, новые таблицы `schedule_sessions` и `schedule_session_materials`.
- **Окно самоотметки «О»:** Вариант 1 — студент может отметить присутствие только в интервале `[startsAt - 15 мин, endsAt]`, и только пока преподаватель не выставил финальный статус (`PRESENT`/`ABSENT`/`EXCUSED`).
- **Влияние «О» на процент посещаемости:** `SELF_MARKED` не учитывается ни в числителе, ни в знаменателе расчёта `%` до подтверждения преподавателем.

## 3. Схема БД (`V93__schedule_and_dynamic_attendance.sql`)
- `academic_groups`: `lectures_count INT NOT NULL DEFAULT 8 CHECK (1..30)`, `practices_count INT NOT NULL DEFAULT 8 CHECK (1..30)`.
- `student_attendance`:
  - `cycle_number CHECK (BETWEEN 1 AND 30)`.
  - `status CHECK (IN ('PRESENT', 'ABSENT', 'EXCUSED', 'SELF_MARKED'))`.
  - `self_marked_at TIMESTAMPTZ`.
- `schedule_sessions`:
  - `id`, `scope` (`GROUP` | `STREAM`), `group_id`, `flow_id`, `session_type` (`LECTURE` | `PRACTICE`), `cycle_number` (`1..30`), `title`, `location`, `description`, `starts_at`, `ends_at`, `created_by`, `created_at`, `updated_at`.
- `schedule_session_materials`: `(session_id, material_id, sort_order)`.
- `student_notification_preferences`: `site_toast_schedule BOOLEAN NOT NULL DEFAULT TRUE`, `tg_schedule BOOLEAN NOT NULL DEFAULT TRUE`.

## 4. API
### Группы
- `PATCH /api/groups/{id}/attendance-counts` (`ADMIN`, `INSTRUCTOR`) — обновление `lecturesCount` и `practicesCount` (`1..30`).
- Поля `lecturesCount` / `practicesCount` также доступны в стандартном создании/обновлении группы.

### Посещаемость
- `GET /api/academic/attendance/sheet`, `GET /api/academic/attendance/me` — возвращают `lecturesCount`, `practicesCount`, карты `1..lecturesCount` и `1..practicesCount`, статус `SELF_MARKED`.
- `POST /api/academic/attendance/confirm-self-marked` (`ADMIN`, `INSTRUCTOR`) — массовое подтверждение `SELF_MARKED → PRESENT` для выбранной группы и занятия.
- CSV/XLSX экспорт использует динамические границы по группе и формат `"о"` для `SELF_MARKED`.

### Расписание
- `ADMIN`/`INSTRUCTOR`: `GET /api/admin/schedule`, `POST /api/admin/schedule`, `PUT /api/admin/schedule/{id}`, `DELETE /api/admin/schedule/{id}`.
- Студент: `GET /api/schedule/my`, `GET /api/schedule/my/{id}`, `POST /api/schedule/my/{id}/check-in`, `DELETE /api/schedule/my/{id}/check-in`, `GET /api/schedule/my/export.ics`, `GET /api/schedule/my/{id}/export.ics`.
- `GET /api/student/dashboard` возвращает `currentSession` и `nextSession`.

## 5. Уведомления и Telegram
- Типы: `CLASS_SCHEDULED`, `CLASS_UPDATED` (категория `SCHEDULE`).
- Включены по умолчанию для тостов на сайте и Telegram-бота.
- Ссылка: `/participant/schedule?session={id}`.
- В `telegram/tgcloud/lib/chat.js` добавлены иконка `🗓️` и кнопка «Открыть расписание».

## 6. UI
- **Преподаватель (`/admin/attendance`):** подвкладки «Журнал посещаемости» и «Расписание», инлайн-настройка `Лекций / Практик` для группы, синяя ячейка «О» и кнопка массового подтверждения `О→П (k)`.
- **Преподаватель (`/admin/groups`):** поля количества лекций и практик в форме и таблице групп.
- **Студент (`/participant/schedule`):** отдельная вкладка «Расписание», карточки занятий с фильтрами, экспорт `.ics`, модалка деталей занятия (описание, материалы из вкладки «Материалы», отметка присутствия в окне `[startsAt - 15m, endsAt]`, Google Calendar и `.ics`).
- **Студент (`/participant/dashboard`):** карточка текущей пары с таймером оставшегося времени и быстрым переходом к паре; при отсутствии текущей — компактная полоска ближайшей пары.
- **Студент (`/participant/profile`):** динамические лимиты вместо хардкода `8`/`16` и отображение синей «О».
