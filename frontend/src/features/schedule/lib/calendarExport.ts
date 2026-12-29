import type { ScheduleSession } from "@/shared/types/schedule";

function toGoogleCalendarTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

export function buildGoogleCalendarUrl(
  session: Pick<ScheduleSession, "sessionType" | "cycleNumber" | "title" | "startsAt" | "endsAt" | "location" | "description">,
): string {
  const typeLabel = session.sessionType === "LECTURE" ? "Лекция" : "Практика";
  const text = `${typeLabel} №${session.cycleNumber}: ${session.title}`;
  const dates = `${toGoogleCalendarTimestamp(session.startsAt)}/${toGoogleCalendarTimestamp(session.endsAt)}`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text,
    dates,
  });
  if (session.location && session.location.trim()) {
    params.set("location", session.location.trim());
  }
  if (session.description && session.description.trim()) {
    params.set("details", session.description.trim());
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function formatSessionDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat("ru-RU", {
    weekday: "short",
    day: "2-digit",
    month: "long",
  }).format(date);
}

export function formatTimeRange(startsAt: string, endsAt: string): string {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return "—";
  }
  const timeFmt = new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${timeFmt.format(start)}–${timeFmt.format(end)}`;
}

export function formatDateTimeShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatRemainingDuration(endsAt: string, nowMs: number = Date.now()): string {
  const endMs = new Date(endsAt).getTime();
  if (Number.isNaN(endMs)) {
    return "";
  }
  const diffMin = Math.max(0, Math.ceil((endMs - nowMs) / 60_000));
  if (diffMin <= 0) {
    return "Завершается";
  }
  const hours = Math.floor(diffMin / 60);
  const minutes = diffMin % 60;
  if (hours > 0 && minutes > 0) {
    return `Осталось ${hours} ч ${minutes} мин`;
  }
  if (hours > 0) {
    return `Осталось ${hours} ч`;
  }
  return `Осталось ${minutes} мин`;
}
