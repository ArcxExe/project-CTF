import {
  BarChart3,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  Clock,
  Flag,
  FlaskConical,
  FolderOpen,
  GraduationCap,
  Hourglass,
  Info,
  RotateCcw,
  TrendingUp,
  Trophy,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import type {
  NotificationCategoryPrefs,
  NotificationType,
} from "@/shared/api/services/notifications";

export interface NotificationTypeMeta {
  label: string;
  Icon: LucideIcon;
  badgeClass: string;
  prefKey?: keyof NotificationCategoryPrefs;
}

export const TYPE_META: Record<NotificationType, NotificationTypeMeta> = {
  TEST_OPENED: {
    label: "Тест",
    Icon: ClipboardCheck,
    badgeClass: "bg-primary/10 text-primary",
    prefKey: "tests",
  },
  TEST_ATTEMPT_GRANTED: {
    label: "Доп. попытка",
    Icon: RotateCcw,
    badgeClass: "bg-primary/10 text-primary",
    prefKey: "tests",
  },
  QUIZ_REVIEWED: {
    label: "Тест",
    Icon: ClipboardCheck,
    badgeClass: "bg-success/10 text-success",
    prefKey: "tests",
  },
  COMPETITION_SCHEDULED: {
    label: "CTF",
    Icon: CalendarClock,
    badgeClass: "bg-primary/10 text-primary",
    prefKey: "ctf",
  },
  COMPETITION_STARTING_SOON: {
    label: "CTF",
    Icon: Clock,
    badgeClass: "bg-warning/15 text-warning",
    prefKey: "ctf",
  },
  COMPETITION_OPENED: {
    label: "CTF",
    Icon: Flag,
    badgeClass: "bg-danger/10 text-danger",
    prefKey: "ctf",
  },
  COMPETITION_ENDING_SOON: {
    label: "CTF",
    Icon: Hourglass,
    badgeClass: "bg-warning/15 text-warning",
    prefKey: "ctf",
  },
  LAB_UPDATED: {
    label: "ЛР",
    Icon: FlaskConical,
    badgeClass: "bg-warning/15 text-warning",
    prefKey: "labs",
  },
  KT_SCORE_UPDATED: {
    label: "КТ",
    Icon: BarChart3,
    badgeClass: "bg-primary/10 text-primary",
    prefKey: "kt",
  },
  CTF_SCORE_UPDATED: {
    label: "Баллы CTF",
    Icon: Trophy,
    badgeClass: "bg-primary/10 text-primary",
    prefKey: "ctfScore",
  },
  SCORE_ADJUSTMENT: {
    label: "Баллы",
    Icon: TrendingUp,
    badgeClass: "bg-primary/10 text-primary",
    prefKey: "ctfScore",
  },
  EXAM_GRADE_UPDATED: {
    label: "Экзамен",
    Icon: GraduationCap,
    badgeClass: "bg-primary/10 text-primary",
    prefKey: "exam",
  },
  MATERIAL_PUBLISHED: {
    label: "Материал",
    Icon: FolderOpen,
    badgeClass: "bg-primary/10 text-primary",
    prefKey: "materials",
  },
  CLASS_SCHEDULED: {
    label: "Расписание",
    Icon: CalendarDays,
    badgeClass: "bg-info/15 text-primary",
    prefKey: "schedule",
  },
  CLASS_UPDATED: {
    label: "Расписание",
    Icon: CalendarDays,
    badgeClass: "bg-info/15 text-primary",
    prefKey: "schedule",
  },
  BINDING_STATUS: {
    label: "Привязка",
    Icon: UserCheck,
    badgeClass: "bg-success/10 text-success",
  },
  SYSTEM: {
    label: "Система",
    Icon: Info,
    badgeClass: "bg-muted text-muted-foreground",
  },
};

export function getPreferenceCategoryKey(
  type: NotificationType,
): keyof NotificationCategoryPrefs | undefined {
  return TYPE_META[type]?.prefKey;
}

export function formatNotificationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMs >= 0 && diffMin < 1) {
    return "только что";
  }
  if (diffMs >= 0 && diffMin < 60) {
    return `${diffMin} мин. назад`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffMs >= 0 && diffHours < 24) {
    return `${diffHours} ч. назад`;
  }
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
