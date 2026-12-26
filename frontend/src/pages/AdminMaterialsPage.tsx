import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, FolderOpen, Plus, Search, Trash2 } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { MaterialCard } from "@/features/materials/ui/MaterialCard";
import { MaterialFormModal } from "@/features/materials/ui/MaterialFormModal";
import {
  MaterialPreviewModal,
  openMaterialPdfInNewTab,
} from "@/features/materials/ui/MaterialPreviewModal";
import { groupsApi } from "@/shared/api/services/groups";
import { materialsApi } from "@/shared/api/services/materials";
import { streamsApi } from "@/shared/api/services/streams";
import { cn } from "@/shared/lib/cn";
import type { Group, Stream } from "@/shared/types/education";
import {
  MATERIAL_CATEGORY_LABELS,
  MATERIAL_CATEGORY_ORDER,
  type CourseMaterial,
  type MaterialCategory,
  type MaterialSavePayload,
  type MaterialVisibilityScope,
} from "@/shared/types/material";
import { BulkActionBar } from "@/shared/ui/BulkActionBar/BulkActionBar";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

type CategoryFilter = "ALL" | MaterialCategory;
type ScopeFilter = "ANY" | MaterialVisibilityScope;
type StatusFilter = "ALL" | "PUBLISHED" | "HIDDEN";

const selectClasses =
  "ui-input rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring";

