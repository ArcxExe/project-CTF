import { apiRequest } from "@/shared/api/client";
import type {
  LotteryAllocation,
  LotteryStakeSource,
  StudentLotteryBalances,
} from "@/shared/types/lottery";

export type CreatablePromoEffectType =
  | "ADD_CTF"
  | "SUB_CTF"
  | "ADD_LAB"
  | "SUB_LAB"
  | "ADD_KT"
  | "SUB_KT"
  | "EXAM_GRADE";

export type LegacyPromoEffectType =
  | "FIXED_ADD"
  | "FIXED_SUB"
  | "DOUBLE_COEFF"
  | "TEMP_MULTIPLIER";

export type PromoEffectType = CreatablePromoEffectType | LegacyPromoEffectType;
export type ModifierType = PromoEffectType;

export type PromoCodeStatus = "ACTIVE" | "EXPIRED" | "EXHAUSTED";
export type PromoCodeClaimStatus = "APPLIED" | "PENDING_TARGET";

export interface PromoCodeClaim {
  id: string;
  promoCodeId: string | null;
  code: string | null;
  modifierType: PromoEffectType | null;
  value: number | null;
  studentId: string;
  studentName: string;
  groupName: string | null;
  claimedAt: string;
  appliedAt: string | null;
  status: PromoCodeClaimStatus;
  remainingValue: number;
  appliedDelta: number | null;
  previousValue: number | null;
  newValue: number | null;
  allocations: LotteryAllocation[];
}

export interface PromoCode {
  id: string;
  code: string;
  modifierType: PromoEffectType;
  value: number;
  isUsed: boolean;
  usedByStudentId?: string;
  usedByStudentName?: string;
  usedAt?: string;
  maxUses: number;
  usedCount: number;
  expiresAt?: string | null;
  status: PromoCodeStatus;
  recentClaims: PromoCodeClaim[];
}

export interface PromoCodePayload {
  code: string;
  modifierType: PromoEffectType;
  value: number;
  maxUses?: number;
  expiresAt?: string | null;
}

export interface PromoCodeBatchPayload {
  prefix?: string;
  count: number;
  modifierType: CreatablePromoEffectType;
  value: number;
  maxUses?: number;
  expiresAt?: string | null;
}

export interface StudentPromoState {
  balances: StudentLotteryBalances;
  pendingClaims: PromoCodeClaim[];
  history: PromoCodeClaim[];
}

export interface RedeemPromoCodeResponse {
  accepted: boolean;
  message: string;
  bonusPoints: number;
  bonusAttempts: number;
  claim: PromoCodeClaim | null;
  balances: StudentLotteryBalances;
}

export interface ApplyPromoTargetResponse {
  claim: PromoCodeClaim;
  balances: StudentLotteryBalances;
}

interface BackendPromoCodeResponse {
  id: string;
  code: string;
  modifierType: PromoEffectType;
  value: number;
  isUsed: boolean;
  usedByStudentId?: string | null;
  usedByStudentName?: string | null;
  usedAt?: string | null;
  maxUses: number;
  usedCount: number;
  expiresAt?: string | null;
  status: PromoCodeStatus;
  recentClaims?: PromoCodeClaim[] | null;
}

const toPromoCode = (response: BackendPromoCodeResponse): PromoCode => ({
  id: response.id,
  code: response.code,
  modifierType: response.modifierType,
  value: response.value,
  isUsed: response.isUsed,
  usedByStudentId: response.usedByStudentId ?? undefined,
  usedByStudentName: response.usedByStudentName ?? undefined,
  usedAt: response.usedAt ?? undefined,
  maxUses: response.maxUses,
  usedCount: response.usedCount,
  expiresAt: response.expiresAt ?? null,
  status: response.status,
  recentClaims: response.recentClaims ?? [],
});

const toBackendPayload = (payload: PromoCodePayload) => ({
  code: payload.code.trim().toUpperCase(),
  modifierType: payload.modifierType,
  value: payload.value,
  maxUses: payload.maxUses ?? 1,
  expiresAt: payload.expiresAt ?? null,
});

export const promoCodesApi = {
  async getMyState(): Promise<StudentPromoState> {
    return apiRequest<StudentPromoState>("/api/promo-codes/my-state");
  },

  async redeem(code: string): Promise<RedeemPromoCodeResponse> {
    return apiRequest<RedeemPromoCodeResponse>("/api/promo-codes/redeem", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
  },

  async applyTarget(
    claimId: string,
    targetSlot: number | null,
    targetSource?: LotteryStakeSource,
  ): Promise<ApplyPromoTargetResponse> {
    return apiRequest<ApplyPromoTargetResponse>(`/api/promo-codes/claims/${claimId}/apply-target`, {
      method: "POST",
      body: JSON.stringify({
        targetSlot,
        ...(targetSource ? { targetSource } : {}),
      }),
    });
  },
};

export const adminPromoCodesApi = {
  async getAll(): Promise<PromoCode[]> {
    const response = await apiRequest<BackendPromoCodeResponse[]>("/api/admin/promo-codes");
    return response.map(toPromoCode);
  },

  async getClaims(id: string): Promise<PromoCodeClaim[]> {
    return apiRequest<PromoCodeClaim[]>(`/api/admin/promo-codes/${id}/claims`);
  },

  async create(payload: PromoCodePayload): Promise<PromoCode> {
    const response = await apiRequest<BackendPromoCodeResponse>("/api/admin/promo-codes", {
      method: "POST",
      body: JSON.stringify(toBackendPayload(payload)),
    });
    return toPromoCode(response);
  },

  async createBatch(payload: PromoCodeBatchPayload): Promise<PromoCode[]> {
    const response = await apiRequest<BackendPromoCodeResponse[]>("/api/admin/promo-codes/batch", {
      method: "POST",
      body: JSON.stringify({
        prefix: payload.prefix?.trim() || undefined,
        count: payload.count,
        modifierType: payload.modifierType,
        value: payload.value,
        maxUses: payload.maxUses ?? 1,
        expiresAt: payload.expiresAt ?? null,
      }),
    });
    return response.map(toPromoCode);
  },

  async delete(id: string): Promise<void> {
    await apiRequest<void>(`/api/admin/promo-codes/${id}`, {
      method: "DELETE",
    });
  },
};
