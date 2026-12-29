import { useEffect, useMemo, useState } from "react";
import { FolderOpen, Search } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { MaterialCard } from "@/features/materials/ui/MaterialCard";
import {
  MaterialPreviewModal,
  openMaterialPdfInNewTab,
} from "@/features/materials/ui/MaterialPreviewModal";
import { materialsApi } from "@/shared/api/services/materials";
import { cn } from "@/shared/lib/cn";
import {
  formatMaterialCategoryLabel,
  getAvailableMaterialCategories,
  type CourseMaterial,
  type MaterialCategory,
} from "@/shared/types/material";
import { Card } from "@/shared/ui/Card/Card";
import { ErrorState } from "@/shared/ui/ErrorState/ErrorState";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

type CategoryFilter = "ALL" | MaterialCategory;

export const ParticipantMaterialsPage = () => {
  const { push } = useToastStore();
  const [materials, setMaterials] = useState<CourseMaterial[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>("ALL");
  const [search, setSearch] = useState("");
  const [previewMaterial, setPreviewMaterial] = useState<CourseMaterial | null>(null);

  const loadMaterials = async (isActive?: () => boolean) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const items = await materialsApi.list();
      if (!isActive || isActive()) {
        setMaterials(items);
      }
    } catch (error) {
      if (!isActive || isActive()) {
        const message =
          error instanceof Error ? error.message : "Не удалось загрузить материалы";
        setLoadError(message);
        push({
          title: message,
          variant: "error",
        });
      }
    } finally {
      if (!isActive || isActive()) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    let active = true;
    void loadMaterials(() => active);
    return () => {
      active = false;
    };
  }, [push]);

  const categoryList = useMemo(() => getAvailableMaterialCategories(materials), [materials]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: materials.length,
    };
    for (const cat of categoryList) {
      counts[cat] = 0;
    }
    for (const item of materials) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
    return counts;
  }, [materials, categoryList]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((item) => {
      if (activeCategory !== "ALL" && item.category !== activeCategory) {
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
  }, [materials, activeCategory, search]);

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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Материалы курса"
        subtitle="Лекции, лабораторные, описание курса и дополнительные файлы"
      />

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={activeCategory === "ALL"}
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

          {categoryList.map((category) => (
            <button
              key={category}
              type="button"
              aria-pressed={activeCategory === category}
              onClick={() => setActiveCategory(category)}
              className={cn(
                "inline-flex min-h-[36px] items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors",
                activeCategory === category
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-surface text-foreground hover:bg-surface-hover",
              )}
            >
              <span>{formatMaterialCategoryLabel(category)}</span>
              <span className="opacity-80">({categoryCounts[category] ?? 0})</span>
            </button>
          ))}
        </div>

        <div className="relative max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Поиск по материалам"
            placeholder="Поиск по названию, описанию или имени файла..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </Card>

      {isLoading ? (
        <Loader label="Загружаем материалы..." />
      ) : loadError ? (
        <ErrorState
          title="Не удалось загрузить материалы"
          message={loadError}
          onRetry={() => void loadMaterials()}
          homeTo="/participant"
        />
      ) : filteredMaterials.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-2 py-12 text-center">
          <FolderOpen className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
          <div className="text-base font-semibold text-foreground">Материалы не найдены</div>
          <p className="max-w-md text-sm text-muted-foreground">
            {materials.length === 0
              ? "Преподаватель ещё не опубликовал материалы для вашего курса."
              : "Попробуйте изменить категорию или поисковый запрос."}
          </p>
        </Card>
      ) : (
        <div className="grid gap-3">
          {filteredMaterials.map((material) => (
            <MaterialCard
              key={material.id}
              material={material}
              onView={handleView}
              onDownload={handleDownload}
            />
          ))}
        </div>
      )}

      <MaterialPreviewModal
        material={previewMaterial}
        onClose={() => setPreviewMaterial(null)}
        onDownload={handleDownload}
      />
    </div>
  );
};
