import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  LayoutGrid,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Table as TableIcon,
  Upload,
  X,
} from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import {
  AdmissionBadge,
  formatCommaDecimal,
  formatCompactDecimal,
  formatRangeDecimal,
  GradeBadge,
  GradebookMobileCards,
  PerfProgressBar,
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
import "./gradebook.css";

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

const isZeroValue = (val: string | number | null | undefined): boolean => {
  if (val === null || val === undefined) return true;
  if (typeof val === "number") return !Number.isFinite(val) || Math.abs(val) < 1e-9;
  const trimmed = val.trim();
  if (!trimmed) return true;
  const parsed = Number(trimmed.replace(",", "."));
  return Number.isFinite(parsed) && Math.abs(parsed) < 1e-9;
};

const handleExcelCellKeyDown = (e: KeyboardEvent<HTMLInputElement>, colKey: string) => {
  if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  const currentRow = e.currentTarget.closest("tr");
  if (!currentRow) return;
  let sibling = e.shiftKey ? currentRow.previousElementSibling : currentRow.nextElementSibling;
  while (sibling) {
    const nextInput = sibling.querySelector<HTMLInputElement>(`input[data-gb-col="${colKey}"]`);
    if (nextInput) {
      nextInput.focus();
      nextInput.select();
      return;
    }
    sibling = e.shiftKey ? sibling.previousElementSibling : sibling.nextElementSibling;
  }
};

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

  // Unified Export dropdown state
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Token inline popover state
  const [tokenPopoverStudentId, setTokenPopoverStudentId] = useState<string | null>(null);
  const tokenPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isExportMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setIsExportMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isExportMenuOpen]);

  useEffect(() => {
    if (!tokenPopoverStudentId) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (tokenPopoverRef.current && !tokenPopoverRef.current.contains(event.target as Node)) {
        setTokenPopoverStudentId(null);
      }
    };
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setTokenPopoverStudentId(null);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKey);
    };
  }, [tokenPopoverStudentId]);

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

  const isRowDraftDirty = (row: GradebookRowDto, next: RowDraft): boolean => {
    const base = buildRowDraft(row);
    if (next.pairNumber !== base.pairNumber) return true;
    if (next.token !== base.token) return true;
    if (next.examScore !== base.examScore) return true;
    const rowLabsCount = resolveRowLabsCount(row);
    for (let i = 1; i <= rowLabsCount; i++) {
      if ((next.labs[i] ?? "0") !== (base.labs[i] ?? "0")) return true;
    }
    const rowKtCount = resolveRowKtCount(row);
    for (let slot = 1; slot <= rowKtCount; slot++) {
      if ((next.kts[slot] ?? "0") !== (base.kts[slot] ?? "0")) return true;
    }
    return false;
  };

  const updateDraftField = (studentId: string, updater: (prev: RowDraft) => RowDraft) => {
    const row = rows.find((r) => r.studentId === studentId);
    const existing = drafts[studentId];
    if (!existing) return;
    const nextDraft = updater(existing);
    setDrafts((curr) => ({
      ...curr,
      [studentId]: nextDraft,
    }));
    const dirty = row ? isRowDraftDirty(row, nextDraft) : true;
    setDirtyRows((curr) => ({ ...curr, [studentId]: dirty }));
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

  const kpiStats = useMemo(() => {
    const count = filteredRows.length;
    const admittedCount = filteredRows.filter((r) => r.isEligible).length;
    const admittedPct = count > 0 ? Math.round((admittedCount / count) * 100) : 0;

    let totalPointsSum = 0;
    let totalSScoreSum = 0;
    const maxPointsValues: number[] = [];

    for (const row of filteredRows) {
      const draft = drafts[row.studentId];
      const isDirty = Boolean(dirtyRows[row.studentId]);
      const rowLabsCount = resolveRowLabsCount(row);
      const rowKtCount = resolveRowKtCount(row);

      let hasScoreEdits = false;
      if (editable && isDirty && draft) {
        for (let i = 1; i <= rowLabsCount; i++) {
          const serverScore = row.labs?.[i] ? String(row.labs[i].score) : "0";
          if ((draft.labs[i] ?? "0") !== serverScore) {
            hasScoreEdits = true;
            break;
          }
        }
        if (!hasScoreEdits) {
          for (let slot = 1; slot <= rowKtCount; slot++) {
            if ((draft.kts[slot] ?? "0") !== String(resolveRowKtScore(row, slot))) {
              hasScoreEdits = true;
              break;
            }
          }
        }
      }

      if (hasScoreEdits && draft) {
        const preview = computeGradebookRowPreview(row, {
          labs: draft.labs,
          kt1: draft.kts[1] ?? "0",
          kt2: draft.kts[2] ?? "0",
          kt3: draft.kts[3] ?? "0",
          kt4: draft.kts[4] ?? "0",
          kts: draft.kts,
          examScore: draft.examScore,
        });
        totalPointsSum += preview.totalPoints;
        totalSScoreSum += preview.sScore;
      } else {
        totalPointsSum += row.totalPoints;
        totalSScoreSum += row.sScore;
      }

      maxPointsValues.push(
        row.maxTotalPoints ?? resolveRowMaxLabScore(row) + (row.maxTotalKt ?? 100),
      );
    }

    const avgTotalPoints = count > 0 ? totalPointsSum / count : 0;
    const avgSScore = count > 0 ? totalSScoreSum / count : 0;

    const uniqueLabCounts = new Set(filteredRows.map(resolveRowLabsCount));
    const singleLabCount =
      uniqueLabCounts.size === 1
        ? Array.from(uniqueLabCounts)[0]
        : count === 0 && selectedGroup?.labsCount && selectedGroup.labsCount > 0
          ? selectedGroup.labsCount
          : null;

    const admitLabel =
      singleLabCount != null ? `Допуск ЛР (${singleLabCount}/${singleLabCount})` : "Допуск ЛР";

    const maxPointsLabel =
      maxPointsValues.length > 0 ? `из ${formatRangeDecimal(maxPointsValues)}` : "баллы";

    const scopeLabel =
      selectedGroup?.name || (!showScopeFilters && rows[0]?.groupName) || "Все группы";

    return {
      count,
      admittedCount,
      admittedPct,
      avgTotalPoints,
      avgSScore,
      admitLabel,
      maxPointsLabel,
      scopeLabel,
    };
  }, [filteredRows, drafts, dirtyRows, editable, selectedGroup, showScopeFilters, rows]);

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
    <div className={cn("min-w-0 space-y-4", editable && hasDirtyRows && "pb-20")}>
      <PageHeader
        title={title}
        subtitle={resolvedSubtitle}
        actions={
          editable ? (
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Button
                variant="secondary"
                size="sm"
                className="min-h-[36px] flex-1 sm:flex-none"
                onClick={() => {
                  if (selectedGroupId) setImportGroupId(selectedGroupId);
                  setIsImportModalOpen(true);
                }}
              >
                <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Импорт</span>
              </Button>
              <div className="relative flex-1 sm:flex-none" ref={exportMenuRef}>
                <button
                  type="button"
                  className="gb-export-btn w-full sm:w-auto"
                  aria-haspopup="menu"
                  aria-expanded={isExportMenuOpen}
                  onClick={() => setIsExportMenuOpen((open) => !open)}
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Экспорт</span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-85" aria-hidden="true" />
                </button>
                {isExportMenuOpen && (
                  <div role="menu" aria-label="Форматы экспорта" className="gb-export-menu">
                    <button
                      type="button"
                      role="menuitem"
                      className="gb-export-menu-item"
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        void handleExportXlsx();
                      }}
                    >
                      <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                      <span>Экспорт Excel (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="gb-export-menu-item"
                      onClick={() => {
                        setIsExportMenuOpen(false);
                        void handleExportCsv();
                      }}
                    >
                      <Download className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
                      <span>Экспорт CSV (.csv)</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : !showScopeFilters && rows[0]?.groupName ? (
            <Badge tone="info">Группа: {rows[0].groupName}</Badge>
          ) : undefined
        }
      />

      {/* 4-card KPI Summary Strip */}
      <section
        data-testid="gradebook-kpi-strip"
        aria-label="Сводка по текущей выборке"
        className="gb-kpi-strip"
      >
        <div className="gb-kpi-card">
          <div className="min-w-0">
            <div className="gb-kpi-label">Студентов</div>
            <div className="gb-kpi-val">{kpiStats.count}</div>
          </div>
          <span className="gb-kpi-pill">{kpiStats.scopeLabel}</span>
        </div>
        <div className="gb-kpi-card">
          <div className="min-w-0">
            <div className="gb-kpi-label">{kpiStats.admitLabel}</div>
            <div className="gb-kpi-val">
              {kpiStats.admittedCount}{" "}
              <span className="text-xs font-medium text-muted-foreground">
                из {kpiStats.count}
              </span>
            </div>
          </div>
          <span className="gb-kpi-pill gb-kpi-pill--green">{kpiStats.admittedPct}%</span>
        </div>
        <div className="gb-kpi-card">
          <div className="min-w-0">
            <div className="gb-kpi-label">Средний итог баллов</div>
            <div className="gb-kpi-val">{formatCommaDecimal(kpiStats.avgTotalPoints)}</div>
          </div>
          <span className="gb-kpi-pill gb-kpi-pill--amber">{kpiStats.maxPointsLabel}</span>
        </div>
        <div className="gb-kpi-card">
          <div className="min-w-0">
            <div className="gb-kpi-label">Средняя успеваемость</div>
            <div className="gb-kpi-val">{formatCommaDecimal(kpiStats.avgSScore, 1)}%</div>
          </div>
          <span className="gb-kpi-pill">S%</span>
        </div>
      </section>

      <Card className="p-2.5 sm:p-3">
        {filtersError && (
          <div
            role="alert"
            className="mb-2.5 flex flex-col items-start gap-2 rounded-sm border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between"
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
        <div className="flex flex-wrap items-center gap-2">
          {showScopeFilters && streams.length > 0 && (
            <select
              aria-label="Поток"
              className="ui-input h-9 w-full min-h-0 py-1 text-sm sm:w-auto sm:min-w-[160px]"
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
          )}

          {showScopeFilters && groups.length > 0 && (
            <select
              aria-label="Учебная группа"
              className="ui-input h-9 w-full min-h-0 py-1 text-sm sm:w-auto sm:min-w-[165px]"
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
          )}

          <div className="relative min-w-[200px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label={showToken ? "Поиск по ФИО, группе или токену" : "Поиск по ФИО"}
              className="ui-input h-9 min-h-0 w-full py-1 pl-9 pr-8 text-sm"
              placeholder={
                showToken
                  ? "Поиск по ФИО, группе или токену..."
                  : "Поиск по ФИО..."
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery.trim() && (
              <button
                type="button"
                aria-label="Очистить строку поиска"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Button
              variant="ghost"
              size="sm"
              className="h-9 min-h-0 px-2.5"
              title="Обновить данные"
              aria-label="Обновить"
              disabled={isSavingAll}
              onClick={() => runOrConfirmDiscard(() => void loadGradebook())}
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Button>

            <div
              className="inline-grid flex-1 grid-cols-2 gap-0.5 rounded-sm border border-border bg-muted p-0.5 sm:flex-none"
              role="group"
              aria-label="Режим просмотра ведомости"
            >
              <button
                type="button"
                aria-pressed={viewMode === "cards"}
                onClick={() => switchViewMode("cards")}
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-1.5 rounded-sm px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  viewMode === "cards"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Карточки</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "table"}
                onClick={() => switchViewMode("table")}
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-1.5 rounded-sm px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  viewMode === "table"
                    ? "bg-surface text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <TableIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Таблица</span>
              </button>
            </div>
          </div>
        </div>
      </Card>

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
        <div className="gb-table-card shadow-soft">
          <div className="gb-table-scroll">
            <table className="gb-table">
              <thead>
                <tr>
                  <th className="gb-sticky-1" title="№ п/п">
                    №
                  </th>
                  <th className="gb-sticky-2 text-left font-semibold">ФИО студента</th>
                  <th>Пара</th>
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
                      <th key={labNum} title={titleText}>
                        ЛР {labNum}
                      </th>
                    );
                  })}
                  <th className="gb-tint-lr font-bold">Общее ЛР</th>
                  {ktNumbers.map((ktNum) => {
                    const maxVals = rows
                      .filter((r) => ktNum <= resolveRowKtCount(r))
                      .map((r) => resolveRowMaxKtScore(r, ktNum));
                    let titleText = "Контрольная точка";
                    if (maxVals.length > 0) {
                      titleText = `Макс: ${formatRangeDecimal(maxVals)} б.`;
                    }
                    return (
                      <th key={ktNum} title={titleText}>
                        КТ {ktNum}
                      </th>
                    );
                  })}
                  <th className="gb-tint-kt font-bold">Общее КТ</th>
                  <th
                    className="gb-tint-tot font-bold"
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
                    title={`Коэффициент CTF = min(B_CTF / ${headerCtfNormFormula}, 1,00)`}
                  >
                    CTF
                  </th>
                  {showToken && <th>Токен</th>}
                  <th
                    className="gb-tint-perf font-bold"
                    title="S = 0.50*L + 0.25*K + 0.25*C"
                  >
                    Успеваемость
                  </th>
                  <th
                    className="font-bold"
                    title="Оценка по накопительной системе (без учёта экзамена)"
                  >
                    Оценка
                  </th>
                  <th title="Оценка за экзамен (2–5)">Экзамен</th>
                  <th
                    className="font-bold"
                    title="Итоговая оценка: максимум из накопительной оценки и оценки за экзамен"
                  >
                    Итоговая оценка
                  </th>
                  {editable && <th className="w-[102px]">Действия</th>}
                </tr>
              </thead>

              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11 + visibleLabsCount + visibleKtsCount + (showToken ? 1 : 0) + (editable ? 1 : 0)}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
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
                  filteredRows.map((row, rowIdx) => {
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
                    const currentBgClass =
                      "![background-color:color-mix(in_srgb,var(--primary)_12%,var(--bg-elevated))] dark:![background-color:color-mix(in_srgb,var(--primary)_18%,var(--bg-elevated))]";
                    const displayTotalLab = preview ? preview.totalLab : row.totalLab;
                    const displayLPercent = preview ? preview.lPercent : row.lPercent;
                    const displayTotalKt = preview ? preview.totalKt : row.totalKt;
                    const displayKPercent = preview ? preview.kPercent : row.kPercent;
                    const displayTotalPoints = preview ? preview.totalPoints : row.totalPoints;
                    const displaySScore = preview ? preview.sScore : row.sScore;
                    const hasToken = Boolean((editable && draft ? draft.token : row.token ?? "").trim());
                    const openPopoverUp =
                      filteredRows.length > 3 && rowIdx >= filteredRows.length - 2;

                    return (
                      <tr
                        key={row.studentId}
                        data-current-student={isCurrentStudent ? "true" : undefined}
                        className={cn(
                          isDirty && editable && "gb-row-dirty",
                          isCurrentStudent && currentBgClass,
                        )}
                      >
                        <td
                          className={cn(
                            "sticky gb-sticky-1 text-muted-foreground tabular-nums",
                            isCurrentStudent && "border-l-[3px] border-l-primary",
                            isCurrentStudent && currentBgClass,
                          )}
                        >
                          {row.rowNumber}
                        </td>

                        <td
                          className={cn(
                            "sticky gb-sticky-2 text-left text-foreground",
                            isCurrentStudent && currentBgClass,
                          )}
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "font-medium",
                                isCurrentStudent && "font-bold text-primary",
                              )}
                            >
                              {row.fullName}
                            </span>
                            {isCurrentStudent && (
                              <Badge tone="info" className="min-h-0 px-1.5 py-0 text-[10px]">
                                Вы
                              </Badge>
                            )}
                            {row.status === "disqualified" && (
                              <span className="text-xs font-semibold text-danger">
                                (Дисквалифицирован)
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-normal text-muted-foreground">
                            <span>{row.groupName}</span>
                            {hasMixedCurriculum && (
                              <span>· {rowLabsCount} ЛР, {rowKtCount} КТ</span>
                            )}
                            <span>·</span>
                            <AdmissionBadge row={row} labsCount={rowLabsCount} />
                          </div>
                        </td>

                        <td className="tabular-nums">
                          {editable && draft ? (
                            <input
                              type="number"
                              min={1}
                              max={30}
                              data-gb-col="pair"
                              className={cn(
                                "gb-num-input w-[44px]",
                                isZeroValue(draft.pairNumber) && "gb-is-zero",
                              )}
                              value={draft.pairNumber}
                              placeholder="—"
                              aria-label={`Пара — ${row.fullName}`}
                              onKeyDown={(e) => handleExcelCellKeyDown(e, "pair")}
                              onChange={(e) =>
                                updateDraftField(row.studentId, (prev) => ({
                                  ...prev,
                                  pairNumber: e.target.value,
                                }))
                              }
                            />
                          ) : (
                            <span className={cn(isZeroValue(row.pairNumber) && "gb-is-zero")}>
                              {row.pairNumber ?? "—"}
                            </span>
                          )}
                        </td>

                        {labNumbers.map((labNum) => {
                          if (labNum > rowLabsCount) {
                            return (
                              <td
                                key={labNum}
                                className="select-none text-muted-foreground/50"
                                title={`Не входит в учебный план группы ${row.groupName} (всего ЛР: ${rowLabsCount})`}
                              >
                                —
                              </td>
                            );
                          }
                          const cell = row.labs?.[labNum];
                          const labSpec = resolveRowLabSpec(row, labNum);
                          const accepted = cell?.accepted ?? false;
                          const labDraftVal = draft?.labs[labNum] ?? "0";
                          return (
                            <td
                              key={labNum}
                              className={cn(
                                "tabular-nums",
                                accepted && "bg-emerald-500/[0.06]",
                              )}
                            >
                              {editable && draft ? (
                                <div className="inline-flex items-center justify-center gap-0.5">
                                  <input
                                    type="number"
                                    step="0.25"
                                    min={0}
                                    max={labSpec.total}
                                    data-gb-col={`lab-${labNum}`}
                                    className={cn(
                                      "gb-num-input",
                                      isZeroValue(labDraftVal) && "gb-is-zero",
                                    )}
                                    value={labDraftVal}
                                    aria-label={`ЛР ${labNum} — ${row.fullName}`}
                                    onKeyDown={(e) => handleExcelCellKeyDown(e, `lab-${labNum}`)}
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
                                    className="gb-lr-crit-btn"
                                  >
                                    <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </div>
                              ) : (
                                <span
                                  className={cn(isZeroValue(cell?.score) && "gb-is-zero")}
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
                          className="gb-tint-lr font-bold tabular-nums"
                          title={
                            preview
                              ? `Предварительный расчёт: L = ${formatCommaDecimal(preview.lPercent)}%`
                              : `L = ${formatCommaDecimal(row.lPercent)}%`
                          }
                        >
                          <div className={cn(isZeroValue(displayTotalLab) && "gb-is-zero")}>
                            {formatCommaDecimal(displayTotalLab)}
                            {preview ? "*" : ""}
                          </div>
                          <div className="text-[11px] font-normal text-muted-foreground">
                            {formatCommaDecimal(displayLPercent)}%
                          </div>
                        </td>

                        {ktNumbers.map((ktNum) => {
                          if (ktNum > rowKtCount) {
                            return (
                              <td
                                key={ktNum}
                                className="select-none text-muted-foreground/50"
                                title={`Не входит в учебный план группы ${row.groupName} (всего КТ: ${rowKtCount})`}
                              >
                                —
                              </td>
                            );
                          }
                          const maxKtAllowed = Math.max(100, resolveRowMaxKtScore(row, ktNum));
                          const ktDraftVal = draft?.kts[ktNum] ?? "0";
                          const ktReadOnlyVal = resolveRowKtScore(row, ktNum);
                          return (
                            <td key={ktNum} className="tabular-nums">
                              {editable && draft ? (
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0}
                                  max={maxKtAllowed}
                                  data-gb-col={`kt-${ktNum}`}
                                  className={cn(
                                    "gb-num-input",
                                    isZeroValue(ktDraftVal) && "gb-is-zero",
                                  )}
                                  value={ktDraftVal}
                                  aria-label={`КТ ${ktNum} — ${row.fullName}`}
                                  onKeyDown={(e) => handleExcelCellKeyDown(e, `kt-${ktNum}`)}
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
                                <span className={cn(isZeroValue(ktReadOnlyVal) && "gb-is-zero")}>
                                  {formatCommaDecimal(ktReadOnlyVal)}
                                </span>
                              )}
                            </td>
                          );
                        })}

                        <td
                          className="gb-tint-kt font-bold tabular-nums"
                          title={
                            preview
                              ? `Предварительный расчёт: K = ${formatCommaDecimal(preview.kPercent)}%`
                              : `K = ${formatCommaDecimal(row.kPercent)}%`
                          }
                        >
                          <div className={cn(isZeroValue(displayTotalKt) && "gb-is-zero")}>
                            {formatCommaDecimal(displayTotalKt)}
                            {preview ? "*" : ""}
                          </div>
                          <div className="text-[11px] font-normal text-muted-foreground">
                            {formatCommaDecimal(displayKPercent)}%
                          </div>
                        </td>

                        <td
                          className="gb-tint-tot font-bold tabular-nums"
                          title={preview ? "Предварительный расчёт до сохранения" : undefined}
                        >
                          <span className={cn(isZeroValue(displayTotalPoints) && "gb-is-zero")}>
                            {formatCommaDecimal(displayTotalPoints)}
                            {preview ? "*" : ""}
                          </span>
                        </td>

                        <td
                          className="tabular-nums"
                          title={`Баллы CTF: ${row.ctfScore} / ${row.ctfNorm ?? headerCtfNorm} (${formatCommaDecimal(row.cPercent)}%)`}
                        >
                          <div
                            className={cn(
                              "text-[12.5px] font-semibold",
                              isZeroValue(row.ctfCoeff) && "gb-is-zero",
                            )}
                          >
                            {formatCommaDecimal(row.ctfCoeff)}
                          </div>
                          <div className="text-[11px] text-muted-foreground">{row.ctfScore} б.</div>
                        </td>

                        {showToken && (
                          <td>
                            {editable && draft ? (
                              <div
                                className="relative inline-flex justify-center"
                                ref={
                                  tokenPopoverStudentId === row.studentId
                                    ? tokenPopoverRef
                                    : undefined
                                }
                              >
                                <button
                                  type="button"
                                  aria-label={`Токен — ${row.fullName}`}
                                  aria-expanded={tokenPopoverStudentId === row.studentId}
                                  title={
                                    hasToken
                                      ? `Токен: ${draft.token.trim()}`
                                      : "Добавить токен студенту"
                                  }
                                  className={cn(
                                    "gb-token-btn",
                                    hasToken && "gb-token-btn--active",
                                  )}
                                  onClick={() =>
                                    setTokenPopoverStudentId((curr) =>
                                      curr === row.studentId ? null : row.studentId,
                                    )
                                  }
                                >
                                  <KeyRound className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  {hasToken && <span>Актив.</span>}
                                </button>
                                {tokenPopoverStudentId === row.studentId && (
                                  <div
                                    className={cn(
                                      "gb-token-popover",
                                      openPopoverUp
                                        ? "gb-token-popover--up"
                                        : "gb-token-popover--down",
                                    )}
                                  >
                                    <label className="block text-[11px] font-semibold text-muted-foreground">
                                      Токен студента
                                    </label>
                                    <div className="mt-1.5 flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        autoFocus
                                        maxLength={64}
                                        className="ui-input h-8 min-h-0 flex-1 px-2 py-1 font-mono text-xs"
                                        value={draft.token}
                                        placeholder="Введите токен..."
                                        aria-label={`Значение токена — ${row.fullName}`}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            e.preventDefault();
                                            setTokenPopoverStudentId(null);
                                          }
                                        }}
                                        onChange={(e) =>
                                          updateDraftField(row.studentId, (prev) => ({
                                            ...prev,
                                            token: e.target.value,
                                          }))
                                        }
                                      />
                                      {hasToken && (
                                        <button
                                          type="button"
                                          title="Скопировать токен"
                                          aria-label="Скопировать токен"
                                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-border bg-surface text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                                          onClick={() => {
                                            void navigator.clipboard?.writeText(draft.token.trim());
                                            push({ title: "Токен скопирован", variant: "success" });
                                          }}
                                        >
                                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                        </button>
                                      )}
                                    </div>
                                    <div className="mt-2 flex items-center justify-between gap-2">
                                      {hasToken ? (
                                        <button
                                          type="button"
                                          className="text-[11px] font-medium text-danger hover:underline"
                                          onClick={() =>
                                            updateDraftField(row.studentId, (prev) => ({
                                              ...prev,
                                              token: "",
                                            }))
                                          }
                                        >
                                          Очистить
                                        </button>
                                      ) : (
                                        <span className="text-[11px] text-muted-foreground">
                                          Макс. 64 симв.
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        className="rounded px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/10"
                                        onClick={() => setTokenPopoverStudentId(null)}
                                      >
                                        Готово
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              row.token || ""
                            )}
                          </td>
                        )}

                        <td
                          className="gb-tint-perf tabular-nums"
                          title={preview ? "Предварительный расчёт до сохранения" : undefined}
                        >
                          <div className="gb-perf-wrap">
                            <span
                              className={cn(
                                "font-bold",
                                isZeroValue(displaySScore) && "gb-is-zero",
                              )}
                            >
                              {formatCommaDecimal(displaySScore)}%{preview ? "*" : ""}
                            </span>
                            <PerfProgressBar value={displaySScore} />
                          </div>
                        </td>

                        <td title={preview ? "Предварительный расчёт до сохранения" : undefined}>
                          <GradeBadge
                            grade={
                              preview
                                ? preview.cumulativeGrade
                                : (row.cumulativeGrade ?? row.grade)
                            }
                            isEligible={row.isEligible}
                            labsCount={rowLabsCount}
                            label="Оценка по накопительной системе"
                          />
                        </td>

                        <td className="tabular-nums">
                          {editable && draft ? (
                            <select
                              className="gb-exam-select"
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

                        <td>
                          <GradeBadge
                            grade={
                              preview
                                ? preview.finalGrade
                                : resolveFinalGrade(row, draft, editable)
                            }
                            isEligible={row.isEligible}
                            labsCount={rowLabsCount}
                            label="Итоговая оценка"
                          />
                        </td>

                        {editable && (
                          <td className="w-[102px]">
                            {isDirty ? (
                              <button
                                type="button"
                                className="gb-row-save-btn"
                                disabled={isSavingAll || savingStudentId === row.studentId}
                                onClick={() => void handleSaveRow(row.studentId)}
                              >
                                {savingStudentId === row.studentId ? "..." : "Сохранить"}
                              </button>
                            ) : (
                              <span
                                className="gb-row-saved"
                                title="Все изменения сохранены"
                                aria-label="Сохранено"
                              >
                                <Check className="h-4 w-4" aria-hidden="true" />
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>

              <tfoot>
                <tr>
                  <td className="gb-sticky-1" />
                  <td className="gb-sticky-2 text-left">MAX</td>
                  <td />
                  {labNumbers.map((labNum) => {
                    const maxVals = rows
                      .filter((r) => labNum <= resolveRowLabsCount(r))
                      .map((r) => resolveRowLabSpec(r, labNum).total);
                    return (
                      <td key={labNum}>
                        {maxVals.length > 0 ? formatRangeDecimal(maxVals) : "—"}
                      </td>
                    );
                  })}
                  <td className="gb-tint-lr">
                    {rows.length > 0
                      ? formatRangeDecimal(rows.map(resolveRowMaxLabScore))
                      : "143,00"}
                  </td>
                  {ktNumbers.map((ktNum) => {
                    const maxVals = rows
                      .filter((r) => ktNum <= resolveRowKtCount(r))
                      .map((r) => resolveRowMaxKtScore(r, ktNum));
                    return (
                      <td key={ktNum}>
                        {maxVals.length > 0 ? formatRangeDecimal(maxVals) : "—"}
                      </td>
                    );
                  })}
                  <td className="gb-tint-kt">
                    {rows.length > 0
                      ? formatRangeDecimal(rows.map((r) => r.maxTotalKt ?? 100))
                      : "100,00"}
                  </td>
                  <td className="gb-tint-tot">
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
                  <td>1,00</td>
                  {showToken && <td />}
                  <td className="gb-tint-perf">100,00%</td>
                  <td>5</td>
                  <td>5</td>
                  <td>5</td>
                  {editable && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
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

      {editable && hasDirtyRows && (
        <div role="status" className="gb-dirty-bar" data-testid="gradebook-dirty-bar">
          <div className="flex items-center gap-2">
            <span className="gb-dirty-dot" aria-hidden="true" />
            <span className="text-[13px] font-medium">
              Изменено строк: <strong>{dirtyStudentIds.length}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-8 min-h-0 px-3 text-xs"
              disabled={isSavingAll}
              onClick={() => {
                initDrafts(rows);
                setTokenPopoverStudentId(null);
                push({ title: "Изменения отменены", variant: "info" });
              }}
            >
              Отменить
            </Button>
            <button
              type="button"
              className="gb-dirty-save-btn"
              disabled={isSavingAll || savingStudentId !== null}
              onClick={() => void handleSaveAllDirty()}
            >
              {isSavingAll ? "Сохранение..." : "Сохранить все"}
            </button>
          </div>
        </div>
      )}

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
