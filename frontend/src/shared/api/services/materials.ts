import {
  ApiError,
  apiRequest,
  downloadApiFile,
  fetchWithAuthRefresh,
  notifyUnauthorized,
} from "@/shared/api/client";
import type {
  CourseMaterial,
  MaterialListParams,
  MaterialSavePayload,
} from "@/shared/types/material";

const API_BASE_URL = import.meta.env.VITE_API_URL ?? "";

export interface BulkActionResponse {
  updatedCount: number;
  skippedCount: number;
  errors: string[];
}

export type MaterialBulkAction = "PUBLISH" | "UNPUBLISH" | "DELETE";

export interface MaterialBulkActionPayload {
  ids: string[];
  action: MaterialBulkAction;
}

function buildMaterialFormData(payload: MaterialSavePayload): FormData {
  const formData = new FormData();
  if (payload.file) {
    formData.append("file", payload.file);
  }
  formData.append("title", payload.title.trim());
  if (payload.description !== undefined) {
    formData.append("description", payload.description.trim());
  }
  formData.append("category", payload.category);
  formData.append("visibilityScope", payload.visibilityScope);
  if (payload.visibilityScope === "STREAM" && payload.streamId) {
    formData.append("streamId", payload.streamId);
  }
  if (payload.visibilityScope === "GROUP" && payload.groupId) {
    formData.append("groupId", payload.groupId);
  }
  formData.append("published", String(payload.published));
  return formData;
}

export const materialsApi = {
  async list(params: MaterialListParams = {}): Promise<CourseMaterial[]> {
    const query = new URLSearchParams();
    if (params.category) {
      query.set("category", params.category);
    }
    if (params.scope) {
      query.set("scope", params.scope);
    }
    if (params.streamId) {
      query.set("streamId", params.streamId);
    }
    if (params.groupId) {
      query.set("groupId", params.groupId);
    }
    if (params.published !== undefined) {
      query.set("published", String(params.published));
    }
    if (params.search && params.search.trim()) {
      query.set("search", params.search.trim());
    }
    const qs = query.toString();
    return apiRequest<CourseMaterial[]>(qs ? `/api/materials?${qs}` : "/api/materials");
  },

  async create(payload: MaterialSavePayload): Promise<CourseMaterial> {
    return apiRequest<CourseMaterial>("/api/admin/materials", {
      method: "POST",
      body: buildMaterialFormData(payload),
    });
  },

  async update(id: string, payload: MaterialSavePayload): Promise<CourseMaterial> {
    return apiRequest<CourseMaterial>(`/api/admin/materials/${id}`, {
      method: "PUT",
      body: buildMaterialFormData(payload),
    });
  },

  async remove(id: string): Promise<void> {
    await apiRequest<void>(`/api/admin/materials/${id}`, {
      method: "DELETE",
    });
  },

  async bulkAction(payload: MaterialBulkActionPayload): Promise<BulkActionResponse> {
    return apiRequest<BulkActionResponse>("/api/admin/materials/bulk", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async download(material: CourseMaterial): Promise<void> {
    await downloadApiFile(
      `/api/materials/${material.id}/download`,
      material.originalFilename,
      "Не удалось скачать материал",
    );
  },

  async fetchViewBlob(material: CourseMaterial): Promise<Blob> {
    const response = await fetchWithAuthRefresh(`${API_BASE_URL}/api/materials/${material.id}/view`);

    if (!response.ok) {
      if (response.status === 401) {
        notifyUnauthorized();
      }
      const contentType = response.headers.get("Content-Type") ?? "";
      let message = `Не удалось открыть материал (${response.status})`;
      try {
        if (contentType.includes("application/json")) {
          const json = (await response.json()) as { message?: string };
          if (json?.message) {
            message = json.message;
          }
        } else {
          const text = await response.text();
          if (text.trim()) {
            message = text.trim();
          }
        }
      } catch {
        // Keep fallback message
      }
      throw new ApiError(message, response.status);
    }

    return response.blob();
  },
};
