import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { materialsApi } from "@/shared/api/services/materials";
import { formatFileSize, type CourseMaterial } from "@/shared/types/material";
import { Button } from "@/shared/ui/Button/Button";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";

export async function openMaterialPdfInNewTab(material: CourseMaterial): Promise<void> {
  // Open blank tab synchronously on user click to avoid popup blockers
  const openedTab = typeof window !== "undefined" ? window.open("", "_blank") : null;
  try {
    const blob = await materialsApi.fetchViewBlob(material);
    const pdfBlob =
      blob.type === "application/pdf" ? blob : new Blob([blob], { type: "application/pdf" });
    const blobUrl = window.URL.createObjectURL(pdfBlob);

    if (openedTab && !openedTab.closed) {
      openedTab.location.href = blobUrl;
    } else {
      const link = document.createElement("a");
      link.href = blobUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    window.setTimeout(() => {
      window.URL.revokeObjectURL(blobUrl);
    }, 60_000);
  } catch (error) {
    if (openedTab && !openedTab.closed) {
      openedTab.close();
    }
    throw error;
  }
}

export interface MaterialPreviewModalProps {
  material: CourseMaterial | null;
  onClose: () => void;
  onDownload: (material: CourseMaterial) => void;
}

export const MaterialPreviewModal = ({
  material,
  onClose,
  onDownload,
}: MaterialPreviewModalProps) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!material) {
      setTextContent(null);
      setImageUrl(null);
      setError(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    const loadPreview = async () => {
      setIsLoading(true);
      setError(null);
      setTextContent(null);
      setImageUrl(null);

      try {
        const blob = await materialsApi.fetchViewBlob(material);
        if (cancelled) {
          return;
        }
        if (material.previewType === "IMAGE") {
          createdUrl = window.URL.createObjectURL(blob);
          setImageUrl(createdUrl);
        } else {
          const text = await blob.text();
          if (!cancelled) {
            setTextContent(text);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Не удалось загрузить предпросмотр");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadPreview();

    return () => {
      cancelled = true;
      if (createdUrl) {
        window.URL.revokeObjectURL(createdUrl);
      }
    };
  }, [material]);

  return (
    <Modal
      open={Boolean(material)}
      title={material ? material.title : "Предпросмотр материала"}
      onClose={onClose}
      size="xl"
    >
      {material && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
            <span className="truncate font-medium text-foreground">
              {material.originalFilename} · {formatFileSize(material.fileSize)}
            </span>
            <Button type="button" variant="secondary" size="sm" onClick={() => onDownload(material)}>
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Скачать</span>
            </Button>
          </div>

          {isLoading && <Loader label="Загружаем предпросмотр..." />}

          {error && (
            <div className="rounded-sm border border-danger/40 bg-red-500/10 p-4 text-sm text-danger">
              {error}
            </div>
          )}

          {!isLoading && !error && material.previewType === "IMAGE" && imageUrl && (
            <div className="flex justify-center rounded-sm border border-border bg-muted/40 p-3">
              <img
                src={imageUrl}
                alt={material.title}
                className="max-h-[70vh] max-w-full rounded-sm object-contain"
              />
            </div>
          )}

          {!isLoading && !error && material.previewType === "MARKDOWN" && textContent !== null && (
            <div className="rounded-sm border border-border bg-surface p-4 sm:p-5">
              <MarkdownContent content={textContent} emptyText="Файл пуст" />
            </div>
          )}

          {!isLoading && !error && material.previewType === "TEXT" && textContent !== null && (
            <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-muted p-4 font-mono text-xs text-foreground sm:text-sm">
              {textContent || "Файл пуст"}
            </pre>
          )}
        </div>
      )}
    </Modal>
  );
};
