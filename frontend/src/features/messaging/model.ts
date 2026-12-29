import { ApiError, apiRequest, fetchWithAuthRefresh, notifyUnauthorized } from "@/shared/api/client";

export interface Contact {
  studentId: string;
  accountId: string;
  teacherId: string;
  fullName: string;
  studentCode: string;
  teacherName: string;
  groupId: string;
  groupName: string;
  studyYear: number | null;
  flowName: string | null;
  pairNumber: number | null;
  conversationId: string | null;
  pinned: boolean;
  waiting: boolean;
  unread: number;
  preview: string | null;
  previewAuthor?: string | null;
  ownPreview?: boolean;
  sentAt: string | null;
  fromTeacher: boolean | null;
  studentCanWrite?: boolean;
}
export interface Attachment {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}
export interface BroadcastHistoryItem {
  id: string;
  body: string | null;
  audienceLabel: string | null;
  delivered: number;
  viaTelegram: boolean;
  sentAt: string;
  authorName: string;
}
export interface Message {
  id: number;
  fromTeacher: boolean;
  body: string;
  sentAt: string;
  telegram: boolean;
  broadcast?: boolean;
  authorId?: string | null;
  authorName?: string | null;
  attachments?: Attachment[];
}
export interface History {
  messages: Message[];
  authors?: Record<string, string>;
  firstId?: number;
  selfRead: number;
  peerRead: number;
  older: boolean;
  newer: boolean;
}
export interface Progress { accepted: number; maxLabs: number; ctf: number; kt: number[] }
export interface Group { id: string; name: string; teacherId: string | null; studyYear: number | null }
export interface Routing { groups: Group[]; teachers: { id: string; username: string }[] }
export interface Telegram {
  configured: boolean;
  linked: boolean;
  enabled: boolean;
  includeProfile: boolean;
  includeText: boolean;
  notifyChat?: boolean;
  notifyGrades?: boolean;
  notifyEvents?: boolean;
  botUsername?: string | null;
  expiresAt?: string | null;
  pendingConfirmation?: boolean;
  remainingConfirmAttempts?: number;
  deliveryError?: string | null;
}

export function request<T = void>(path: string, data?: unknown, method = data ? "POST" : "GET") {
  return apiRequest<T>("/api/messages" + path, { method, body: data ? JSON.stringify(data) : undefined });
}

export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_ATTACHMENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/x-markdown",
  "application/zip",
]);
export const ATTACHMENT_ACCEPT =
  "image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain,text/markdown,.md,.markdown,application/zip";

export function isImageAttachment(att: Pick<Attachment, "contentType" | "fileName">): boolean {
  return att.contentType.toLowerCase().startsWith("image/");
}

export function isMarkdownAttachment(att: Pick<Attachment, "contentType" | "fileName">): boolean {
  const type = att.contentType.toLowerCase();
  return (
    type.startsWith("text/markdown") ||
    type.startsWith("text/x-markdown") ||
    /\.(md|markdown)$/i.test(att.fileName)
  );
}

export function isPdfAttachment(att: Pick<Attachment, "contentType" | "fileName">): boolean {
  return (
    att.contentType.toLowerCase().startsWith("application/pdf") ||
    /\.pdf$/i.test(att.fileName)
  );
}

export function isAllowedAttachmentFile(file: File): boolean {
  const baseType = file.type.split(";", 2)[0].trim().toLowerCase();
  if (ALLOWED_ATTACHMENT_TYPES.has(baseType)) {
    return true;
  }
  return (
    /\.(md|markdown)$/i.test(file.name) &&
    (!baseType || baseType === "application/octet-stream" || baseType === "text/plain")
  );
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function uploadAttachment(conversationId: string, file: File, body?: string) {
  const form = new FormData();
  form.append("file", file);
  if (body && body.trim()) {
    form.append("body", body.trim());
  }
  return apiRequest<Message>(`/api/messages/${conversationId}/attachments`, {
    method: "POST",
    body: form,
  });
}

export async function fetchAttachmentBlob(attachmentId: string): Promise<Blob> {
  const response = await fetchWithAuthRefresh(`/api/messages/attachments/${attachmentId}`);
  if (!response.ok) {
    if (response.status === 401) {
      notifyUnauthorized();
    }
    const contentType = response.headers.get("Content-Type") ?? "";
    let message = `Не удалось загрузить вложение (${response.status})`;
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
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export const defaultFilters = {
  search: "", tab: "all", year: "", flow: "", groups: [] as string[], pair: "",
  read: "", answer: "", activity: "", start: "", end: "", sort: "time", pinned: false,
};
export type Filters = typeof defaultFilters;

export function filterContacts(contacts: Contact[], f: Filters, sort = true) {
  const text = f.search.trim().toLocaleLowerCase("ru");
  const start = f.start && Date.parse(f.start + "T00:00:00");
  const end = f.end && Date.parse(f.end + "T23:59:59.999");
  const priority = (c: Contact) => c.unread > 0 ? 0 : c.pinned ? 1 : c.sentAt ? 2 : 3;
  const time = (c: Contact) => c.sentAt ? Date.parse(c.sentAt) : 0;

  const matches = contacts.filter(c => {
    if (f.tab === "unread" && !c.unread || f.tab === "waiting" && !c.waiting ||
        f.tab === "pinned" && !c.pinned || f.tab === "new" && c.sentAt) return false;
    if (f.year && String(c.studyYear) !== f.year || f.flow && c.flowName !== f.flow ||
        f.pair && String(c.pairNumber) !== f.pair || f.groups.length && !f.groups.includes(c.groupId)) return false;
    if (f.read && (f.read === "unread") !== !!c.unread || f.pinned && !c.pinned) return false;
    if (f.answer && (!c.sentAt || (f.answer === "waiting") !== c.waiting)) return false;
    if (f.activity && (f.activity === "active") !== !!c.sentAt) return false;
    if (start && time(c) < start || end && (!c.sentAt || time(c) > end)) return false;
    const haystack = [c.fullName, c.studentCode, c.groupName].join(" ").toLocaleLowerCase("ru");
    return text.split(/\s+/).every(word => haystack.includes(word));
  });
  if (!sort) return matches;
  return matches.sort((a, b) => {
    const name = a.fullName.localeCompare(b.fullName, "ru");
    const recent = time(b) - time(a) || name;
    if (f.sort === "name") return name;
    if (f.sort === "group") return a.groupName.localeCompare(b.groupName, "ru", { numeric: true }) || name;
    if (f.sort === "unread") return b.unread - a.unread || recent;
    return priority(a) - priority(b) || recent;
  });
}

export function subtitle(c: Contact) {
  return [c.studyYear && c.studyYear + " курс", c.groupName, c.pairNumber && "Пара " + c.pairNumber]
    .filter(Boolean).join(" · ");
}
export const clock = (d: Date) => d.toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" });
export const day = (d: Date) => d.toLocaleDateString("ru", { day: "numeric", month: "short" });
export const errorText = (e: unknown) => e instanceof Error ? e.message : "Не удалось обновить данные";

export function createUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
}
