import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { challengesApi, type TaskAttachedMaterial } from "@/shared/api/services/challenges";
import { materialsApi } from "@/shared/api/services/materials";
import { formatFileSize, formatMaterialCategoryLabel } from "@/shared/types/material";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Loader } from "@/shared/ui/Loader/Loader";
import { MarkdownContent } from "@/shared/ui/MarkdownContent/MarkdownContent";
import { Modal } from "@/shared/ui/Modal/Modal";

const BLOCKED_CODES = new Set(["KeyC", "KeyX", "KeyA", "KeyS", "KeyP"]);
const BLOCKED_KEYS = new Set(["c", "x", "a", "s", "p", "с", "ч", "ф", "ы", "з"]);

export interface TaskMaterialPreviewModalProps {
  taskId?: string;
  competitionId?: string;
  material: TaskAttachedMaterial | null;
  useAdminDirectFetch?: boolean;
  onClose: () => void;
}

export const TaskMaterialPreviewModal = ({
  taskId,
  competitionId,
  material,
  useAdminDirectFetch = false,
  onClose,
}: TaskMaterialPreviewModalProps) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [content, setContent] = useState<string | null>(null);

  useEffect(() => {
    if (!material) {
      setContent(null);
      setError(null);
      return;
    }

    let cancelled = false;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      setContent(null);
      try {
        if (taskId && !useAdminDirectFetch) {
          const response = await challengesApi.getMaterialContent(
            taskId,
            material.id,
            competitionId,
          );
          if (!cancelled) {
            setContent(response.content);
          }
        } else {
          const blob = await materialsApi.fetchViewBlob({
            id: material.id,
            title: material.title,
            category: material.category,
            visibilityScope: "ALL",
            published: true,
            originalFilename: material.originalFilename,
            contentType: "text/markdown; charset=utf-8",
            fileSize: material.fileSize,
            viewable: true,
            previewType: "MARKDOWN",
            createdAt: "",
            updatedAt: "",
          });
          const text = await blob.text();
          if (!cancelled) {
            setContent(text);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Не удалось загрузить материал");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [material, taskId, competitionId, useAdminDirectFetch]);

  useEffect(() => {
    if (!material) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) {
        return;
      }
      const key = event.key.toLowerCase();
      if (BLOCKED_CODES.has(event.code) || BLOCKED_KEYS.has(key)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
    };
  }, [material]);

  const preventAction = (event: React.SyntheticEvent) => {
    event.preventDefault();
  };

  return (
    <Modal
      open={Boolean(material)}
      title={material ? material.title : "Предпросмотр материала"}
      onClose={onClose}
      size="xl"
    >
      {material && (
        <div
          className="space-y-4 select-none print:hidden"
          style={{
            userSelect: "none",
            WebkitUserSelect: "none",
            WebkitTouchCallout: "none",
          }}
          onCopy={preventAction}
          onCut={preventAction}
          onContextMenu={preventAction}
          onDragStart={preventAction}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="truncate font-medium text-foreground">
                {material.originalFilename} · {formatFileSize(material.fileSize)}
              </span>
              <Badge tone="info">{formatMaterialCategoryLabel(material.category)}</Badge>
            </div>
            <Badge tone="neutral">
              <Lock className="mr-1 inline-block h-3 w-3 shrink-0" aria-hidden="true" />
              Только чтение
            </Badge>
          </div>

          {isLoading && <Loader label="Загружаем материал..." />}

          {error && (
            <div className="rounded-sm border border-danger/40 bg-red-500/10 p-4 text-sm text-danger">
              {error}
            </div>
          )}

          {!isLoading && !error && content !== null && (
            <div className="rounded-sm border border-border bg-surface p-4 sm:p-5">
              <MarkdownContent content={content} disableCopy emptyText="Файл пуст" />
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
