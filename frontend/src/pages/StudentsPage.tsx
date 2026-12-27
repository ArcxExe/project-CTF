import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Ban, CheckCircle2, Plus, RefreshCw, RotateCcw, Search, Upload, Users } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { AcademicResetModal } from "@/features/academic/ui/AcademicResetModal";
import { useAuthStore } from "@/features/auth/model/authStore";
import { authApi } from "@/shared/api/services/auth";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { studentsApi } from "@/shared/api/services/students";
import { useUrlSearchQuery } from "@/shared/lib/useUrlSearchQuery";
import type { Group, Stream, Student } from "@/shared/types/education";
import { Badge } from "@/shared/ui/Badge/Badge";
import { BulkActionBar } from "@/shared/ui/BulkActionBar/BulkActionBar";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { DataTable, type RowKey } from "@/shared/ui/DataTable/DataTable";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

const PAGE_SIZE = 50;

const STUDENT_STATUS_LABELS: Record<string, string> = {
  active: "Активен",
  blocked: "Заблокирован",
  out_of_rating: "Вне рейтинга",
  disqualified: "Дисквалифицирован",
  pending_binding_verification: "Ожидает подтверждения",
  pending_verification: "Ожидает подтверждения",
  pending: "Ожидает подтверждения",
};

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

const formatCodeOrToken = (student: Pick<Student, "studentCode" | "tokenInfo">): string => {
  const code = student.studentCode?.trim();
  const token = student.tokenInfo?.trim();
  if (code && token && code.toLowerCase() !== token.toLowerCase()) {
    return `${code} / ${token}`;
  }
  return code || token || "—";
};

