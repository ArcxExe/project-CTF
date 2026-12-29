import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import type { ScheduleSession } from "@/shared/types/schedule";

export const MONTHS_NOM = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
] as const;

export const MONTHS_GEN = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
] as const;

export const MONTHS_SHORT = [
  "янв",
  "фев",
  "мар",
  "апр",
  "май",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
] as const;

export const DOW_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"] as const;

const MINI_DOW_LABELS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"] as const;

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDateKey(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

interface ScheduleMiniCalendarProps {
  sessions: ScheduleSession[];
  viewYear: number;
  viewMonth: number;
  todayIso: string;
  selectedDate: string | null;
  onChangeMonth: (year: number, month: number) => void;
  onSelectDate: (iso: string | null) => void;
}

export const ScheduleMiniCalendar = ({
  sessions,
  viewYear,
  viewMonth,
  todayIso,
  selectedDate,
  onChangeMonth,
  onSelectDate,
}: ScheduleMiniCalendarProps) => {
  const dotsByDate = useMemo(() => {
    const map = new Map<string, { hasLecture: boolean; hasPractice: boolean }>();
    for (const s of sessions) {
      const d = new Date(s.startsAt);
      if (Number.isNaN(d.getTime())) continue;
      const key = toLocalDateKey(d);
      const entry = map.get(key) ?? { hasLecture: false, hasPractice: false };
      if (s.sessionType === "LECTURE") {
        entry.hasLecture = true;
      } else {
        entry.hasPractice = true;
      }
      map.set(key, entry);
    }
    return map;
  }, [sessions]);

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const totalCells = Math.ceil((offset + daysInMonth) / 7) * 7;
    const startDate = new Date(viewYear, viewMonth, 1 - offset);

    return Array.from({ length: totalCells }, (_, i) => {
      const date = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
      const iso = toLocalDateKey(date);
      return {
        date,
        iso,
        day: date.getDate(),
        isOtherMonth: date.getMonth() !== viewMonth,
      };
    });
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    const d = new Date(viewYear, viewMonth - 1, 1);
    onChangeMonth(d.getFullYear(), d.getMonth());
  };

  const handleNextMonth = () => {
    const d = new Date(viewYear, viewMonth + 1, 1);
    onChangeMonth(d.getFullYear(), d.getMonth());
  };

  const handlePickDay = (iso: string, date: Date, isOtherMonth: boolean) => {
    if (selectedDate === iso) {
      onSelectDate(null);
      return;
    }
    onSelectDate(iso);
    if (isOtherMonth) {
      onChangeMonth(date.getFullYear(), date.getMonth());
    }
  };

  return (
    <div className="sched-side-card" data-testid="schedule-mini-calendar">
      <div className="sched-cal-head">
        <span className="sched-cal-month-title">
          {MONTHS_NOM[viewMonth]} {viewYear}
        </span>
        <div className="sched-cal-nav-group">
          <button
            type="button"
            className="sched-cal-nav-btn"
            aria-label="Предыдущий месяц"
            title="Предыдущий месяц"
            onClick={handlePrevMonth}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="sched-cal-nav-btn"
            aria-label="Следующий месяц"
            title="Следующий месяц"
            onClick={handleNextMonth}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="sched-mini-grid">
        {MINI_DOW_LABELS.map((label) => (
          <span key={label} className="sched-mini-dow">
            {label}
          </span>
        ))}
        {cells.map((cell) => {
          const dots = dotsByDate.get(cell.iso);
          const isToday = cell.iso === todayIso;
          const isSelected = selectedDate === cell.iso;
          const labelParts = [`${cell.day} ${MONTHS_GEN[cell.date.getMonth()]} ${cell.date.getFullYear()}`];
          if (dots?.hasLecture) labelParts.push("есть лекция");
          if (dots?.hasPractice) labelParts.push("есть практика");

          return (
            <button
              key={cell.iso}
              type="button"
              data-date={cell.iso}
              aria-label={labelParts.join(", ")}
              aria-pressed={isSelected}
              className={cn(
                "sched-mini-day",
                cell.isOtherMonth && "sched-mini-day--other",
                isToday && "sched-mini-day--today",
                isSelected && "sched-mini-day--selected",
              )}
              onClick={() => handlePickDay(cell.iso, cell.date, cell.isOtherMonth)}
            >
              <span>{cell.day}</span>
              <span className="sched-mini-dots" aria-hidden="true">
                {dots?.hasLecture && <span className="sched-mini-dot sched-mini-dot--lecture" />}
                {dots?.hasPractice && <span className="sched-mini-dot sched-mini-dot--practice" />}
              </span>
            </button>
          );
        })}
      </div>

      <div className="sched-cal-legend">
        <span className="sched-leg-item">
          <i className="sched-leg-dot sched-leg-dot--lecture" aria-hidden="true" />
          Лекция
        </span>
        <span className="sched-leg-item">
          <i className="sched-leg-dot sched-leg-dot--practice" aria-hidden="true" />
          Практика
        </span>
      </div>
    </div>
  );
};
