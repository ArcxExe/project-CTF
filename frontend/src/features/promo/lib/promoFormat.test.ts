import { describe, expect, it } from "vitest";
import { getLabSourceMeta } from "@/features/labs/labSourceMeta";
import type { PromoCodeClaim } from "@/shared/api/services/promoCodes";
import {
  CREATABLE_PROMO_TYPE_OPTIONS,
  PROMO_STATUS_META,
  formatClaimOutcome,
  formatPromoEffect,
  formatPromoNumber,
  formatPromoTypeLabel,
  isLegacyPromoType,
} from "./promoFormat";

const makeClaim = (overrides: Partial<PromoCodeClaim> = {}): PromoCodeClaim => ({
  id: "claim-1",
  promoCodeId: "promo-1",
  code: "TESTCODE",
  modifierType: "ADD_LAB",
  value: 3,
  studentId: "student-1",
  studentName: "Иванов Иван",
  groupName: "ИКБО-01-23",
  claimedAt: "2026-12-25T12:00:00Z",
  appliedAt: "2026-12-25T12:01:00Z",
  status: "APPLIED",
  remainingValue: 0,
  appliedDelta: 3,
  previousValue: null,
  newValue: null,
  allocations: [],
  ...overrides,
});

describe("promoFormat", () => {
  it("formats promo numbers without trailing zeroes", () => {
    expect(formatPromoNumber(3)).toBe("3");
    expect(formatPromoNumber(3.0)).toBe("3");
    expect(formatPromoNumber(1.5)).toBe("1.5");
    expect(formatPromoNumber(2.25)).toBe("2.25");
  });

  it("formats promo effects for new and legacy types", () => {
    expect(formatPromoEffect("ADD_LAB", 3)).toBe("+3 ЛР");
    expect(formatPromoEffect("SUB_KT", 1.5)).toBe("-1.5 КТ");
    expect(formatPromoEffect("ADD_CTF", 50)).toBe("+50 CTF");
    expect(formatPromoEffect("SUB_CTF", 25)).toBe("-25 CTF");
    expect(formatPromoEffect("ADD_KT", 2)).toBe("+2 КТ");
    expect(formatPromoEffect("SUB_LAB", 0.5)).toBe("-0.5 ЛР");
    expect(formatPromoEffect("EXAM_GRADE", 5)).toBe("Экзамен: 5");
    expect(formatPromoEffect("FIXED_ADD", 10)).toContain("10");
    expect(formatPromoEffect("DOUBLE_COEFF", 2)).toContain("2");
    expect(formatPromoEffect("FIXED_ADD", 10)).toMatch(/устар/i);
    expect(formatPromoEffect("DOUBLE_COEFF", 2)).toMatch(/устар/i);
    expect(formatPromoEffect("DOUBLE_COEFF", 0)).toBe("×2 (устар.)");
    expect(formatPromoEffect("DOUBLE_COEFF", -1)).toBe("×2 (устар.)");
    expect(formatPromoEffect("TEMP_MULTIPLIER", 0)).toBe("×2 (устар.)");
    expect(formatPromoEffect("TEMP_MULTIPLIER", -3)).toBe("×2 (устар.)");
  });

  it("identifies legacy promo types and exposes only creatable types in options", () => {
    expect(isLegacyPromoType("FIXED_ADD")).toBe(true);
    expect(isLegacyPromoType("FIXED_SUB")).toBe(true);
    expect(isLegacyPromoType("DOUBLE_COEFF")).toBe(true);
    expect(isLegacyPromoType("TEMP_MULTIPLIER")).toBe(true);
    expect(isLegacyPromoType("ADD_CTF")).toBe(false);
    expect(isLegacyPromoType("SUB_CTF")).toBe(false);
    expect(isLegacyPromoType("ADD_LAB")).toBe(false);
    expect(isLegacyPromoType("SUB_LAB")).toBe(false);
    expect(isLegacyPromoType("ADD_KT")).toBe(false);
    expect(isLegacyPromoType("SUB_KT")).toBe(false);
    expect(isLegacyPromoType("EXAM_GRADE")).toBe(false);

    expect(CREATABLE_PROMO_TYPE_OPTIONS.map((o) => o.value)).toEqual([
      "ADD_CTF",
      "SUB_CTF",
      "ADD_LAB",
      "SUB_LAB",
      "ADD_KT",
      "SUB_KT",
      "EXAM_GRADE",
    ]);
    expect(formatPromoTypeLabel("ADD_LAB")).toBeTruthy();
    expect(PROMO_STATUS_META.ACTIVE.tone).toBe("success");
    expect(PROMO_STATUS_META.EXPIRED.tone).toBe("neutral");
    expect(PROMO_STATUS_META.EXHAUSTED.tone).toBe("warning");
  });

  it("renders multi-slot allocations in claim outcome", () => {
    const claim = makeClaim({
      modifierType: "ADD_LAB",
      value: 3,
      appliedDelta: 3,
      allocations: [
        { source: "LAB", slot: 2, delta: 2, previousValue: 1, newValue: 3 },
        { source: "LAB", slot: 3, delta: 1, previousValue: 0, newValue: 1 },
      ],
    });

    expect(formatClaimOutcome(claim)).toBe("ЛР 2: +2, ЛР 3: +1");
  });

  it("renders exam grade upgrade and preserved grade", () => {
    const upgraded = makeClaim({
      modifierType: "EXAM_GRADE",
      value: 5,
      previousValue: 3,
      newValue: 5,
      appliedDelta: 2,
    });
    expect(formatClaimOutcome(upgraded)).toBe("Экзамен: 3 → 5");

    const preserved = makeClaim({
      modifierType: "EXAM_GRADE",
      value: 4,
      previousValue: 5,
      newValue: 5,
      appliedDelta: 0,
    });
    expect(formatClaimOutcome(preserved)).toBe("Экзамен: 5 (без изменений)");

    const grantedFromEmpty = makeClaim({
      modifierType: "EXAM_GRADE",
      value: 5,
      previousValue: null,
      newValue: 5,
      appliedDelta: 5,
    });
    expect(formatClaimOutcome(grantedFromEmpty)).toBe("Экзамен: 5");
  });

  it("renders zero deduction and pending target state", () => {
    const zeroPenalty = makeClaim({
      modifierType: "SUB_CTF",
      value: 20,
      appliedDelta: 0,
      allocations: [],
    });
    expect(formatClaimOutcome(zeroPenalty)).toBe("Списано 0 б.");

    const pending = makeClaim({
      modifierType: "ADD_LAB",
      value: 4,
      status: "PENDING_TARGET",
      remainingValue: 2.5,
      appliedDelta: 1.5,
      appliedAt: null,
      allocations: [
        { source: "LAB", slot: 1, delta: 1.5, previousValue: 1.5, newValue: 3 },
      ],
    });
    expect(formatClaimOutcome(pending)).toContain("Осталось распределить: 2.5 б.");
  });

  it("returns promo code metadata from getLabSourceMeta", () => {
    expect(getLabSourceMeta("PROMO_CODE")).toEqual({
      label: "Промокод",
      tone: "info",
    });
  });
});
