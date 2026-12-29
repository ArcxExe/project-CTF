import { useMemo, useState, type KeyboardEvent } from "react";
import { FileCode2, Link2, Paperclip, Plus, Search, X } from "lucide-react";
import { formatFileSize, formatMaterialCategoryLabel, type CourseMaterial } from "@/shared/types/material";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { classifyAttachmentUrl, isAttachmentUrl } from "@/shared/ui/TaskAttachments/TaskAttachments";

export interface TaskMaterialsEditorProps {
  links: string[];
  onLinksChange: (links: string[]) => void;
  pendingLinkInput: string;
  onPendingLinkInputChange: (value: string) => void;
  selectedMaterialIds: string[];
  onSelectedMaterialIdsChange: (ids: string[]) => void;
  markdownMaterials: CourseMaterial[];
  isLoadingMaterials: boolean;
}

export function splitLinksInput(raw: string): string[] {
  return raw
    .split(/[;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export const TaskMaterialsEditor = ({
  links,
  onLinksChange,
  pendingLinkInput,
  onPendingLinkInputChange,
  selectedMaterialIds,
  onSelectedMaterialIdsChange,
  markdownMaterials,
  isLoadingMaterials,
}: TaskMaterialsEditorProps) => {
  const [materialSearch, setMaterialSearch] = useState("");
  const [materialCategoryFilter, setMaterialCategoryFilter] = useState("ALL");

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const item of markdownMaterials) {
      const cat = item.category?.trim();
      if (cat) {
        set.add(cat);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ru"));
  }, [markdownMaterials]);

  const materialById = useMemo(() => {
    const map = new Map<string, CourseMaterial>();
    for (const item of markdownMaterials) {
      map.set(item.id, item);
    }
    return map;
  }, [markdownMaterials]);

  const selectedMaterials = useMemo(
    () =>
      selectedMaterialIds
        .map((id) => materialById.get(id))
        .filter((item): item is CourseMaterial => Boolean(item)),
    [selectedMaterialIds, materialById],
  );

  const selectedSet = useMemo(() => new Set(selectedMaterialIds), [selectedMaterialIds]);

  const filteredCandidates = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    return markdownMaterials.filter((item) => {
      if (selectedSet.has(item.id)) {
        return false;
      }
      if (materialCategoryFilter !== "ALL" && item.category !== materialCategoryFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        item.title.toLowerCase().includes(q) ||
        item.originalFilename.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [markdownMaterials, selectedSet, materialCategoryFilter, materialSearch]);

  const handleAddLink = () => {
    const parsed = splitLinksInput(pendingLinkInput);
    if (parsed.length === 0) {
      return;
    }
    const existing = new Set(links);
    const next = [...links];
    for (const item of parsed) {
      if (!existing.has(item)) {
        existing.add(item);
        next.push(item);
      }
    }
    onLinksChange(next);
    onPendingLinkInputChange("");
  };

  const handleLinkKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAddLink();
    }
  };

  const handleRemoveLink = (index: number) => {
    onLinksChange(links.filter((_, i) => i !== index));
  };

  const handleAttachMaterial = (materialId: string) => {
    if (selectedSet.has(materialId)) {
      return;
    }
    onSelectedMaterialIdsChange([...selectedMaterialIds, materialId]);
  };

  const handleDetachMaterial = (materialId: string) => {
    onSelectedMaterialIdsChange(selectedMaterialIds.filter((id) => id !== materialId));
  };

  return (
    <fieldset className="grid gap-4 rounded-sm border border-border bg-muted/40 p-3.5 sm:p-4">
      <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-foreground">
        <Paperclip className="h-4 w-4 text-primary" aria-hidden="true" />
        <span>Материалы</span>
      </legend>

      <div className="space-y-2.5">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Ссылки (сайты или файлы)
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            className="ui-input min-w-0 flex-1"
            aria-label="Ссылка на материал"
            placeholder="https://tacto.space/login или https://.../file.pdf"
            value={pendingLinkInput}
            onChange={(event) => onPendingLinkInputChange(event.target.value)}
            onKeyDown={handleLinkKeyDown}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleAddLink}
            disabled={!pendingLinkInput.trim()}
            className="shrink-0"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Добавить</span>
          </Button>
        </div>

        {links.length > 0 && (
          <ul className="grid gap-1.5">
            {links.map((link, index) => {
              const isUrl = isAttachmentUrl(link);
              const meta = isUrl ? classifyAttachmentUrl(link) : null;
              return (
                <li
                  key={`${index}-${link}`}
                  className="flex min-w-0 items-center gap-2.5 rounded-sm border border-border bg-card px-2.5 py-2 text-xs"
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-medium text-foreground" title={link}>
                    {link}
                  </span>
                  {meta && (
                    <Badge tone={meta.isFile ? "info" : "neutral"}>
                      {meta.isFile && meta.extension ? `Файл · ${meta.extension}` : "Сайт"}
                    </Badge>
                  )}
                  <button
                    type="button"
                    aria-label={`Удалить ссылку ${link}`}
                    onClick={() => handleRemoveLink(index)}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-danger"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-2.5 border-t border-border pt-3.5">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Markdown-документы из вкладки «Материалы» (только .md)
          </div>
          <p className="text-xs text-muted-foreground">
            Можно выбрать скрытые от студентов .md-файлы — они откроются поверх задания в режиме только чтения (без копирования и скачивания).
          </p>
        </div>

        {selectedMaterials.length > 0 && (
          <ul className="grid gap-1.5">
            {selectedMaterials.map((material) => (
              <li
                key={`sel-${material.id}`}
                className="flex min-w-0 flex-wrap items-center gap-2 rounded-sm border border-primary/40 bg-primary/5 px-2.5 py-2 text-xs sm:flex-nowrap"
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate font-semibold text-foreground">{material.title}</span>
                    <Badge tone="info">{formatMaterialCategoryLabel(material.category)}</Badge>
                    {!material.published && <Badge tone="warning">Скрыт от студентов</Badge>}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {material.originalFilename} · {formatFileSize(material.fileSize)}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Открепить материал ${material.title}`}
                  onClick={() => handleDetachMaterial(material.id)}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-muted hover:text-danger"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px]">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="text"
              className="ui-input w-full pl-8 text-xs"
              aria-label="Поиск Markdown-материалов"
              placeholder="Найти .md материал..."
              value={materialSearch}
              onChange={(event) => setMaterialSearch(event.target.value)}
            />
          </div>
          <select
            className="ui-input text-xs"
            aria-label="Фильтр категорий материалов"
            value={materialCategoryFilter}
            onChange={(event) => setMaterialCategoryFilter(event.target.value)}
          >
            <option value="ALL">Все категории</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {formatMaterialCategoryLabel(cat)}
              </option>
            ))}
          </select>
        </div>

        <div className="max-h-44 overflow-y-auto rounded-sm border border-border bg-card">
          {isLoadingMaterials ? (
            <div className="px-3 py-3 text-xs text-muted-foreground">Загружаем список .md материалов...</div>
          ) : filteredCandidates.length === 0 ? (
            <div className="px-3 py-3 text-xs text-muted-foreground">
              {markdownMaterials.length === 0
                ? "Во вкладке «Материалы» пока нет .md файлов."
                : "Подходящих .md материалов для прикрепления нет."}
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {filteredCandidates.map((material) => (
                <li
                  key={material.id}
                  className="flex min-w-0 items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-medium text-foreground">{material.title}</span>
                      <Badge tone="info">{formatMaterialCategoryLabel(material.category)}</Badge>
                      {!material.published && <Badge tone="warning">Скрыт</Badge>}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {material.originalFilename} · {formatFileSize(material.fileSize)}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleAttachMaterial(material.id)}
                  >
                    Прикрепить
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </fieldset>
  );
};
