import { useEffect, useMemo, useState } from "react";
import { ChevronRight, ImageIcon, Lock, X } from "lucide-react";
import {
  clock,
  fetchAttachmentBlob,
  formatFileSize,
  isImageAttachment,
  isMarkdownAttachment,
  isPdfAttachment,
  type Attachment,
  type Message,
} from "./model";

export interface ThreadFilesSidebarProps {
  messages: Message[];
  open: boolean;
  onClose: () => void;
  onJumpToMessage: (messageId: number) => void;
}

type FilterMode = "all" | "image" | "file";

interface SidebarItem {
  attachment: Attachment;
  messageId: number;
  kind: "image" | "file";
  ext: string;
  when: string;
}

function getExtLabel(att: Attachment): string {
  if (isPdfAttachment(att)) return "PDF";
  if (isMarkdownAttachment(att)) return "MD";
  const dot = att.fileName.lastIndexOf(".");
  if (dot > 0 && dot < att.fileName.length - 1) {
    return att.fileName.slice(dot + 1).toUpperCase().slice(0, 4);
  }
  return "FILE";
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const time = clock(date);
  if (date.toDateString() === now.toDateString()) {
    return `Сегодня, ${time}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) {
    return `Вчера, ${time}`;
  }
  return `${date.toLocaleDateString("ru", { day: "numeric", month: "short" })}, ${time}`;
}

function SidebarImageThumb({ attachment }: { attachment: Attachment }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (typeof URL.createObjectURL !== "function") return;
    void fetchAttachmentBlob(attachment.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (active) setUrl(null);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.id]);

  if (!url) {
    return (
      <div className="msg-file-icon" aria-hidden="true">
        <ImageIcon size={16} />
      </div>
    );
  }

  return <img className="msg-file-thumb" src={url} alt="" />;
}

export function ThreadFilesSidebar({
  messages,
  open,
  onClose,
  onJumpToMessage,
}: ThreadFilesSidebarProps) {
  const [filter, setFilter] = useState<FilterMode>("all");

  const items = useMemo<SidebarItem[]>(() => {
    const collected: SidebarItem[] = [];
    for (const msg of messages) {
      if (!msg.attachments || msg.attachments.length === 0) continue;
      const when = formatWhen(msg.sentAt);
      for (const att of msg.attachments) {
        collected.push({
          attachment: att,
          messageId: msg.id,
          kind: isImageAttachment(att) ? "image" : "file",
          ext: getExtLabel(att),
          when,
        });
      }
    }
    return collected.reverse();
  }, [messages]);

  const filtered = useMemo(
    () => items.filter((item) => filter === "all" || item.kind === filter),
    [items, filter],
  );

  return (
    <aside
      className="msg-side-panel"
      aria-label="Файлы и информация"
      aria-hidden={!open}
    >
      <div className="msg-side-mobile-head">
        <span className="msg-side-title">Файлы и информация</span>
        <button
          type="button"
          className="msg-header-btn msg-side-close-btn"
          aria-label="Закрыть панель файлов"
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="msg-security-card">
        <Lock size={16} aria-hidden="true" />
        <span>Сообщения защищены от пересылки в Telegram</span>
      </div>

      <div>
        <div className="msg-files-header">
          <span className="msg-side-title">Файлы и медиа</span>
          <span className="msg-files-count">{items.length}</span>
        </div>

        <div className="msg-filter-tabs" role="tablist" aria-label="Фильтр вложений">
          {(
            [
              ["all", "Все"],
              ["image", "Фото"],
              ["file", "Файлы"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              className={filter === id ? "msg-filter-tab active" : "msg-filter-tab"}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="msg-files-list">
          {filtered.length === 0 ? (
            <div className="msg-empty-files">В этой категории пока нет вложений</div>
          ) : (
            filtered.map((item) => {
              const extClass = item.ext.toLowerCase();
              const iconTone =
                extClass === "pdf"
                  ? "msg-file-icon pdf"
                  : extClass === "md"
                    ? "msg-file-icon md"
                    : "msg-file-icon";
              return (
                <button
                  key={item.attachment.id}
                  type="button"
                  className="msg-file-item"
                  title="Перейти к сообщению в чате"
                  onClick={() => onJumpToMessage(item.messageId)}
                >
                  {item.kind === "image" ? (
                    <SidebarImageThumb attachment={item.attachment} />
                  ) : (
                    <div className={iconTone}>{item.ext}</div>
                  )}
                  <div className="msg-file-meta">
                    <div className="msg-file-name">{item.attachment.fileName}</div>
                    <div className="msg-file-sub">
                      {formatFileSize(item.attachment.sizeBytes)}
                      {item.when ? ` · ${item.when}` : ""}
                    </div>
                  </div>
                  <ChevronRight size={16} className="msg-jump-arrow" aria-hidden="true" />
                </button>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
