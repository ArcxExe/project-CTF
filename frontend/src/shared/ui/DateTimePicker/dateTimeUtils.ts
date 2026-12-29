export const MAX_DAY_MINUTES = 23 * 60 + 59;

export const MONTHS_RU = [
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

export const MONTHS_SHORT_RU = [
  "Янв",
  "Фев",
  "Мар",
  "Апр",
  "Май",
  "Июн",
  "Июл",
  "Авг",
  "Сен",
  "Окт",
  "Ноя",
  "Дек",
] as const;

export const WEEKDAYS_RU = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"] as const;

const pad2 = (n: number): string => String(n).padStart(2, "0");

export function parseIsoDate(isoDate: string): Date | null {
  const match = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatDisplayDate(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return isoDate;
  return `${pad2(parsed.getDate())}.${pad2(parsed.getMonth() + 1)}.${parsed.getFullYear()}`;
}

export function isSameCalendarDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function parseTimeToMinutes(raw: string): number | null {
  const clean = raw.trim().replace(/[.,;\s-]/g, ":");
  let h: number;
  let m: number;

  if (/^\d{4}$/.test(clean)) {
    h = Number(clean.slice(0, 2));
    m = Number(clean.slice(2, 4));
  } else {
    const match = clean.match(/^(\d{1,2}):(\d{1,2})$/);
    if (!match) return null;
    h = Number(match[1]);
    m = Number(match[2]);
  }

  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatMinutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(MAX_DAY_MINUTES, Math.round(minutes)));
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

export function formatDurationRu(minutes: number): string {
  if (minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h} ч ${m} м`;
  if (h) return `${h} ч`;
  return `${m} мин`;
}

export function addMinutesClamped(timeStr: string, minutesToAdd: number): string {
  const base = parseTimeToMinutes(timeStr);
  if (base === null) return timeStr;
  return formatMinutesToTime(Math.max(0, Math.min(MAX_DAY_MINUTES, base + minutesToAdd)));
}

export function shiftEndTimePreservingDuration(
  prevStart: string,
  prevEnd: string,
  nextStart: string,
  fallbackDurationMin = 90,
): string {
  const prevStartMin = parseTimeToMinutes(prevStart);
  const prevEndMin = parseTimeToMinutes(prevEnd);
  const nextStartMin = parseTimeToMinutes(nextStart);
  if (nextStartMin === null) return prevEnd;

  const prevDur =
    prevStartMin !== null && prevEndMin !== null && prevEndMin > prevStartMin
      ? prevEndMin - prevStartMin
      : fallbackDurationMin;

  return formatMinutesToTime(Math.min(MAX_DAY_MINUTES, nextStartMin + prevDur));
}

export function generateStartSlots(): number[] {
  const slots: number[] = [];
  for (let m = 0; m <= 23 * 60 + 45; m += 15) {
    slots.push(m);
  }
  return slots;
}

export function generateEndSlots(startMinutes: number): number[] {
  const slots: number[] = [];
  const safeStart = Math.max(0, Math.min(MAX_DAY_MINUTES, startMinutes));
  for (let t = safeStart + 15; t <= MAX_DAY_MINUTES; t += 15) {
    slots.push(t);
  }
  if (slots.length === 0 && safeStart < MAX_DAY_MINUTES) {
    slots.push(MAX_DAY_MINUTES);
  }
  return slots;
}
