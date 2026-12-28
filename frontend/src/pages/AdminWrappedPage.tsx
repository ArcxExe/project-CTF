import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Eye,
  RefreshCw,
  Save,
  Search,
  Settings,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { AudienceScopeFields } from "@/features/academic/ui/AudienceScopeFields";
import { WrappedStoryPlayer } from "@/features/wrapped/ui/WrappedStoryPlayer";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { studentsApi } from "@/shared/api/services/students";
import {
  wrappedApi,
  type WrappedConfig,
  type WrappedHallOfFame,
  type WrappedReport,
  type WrappedVisibilityScope,
} from "@/shared/api/services/wrapped";
import { cn } from "@/shared/lib/cn";
import type { VisibilityScope } from "@/shared/types/competition";
import type { Group, Stream, Student } from "@/shared/types/education";
import { Badge, type BadgeProps } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

type AdminWrappedTab = "settings" | "hall-of-fame" | "students";

interface WrappedFormState {
  enabled: boolean;
  periodTitle: string;
  periodFrom: string;
  periodTo: string;
  visibilityScope: WrappedVisibilityScope;
  targetFlowIds: string[];
  targetGroupIds: string[];
  includeCasino: boolean;
  showDashboardBanner: boolean;
  teacherNote: string;
}

const MAX_PERIOD_TITLE_LENGTH = 120;
const MAX_TEACHER_NOTE_LENGTH = 500;

const TABS: Array<{ id: AdminWrappedTab; label: string }> = [
  { id: "settings", label: "Настройки запуска" },
  { id: "hall-of-fame", label: "Зал славы" },
  { id: "students", label: "Просмотр по студентам" },
];

const selectClasses =
  "ui-input rounded-sm border border-border bg-surface px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring";

const STUDENT_STATUS_META: Record<
  Student["status"],
  { label: string; tone: NonNullable<BadgeProps["tone"]> }
> = {
  active: { label: "Активен", tone: "success" },
  blocked: { label: "Заблокирован", tone: "danger" },
  out_of_rating: { label: "Вне рейтинга", tone: "warning" },
  disqualified: { label: "Дисквалифицирован", tone: "danger" },
  pending_binding_verification: { label: "Ожидает привязки", tone: "info" },
};

const toAudienceScope = (scope: WrappedVisibilityScope): VisibilityScope =>
  scope === "SCOPED" ? "TARGETED" : "ALL";

const toWrappedScope = (scope: VisibilityScope): WrappedVisibilityScope =>
  scope === "TARGETED" ? "SCOPED" : "ALL";

const formatToLocalDateTime = (isoString?: string | null): string => {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
};

const resolveIsoFromLocal = (
  localValue: string,
  originalIso: string | null,
  originalLocal: string,
): { iso: string | null; invalid: boolean } => {
  const trimmed = localValue.trim();
  if (!trimmed) {
    return { iso: null, invalid: false };
  }
  if (trimmed === originalLocal && originalIso) {
    return { iso: originalIso, invalid: false };
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return { iso: null, invalid: true };
  }
  return { iso: parsed.toISOString(), invalid: false };
};

const formatDateTimeRu = (isoString?: string | null): string => {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatInt = (value: number | null | undefined): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "0";
  return Math.round(value).toLocaleString("ru-RU");
};

const formatDecimal = (value: number | null | undefined, digits = 1): string => {
  if (typeof value !== "number" || !Number.isFinite(value)) return "0";
  return value.toFixed(digits).replace(/\.0+$/, "");
};

const toFormState = (config: WrappedConfig): WrappedFormState => ({
  enabled: config.enabled,
  periodTitle: config.periodTitle ?? "",
  periodFrom: formatToLocalDateTime(config.periodFrom),
  periodTo: formatToLocalDateTime(config.periodTo),
  visibilityScope: config.visibilityScope,
  targetFlowIds: [...(config.targetFlowIds ?? [])],
  targetGroupIds: [...(config.targetGroupIds ?? [])],
  includeCasino: config.includeCasino,
  showDashboardBanner: config.showDashboardBanner,
  teacherNote: config.teacherNote ?? "",
});

