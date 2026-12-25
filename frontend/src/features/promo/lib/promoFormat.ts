import type {
  CreatablePromoEffectType,
  LegacyPromoEffectType,
  PromoCodeClaim,
  PromoCodeStatus,
  PromoEffectType,
} from "@/shared/api/services/promoCodes";
import { formatAllocationTarget, type LotteryRewardType } from "@/shared/types/lottery";
import type { BadgeProps } from "@/shared/ui/Badge/Badge";

export interface CreatablePromoTypeOption {
  value: CreatablePromoEffectType;
  label: string;
}

export const CREATABLE_PROMO_TYPE_OPTIONS: CreatablePromoTypeOption[] = [
  { value: "ADD_CTF", label: "+ Баллы CTF" },
  { value: "SUB_CTF", label: "− Баллы CTF" },
  { value: "ADD_LAB", label: "+ Баллы к ЛР" },
  { value: "SUB_LAB", label: "− Баллы к ЛР" },
  { value: "ADD_KT", label: "+ Баллы к КТ" },
  { value: "SUB_KT", label: "− Баллы к КТ" },
  { value: "EXAM_GRADE", label: "Оценка за экзамен" },
];

export const PROMO_STATUS_META: Record<
  PromoCodeStatus,
  { label: string; tone: NonNullable<BadgeProps["tone"]> }
> = {
  ACTIVE: { label: "Активен", tone: "success" },
  EXPIRED: { label: "Истёк", tone: "neutral" },
  EXHAUSTED: { label: "Исчерпан", tone: "warning" },
};

const PROMO_TYPE_LABELS: Record<PromoEffectType, string> = {
  ADD_CTF: "+ Баллы CTF",
  SUB_CTF: "− Баллы CTF",
  ADD_LAB: "+ Баллы к ЛР",
  SUB_LAB: "− Баллы к ЛР",
  ADD_KT: "+ Баллы к КТ",
  SUB_KT: "− Баллы к КТ",
  EXAM_GRADE: "Оценка за экзамен",
  FIXED_ADD: "Фикс. прибавка (устар.)",
  FIXED_SUB: "Фикс. вычет (устар.)",
  DOUBLE_COEFF: "Двойной коэффициент (устар.)",
  TEMP_MULTIPLIER: "Врем. множитель (устар.)",
};

export function isLegacyPromoType(type: PromoEffectType): type is LegacyPromoEffectType {
  return (
    type === "FIXED_ADD" ||
    type === "FIXED_SUB" ||
    type === "DOUBLE_COEFF" ||
    type === "TEMP_MULTIPLIER"
  );
}

export function formatPromoNumber(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(Number(val))) {
    return "0";
  }
  const num = Number(val);
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

export function formatPromoTypeLabel(type: PromoEffectType): string {
  return PROMO_TYPE_LABELS[type] ?? type;
}

export function formatPromoEffect(type: PromoEffectType, value: number): string {
  const formatted = formatPromoNumber(value);
  switch (type) {
    case "ADD_CTF":
      return `+${formatted} CTF`;
    case "SUB_CTF":
      return `-${formatted} CTF`;
    case "ADD_LAB":
      return `+${formatted} ЛР`;
    case "SUB_LAB":
      return `-${formatted} ЛР`;
    case "ADD_KT":
      return `+${formatted} КТ`;
    case "SUB_KT":
      return `-${formatted} КТ`;
    case "EXAM_GRADE":
      return `Экзамен: ${formatted}`;
    case "FIXED_ADD":
      return `+${formatted} (устар.)`;
    case "FIXED_SUB":
      return `-${formatted} (устар.)`;
    case "DOUBLE_COEFF": {
      const coeff = Number(value) > 0 ? Number(value) : 2;
      return `×${formatPromoNumber(coeff)} (устар.)`;
    }
    case "TEMP_MULTIPLIER": {
      const coeff = Number(value) > 0 ? Number(value) : 2;
      return `×${formatPromoNumber(coeff)} (устар.)`;
    }
  }
}

function isPenaltyType(type: PromoEffectType | null): boolean {
  return type === "SUB_CTF" || type === "SUB_LAB" || type === "SUB_KT";
}

export function formatClaimOutcome(claim: PromoCodeClaim): string {
  if (claim.status === "PENDING_TARGET") {
    return `Осталось распределить: ${formatPromoNumber(claim.remainingValue)} б.`;
  }

  if (claim.modifierType === "EXAM_GRADE") {
    const nextVal = claim.newValue ?? claim.value;
    const prevVal = claim.previousValue;
    if (prevVal != null && nextVal != null) {
      if (Number(prevVal) === Number(nextVal)) {
        return `Экзамен: ${formatPromoNumber(nextVal)} (без изменений)`;
      }
      return `Экзамен: ${formatPromoNumber(prevVal)} → ${formatPromoNumber(nextVal)}`;
    }
    return `Экзамен: ${formatPromoNumber(nextVal)}`;
  }

  if (claim.allocations && claim.allocations.length > 0) {
    const fallbackType: LotteryRewardType =
      claim.modifierType && !isLegacyPromoType(claim.modifierType)
        ? claim.modifierType
        : "ADD_CTF";
    return claim.allocations
      .map((allocation) => {
        const target = formatAllocationTarget(allocation, fallbackType);
        const rawDelta = Number(allocation.delta);
        const sign = rawDelta > 0 ? "+" : "";
        return `${target}: ${sign}${formatPromoNumber(rawDelta)}`;
      })
      .join(", ");
  }

  if (isPenaltyType(claim.modifierType) && Number(claim.appliedDelta) === 0) {
    return "Списано 0 б.";
  }

  if (claim.modifierType === "ADD_CTF" || claim.modifierType === "SUB_CTF") {
    const delta = Number(claim.appliedDelta);
    const sign = delta > 0 ? "+" : "";
    return `CTF: ${sign}${formatPromoNumber(delta)}`;
  }

  if (claim.modifierType && claim.value != null) {
    return formatPromoEffect(claim.modifierType, claim.value);
  }

  return "Применено";
}
