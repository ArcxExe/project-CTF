export type MaterialCategory = "COURSE_OVERVIEW" | "LECTURE" | "LAB" | "OTHER";

export type MaterialVisibilityScope = "ALL" | "STREAM" | "GROUP";

export type MaterialPreviewType = "PDF" | "IMAGE" | "TEXT" | "MARKDOWN" | "NONE";

export interface CourseMaterial {
  id: string;
  title: string;
  description?: string | null;
  category: MaterialCategory;
  visibilityScope: MaterialVisibilityScope;
  streamId?: string | null;
  streamName?: string | null;
  groupId?: string | null;
  groupName?: string | null;
  published: boolean;
  originalFilename: string;
  contentType: string;
  fileSize: number;
  viewable: boolean;
  previewType: MaterialPreviewType;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialListParams {
  category?: MaterialCategory;
  scope?: MaterialVisibilityScope;
  streamId?: string;
  groupId?: string;
  published?: boolean;
  search?: string;
}

export interface MaterialSavePayload {
  file?: File | null;
  title: string;
  description?: string;
  category: MaterialCategory;
  visibilityScope: MaterialVisibilityScope;
  streamId?: string;
  groupId?: string;
  published: boolean;
}

export const MATERIAL_CATEGORY_ORDER: MaterialCategory[] = [
  "COURSE_OVERVIEW",
  "LECTURE",
  "LAB",
  "OTHER",
];

export const MATERIAL_CATEGORY_LABELS: Record<MaterialCategory, string> = {
  COURSE_OVERVIEW: "Описание курса",
  LECTURE: "Лекции",
  LAB: "Лабораторные",
  OTHER: "Прочее",
};

export const MATERIAL_SCOPE_LABELS: Record<MaterialVisibilityScope, string> = {
  ALL: "Все студенты",
  STREAM: "Поток",
  GROUP: "Группа",
};

export const MATERIAL_MAX_SIZE_BYTES = 50 * 1024 * 1024;

export const MATERIAL_ACCEPT_ATTR =
  ".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.docx,.doc,.pptx,.ppt,.xlsx,.xls,.odt,.odp,.ods,.csv,.zip,.7z,.rar,.tar.gz,.gz";

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 Б";
  }
  if (bytes < 1024) {
    return `${bytes} Б`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} КБ`;
  }
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} МБ`;
}

export function getFileExtension(filename: string): string {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith(".tar.gz")) {
    return "TAR.GZ";
  }
  const dotIdx = lower.lastIndexOf(".");
  if (dotIdx <= 0 || dotIdx === lower.length - 1) {
    return "FILE";
  }
  return lower.slice(dotIdx + 1).toUpperCase();
}