const areStringSetsEqual = (left: string[], right: string[]): boolean => {
  if (left.length !== right.length) return false;
  const rightSet = new Set(right);
  return left.every((item) => rightSet.has(item));
};

const isFormDirty = (form: WrappedFormState, baseline: WrappedFormState | null): boolean => {
  if (!baseline) return false;
  return (
    form.enabled !== baseline.enabled ||
    form.periodTitle !== baseline.periodTitle ||
    form.periodFrom !== baseline.periodFrom ||
    form.periodTo !== baseline.periodTo ||
    form.visibilityScope !== baseline.visibilityScope ||
    form.includeCasino !== baseline.includeCasino ||
    form.showDashboardBanner !== baseline.showDashboardBanner ||
    form.teacherNote !== baseline.teacherNote ||
    !areStringSetsEqual(form.targetFlowIds, baseline.targetFlowIds) ||
    !areStringSetsEqual(form.targetGroupIds, baseline.targetGroupIds)
  );
};

export const AdminWrappedPage = () => {
  const { push } = useToastStore();
  const mountedRef = useRef(true);
  const hofRequestIdRef = useRef(0);
  const previewRequestIdRef = useRef(0);
  const previewTriggerRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Partial<Record<AdminWrappedTab, HTMLButtonElement | null>>>({});

  const [activeTab, setActiveTab] = useState<AdminWrappedTab>("settings");

  // Base data (config + academic scopes)
  const [config, setConfig] = useState<WrappedConfig | null>(null);
  const [form, setForm] = useState<WrappedFormState>({
    enabled: false,
    periodTitle: "",
    periodFrom: "",
    periodTo: "",
    visibilityScope: "ALL",
    targetFlowIds: [],
    targetGroupIds: [],
    includeCasino: true,
    showDashboardBanner: true,
    teacherNote: "",
  });
  const [baselineForm, setBaselineForm] = useState<WrappedFormState | null>(null);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [isLoadingConfig, setIsLoadingConfig] = useState(true);
  const [configLoadError, setConfigLoadError] = useState<string | null>(null);
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Hall of Fame tab
  const [hofFlowId, setHofFlowId] = useState("");
  const [hofGroupId, setHofGroupId] = useState("");
  const [hallOfFame, setHallOfFame] = useState<WrappedHallOfFame | null>(null);
  const [isLoadingHof, setIsLoadingHof] = useState(false);
  const [hofError, setHofError] = useState<string | null>(null);

  // Students preview tab
  const [students, setStudents] = useState<Student[]>([]);
  const [hasLoadedStudents, setHasLoadedStudents] = useState(false);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [studentSearch, setStudentSearch] = useState("");
  const [studentFlowFilter, setStudentFlowFilter] = useState("");
  const [studentGroupFilter, setStudentGroupFilter] = useState("");

  // Student wrapped preview overlay
  const [previewStudent, setPreviewStudent] = useState<{ id: string; fullName: string } | null>(
    null,
  );
  const [previewReport, setPreviewReport] = useState<WrappedReport | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isPreviewOpen = previewStudent !== null || previewReport !== null;

  const loadConfigAndScopes = useCallback(async () => {
    setIsLoadingConfig(true);
    setConfigLoadError(null);
    setFormError(null);
    try {
      const [loadedConfig, streamItems, groupItems] = await Promise.all([
        wrappedApi.getConfig(),
        streamsApi.getAll(),
        groupsApi.getAll(),
      ]);
      if (!mountedRef.current) {
        return;
      }
      const nextForm = toFormState(loadedConfig);
      setConfig(loadedConfig);
      setForm(nextForm);
      setBaselineForm(nextForm);
      setStreams(streamItems);
      setGroups(groupItems);
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      const message =
        error instanceof Error ? error.message : "Не удалось загрузить настройки CTF Wrapped";
      setConfigLoadError(message);
      push({ title: message, variant: "error" });
    } finally {
      if (mountedRef.current) {
        setIsLoadingConfig(false);
      }
    }
  }, [push]);

  useEffect(() => {
    void loadConfigAndScopes();
  }, [loadConfigAndScopes]);

  const loadHallOfFame = useCallback(
    async (flowId: string, groupId: string) => {
      const requestId = hofRequestIdRef.current + 1;
      hofRequestIdRef.current = requestId;
      setIsLoadingHof(true);
      setHofError(null);
      try {
        const params: { flowId?: string; groupId?: string } = {};
        if (flowId) {
          params.flowId = flowId;
        }
        if (groupId) {
          params.groupId = groupId;
        }
        const data = await wrappedApi.getHallOfFame(params);
        if (!mountedRef.current || hofRequestIdRef.current !== requestId) {
          return;
        }
        setHallOfFame(data);
      } catch (error) {
        if (!mountedRef.current || hofRequestIdRef.current !== requestId) {
          return;
        }
        const message =
          error instanceof Error ? error.message : "Не удалось загрузить Зал славы";
        setHofError(message);
      } finally {
        if (mountedRef.current && hofRequestIdRef.current === requestId) {
          setIsLoadingHof(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (activeTab === "hall-of-fame") {
      void loadHallOfFame(hofFlowId, hofGroupId);
    }
  }, [activeTab, hofFlowId, hofGroupId, loadHallOfFame]);

  const loadStudents = useCallback(async () => {
    setIsLoadingStudents(true);
    setStudentsError(null);
    try {
      const items = await studentsApi.getAll();
      if (!mountedRef.current) {
        return;
      }
      setStudents(items);
      setHasLoadedStudents(true);
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      const message =
        error instanceof Error ? error.message : "Не удалось загрузить список студентов";
      setStudentsError(message);
    } finally {
      if (mountedRef.current) {
        setIsLoadingStudents(false);
      }
    }
  }, []);

  useEffect(() => {
    if (activeTab === "students" && !hasLoadedStudents && !isLoadingStudents && !studentsError) {
      void loadStudents();
    }
  }, [activeTab, hasLoadedStudents, isLoadingStudents, studentsError, loadStudents]);

  const closePreview = useCallback(() => {
    previewRequestIdRef.current += 1;
    setPreviewStudent(null);
    setPreviewReport(null);
    setPreviewError(null);
    setIsLoadingPreview(false);
  }, []);

  const openStudentPreview = useCallback(async (studentId: string, fullName: string) => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && !active.closest('[role="dialog"]')) {
      previewTriggerRef.current = active;
    }
    const requestId = previewRequestIdRef.current + 1;
    previewRequestIdRef.current = requestId;
    setPreviewStudent({ id: studentId, fullName });
    setPreviewReport(null);
    setPreviewError(null);
    setIsLoadingPreview(true);
    try {
      const report = await wrappedApi.getStudentWrapped(studentId);
      if (!mountedRef.current || previewRequestIdRef.current !== requestId) {
        return;
      }
      setPreviewReport(report);
    } catch (error) {
      if (!mountedRef.current || previewRequestIdRef.current !== requestId) {
        return;
      }
      const message =
        error instanceof Error ? error.message : "Не удалось загрузить Wrapped студента";
      setPreviewError(message);
    } finally {
      if (mountedRef.current && previewRequestIdRef.current === requestId) {
        setIsLoadingPreview(false);
      }
    }
  }, []);

  const dirty = useMemo(() => isFormDirty(form, baselineForm), [form, baselineForm]);

  const handleSaveConfig = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const trimmedTitle = form.periodTitle.trim();
    if (!trimmedTitle) {
      setFormError("Укажите название периода.");
      return;
    }

    const fromResult = resolveIsoFromLocal(
      form.periodFrom,
      config?.periodFrom ?? null,
      baselineForm?.periodFrom ?? "",
    );
    const toResult = resolveIsoFromLocal(
      form.periodTo,
      config?.periodTo ?? null,
      baselineForm?.periodTo ?? "",
    );

    if (fromResult.invalid || toResult.invalid) {
      setFormError("Проверьте корректность дат начала и окончания периода.");
      return;
    }

    if (
      fromResult.iso &&
      toResult.iso &&
      new Date(fromResult.iso).getTime() > new Date(toResult.iso).getTime()
    ) {
      setFormError("Дата начала периода не может быть позже даты окончания.");
      return;
    }

    const trimmedNote = form.teacherNote.trim();
    const payload = {
      enabled: form.enabled,
      periodTitle: trimmedTitle,
      periodFrom: fromResult.iso,
      periodTo: toResult.iso,
      visibilityScope: form.visibilityScope,
      targetFlowIds: form.visibilityScope === "SCOPED" ? form.targetFlowIds : [],
      targetGroupIds: form.visibilityScope === "SCOPED" ? form.targetGroupIds : [],
      includeCasino: form.includeCasino,
      showDashboardBanner: form.showDashboardBanner,
      teacherNote: trimmedNote.length > 0 ? trimmedNote : null,
    };

    setIsSavingConfig(true);
    try {
      const saved = await wrappedApi.updateConfig(payload);
      if (!mountedRef.current) {
        return;
      }
      const nextForm = toFormState(saved);
      setConfig(saved);
      setForm(nextForm);
      setBaselineForm(nextForm);
      push({ title: "Настройки CTF Wrapped сохранены", variant: "success" });
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      const message =
        error instanceof Error ? error.message : "Не удалось сохранить настройки CTF Wrapped";
      setFormError(message);
      push({ title: message, variant: "error" });
    } finally {
      if (mountedRef.current) {
        setIsSavingConfig(false);
      }
    }
  };

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const currentIndex = TABS.findIndex((tab) => tab.id === activeTab);
    if (currentIndex === -1) return;

    let nextIndex = -1;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = TABS.length - 1;
    }

    if (nextIndex !== -1) {
      event.preventDefault();
      const nextTabId = TABS[nextIndex].id;
      setActiveTab(nextTabId);
      tabRefs.current[nextTabId]?.focus();
    }
  };

  const groupStreamById = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of groups) {
      if (group.streamId) {
        map.set(group.id, group.streamId);
      }
    }
    return map;
  }, [groups]);

  const hofGroupOptions = useMemo(() => {
    if (!hofFlowId) return groups;
    return groups.filter((group) => group.streamId === hofFlowId);
  }, [groups, hofFlowId]);

  const studentGroupOptions = useMemo(() => {
    if (!studentFlowFilter) return groups;
    return groups.filter((group) => group.streamId === studentFlowFilter);
  }, [groups, studentFlowFilter]);

  const filteredStudents = useMemo(() => {
    const query = studentSearch.trim().toLowerCase();
    return students
      .filter((student) => {
        if (studentFlowFilter) {
          const studentFlowId =
            student.streamId || (student.groupId ? groupStreamById.get(student.groupId) : undefined);
          if (studentFlowId !== studentFlowFilter) {
            return false;
          }
        }
        if (studentGroupFilter && student.groupId !== studentGroupFilter) {
          return false;
        }
        if (!query) {
          return true;
        }
        return (
          student.fullName.toLowerCase().includes(query) ||
          student.nickname.toLowerCase().includes(query) ||
          student.email.toLowerCase().includes(query) ||
          (student.studentCode ?? "").toLowerCase().includes(query) ||
          student.group.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "ru"));
  }, [students, studentFlowFilter, studentGroupFilter, studentSearch, groupStreamById]);

  const renderTabIcon = (tabId: AdminWrappedTab) => {
    if (tabId === "settings") {
      return <Settings className="h-4 w-4" aria-hidden="true" />;
    }
    if (tabId === "hall-of-fame") {
      return <Trophy className="h-4 w-4" aria-hidden="true" />;
    }
    return <Users className="h-4 w-4" aria-hidden="true" />;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="CTF Wrapped"
        subtitle="Управление кампанией итогов семестра, Зал славы и предпросмотр историй студентов."
        actions={
          config ? (
            <Badge tone={config.enabled ? "success" : "neutral"}>
              {config.enabled ? "Доступ открыт" : "Доступ закрыт"}
            </Badge>
          ) : undefined
        }
      />

      <div
        role="tablist"
        aria-label="Разделы CTF Wrapped"
        onKeyDown={handleTabKeyDown}
        className="flex flex-wrap gap-1 border-b border-border"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(element) => {
                tabRefs.current[tab.id] = element;
              }}
              id={`wrapped-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`wrapped-panel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "-mb-px inline-flex min-h-[42px] items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {renderTabIcon(tab.id)}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Settings */}
      {activeTab === "settings" && (
        <div
          id="wrapped-panel-settings"
          role="tabpanel"
          aria-labelledby="wrapped-tab-settings"
        >
          {isLoadingConfig ? (
            <Card>
              <Loader label="Загрузка настроек CTF Wrapped..." />
            </Card>
          ) : configLoadError ? (
            <Card className="space-y-3 text-center">
              <p className="text-sm text-danger">{configLoadError}</p>
              <div className="flex justify-center">
                <Button type="button" variant="secondary" onClick={() => void loadConfigAndScopes()}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Повторить</span>
                </Button>
              </div>
            </Card>
          ) : (
            <form onSubmit={handleSaveConfig} className="space-y-4">
              <Card className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                      <h2 className="text-base font-semibold text-foreground">
                        Параметры кампании
                      </h2>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Настройте доступность историй, период расчёта и содержимое слайдов.
                    </p>
                  </div>
                  {config?.updatedAt && (
                    <span className="text-xs text-muted-foreground">
                      Обновлено: {formatDateTimeRu(config.updatedAt)}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border bg-muted/30 p-3.5 transition-colors hover:bg-surface-hover">
                    <input
                      type="checkbox"
                      className="mt-0.5 shrink-0"
                      checked={form.enabled}
                      onChange={(e) => setForm((prev) => ({ ...prev, enabled: e.target.checked }))}
                    />
                    <span className="min-w-0 space-y-0.5">
                      <span className="block text-sm font-medium text-foreground">
                        Открыть доступ студентам
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        Студенты из выбранной аудитории смогут открыть свой Wrapped.
                      </span>
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border bg-muted/30 p-3.5 transition-colors hover:bg-surface-hover">
                    <input
                      type="checkbox"
                      className="mt-0.5 shrink-0"
                      checked={form.includeCasino}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, includeCasino: e.target.checked }))
                      }
                    />
                    <span className="min-w-0 space-y-0.5">
                      <span className="block text-sm font-medium text-foreground">
                        Включить слайды казино «Додеп»
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        Добавляет игровую статистику в истории и Зал славы.
                      </span>
                    </span>
                  </label>

                  <label className="flex cursor-pointer items-start gap-3 rounded-sm border border-border bg-muted/30 p-3.5 transition-colors hover:bg-surface-hover">
                    <input
                      type="checkbox"
                      className="mt-0.5 shrink-0"
                      checked={form.showDashboardBanner}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, showDashboardBanner: e.target.checked }))
                      }
                    />
                    <span className="min-w-0 space-y-0.5">
                      <span className="block text-sm font-medium text-foreground">
                        Показывать баннер на дашборде
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        Отображает приглашение открыть итоги на главной студента.
                      </span>
                    </span>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="md:col-span-1">
                    <Input
                      label="Название периода"
                      value={form.periodTitle}
                      maxLength={MAX_PERIOD_TITLE_LENGTH}
                      placeholder="Например: Осень 2026"
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, periodTitle: e.target.value }))
                      }
                    />
                  </div>
                  <Input
                    label="Начало периода"
                    type="datetime-local"
                    value={form.periodFrom}
                    onChange={(e) => setForm((prev) => ({ ...prev, periodFrom: e.target.value }))}
                  />
                  <Input
                    label="Окончание периода"
                    type="datetime-local"
                    value={form.periodTo}
                    onChange={(e) => setForm((prev) => ({ ...prev, periodTo: e.target.value }))}
                  />
                </div>

                <div className="space-y-2">
                  <AudienceScopeFields
                    visibilityScope={toAudienceScope(form.visibilityScope)}
                    targetFlowIds={form.targetFlowIds}
                    targetGroupIds={form.targetGroupIds}
                    streams={streams}
                    groups={groups}
                    onChange={(next) =>
                      setForm((prev) => ({
                        ...prev,
                        visibilityScope: toWrappedScope(next.visibilityScope),
                        targetFlowIds: next.targetFlowIds,
                        targetGroupIds: next.targetGroupIds,
                      }))
                    }
                  />
                  {form.visibilityScope === "SCOPED" &&
                    form.targetFlowIds.length === 0 &&
                    form.targetGroupIds.length === 0 && (
                      <p className="text-xs text-warning">
                        Не выбран ни один поток или группа — при таком режиме Wrapped не откроется
                        ни одному студенту.
                      </p>
                    )}
                </div>

                <label className="ui-field">
                  <div className="flex items-center justify-between gap-2">
                    <span className="ui-field__label">Поздравление преподавателя</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {form.teacherNote.length} / {MAX_TEACHER_NOTE_LENGTH}
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={MAX_TEACHER_NOTE_LENGTH}
                    className="ui-input min-h-[88px] resize-y"
                    placeholder="Короткое напутствие или поздравление на финальном слайде..."
                    value={form.teacherNote}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, teacherNote: e.target.value }))
                    }
                  />
                </label>

                {formError && (
                  <p role="alert" className="text-sm text-danger">
                    {formError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={isSavingConfig}
                      onClick={() => void loadConfigAndScopes()}
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      <span>Обновить</span>
                    </Button>
                    {dirty && baselineForm && (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={isSavingConfig}
                        onClick={() => {
                          setForm(baselineForm);
                          setFormError(null);
                        }}
                      >
                        Сбросить изменения
                      </Button>
                    )}
                  </div>

                  <Button type="submit" disabled={isSavingConfig}>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>{isSavingConfig ? "Сохраняем..." : "Сохранить настройки"}</span>
                  </Button>
                </div>
              </Card>
            </form>
          )}
        </div>
      )}

      {/* Tab 2: Hall of Fame */}
      {activeTab === "hall-of-fame" && (
        <div
          id="wrapped-panel-hall-of-fame"
          role="tabpanel"
          aria-labelledby="wrapped-tab-hall-of-fame"
          className="space-y-4"
        >
          <Card className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="ui-field min-w-0">
                <span className="ui-field__label">Поток</span>
                <select
                  className={selectClasses}
                  value={hofFlowId}
                  onChange={(e) => {
                    const nextFlowId = e.target.value;
                    setHofFlowId(nextFlowId);
                    if (
                      nextFlowId &&
                      hofGroupId &&
                      groupStreamById.get(hofGroupId) !== nextFlowId
                    ) {
                      setHofGroupId("");
                    }
                  }}
                >
                  <option value="">Все потоки</option>
                  {streams.map((stream) => (
                    <option key={stream.id} value={stream.id}>
                      {stream.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ui-field min-w-0">
                <span className="ui-field__label">Группа</span>
                <select
                  className={selectClasses}
                  value={hofGroupId}
                  onChange={(e) => setHofGroupId(e.target.value)}
                >
                  <option value="">Все группы</option>
                  {hofGroupOptions.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <Button
              type="button"
              variant="secondary"
              disabled={isLoadingHof}
              onClick={() => void loadHallOfFame(hofFlowId, hofGroupId)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Обновить</span>
            </Button>
          </Card>

          {isLoadingHof ? (
            <Card>
              <Loader label="Собираем Зал славы..." />
            </Card>
          ) : hofError ? (
            <Card className="space-y-3 text-center">
              <p className="text-sm text-danger">{hofError}</p>
              <div className="flex justify-center">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void loadHallOfFame(hofFlowId, hofGroupId)}
                >
                  Повторить
                </Button>
              </div>
            </Card>
          ) : hallOfFame ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                <Card className="p-3.5 sm:p-4">
                  <div className="text-xs text-muted-foreground">Студентов в выборке</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {formatInt(hallOfFame.studentsCount)}
                  </div>
                </Card>
                <Card className="p-3.5 sm:p-4">
                  <div className="text-xs text-muted-foreground">Решено CTF</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {formatInt(hallOfFame.summary.totalCtfSolves)}
                  </div>
                </Card>
                <Card className="p-3.5 sm:p-4">
                  <div className="text-xs text-muted-foreground">First Blood</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {formatInt(hallOfFame.summary.totalFirstBloods)}
                  </div>
                </Card>
                <Card className="p-3.5 sm:p-4">
                  <div className="text-xs text-muted-foreground">Зачтено лаб</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {formatInt(hallOfFame.summary.totalAcceptedLabs)}
                  </div>
                </Card>
                <Card className="p-3.5 sm:p-4">
                  <div className="text-xs text-muted-foreground">Средний S-балл</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {formatDecimal(hallOfFame.summary.avgSScore)}
                  </div>
                </Card>
                <Card className="p-3.5 sm:p-4">
                  <div className="text-xs text-muted-foreground">Средняя точность</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {formatDecimal(hallOfFame.summary.avgAccuracyPercent)}%
                  </div>
                </Card>
                {hallOfFame.includeCasino && (
                  <Card className="p-3.5 sm:p-4">
                    <div className="text-xs text-muted-foreground">Раундов «Додеп»</div>
                    <div className="mt-1 text-xl font-bold tabular-nums text-foreground">
                      {formatInt(hallOfFame.summary.totalCasinoRounds)}
                    </div>
                  </Card>
                )}
                <Card className="p-3.5 sm:p-4">
                  <div className="text-xs text-muted-foreground">Качели баллов</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {formatInt(hallOfFame.summary.totalScoreSwingEvents)}
                  </div>
                </Card>
              </div>

              {hallOfFame.nominations.length === 0 ? (
                <Card className="py-10 text-center text-sm text-muted-foreground">
                  Для выбранного фильтра пока нет данных для номинаций.
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {hallOfFame.nominations.map((nomination) => (
                    <Card key={nomination.code} className="space-y-3">
                      <div className="flex items-center gap-2.5 border-b border-border pb-2.5">
                        <span className="text-2xl leading-none" aria-hidden="true">
                          {nomination.emoji || "🏆"}
                        </span>
                        <h3 className="min-w-0 truncate text-base font-semibold text-foreground">
                          {nomination.title}
                        </h3>
                      </div>

                      {nomination.leaders.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Пока без лидеров</p>
                      ) : (
                        <ol className="space-y-2">
                          {nomination.leaders.map((leader, idx) => (
                            <li
                              key={`${nomination.code}-${leader.studentId}`}
                              className="flex items-start justify-between gap-3 rounded-sm border border-border/70 bg-muted/25 px-3 py-2"
                            >
                              <div className="flex min-w-0 items-start gap-2.5">
                                <span
                                  className={cn(
                                    "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                                    idx === 0
                                      ? "bg-amber-500/20 text-warning"
                                      : "bg-muted text-muted-foreground",
                                  )}
                                >
                                  {idx + 1}
                                </span>
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void openStudentPreview(leader.studentId, leader.fullName)
                                    }
                                    className="block max-w-full truncate text-left text-sm font-medium text-foreground underline-offset-2 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    {leader.fullName}
                                  </button>
                                  <div className="truncate text-xs text-muted-foreground">
                                    {[leader.groupName, leader.detail].filter(Boolean).join(" · ") ||
                                      "Без группы"}
                                  </div>
                                </div>
                              </div>
                              <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-foreground">
                                {leader.formattedValue}
                              </span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </Card>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* Tab 3: Student Preview */}
      {activeTab === "students" && (
        <div
          id="wrapped-panel-students"
          role="tabpanel"
          aria-labelledby="wrapped-tab-students"
          className="space-y-4"
        >
          <Card className="space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
              <div className="md:col-span-6">
                <div className="relative">
                  <Input
                    label="Поиск студента"
                    placeholder="Поиск по ФИО, логину, коду или группе..."
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    className="pl-9"
                  />
                  <Search
                    className="pointer-events-none absolute bottom-2.5 left-3 h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <label className="ui-field min-w-0 md:col-span-3">
                <span className="ui-field__label">Поток</span>
                <select
                  className={selectClasses}
                  value={studentFlowFilter}
                  onChange={(e) => {
                    const nextFlowId = e.target.value;
                    setStudentFlowFilter(nextFlowId);
                    if (
                      nextFlowId &&
                      studentGroupFilter &&
                      groupStreamById.get(studentGroupFilter) !== nextFlowId
                    ) {
                      setStudentGroupFilter("");
                    }
                  }}
                >
                  <option value="">Все потоки</option>
                  {streams.map((stream) => (
                    <option key={stream.id} value={stream.id}>
                      {stream.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ui-field min-w-0 md:col-span-3">
                <span className="ui-field__label">Группа</span>
                <select
                  className={selectClasses}
                  value={studentGroupFilter}
                  onChange={(e) => setStudentGroupFilter(e.target.value)}
                >
                  <option value="">Все группы</option>
                  {studentGroupOptions.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="tabular-nums">
                Найдено студентов: {filteredStudents.length}
                {students.length !== filteredStudents.length ? ` из ${students.length}` : ""}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isLoadingStudents}
                onClick={() => void loadStudents()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Обновить список</span>
              </Button>
            </div>
          </Card>

          {isLoadingStudents ? (
            <Card>
              <Loader label="Загрузка списка студентов..." />
            </Card>
          ) : studentsError ? (
            <Card className="space-y-3 text-center">
              <p className="text-sm text-danger">{studentsError}</p>
              <div className="flex justify-center">
                <Button type="button" variant="secondary" onClick={() => void loadStudents()}>
                  Повторить
                </Button>
              </div>
            </Card>
          ) : filteredStudents.length === 0 ? (
            <Card className="py-10 text-center text-sm text-muted-foreground">
              Студенты по заданным фильтрам не найдены.
            </Card>
          ) : (
            <Card className="overflow-hidden p-0 sm:p-0">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <th className="px-4 py-3">Студент</th>
                      <th className="px-4 py-3">Группа / Поток</th>
                      <th className="px-4 py-3">Статус</th>
                      <th className="px-4 py-3 text-right">Предпросмотр</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredStudents.map((student) => {
                      const statusMeta = STUDENT_STATUS_META[student.status] ?? {
                        label: student.status,
                        tone: "neutral" as const,
                      };
                      const isOpeningThis = isLoadingPreview && previewStudent?.id === student.id;
                      return (
                        <tr
                          key={student.id}
                          className="transition-colors hover:bg-surface-hover/60"
                        >
                          <td className="px-4 py-3">
                            <div className="font-medium text-foreground">{student.fullName}</div>
                            {(student.nickname || student.studentCode) && (
                              <div className="text-xs text-muted-foreground">
                                {[student.nickname, student.studentCode]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="text-foreground">{student.group || "Без группы"}</div>
                            <div className="text-xs text-muted-foreground">
                              {student.stream || "Без потока"}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={isOpeningThis}
                              onClick={() =>
                                void openStudentPreview(student.id, student.fullName)
                              }
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{isOpeningThis ? "Загрузка..." : "Открыть Wrapped"}</span>
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Modal while fetching or on error before launching fullscreen player */}
      <Modal
        open={isPreviewOpen && !previewReport}
        title={previewStudent ? `Wrapped: ${previewStudent.fullName}` : "Предпросмотр Wrapped"}
        onClose={closePreview}
      >
        {isLoadingPreview ? (
          <Loader label="Собираем историю студента..." />
        ) : previewError ? (
          <div className="space-y-4">
            <p role="alert" className="text-sm text-danger">
              {previewError}
            </p>
            <div className="flex justify-end gap-2">
              {previewStudent && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    void openStudentPreview(previewStudent.id, previewStudent.fullName)
                  }
                >
                  Повторить
                </Button>
              )}
              <Button type="button" onClick={closePreview}>
                Закрыть
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Fullscreen Radix Dialog overlay for WrappedStoryPlayer preview */}
      <Dialog.Root
        open={previewReport !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            closePreview();
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm" />
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              const trigger = previewTriggerRef.current;
              previewTriggerRef.current = null;
              if (trigger && trigger.isConnected) {
                event.preventDefault();
                trigger.focus();
              }
            }}
            className="fixed left-1/2 top-1/2 z-50 max-h-[95dvh] w-[calc(100vw-24px)] max-w-4xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto focus:outline-none sm:w-[calc(100vw-48px)]"
          >
            <Dialog.Title className="sr-only">
              {previewReport ? `Предпросмотр Wrapped: ${previewReport.fullName}` : "Предпросмотр Wrapped"}
            </Dialog.Title>
            {previewReport && (
              <WrappedStoryPlayer
                report={previewReport}
                isAdminPreview
                onClose={closePreview}
              />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
};
