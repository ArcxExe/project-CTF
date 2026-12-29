import {
  Archive,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  formatFileSize,
  formatMaterialCategoryLabel,
  getFileExtension,
  type CourseMaterial,
} from "@/shared/types/material";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";

export interface MaterialCardProps {
  material: CourseMaterial;
  isAdmin?: boolean;
  onView: (material: CourseMaterial) => void;
  onDownload: (material: CourseMaterial) => void;
  onEdit?: (material: CourseMaterial) => void;
  onTogglePublish?: (material: CourseMaterial) => void;
  onDelete?: (material: CourseMaterial) => void;
  isBusy?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (materialId: string) => void;
}

function renderFileIcon(ext: string) {
  if (["PNG", "JPG", "JPEG", "WEBP", "GIF"].includes(ext)) {
    return <FileImage className="h-5 w-5 text-primary" aria-hidden="true" />;
  }
  if (["ZIP", "7Z", "RAR", "TAR.GZ", "GZ"].includes(ext)) {
    return <Archive className="h-5 w-5 text-warning" aria-hidden="true" />;
  }
  if (["XLSX", "XLS", "ODS", "CSV"].includes(ext)) {
    return <FileSpreadsheet className="h-5 w-5 text-success" aria-hidden="true" />;
  }
  if (["MD", "TXT"].includes(ext)) {
    return <FileCode2 className="h-5 w-5 text-primary" aria-hidden="true" />;
  }
  return <FileText className="h-5 w-5 text-primary" aria-hidden="true" />;
}

function formatScopeLabel(material: CourseMaterial): string {
  if (material.visibilityScope === "STREAM") {
    return material.streamName ? `Поток: ${material.streamName}` : "Поток";
  }
  if (material.visibilityScope === "GROUP") {
    return material.groupName ? `Группа: ${material.groupName}` : "Группа";
  }
  return "Все студенты";
}

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export const MaterialCard = ({
  material,
  isAdmin = false,
  onView,
  onDownload,
  onEdit,
  onTogglePublish,
  onDelete,
  isBusy = false,
  selectable = false,
  selected = false,
  onToggleSelect,
}: MaterialCardProps) => {
  const ext = getFileExtension(material.originalFilename);
  const updatedLabel = formatDate(material.updatedAt || material.createdAt);

  return (
    <Card
      className={
        selected
          ? "flex flex-col gap-3 border-primary bg-primary/5 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
          : "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
      }
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {selectable && (
          <input
            type="checkbox"
            aria-label={`Выбрать материал ${material.title}`}
            checked={selected}
            disabled={isBusy}
            onChange={() => onToggleSelect?.(material.id)}
            className="mt-3 h-4 w-4 shrink-0 cursor-pointer accent-primary"
          />
        )}
        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border border-border bg-muted">
          {renderFileIcon(ext)}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 break-words text-base font-semibold leading-snug text-foreground">
              {material.title}
            </h3>
            <Badge tone="info">{formatMaterialCategoryLabel(material.category)}</Badge>
            {isAdmin && (
              <Badge tone="neutral">{formatScopeLabel(material)}</Badge>
            )}
            {isAdmin && !material.published && (
              <Badge tone="warning">Скрыт</Badge>
            )}
          </div>

          {material.description && (
            <p className="whitespace-pre-line break-words text-sm text-muted-foreground">
              {material.description}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="max-w-full truncate font-medium text-foreground/85">
              {material.originalFilename}
            </span>
            <span>
              {ext} · {formatFileSize(material.fileSize)}
            </span>
            {updatedLabel && <span>Обновлён {updatedLabel}</span>}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
        {material.viewable && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onView(material)}
            disabled={isBusy}
          >
            <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Смотреть</span>
          </Button>
        )}

        <Button
          type="button"
          variant={material.viewable ? "ghost" : "secondary"}
          size="sm"
          onClick={() => onDownload(material)}
          disabled={isBusy}
        >
          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Скачать</span>
        </Button>

        {isAdmin && onTogglePublish && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onTogglePublish(material)}
            disabled={isBusy}
            title={material.published ? "Скрыть от студентов" : "Опубликовать для студентов"}
          >
            {material.published ? (
              <>
                <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Скрыть</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Опубликовать</span>
              </>
            )}
          </Button>
        )}

        {isAdmin && onEdit && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onEdit(material)}
            disabled={isBusy}
          >
            <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Изменить</span>
          </Button>
        )}

        {isAdmin && onDelete && (
          <Button
            type="button"
            variant="danger"
            size="sm"
            onClick={() => onDelete(material)}
            disabled={isBusy}
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Удалить</span>
          </Button>
        )}
      </div>
    </Card>
  );
};
