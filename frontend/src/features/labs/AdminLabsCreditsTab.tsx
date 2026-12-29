import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Clock,
  FlaskConical,
  RefreshCw,
  Search,
  UserCheck,
  XCircle,
} from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { groupsApi } from "@/shared/api/services/groups";
import {
  labsApi,
  type AdminStudentLabSummaryDto,
  type LabDetailItemDto,
  type LabStatus,
  type StudentLabsOverviewDto,
} from "@/shared/api/services/labs";
import type { Group } from "@/shared/types/education";
import { cn } from "@/shared/lib/cn";
import { compareStudentNames } from "@/shared/lib/sort";
import { Badge } from "@/shared/ui/Badge/Badge";
import { BulkActionBar } from "@/shared/ui/BulkActionBar/BulkActionBar";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { LabHistoryPanel } from "./LabHistoryPanel";
import { LabStatusBadge } from "./labSourceMeta";

const LAB_MAX_SCORES: Record<number, number> = {
  1: 10,
  2: 12,
  3: 12,
  4: 15,
  5: 24,
  6: 28,
  7: 20,
  8: 22,
};

const formatScore = (value: number): string => value.toFixed(2);

const getLabDotClass = (status: LabStatus): string => {
  switch (status) {
    case "accepted":
      return "bg-success";
    case "needs_confirm":
      return "bg-warning";
    case "not_started":
      return "bg-muted-foreground/30";
  }
};

