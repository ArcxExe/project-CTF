import { apiRequest } from "@/shared/api/client";
import type {
  AdminLotteryState,
  AdminLotteryUpdateRequest,
  LotteryConfig,
  LotteryRatingGameFilter,
  LotteryRatingResponse,
  LotterySpin,
  LotterySpinRequest,
  LotterySpinResult,
  StudentLotteryState,
} from "@/shared/types/lottery";

export const lotteryApi = {
  getAdminState(): Promise<AdminLotteryState> {
    return apiRequest<AdminLotteryState>("/api/admin/lottery");
  },

  updateAdminConfig(payload: AdminLotteryUpdateRequest): Promise<AdminLotteryState> {
    return apiRequest<AdminLotteryState>("/api/admin/lottery", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  toggleEnabled(enabled: boolean): Promise<LotteryConfig> {
    return apiRequest<LotteryConfig>("/api/admin/lottery/toggle", {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    });
  },

  getAdminSpins(limit = 100): Promise<LotterySpin[]> {
    return apiRequest<LotterySpin[]>(`/api/admin/lottery/spins?limit=${limit}`);
  },

  forceApplySpin(spinId: string, targetSlot?: number): Promise<LotterySpin> {
    return apiRequest<LotterySpin>(`/api/admin/lottery/spins/${spinId}/force-apply`, {
      method: "POST",
      body: JSON.stringify(targetSlot != null ? { targetSlot } : {}),
    });
  },

  getStudentState(): Promise<StudentLotteryState> {
    return apiRequest<StudentLotteryState>("/api/lottery/state");
  },

  spin(payload: LotterySpinRequest): Promise<LotterySpinResult> {
    return apiRequest<LotterySpinResult>("/api/lottery/spin", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  applyTarget(spinId: string, targetSlot: number): Promise<LotterySpinResult> {
    return apiRequest<LotterySpinResult>(`/api/lottery/spins/${spinId}/apply`, {
      method: "POST",
      body: JSON.stringify({ targetSlot }),
    });
  },

  getRating(
    game: LotteryRatingGameFilter = "ALL",
    admin = false,
  ): Promise<LotteryRatingResponse> {
    const base = admin ? "/api/admin/lottery/rating" : "/api/lottery/rating";
    return apiRequest<LotteryRatingResponse>(`${base}?game=${game}`);
  },
};
