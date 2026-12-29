import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  LayoutGrid,
  RefreshCw,
  SlidersHorizontal,
  Table as TableIcon,
  Upload,
} from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import {
  formatCommaDecimal,
  formatCompactDecimal,
  formatRangeDecimal,
  GradeBadge,
  GradebookMobileCards,
  resolveRowKtCount,
  resolveRowKtScore,
  resolveRowLabsCount,
  resolveRowLabSpec,
  resolveRowMaxKtScore,
  resolveRowMaxLabScore,
} from "@/features/gradebook/GradebookMobileCards";
import {
  computeGradebookRowPreview,
  parseGradebookNumber,
} from "@/features/gradebook/gradebookPreview";
import {
  gradebookApi,
  type GradebookRowDto,
  type LabCellDto,
} from "@/shared/api/services/gradebook";
import { DEFAULT_CTF_NORM, formatCtfNormRange } from "@/shared/api/services/gradingSettings";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { studentsApi } from "@/shared/api/services/students";
import { cn } from "@/shared/lib/cn";
import { compareStudentNames } from "@/shared/lib/sort";
import type { Group, Stream } from "@/shared/types/education";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

type ViewMode = "cards" | "table";

interface GradebookViewProps {
  editable?: boolean;
  hideToken?: boolean;
  hideScopeFilters?: boolean;
  title?: string;
  subtitle?: string;
}

interface RowDraft {
  pairNumber: string;
  labs: Record<number, string>;
  kts: Record<number, string>;
  token: string;
  examScore: string;
}

const getIsMobileViewport = (): boolean => {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia === "function") {
    return window.matchMedia("(max-width: 767px)").matches;
  }
  return window.innerWidth < 768;
};

const COMPACT_INPUT_CLASS =
  "w-[56px] min-h-[32px] rounded border border-border bg-surface px-1.5 py-1 text-center text-xs text-foreground tabular-nums transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring";

const TABLE_CELL_CLASS =
  "border-b border-r border-border px-2 py-2 text-center text-xs sm:text-[13px] whitespace-nowrap align-middle";

const resolveFinalGrade = (
  row: GradebookRowDto,
  draft?: RowDraft,
  editable?: boolean,
): number => {
  const cumulative = row.cumulativeGrade ?? row.grade;
  if (!editable || !draft || row.status === "disqualified") {
    return row.grade;
  }
  const trimmedExam = draft.examScore.trim();
  if (!trimmedExam) {
    return cumulative;
  }
  const parsedExam = Number(trimmedExam);
  if (Number.isInteger(parsedExam) && parsedExam >= 2 && parsedExam <= 5) {
    return Math.max(cumulative, parsedExam);
  }
  return cumulative;
};

