import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { FileUp, Upload } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import type { Group, Stream } from "@/shared/types/education";
import {
  DEFAULT_CTF_MATERIAL_CATEGORIES,
  formatFileSize,
  formatMaterialCategoryLabel,
  MATERIAL_ACCEPT_ATTR,
  MATERIAL_CATEGORY_ORDER,
  MATERIAL_MAX_SIZE_BYTES,
  type CourseMaterial,
  type MaterialCategory,
  type MaterialSavePayload,
  type MaterialVisibilityScope,
} from "@/shared/types/material";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";

const CUSTOM_CATEGORY_OPTION = "__custom__";

export interface MaterialFormModalProps {
  open: boolean;
  editingMaterial: CourseMaterial | null;
  streams: Stream[];
  groups: Group[];
  existingCategories?: string[];
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (payload: MaterialSavePayload) => Promise<void>;
}

const selectClasses =
  "ui-input w-full rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring";

export const MaterialFormModal = ({
  open,
  editingMaterial,
  streams,
  groups,
  existingCategories = [],
  isSubmitting,
  onClose,
  onSubmit,
}: MaterialFormModalProps) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<MaterialCategory>("LECTURE");
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [visibilityScope, setVisibilityScope] = useState<MaterialVisibilityScope>("ALL");
  const [streamId, setStreamId] = useState("");
  const [groupId, setGroupId] = useState("");
  const [published, setPublished] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const categoryOptions = Array.from(
    new Set([
      ...MATERIAL_CATEGORY_ORDER,
      ...DEFAULT_CTF_MATERIAL_CATEGORIES,
      ...existingCategories.map((c) => c.trim()).filter(Boolean),
    ]),
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    setFileError(null);
    setFormError(null);
    setSelectedFile(null);
    setIsDragging(false);

    if (editingMaterial) {
      const cat = editingMaterial.category?.trim() || "OTHER";
      setTitle(editingMaterial.title);
      setDescription(editingMaterial.description ?? "");
      setCategory(cat);
      setIsCustomCategory(!categoryOptions.includes(cat));
      setVisibilityScope(editingMaterial.visibilityScope);
      setStreamId(editingMaterial.streamId ?? "");
      setGroupId(editingMaterial.groupId ?? "");
      setPublished(editingMaterial.published);
    } else {
      setTitle("");
      setDescription("");
      setCategory("LECTURE");
      setIsCustomCategory(false);
      setVisibilityScope("ALL");
      setStreamId("");
      setGroupId("");
      setPublished(true);
    }
  }, [open, editingMaterial]);

  const handleChooseFile = (file: File | null) => {
    setFileError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size === 0) {
      setSelectedFile(null);
      setFileError("Файл не может быть пустым");
      return;
    }
    if (file.size > MATERIAL_MAX_SIZE_BYTES) {
      setSelectedFile(null);
      setFileError("Размер файла превышает допустимый лимит (50 МБ)");
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    handleChooseFile(dropped);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError("Необходимо указать название материала");
      return;
    }
    const trimmedCategory = category.trim();
    if (!trimmedCategory) {
      setFormError("Укажите название категории");
      return;
    }
    if (!editingMaterial && !selectedFile) {
      setFileError("Выберите файл для загрузки");
      return;
    }
    if (fileError) {
      return;
    }
    if (visibilityScope === "STREAM" && !streamId) {
      setFormError("Выберите поток для выбранного уровня доступа");
      return;
    }
    if (visibilityScope === "GROUP" && !groupId) {
      setFormError("Выберите группу для выбранного уровня доступа");
      return;
    }

    await onSubmit({
      file: selectedFile,
      title: trimmedTitle,
      description: description.trim(),
      category: trimmedCategory,
      visibilityScope,
      streamId: visibilityScope === "STREAM" ? streamId : undefined,
      groupId: visibilityScope === "GROUP" ? groupId : undefined,
      published,
    });
  };

  return (
    <Modal
      open={open}
      title={editingMaterial ? "Редактировать материал" : "Добавить материал"}
      onClose={onClose}
      size="md"
    >
      <form className="grid gap-4" onSubmit={handleSubmit}>
        <Input
          label="Название / подпись"
          placeholder="Например: Лекция 1. Введение в криптографию"
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="material-category" className="block text-sm font-medium text-foreground">
              Категория
            </label>
            <select
              id="material-category"
              className={selectClasses}
              value={isCustomCategory ? CUSTOM_CATEGORY_OPTION : category}
              onChange={(e) => {
                const next = e.target.value;
                if (next === CUSTOM_CATEGORY_OPTION) {
                  setIsCustomCategory(true);
                  setCategory("");
                } else {
                  setIsCustomCategory(false);
                  setCategory(next);
                }
              }}
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {formatMaterialCategoryLabel(cat)}
                </option>
              ))}
              <option value={CUSTOM_CATEGORY_OPTION}>Своя категория...</option>
            </select>
            {isCustomCategory && (
              <input
                type="text"
                className={selectClasses}
                aria-label="Своя категория"
                placeholder="Например: CTF Web"
                maxLength={100}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="material-scope" className="block text-sm font-medium text-foreground">
              Кому доступно
            </label>
            <select
              id="material-scope"
              className={selectClasses}
              value={visibilityScope}
              onChange={(e) => {
                const next = e.target.value as MaterialVisibilityScope;
                setVisibilityScope(next);
                if (next !== "STREAM") {
                  setStreamId("");
                }
                if (next !== "GROUP") {
                  setGroupId("");
                }
              }}
            >
              <option value="ALL">Все студенты</option>
              <option value="STREAM">Конкретный поток</option>
              <option value="GROUP">Конкретная группа</option>
            </select>
          </div>
        </div>

        {visibilityScope === "STREAM" && (
          <div className="space-y-1.5">
            <label htmlFor="material-stream" className="block text-sm font-medium text-foreground">
              Поток
            </label>
            <select
              id="material-stream"
              className={selectClasses}
              value={streamId}
              onChange={(e) => setStreamId(e.target.value)}
              required
            >
              <option value="">Выберите поток...</option>
              {streams.map((stream) => (
                <option key={stream.id} value={stream.id}>
                  {stream.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {visibilityScope === "GROUP" && (
          <div className="space-y-1.5">
            <label htmlFor="material-group" className="block text-sm font-medium text-foreground">
              Группа
            </label>
            <select
              id="material-group"
              className={selectClasses}
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              required
            >
              <option value="">Выберите группу...</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="material-description" className="block text-sm font-medium text-foreground">
            Описание (необязательно)
          </label>
          <textarea
            id="material-description"
            rows={3}
            maxLength={2000}
            placeholder="Краткое пояснение: что внутри файла или на что обратить внимание"
            className={cn(selectClasses, "resize-y")}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <span className="block text-sm font-medium text-foreground">
            Файл {editingMaterial ? "(необязательно для замены)" : "(до 50 МБ)"}
          </span>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-sm border border-dashed px-4 py-5 text-center transition-colors",
              isDragging
                ? "border-primary bg-primary/5"
                : "border-border bg-muted/40 hover:bg-muted",
            )}
          >
            <FileUp className="h-6 w-6 text-primary" aria-hidden="true" />
            {selectedFile ? (
              <div className="text-sm font-medium text-foreground">
                {selectedFile.name} · {formatFileSize(selectedFile.size)}
              </div>
            ) : (
              <>
                <div className="text-sm font-medium text-foreground">
                  Нажмите или перетащите файл сюда
                </div>
                <div className="text-xs text-muted-foreground">
                  Просмотр в браузере: PDF, PNG, JPG, TXT, MD. Скачивание: DOCX, PPTX, XLSX, ZIP, 7Z и др.
                </div>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept={MATERIAL_ACCEPT_ATTR}
              className="hidden"
              onChange={(e) => handleChooseFile(e.target.files?.[0] ?? null)}
            />
          </div>

          {editingMaterial && !selectedFile && (
            <p className="text-xs text-muted-foreground">
              Текущий файл: <span className="font-medium">{editingMaterial.originalFilename}</span> (
              {formatFileSize(editingMaterial.fileSize)}). Оставьте поле пустым, чтобы сохранить его.
            </p>
          )}

          {fileError && <p className="text-xs font-medium text-danger">{fileError}</p>}
        </div>

        <div className="space-y-1">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
            <input
              type="checkbox"
              checked={published}
              onChange={(e) => setPublished(e.target.checked)}
              className="h-4 w-4 rounded border-border accent-primary"
            />
            <span>Опубликован (виден студентам)</span>
          </label>
          <p className="pl-6 text-xs text-muted-foreground">
            Если снять галочку, материал будет скрыт в общем разделе, но его (.md) можно прикрепить к CTF-заданию.
          </p>
        </div>

        {formError && <p className="text-xs font-medium text-danger">{formError}</p>}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end sm:gap-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Отмена
          </Button>
          <Button type="submit" disabled={isSubmitting || Boolean(fileError)}>
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {isSubmitting
                ? "Сохраняем..."
                : editingMaterial
                  ? "Сохранить изменения"
                  : "Загрузить материал"}
            </span>
          </Button>
        </div>
      </form>
    </Modal>
  );
};
