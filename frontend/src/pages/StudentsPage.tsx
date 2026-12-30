import { useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  AlertTriangle,
  Ban,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  FlaskConical,
  KeyRound,
  MessageSquare,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShieldX,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  Link,
  UNSAFE_LocationContext as LocationContext,
  UNSAFE_NavigationContext as NavigationContext,
} from "react-router-dom";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { AcademicResetModal } from "@/features/academic/ui/AcademicResetModal";
import { useAuthStore } from "@/features/auth/model/authStore";
import {
  PortalDropdown,
  PortalMenuItem,
  PortalMenuSeparator,
} from "@/features/students/ui/PortalDropdown";
import { authApi } from "@/shared/api/services/auth";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { studentsApi, type StudentBulkAction } from "@/shared/api/services/students";
import { cn } from "@/shared/lib/cn";
import type { Group, Stream, Student } from "@/shared/types/education";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { DataTable, type RowKey } from "@/shared/ui/DataTable/DataTable";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;
const DEFAULT_PAGE_SIZE = 50;

type KpiQuickFilter = "all" | "active" | "attention";

const parsePageSize = (value: string | null): number => {
  const num = Number(value);
  return PAGE_SIZE_OPTIONS.includes(num as (typeof PAGE_SIZE_OPTIONS)[number])
    ? num
    : DEFAULT_PAGE_SIZE;
};

const pluralizeRu = (count: number, one: string, few: string, many: string): string => {
  const abs = Math.abs(count) % 100;
  const last = abs % 10;
  if (abs >= 11 && abs <= 19) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
};

const needsAttention = (student: Student): boolean => {
  const group = student.group?.trim();
  const hasNoGroup = !group || group === "Без группы";
  const hasNoPair = student.pairNumber == null;
  const hasNoNickname = !student.nickname?.trim();
  return hasNoGroup || hasNoPair || hasNoNickname;
};

const getStudentInitials = (student: Pick<Student, "firstName" | "lastName" | "fullName">): string => {
  const last = student.lastName?.trim();
  const first = student.firstName?.trim();
  if (last && first) {
    return `${last[0]}${first[0]}`.toUpperCase();
  }
  const parts = student.fullName?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return "СТ";
};

const ICON_ACTION_CLASS =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface SafeLinkProps {
  to: string;
  className?: string;
  title?: string;
  "aria-label"?: string;
  children: ReactNode;
}

