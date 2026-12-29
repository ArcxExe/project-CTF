import { apiRequest } from "@/shared/api/client";

export interface AuditLog {
  id: string;
  timestamp: string;
  userId?: string;
  user: string;
  actorFullName?: string | null;
  actorGroupName?: string | null;
  role: string;
  action: string;
  target: string;
  targetLabel?: string | null;
  oldValue?: string;
  newValue?: string;
  details?: string;
  ip: string;
  username?: string;
  actionType?: string;
  targetObject?: string;
  ipAddress?: string;
}

export interface AuditLogPage {
  content: AuditLog[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface AuditLogQueryParams {
  page?: number;
  size?: number;
  search?: string;
  role?: string;
  actionType?: string;
  from?: string;
  to?: string;
}

export interface AuditRetentionSettings {
  autoCleanupEnabled: boolean;
  retentionDays: number;
  lastCleanupAt: string | null;
  lastDeletedCount: number;
  updatedAt: string | null;
}

export type AuditCleanupMode = "OLDER_THAN_DAYS" | "ALL";

export interface AuditCleanupRequest {
  mode: AuditCleanupMode;
  olderThanDays?: number;
}

export interface AuditCleanupResult {
  deletedCount: number;
  mode: AuditCleanupMode;
  olderThanDays: number | null;
  cleanedAt: string;
}

export interface RawAuditLog {
  id?: string;
  timestamp?: string;
  userId?: string;
  user?: string;
  username?: string;
  actorFullName?: string | null;
  actorGroupName?: string | null;
  role?: string;
  action?: string;
  actionType?: string;
  target?: string;
  targetObject?: string;
  targetLabel?: string | null;
  oldValue?: string;
  newValue?: string;
  details?: string;
  ip?: string;
  ipAddress?: string;
}

export function normalizeAuditLog(raw: RawAuditLog): AuditLog {
  const user = String(raw.user ?? raw.username ?? "");
  const action = String(raw.action ?? raw.actionType ?? "");
  const target = String(raw.target ?? raw.targetObject ?? "");
  const ip = String(raw.ip ?? raw.ipAddress ?? "");
  const timestamp = String(raw.timestamp ?? "");

  return {
    id: String(raw.id ?? ""),
    timestamp,
    userId: raw.userId,
    user,
    actorFullName: raw.actorFullName ?? null,
    actorGroupName: raw.actorGroupName ?? null,
    role: String(raw.role ?? ""),
    action,
    target,
    targetLabel: raw.targetLabel ?? null,
    oldValue: raw.oldValue,
    newValue: raw.newValue,
    details: raw.details,
    ip,
    username: raw.username ?? user,
    actionType: raw.actionType ?? action,
    targetObject: raw.targetObject ?? target,
    ipAddress: raw.ipAddress ?? ip,
  };
}

export const auditLogsApi = {
  async search(params: AuditLogQueryParams = {}): Promise<AuditLogPage> {
    const query = new URLSearchParams();
    query.set("page", String(Math.max(0, params.page ?? 0)));
    query.set("size", String(params.size ?? 50));

    if (params.search?.trim()) {
      query.set("search", params.search.trim());
    }
    if (params.role?.trim()) {
      query.set("role", params.role.trim());
    }
    if (params.actionType?.trim()) {
      query.set("actionType", params.actionType.trim());
    }
    if (params.from?.trim()) {
      query.set("from", params.from.trim());
    }
    if (params.to?.trim()) {
      query.set("to", params.to.trim());
    }

    const response = await apiRequest<any>(`/api/audit-logs?${query.toString()}`);
    if (Array.isArray(response)) {
      const content = response.map(normalizeAuditLog);
      return {
        content,
        page: 0,
        size: content.length || (params.size ?? 50),
        totalElements: content.length,
        totalPages: content.length > 0 ? 1 : 0,
      };
    }

    const rawList: RawAuditLog[] = Array.isArray(response?.content) ? response.content : [];
    const content = rawList.map(normalizeAuditLog);
    const page = Number(response?.number ?? params.page ?? 0);
    const size = Number(response?.size ?? params.size ?? 50);
    const totalElements = Number(response?.totalElements ?? content.length);
    const totalPages = Number(
      response?.totalPages ?? (size > 0 ? Math.ceil(totalElements / size) : 0),
    );

    return {
      content,
      page: Number.isFinite(page) ? page : 0,
      size: Number.isFinite(size) && size > 0 ? size : 50,
      totalElements: Number.isFinite(totalElements) ? totalElements : content.length,
      totalPages: Number.isFinite(totalPages) ? totalPages : 0,
    };
  },

  async getActions(): Promise<string[]> {
    const response = await apiRequest<unknown>("/api/audit-logs/actions");
    return Array.isArray(response) ? response.map(String).filter(Boolean) : [];
  },

  async getAll(page = 0, size = 200): Promise<AuditLog[]> {
    const result = await this.search({ page, size });
    return result.content;
  },

  async getRetention(): Promise<AuditRetentionSettings> {
    return apiRequest<AuditRetentionSettings>("/api/audit-logs/retention");
  },

  async updateRetention(payload: {
    autoCleanupEnabled: boolean;
    retentionDays: number;
  }): Promise<AuditRetentionSettings> {
    return apiRequest<AuditRetentionSettings>("/api/audit-logs/retention", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  async cleanup(payload: AuditCleanupRequest): Promise<AuditCleanupResult> {
    return apiRequest<AuditCleanupResult>("/api/audit-logs/cleanup", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};
