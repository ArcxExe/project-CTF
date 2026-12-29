import { useEffect, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";
import {
  fetchAttachmentBlob,
  formatFileSize,
  isImageAttachment,
  isMarkdownAttachment,
  isPdfAttachment,
  triggerBlobDownload,
  type Attachment,
} from "./model";

function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === "function") {
    return blob.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Не удалось прочитать файл"));
    reader.readAsText(blob);
  });
}

export interface AttachmentPreviewModalProps {
  attachment: Attachment | null;
  onClose: () => void;
}

export function AttachmentPreviewModal({ attachment, onClose }: AttachmentPreviewModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loadedBlob, setLoadedBlob] = useState<Blob | null>(null);
  const [downloading, setDownloading] = useState(false);

  const isImage = attachment ? isImageAttachment(attachment) : false;
  const isMarkdown = attachment ? isMarkdownAttachment(attachment) : false;
  const isPdf = attachment ? isPdfAttachment(attachment) : false;

  useEffect(() => {
    if (!attachment) {
      setTextContent(null);
      setObjectUrl(null);
      setLoadedBlob(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    const load = async () => {
      setLoading(true);
      setError(null);
      setTextContent(null);
      setObjectUrl(null);
      setLoadedBlob(null);

      try {
        const blob = await fetchAttachmentBlob(attachment.id);
        if (cancelled) return;
        setLoadedBlob(blob);

        if (isMarkdown) {
          const text = await readBlobText(blob);
          if (!cancelled) {
            setTextContent(text);
          }
        } else if (isPdf) {
          const pdfBlob =
            blob.type === "application/pdf" ? blob : new Blob([blob], { type: "application/pdf" });
          createdUrl = URL.createObjectURL(pdfBlob);
          setObjectUrl(createdUrl);
        } else if (isImage) {
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Не удалось загрузить предпросмотр");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [attachment, isImage, isMarkdown, isPdf, retry]);

  const handleDownload = async () => {
    if (!attachment) return;
    if (loadedBlob) {
      triggerBlobDownload(loadedBlob, attachment.fileName);
      return;
    }
    setDownloading(true);
    try {
      const blob = await fetchAttachmentBlob(attachment.id);
      triggerBlobDownload(blob, attachment.fileName);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Modal
      open={Boolean(attachment)}
      title={attachment ? attachment.fileName : "Предпросмотр файла"}
      onClose={onClose}
      size="xl"
    >
      {attachment && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
            <span className="truncate font-medium text-foreground">
              {attachment.fileName} · {formatFileSize(attachment.sizeBytes)}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {isPdf && objectUrl && (
                <a
                  href={objectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-sm border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-surface-hover"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Открыть в новой вкладке</span>
                </a>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleDownload()}
                disabled={downloading}
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Скачать</span>
              </Button>
            </div>
          </div>

          {loading && <Loader label="Загружаем предпросмотр…" />}

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-danger/40 bg-red-500/10 p-4 text-sm text-danger"
            >
              <span>{error}</span>
              <Button type="button" variant="secondary" size="sm" onClick={() => setRetry((n) => n + 1)}>
                Повторить
              </Button>
            </div>
          )}

          {!loading && !error && isMarkdown && textContent !== null && (
            <div className="rounded-sm border border-border bg-surface p-4 sm:p-5">
              <MarkdownContent content={textContent} emptyText="Файл пуст" />
            </div>
          )}

          {!loading && !error && isPdf && objectUrl && (
            <div className="space-y-2">
              <iframe
                title={attachment.fileName}
                src={objectUrl}
                className="h-[72vh] w-full rounded-sm border border-border bg-surface"
              />
              <p className="text-xs text-muted-foreground">
                Если PDF не отображается внутри окна, нажмите «Открыть в новой вкладке» или скачайте файл.
              </p>
            </div>
          )}

          {!loading && !error && isImage && objectUrl && (
            <div className="flex justify-center rounded-sm border border-border bg-muted/40 p-3">
              <img
                src={objectUrl}
                alt={attachment.fileName}
                className="max-h-[75vh] max-w-full rounded-sm object-contain"
              />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
