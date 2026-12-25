import { createElement } from "react";
import type { LabStatus } from "@/shared/api/services/labs";
import { Badge, type BadgeProps } from "@/shared/ui/Badge/Badge";

export interface LabSourceMeta {
  label: string;
  tone: NonNullable<BadgeProps["tone"]>;
}

export const LAB_SOURCE_META: Record<string, LabSourceMeta> = {
  GRADEBOOK: { label: "Ведомость", tone: "info" },
  DEFENSE: { label: "Защита ЛР", tone: "info" },
  PROMO_CODE: { label: "Промокод", tone: "info" },
  IMPORT: { label: "Импорт", tone: "neutral" },
  ADMIN_CREDIT: { label: "Зачёт", tone: "success" },
  ADMIN_REVOKE: { label: "Снятие зачёта", tone: "danger" },
  LOTTERY: { label: "Лотерея", tone: "warning" },
  BLACKJACK: { label: "Блэкджек", tone: "warning" },
  ROULETTE: { label: "Рулетка", tone: "warning" },
  SLOTS: { label: "Слоты", tone: "warning" },
  CRASH: { label: "Краш", tone: "warning" },
  DROP: { label: "CTF-drop", tone: "warning" },
  POKER: { label: "Покер", tone: "warning" },
};

export const getLabSourceMeta = (source: string): LabSourceMeta =>
  LAB_SOURCE_META[source] ?? { label: source, tone: "neutral" };

export const LAB_STATUS_META: Record<
  LabStatus,
  { label: string; shortLabel: string; tone: NonNullable<BadgeProps["tone"]> }
> = {
  accepted: { label: "Зачтено", shortLabel: "Зачтено", tone: "success" },
  needs_confirm: { label: "Ожидает зачёта", shortLabel: "Ждёт зачёта", tone: "warning" },
  not_started: { label: "Не сдано", shortLabel: "Не сдано", tone: "neutral" },
};

export const LabStatusBadge = ({
  status,
  short = false,
  className,
}: {
  status: LabStatus;
  short?: boolean;
  className?: string;
}) => {
  const meta = LAB_STATUS_META[status];
  return createElement(Badge, { tone: meta.tone, className }, short ? meta.shortLabel : meta.label);
};
