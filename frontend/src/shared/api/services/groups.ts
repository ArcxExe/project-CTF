import { apiRequest } from "@/shared/api/client";
import { DEFAULT_CTF_NORM } from "@/shared/api/services/gradingSettings";
import type { Group, GroupKtConfig, GroupLabConfig } from "@/shared/types/education";

/** Matches backend AcademicGroupResponseDTO (academic/group/dto/AcademicGroupResponseDTO.java) */
interface BackendGroupResponse {
  id: string;
  name: string;
  createdAt: string;
  streamId: string | null;
  maxLabs?: number;
  labsCount?: number;
  ktCount?: number;
  maxLabScore?: number;
  labConfigs?: GroupLabConfig[];
  ktConfigs?: GroupKtConfig[];
  ctfNorm?: number;
  lecturesCount?: number;
  practicesCount?: number;
}

/** Matches backend AcademicGroupRequestDTO (academic/group/dto/AcademicGroupRequestDTO.java) */
export interface GroupPayload {
  name: string;
  streamId?: string;
  maxLabs?: number;
  ktCount?: number;
  labConfigs?: GroupLabConfig[];
  ktConfigs?: GroupKtConfig[];
  ctfNorm?: number;
  lecturesCount?: number;
  practicesCount?: number;
}

const toGroup = (response: BackendGroupResponse): Group => ({
  id: response.id,
  name: response.name,
  streamId: response.streamId ?? undefined,
  maxLabs: response.maxLabs,
  labsCount: response.labsCount,
  ktCount: response.ktCount,
  maxLabScore: response.maxLabScore,
  labConfigs: response.labConfigs,
  ktConfigs: response.ktConfigs,
  ctfNorm: response.ctfNorm ?? DEFAULT_CTF_NORM,
  lecturesCount: response.lecturesCount ?? 8,
  practicesCount: response.practicesCount ?? 8,
  createdAt: response.createdAt,
});

/**
 * Academic Groups API — /api/groups
 * Full CRUD operations for managing academic groups.
 */
export const groupsApi = {
  async getAll(): Promise<Group[]> {
    const response = await apiRequest<BackendGroupResponse[]>("/api/groups");
    return response.map(toGroup);
  },

  async getById(id: string): Promise<Group> {
    const response = await apiRequest<BackendGroupResponse>(`/api/groups/${id}`);
    return toGroup(response);
  },

  async create(payload: GroupPayload): Promise<Group> {
    const response = await apiRequest<BackendGroupResponse>("/api/groups", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return toGroup(response);
  },

  async update(id: string, payload: GroupPayload): Promise<Group> {
    const response = await apiRequest<BackendGroupResponse>(`/api/groups/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    return toGroup(response);
  },

  async updateAttendanceCounts(
    id: string,
    payload: { lecturesCount: number; practicesCount: number },
  ): Promise<Group> {
    const response = await apiRequest<BackendGroupResponse>(
      `/api/groups/${id}/attendance-counts`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    );
    return toGroup(response);
  },

  async delete(id: string): Promise<void> {
    await apiRequest<void>(`/api/groups/${id}`, {
      method: "DELETE",
    });
  },
};