const SafeLink = ({ to, className, title, "aria-label": ariaLabel, children }: SafeLinkProps) => {
  const locationCtx = useContext(LocationContext);
  if (!locationCtx) {
    return (
      <a href={to} className={className} title={title} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }
  return (
    <Link to={to} className={className} title={title} aria-label={ariaLabel}>
      {children}
    </Link>
  );
};

const STUDENT_STATUS_LABELS: Record<string, string> = {
  active: "Активен",
  blocked: "Заблокирован",
  out_of_rating: "Вне рейтинга",
  disqualified: "Дисквалифицирован",
  pending_binding_verification: "Ожидает подтверждения",
  pending_verification: "Ожидает подтверждения",
  pending: "Ожидает подтверждения",
};

const SELECTABLE_STATUS_OPTIONS: Array<{
  value: "active" | "out_of_rating" | "blocked" | "disqualified";
  label: string;
  dotClass: string;
}> = [
  { value: "active", label: "Активен", dotClass: "bg-success" },
  { value: "out_of_rating", label: "Вне рейтинга", dotClass: "bg-primary" },
  { value: "blocked", label: "Заблокирован", dotClass: "bg-danger" },
  { value: "disqualified", label: "Дисквалифицирован", dotClass: "bg-danger" },
];

const getStudentStatusLabel = (status: string): string =>
  STUDENT_STATUS_LABELS[status] ?? status;

const getStudentStatusTone = (status: string): "success" | "danger" | "warning" | "info" => {
  if (status === "active") return "success";
  if (status === "blocked" || status === "disqualified") return "danger";
  if (
    status === "pending_binding_verification" ||
    status === "pending_verification" ||
    status === "pending"
  ) {
    return "warning";
  }
  return "info";
};

const STATUS_PILL_CLASSES: Record<"success" | "danger" | "warning" | "info", string> = {
  success: "bg-emerald-500/[0.12] text-success border-emerald-500/25 hover:bg-emerald-500/[0.18]",
  danger: "bg-red-500/[0.12] text-danger border-red-500/25 hover:bg-red-500/[0.18]",
  warning: "bg-amber-500/[0.14] text-warning border-amber-500/30 hover:bg-amber-500/[0.2]",
  info: "bg-blue-500/[0.12] text-primary border-blue-500/25 hover:bg-blue-500/[0.18]",
};

const STATUS_DOT_CLASSES: Record<"success" | "danger" | "warning" | "info", string> = {
  success: "bg-success",
  danger: "bg-danger",
  warning: "bg-warning",
  info: "bg-primary",
};

const formatCodeOrToken = (student: Pick<Student, "studentCode" | "tokenInfo">): string => {
  const code = student.studentCode?.trim();
  const token = student.tokenInfo?.trim();
  if (code && token && code.toLowerCase() !== token.toLowerCase()) {
    return `${code} / ${token}`;
  }
  return code || token || "—";
};

const copyTextToClipboard = async (text: string): Promise<void> => {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  document.body.removeChild(textarea);
};

export const StudentsPage = () => {
  const { currentUser } = useAuthStore();
  const isStrictAdmin = currentUser?.backendRole === "ADMIN";

  const [students, setStudents] = useState<Student[]>([]);
  const [pendingStudents, setPendingStudents] = useState<Student[]>([]);
  const [allGroups, setAllGroups] = useState<Group[]>([]);
  const [allStreams, setAllStreams] = useState<Stream[]>([]);
  const locationContext = useContext(LocationContext);
  const navigationContext = useContext(NavigationContext);
  const urlSearchString = locationContext?.location?.search ?? "";

  const urlParams = useMemo(() => new URLSearchParams(urlSearchString), [urlSearchString]);
  const urlSearch = urlParams.get("search") ?? "";
  const urlStream = urlParams.get("stream") ?? "";
  const urlGroup = urlParams.get("group") ?? "";
  const urlStatus = urlParams.get("status") ?? "";
  const urlPageSize = parsePageSize(urlParams.get("pageSize"));

  const prevUrlParamsRef = useRef(urlSearchString);
  const headerCheckboxRef = useRef<HTMLInputElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [search, setSearch] = useState(urlSearch);
  const [streamFilter, setStreamFilter] = useState(urlStream);
  const [groupFilter, setGroupFilter] = useState(urlGroup);
  const [statusFilter, setStatusFilter] = useState(urlStatus);
  const [kpiFilter, setKpiFilter] = useState<KpiQuickFilter>("all");
  const [pageSize, setPageSize] = useState<number>(urlPageSize);
  const [currentPage, setCurrentPage] = useState(1);
  const [copiedStudentId, setCopiedStudentId] = useState<string | null>(null);

  const syncUrlParams = useCallback(
    (next: {
      search: string;
      stream: string;
      group: string;
      status: string;
      pageSize: number;
    }) => {
      if (!locationContext || !navigationContext?.navigator) {
        return;
      }
      const params = new URLSearchParams(locationContext.location.search);
      const setOrDelete = (key: string, value: string) => {
        if (value) {
          params.set(key, value);
        } else {
          params.delete(key);
        }
      };
      setOrDelete("search", next.search);
      setOrDelete("stream", next.stream);
      setOrDelete("group", next.group);
      setOrDelete("status", next.status);
      if (next.pageSize !== DEFAULT_PAGE_SIZE) {
        params.set("pageSize", String(next.pageSize));
      } else {
        params.delete("pageSize");
      }
      const qs = params.toString();
      const targetSearch = qs ? `?${qs}` : "";
      if (targetSearch !== locationContext.location.search) {
        prevUrlParamsRef.current = targetSearch;
        navigationContext.navigator.replace(
          {
            pathname: locationContext.location.pathname,
            search: targetSearch,
            hash: locationContext.location.hash,
          },
          locationContext.location.state,
        );
      }
    },
    [locationContext, navigationContext],
  );

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    student: Student;
    nextStatus: string;
  } | null>(null);
  const [isStatusUpdating, setIsStatusUpdating] = useState(false);

  // Create Student Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [studentCode, setStudentCode] = useState("");
  const [groupId, setGroupId] = useState("");
  const [pairNumber, setPairNumber] = useState("");

  // Edit Student Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editFirstName, setEditFirstName] = useState("");
  const [editLastName, setEditLastName] = useState("");
  const [editMiddleName, setEditMiddleName] = useState("");
  const [editStudentCode, setEditStudentCode] = useState("");
  const [editGroupId, setEditGroupId] = useState("");
  const [editPairNumber, setEditPairNumber] = useState("");
  const [initialEditValues, setInitialEditValues] = useState({
    firstName: "",
    lastName: "",
    middleName: "",
    studentCode: "",
    groupId: "",
    pairNumber: "",
  });

  // Import Students / Gradebook Modal State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importGroupId, setImportGroupId] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  // Admin Reset Password Modal State
  const [resetTargetStudent, setResetTargetStudent] = useState<Student | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Bulk Selection State
  const [selectedKeys, setSelectedKeys] = useState<Set<RowKey>>(new Set());
  const [bulkStatusAction, setBulkStatusAction] = useState<Exclude<StudentBulkAction, "CHANGE_GROUP"> | null>(null);
  const [isBulkGroupOpen, setIsBulkGroupOpen] = useState(false);
  const [bulkTargetGroupId, setBulkTargetGroupId] = useState("");
  const [isBulkMutating, setIsBulkMutating] = useState(false);

  const { push } = useToastStore();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const isCreateDirty = Boolean(
    firstName || lastName || middleName || studentCode || groupId || pairNumber,
  );
  const isEditDirty =
    editFirstName !== initialEditValues.firstName ||
    editLastName !== initialEditValues.lastName ||
    editMiddleName !== initialEditValues.middleName ||
    editStudentCode !== initialEditValues.studentCode ||
    editGroupId !== initialEditValues.groupId ||
    editPairNumber !== initialEditValues.pairNumber;

  const loadData = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    Promise.all([
      studentsApi.getAll(),
      studentsApi.getPending(),
      groupsApi.getAll(),
      streamsApi.getAll(),
    ])
      .then(([allStudents, pending, fetchedGroups, fetchedStreams]) => {
        setStudents(allStudents);
        setPendingStudents(pending);
        setAllGroups(fetchedGroups);
        setAllStreams(fetchedStreams);
      })
      .catch((error: unknown) => {
        const message =
          error instanceof Error && error.message
            ? error.message
            : "Не удалось загрузить списки студентов";
        setLoadError(message);
        push({
          title: message,
          variant: "error",
        });
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [push]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (urlSearchString !== prevUrlParamsRef.current) {
      prevUrlParamsRef.current = urlSearchString;
      const params = new URLSearchParams(urlSearchString);
      setSearch(params.get("search") ?? "");
      setStreamFilter(params.get("stream") ?? "");
      setGroupFilter(params.get("group") ?? "");
      setStatusFilter(params.get("status") ?? "");
      setPageSize(parsePageSize(params.get("pageSize")));
    }
  }, [urlSearchString]);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedKeys(new Set());
  }, [search, streamFilter, groupFilter, statusFilter, kpiFilter, pageSize]);

  const handleCopyToken = async (student: Student) => {
    const value = student.tokenInfo?.trim() || student.studentCode?.trim();
    if (!value) return;
    try {
      await copyTextToClipboard(value);
      setCopiedStudentId(student.id);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedStudentId((prev) => (prev === student.id ? null : prev));
      }, 1500);
      push({ title: "Токен скопирован", variant: "success" });
    } catch {
      push({ title: "Не удалось скопировать токен", variant: "error" });
    }
  };

  const handleUpdateStatus = async (id: string, status: string) => {
    setIsStatusUpdating(true);
    try {
      await studentsApi.updateStatus(id, status);
      push({ title: "Статус обновлен", variant: "success" });
      loadData();
    } catch (e: unknown) {
      push({
        title: e instanceof Error ? e.message : "Ошибка обновления статуса",
        variant: "error",
      });
    } finally {
      setIsStatusUpdating(false);
    }
  };

  const handleInlineStatusChange = (student: Student, nextStatus: string) => {
    if (nextStatus === student.status) {
      return;
    }
    if (nextStatus === "blocked" || nextStatus === "disqualified") {
      setPendingStatusChange({ student, nextStatus });
      return;
    }
    void handleUpdateStatus(student.id, nextStatus);
  };

  const handleConfirmInlineStatusChange = async () => {
    if (!pendingStatusChange) {
      return;
    }
    await handleUpdateStatus(pendingStatusChange.student.id, pendingStatusChange.nextStatus);
    setPendingStatusChange(null);
  };

  const handleApprove = async (id: string) => {
    try {
      await studentsApi.approveStudent(id);
      push({ title: "Привязка учётной записи подтверждена", variant: "success" });
      loadData();
    } catch (e: unknown) {
      push({
        title: e instanceof Error ? e.message : "Не удалось подтвердить привязку",
        variant: "error",
      });
    }
  };

  const handleImportSubmit = async () => {
    if (!importFile) {
      push({ title: "Выберите файл .xlsx или .csv для импорта", variant: "error" });
      return;
    }
    setIsImporting(true);
    try {
      const res = await studentsApi.importStudents(importFile, importGroupId || undefined);
      push({
        title: `Импорт завершён: добавлено ${res?.importedCount ?? 0}, обновлено ${res?.updatedCount ?? 0}, ЛР: ${res?.labsImported ?? 0}, КТ: ${res?.ktImported ?? 0}`,
        variant: "success",
      });
      setIsImportModalOpen(false);
      setImportFile(null);
      loadData();
    } catch (e: unknown) {
      const errorMsg = e instanceof Error ? e.message : "Ошибка при импорте студентов";
      push({ title: errorMsg, variant: "error" });
    } finally {
      setIsImporting(false);
    }
  };

  const handleCreateStudent = async () => {
    try {
      await studentsApi.createStudent({
        firstName,
        lastName,
        middleName,
        studentCode,
        groupId: groupId || undefined,
        pairNumber: pairNumber ? Number(pairNumber) : null,
      });
      push({ title: "Студент успешно создан", variant: "success" });
      setIsCreateModalOpen(false);
      setFirstName("");
      setLastName("");
      setMiddleName("");
      setStudentCode("");
      setGroupId("");
      setPairNumber("");
      loadData();
    } catch (e: unknown) {
      push({
        title: e instanceof Error ? e.message : "Ошибка при создании студента",
        variant: "error",
      });
    }
  };

  const handleEditClick = (student: Student) => {
    const initial = {
      firstName: student.firstName ?? "",
      lastName: student.lastName ?? "",
      middleName: student.middleName ?? "",
      studentCode: student.studentCode ?? "",
      groupId: student.groupId ?? "",
      pairNumber: student.pairNumber != null ? String(student.pairNumber) : "",
    };
    setEditingStudentId(student.id);
    setEditFirstName(initial.firstName);
    setEditLastName(initial.lastName);
    setEditMiddleName(initial.middleName);
    setEditStudentCode(initial.studentCode);
    setEditGroupId(initial.groupId);
    setEditPairNumber(initial.pairNumber);
    setInitialEditValues(initial);
    setIsEditModalOpen(true);
  };

  const handleUpdateStudent = async () => {
    if (!editingStudentId) return;
    try {
      await studentsApi.updateStudent(editingStudentId, {
        firstName: editFirstName,
        lastName: editLastName,
        middleName: editMiddleName,
        studentCode: editStudentCode,
        groupId: editGroupId || undefined,
        pairNumber: editPairNumber ? Number(editPairNumber) : null,
      });
      push({ title: "Данные студента успешно обновлены", variant: "success" });
      setIsEditModalOpen(false);
      loadData();
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : "Ошибка при обновлении данных студента";
      push({ title: errMsg, variant: "error" });
    }
  };

  const handleConfirmDeleteStudent = async () => {
    if (!deleteTarget || isDeleting) {
      return;
    }
    setIsDeleting(true);
    try {
      await studentsApi.deleteStudent(deleteTarget.id);
      push({ title: "Студент успешно удален", variant: "success" });
      setDeleteTarget(null);
      loadData();
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : "Ошибка при удалении студента";
      push({ title: errMsg, variant: "error" });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleReject = async (id: string) => {
    try {
      await studentsApi.rejectStudent(id);
      push({ title: "Заявка на привязку отклонена", variant: "success" });
      loadData();
    } catch (e: unknown) {
      push({
        title: e instanceof Error ? e.message : "Не удалось отклонить заявку",
        variant: "error",
      });
    }
  };

  const executeBulkAction = async (action: Exclude<StudentBulkAction, "CHANGE_GROUP">) => {
    if (selectedKeys.size === 0 || isBulkMutating) {
      return;
    }
    setIsBulkMutating(true);
    const labelMap: Record<Exclude<StudentBulkAction, "CHANGE_GROUP">, string> = {
      BLOCK: "Заблокировано",
      UNBLOCK: "Разблокировано",
      SET_OUT_OF_RATING: "Переведено вне рейтинга",
      DISQUALIFY: "Дисквалифицировано",
      APPROVE_BINDING: "Подтверждено привязок",
      REJECT_BINDING: "Отклонено привязок",
    };
    try {
      const ids = Array.from(selectedKeys).map(String);
      const res = await studentsApi.bulkAction({ ids, action });
      const label = labelMap[action];
      push({
        title:
          res.skippedCount > 0
            ? `${label}: ${res.updatedCount}, пропущено: ${res.skippedCount}`
            : `${label}: ${res.updatedCount}`,
        variant: res.errors.length > 0 && res.updatedCount === 0 ? "error" : "success",
      });
      setBulkStatusAction(null);
      setSelectedKeys(new Set());
      loadData();
    } catch (e: unknown) {
      push({
        title: e instanceof Error ? e.message : "Не удалось выполнить массовую операцию",
        variant: "error",
      });
    } finally {
      setIsBulkMutating(false);
    }
  };

  const handleConfirmBulkStatus = async () => {
    if (!bulkStatusAction) {
      return;
    }
    await executeBulkAction(bulkStatusAction);
  };

  const handleBulkGroupSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!bulkTargetGroupId || selectedKeys.size === 0 || isBulkMutating) {
      return;
    }
    setIsBulkMutating(true);
    try {
      const ids = Array.from(selectedKeys).map(String);
      const res = await studentsApi.bulkAction({
        ids,
        action: "CHANGE_GROUP",
        groupId: bulkTargetGroupId,
      });
      push({
        title:
          res.skippedCount > 0
            ? `Переведено в группу: ${res.updatedCount}, пропущено: ${res.skippedCount}`
            : `Переведено в группу: ${res.updatedCount}`,
        variant: res.errors.length > 0 && res.updatedCount === 0 ? "error" : "success",
      });
      setIsBulkGroupOpen(false);
      setBulkTargetGroupId("");
      setSelectedKeys(new Set());
      loadData();
    } catch (e: unknown) {
      push({
        title: e instanceof Error ? e.message : "Не удалось перевести студентов",
        variant: "error",
      });
    } finally {
      setIsBulkMutating(false);
    }
  };

  const handleAdminPasswordReset = async (event: FormEvent) => {
    event.preventDefault();
    if (!resetTargetStudent?.userId) {
      return;
    }
    if (resetNewPassword.length < 8 || resetNewPassword.length > 72) {
      push({ title: "Пароль должен быть длиной от 8 до 72 символов", variant: "error" });
      return;
    }
    setIsResettingPassword(true);
    try {
      await authApi.adminResetPassword(resetTargetStudent.userId, resetNewPassword);
      push({
        title: `Пароль для ${resetTargetStudent.nickname || resetTargetStudent.fullName} обновлён`,
        variant: "success",
      });
      setResetTargetStudent(null);
      setResetNewPassword("");
    } catch (e: unknown) {
      push({
        title: e instanceof Error ? e.message : "Не удалось сбросить пароль",
        variant: "error",
      });
    } finally {
      setIsResettingPassword(false);
    }
  };

  const groupedGroups = useMemo(() => {
    const streamMap = new Map<string, string>();
    allStreams.forEach((s) => {
      streamMap.set(s.id, s.name);
    });

    const groupsByStream: Record<string, Group[]> = {};
    const ungrouped: Group[] = [];

    allGroups.forEach((group) => {
      if (group.streamId && streamMap.has(group.streamId)) {
        if (!groupsByStream[group.streamId]) {
          groupsByStream[group.streamId] = [];
        }
        groupsByStream[group.streamId].push(group);
      } else {
        ungrouped.push(group);
      }
    });

    const result: { streamId: string | null; streamName: string; groups: Group[] }[] = [];

    allStreams.forEach((stream) => {
      const groups = groupsByStream[stream.id] || [];
      if (groups.length > 0) {
        result.push({
          streamId: stream.id,
          streamName: stream.name,
          groups: groups.sort((a, b) => a.name.localeCompare(b.name)),
        });
      }
    });

    if (ungrouped.length > 0) {
      result.push({
        streamId: null,
        streamName: "Без потока",
        groups: ungrouped.sort((a, b) => a.name.localeCompare(b.name)),
      });
    }

    return result;
  }, [allGroups, allStreams]);

  const streams = useMemo(
    () => Array.from(new Set(students.map((s) => s.stream).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [students],
  );

  const groups = useMemo(
    () =>
      Array.from(
        new Set(
          students
            .filter((s) => (streamFilter ? s.stream === streamFilter : true))
            .map((s) => s.group)
            .filter(Boolean),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [students, streamFilter],
  );

  const kpiMetrics = useMemo(() => {
    const totalProfilesCount = students.length;
    const assignedGroupsCount = new Set(
      students
        .map((s) => s.group?.trim())
        .filter((g): g is string => Boolean(g) && g !== "Без группы"),
    ).size;
    const assignedStreamsCount = new Set(
      students
        .map((s) => s.stream?.trim())
        .filter((st): st is string => Boolean(st) && st !== "Без потока"),
    ).size;
    const activeProfilesCount = students.filter((s) => s.status === "active").length;
    const activeSharePercent =
      totalProfilesCount > 0 ? Math.round((activeProfilesCount / totalProfilesCount) * 100) : 0;
    const attentionProfilesCount = students.filter(needsAttention).length;

    return {
      totalProfilesCount,
      assignedGroupsCount,
      assignedStreamsCount,
      activeProfilesCount,
      activeSharePercent,
      attentionProfilesCount,
    };
  }, [students]);

  const filteredStudents = useMemo(
    () =>
      students.filter((student) => {
        const matchesSearch = [
          student.fullName,
          student.group,
          student.stream,
          student.nickname,
          student.studentCode,
          student.tokenInfo,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase());
        const matchesStream = streamFilter ? student.stream === streamFilter : true;
        const matchesGroup = groupFilter ? student.group === groupFilter : true;
        const matchesStatus = statusFilter ? student.status === statusFilter : true;
        const matchesKpi =
          kpiFilter === "attention"
            ? needsAttention(student)
            : kpiFilter === "active"
              ? student.status === "active"
              : true;
        return matchesSearch && matchesStream && matchesGroup && matchesStatus && matchesKpi;
      }),
    [search, streamFilter, groupFilter, statusFilter, kpiFilter, students],
  );

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedStudents = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredStudents.slice(start, start + pageSize);
  }, [filteredStudents, safePage, pageSize]);

  const pageKeys = useMemo(() => paginatedStudents.map((s) => s.id), [paginatedStudents]);
  const selectedOnPageCount = pageKeys.filter((k) => selectedKeys.has(k)).length;
  const allOnPageSelected = pageKeys.length > 0 && selectedOnPageCount === pageKeys.length;
  const isIndeterminate = selectedOnPageCount > 0 && selectedOnPageCount < pageKeys.length;

  useEffect(() => {
    if (headerCheckboxRef.current) {
      headerCheckboxRef.current.indeterminate = isIndeterminate;
    }
  }, [isIndeterminate]);

  const handleToggleAllOnPage = () => {
    if (pageKeys.length === 0) return;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        pageKeys.forEach((k) => next.delete(k));
      } else {
        pageKeys.forEach((k) => next.add(k));
      }
      return next;
    });
  };

  const handleToggleRow = (key: RowKey) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const isAllKpiActive = kpiFilter === "all" && !statusFilter;
  const isActiveKpiActive =
    kpiFilter === "active" || (kpiFilter === "all" && statusFilter === "active");
  const isAttentionKpiActive = kpiFilter === "attention";

  const hasAnyActiveFilter = Boolean(
    search || streamFilter || groupFilter || statusFilter || kpiFilter !== "all",
  );

  const handleResetFilters = () => {
    setSearch("");
    setStreamFilter("");
    setGroupFilter("");
    setStatusFilter("");
    setKpiFilter("all");
    syncUrlParams({
      search: "",
      stream: "",
      group: "",
      status: "",
      pageSize,
    });
  };

  const handleKpiAllClick = () => {
    setKpiFilter("all");
    setStatusFilter("");
    syncUrlParams({
      search,
      stream: streamFilter,
      group: groupFilter,
      status: "",
      pageSize,
    });
  };

  const handleKpiActiveClick = () => {
    const nextStatus = isActiveKpiActive ? "" : "active";
    setKpiFilter(nextStatus === "active" ? "active" : "all");
    setStatusFilter(nextStatus);
    syncUrlParams({
      search,
      stream: streamFilter,
      group: groupFilter,
      status: nextStatus,
      pageSize,
    });
  };

  const handleKpiAttentionClick = () => {
    if (isAttentionKpiActive) {
      setKpiFilter("all");
    } else {
      setKpiFilter("attention");
      setStatusFilter("");
      syncUrlParams({
        search,
        stream: streamFilter,
        group: groupFilter,
        status: "",
        pageSize,
      });
    }
  };

  if (isLoading) {
    return <Loader label="Загружаем списки..." />;
  }

  if (loadError) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Студенты"
          subtitle="Управление профилями, импорт ведомостей, распределение по группам, парам и статусам."
        />
        <Card>
          <div
            role="alert"
            className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
              <div className="space-y-1">
                <p className="m-0 text-sm font-semibold text-foreground">
                  Не удалось загрузить списки студентов
                </p>
                <p className="m-0 text-sm text-muted-foreground">{loadError}</p>
              </div>
            </div>
            <Button type="button" variant="secondary" onClick={loadData}>
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Повторить</span>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className={cn("space-y-5", selectedKeys.size > 0 && "pb-24")}>
      <PageHeader
        title="Студенты"
        subtitle="Управление профилями, импорт ведомостей, распределение по группам, парам и статусам."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setIsImportModalOpen(true)} variant="secondary">
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Импорт (.xlsx / .csv)</span>
            </Button>
            <Button onClick={() => setIsCreateModalOpen(true)}>
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Добавить студента</span>
            </Button>
            <PortalDropdown
              align="right"
              minWidth={220}
              ariaLabel="Дополнительные действия"
              trigger={({ ref, isOpen, toggle }) => (
                <button
                  ref={ref}
                  type="button"
                  aria-label="Дополнительные действия"
                  title="Дополнительные действия"
                  aria-haspopup="menu"
                  aria-expanded={isOpen}
                  onClick={toggle}
                  className={cn(
                    "inline-flex h-10 w-10 items-center justify-center rounded-sm border border-border bg-surface text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isOpen && "bg-surface-hover",
                  )}
                >
                  <MoreVertical className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            >
              {(close) => (
                <>
                  <PortalMenuItem
                    onClick={() => {
                      close();
                      loadData();
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span>Обновить список</span>
                  </PortalMenuItem>
                  <PortalMenuSeparator />
                  <PortalMenuItem
                    danger
                    onClick={() => {
                      close();
                      setIsResetModalOpen(true);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Очистить данные курса</span>
                  </PortalMenuItem>
                </>
              )}
            </PortalDropdown>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <button
          type="button"
          aria-pressed={isAllKpiActive}
          onClick={handleKpiAllClick}
          className={cn(
            "w-full rounded-md border bg-surface p-4 text-left shadow-soft transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5",
            isAllKpiActive ? "border-primary/50 ring-1 ring-primary/30" : "border-border",
          )}
        >
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">Профилей в курсе</span>
              <Users className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
            <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
              {kpiMetrics.totalProfilesCount}
            </strong>
            <Badge tone="info" className="w-fit tabular-nums">
              {kpiMetrics.assignedGroupsCount}{" "}
              {pluralizeRu(kpiMetrics.assignedGroupsCount, "группа", "группы", "групп")} ·{" "}
              {kpiMetrics.assignedStreamsCount}{" "}
              {pluralizeRu(kpiMetrics.assignedStreamsCount, "поток", "потока", "потоков")}
            </Badge>
          </div>
        </button>

        <button
          type="button"
          aria-pressed={isActiveKpiActive}
          onClick={handleKpiActiveClick}
          className={cn(
            "w-full rounded-md border bg-surface p-4 text-left shadow-soft transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5",
            isActiveKpiActive
              ? "border-success/60 bg-emerald-500/[0.04] ring-1 ring-success/35"
              : "border-border",
          )}
        >
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">Активные профили</span>
              <UserCheck className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
            <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
              {kpiMetrics.activeProfilesCount}
            </strong>
            <Badge tone="success" className="w-fit tabular-nums">
              {kpiMetrics.totalProfilesCount > 0
                ? `${kpiMetrics.activeSharePercent}% от курса`
                : "нет профилей"}
            </Badge>
          </div>
        </button>

        <button
          type="button"
          aria-pressed={isAttentionKpiActive}
          onClick={handleKpiAttentionClick}
          className={cn(
            "w-full rounded-md border bg-surface p-4 text-left shadow-soft transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5",
            isAttentionKpiActive
              ? "border-warning/60 bg-amber-500/[0.05] ring-1 ring-warning/35"
              : "border-border",
          )}
        >
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">Требуют внимания</span>
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </div>
            <strong className="text-3xl font-bold leading-none tracking-tight text-foreground tabular-nums">
              {kpiMetrics.attentionProfilesCount}
            </strong>
            <Badge tone="warning" className="w-fit">
              без группы, пары или ника
            </Badge>
          </div>
        </button>
      </div>

      <Modal
        open={isImportModalOpen}
        title="Импорт списка студентов / ведомости (.xlsx, .csv)"
        onClose={() => setIsImportModalOpen(false)}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void handleImportSubmit();
          }}
        >
          <p className="m-0 text-sm leading-relaxed text-muted-foreground">
            Поддерживаются таблицы Excel (
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              .xlsx
            </code>
            ) и{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              .csv
            </code>
            , включая ведомость <strong className="text-foreground">«Рейтинг»</strong> (колонки{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              № п/п
            </code>
            ,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              Пара
            </code>
            ,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              ФИО студента
            </code>
            ,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              ЛР 1..8
            </code>
            ,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              КТ 1..4
            </code>
            ,{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              Токен
            </code>
            ) и стандартные списки студентов. Строка{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              MAX
            </code>{" "}
            автоматически игнорируется.
          </p>
          <label className="ui-field">
            <span className="ui-field__label">
              Целевая учебная группа (если не указана в файле)
            </span>
            <select
              className="ui-input"
              value={importGroupId}
              onChange={(e) => setImportGroupId(e.target.value)}
            >
              <option value="">Определить из файла / Общая группа</option>
              {groupedGroups.map((grouping) => (
                <optgroup key={grouping.streamId || "no-stream"} label={grouping.streamName}>
                  {grouping.groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="ui-field">
            <span className="ui-field__label">Выберите файл (.xlsx или .csv)</span>
            <input
              type="file"
              accept=".xlsx,.csv"
              className="ui-input"
              onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => setIsImportModalOpen(false)}
            >
              Отмена
            </Button>
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={!importFile || isImporting}
            >
              {isImporting ? "Импортируем..." : "Импортировать"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={isCreateModalOpen}
        title="Создание студента"
        onClose={() => setIsCreateModalOpen(false)}
        isDirty={isCreateDirty}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void handleCreateStudent();
          }}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Имя"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
            <Input
              label="Фамилия"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
            />
            <Input
              label="Отчество"
              value={middleName}
              onChange={(e) => setMiddleName(e.target.value)}
            />
            <Input
              label="Код студента (ИСУ и т.п.)"
              value={studentCode}
              onChange={(e) => setStudentCode(e.target.value)}
              required
            />
            <Input
              label="Номер пары"
              type="number"
              min={1}
              placeholder="Пусто — индивидуально"
              value={pairNumber}
              onChange={(e) => setPairNumber(e.target.value)}
            />
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Академическая группа</span>
              <select
                className="ui-input"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
              >
                <option value="">Выберите группу</option>
                {groupedGroups.map((grouping) => (
                  <optgroup key={grouping.streamId || "no-stream"} label={grouping.streamName}>
                    {grouping.groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => setIsCreateModalOpen(false)}
            >
              Отмена
            </Button>
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={!firstName || !lastName || !studentCode}
            >
              Создать
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={isEditModalOpen}
        title="Редактирование студента"
        onClose={() => setIsEditModalOpen(false)}
        isDirty={isEditDirty}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void handleUpdateStudent();
          }}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Имя"
              value={editFirstName}
              onChange={(e) => setEditFirstName(e.target.value)}
              required
            />
            <Input
              label="Фамилия"
              value={editLastName}
              onChange={(e) => setEditLastName(e.target.value)}
              required
            />
            <Input
              label="Отчество"
              value={editMiddleName}
              onChange={(e) => setEditMiddleName(e.target.value)}
            />
            <Input
              label="Код студента (ИСУ и т.п.)"
              value={editStudentCode}
              onChange={(e) => setEditStudentCode(e.target.value)}
              required
            />
            <Input
              label="Номер пары"
              type="number"
              min={1}
              placeholder="Пусто — индивидуально"
              value={editPairNumber}
              onChange={(e) => setEditPairNumber(e.target.value)}
            />
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Академическая группа</span>
              <select
                className="ui-input"
                value={editGroupId}
                onChange={(e) => setEditGroupId(e.target.value)}
              >
                <option value="">Без группы (Вольнослушатель)</option>
                {groupedGroups.map((grouping) => (
                  <optgroup key={grouping.streamId || "no-stream"} label={grouping.streamName}>
                    {grouping.groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => setIsEditModalOpen(false)}
            >
              Отмена
            </Button>
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={!editFirstName || !editLastName || !editStudentCode}
            >
              Сохранить
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetTargetStudent)}
        title={`Сброс пароля: ${resetTargetStudent?.nickname || resetTargetStudent?.fullName || ""}`}
        onClose={() => {
          setResetTargetStudent(null);
          setResetNewPassword("");
        }}
        isDirty={Boolean(resetNewPassword)}
      >
        <form className="space-y-4" onSubmit={handleAdminPasswordReset}>
          <p className="m-0 text-sm text-muted-foreground">
            Установите новый временный пароль для привязанной учётной записи{" "}
            <strong className="text-foreground">
              {resetTargetStudent?.email || resetTargetStudent?.nickname}
            </strong>
            .
          </p>
          <Input
            label="Новый пароль"
            type="password"
            placeholder="От 8 до 72 символов"
            maxLength={72}
            value={resetNewPassword}
            onChange={(e) => setResetNewPassword(e.target.value)}
            required
          />
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => {
                setResetTargetStudent(null);
                setResetNewPassword("");
              }}
            >
              Отмена
            </Button>
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={isResettingPassword || resetNewPassword.length < 8}
            >
              {isResettingPassword ? "Сбрасываем..." : "Установить пароль"}
            </Button>
          </div>
        </form>
      </Modal>

      {pendingStudents.length > 0 && (
        <Card>
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-foreground tabular-nums">
              Ожидающие подтверждения ({pendingStudents.length})
            </h3>
            <DataTable
              columns={[
                { key: "fullName", title: "ФИО" },
                {
                  key: "studentCode",
                  title: "Код / Токен",
                  render: (s) => <span className="tabular-nums">{formatCodeOrToken(s)}</span>,
                },
                { key: "nickname", title: "Ник" },
                { key: "email", title: "Email" },
                { key: "group", title: "Группа" },
                {
                  key: "actions",
                  title: "Действия",
                  render: (s) => (
                    <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                      <Button
                        size="sm"
                        className="min-h-[40px] md:min-h-[34px]"
                        onClick={() => handleApprove(s.id)}
                      >
                        Подтвердить
                      </Button>
                      <Button
                        size="sm"
                        className="min-h-[40px] md:min-h-[34px]"
                        variant="danger"
                        onClick={() => handleReject(s.id)}
                      >
                        Отклонить
                      </Button>
                    </div>
                  ),
                },
              ]}
              rows={pendingStudents}
            />
          </div>
        </Card>
      )}

      <Card className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              aria-label="Поиск студентов"
              className="ui-input h-9 pl-9 text-sm"
              placeholder="ФИО, код, токен, группа, поток, ник..."
              value={search}
              onChange={(event) => {
                const nextSearch = event.target.value;
                setSearch(nextSearch);
                syncUrlParams({
                  search: nextSearch,
                  stream: streamFilter,
                  group: groupFilter,
                  status: statusFilter,
                  pageSize,
                });
              }}
            />
          </div>

          <select
            aria-label="Поток"
            className="ui-input h-9 w-auto min-w-[138px] text-sm"
            value={streamFilter}
            onChange={(e) => {
              const nextStream = e.target.value;
              setStreamFilter(nextStream);
              syncUrlParams({
                search,
                stream: nextStream,
                group: groupFilter,
                status: statusFilter,
                pageSize,
              });
            }}
          >
            <option value="">Все потоки</option>
            {streams.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Группа"
            className="ui-input h-9 w-auto min-w-[138px] text-sm"
            value={groupFilter}
            onChange={(e) => {
              const nextGroup = e.target.value;
              setGroupFilter(nextGroup);
              syncUrlParams({
                search,
                stream: streamFilter,
                group: nextGroup,
                status: statusFilter,
                pageSize,
              });
            }}
          >
            <option value="">Все группы</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            aria-label="Статус"
            className="ui-input h-9 w-auto min-w-[144px] text-sm"
            value={statusFilter}
            onChange={(e) => {
              const nextStatus = e.target.value;
              setStatusFilter(nextStatus);
              setKpiFilter(nextStatus === "active" ? "active" : "all");
              syncUrlParams({
                search,
                stream: streamFilter,
                group: groupFilter,
                status: nextStatus,
                pageSize,
              });
            }}
          >
            <option value="">Все статусы</option>
            <option value="active">Активен</option>
            <option value="pending_binding_verification">Ожидает подтверждения</option>
            <option value="blocked">Заблокирован</option>
            <option value="out_of_rating">Вне рейтинга</option>
            <option value="disqualified">Дисквалифицирован</option>
          </select>

          <select
            aria-label="На странице"
            className="ui-input h-9 w-auto min-w-[110px] text-sm"
            value={pageSize}
            onChange={(e) => {
              const nextSize = parsePageSize(e.target.value);
              setPageSize(nextSize);
              syncUrlParams({
                search,
                stream: streamFilter,
                group: groupFilter,
                status: statusFilter,
                pageSize: nextSize,
              });
            }}
          >
            {PAGE_SIZE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt} / стр.
              </option>
            ))}
          </select>

          {hasAnyActiveFilter && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground"
              onClick={handleResetFilters}
            >
              Сбросить
            </Button>
          )}
        </div>
      </Card>

      <section className="overflow-hidden rounded-md border border-border bg-surface shadow-soft">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/60 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="w-10 px-3 py-2.5 text-center">
                  <input
                    ref={headerCheckboxRef}
                    type="checkbox"
                    aria-label="Выбрать все на странице"
                    className="h-4 w-4 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
                    checked={allOnPageSelected}
                    disabled={pageKeys.length === 0}
                    onChange={handleToggleAllOnPage}
                  />
                </th>
                <th className="min-w-[220px] px-3 py-2.5">Студент</th>
                <th className="w-[165px] px-3 py-2.5">Код / Токен</th>
                <th className="min-w-[170px] px-3 py-2.5">Группа и пара</th>
                <th className="w-[175px] px-3 py-2.5">Статус</th>
                <th className="w-[152px] px-3 py-2.5 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paginatedStudents.length > 0 ? (
                paginatedStudents.map((student) => {
                  const isSelected = selectedKeys.has(student.id);
                  const displayCode = formatCodeOrToken(student);
                  const copyValue = student.tokenInfo?.trim() || student.studentCode?.trim() || "";
                  const isCopied = copiedStudentId === student.id;
                  const tone = getStudentStatusTone(student.status);
                  const statusLabel = getStudentStatusLabel(student.status);
                  const hasGroup =
                    Boolean(student.group?.trim()) && student.group.trim() !== "Без группы";

                  return (
                    <tr
                      key={student.id}
                      className={cn(
                        "transition-colors hover:bg-surface-hover/60",
                        isSelected && "bg-primary/5",
                      )}
                    >
                      <td className="w-10 px-3 py-2.5 text-center align-middle">
                        <input
                          type="checkbox"
                          aria-label={`Выбрать строку ${student.id}`}
                          className="h-4 w-4 cursor-pointer accent-primary"
                          checked={isSelected}
                          onChange={() => handleToggleRow(student.id)}
                        />
                      </td>

                      <td className="min-w-[220px] px-3 py-2.5 align-middle">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div
                            aria-hidden="true"
                            className="flex h-8 w-8 shrink-0 select-none items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-xs font-semibold text-primary"
                          >
                            {getStudentInitials(student)}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-semibold leading-snug text-foreground">
                              {student.fullName}
                            </div>
                            {student.nickname?.trim() ? (
                              <div className="truncate text-xs text-muted-foreground">
                                @{student.nickname.trim()}
                              </div>
                            ) : (
                              <div className="truncate text-xs text-muted-foreground/75">
                                Ник не задан
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="w-[165px] whitespace-nowrap px-3 py-2.5 align-middle">
                        {copyValue ? (
                          <button
                            type="button"
                            onClick={() => void handleCopyToken(student)}
                            title="Скопировать токен"
                            aria-label={`Скопировать токен ${student.fullName}`}
                            className="inline-flex max-w-[165px] items-center gap-1.5 rounded-md border border-border bg-muted/60 px-2 py-1 font-mono text-xs text-foreground transition-colors hover:border-primary/40 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <span className="truncate">{displayCode}</span>
                            {isCopied ? (
                              <Check className="h-3 w-3 shrink-0 text-success" aria-hidden="true" />
                            ) : (
                              <Copy
                                className="h-3 w-3 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>

                      <td className="min-w-[170px] px-3 py-2.5 align-middle">
                        <div className="truncate leading-snug">
                          <span className={hasGroup ? "font-medium text-foreground" : "text-muted-foreground"}>
                            {student.group || "Без группы"}
                          </span>
                          {student.pairNumber != null && (
                            <span className="text-muted-foreground tabular-nums">
                              {" "}
                              · Пара {student.pairNumber}
                            </span>
                          )}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {student.stream || "Без потока"}
                        </div>
                      </td>

                      <td className="w-[175px] whitespace-nowrap px-3 py-2.5 align-middle">
                        <PortalDropdown
                          align="left"
                          minWidth={195}
                          ariaLabel={`Выбор статуса для ${student.fullName}`}
                          trigger={({ ref, isOpen, toggle }) => (
                            <button
                              ref={ref}
                              type="button"
                              aria-label={`Статус студента ${student.fullName}: ${statusLabel}`}
                              aria-haspopup="menu"
                              aria-expanded={isOpen}
                              onClick={toggle}
                              className={cn(
                                "inline-flex min-h-[28px] items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                STATUS_PILL_CLASSES[tone],
                              )}
                            >
                              <span
                                className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_DOT_CLASSES[tone])}
                                aria-hidden="true"
                              />
                              <span>{statusLabel}</span>
                              <ChevronDown
                                className={cn(
                                  "h-3 w-3 shrink-0 opacity-75 transition-transform",
                                  isOpen && "rotate-180",
                                )}
                                aria-hidden="true"
                              />
                            </button>
                          )}
                        >
                          {(close) => (
                            <>
                              {student.status === "pending_binding_verification" && (
                                <>
                                  <PortalMenuItem disabled active>
                                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />
                                    <span className="flex-1">Ожидает подтверждения</span>
                                    <Check className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                                  </PortalMenuItem>
                                  <PortalMenuSeparator />
                                </>
                              )}
                              {SELECTABLE_STATUS_OPTIONS.map((option) => {
                                const isCurrent = student.status === option.value;
                                return (
                                  <PortalMenuItem
                                    key={option.value}
                                    active={isCurrent}
                                    onClick={() => {
                                      close();
                                      handleInlineStatusChange(student, option.value);
                                    }}
                                  >
                                    <span
                                      className={cn("h-1.5 w-1.5 shrink-0 rounded-full", option.dotClass)}
                                      aria-hidden="true"
                                    />
                                    <span className="flex-1">{option.label}</span>
                                    {isCurrent && (
                                      <Check
                                        className="h-3.5 w-3.5 shrink-0 text-primary"
                                        aria-hidden="true"
                                      />
                                    )}
                                  </PortalMenuItem>
                                );
                              })}
                            </>
                          )}
                        </PortalDropdown>
                      </td>

                      <td className="w-[152px] whitespace-nowrap px-3 py-2.5 text-right align-middle">
                        <div className="inline-flex items-center justify-end gap-1">
                          <SafeLink
                            to={`/admin/messages?student=${encodeURIComponent(student.id)}`}
                            className={ICON_ACTION_CLASS}
                            title="Диалог"
                            aria-label="Диалог"
                          >
                            <MessageSquare className="h-4 w-4" aria-hidden="true" />
                          </SafeLink>
                          <SafeLink
                            to={`/admin/analytics?search=${encodeURIComponent(student.fullName)}`}
                            className={ICON_ACTION_CLASS}
                            title="Аналитика и попытки"
                            aria-label="Аналитика и попытки"
                          >
                            <BarChart3 className="h-4 w-4" aria-hidden="true" />
                          </SafeLink>
                          <SafeLink
                            to={`/admin/rating?tab=labs&search=${encodeURIComponent(student.fullName)}`}
                            className={ICON_ACTION_CLASS}
                            title="Лабораторные работы (ЛР)"
                            aria-label="Лабораторные работы"
                          >
                            <FlaskConical className="h-4 w-4" aria-hidden="true" />
                          </SafeLink>
                          <PortalDropdown
                            align="right"
                            minWidth={195}
                            ariaLabel={`Действия для ${student.fullName}`}
                            trigger={({ ref, isOpen, toggle }) => (
                              <button
                                ref={ref}
                                type="button"
                                title="Ещё действия"
                                aria-label={`Действия для ${student.fullName}`}
                                aria-haspopup="menu"
                                aria-expanded={isOpen}
                                onClick={toggle}
                                className={cn(
                                  ICON_ACTION_CLASS,
                                  isOpen && "border-border bg-surface-hover text-foreground",
                                )}
                              >
                                <MoreVertical className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                          >
                            {(close) => (
                              <>
                                <PortalMenuItem
                                  onClick={() => {
                                    close();
                                    handleEditClick(student);
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                  <span>Редактировать</span>
                                </PortalMenuItem>
                                {isStrictAdmin && student.userId && (
                                  <PortalMenuItem
                                    onClick={() => {
                                      close();
                                      setResetTargetStudent(student);
                                      setResetNewPassword("");
                                    }}
                                  >
                                    <KeyRound className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                    <span>Сбросить пароль</span>
                                  </PortalMenuItem>
                                )}
                                <PortalMenuSeparator />
                                <PortalMenuItem
                                  danger
                                  onClick={() => {
                                    close();
                                    setDeleteTarget(student);
                                  }}
                                >
                                  <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>Удалить</span>
                                </PortalMenuItem>
                              </>
                            )}
                          </PortalDropdown>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    Студенты по заданным фильтрам не найдены.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {filteredStudents.length > 0 && (
          <div className="flex flex-col gap-2.5 border-t border-border bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs text-muted-foreground tabular-nums sm:text-sm">
              Показаны {(safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filteredStudents.length)} из {filteredStudents.length}
            </span>
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  Назад
                </Button>
                <span className="text-xs text-muted-foreground tabular-nums sm:text-sm">
                  Страница {safePage} из {totalPages}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Вперёд
                </Button>
              </div>
            )}
          </div>
        )}
      </section>

      {selectedKeys.size > 0 && (
        <div
          role="region"
          aria-label="Массовые действия"
          className="fixed bottom-5 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-5xl -translate-x-1/2 flex-wrap items-center justify-between gap-2.5 rounded-xl border border-primary/45 bg-[var(--popover-bg)]/95 px-4 py-2.5 text-foreground shadow-[var(--popover-shadow)] backdrop-blur-md transition-all duration-200"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
              Выбрано: {selectedKeys.size}
            </span>
            <span className="hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isBulkMutating}
                onClick={() => {
                  setBulkTargetGroupId("");
                  setIsBulkGroupOpen(true);
                }}
              >
                <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Перевести в группу</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isBulkMutating}
                onClick={() => void executeBulkAction("APPROVE_BINDING")}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Подтвердить привязку</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="border-danger/35 text-danger hover:bg-danger/10"
                disabled={isBulkMutating}
                onClick={() => setBulkStatusAction("REJECT_BINDING")}
              >
                <ShieldX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Отклонить привязку</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isBulkMutating}
                onClick={() => void executeBulkAction("SET_OUT_OF_RATING")}
              >
                <UserMinus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Вне рейтинга</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="border-danger/35 text-danger hover:bg-danger/10"
                disabled={isBulkMutating}
                onClick={() => setBulkStatusAction("DISQUALIFY")}
              >
                <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Дисквалифицировать</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="border-danger/35 text-danger hover:bg-danger/10"
                disabled={isBulkMutating}
                onClick={() => setBulkStatusAction("BLOCK")}
              >
                <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Заблокировать</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isBulkMutating}
                onClick={() => setBulkStatusAction("UNBLOCK")}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Разблокировать</span>
              </Button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Снять выделение"
            title="Снять выделение"
            onClick={() => setSelectedKeys(new Set())}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <AcademicResetModal
        open={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        onSuccess={loadData}
        streams={allStreams}
        groups={allGroups}
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Удалить студента?"
        description={
          deleteTarget && (
            <>
              Профиль студента <strong className="text-foreground">{deleteTarget.fullName}</strong>
              {deleteTarget.group ? ` (${deleteTarget.group})` : ""} будет удалён вместе с его
              учебными данными и результатами. Это действие необратимо.
            </>
          )
        }
        confirmLabel="Удалить"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDeleteStudent}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        isOpen={bulkStatusAction !== null}
        title={
          bulkStatusAction === "BLOCK"
            ? "Заблокировать выбранных студентов?"
            : bulkStatusAction === "DISQUALIFY"
              ? "Дисквалифицировать выбранных студентов?"
              : bulkStatusAction === "REJECT_BINDING"
                ? "Отклонить привязку выбранных студентов?"
                : bulkStatusAction === "SET_OUT_OF_RATING"
                  ? "Перевести выбранных студентов вне рейтинга?"
                  : bulkStatusAction === "APPROVE_BINDING"
                    ? "Подтвердить привязку выбранных студентов?"
                    : "Разблокировать выбранных студентов?"
        }
        description={
          bulkStatusAction === "BLOCK"
            ? `Выбрано студентов: ${selectedKeys.size}. Их учётные записи также будут заблокированы.`
            : bulkStatusAction === "DISQUALIFY"
              ? `Выбрано студентов: ${selectedKeys.size}. Их статус изменится на «Дисквалифицирован».`
              : bulkStatusAction === "REJECT_BINDING"
                ? `Выбрано записей: ${selectedKeys.size}. Заявки на привязку будут отклонены.`
                : `Выбрано студентов: ${selectedKeys.size}. Их статус будет обновлён.`
        }
        confirmLabel={
          bulkStatusAction === "BLOCK"
            ? "Заблокировать"
            : bulkStatusAction === "DISQUALIFY"
              ? "Дисквалифицировать"
              : bulkStatusAction === "REJECT_BINDING"
                ? "Отклонить"
                : bulkStatusAction === "SET_OUT_OF_RATING"
                  ? "Перевести"
                  : bulkStatusAction === "APPROVE_BINDING"
                    ? "Подтвердить"
                    : "Разблокировать"
        }
        variant={
          bulkStatusAction === "BLOCK" ||
          bulkStatusAction === "DISQUALIFY" ||
          bulkStatusAction === "REJECT_BINDING"
            ? "danger"
            : "primary"
        }
        isLoading={isBulkMutating}
        onConfirm={handleConfirmBulkStatus}
        onCancel={() => setBulkStatusAction(null)}
      />

      <ConfirmModal
        isOpen={Boolean(pendingStatusChange)}
        title={
          pendingStatusChange?.nextStatus === "disqualified"
            ? "Дисквалифицировать студента?"
            : "Заблокировать студента?"
        }
        description={
          pendingStatusChange && (
            <>
              Вы уверены, что хотите изменить статус студента{" "}
              <strong className="text-foreground">{pendingStatusChange.student.fullName}</strong> на{" "}
              <strong className="text-foreground">
                «{getStudentStatusLabel(pendingStatusChange.nextStatus)}»
              </strong>
              ?
            </>
          )
        }
        confirmLabel={
          pendingStatusChange?.nextStatus === "disqualified"
            ? "Дисквалифицировать"
            : "Заблокировать"
        }
        variant="danger"
        isLoading={isStatusUpdating}
        onConfirm={handleConfirmInlineStatusChange}
        onCancel={() => setPendingStatusChange(null)}
      />

      <Modal
        open={isBulkGroupOpen}
        title={`Перевести в группу (${selectedKeys.size})`}
        onClose={() => setIsBulkGroupOpen(false)}
        closeDisabled={isBulkMutating}
      >
        <form className="space-y-4" onSubmit={handleBulkGroupSubmit}>
          <label className="ui-field">
            <span className="ui-field__label">Целевая группа</span>
            <select
              className="ui-input"
              required
              value={bulkTargetGroupId}
              onChange={(e) => setBulkTargetGroupId(e.target.value)}
            >
              <option value="">Выберите группу</option>
              {groupedGroups.map((grouping) => (
                <optgroup key={grouping.streamId || "no-stream"} label={grouping.streamName}>
                  {grouping.groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={isBulkMutating}
              onClick={() => setIsBulkGroupOpen(false)}
            >
              Отмена
            </Button>
            <Button type="submit" disabled={!bulkTargetGroupId || isBulkMutating}>
              {isBulkMutating ? "Переводим..." : "Перевести"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
