import { formatAudienceScopeLabel, type AudienceScopeTargetInfo } from "@/features/academic/ui/AudienceScopeFields";
import { normalizeCompetitionStatus } from "@/shared/lib/competitionFilters";
import { getCompetitionWindowState, parseCompetitionDate } from "@/shared/lib/competitionWindow";
import type { Competition } from "@/shared/types/competition";

const stripMarkdownInline = (text: string): string =>
  text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^\s*([-*+]|\d+\.)\s+/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/(?<!\w)(\*|_)(.*?)\1(?!\w)/g, "$2")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const extractPlainTextPreview = (markdown?: string | null): string => {
  if (!markdown || !markdown.trim()) {
    return "";
  }

  const withoutBlocks = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s*\|.*\|\s*$/gm, "")
    .replace(/^\s*\|?[\s:-]+\|[\s|:-]*$/gm, "");

  const stripped = stripMarkdownInline(withoutBlocks);
  if (stripped) {
    return stripped;
  }

  return stripMarkdownInline(markdown.replace(/\|/g, " "));
};

const formatShortDayMonth = (date: Date): string =>
  date
    .toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
    .replace(/\.$/, "")
    .replace(/\s+\./, "");

const formatTime = (date: Date): string =>
  date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

const isSameCalendarDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export const formatCompactPeriod = (
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
): { label: string; title: string } => {
  const start = parseCompetitionDate(startsAt);
  const end = parseCompetitionDate(endsAt);

  const titleStart = start ? start.toLocaleString("ru-RU") : "Не указан (открыто сразу)";
  const titleEnd = end ? end.toLocaleString("ru-RU") : "Без ограничения по времени";
  const title = `Старт: ${titleStart} · Финиш: ${titleEnd}`;

  if (start && end) {
    if (isSameCalendarDay(start, end)) {
      return {
        label: `${formatShortDayMonth(start)} · ${formatTime(start)}–${formatTime(end)}`,
        title,
      };
    }
    return {
      label: `${formatShortDayMonth(start)}, ${formatTime(start)} – ${formatShortDayMonth(end)}, ${formatTime(end)}`,
      title,
    };
  }

  if (start) {
    return {
      label: `с ${formatShortDayMonth(start)} · ${formatTime(start)}`,
      title,
    };
  }

  if (end) {
    return {
      label: `до ${formatShortDayMonth(end)} · ${formatTime(end)}`,
      title,
    };
  }

  return {
    label: "Без ограничений",
    title,
  };
};

export const formatCompactAudienceScope = (item: AudienceScopeTargetInfo): string => {
  if (!item.visibilityScope || item.visibilityScope === "ALL") {
    return "Для всех";
  }

  const flowNames = item.targetFlowNames?.filter(Boolean) ?? [];
  const groupNames = item.targetGroupNames?.filter(Boolean) ?? [];
  const named = [...flowNames, ...groupNames];
  if (named.length > 0) {
    return named.join(", ");
  }

  const fallbackParts: string[] = [];
  if ((item.targetFlowIds?.length ?? 0) > 0) {
    fallbackParts.push(`Потоков: ${item.targetFlowIds?.length}`);
  }
  if ((item.targetGroupIds?.length ?? 0) > 0) {
    fallbackParts.push(`Групп: ${item.targetGroupIds?.length}`);
  }

  return fallbackParts.length > 0 ? fallbackParts.join(" · ") : "Адресный доступ";
};

export { formatAudienceScopeLabel };

export interface CompetitionStatusMeta {
  normalized: "active" | "draft" | "completed";
  label: string;
  badgeTone: "success" | "neutral" | "info";
  topBarClass: string;
  dotClass: string;
}

export const getCompetitionStatusMeta = (
  status: Competition["status"],
): CompetitionStatusMeta => {
  const normalized = normalizeCompetitionStatus(status);
  if (normalized === "active") {
    return {
      normalized,
      label: "Активно",
      badgeTone: "success",
      topBarClass: "bg-emerald-500",
      dotClass: "bg-emerald-500",
    };
  }
  if (normalized === "draft") {
    return {
      normalized,
      label: "Черновик",
      badgeTone: "neutral",
      topBarClass: "bg-slate-400 dark:bg-slate-500",
      dotClass: "bg-slate-400 dark:bg-slate-500",
    };
  }
  return {
    normalized,
    label: "Завершено",
    badgeTone: "info",
    topBarClass: "bg-blue-500",
    dotClass: "bg-blue-500",
  };
};

export interface CompetitionWindowMeta {
  label: string;
  tone: "success" | "neutral" | "danger" | "warning";
  fullLabel: string;
}

export const getCompetitionWindowMeta = (
  competition: Pick<Competition, "status" | "startsAt" | "endsAt">,
): CompetitionWindowMeta => {
  const { isActiveStatus, isEnded, isNotStarted, isWindowOpen } =
    getCompetitionWindowState(competition);

  if (isWindowOpen) {
    return { label: "Открыто", tone: "success", fullLabel: "Окно сдачи: открыто" };
  }
  if (!isActiveStatus) {
    return { label: "Закрыто", tone: "neutral", fullLabel: "Окно сдачи: закрыто" };
  }
  if (isEnded) {
    return { label: "Срок истёк", tone: "danger", fullLabel: "Окно сдачи: срок истёк" };
  }
  if (isNotStarted) {
    return {
      label: "Ожидает старта",
      tone: "warning",
      fullLabel: "Окно сдачи: ожидает старта",
    };
  }
  return { label: "Закрыто", tone: "neutral", fullLabel: "Окно сдачи: закрыто" };
};
