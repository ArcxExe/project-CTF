import { useEffect, useState } from "react";
import { Download, Eye, FileCode2, ImageIcon, Paperclip } from "lucide-react";
import {
  fetchAttachmentBlob,
  formatFileSize,
  isImageAttachment,
  isMarkdownAttachment,
  isPdfAttachment,
  triggerBlobDownload,
  type Attachment,
} from "./model";

export interface ChatAttachmentItemProps {
  attachment: Attachment;
  own: boolean;
  onPreview: (attachment: Attachment) => void;
}

export function ChatAttachmentItem({ attachment, own, onPreview }: ChatAttachmentItemProps) {
  const isImage = isImageAttachment(attachment);
  const isMarkdown = isMarkdownAttachment(attachment);
  const isPdf = isPdfAttachment(attachment);
  const canPreview = isMarkdown || isPdf;

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageStatus, setImageStatus] = useState<"loading" | "ready" | "error">(
    isImage ? "loading" : "ready",
  );
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!isImage) return;
    let active = true;
    let objectUrl: string | null = null;
    setImageStatus("loading");
    setImageUrl(null);

    void fetchAttachmentBlob(attachment.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setImageUrl(objectUrl);
        setImageStatus("ready");
      })
      .catch(() => {
        if (active) {
          setImageUrl(null);
          setImageStatus("error");
        }
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.id, isImage]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const blob = await fetchAttachmentBlob(attachment.id);
      triggerBlobDownload(blob, attachment.fileName);
    } finally {
      setDownloading(false);
    }
  };

  const cardClass = own
    ? "msg-attachment-card msg-attachment-card--mine"
    : "msg-attachment-card";

  const extLabel = isPdf
    ? "PDF"
    : isMarkdown
      ? "MD"
      : (() => {
          const dot = attachment.fileName.lastIndexOf(".");
          return dot > 0 && dot < attachment.fileName.length - 1
            ? attachment.fileName.slice(dot + 1).toUpperCase().slice(0, 4)
            : "FILE";
        })();

  if (isImage) {
    if (imageStatus === "loading") {
      return (
        <div className={own ? "msg-image-loading msg-image-loading--mine" : "msg-image-loading"}>
          <ImageIcon size={20} aria-hidden="true" className="shrink-0 opacity-75" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium">Загружаем фото…</div>
            <div className="truncate text-[11px] opacity-75">{attachment.fileName}</div>
          </div>
        </div>
      );
    }

    if (imageStatus === "ready" && imageUrl) {
      return (
        <div className="msg-img-card">
          <button
            type="button"
            className="msg-attachment-img-btn"
            aria-label={`Открыть фото ${attachment.fileName}`}
            onClick={() => onPreview(attachment)}
          >
            <img
              src={imageUrl}
              alt={attachment.fileName}
              className="msg-attachment-img"
            />
          </button>
          <div className="msg-img-caption">
            <span className="truncate">
              {attachment.fileName} · {formatFileSize(attachment.sizeBytes)}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                className="inline-flex items-center gap-1 underline opacity-90 hover:opacity-100"
                onClick={() => onPreview(attachment)}
              >
                <Eye size={12} aria-hidden="true" />
                <span>Смотреть</span>
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-1 underline opacity-90 hover:opacity-100"
                onClick={() => void handleDownload()}
                disabled={downloading}
              >
                <Download size={12} aria-hidden="true" />
                <span>Скачать</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className={cardClass}>
        <div className="msg-attachment-icon" aria-hidden="true">
          <ImageIcon size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold">Не удалось загрузить фото</div>
          <div className="truncate text-[11px] opacity-80">
            {attachment.fileName} · {formatFileSize(attachment.sizeBytes)}
          </div>
        </div>
        <div className="msg-attachment-actions">
          <button
            type="button"
            className="msg-attachment-action"
            onClick={() => void handleDownload()}
            disabled={downloading}
          >
            <Download size={13} aria-hidden="true" />
            <span>Скачать</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={cardClass}>
      <div className={`msg-doc-ext${isPdf ? " pdf" : isMarkdown ? " md" : ""}`} aria-hidden="true">
        {isMarkdown ? (
          <FileCode2 size={16} />
        ) : isPdf || extLabel === "FILE" ? (
          extLabel === "FILE" ? <Paperclip size={16} /> : <span>{extLabel}</span>
        ) : (
          <span>{extLabel}</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-xs font-semibold">{attachment.fileName}</span>
          {(isMarkdown || isPdf) && (
            <span className="msg-attachment-badge">{isMarkdown ? "MD" : "PDF"}</span>
          )}
        </div>
        <div className="text-[11px] opacity-80">{formatFileSize(attachment.sizeBytes)}</div>
      </div>
      <div className="msg-attachment-actions">
        {canPreview && (
          <button
            type="button"
            className="msg-attachment-action msg-attachment-action--primary"
            onClick={() => onPreview(attachment)}
          >
            <Eye size={13} aria-hidden="true" />
            <span>Смотреть</span>
          </button>
        )}
        <button
          type="button"
          className="msg-attachment-action"
          onClick={() => void handleDownload()}
          disabled={downloading}
        >
          <Download size={13} aria-hidden="true" />
          <span>Скачать</span>
        </button>
      </div>
    </div>
  );
}
