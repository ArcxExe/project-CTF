import { apiRequest, authTokenStorage } from "@/shared/api/client";
import type { Student } from "@/shared/types/education";

interface BackendStudentResponse {
  id: string;
  userId?: string;
  firstName?: string;
  lastName?: string;
  middleName?: string;
  fullName?: string;
  username?: string;
  email?: string;
  studentCode?: string;
  tokenInfo?: string | null;
  groupId?: string;
  groupName?: string;
  flowId?: string;
  flowName?: string;
  status?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  pairNumber?: number | null;
}

interface SpringPageResponse<T> {
  content?: T[];
  number?: number;
  size?: number;
  totalElements?: number;
  totalPages?: number;
  last?: boolean;
}

export interface StudentPageResult {
  content: Student[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

const statusMap: Record<string, Student["status"]> = {
  ACTIVE: "active",
  BLOCKED: "blocked",
  OUT_OF_RATING: "out_of_rating",
  DISQUALIFIED: "disqualified",
  PENDING_BINDING_VERIFICATION: "pending_binding_verification",
};

const backendStatusMap: Record<Student["status"], string> = {
  active: "ACTIVE",
  blocked: "BLOCKED",
  out_of_rating: "OUT_OF_RATING",
  disqualified: "DISQUALIFIED",
  pending_binding_verification: "PENDING_BINDING_VERIFICATION",
};

const toStudent = (response: BackendStudentResponse): Student => {
  const first = response.firstName ?? "";
  const last = response.lastName ?? "";
  const middle = response.middleName ?? "";
  const calculatedFullName =
    response.fullName && response.fullName.trim().length > 0
      ? response.fullName
      : [last, first, middle].filter(Boolean).join(" ");

  const mappedStatus: Student["status"] = response.status
    ? statusMap[response.status] ??
      (response.status.toLowerCase() as Student["status"])
    : "active";

  return {
    id: response.id,
    userId: response.userId,
    fullName: calculatedFullName || "Студент",
    firstName: response.firstName,
    lastName: response.lastName,
    middleName: response.middleName,
    nickname: response.username ?? "",
    email: response.email ?? "",
    studentCode: response.studentCode,
    tokenInfo: response.tokenInfo ?? null,
    groupId: response.groupId,
    group: response.groupName ?? "Без группы",
    streamId: response.flowId,
    stream: response.flowName ?? "Без потока",
    pairNumber: response.pairNumber ?? null,
    status: mappedStatus,
    createdBy: response.createdBy,
    createdAt: response.createdAt,
    updatedAt: response.updatedAt,
  };
};

async function fetchAllStudentPages(basePath: string, pageSize = 500): Promise<Student[]> {
  const collected: Student[] = [];
  let page = 0;
  const maxPagesSafety = 100;

  while (page < maxPagesSafety) {
    const separator = basePath.includes("?") ? "&" : "?";
    const response = await apiRequest<SpringPageResponse<BackendStudentResponse> | BackendStudentResponse[]>(
      `${basePath}${separator}page=${page}&size=${pageSize}`
    );

    if (Array.isArray(response)) {
      return response.map(toStudent);
    }

    const items = Array.isArray(response?.content) ? response.content : [];
    collected.push(...items.map(toStudent));

    const totalPages = typeof response?.totalPages === "number" ? response.totalPages : 1;
    const isLast = response?.last === true || page + 1 >= totalPages || items.length === 0;
    if (isLast) {
      break;
    }
    page += 1;
  }

  return collected;
}

export interface CreateStudentPayload {
  firstName: string;
  lastName: string;
  middleName?: string;
  studentCode: string;
  groupId?: string;
  pairNumber?: number | null;
}

export interface StudentImportResult {
  importedCount: number;
  updatedCount: number;
  labsImported: number;
  ktImported: number;
  skippedRows: number;
}

export interface BulkActionResponse {
  updatedCount: number;
  skippedCount: number;
  errors: string[];
}

export type StudentBulkAction =
  | "CHANGE_GROUP"
  | "BLOCK"
  | "UNBLOCK"
  | "SET_OUT_OF_RATING"
  | "DISQUALIFY"
  | "APPROVE_BINDING"
  | "REJECT_BINDING";

export interface StudentBulkActionPayload {
  ids: string[];
  action: StudentBulkAction;
  groupId?: string;
}

export interface StudentPageFilterParams {
  page?: number;
  size?: number;
  firstName?: string;
  lastName?: string;
  studentCode?: string;
  search?: string;
  groupId?: string;
  flowId?: string;
  status?: Student["status"] | string;
}

export interface AdminStudentAttempt {
  id: string;
  taskId: string;
  taskTitle: string;
  taskCategory?: string | null;
  competitionId?: string | null;
  competitionTitle?: string | null;
  submittedFlag?: string | null;
  isCorrect: boolean;
  scoreAwarded?: number | null;
  submittedAt: string;
  signals: string[];
}

export interface AdminStudentAttemptFilters {
  taskId?: string;
  isCorrect?: boolean;
  limit?: number;
}

export const studentsApi = {
  async createStudent(payload: CreateStudentPayload): Promise<void> {
    await apiRequest<void>("/api/admin/students", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async updateStudent(id: string, payload: CreateStudentPayload): Promise<void> {
    await apiRequest<void>(`/api/admin/students/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  async deleteStudent(id: string): Promise<void> {
    await apiRequest<void>(`/api/admin/students/${id}`, {
      method: "DELETE",
    });
  },

  async getPage(params?: StudentPageFilterParams): Promise<StudentPageResult> {
    const page = params?.page ?? 0;
    const size = params?.size ?? 50;
    const searchParams = new URLSearchParams();
    searchParams.set("page", String(page));
    searchParams.set("size", String(size));
    if (params?.firstName) searchParams.set("firstName", params.firstName);
    if (params?.lastName) searchParams.set("lastName", params.lastName);
    if (params?.studentCode) searchParams.set("studentCode", params.studentCode);
    if (params?.search) searchParams.set("search", params.search);
    if (params?.groupId) searchParams.set("groupId", params.groupId);
    if (params?.flowId) searchParams.set("flowId", params.flowId);
    if (params?.status) {
      const normalizedStatus =
        backendStatusMap[params.status as Student["status"]] ?? params.status.toUpperCase();
      searchParams.set("status", normalizedStatus);
    }

    const response = await apiRequest<
      SpringPageResponse<BackendStudentResponse> | BackendStudentResponse[]
    >(`/api/admin/students?${searchParams.toString()}`);

    if (Array.isArray(response)) {
      const content = response.map(toStudent);
      return {
        content,
        page: 0,
        size: content.length,
        totalElements: content.length,
        totalPages: 1,
      };
    }

    const content = Array.isArray(response?.content) ? response.content.map(toStudent) : [];
    return {
      content,
      page: response?.number ?? page,
      size: response?.size ?? size,
      totalElements: response?.totalElements ?? content.length,
      totalPages: response?.totalPages ?? 1,
    };
  },

  async getStudentsPage(params?: StudentPageFilterParams): Promise<StudentPageResult> {
    return this.getPage(params);
  },

  async getStudentAttempts(
    studentId: string,
    filters?: AdminStudentAttemptFilters,
  ): Promise<AdminStudentAttempt[]> {
    const searchParams = new URLSearchParams();
    if (filters?.taskId) searchParams.set("taskId", filters.taskId);
    if (typeof filters?.isCorrect === "boolean") {
      searchParams.set("isCorrect", String(filters.isCorrect));
    }
    if (typeof filters?.limit === "number") {
      searchParams.set("limit", String(filters.limit));
    }
    const qs = searchParams.toString();
    const url = qs
      ? `/api/admin/students/${encodeURIComponent(studentId)}/attempts?${qs}`
      : `/api/admin/students/${encodeURIComponent(studentId)}/attempts`;
    const response = await apiRequest<AdminStudentAttempt[]>(url);
    return Array.isArray(response) ? response : [];
  },

  async getAll(): Promise<Student[]> {
    return fetchAllStudentPages("/api/admin/students", 500);
  },

  async importStudents(file: File, groupId?: string): Promise<StudentImportResult> {
    const formData = new FormData();
    formData.append("file", file);
    const qs = groupId ? `?groupId=${encodeURIComponent(groupId)}` : "";
    return await apiRequest<StudentImportResult>(`/api/admin/students/import${qs}`, {
      method: "POST",
      body: formData,
    });
  },

  async updateStatus(id: string, status: string): Promise<void> {
    const backendStatus = backendStatusMap[status as Student["status"]] ?? status.toUpperCase();
    await apiRequest<void>(`/api/admin/students/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: backendStatus }),
    });
  },

  async getPending(): Promise<Student[]> {
    return fetchAllStudentPages("/api/admin/students/pending-bindings", 500);
  },

  async approveStudent(id: string): Promise<void> {
    await apiRequest<void>(`/api/admin/students/${id}/approve-binding`, {
      method: "POST",
    });
  },

  async rejectStudent(id: string): Promise<void> {
    await apiRequest<void>(`/api/admin/students/${id}/reject-binding`, {
      method: "POST",
    });
  },

  // Aliases for compatibility
  async getPendingBindings(): Promise<Student[]> {
    return this.getPending();
  },

  async approveBinding(id: string): Promise<void> {
    return this.approveStudent(id);
  },

  async rejectBinding(id: string): Promise<void> {
    return this.rejectStudent(id);
  },

  async bulkAction(payload: StudentBulkActionPayload): Promise<BulkActionResponse> {
    return apiRequest<BulkActionResponse>("/api/admin/students/bulk", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

export { authTokenStorage };