export const StudentsPage = () => {
  const { currentUser } = useAuthStore();
  const isStrictAdmin = currentUser?.backendRole === "ADMIN";

  const [students, setStudents] = useState<Student[]>([]);
  const [pendingStudents, setPendingStudents] = useState<Student[]>([]);
  const [allGroups, setAllGroups] = useState<Group[]>([]);
  const [allStreams, setAllStreams] = useState<Stream[]>([]);
  const urlSearch = useUrlSearchQuery();
  const prevUrlSearchRef = useRef(urlSearch);
  const [search, setSearch] = useState(urlSearch);
  const [groupFilter, setGroupFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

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
  const [bulkStatusAction, setBulkStatusAction] = useState<"BLOCK" | "UNBLOCK" | null>(null);
  const [isBulkGroupOpen, setIsBulkGroupOpen] = useState(false);
  const [bulkTargetGroupId, setBulkTargetGroupId] = useState("");
  const [isBulkMutating, setIsBulkMutating] = useState(false);

  const { push } = useToastStore();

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
    if (urlSearch !== prevUrlSearchRef.current) {
      prevUrlSearchRef.current = urlSearch;
      setSearch(urlSearch);
    }
  }, [urlSearch]);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedKeys(new Set());
  }, [search, groupFilter]);

  const handleUpdateStatus = async (id: string, status: string) => {
    try {
      await studentsApi.updateStatus(id, status);
      push({ title: "Статус обновлен", variant: "success" });
      loadData();
    } catch (e: unknown) {
      push({
        title: e instanceof Error ? e.message : "Ошибка обновления статуса",
        variant: "error",
      });
    }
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

  const handleConfirmBulkStatus = async () => {
    if (!bulkStatusAction || selectedKeys.size === 0 || isBulkMutating) {
      return;
    }
    setIsBulkMutating(true);
    try {
      const ids = Array.from(selectedKeys).map(String);
      const res = await studentsApi.bulkAction({ ids, action: bulkStatusAction });
      const label = bulkStatusAction === "BLOCK" ? "Заблокировано" : "Разблокировано";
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

  const groups = useMemo(() => Array.from(new Set(students.map((s) => s.group))), [students]);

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
        const matchesGroup = groupFilter ? student.group === groupFilter : true;
        return matchesSearch && matchesGroup;
      }),
    [search, groupFilter, students],
  );

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedStudents = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStudents.slice(start, start + PAGE_SIZE);
  }, [filteredStudents, safePage]);

  if (isLoading) {
    return <Loader label="Загружаем списки..." />;
  }

  if (loadError) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Студенты"
          subtitle="Управление студентами, импорт списков и ведомостей (.xlsx / .csv), назначение пар и статусов."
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
    <div className="space-y-5">
      <PageHeader
        title="Студенты"
        subtitle="Управление студентами, импорт списков и ведомостей (.xlsx / .csv), назначение пар и статусов."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info" className="tabular-nums">
              Всего профилей: {students.length}
            </Badge>
            <Button onClick={() => setIsImportModalOpen(true)} variant="secondary">
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Импорт (.xlsx / .csv)</span>
            </Button>
            <Button onClick={() => setIsCreateModalOpen(true)}>
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Добавить студента</span>
            </Button>
            <Button variant="danger" onClick={() => setIsResetModalOpen(true)}>
              <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Очистить данные курса</span>
            </Button>
          </div>
        }
      />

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

      <Card>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:flex lg:items-end">
          <div className="min-w-0 lg:flex-1">
            <label className="ui-field">
              <span className="ui-field__label">Поиск</span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  className="ui-input pl-9"
                  placeholder="ФИО, код, токен, группа, поток, ник"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </label>
          </div>
          <div className="min-w-0 lg:w-64">
            <label className="ui-field">
              <span className="ui-field__label">Группа</span>
              <select
                className="ui-input"
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
              >
                <option value="">Все группы</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </Card>

      <BulkActionBar
        selectedCount={selectedKeys.size}
        onClearSelection={() => setSelectedKeys(new Set())}
      >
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
          variant="danger"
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
      </BulkActionBar>

      <DataTable
        getRowKey={(student) => student.id}
        selectable
        selectedKeys={selectedKeys}
        onSelectionChange={setSelectedKeys}
        columns={[
          { key: "fullName", title: "ФИО" },
          {
            key: "studentCode",
            title: "Код / Токен",
            render: (student) => (
              <span className="tabular-nums">{formatCodeOrToken(student)}</span>
            ),
          },
          {
            key: "pairNumber",
            title: "Пара",
            render: (student) => <span className="tabular-nums">{student.pairNumber ?? "—"}</span>,
          },
          { key: "nickname", title: "Ник", render: (student) => student.nickname || "—" },
          { key: "group", title: "Группа" },
          { key: "stream", title: "Поток" },
          {
            key: "status",
            title: "Статус",
            render: (student) => {
              const tone = getStudentStatusTone(student.status);
              return (
                <div className="flex flex-wrap items-center justify-end gap-2 md:justify-start">
                  <Badge tone={tone}>{getStudentStatusLabel(student.status)}</Badge>
                  <select
                    className="ui-input min-h-[40px] w-full min-w-[140px] px-2.5 py-1 text-xs sm:w-auto md:min-h-[34px]"
                    value={student.status}
                    onChange={(e) => handleUpdateStatus(student.id, e.target.value)}
                  >
                    <option value="active">Активен</option>
                    {student.status === "pending_binding_verification" && (
                      <option value="pending_binding_verification" disabled>
                        Ожидает подтверждения
                      </option>
                    )}
                    <option value="blocked">Заблокирован</option>
                    <option value="out_of_rating">Вне рейтинга</option>
                    <option value="disqualified">Дисквалифицирован</option>
                  </select>
                </div>
              );
            },
          },
          {
            key: "actions",
            title: "Действия",
            render: (student) => (
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="secondary"
                  onClick={() => handleEditClick(student)}
                >
                  Редактировать
                </Button>
                {isStrictAdmin && student.userId && (
                  <Button
                    size="sm"
                    className="min-h-[40px] md:min-h-[34px]"
                    variant="secondary"
                    onClick={() => {
                      setResetTargetStudent(student);
                      setResetNewPassword("");
                    }}
                  >
                    Сбросить пароль
                  </Button>
                )}
                <Button
                  size="sm"
                  className="min-h-[40px] md:min-h-[34px]"
                  variant="danger"
                  onClick={() => setDeleteTarget(student)}
                >
                  Удалить
                </Button>
              </div>
            ),
          },
        ]}
        rows={paginatedStudents}
      />

      {filteredStudents.length > PAGE_SIZE && (
        <Card>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm text-muted-foreground tabular-nums">
              Показаны {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredStudents.length)} из {filteredStudents.length}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                Назад
              </Button>
              <span className="text-sm text-muted-foreground tabular-nums">
                Страница {safePage} из {totalPages}
              </span>
              <Button
                variant="secondary"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                Вперёд
              </Button>
            </div>
          </div>
        </Card>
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
            : "Разблокировать выбранных студентов?"
        }
        description={
          bulkStatusAction === "BLOCK"
            ? `Выбрано студентов: ${selectedKeys.size}. Их учётные записи также будут заблокированы.`
            : `Выбрано студентов: ${selectedKeys.size}. Их статус станет «Активен».`
        }
        confirmLabel={bulkStatusAction === "BLOCK" ? "Заблокировать" : "Разблокировать"}
        variant={bulkStatusAction === "BLOCK" ? "danger" : "primary"}
        isLoading={isBulkMutating}
        onConfirm={handleConfirmBulkStatus}
        onCancel={() => setBulkStatusAction(null)}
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