export const AdminMaterialsPage = () => {
  const { push } = useToastStore();
  const [materials, setMaterials] = useState<CourseMaterial[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("ALL");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("ANY");
  const [streamFilter, setStreamFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [search, setSearch] = useState("");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<CourseMaterial | null>(null);
  const [previewMaterial, setPreviewMaterial] = useState<CourseMaterial | null>(null);
  const [deletingMaterial, setDeletingMaterial] = useState<CourseMaterial | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkConfirmAction, setBulkConfirmAction] = useState<"PUBLISH" | "UNPUBLISH" | "DELETE" | null>(null);
  const [isBulkMutating, setIsBulkMutating] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [materialItems, streamItems, groupItems] = await Promise.all([
        materialsApi.list(),
        streamsApi.getAll(),
        groupsApi.getAll(),
      ]);
      setMaterials(materialItems);
      setStreams(streamItems);
      setGroups(groupItems);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить материалы",
        variant: "error",
      });
    } finally {
      setIsLoading(false);
    }
  }, [push]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [activeCategory, scopeFilter, streamFilter, groupFilter, statusFilter, search]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryFilter, number> = {
      ALL: materials.length,
      COURSE_OVERVIEW: 0,
      LECTURE: 0,
      LAB: 0,
      OTHER: 0,
    };
    for (const item of materials) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [materials]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((item) => {
      if (activeCategory !== "ALL" && item.category !== activeCategory) {
        return false;
      }
      if (scopeFilter !== "ANY" && item.visibilityScope !== scopeFilter) {
        return false;
      }
      if (streamFilter && item.streamId !== streamFilter) {
        return false;
      }
      if (groupFilter && item.groupId !== groupFilter) {
        return false;
      }
      if (statusFilter === "PUBLISHED" && !item.published) {
        return false;
      }
      if (statusFilter === "HIDDEN" && item.published) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        item.title.toLowerCase().includes(q) ||
        (item.description ?? "").toLowerCase().includes(q) ||
        item.originalFilename.toLowerCase().includes(q)
      );
    });
  }, [materials, activeCategory, scopeFilter, streamFilter, groupFilter, statusFilter, search]);

  const handleOpenCreate = () => {
    setEditingMaterial(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (material: CourseMaterial) => {
    setEditingMaterial(material);
    setIsFormOpen(true);
  };

  const handleFormSubmit = async (payload: MaterialSavePayload) => {
    setIsSubmitting(true);
    try {
      if (editingMaterial) {
        const updated = await materialsApi.update(editingMaterial.id, payload);
        setMaterials((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        push({ title: "Материал обновлён", variant: "success" });
      } else {
        const created = await materialsApi.create(payload);
        setMaterials((prev) => [created, ...prev]);
        push({ title: "Материал загружен", variant: "success" });
      }
      setIsFormOpen(false);
      setEditingMaterial(null);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить материал",
        variant: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTogglePublish = async (material: CourseMaterial) => {
    setBusyId(material.id);
    try {
      const updated = await materialsApi.update(material.id, {
        title: material.title,
        description: material.description ?? "",
        category: material.category,
        visibilityScope: material.visibilityScope,
        streamId: material.streamId ?? undefined,
        groupId: material.groupId ?? undefined,
        published: !material.published,
      });
      setMaterials((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      push({
        title: updated.published ? "Материал опубликован" : "Материал скрыт от студентов",
        variant: "success",
      });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось изменить статус публикации",
        variant: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingMaterial) {
      return;
    }
    const targetId = deletingMaterial.id;
    setBusyId(targetId);
    try {
      await materialsApi.remove(targetId);
      setMaterials((prev) => prev.filter((item) => item.id !== targetId));
      setDeletingMaterial(null);
      push({ title: "Материал удалён", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить материал",
        variant: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleView = async (material: CourseMaterial) => {
    if (material.previewType === "PDF") {
      try {
        await openMaterialPdfInNewTab(material);
      } catch (error) {
        push({
          title: error instanceof Error ? error.message : "Не удалось открыть PDF",
          variant: "error",
        });
      }
      return;
    }
    setPreviewMaterial(material);
  };

  const handleDownload = async (material: CourseMaterial) => {
    try {
      await materialsApi.download(material);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось скачать материал",
        variant: "error",
      });
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allVisibleSelected =
    filteredMaterials.length > 0 && filteredMaterials.every((m) => selectedIds.has(m.id));

  const handleToggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredMaterials.forEach((m) => next.delete(m.id));
      } else {
        filteredMaterials.forEach((m) => next.add(m.id));
      }
      return next;
    });
  };

  const handleConfirmBulkAction = async () => {
    if (!bulkConfirmAction || selectedIds.size === 0 || isBulkMutating) {
      return;
    }
    setIsBulkMutating(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await materialsApi.bulkAction({ ids, action: bulkConfirmAction });
      const labels: Record<typeof bulkConfirmAction, string> = {
        PUBLISH: "Опубликовано",
        UNPUBLISH: "Скрыто",
        DELETE: "Удалено",
      };
      const base = `${labels[bulkConfirmAction]}: ${res.updatedCount}`;
      push({
        title: res.skippedCount > 0 ? `${base}, пропущено: ${res.skippedCount}` : base,
        variant: res.errors.length > 0 && res.updatedCount === 0 ? "error" : "success",
      });
      setBulkConfirmAction(null);
      setSelectedIds(new Set());
      await loadData();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось выполнить массовую операцию",
        variant: "error",
      });
    } finally {
      setIsBulkMutating(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Материалы курса"
        subtitle="Загрузка и управление учебными файлами для студентов"
        actions={
          <Button type="button" onClick={handleOpenCreate}>
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Добавить материал</span>
          </Button>
        }
      />

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory("ALL")}
            className={cn(
              "inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors",
              activeCategory === "ALL"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-surface text-foreground hover:bg-surface-hover",
            )}
          >
            <span>Все</span>
            <span className="opacity-80">({categoryCounts.ALL})</span>
          </button>

          {MATERIAL_CATEGORY_ORDER.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setActiveCategory(category)}
              className={cn(
                "inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors",
                activeCategory === category
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-surface text-foreground hover:bg-surface-hover",
              )}
            >
              <span>{MATERIAL_CATEGORY_LABELS[category]}</span>
              <span className="opacity-80">({categoryCounts[category]})</span>
            </button>
          ))}
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Поиск по материалам"
              placeholder="Поиск по названию или файлу..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          <select
            aria-label="Фильтр по уровню доступа"
            className={selectClasses}
            value={scopeFilter}
            onChange={(e) => {
              const next = e.target.value as ScopeFilter;
              setScopeFilter(next);
              if (next !== "STREAM") {
                setStreamFilter("");
              }
              if (next !== "GROUP") {
                setGroupFilter("");
              }
            }}
          >
            <option value="ANY">Доступ: любой</option>
            <option value="ALL">Все студенты</option>
            <option value="STREAM">Поток</option>
            <option value="GROUP">Группа</option>
          </select>

          {scopeFilter === "STREAM" ? (
            <select
              aria-label="Фильтр по потоку"
              className={selectClasses}
              value={streamFilter}
              onChange={(e) => setStreamFilter(e.target.value)}
            >
              <option value="">Все потоки</option>
              {streams.map((stream) => (
                <option key={stream.id} value={stream.id}>
                  {stream.name}
                </option>
              ))}
            </select>
          ) : scopeFilter === "GROUP" ? (
            <select
              aria-label="Фильтр по группе"
              className={selectClasses}
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
            >
              <option value="">Все группы</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          ) : (
            <select
              aria-label="Фильтр по статусу публикации"
              className={selectClasses}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="ALL">Статус: все</option>
              <option value="PUBLISHED">Только опубликованные</option>
              <option value="HIDDEN">Только скрытые</option>
            </select>
          )}

          {(scopeFilter === "STREAM" || scopeFilter === "GROUP") && (
            <select
              aria-label="Фильтр по статусу публикации"
              className={selectClasses}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="ALL">Статус: все</option>
              <option value="PUBLISHED">Только опубликованные</option>
              <option value="HIDDEN">Только скрытые</option>
            </select>
          )}
        </div>
      </Card>

      <BulkActionBar
        selectedCount={selectedIds.size}
        onClearSelection={() => setSelectedIds(new Set())}
      >
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={isBulkMutating}
          onClick={() => setBulkConfirmAction("PUBLISH")}
        >
          <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Опубликовать</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={isBulkMutating}
          onClick={() => setBulkConfirmAction("UNPUBLISH")}
        >
          <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Скрыть</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="danger"
          disabled={isBulkMutating}
          onClick={() => setBulkConfirmAction("DELETE")}
        >
          <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Удалить</span>
        </Button>
      </BulkActionBar>

      {isLoading ? (
        <Loader label="Загружаем материалы..." />
      ) : filteredMaterials.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-2 py-12 text-center">
          <FolderOpen className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
          <div className="text-base font-semibold text-foreground">Материалы не найдены</div>
          <p className="max-w-md text-sm text-muted-foreground">
            {materials.length === 0
              ? "Загрузите первый файл — например, описание курса, лекцию или методичку к лабораторной."
              : "Попробуйте сбросить фильтры или изменить поисковый запрос."}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-sm border border-border bg-muted px-3 py-1.5 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={handleToggleSelectAll}
              className="h-4 w-4 accent-primary"
            />
            <span>Выбрать все ({filteredMaterials.length})</span>
          </label>
          <div className="grid gap-3">
            {filteredMaterials.map((material) => (
              <MaterialCard
                key={material.id}
                material={material}
                isAdmin
                isBusy={busyId === material.id || isBulkMutating}
                selectable
                selected={selectedIds.has(material.id)}
                onToggleSelect={handleToggleSelect}
                onView={handleView}
                onDownload={handleDownload}
                onEdit={handleOpenEdit}
                onTogglePublish={handleTogglePublish}
                onDelete={setDeletingMaterial}
              />
            ))}
          </div>
        </div>
      )}

      <MaterialFormModal
        open={isFormOpen}
        editingMaterial={editingMaterial}
        streams={streams}
        groups={groups}
        isSubmitting={isSubmitting}
        onClose={() => {
          setIsFormOpen(false);
          setEditingMaterial(null);
        }}
        onSubmit={handleFormSubmit}
      />

      <MaterialPreviewModal
        material={previewMaterial}
        onClose={() => setPreviewMaterial(null)}
        onDownload={handleDownload}
      />

      <Modal
        open={Boolean(deletingMaterial)}
        title="Удалить материал?"
        onClose={() => setDeletingMaterial(null)}
      >
        {deletingMaterial && (
          <div className="space-y-4">
            <p className="text-sm text-foreground">
              Материал <span className="font-semibold">«{deletingMaterial.title}»</span> и файл{" "}
              <span className="font-medium">{deletingMaterial.originalFilename}</span> будут удалены
              без возможности восстановления.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setDeletingMaterial(null)}
                disabled={busyId === deletingMaterial.id}
              >
                Отмена
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={handleConfirmDelete}
                disabled={busyId === deletingMaterial.id}
              >
                {busyId === deletingMaterial.id ? "Удаляем..." : "Удалить"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmModal
        isOpen={bulkConfirmAction !== null}
        title={
          bulkConfirmAction === "PUBLISH"
            ? "Опубликовать выбранные материалы?"
            : bulkConfirmAction === "UNPUBLISH"
              ? "Скрыть выбранные материалы?"
              : "Удалить выбранные материалы?"
        }
        description={
          bulkConfirmAction === "DELETE"
            ? `Выбрано материалов: ${selectedIds.size}. Файлы будут удалены без возможности восстановления.`
            : bulkConfirmAction === "PUBLISH"
              ? `Выбрано материалов: ${selectedIds.size}. Они станут доступны студентам.`
              : `Выбрано материалов: ${selectedIds.size}. Они будут скрыты от студентов.`
        }
        confirmLabel={
          bulkConfirmAction === "PUBLISH"
            ? "Опубликовать"
            : bulkConfirmAction === "UNPUBLISH"
              ? "Скрыть"
              : "Удалить"
        }
        variant={
          bulkConfirmAction === "DELETE"
            ? "danger"
            : bulkConfirmAction === "UNPUBLISH"
              ? "warning"
              : "primary"
        }
        isLoading={isBulkMutating}
        onConfirm={handleConfirmBulkAction}
        onCancel={() => setBulkConfirmAction(null)}
      />
    </div>
  );
};
