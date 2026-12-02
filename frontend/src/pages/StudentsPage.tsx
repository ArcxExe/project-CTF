import { useEffect, useMemo, useState, type FormEvent } from "react";
import { authApi } from "@/shared/api/services/auth";
import { studentsApi } from "@/shared/api/services/students";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import type { Group, Student, Stream } from "@/shared/types/education";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { useAuthStore } from "@/features/auth/model/authStore";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { AcademicResetModal } from "@/features/academic/ui/AcademicResetModal";
import "./pages.css";

const PAGE_SIZE = 50;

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
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);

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

  // Import Students / Gradebook Modal State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importGroupId, setImportGroupId] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  // Admin Reset Password Modal State
  const [resetTargetStudent, setResetTargetStudent] = useState<Student | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  const { push } = useToastStore();

  const loadData = () => {
    Promise.all([
      studentsApi.getAll().catch(() => [] as Student[]),
      studentsApi.getPending().catch(() => [] as Student[]),
      groupsApi.getAll().catch(() => [] as Group[]),
      streamsApi.getAll().catch(() => [] as Stream[]),
    ])
      .then(([allStudents, pending, fetchedGroups, fetchedStreams]) => {
        setStudents(allStudents);
        setPendingStudents(pending);
        setAllGroups(fetchedGroups);
        setAllStreams(fetchedStreams);
      })
      .catch((error: unknown) => {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить списки студентов",
          variant: "error",
        });
      })
      .finally(() => {
        setIsLoading(false);
      });
  };

  useEffect(() => {
    loadData();
  }, [push]);

  useEffect(() => {
    setCurrentPage(1);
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
    setEditingStudentId(student.id);
    setEditFirstName(student.firstName ?? "");
    setEditLastName(student.lastName ?? "");
    setEditMiddleName(student.middleName ?? "");
    setEditStudentCode(student.studentCode ?? "");
    setEditGroupId(student.groupId ?? "");
    setEditPairNumber(student.pairNumber != null ? String(student.pairNumber) : "");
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

  const handleDeleteStudent = async (id: string) => {
    if (!window.confirm("Вы уверены, что хотите удалить этого студента?")) {
      return;
    }
    try {
      await studentsApi.deleteStudent(id);
      push({ title: "Студент успешно удален", variant: "success" });
      loadData();
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : "Ошибка при удалении студента";
      push({ title: errMsg, variant: "error" });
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
    [search, groupFilter, students]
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

  return (
    <div className="page-stack">
      <PageHeader
        title="Студенты"
        subtitle="Управление студентами, импорт списков и ведомостей (.xlsx / .csv), назначение пар и статусов."
        actions={
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
            <Badge tone="info">Всего профилей: {students.length}</Badge>
            <Button onClick={() => setIsImportModalOpen(true)} variant="secondary">
              Импорт (.xlsx / .csv)
            </Button>
            <Button onClick={() => setIsCreateModalOpen(true)}>Добавить студента</Button>
            <Button variant="danger" onClick={() => setIsResetModalOpen(true)}>
              Очистить данные курса
            </Button>
          </div>
        }
      />

      <Modal
        open={isImportModalOpen}
        title="Импорт списка студентов / ведомости (.xlsx, .csv)"
        onClose={() => setIsImportModalOpen(false)}
      >
        <div className="page-stack">
          <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
            Поддерживаются таблицы Excel (<code>.xlsx</code>) и <code>.csv</code>, включая ведомость{" "}
            <strong>«Рейтинг»</strong> (колонки <code>№ п/п</code>, <code>Пара</code>,{" "}
            <code>ФИО студента</code>, <code>ЛР 1..8</code>, <code>КТ 1..4</code>, <code>Токен</code>) и
            стандартные списки студентов. Строка <code>MAX</code> автоматически игнорируется.
          </p>
          <label className="ui-field">
            <span className="ui-field__label">Целевая учебная группа (если не указана в файле)</span>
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
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", marginTop: "0.5rem" }}>
            <Button variant="secondary" onClick={() => setIsImportModalOpen(false)}>
              Отмена
            </Button>
            <Button disabled={!importFile || isImporting} onClick={() => void handleImportSubmit()}>
              {isImporting ? "Импортируем..." : "Импортировать"}
            </Button>
          </div>
        </div>
      </Modal>

      <Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <strong style={{ fontSize: "1.05rem" }}>Подготовка к новому семестру (Очистка данных)</strong>
            <p style={{ margin: "0.25rem 0 0 0", color: "var(--text-secondary)", fontSize: "0.875rem" }}>
              Безопасный сброс академических результатов или полная очистка перед набором новых студентов. Каталог задач CTF и тесты сохраняются.
            </p>
          </div>
          <Button variant="danger" onClick={() => setIsResetModalOpen(true)}>
            Очистить данные курса
          </Button>
        </div>
      </Card>

      <Modal
        open={isCreateModalOpen}
        title="Создание студента"
        onClose={() => setIsCreateModalOpen(false)}
      >
        <div className="page-stack">
          <Input label="Имя" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          <Input label="Фамилия" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          <Input label="Отчество" value={middleName} onChange={(e) => setMiddleName(e.target.value)} />
          <Input
            label="Код студента (ИСУ и т.п.)"
            value={studentCode}
            onChange={(e) => setStudentCode(e.target.value)}
          />
          <Input
            label="Номер пары (подгруппы)"
            type="number"
            min={1}
            placeholder="Оставьте пустым, если студент работает индивидуально"
            value={pairNumber}
            onChange={(e) => setPairNumber(e.target.value)}
          />
          <label className="ui-field">
            <span className="ui-field__label">Академическая группа</span>
            <select className="ui-input" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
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
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "1rem", marginTop: "1rem" }}>
            <Button variant="secondary" onClick={() => setIsCreateModalOpen(false)}>
              Отмена
            </Button>
            <Button onClick={handleCreateStudent} disabled={!firstName || !lastName || !studentCode}>
              Создать
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={isEditModalOpen}
        title="Редактирование студента"
        onClose={() => setIsEditModalOpen(false)}
      >
        <div className="page-stack">
          <Input
            label="Имя"
            value={editFirstName}
            onChange={(e) => setEditFirstName(e.target.value)}
          />
          <Input
            label="Фамилия"
            value={editLastName}
            onChange={(e) => setEditLastName(e.target.value)}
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
          />
          <Input
            label="Номер пары (подгруппы)"
            type="number"
            min={1}
            placeholder="Оставьте пустым, если студент работает индивидуально"
            value={editPairNumber}
            onChange={(e) => setEditPairNumber(e.target.value)}
          />
          <label className="ui-field">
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
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "1rem", marginTop: "1rem" }}>
            <Button variant="secondary" onClick={() => setIsEditModalOpen(false)}>
              Отмена
            </Button>
            <Button
              onClick={handleUpdateStudent}
              disabled={!editFirstName || !editLastName || !editStudentCode}
            >
              Сохранить
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(resetTargetStudent)}
        title={`Сброс пароля: ${resetTargetStudent?.nickname || resetTargetStudent?.fullName || ""}`}
        onClose={() => {
          setResetTargetStudent(null);
          setResetNewPassword("");
        }}
      >
        <form className="page-stack" onSubmit={handleAdminPasswordReset}>
          <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
            Установите новый временный пароль для привязанной учётной записи{" "}
            <strong>{resetTargetStudent?.email || resetTargetStudent?.nickname}</strong>.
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
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setResetTargetStudent(null);
                setResetNewPassword("");
              }}
            >
              Отмена
            </Button>
            <Button type="submit" disabled={isResettingPassword || resetNewPassword.length < 8}>
              {isResettingPassword ? "Сбрасываем..." : "Установить пароль"}
            </Button>
          </div>
        </form>
      </Modal>

      {pendingStudents.length > 0 && (
        <Card>
          <div className="page-stack">
            <h3>Ожидающие подтверждения ({pendingStudents.length})</h3>
            <DataTable
              columns={[
                { key: "fullName", title: "ФИО" },
                {
                  key: "studentCode",
                  title: "Код / Токен",
                  render: (s) => formatCodeOrToken(s),
                },
                { key: "nickname", title: "Ник" },
                { key: "email", title: "Email" },
                { key: "group", title: "Группа" },
                {
                  key: "actions",
                  title: "Действия",
                  render: (s) => (
                    <div style={{ display: "flex", gap: "0.5rem" }}>
                      <Button onClick={() => handleApprove(s.id)}>Подтвердить</Button>
                      <Button variant="danger" onClick={() => handleReject(s.id)}>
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
        <div className="admin-toolbar" style={{ display: "flex", gap: "1rem" }}>
          <div style={{ flex: 1 }}>
            <Input
              label="Поиск"
              placeholder="ФИО, код, токен, группа, поток, ник"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div style={{ width: "200px" }}>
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

      <DataTable
        columns={[
          { key: "fullName", title: "ФИО" },
          {
            key: "studentCode",
            title: "Код / Токен",
            render: (student) => formatCodeOrToken(student),
          },
          { key: "pairNumber", title: "Пара", render: (student) => student.pairNumber ?? "—" },
          { key: "nickname", title: "Ник", render: (student) => student.nickname || "—" },
          { key: "group", title: "Группа" },
          { key: "stream", title: "Поток" },
          {
            key: "status",
            title: "Статус",
            render: (student) => {
              const tone =
                student.status === "active"
                  ? "success"
                  : student.status === "blocked" || student.status === "disqualified"
                  ? "danger"
                  : "info";
              return (
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <Badge tone={tone}>{student.status}</Badge>
                  <select
                    className="ui-input"
                    style={{ padding: "0.25rem", height: "auto", width: "auto" }}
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
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <Button variant="secondary" onClick={() => handleEditClick(student)}>
                  Редактировать
                </Button>
                {isStrictAdmin && student.userId && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setResetTargetStudent(student);
                      setResetNewPassword("");
                    }}
                  >
                    Сбросить пароль
                  </Button>
                )}
                <Button variant="danger" onClick={() => handleDeleteStudent(student.id)}>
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
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "0.75rem",
            }}
          >
            <span className="muted">
              Показаны {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filteredStudents.length)} из {filteredStudents.length}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Button
                variant="secondary"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                Назад
              </Button>
              <span className="muted">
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
    </div>
  );
};