export const AdminLabsCreditsTab = () => {
  const { push } = useToastStore();
  const [students, setStudents] = useState<AdminStudentLabSummaryDto[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [studentDetail, setStudentDetail] = useState<StudentLabsOverviewDto | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailRetryKey, setDetailRetryKey] = useState(0);
  const [selectedLabNumber, setSelectedLabNumber] = useState<number>(1);
  const [search, setSearch] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [creditNote, setCreditNote] = useState("");
  const [isMutating, setIsMutating] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<{
    studentId: string;
    studentName: string;
    labNumber: number;
    labsCount: number;
  } | null>(null);
  const [checkedStudentIds, setCheckedStudentIds] = useState<Set<string>>(new Set());
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkLabNumber, setBulkLabNumber] = useState(1);
  const [bulkScore, setBulkScore] = useState("");
  const [bulkComment, setBulkComment] = useState("");
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [isBulkMutating, setIsBulkMutating] = useState(false);

  const loadList = useCallback(async () => {
    setIsLoadingList(true);
    setListError(null);
    try {
      const [studentsData, groupsData] = await Promise.all([
        labsApi.getAdminStudents(),
        groupsApi.getAll(),
      ]);
      const sorted = [...studentsData].sort(
        (a, b) =>
          compareStudentNames(a.fullName, b.fullName) ||
          a.studentId.localeCompare(b.studentId),
      );
      setStudents(sorted);
      setGroups(groupsData);
      setSelectedStudentId((prev) => {
        if (prev && sorted.some((s) => s.studentId === prev)) {
          return prev;
        }
        return sorted[0]?.studentId ?? null;
      });
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Не удалось загрузить список студентов";
      setListError(message);
      push({
        title: message,
        variant: "error",
      });
    } finally {
      setIsLoadingList(false);
    }
  }, [push]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    setCheckedStudentIds(new Set());
  }, [search, selectedGroupId, onlyPending]);

  useEffect(() => {
    if (!selectedStudentId) {
      setStudentDetail(null);
      setDetailError(null);
      return;
    }

    let isMounted = true;
    setIsLoadingDetail(true);
    setDetailError(null);

    void labsApi
      .getAdminStudentLabs(selectedStudentId)
      .then((detail) => {
        if (!isMounted) return;
        setStudentDetail(detail);
        const firstPending = detail.labs.find((l) => l.status === "needs_confirm");
        setSelectedLabNumber(firstPending?.labNumber ?? detail.labs[0]?.labNumber ?? 1);
      })
      .catch((error: unknown) => {
        if (!isMounted) return;
        const message =
          error instanceof Error && error.message
            ? error.message
            : "Не удалось загрузить данные студента";
        setDetailError(message);
        setStudentDetail(null);
        push({
          title: message,
          variant: "error",
        });
      })
      .finally(() => {
        if (isMounted) setIsLoadingDetail(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedStudentId, detailRetryKey, push]);

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return students
      .filter((student) => {
        if (selectedGroupId && student.groupId !== selectedGroupId) {
          return false;
        }
        if (onlyPending && student.pendingConfirmationCount <= 0) {
          return false;
        }
        if (query) {
          const haystack = `${student.fullName} ${student.studentCode ?? ""} ${student.groupName}`.toLowerCase();
          return haystack.includes(query);
        }
        return true;
      })
      .sort(
        (a, b) =>
          compareStudentNames(a.fullName, b.fullName) ||
          a.studentId.localeCompare(b.studentId),
      );
  }, [students, search, selectedGroupId, onlyPending]);

  const syncSummaryFromDetail = (updated: StudentLabsOverviewDto) => {
    setStudentDetail(updated);
    setStudents((prev) =>
      prev.map((item) =>
        item.studentId === updated.studentId
          ? {
              ...item,
              totalScore: updated.totalScore,
              lPercent: updated.lPercent,
              acceptedLabsCount: updated.acceptedLabsCount,
              pendingConfirmationCount: updated.pendingConfirmationCount,
              notStartedCount: updated.notStartedCount,
              isEligible: updated.isEligible,
              labs: updated.labs.map((l) => ({
                labNumber: l.labNumber,
                score: l.score,
                maxScore: l.maxScore,
                accepted: l.accepted,
                status: l.status,
              })),
            }
          : item,
      ),
    );
  };

  const selectedLab: LabDetailItemDto | null = useMemo(() => {
    if (!studentDetail) return null;
    return (
      studentDetail.labs.find((l) => l.labNumber === selectedLabNumber) ??
      studentDetail.labs[0] ??
      null
    );
  }, [studentDetail, selectedLabNumber]);

  const executeCreditUpdate = async (
    studentId: string,
    labNumber: number,
    nextAccepted: boolean,
  ) => {
    if (isMutating) return;
    setIsMutating(true);
    try {
      const updated = await labsApi.updateLabCredit(
        studentId,
        labNumber,
        nextAccepted,
        creditNote.trim() || undefined,
      );
      syncSummaryFromDetail(updated);
      setCreditNote("");
      push({
        title: nextAccepted
          ? `Зачёт по ЛР ${labNumber} поставлен`
          : `Зачёт по ЛР ${labNumber} снят`,
        variant: "success",
      });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось обновить зачёт",
        variant: "error",
      });
    } finally {
      setIsMutating(false);
    }
  };

  const bulkLabOptions = useMemo(() => {
    const checkedStudents = students.filter((s) => checkedStudentIds.has(s.studentId));
    const maxLabs = checkedStudents.reduce(
      (max, s) => Math.max(max, s.labs.length),
      0,
    );
    const effectiveCount = maxLabs > 0 ? maxLabs : 8;
    return Array.from({ length: effectiveCount }, (_, idx) => {
      const num = idx + 1;
      const maxScoreFromData = checkedStudents.reduce((max, s) => {
        const cell = s.labs.find((l) => l.labNumber === num);
        return cell && cell.maxScore > max ? cell.maxScore : max;
      }, 0);
      const maxScore = maxScoreFromData > 0 ? maxScoreFromData : (LAB_MAX_SCORES[num] ?? 12);
      return { labNumber: num, maxScore };
    });
  }, [checkedStudentIds, students]);

  const bulkLabMaxScore = useMemo(
    () =>
      bulkLabOptions.find((opt) => opt.labNumber === bulkLabNumber)?.maxScore ??
      LAB_MAX_SCORES[bulkLabNumber] ??
      100,
    [bulkLabOptions, bulkLabNumber],
  );

  useEffect(() => {
    if (isBulkModalOpen && bulkLabOptions.length > 0 && bulkLabNumber > bulkLabOptions.length) {
      setBulkLabNumber(1);
    }
  }, [isBulkModalOpen, bulkLabNumber, bulkLabOptions.length]);

  const handleToggleCreditClick = () => {
    if (!studentDetail || !selectedLab || isMutating) return;
    if (selectedLab.accepted) {
      const detailLabsCount = studentDetail.labs.length > 0 ? studentDetail.labs.length : 8;
      setRevokeTarget({
        studentId: studentDetail.studentId,
        studentName: studentDetail.fullName,
        labNumber: selectedLab.labNumber,
        labsCount: detailLabsCount,
      });
      return;
    }
    void executeCreditUpdate(studentDetail.studentId, selectedLab.labNumber, true);
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    await executeCreditUpdate(revokeTarget.studentId, revokeTarget.labNumber, false);
    setRevokeTarget(null);
  };

  const handleAcceptAllScored = async () => {
    if (!studentDetail || isMutating) return;
    setIsMutating(true);
    try {
      const updated = await labsApi.acceptAllScoredLabs(
        studentDetail.studentId,
        creditNote.trim() || undefined,
      );
      syncSummaryFromDetail(updated);
      setCreditNote("");
      push({
        title: "Все лабораторные с баллами зачтены",
        variant: "success",
      });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось зачесть лабораторные работы",
        variant: "error",
      });
    } finally {
      setIsMutating(false);
    }
  };

  const handleToggleCheckedStudent = (studentId: string) => {
    setCheckedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
  };

  const handleSelectNotAcceptedForLab = (labNum: number) => {
    const ids = filteredStudents
      .filter((s) => {
        const cell = s.labs.find((l) => l.labNumber === labNum);
        return !cell?.accepted;
      })
      .map((s) => s.studentId);
    setCheckedStudentIds(new Set(ids));
    setBulkLabNumber(labNum);
  };

  const handleBulkFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = bulkScore.trim();
    if (trimmed) {
      const parsed = Number(trimmed.replace(",", "."));
      const maxScore = bulkLabMaxScore;
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > maxScore) {
        push({
          title: `Балл за ЛР №${bulkLabNumber} должен быть от 0 до ${maxScore}`,
          variant: "error",
        });
        return;
      }
    }
    setBulkConfirmOpen(true);
  };

  const handleConfirmBulkCredit = async () => {
    if (checkedStudentIds.size === 0 || isBulkMutating) return;
    const trimmed = bulkScore.trim();
    const parsedScore = trimmed ? Number(trimmed.replace(",", ".")) : undefined;
    setIsBulkMutating(true);
    try {
      const res = await labsApi.bulkCredit({
        studentIds: Array.from(checkedStudentIds),
        labNumber: bulkLabNumber,
        score: parsedScore,
        comment: bulkComment.trim() || undefined,
      });
      push({
        title:
          res.skippedCount > 0
            ? `ЛР №${bulkLabNumber} зачтена: ${res.updatedCount}, пропущено: ${res.skippedCount}`
            : `ЛР №${bulkLabNumber} зачтена: ${res.updatedCount}`,
        variant: res.errors.length > 0 && res.updatedCount === 0 ? "error" : "success",
      });
      setBulkConfirmOpen(false);
      setIsBulkModalOpen(false);
      setBulkScore("");
      setBulkComment("");
      setCheckedStudentIds(new Set());
      await loadList();
      setDetailRetryKey((prev) => prev + 1);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось выполнить массовый зачёт",
        variant: "error",
      });
    } finally {
      setIsBulkMutating(false);
    }
  };

  if (isLoadingList) {
    return <Loader label="Загружаем список студентов и статусы ЛР..." />;
  }

  if (listError) {
    return (
      <Card>
        <div
          role="alert"
          className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
            <div className="space-y-1">
              <p className="m-0 text-sm font-semibold text-foreground">
                Не удалось загрузить лабораторные работы
              </p>
              <p className="m-0 text-sm text-muted-foreground">{listError}</p>
            </div>
          </div>
          <Button type="button" variant="secondary" onClick={() => void loadList()}>
            <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Повторить</span>
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left column: student list & filters */}
      <Card className="space-y-4 lg:col-span-5 xl:col-span-4">
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              className="pl-9"
              placeholder="Поиск по ФИО, шифру или группе..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <label className="ui-field min-w-0 flex-1">
              <span className="sr-only">Группа</span>
              <select
                aria-label="Группа"
                className="ui-input"
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
              >
                <option value="">Все группы</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-sm border border-border bg-muted px-3 py-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={onlyPending}
                onChange={(e) => setOnlyPending(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <span>Ждут зачёта</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Номер ЛР для массового выбора"
              className="ui-input h-9 w-auto min-w-[96px] py-1 text-xs"
              value={bulkLabNumber}
              onChange={(e) => setBulkLabNumber(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((num) => (
                <option key={num} value={num}>
                  {`ЛР №${num}`}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => handleSelectNotAcceptedForLab(bulkLabNumber)}
              disabled={filteredStudents.length === 0}
            >
              <CheckSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{`Выбрать всех (не сдавших ЛР №${bulkLabNumber})`}</span>
            </Button>
          </div>

          <BulkActionBar
            selectedCount={checkedStudentIds.size}
            onClearSelection={() => setCheckedStudentIds(new Set())}
          >
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={isBulkMutating}
              onClick={() => setIsBulkModalOpen(true)}
            >
              <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Зачесть ЛР</span>
            </Button>
          </BulkActionBar>
        </div>

        <section
          aria-label="Список студентов"
          className="max-h-[560px] space-y-2 overflow-y-auto pr-1"
        >
          {filteredStudents.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Студенты не найдены.
            </p>
          ) : (
            filteredStudents.map((student) => {
              const isSelected = selectedStudentId === student.studentId;
              const isChecked = checkedStudentIds.has(student.studentId);
              return (
                <div key={student.studentId} className="flex items-stretch gap-2">
                  <label className="flex shrink-0 cursor-pointer items-center justify-center rounded-sm border border-border bg-surface px-2 hover:bg-surface-hover">
                    <input
                      type="checkbox"
                      aria-label={`Выбрать студента ${student.fullName}`}
                      checked={isChecked}
                      onChange={() => handleToggleCheckedStudent(student.studentId)}
                      className="h-4 w-4 accent-primary"
                    />
                  </label>
                  <button
                    type="button"
                    data-student-name={student.fullName}
                    onClick={() => setSelectedStudentId(student.studentId)}
                    aria-pressed={isSelected}
                    className={cn(
                      "min-w-0 flex-1 rounded-sm border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "border-primary bg-muted"
                        : "border-border bg-surface hover:bg-surface-hover",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {student.fullName}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {[student.groupName, student.studentCode].filter(Boolean).join(" · ") || "Без группы"}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-foreground tabular-nums">
                        {formatScore(student.totalScore)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1" aria-hidden="true">
                        {student.labs
                          .slice()
                          .sort((a, b) => a.labNumber - b.labNumber)
                          .map((cell) => (
                            <span
                              key={cell.labNumber}
                              className={cn("h-2 w-2 rounded-full", getLabDotClass(cell.status))}
                            />
                          ))}
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-muted-foreground tabular-nums">
                          {`${student.acceptedLabsCount}/${student.labs.length > 0 ? student.labs.length : 8}`}
                        </span>
                        {student.pendingConfirmationCount > 0 && (
                          <Badge tone="warning" className="min-h-[20px] px-1.5 py-0 text-[11px] tabular-nums">
                            {`+${student.pendingConfirmationCount}`}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </section>
      </Card>

      {/* Right column: selected student detail & credit management */}
      <div className="lg:col-span-7 xl:col-span-8">
        {isLoadingDetail ? (
          <Card>
            <Loader label="Загружаем лабораторные работы студента..." />
          </Card>
        ) : detailError ? (
          <Card>
            <div
              role="alert"
              className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="m-0 text-sm font-semibold text-foreground">
                    Не удалось загрузить лабораторные работы студента
                  </p>
                  <p className="m-0 text-sm text-muted-foreground">{detailError}</p>
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setDetailRetryKey((prev) => prev + 1)}
              >
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Повторить</span>
              </Button>
            </div>
          </Card>
        ) : !studentDetail ? (
          <Card>
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <FlaskConical className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">
                Выберите студента слева для просмотра истории ЛР и управления зачётами.
              </p>
            </div>
          </Card>
        ) : (
          <Card className="space-y-5">
            <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-foreground">
                    {studentDetail.fullName}
                  </h2>
                  <Badge tone={studentDetail.isEligible ? "success" : "danger"}>
                    {(() => {
                      const count = studentDetail.labs.length > 0 ? studentDetail.labs.length : 8;
                      return studentDetail.isEligible ? `Допущен (${count}/${count})` : "Нет допуска";
                    })()}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {[
                    studentDetail.groupName || "Без группы",
                    studentDetail.studentCode,
                    `${formatScore(studentDetail.totalScore)} / ${formatScore(studentDetail.maxTotalScore)} б. (${studentDetail.lPercent.toFixed(2)}%)`,
                    `Зачтено ${studentDetail.acceptedLabsCount}/${studentDetail.labs.length > 0 ? studentDetail.labs.length : 8}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>

              {studentDetail.pendingConfirmationCount > 0 && (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={isMutating}
                  onClick={() => void handleAcceptAllScored()}
                  className="w-full sm:w-auto"
                >
                  <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{`Зачесть все с баллами (${studentDetail.pendingConfirmationCount})`}</span>
                </Button>
              )}
            </div>

            {/* 8-lab selector grid */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {studentDetail.labs
                .slice()
                .sort((a, b) => a.labNumber - b.labNumber)
                .map((lab) => {
                  const isSelected = selectedLab?.labNumber === lab.labNumber;
                  return (
                    <button
                      key={lab.labNumber}
                      type="button"
                      onClick={() => setSelectedLabNumber(lab.labNumber)}
                      aria-pressed={isSelected}
                      className={cn(
                        "rounded-sm border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isSelected
                          ? "border-primary bg-muted"
                          : "border-border bg-surface hover:bg-surface-hover",
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-foreground">
                          {`ЛР ${lab.labNumber}`}
                        </span>
                        {lab.status === "accepted" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                        ) : lab.status === "needs_confirm" ? (
                          <Clock className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                        )}
                      </div>
                      <p className="mt-1 text-sm font-bold text-foreground tabular-nums">
                        {`${formatScore(lab.score)} / ${formatScore(lab.maxScore)}`}
                      </p>
                    </button>
                  );
                })}
            </div>

            {/* Selected lab controls & history */}
            {selectedLab && (
              <div className="space-y-4 rounded-sm border border-border bg-muted/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-foreground">
                      {`Лабораторная работа №${selectedLab.labNumber}`}
                    </h3>
                    <LabStatusBadge status={selectedLab.status} />
                  </div>
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    {`${formatScore(selectedLab.score)} / ${formatScore(selectedLab.maxScore)}`}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="rounded-sm border border-border bg-surface px-3 py-2">
                    <p className="text-xs text-muted-foreground">Выполнение</p>
                    <p className="text-sm font-semibold text-foreground tabular-nums">
                      {`${formatScore(selectedLab.rawScore)} / ${formatScore(selectedLab.maxRawScore)}`}
                    </p>
                  </div>
                  <div className="rounded-sm border border-border bg-surface px-3 py-2">
                    <p className="text-xs text-muted-foreground">Защита</p>
                    <p className="text-sm font-semibold text-foreground tabular-nums">
                      {`${formatScore(selectedLab.defenseScore)} / ${formatScore(selectedLab.maxDefenseScore)}`}
                    </p>
                  </div>
                  <div className="rounded-sm border border-border bg-surface px-3 py-2">
                    <p className="text-xs text-muted-foreground">Коэффициент</p>
                    <p className="text-sm font-semibold text-foreground tabular-nums">
                      {selectedLab.penaltyCoefficient.toFixed(2)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <Input
                      placeholder="Примечание к зачёту (необязательно)..."
                      value={creditNote}
                      onChange={(e) => setCreditNote(e.target.value)}
                      maxLength={500}
                    />
                  </div>
                  <Button
                    variant={selectedLab.accepted ? "danger" : "primary"}
                    disabled={isMutating}
                    onClick={handleToggleCreditClick}
                    className="w-full sm:w-auto"
                  >
                    {selectedLab.accepted ? "Снять зачёт" : "Поставить зачёт"}
                  </Button>
                </div>

                <LabHistoryPanel
                  history={selectedLab.history}
                  hasScoreOrAccepted={selectedLab.score > 0 || selectedLab.accepted}
                />
              </div>
            )}
          </Card>
        )}
      </div>

      <ConfirmModal
        isOpen={Boolean(revokeTarget)}
        title="Снять зачёт по лабораторной работе?"
        description={
          revokeTarget && (
            <>
              Вы собираетесь снять зачёт по{" "}
              <strong className="text-foreground">
                Лабораторной работе №{revokeTarget.labNumber}
              </strong>{" "}
              у студента <strong className="text-foreground">{revokeTarget.studentName}</strong>.
              Это может повлиять на допуск студента ({revokeTarget.labsCount}/{revokeTarget.labsCount} ЛР). Баллы за работу сохранятся.
            </>
          )
        }
        confirmLabel="Снять зачёт"
        variant="danger"
        isLoading={isMutating}
        onConfirm={handleConfirmRevoke}
        onCancel={() => setRevokeTarget(null)}
      />

      <Modal
        open={isBulkModalOpen}
        title={`Массовый зачёт ЛР (${checkedStudentIds.size})`}
        onClose={() => setIsBulkModalOpen(false)}
        closeDisabled={isBulkMutating}
      >
        <form className="space-y-4" onSubmit={handleBulkFormSubmit}>
          <label className="ui-field">
            <span className="ui-field__label">Лабораторная работа</span>
            <select
              className="ui-input"
              value={bulkLabNumber}
              onChange={(e) => setBulkLabNumber(Number(e.target.value))}
            >
              {bulkLabOptions.map((opt) => (
                <option key={opt.labNumber} value={opt.labNumber}>
                  {`ЛР №${opt.labNumber} (макс. ${opt.maxScore} б.)`}
                </option>
              ))}
            </select>
          </label>

          <Input
            label={`Балл (необязательно, 0–${bulkLabMaxScore})`}
            type="number"
            step="0.01"
            min={0}
            max={bulkLabMaxScore}
            placeholder="Пусто — сохранить текущие баллы"
            value={bulkScore}
            onChange={(e) => setBulkScore(e.target.value)}
          />

          <Input
            label="Комментарий (необязательно)"
            placeholder="Например: зачёт по защите"
            maxLength={500}
            value={bulkComment}
            onChange={(e) => setBulkComment(e.target.value)}
          />

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={isBulkMutating}
              onClick={() => setIsBulkModalOpen(false)}
            >
              Отмена
            </Button>
            <Button type="submit" disabled={isBulkMutating}>
              Далее
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={bulkConfirmOpen}
        title="Подтвердить массовый зачёт?"
        description={
          <>
            Будет зачтена{" "}
            <strong className="text-foreground">ЛР №{bulkLabNumber}</strong> для{" "}
            <strong className="text-foreground">{checkedStudentIds.size}</strong>{" "}
            выбранных студентов
            {bulkScore.trim() ? (
              <>
                {" "}
                с баллом <strong className="text-foreground">{bulkScore.trim()}</strong>
              </>
            ) : (
              " (текущие баллы сохранятся)"
            )}
            .
          </>
        }
        confirmLabel="Зачесть ЛР"
        variant="primary"
        isLoading={isBulkMutating}
        onConfirm={handleConfirmBulkCredit}
        onCancel={() => setBulkConfirmOpen(false)}
      />
    </div>
  );
};
