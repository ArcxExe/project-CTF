import { ApiError, apiRequest } from "@/shared/api/client";

export type LabStatus = "accepted" | "needs_confirm" | "not_started";

export interface LabHistoryEntryDto {
  id: string;
  labNumber: number;
  source: string;
  oldScore: number | null;
  newScore: number | null;
  delta: number;
  oldAccepted: boolean | null;
  newAccepted: boolean | null;
  reason: string;
  actorUserId: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface LabDetailItemDto {
  labNumber: number;
  score: number;
  maxScore: number;
  rawScore: number;
  maxRawScore: number;
  defenseScore: number;
  maxDefenseScore: number;
  penaltyCoefficient: number;
  accepted: boolean;
  status: LabStatus;
  history: LabHistoryEntryDto[];
}

export interface StudentLabsOverviewDto {
  studentId: string;
  fullName: string;
  studentCode: string | null;
  groupId: string | null;
  groupName: string;
  studentStatus: string;
  totalScore: number;
  maxTotalScore: number;
  lPercent: number;
  acceptedLabsCount: number;
  pendingConfirmationCount: number;
  notStartedCount: number;
  isEligible: boolean;
  labs: LabDetailItemDto[];
}

export interface AdminLabCellSummary {
  labNumber: number;
  score: number;
  maxScore: number;
  accepted: boolean;
  status: LabStatus;
}

export interface AdminStudentLabSummaryDto {
  studentId: string;
  fullName: string;
  studentCode: string | null;
  groupId: string | null;
  groupName: string;
  status: string;
  totalScore: number;
  lPercent: number;
  acceptedLabsCount: number;
  pendingConfirmationCount: number;
  notStartedCount: number;
  isEligible: boolean;
  labs: AdminLabCellSummary[];
}

export interface BulkActionResponse {
  updatedCount: number;
  skippedCount: number;
  errors: string[];
}

export interface LabBulkCreditPayload {
  studentIds: string[];
  labNumber: number;
  score?: number;
  comment?: string;
}

export const labsApi = {
  async getMyLabs(): Promise<StudentLabsOverviewDto | null> {
    try {
      return await apiRequest<StudentLabsOverviewDto>("/api/labs/me");
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  },

  async getAdminStudents(groupId?: string): Promise<AdminStudentLabSummaryDto[]> {
    const qs = groupId ? `?groupId=${encodeURIComponent(groupId)}` : "";
    return apiRequest<AdminStudentLabSummaryDto[]>(`/api/admin/labs/students${qs}`);
  },

  async getAdminStudentLabs(studentId: string): Promise<StudentLabsOverviewDto> {
    return apiRequest<StudentLabsOverviewDto>(
      `/api/admin/labs/students/${encodeURIComponent(studentId)}`,
    );
  },

  async updateLabCredit(
    studentId: string,
    labNumber: number,
    accepted: boolean,
    reason?: string,
  ): Promise<StudentLabsOverviewDto> {
    return apiRequest<StudentLabsOverviewDto>(
      `/api/admin/labs/students/${encodeURIComponent(studentId)}/labs/${labNumber}/credit`,
      {
        method: "PUT",
        body: JSON.stringify({
          accepted,
          ...(reason?.trim() ? { reason: reason.trim() } : {}),
        }),
      },
    );
  },

  async acceptAllScoredLabs(
    studentId: string,
    reason?: string,
  ): Promise<StudentLabsOverviewDto> {
    return apiRequest<StudentLabsOverviewDto>(
      `/api/admin/labs/students/${encodeURIComponent(studentId)}/accept-all-scored`,
      {
        method: "POST",
        body: JSON.stringify(reason?.trim() ? { reason: reason.trim() } : {}),
      },
    );
  },

  async bulkCredit(payload: LabBulkCreditPayload): Promise<BulkActionResponse> {
    return apiRequest<BulkActionResponse>("/api/admin/labs/bulk-credit", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};