export const GradebookView = ({
  editable = false,
  hideToken,
  hideScopeFilters,
  title = "Электронная ведомость (Рейтинг)",
  subtitle,
}: GradebookViewProps) => {
  const { push } = useToastStore();
  const currentUser = useAuthStore((s) => s.currentUser);
  const showToken = !(hideToken ?? !editable);
  const showScopeFilters = !(hideScopeFilters ?? !editable);

  const [rows, setRows] = useState<GradebookRowDto[]>([]);
  const [currentStudentId, setCurrentStudentId] = useState<string | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [selectedStreamId, setSelectedStreamId] = useState<string>("");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filtersError, setFiltersError] = useState<string | null>(null);
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);
  const [isSavingAll, setIsSavingAll] = useState<boolean>(false);

  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    getIsMobileViewport() ? "cards" : "table",
  );
  const userToggledViewRef = useRef(false);

  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [dirtyRows, setDirtyRows] = useState<Record<string, boolean>>({});
  const [pendingDiscardAction, setPendingDiscardAction] = useState<(() => void) | null>(null);

  const dirtyStudentIds = useMemo(
    () =>
      Object.entries(dirtyRows)
        .filter(([, dirty]) => Boolean(dirty))
        .map(([id]) => id),
    [dirtyRows],
  );
  const hasDirtyRows = dirtyStudentIds.length > 0;

  // Mobile/detail modal target student
  const [detailStudentId, setDetailStudentId] = useState<string | null>(null);

  // Detailed Lab Calculator Modal state
  const [labModal, setLabModal] = useState<{
    open: boolean;
    studentId: string;
    studentName: string;
    labNumber: number;
    maxRawScore: number;
    maxDefenseScore: number;
    rawScore: string;
    defenseScore: string;
    penaltyCoefficient: string;
  } | null>(null);
  const [isSavingLabDetail, setIsSavingLabDetail] = useState(false);

  // Import Modal state
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importGroupId, setImportGroupId] = useState<string>("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mql: MediaQueryList | null = null;
    const handleMediaChange = (event: MediaQueryListEvent) => {
      if (!userToggledViewRef.current) {
        setViewMode(event.matches ? "cards" : "table");
      }
    };

    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      mql = window.matchMedia("(max-width: 767px)");
      if (typeof mql.addEventListener === "function") {
        mql.addEventListener("change", handleMediaChange);
      }
    }

    return () => {
      if (mql && typeof mql.removeEventListener === "function") {
        mql.removeEventListener("change", handleMediaChange);
      }
    };
  }, []);

  useEffect(() => {
    void loadFilters();
  }, []);

  useEffect(() => {
    void loadGradebook();
  }, [selectedGroupId, selectedStreamId]);

  useEffect(() => {
    if (!editable || !hasDirtyRows) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [editable, hasDirtyRows]);

  const loadFilters = async () => {
    if (!showScopeFilters) {
      return;
    }
    setFiltersError(null);
    try {
      const [gList, sList] = await Promise.all([
        groupsApi.getAll(),
        streamsApi.getAll(),
      ]);
      setGroups(gList);
      setStreams(sList);
      if (gList.length > 0 && !importGroupId) {
        setImportGroupId(gList[0].id);
      }
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Не удалось загрузить фильтры потоков и групп";
      setFiltersError(message);
    }
  };

  const selectedGroup = selectedGroupId
    ? groups.find((g) => g.id === selectedGroupId)
    : undefined;
  const selectedGroupNorm = selectedGroup?.ctfNorm;
  const scopedFallbackNorms = selectedGroupId
    ? [selectedGroupNorm]
    : (selectedStreamId
        ? groups.filter((g) => g.streamId === selectedStreamId).map((g) => g.ctfNorm)
        : groups.map((g) => g.ctfNorm));
  const headerNormInfo = formatCtfNormRange(
    selectedGroupId
      ? [selectedGroupNorm ?? rows[0]?.ctfNorm]
      : (rows.length > 0 ? rows.map((r) => r.ctfNorm) : scopedFallbackNorms),
  );
  const headerCtfNorm = headerNormInfo.singleNorm ?? DEFAULT_CTF_NORM;
  const headerCtfNormFormula =
    headerNormInfo.singleNorm != null ? headerNormInfo.label : `N_CTF (${headerNormInfo.label})`;

  const visibleLabsCount = useMemo(() => {
    if (rows.length > 0) {
      return Math.max(...rows.map(resolveRowLabsCount));
    }
    if (selectedGroup?.labsCount && selectedGroup.labsCount > 0) {
      return selectedGroup.labsCount;
    }
    return 8;
  }, [rows, selectedGroup]);

  const visibleKtsCount = useMemo(() => {
    if (rows.length > 0) {
      return Math.max(...rows.map(resolveRowKtCount));
    }
    if (selectedGroup?.ktCount && selectedGroup.ktCount > 0) {
      return selectedGroup.ktCount;
    }
    return 4;
  }, [rows, selectedGroup]);

  const labNumbers = useMemo(
    () => Array.from({ length: visibleLabsCount }, (_, i) => i + 1),
    [visibleLabsCount],
  );
  const ktNumbers = useMemo(
    () => Array.from({ length: visibleKtsCount }, (_, i) => i + 1),
    [visibleKtsCount],
  );

  const hasMixedCurriculum = useMemo(() => {
    if (rows.length <= 1) return false;
    return (
      new Set(rows.map(resolveRowLabsCount)).size > 1 ||
      new Set(rows.map(resolveRowKtCount)).size > 1 ||
      new Set(rows.map(resolveRowMaxLabScore)).size > 1
    );
  }, [rows]);

  const resolvedSubtitle = useMemo(() => {
    if (subtitle) return subtitle;
    const prefix = showToken
      ? "Сводная ведомость успеваемости"
      : "Сводная ведомость успеваемости вашей группы";
    const tail = `Итог баллов, CTF${showToken ? ", Токен" : ""}, Успеваемость S%, Оценка, Экзамен и Итоговая оценка`;

    if (rows.length === 0) {
      if (selectedGroup) {
        const gLabs = selectedGroup.labsCount && selectedGroup.labsCount > 0 ? selectedGroup.labsCount : 8;
        const gKts = selectedGroup.ktCount && selectedGroup.ktCount > 0 ? selectedGroup.ktCount : 4;
        const labRange = gLabs === 1 ? "ЛР 1" : `ЛР 1–${gLabs}`;
        const ktRange = gKts === 1 ? "КТ 1" : `КТ 1–${gKts}`;
        const maxPart =
          selectedGroup.maxLabScore && selectedGroup.maxLabScore > 0
            ? ` (макс. ${formatCompactDecimal(selectedGroup.maxLabScore)})`
            : "";
        return `${prefix}: ${labRange}${maxPart}, ${ktRange}, ${tail}`;
      }
      return `${prefix} по учебному плану: ЛР, КТ, ${tail}`;
    }

    const labCounts = rows.map(resolveRowLabsCount);
    const minLabs = Math.min(...labCounts);
    const maxLabs = Math.max(...labCounts);
    const labMaxScores = rows.map(resolveRowMaxLabScore);
    const minLabMax = Math.min(...labMaxScores);
    const maxLabMax = Math.max(...labMaxScores);
    const ktCounts = rows.map(resolveRowKtCount);
    const minKts = Math.min(...ktCounts);
    const maxKts = Math.max(...ktCounts);

    const labMaxLabel =
      Math.abs(maxLabMax - minLabMax) < 0.005
        ? `макс. ${formatCompactDecimal(minLabMax)}`
        : `макс. ${formatCompactDecimal(minLabMax)}–${formatCompactDecimal(maxLabMax)}`;
    const labLabel =
      minLabs === maxLabs
        ? `${minLabs === 1 ? "ЛР 1" : `ЛР 1–${minLabs}`} (${labMaxLabel})`
        : `ЛР по плану группы (${minLabs}–${maxLabs}, ${labMaxLabel})`;
    const ktLabel =
      minKts === maxKts
        ? minKts === 1
          ? "КТ 1"
          : `КТ 1–${minKts}`
        : `КТ (${minKts}–${maxKts})`;

    return `${prefix}: ${labLabel}, ${ktLabel}, ${tail}`;
  }, [rows, selectedGroup, showToken, subtitle]);

  const buildRowDraft = (r: GradebookRowDto): RowDraft => {
    const rowLabsCount = resolveRowLabsCount(r);
    const labMap: Record<number, string> = {};
    for (let i = 1; i <= rowLabsCount; i++) {
      const cell: LabCellDto | undefined = r.labs?.[i];
      labMap[i] = cell ? String(cell.score) : "0";
    }
    const rowKtCount = resolveRowKtCount(r);
    const ktMap: Record<number, string> = {};
    for (let slot = 1; slot <= rowKtCount; slot++) {
      ktMap[slot] = String(resolveRowKtScore(r, slot));
    }
    return {
      pairNumber: r.pairNumber != null ? String(r.pairNumber) : "",
      labs: labMap,
      kts: ktMap,
      token: r.token ?? "",
      examScore: r.examScore != null ? String(r.examScore) : "",
    };
  };

  const initDrafts = (loadedRows: GradebookRowDto[]) => {
    const nextDrafts: Record<string, RowDraft> = {};
    for (const r of loadedRows) {
      nextDrafts[r.studentId] = buildRowDraft(r);
    }
    setDrafts(nextDrafts);
    setDirtyRows({});
  };

  const loadGradebook = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [data, myRow] = await Promise.all([
        gradebookApi.getGradebook(
          selectedGroupId || undefined,
          selectedStreamId || undefined,
        ),
        !editable
          ? Promise.resolve(gradebookApi.getMyGradebookRow()).catch(() => null)
          : Promise.resolve(null),
      ]);
      setRows(data);
      setCurrentStudentId(myRow?.studentId ?? null);
      initDrafts(data);
    } catch (error) {
      const message =
        error instanceof Error && error.message ? error.message : "Ошибка загрузки ведомости";
      setLoadError(message);
      push({
        title: message,
        variant: "error",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const runOrConfirmDiscard = (action: () => void) => {
    if (editable && hasDirtyRows) {
      setPendingDiscardAction(() => action);
      return;
    }
    action();
  };

  const updateDraftField = (studentId: string, updater: (prev: RowDraft) => RowDraft) => {
    setDrafts((curr) => {
      const existing = curr[studentId];
      if (!existing) return curr;
      return {
        ...curr,
        [studentId]: updater(existing),
      };
    });
    setDirtyRows((curr) => ({ ...curr, [studentId]: true }));
  };

  const parseNum = parseGradebookNumber;

  const parsePenaltyCoefficient = (str: string): number => {
    const trimmed = str.trim();
    if (!trimmed) return 1.0;
    const parsed = Number(trimmed.replace(",", "."));
    if (!Number.isFinite(parsed)) return 1.0;
    return Math.max(0, Math.min(1, parsed));
  };

  const validateRowDraft = (
    row: GradebookRowDto,
    d: RowDraft,
  ): { error: string } | { examScorePayload: number | null; clearExamScore: boolean } => {
    if (d.token.trim().length > 64) {
      return { error: "Токен не должен превышать 64 символа" };
    }

    const rowKtCount = resolveRowKtCount(row);
    for (let ktNum = 1; ktNum <= rowKtCount; ktNum++) {
      const maxAllowed = Math.max(100, resolveRowMaxKtScore(row, ktNum));
      const rawVal = (d.kts[ktNum] ?? "0").trim().replace(",", ".");
      const parsedKt = rawVal === "" ? 0 : Number(rawVal);
      if (!Number.isFinite(parsedKt) || parsedKt < 0 || parsedKt > maxAllowed) {
        return {
          error: `Балл за КТ ${ktNum} должен быть в диапазоне от 0 до ${formatCompactDecimal(maxAllowed)}`,
        };
      }
    }

    const trimmedExam = d.examScore.trim();
    const clearExamScore = trimmedExam === "";
    let examScorePayload: number | null = null;
    if (!clearExamScore) {
      const parsedExam = Number(trimmedExam);
      if (!Number.isInteger(parsedExam) || parsedExam < 2 || parsedExam > 5) {
        return { error: "Оценка за экзамен должна быть целым числом от 2 до 5" };
      }
      examScorePayload = parsedExam;
    }

    return { examScorePayload, clearExamScore };
  };

  const saveSingleRowInternal = async (
    studentId: string,
    options?: { silentSuccess?: boolean; silentError?: boolean },
  ): Promise<{ ok: true } | { ok: false; error: string }> => {
    const row = rows.find((r) => r.studentId === studentId);
    const d = drafts[studentId];
    if (!row || !d) return { ok: false, error: "Черновик строки не найден" };

    const validation = validateRowDraft(row, d);
    if ("error" in validation) {
      if (!options?.silentError) {
        push({ title: validation.error, variant: "error" });
      }
      return { ok: false, error: validation.error };
    }

    try {
      const rowLabsCount = resolveRowLabsCount(row);
      const labScores: Record<number, number> = {};
      for (let i = 1; i <= rowLabsCount; i++) {
        labScores[i] = parseNum(d.labs[i] ?? "0");
      }
      const rowKtCount = resolveRowKtCount(row);
      const ktScores: Record<number, number> = {};
      for (let slot = 1; slot <= rowKtCount; slot++) {
        ktScores[slot] = parseNum(d.kts[slot] ?? "0");
      }
      const pairInt = d.pairNumber.trim() ? parseInt(d.pairNumber.trim(), 10) : null;

      const updated = await gradebookApi.updateStudentRow(studentId, {
        pairNumber: pairInt && pairInt > 0 ? pairInt : 0,
        labScores,
        ktScores,
        ...(rowKtCount >= 1 ? { kt1: ktScores[1] } : {}),
        ...(rowKtCount >= 2 ? { kt2: ktScores[2] } : {}),
        ...(rowKtCount >= 3 ? { kt3: ktScores[3] } : {}),
        ...(rowKtCount >= 4 ? { kt4: ktScores[4] } : {}),
        token: d.token,
        examScore: validation.examScorePayload,
        clearExamScore: validation.clearExamScore,
      });

      setRows((curr) =>
        curr.map((r) => (r.studentId === studentId ? { ...updated, rowNumber: r.rowNumber } : r)),
      );
      setDrafts((curr) => ({
        ...curr,
        [studentId]: buildRowDraft(updated),
      }));
      setDirtyRows((curr) => ({ ...curr, [studentId]: false }));
      if (!options?.silentSuccess) {
        push({
          title: `Строка ведомости сохранена (${updated.fullName})`,
          variant: "success",
        });
      }
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Ошибка сохранения";
      if (!options?.silentError) {
        push({ title: message, variant: "error" });
      }
      return { ok: false, error: message };
    }
  };

  const handleSaveRow = async (studentId: string): Promise<boolean> => {
    setSavingStudentId(studentId);
    try {
      const result = await saveSingleRowInternal(studentId);
      return result.ok;
    } finally {
      setSavingStudentId(null);
    }
  };

  const handleSaveAllDirty = async () => {
    if (dirtyStudentIds.length === 0 || isSavingAll) return;
    setIsSavingAll(true);
    let savedCount = 0;
    const errors: string[] = [];
    try {
      for (const id of dirtyStudentIds) {
        const res = await saveSingleRowInternal(id, { silentSuccess: true, silentError: true });
        if (res.ok) {
          savedCount += 1;
        } else {
          const studentName = rows.find((r) => r.studentId === id)?.fullName ?? id;
          errors.push(`${studentName}: ${res.error}`);
        }
      }
      if (errors.length === 0) {
        push({ title: `Сохранено строк: ${savedCount}`, variant: "success" });
      } else {
        push({
          title: `Сохранено: ${savedCount}, с ошибками: ${errors.length}. ${errors[0]}`,
          variant: "error",
        });
      }
    } finally {
      setIsSavingAll(false);
    }
  };

  const openLabDetailModal = (row: GradebookRowDto, labNumber: number) => {
    const cell = row.labs?.[labNumber];
    const spec = resolveRowLabSpec(row, labNumber);
    setLabModal({
      open: true,
      studentId: row.studentId,
      studentName: row.fullName,
      labNumber,
      maxRawScore: spec.raw,
      maxDefenseScore: spec.defense,
      rawScore: String(cell?.rawScore ?? spec.raw),
      defenseScore: String(cell?.defenseScore ?? spec.defense),
      penaltyCoefficient: String(cell?.penaltyCoefficient ?? 1.0),
    });
  };

  const handleSaveLabDetail = async () => {
    if (!labModal) return;
    setIsSavingLabDetail(true);
    try {
      const updated = await gradebookApi.updateLabDetail({
        studentId: labModal.studentId,
        labNumber: labModal.labNumber,
        rawScore: parseNum(labModal.rawScore),
        defenseScore: parseNum(labModal.defenseScore),
        penaltyCoefficient: parsePenaltyCoefficient(labModal.penaltyCoefficient),
      });
      setRows((curr) =>
        curr.map((r) =>
          r.studentId === labModal.studentId ? { ...updated, rowNumber: r.rowNumber } : r,
        ),
      );
      setDrafts((curr) => {
        const existing = curr[labModal.studentId];
        if (!existing) return curr;
        return {
          ...curr,
          [labModal.studentId]: {
            ...existing,
            labs: {
              ...existing.labs,
              [labModal.labNumber]: String(updated.labs?.[labModal.labNumber]?.score ?? 0),
            },
          },
        };
      });
      setLabModal(null);
      push({
        title: `ЛР ${labModal.labNumber} рассчитана: ${formatCommaDecimal(updated.labs?.[labModal.labNumber]?.score)} б.`,
        variant: "success",
      });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Ошибка расчёта ЛР",
        variant: "error",
      });
    } finally {
      setIsSavingLabDetail(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      await gradebookApi.exportCsv(
        selectedGroupId || undefined,
        selectedStreamId || undefined,
      );
      push({ title: "Ведомость выгружена в CSV", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Ошибка экспорта CSV",
        variant: "error",
      });
    }
  };

  const handleExportXlsx = async () => {
    try {
      await gradebookApi.exportXlsx(
        selectedGroupId || undefined,
        selectedStreamId || undefined,
      );
      push({ title: "Ведомость выгружена в XLSX (Excel)", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Ошибка экспорта XLSX",
        variant: "error",
      });
    }
  };

  const handleImportSubmit = async () => {
    if (!importFile) {
      push({ title: "Выберите файл .xlsx или .csv", variant: "error" });
      return;
    }
    setIsImporting(true);
    try {
      const targetGroup = importGroupId || selectedGroupId || undefined;
      const res = await studentsApi.importStudents(importFile, targetGroup);
      push({
        title: `Импорт завершён: новых ${res.importedCount}, обновлено ${res.updatedCount}, ЛР: ${res.labsImported}, КТ: ${res.ktImported}`,
        variant: "success",
      });
      setIsImportModalOpen(false);
      setImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      await loadGradebook();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Ошибка импорта",
        variant: "error",
      });
    } finally {
      setIsImporting(false);
    }
  };

  const filteredGroups = useMemo(() => {
    if (!selectedStreamId) return groups;
    return groups.filter((g) => g.streamId === selectedStreamId);
  }, [groups, selectedStreamId]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = !q
      ? rows
      : rows.filter(
          (r) =>
            r.fullName.toLowerCase().includes(q) ||
            (r.groupName && r.groupName.toLowerCase().includes(q)) ||
            (showToken && r.token && r.token.toLowerCase().includes(q)),
        );

    return [...filtered].sort(
      (a, b) =>
        compareStudentNames(a.fullName, b.fullName) ||
        a.studentId.localeCompare(b.studentId),
    );
  }, [rows, searchQuery, showToken]);

  const detailRow = useMemo(
    () => rows.find((r) => r.studentId === detailStudentId) ?? null,
    [rows, detailStudentId],
  );
  const detailDraft = detailRow ? drafts[detailRow.studentId] : undefined;

  const resetAllFilters = () => {
    const clearFilters = () => {
      setSearchQuery("");
      setSelectedGroupId("");
      setSelectedStreamId("");
    };
    if (selectedGroupId || selectedStreamId) {
      runOrConfirmDiscard(clearFilters);
      return;
    }
    clearFilters();
  };

  const switchViewMode = (nextView: ViewMode) => {
    userToggledViewRef.current = true;
    setViewMode(nextView);
  };

  const isCurrentStudentRow = (row: GradebookRowDto): boolean => {
    if (editable) return false;
    if (currentStudentId) {
      return row.studentId === currentStudentId;
    }
    const normalize = (value?: string | null) =>
      (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    const userFullName = normalize(currentUser?.fullName);
    if (!userFullName) return false;
    return normalize(row.fullName) === userFullName;
  };

  const hasActiveFilters = Boolean(searchQuery.trim() || selectedGroupId || selectedStreamId);

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title={title}
        subtitle={resolvedSubtitle}
        actions={
          editable ? (
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
              <Button
                variant="secondary"
                className="w-full sm:w-auto"
                onClick={() => {
                  if (selectedGroupId) setImportGroupId(selectedGroupId);
                  setIsImportModalOpen(true);
                }}
              >
                <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Импорт (.xlsx / .csv)</span>
              </Button>
              <Button
                variant="secondary"
                className="w-full sm:w-auto"
                onClick={() => void handleExportCsv()}
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Экспорт CSV</span>
              </Button>
              <Button className="w-full sm:w-auto" onClick={() => void handleExportXlsx()}>
                <FileSpreadsheet className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Экспорт Excel (.xlsx)</span>
              </Button>
            </div>
          ) : !showScopeFilters && rows[0]?.groupName ? (
            <Badge tone="info">Группа: {rows[0].groupName}</Badge>
          ) : undefined
        }
      />

      <Card className="space-y-4">
        {filtersError && (
          <div
            role="alert"
            className="flex flex-col items-start gap-2 rounded-sm border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-center gap-2 text-foreground">
              <AlertTriangle className="h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
              <span>{filtersError}</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => void loadFilters()}
            >
              Повторить
            </Button>
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
          {showScopeFilters && streams.length > 0 && (
            <label className="ui-field min-w-0 lg:min-w-[190px]">
              <span className="ui-field__label">Поток</span>
              <select
                className="ui-input"
                disabled={isSavingAll}
                value={selectedStreamId}
                onChange={(e) => {
                  const nextStreamId = e.target.value;
                  runOrConfirmDiscard(() => {
                    setSelectedStreamId(nextStreamId);
                    setSelectedGroupId("");
                  });
                }}
              >
                <option value="">Все потоки</option>
                {streams.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {showScopeFilters && groups.length > 0 && (
            <label className="ui-field min-w-0 lg:min-w-[200px]">
              <span className="ui-field__label">Учебная группа</span>
              <select
                className="ui-input"
                disabled={isSavingAll}
                value={selectedGroupId}
                onChange={(e) => {
                  const nextGroupId = e.target.value;
                  runOrConfirmDiscard(() => setSelectedGroupId(nextGroupId));
                }}
              >
                <option value="">Все группы</option>
                {filteredGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="min-w-0 sm:col-span-2 lg:flex-1 lg:min-w-[240px]">
            <Input
              label={showToken ? "Поиск по ФИО, группе или токену" : "Поиск по ФИО"}
              placeholder="Например: Абитов Дамир Рамилевич..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-1">
            {searchQuery.trim() && (
              <Button
                variant="secondary"
                className="w-full sm:w-auto"
                onClick={() => setSearchQuery("")}
              >
                Сбросить поиск
              </Button>
            )}
            <Button
              variant="ghost"
              className="w-full sm:w-auto"
              disabled={isSavingAll}
              onClick={() => runOrConfirmDiscard(() => void loadGradebook())}
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Обновить</span>
            </Button>

            <div
              className="inline-grid w-full grid-cols-2 gap-1 rounded-sm border border-border bg-muted p-1 sm:w-auto"
              role="group"
              aria-label="Режим просмотра ведомости"
            >
              <button
                type="button"
                aria-pressed={viewMode === "cards"}
                onClick={() => switchViewMode("cards")}
                className={cn(
                  "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-sm px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-[34px]",
                  viewMode === "cards"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Карточки</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "table"}
                onClick={() => switchViewMode("table")}
                className={cn(
                  "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-sm px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-[34px]",
                  viewMode === "table"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <TableIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Таблица</span>
              </button>
            </div>
          </div>
        </div>
      </Card>

      {editable && hasDirtyRows && (
        <div
          role="status"
          className="flex flex-col items-start justify-between gap-3 rounded-md border border-primary/30 bg-primary/10 px-4 py-3 sm:flex-row sm:items-center"
        >
          <p className="m-0 text-sm font-medium text-foreground">
            Есть несохранённые изменения:{" "}
            <strong className="tabular-nums">{dirtyStudentIds.length}</strong>{" "}
            {dirtyStudentIds.length === 1 ? "строка" : dirtyStudentIds.length < 5 ? "строки" : "строк"}.
            Пересчитанные показатели помечены звёздочкой (*).
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={isSavingAll}
              onClick={() => runOrConfirmDiscard(() => initDrafts(rows))}
            >
              Отменить правки
            </Button>
            <Button
              type="button"
              disabled={isSavingAll || savingStudentId !== null}
              onClick={() => void handleSaveAllDirty()}
            >
              {isSavingAll
                ? "Сохранение..."
                : `Сохранить все изменения (${dirtyStudentIds.length})`}
            </Button>
          </div>
        </div>
      )}

      {isLoading ? (
        <Loader label="Загружаем ведомость..." />
      ) : loadError ? (
        <Card>
          <div
            role="alert"
            className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
              <div className="space-y-1">
                <p className="m-0 text-sm font-semibold text-foreground">
                  Не удалось загрузить ведомость
                </p>
                <p className="m-0 text-sm text-muted-foreground">{loadError}</p>
              </div>
            </div>
            <Button type="button" variant="secondary" onClick={() => void loadGradebook()}>
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Повторить</span>
            </Button>
          </div>
        </Card>
      ) : viewMode === "cards" ? (
        <GradebookMobileCards
          rows={filteredRows}
          editable={editable}
          showToken={showToken}
          showCurriculumMeta={hasMixedCurriculum}
          isCurrentStudent={isCurrentStudentRow}
          dirtyRows={dirtyRows}
          hasActiveFilters={hasActiveFilters}
          hasGroupOrStreamFilter={Boolean(selectedGroupId || selectedStreamId)}
          onResetFilters={resetAllFilters}
          onOpenDetail={(row) => setDetailStudentId(row.studentId)}
        />
      ) : (
        <Card className="p-0 sm:p-0 overflow-hidden">
          <div className="min-w-0 max-w-full overflow-x-auto">
            <table className="w-full min-w-[1450px] border-collapse bg-surface text-foreground">
              <thead>
                <tr className="border-b-2 border-border bg-muted text-foreground">
                  <th className={TABLE_CELL_CLASS}>№ п/п</th>
                  <th className={TABLE_CELL_CLASS}>Пара</th>
                  <th
                    className={cn(
                      TABLE_CELL_CLASS,
                      "sticky left-0 z-20 min-w-[220px] bg-muted text-left font-semibold shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] dark:shadow-[2px_0_8px_-2px_rgba(0,0,0,0.35)]",
                    )}
                  >
                    ФИО студента
                  </th>
                  {labNumbers.map((labNum) => {
                    const specs = rows
                      .filter((r) => labNum <= resolveRowLabsCount(r))
                      .map((r) => resolveRowLabSpec(r, labNum));
                    let titleText = "Лабораторная работа";
                    if (specs.length > 0) {
                      const totals = specs.map((s) => s.total);
                      const minTotal = Math.min(...totals);
                      const maxTotal = Math.max(...totals);
                      if (Math.abs(maxTotal - minTotal) < 0.005) {
                        const s = specs[0];
                        titleText = `Макс: ${formatCompactDecimal(s.total)} б. (выполнение ${formatCompactDecimal(s.raw)} + защита ${formatCompactDecimal(s.defense)})`;
                      } else {
                        titleText = `Макс: ${formatCompactDecimal(minTotal)}–${formatCompactDecimal(maxTotal)} б. (зависит от группы)`;
                      }
                    }
                    return (
                      <th key={labNum} className={TABLE_CELL_CLASS} title={titleText}>
                        ЛР {labNum}
                      </th>
                    );
                  })}
                  <th className={cn(TABLE_CELL_CLASS, "bg-blue-500/[0.12] font-bold")}>
                    Общее ЛР
                  </th>
                  {ktNumbers.map((ktNum) => {
                    const maxVals = rows
                      .filter((r) => ktNum <= resolveRowKtCount(r))
                      .map((r) => resolveRowMaxKtScore(r, ktNum));
                    let titleText = "Контрольная точка";
                    if (maxVals.length > 0) {
                      titleText = `Макс: ${formatRangeDecimal(maxVals)} б.`;
                    }
                    return (
                      <th key={ktNum} className={TABLE_CELL_CLASS} title={titleText}>
                        КТ {ktNum}
                      </th>
                    );
                  })}
                  <th className={cn(TABLE_CELL_CLASS, "bg-purple-500/[0.12] font-bold")}>
                    Общее КТ
                  </th>
                  <th
                    className={cn(TABLE_CELL_CLASS, "bg-amber-500/[0.14] font-bold")}
                    title={
                      rows.length > 0
                        ? `Общее ЛР + Общее КТ (макс. ${formatRangeDecimal(
                            rows.map(
                              (r) =>
                                r.maxTotalPoints ??
                                resolveRowMaxLabScore(r) + (r.maxTotalKt ?? 100),
                            ),
                          )})`
                        : "Общее ЛР + Общее КТ"
                    }
                  >
                    Итог баллов
                  </th>
                  <th
                    className={TABLE_CELL_CLASS}
                    title={`Коэффициент CTF = min(B_CTF / ${headerCtfNormFormula}, 1,00)`}
                  >
                    CTF
                  </th>
                  {showToken && <th className={TABLE_CELL_CLASS}>Токен</th>}
                  <th
                    className={cn(TABLE_CELL_CLASS, "bg-emerald-500/[0.12] font-bold")}
                    title="S = 0.50*L + 0.25*K + 0.25*C"
                  >
                    Успеваемость
                  </th>
                  <th
                    className={cn(TABLE_CELL_CLASS, "font-bold")}
                    title="Оценка по накопительной системе (без учёта экзамена)"
                  >
                    Оценка
                  </th>
                  <th
                    className={TABLE_CELL_CLASS}
                    title="Оценка за экзамен (2–5)"
                  >
                    Экзамен
                  </th>
                  <th
                    className={cn(TABLE_CELL_CLASS, "font-bold")}
                    title="Итоговая оценка: максимум из накопительной оценки и оценки за экзамен"
                  >
                    Итоговая оценка
                  </th>
                  {editable && <th className={cn(TABLE_CELL_CLASS, "border-r-0")}>Действия</th>}
                </tr>
              </thead>

              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11 + visibleLabsCount + visibleKtsCount + (showToken ? 1 : 0) + (editable ? 1 : 0)}
                      className="px-4 py-8 text-center text-sm text-muted-foreground"
                    >
                      {hasActiveFilters ? (
                        <div className="inline-flex flex-col items-center gap-3">
                          <span>
                            {editable
                              ? "По вашему запросу совпадений не найдено. Измените строку поиска или очистите фильтры."
                              : "По вашему запросу совпадений не найдено. Измените строку поиска."}
                          </span>
                          <Button variant="secondary" onClick={resetAllFilters}>
                            {editable ? "Очистить поиск и фильтры" : "Очистить поиск"}
                          </Button>
                        </div>
                      ) : editable ? (
                        "Нет студентов для отображения. Импортируйте список студентов или выберите другую группу."
                      ) : (
                        "В ведомости пока нет записей для отображения. Нажмите «Обновить», чтобы перезагрузить данные."
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((row, idx) => {
                    const draft = drafts[row.studentId];
                    const isDirty = Boolean(dirtyRows[row.studentId]);
                    const rowLabsCount = resolveRowLabsCount(row);
                    const rowKtCount = resolveRowKtCount(row);
                    const hasScoreEdits = (() => {
                      if (!editable || !isDirty || !draft) return false;
                      for (let i = 1; i <= rowLabsCount; i++) {
                        const serverScore = row.labs?.[i] ? String(row.labs[i].score) : "0";
                        if ((draft.labs[i] ?? "0") !== serverScore) return true;
                      }
                      for (let slot = 1; slot <= rowKtCount; slot++) {
                        const serverKt = String(resolveRowKtScore(row, slot));
                        if ((draft.kts[slot] ?? "0") !== serverKt) return true;
                      }
                      return false;
                    })();
                    const preview =
                      hasScoreEdits && draft
                        ? computeGradebookRowPreview(row, {
                            labs: draft.labs,
                            kt1: draft.kts[1] ?? "0",
                            kt2: draft.kts[2] ?? "0",
                            kt3: draft.kts[3] ?? "0",
                            kt4: draft.kts[4] ?? "0",
                            kts: draft.kts,
                            examScore: draft.examScore,
                          })
                        : null;
                    const isCurrentStudent = isCurrentStudentRow(row);
                    const rowBgClass = isCurrentStudent
                      ? "[background-color:color-mix(in_srgb,var(--primary)_12%,var(--bg-elevated))] dark:[background-color:color-mix(in_srgb,var(--primary)_18%,var(--bg-elevated))]"
                      : isDirty
                        ? "[background-color:color-mix(in_srgb,var(--primary)_6%,var(--bg-elevated))]"
                        : idx % 2 === 0
                          ? "bg-surface"
                          : "bg-muted";
                    return (
                      <tr
                        key={row.studentId}
                        data-current-student={isCurrentStudent ? "true" : undefined}
                        className={cn(
                          "group transition-colors",
                          isCurrentStudent
                            ? "hover:[background-color:color-mix(in_srgb,var(--primary)_16%,var(--bg-elevated))] dark:hover:[background-color:color-mix(in_srgb,var(--primary)_22%,var(--bg-elevated))]"
                            : "hover:bg-surface-hover",
                          rowBgClass,
                        )}
                      >
                        <td className={cn(TABLE_CELL_CLASS, "tabular-nums")}>{row.rowNumber}</td>

                        <td className={cn(TABLE_CELL_CLASS, "tabular-nums")}>
                          {editable && draft ? (
                            <input
                              type="number"
                              min={1}
                              max={30}
                              className={cn(COMPACT_INPUT_CLASS, "w-[46px]")}
                              value={draft.pairNumber}
                              placeholder="-"
                              aria-label={`Пара — ${row.fullName}`}
                              onChange={(e) =>
                                updateDraftField(row.studentId, (prev) => ({
                                  ...prev,
                                  pairNumber: e.target.value,
                                }))
                              }
                            />
                          ) : (
                            row.pairNumber ?? ""
                          )}
                        </td>

                        <td
                          className={cn(
                            TABLE_CELL_CLASS,
                            "sticky left-0 z-10 min-w-[220px] text-left font-medium text-foreground shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] dark:shadow-[2px_0_8px_-2px_rgba(0,0,0,0.35)]",
                            isCurrentStudent
                              ? "border-l-[3px] border-l-primary group-hover:[background-color:color-mix(in_srgb,var(--primary)_16%,var(--bg-elevated))] dark:group-hover:[background-color:color-mix(in_srgb,var(--primary)_22%,var(--bg-elevated))]"
                              : "group-hover:bg-surface-hover",
                            rowBgClass,
                          )}
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={cn(isCurrentStudent && "font-bold text-primary")}>
                              {row.fullName}
                            </span>
                            {isCurrentStudent && (
                              <Badge tone="info" className="px-1.5 py-0 text-[10px]">
                                Вы
                              </Badge>
                            )}
                            {row.status === "disqualified" && (
                              <span className="text-xs font-semibold text-danger">
                                (Дисквалифицирован)
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-normal text-muted-foreground">
                            {row.groupName}
                            {hasMixedCurriculum ? ` • ${rowLabsCount} ЛР, ${rowKtCount} КТ` : ""} •
                            Допуск ЛР: {row.acceptedLabsCount}/{rowLabsCount}{" "}
                            {row.isEligible
                              ? row.acceptedLabsCount >= rowLabsCount
                                ? "✓"
                                : "✓ (вручную)"
                              : row.totalLab > 0 && row.acceptedLabsCount === 0
                                ? "✗ (зачёт не подтверждён)"
                                : "✗"}
                          </div>
                        </td>

                        {labNumbers.map((labNum) => {
                          if (labNum > rowLabsCount) {
                            return (
                              <td
                                key={labNum}
                                className={cn(
                                  TABLE_CELL_CLASS,
                                  "bg-muted/60 text-muted-foreground/60 select-none",
                                )}
                                title={`Не входит в учебный план группы ${row.groupName} (всего ЛР: ${rowLabsCount})`}
                              >
                                —
                              </td>
                            );
                          }
                          const cell = row.labs?.[labNum];
                          const labSpec = resolveRowLabSpec(row, labNum);
                          const accepted = cell?.accepted ?? false;
                          return (
                            <td
                              key={labNum}
                              className={cn(
                                TABLE_CELL_CLASS,
                                "tabular-nums",
                                accepted && "bg-emerald-500/[0.07]",
                              )}
                            >
                              {editable && draft ? (
                                <div className="flex items-center justify-center gap-1">
                                  <input
                                    type="number"
                                    step="0.25"
                                    min={0}
                                    max={labSpec.total}
                                    className={COMPACT_INPUT_CLASS}
                                    value={draft.labs[labNum] ?? "0"}
                                    aria-label={`ЛР ${labNum} — ${row.fullName}`}
                                    onChange={(e) =>
                                      updateDraftField(row.studentId, (prev) => ({
                                        ...prev,
                                        labs: {
                                          ...prev.labs,
                                          [labNum]: e.target.value,
                                        },
                                      }))
                                    }
                                  />
                                  <button
                                    type="button"
                                    title="Подробный расчёт ЛР (выполнение + защита + штраф)"
                                    aria-label={`Подробный расчёт ЛР ${labNum} — ${row.fullName}`}
                                    onClick={() => openLabDetailModal(row, labNum)}
                                    className="inline-flex h-7 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              ) : (
                                <span
                                  title={
                                    accepted
                                      ? `Зачтено (${formatCommaDecimal(cell?.score)} / ${formatCompactDecimal(labSpec.total)})`
                                      : `Не зачтено (${formatCommaDecimal(cell?.score)} / ${formatCompactDecimal(labSpec.total)})`
                                  }
                                >
                                  {formatCommaDecimal(cell?.score)}
                                </span>
                              )}
                            </td>
                          );
                        })}

                        <td
                          className={cn(
                            TABLE_CELL_CLASS,
                            "bg-blue-500/[0.08] font-bold tabular-nums",
                          )}
                          title={
                            preview
                              ? `Предварительный расчёт: L = ${formatCommaDecimal(preview.lPercent)}%`
                              : `L = ${formatCommaDecimal(row.lPercent)}%`
                          }
                        >
                          <div>
                            {formatCommaDecimal(preview ? preview.totalLab : row.totalLab)}
                            {preview ? "*" : ""}
                          </div>
                          <div className="text-[11px] font-normal text-muted-foreground">
                            {formatCommaDecimal(preview ? preview.lPercent : row.lPercent)}%
                          </div>
                        </td>

                        {ktNumbers.map((ktNum) => {
                          if (ktNum > rowKtCount) {
                            return (
                              <td
                                key={ktNum}
                                className={cn(
                                  TABLE_CELL_CLASS,
                                  "bg-muted/60 text-muted-foreground/60 select-none",
                                )}
                                title={`Не входит в учебный план группы ${row.groupName} (всего КТ: ${rowKtCount})`}
                              >
                                —
                              </td>
                            );
                          }
                          const maxKtAllowed = Math.max(100, resolveRowMaxKtScore(row, ktNum));
                          return (
                            <td key={ktNum} className={cn(TABLE_CELL_CLASS, "tabular-nums")}>
                              {editable && draft ? (
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0}
                                  max={maxKtAllowed}
                                  className={COMPACT_INPUT_CLASS}
                                  value={draft.kts[ktNum] ?? "0"}
                                  aria-label={`КТ ${ktNum} — ${row.fullName}`}
                                  onChange={(e) =>
                                    updateDraftField(row.studentId, (prev) => ({
                                      ...prev,
                                      kts: {
                                        ...prev.kts,
                                        [ktNum]: e.target.value,
                                      },
                                    }))
                                  }
                                />
                              ) : (
                                formatCommaDecimal(resolveRowKtScore(row, ktNum))
                              )}
                            </td>
                          );
                        })}

                        <td
                          className={cn(
                            TABLE_CELL_CLASS,
                            "bg-purple-500/[0.08] font-bold tabular-nums",
                          )}
                          title={
                            preview
                              ? `Предварительный расчёт: K = ${formatCommaDecimal(preview.kPercent)}%`
                              : `K = ${formatCommaDecimal(row.kPercent)}%`
                          }
                        >
                          <div>
                            {formatCommaDecimal(preview ? preview.totalKt : row.totalKt)}
                            {preview ? "*" : ""}
                          </div>
                          <div className="text-[11px] font-normal text-muted-foreground">
                            {formatCommaDecimal(preview ? preview.kPercent : row.kPercent)}%
                          </div>
                        </td>

                        <td
                          className={cn(
                            TABLE_CELL_CLASS,
                            "bg-amber-500/[0.09] font-bold tabular-nums",
                          )}
                          title={preview ? "Предварительный расчёт до сохранения" : undefined}
                        >
                          {formatCommaDecimal(preview ? preview.totalPoints : row.totalPoints)}
                          {preview ? "*" : ""}
                        </td>

                        <td
                          className={cn(TABLE_CELL_CLASS, "tabular-nums")}
                          title={`Баллы CTF: ${row.ctfScore} / ${row.ctfNorm ?? headerCtfNorm} (${formatCommaDecimal(row.cPercent)}%)`}
                        >
                          <div>{formatCommaDecimal(row.ctfCoeff)}</div>
                          <div className="text-[11px] text-muted-foreground">{row.ctfScore} б.</div>
                        </td>

                        {showToken && (
                          <td className={TABLE_CELL_CLASS}>
                            {editable && draft ? (
                              <input
                                type="text"
                                maxLength={64}
                                className={cn(COMPACT_INPUT_CLASS, "w-[80px] font-mono")}
                                value={draft.token}
                                placeholder="Токен"
                                aria-label={`Токен — ${row.fullName}`}
                                onChange={(e) =>
                                  updateDraftField(row.studentId, (prev) => ({
                                    ...prev,
                                    token: e.target.value,
                                  }))
                                }
                              />
                            ) : (
                              row.token || ""
                            )}
                          </td>
                        )}

                        <td
                          className={cn(
                            TABLE_CELL_CLASS,
                            "bg-emerald-500/[0.08] font-bold tabular-nums",
                          )}
                          title={preview ? "Предварительный расчёт до сохранения" : undefined}
                        >
                          {formatCommaDecimal(preview ? preview.sScore : row.sScore)}
                          {preview ? "*" : ""}
                        </td>

                        <td
                          className={TABLE_CELL_CLASS}
                          title={preview ? "Предварительный расчёт до сохранения" : undefined}
                        >
                          <GradeBadge
                            grade={preview ? preview.cumulativeGrade : (row.cumulativeGrade ?? row.grade)}
                            isEligible={row.isEligible}
                            labsCount={rowLabsCount}
                            label="Оценка по накопительной системе"
                          />
                        </td>

                        <td className={cn(TABLE_CELL_CLASS, "tabular-nums")}>
                          {editable && draft ? (
                            <select
                              className={cn(COMPACT_INPUT_CLASS, "w-[58px] cursor-pointer")}
                              value={draft.examScore}
                              title="Оценка за экзамен (2–5)"
                              aria-label={`Экзамен — ${row.fullName}`}
                              onChange={(e) =>
                                updateDraftField(row.studentId, (prev) => ({
                                  ...prev,
                                  examScore: e.target.value,
                                }))
                              }
                            >
                              <option value="">—</option>
                              <option value="2">2</option>
                              <option value="3">3</option>
                              <option value="4">4</option>
                              <option value="5">5</option>
                            </select>
                          ) : row.examScore != null ? (
                            row.examScore
                          ) : (
                            "—"
                          )}
                        </td>

                        <td className={TABLE_CELL_CLASS}>
                          <GradeBadge
                            grade={preview ? preview.finalGrade : resolveFinalGrade(row, draft, editable)}
                            isEligible={row.isEligible}
                            labsCount={rowLabsCount}
                            label="Итоговая оценка"
                          />
                        </td>

                        {editable && (
                          <td className={cn(TABLE_CELL_CLASS, "border-r-0")}>
                            <Button
                              size="sm"
                              className="min-h-[40px] md:min-h-[34px]"
                              variant={isDirty ? "primary" : "ghost"}
                              disabled={isSavingAll || savingStudentId === row.studentId}
                              onClick={() => void handleSaveRow(row.studentId)}
                            >
                              {savingStudentId === row.studentId
                                ? "..."
                                : isDirty
                                  ? "Сохранить*"
                                  : "Сохранить"}
                            </Button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>

              <tfoot>
                <tr className="border-t-2 border-border bg-muted font-bold text-foreground tabular-nums">
                  <td className={TABLE_CELL_CLASS}></td>
                  <td className={TABLE_CELL_CLASS}></td>
                  <td
                    className={cn(
                      TABLE_CELL_CLASS,
                      "sticky left-0 z-20 bg-muted text-left shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] dark:shadow-[2px_0_8px_-2px_rgba(0,0,0,0.35)]",
                    )}
                  >
                    MAX
                  </td>
                  {labNumbers.map((labNum) => {
                    const maxVals = rows
                      .filter((r) => labNum <= resolveRowLabsCount(r))
                      .map((r) => resolveRowLabSpec(r, labNum).total);
                    return (
                      <td key={labNum} className={TABLE_CELL_CLASS}>
                        {maxVals.length > 0 ? formatRangeDecimal(maxVals) : "—"}
                      </td>
                    );
                  })}
                  <td className={cn(TABLE_CELL_CLASS, "bg-blue-500/[0.14]")}>
                    {rows.length > 0
                      ? formatRangeDecimal(rows.map(resolveRowMaxLabScore))
                      : "143,00"}
                  </td>
                  {ktNumbers.map((ktNum) => {
                    const maxVals = rows
                      .filter((r) => ktNum <= resolveRowKtCount(r))
                      .map((r) => resolveRowMaxKtScore(r, ktNum));
                    return (
                      <td key={ktNum} className={TABLE_CELL_CLASS}>
                        {maxVals.length > 0 ? formatRangeDecimal(maxVals) : "—"}
                      </td>
                    );
                  })}
                  <td className={cn(TABLE_CELL_CLASS, "bg-purple-500/[0.14]")}>
                    {rows.length > 0
                      ? formatRangeDecimal(
                          rows.map((r) => r.maxTotalKt ?? 100),
                        )
                      : "100,00"}
                  </td>
                  <td className={cn(TABLE_CELL_CLASS, "bg-amber-500/[0.16]")}>
                    {rows.length > 0
                      ? formatRangeDecimal(
                          rows.map(
                            (r) =>
                              r.maxTotalPoints ??
                              resolveRowMaxLabScore(r) + (r.maxTotalKt ?? 100),
                          ),
                        )
                      : "243,00"}
                  </td>
                  <td className={TABLE_CELL_CLASS}>1,00</td>
                  {showToken && <td className={TABLE_CELL_CLASS}></td>}
                  <td className={cn(TABLE_CELL_CLASS, "bg-emerald-500/[0.14]")}>100,00</td>
                  <td className={TABLE_CELL_CLASS}>5</td>
                  <td className={TABLE_CELL_CLASS}>5</td>
                  <td className={TABLE_CELL_CLASS}>5</td>
                  {editable && <td className={cn(TABLE_CELL_CLASS, "border-r-0")}></td>}
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      {/* Student Detail / Mobile Edit Modal */}
      <Modal
        open={Boolean(detailRow) && !labModal?.open}
        size="lg"
        title={detailRow ? `${detailRow.fullName} — Ведомость` : "Карточка студента"}
        onClose={() => setDetailStudentId(null)}
      >
        {detailRow && (() => {
          const detailLabsCount = resolveRowLabsCount(detailRow);
          const detailKtCount = resolveRowKtCount(detailRow);
          const detailLabNumbers = Array.from({ length: detailLabsCount }, (_, i) => i + 1);
          const detailKtNumbers = Array.from({ length: detailKtCount }, (_, i) => i + 1);
          return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-sm border border-border bg-muted p-3 sm:grid-cols-4">
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Группа
                </div>
                <div className="mt-0.5 text-sm font-medium text-foreground">
                  {detailRow.groupName || "—"}
                </div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Допуск ЛР
                </div>
                <div className="mt-0.5 text-sm font-medium text-foreground tabular-nums">
                  {detailRow.acceptedLabsCount ?? 0}/{detailLabsCount}{" "}
                  {detailRow.isEligible ? (
                    <Badge tone="success">Допущен</Badge>
                  ) : (
                    <Badge tone="danger">Недопуск</Badge>
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Итог / S%
                </div>
                <div className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                  {formatCommaDecimal(detailRow.totalPoints)} /{" "}
                  {formatCommaDecimal(detailRow.sScore)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Итоговая оценка
                </div>
                <div className="mt-0.5 flex items-center gap-2">
                  <GradeBadge
                    grade={resolveFinalGrade(detailRow, detailDraft ?? undefined, editable)}
                    isEligible={detailRow.isEligible}
                    labsCount={detailLabsCount}
                    label="Итоговая оценка"
                  />
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Накоп.: {detailRow.cumulativeGrade ?? detailRow.grade}
                  </span>
                </div>
              </div>
            </div>

            {editable && detailDraft ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Input
                    label="Пара"
                    type="number"
                    min={1}
                    max={30}
                    value={detailDraft.pairNumber}
                    placeholder="—"
                    onChange={(e) =>
                      updateDraftField(detailRow.studentId, (prev) => ({
                        ...prev,
                        pairNumber: e.target.value,
                      }))
                    }
                  />
                  <Input
                    label="Токен"
                    type="text"
                    maxLength={64}
                    value={detailDraft.token}
                    placeholder="Токен"
                    onChange={(e) =>
                      updateDraftField(detailRow.studentId, (prev) => ({
                        ...prev,
                        token: e.target.value,
                      }))
                    }
                  />
                  <label className="ui-field">
                    <span className="ui-field__label">Экзамен (2–5)</span>
                    <select
                      className="ui-input cursor-pointer"
                      value={detailDraft.examScore}
                      aria-label={`Экзамен — ${detailRow.fullName}`}
                      onChange={(e) =>
                        updateDraftField(detailRow.studentId, (prev) => ({
                          ...prev,
                          examScore: e.target.value,
                        }))
                      }
                    >
                      <option value="">—</option>
                      <option value="2">2</option>
                      <option value="3">3</option>
                      <option value="4">4</option>
                      <option value="5">5</option>
                    </select>
                  </label>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-foreground">Лабораторные работы</h4>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Сумма: {formatCommaDecimal(detailRow.totalLab)} (
                      {formatCommaDecimal(detailRow.lPercent)}%)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {detailLabNumbers.map((labNum) => {
                      const accepted = detailRow.labs?.[labNum]?.accepted ?? false;
                      const labSpec = resolveRowLabSpec(detailRow, labNum);
                      return (
                        <div
                          key={labNum}
                          className={cn(
                            "flex items-end gap-2 rounded-sm border border-border p-2.5",
                            accepted ? "bg-emerald-500/[0.07]" : "bg-surface",
                          )}
                        >
                          <div className="min-w-0 flex-1">
                            <Input
                              label={`ЛР ${labNum} (макс. ${formatCompactDecimal(labSpec.total)})`}
                              type="number"
                              step="0.25"
                              min={0}
                              max={labSpec.total}
                              value={detailDraft.labs[labNum] ?? "0"}
                              onChange={(e) =>
                                updateDraftField(detailRow.studentId, (prev) => ({
                                  ...prev,
                                  labs: {
                                    ...prev.labs,
                                    [labNum]: e.target.value,
                                  },
                                }))
                              }
                            />
                          </div>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="min-h-[40px] w-10 shrink-0 px-0"
                            title="Подробный расчёт ЛР (выполнение + защита + штраф)"
                            aria-label={`Подробный расчёт ЛР ${labNum}`}
                            onClick={() => openLabDetailModal(detailRow, labNum)}
                          >
                            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-foreground">Контрольные точки</h4>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Сумма: {formatCommaDecimal(detailRow.totalKt)} (
                      {formatCommaDecimal(detailRow.kPercent)}%)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {detailKtNumbers.map((ktNum) => {
                      const maxKtAllowed = Math.max(100, resolveRowMaxKtScore(detailRow, ktNum));
                      return (
                        <Input
                          key={ktNum}
                          label={`КТ ${ktNum}`}
                          type="number"
                          step="0.5"
                          min={0}
                          max={maxKtAllowed}
                          value={detailDraft.kts[ktNum] ?? "0"}
                          onChange={(e) =>
                            updateDraftField(detailRow.studentId, (prev) => ({
                              ...prev,
                              kts: {
                                ...prev.kts,
                                [ktNum]: e.target.value,
                              },
                            }))
                          }
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full sm:w-auto"
                    onClick={() => setDetailStudentId(null)}
                  >
                    Закрыть
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    className="w-full sm:w-auto"
                    disabled={savingStudentId === detailRow.studentId}
                    onClick={async () => {
                      const saved = await handleSaveRow(detailRow.studentId);
                      if (saved) {
                        setDetailStudentId(null);
                      }
                    }}
                  >
                    {savingStudentId === detailRow.studentId
                      ? "Сохранение..."
                      : "Сохранить изменения"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-foreground">Лабораторные работы</h4>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Сумма: {formatCommaDecimal(detailRow.totalLab)} (
                      {formatCommaDecimal(detailRow.lPercent)}%)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {detailLabNumbers.map((labNum) => {
                      const cell = detailRow.labs?.[labNum];
                      const labSpec = resolveRowLabSpec(detailRow, labNum);
                      const accepted = cell?.accepted ?? false;
                      return (
                        <div
                          key={labNum}
                          className={cn(
                            "rounded-sm border border-border p-2.5 text-xs",
                            accepted ? "bg-emerald-500/[0.08]" : "bg-surface",
                          )}
                        >
                          <div className="flex items-center justify-between text-muted-foreground">
                            <span>ЛР {labNum}</span>
                            <span>{accepted ? "✓" : "—"}</span>
                          </div>
                          <div className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                            {formatCommaDecimal(cell?.score)} / {formatCompactDecimal(labSpec.total)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-foreground">Контрольные точки</h4>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Сумма: {formatCommaDecimal(detailRow.totalKt)} (
                      {formatCommaDecimal(detailRow.kPercent)}%)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {detailKtNumbers.map((ktNum) => (
                      <div key={ktNum} className="rounded-sm border border-border bg-surface p-2.5">
                        <div className="text-xs text-muted-foreground">КТ {ktNum}</div>
                        <div className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                          {formatCommaDecimal(resolveRowKtScore(detailRow, ktNum))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 rounded-sm border border-border bg-muted p-3 text-xs text-muted-foreground tabular-nums">
                  <span>
                    CTF: {formatCommaDecimal(detailRow.ctfCoeff)} ({detailRow.ctfScore ?? 0} б.)
                  </span>
                  <span>Накопительная: {detailRow.cumulativeGrade ?? detailRow.grade}</span>
                  <span>Экзамен: {detailRow.examScore != null ? detailRow.examScore : "—"}</span>
                  <span>Итоговая: {detailRow.grade}</span>
                  {showToken && (
                    <span className="break-all">Токен: {detailRow.token || "—"}</span>
                  )}
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full sm:w-auto"
                    onClick={() => setDetailStudentId(null)}
                  >
                    Закрыть
                  </Button>
                </div>
              </div>
            )}
          </div>
          );
        })()}
      </Modal>

      {/* Detailed Lab Calculator Modal */}
      <Modal
        open={Boolean(labModal?.open)}
        title={
          labModal
            ? `Расчёт ЛР ${labModal.labNumber} по регламенту — ${labModal.studentName}`
            : "Расчёт ЛР"
        }
        onClose={() => setLabModal(null)}
      >
        {labModal && (
          <div className="grid gap-4">
            <div className="rounded-sm border border-border bg-muted p-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">
              Норматив ЛР {labModal.labNumber}: выполнение макс.{" "}
              <strong className="text-foreground">
                {formatCompactDecimal(labModal.maxRawScore)} б.
              </strong>{" "}
              (минимум для зачёта 40% = {(labModal.maxRawScore * 0.4).toFixed(1)} б.), защита макс.{" "}
              <strong className="text-foreground">
                {formatCompactDecimal(labModal.maxDefenseScore)} б.
              </strong>{" "}
              (минимум для зачёта 50% = {(labModal.maxDefenseScore * 0.5).toFixed(1)} б.). При
              несданной защите итоговый балл ограничивается 60% от максимума.
            </div>

            <Input
              label={`Балл за выполнение (0 – ${formatCompactDecimal(labModal.maxRawScore)})`}
              type="number"
              step="0.5"
              min={0}
              max={labModal.maxRawScore}
              value={labModal.rawScore}
              onChange={(e) =>
                setLabModal((curr) => (curr ? { ...curr, rawScore: e.target.value } : null))
              }
            />

            <Input
              label={`Балл за индивидуальную защиту (0 – ${formatCompactDecimal(labModal.maxDefenseScore)})`}
              type="number"
              step="0.5"
              min={0}
              max={labModal.maxDefenseScore}
              value={labModal.defenseScore}
              onChange={(e) =>
                setLabModal((curr) => (curr ? { ...curr, defenseScore: e.target.value } : null))
              }
            />

            <label className="ui-field min-w-0">
              <span className="ui-field__label">Коэффициент своевременности сдачи (Раздел 1.2)</span>
              <select
                className="ui-input"
                value={labModal.penaltyCoefficient}
                onChange={(e) =>
                  setLabModal((curr) =>
                    curr ? { ...curr, penaltyCoefficient: e.target.value } : null,
                  )
                }
              >
                <option value="1">1.00 — Сдано в срок (без штрафа)</option>
                <option value="0.85">0.85 — Опоздание до 7 дней (−15%)</option>
                <option value="0.7">0.70 — Опоздание более 7 дней (−30%)</option>
                <option value="0">0.00 — Работа аннулирована (0%)</option>
              </select>
            </label>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button
                variant="secondary"
                className="w-full sm:w-auto"
                onClick={() => setLabModal(null)}
              >
                Отмена
              </Button>
              <Button
                className="w-full sm:w-auto"
                disabled={isSavingLabDetail}
                onClick={() => void handleSaveLabDetail()}
              >
                {isSavingLabDetail ? "Расчёт..." : "Рассчитать и сохранить"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Import Spreadsheet Modal */}
      <Modal
        open={isImportModalOpen}
        title="Импорт списка студентов и ведомости (.xlsx / .csv)"
        onClose={() => setIsImportModalOpen(false)}
      >
        <div className="grid gap-4">
          <div className="rounded-sm border border-border bg-muted p-3 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            Поддерживаются файлы Excel (<code className="font-mono">.xlsx</code>) и{" "}
            <code className="font-mono">.csv</code> в формате ведомости{" "}
            <strong className="text-foreground">«Рейтинг»</strong> (колонки{" "}
            <code className="font-mono">№ п/п</code>, <code className="font-mono">Пара</code>,{" "}
            <code className="font-mono">ФИО студента</code>,{" "}
            <code className="font-mono">ЛР 1..N</code>, <code className="font-mono">КТ 1..M</code>,{" "}
            <code className="font-mono">Токен</code>), а также стандартные списки студентов.
            Итоговая строка <code className="font-mono">MAX</code> пропускается автоматически.
          </div>

          <label className="ui-field min-w-0">
            <span className="ui-field__label">
              Целевая учебная группа (если в файле нет колонки «Группа»)
            </span>
            <select
              className="ui-input"
              value={importGroupId}
              onChange={(e) => setImportGroupId(e.target.value)}
            >
              <option value="">Определить из файла / Общая группа</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} {g.streamName ? `(${g.streamName})` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="ui-field min-w-0">
            <span className="ui-field__label">Файл ведомости (.xlsx или .csv)</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv"
              className="ui-input"
              onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
            />
          </label>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => setIsImportModalOpen(false)}
            >
              Отмена
            </Button>
            <Button
              className="w-full sm:w-auto"
              disabled={isImporting || !importFile}
              onClick={() => void handleImportSubmit()}
            >
              {isImporting ? "Импортируем..." : "Импортировать"}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={pendingDiscardAction !== null}
        title="Несохранённые изменения"
        description="Есть несохранённые изменения в ведомости. Сбросить их?"
        confirmLabel="Сбросить"
        cancelLabel="Остаться"
        variant="warning"
        onConfirm={() => {
          const action = pendingDiscardAction;
          setPendingDiscardAction(null);
          action?.();
        }}
        onCancel={() => setPendingDiscardAction(null)}
      />
    </div>
  );
};
