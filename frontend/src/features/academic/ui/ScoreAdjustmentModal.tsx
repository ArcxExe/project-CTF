import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { compareStudentNames } from "@/shared/lib/sort";
import {
  scoreAdjustmentsApi,
  type StudentCtfBalanceResponse,
} from "@/shared/api/services/scoreAdjustments";
import type { Competition } from "@/shared/types/competition";
import type { Student } from "@/shared/types/education";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";

interface ScoreAdjustmentModalProps {
  open: boolean;
  students: Student[];
  competitions: Competition[];
  defaultCompetitionId?: string;
  defaultStudentId?: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

const normalize = (value: string) => value.toLowerCase().replace(/ё/g, "е");

const formatSigned = (value: number) => (value > 0 ? `+${value}` : String(value));

export function ScoreAdjustmentModal({
  open,
  students,
  competitions,
  defaultCompetitionId = "",
  defaultStudentId = null,
  onClose,
  onSuccess,
}: ScoreAdjustmentModalProps) {
  const { push } = useToastStore();
  const [groupFilter, setGroupFilter] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [studentId, setStudentId] = useState("");
  const [competitionId, setCompetitionId] = useState("");
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const [balance, setBalance] = useState<StudentCtfBalanceResponse | null>(null);
  const [isBalanceLoading, setIsBalanceLoading] = useState(false);
  const [balanceError, setBalanceError] = useState("");

  const groups = useMemo(() => {
    const unique = new Set<string>();
    for (const student of students) {
      unique.add(student.group || "Без группы");
    }
    return [...unique].sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
  }, [students]);

  const sortedStudents = useMemo(
    () =>
      [...students].sort(
        (a, b) =>
          compareStudentNames(a.fullName, b.fullName) ||
          (a.group || "").localeCompare(b.group || "", "ru", { numeric: true }),
      ),
    [students],
  );

  const filteredStudents = useMemo(() => {
    const terms = normalize(studentSearch).trim().split(/\s+/).filter(Boolean);
    return sortedStudents.filter((student) => {
      const groupName = student.group || "Без группы";
      if (groupFilter && groupName !== groupFilter) {
        return false;
      }
      if (terms.length === 0) {
        return true;
      }
      const haystack = normalize(
        [
          student.fullName,
          student.lastName,
          student.firstName,
          student.middleName,
          student.nickname,
          groupName,
        ]
          .filter(Boolean)
          .join(" "),
      );
      return terms.every((term) => haystack.includes(term));
    });
  }, [sortedStudents, groupFilter, studentSearch]);

  useEffect(() => {
    if (!open) {
      return;
    }
    setGroupFilter("");
    setStudentSearch("");
    setCompetitionId(defaultCompetitionId || "");
    setPoints("");
    setReason("");
    const preferredStudent =
      defaultStudentId && sortedStudents.some((s) => s.id === defaultStudentId)
        ? defaultStudentId
        : (sortedStudents[0]?.id || "");
    setStudentId(preferredStudent);
    setBalance(null);
    setBalanceError("");
  }, [
    open,
    defaultCompetitionId,
    defaultStudentId,
    sortedStudents.length > 0 ? sortedStudents[0]?.id : "",
  ]);

  useEffect(() => {
    if (!open) {
      return;
    }
    if (filteredStudents.length === 0) {
      if (studentId !== "") {
        setStudentId("");
      }
      return;
    }
    if (!filteredStudents.some((s) => s.id === studentId)) {
      setStudentId(filteredStudents[0].id);
    }
  }, [open, filteredStudents, studentId]);

  useEffect(() => {
    if (!open || !studentId) {
      setBalance(null);
      setBalanceError("");
      setIsBalanceLoading(false);
      return;
    }
    let cancelled = false;
    setIsBalanceLoading(true);
    setBalanceError("");
    void scoreAdjustmentsApi
      .getBalance(studentId, competitionId || undefined)
      .then((res) => {
        if (!cancelled) {
          setBalance(res);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setBalance(null);
          setBalanceError(
            error instanceof Error ? error.message : "Не удалось загрузить баланс студента",
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsBalanceLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, studentId, competitionId]);

  const parsedDelta = useMemo(() => {
    const trimmed = points.trim();
    if (!trimmed) {
      return null;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || !Number.isInteger(num)) {
      return null;
    }
    return num;
  }, [points]);

  const preview = useMemo(() => {
    if (!balance || parsedDelta === null) {
      return null;
    }
    const nextActual = balance.actualBalance + parsedDelta;
    const nextDisplayed = balance.disqualified ? 0 : Math.max(0, nextActual);
    return { nextActual, nextDisplayed };
  }, [balance, parsedDelta]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!studentId) {
      push({ title: "Выберите студента", variant: "error" });
      return;
    }
    if (parsedDelta === null || parsedDelta === 0) {
      push({ title: "Укажите целое ненулевое количество баллов", variant: "error" });
      return;
    }
    if (!reason.trim()) {
      push({ title: "Укажите причину корректировки", variant: "error" });
      return;
    }

    setIsSaving(true);
    try {
      await scoreAdjustmentsApi.createAdjustment({
        studentId,
        competitionId: competitionId || undefined,
        points: parsedDelta,
        reason: reason.trim(),
      });
      push({ title: "Баллы успешно скорректированы", variant: "success" });
      onClose();
      onSuccess();
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось скорректировать баллы",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal open={open} title="Корректировка баллов" onClose={onClose}>
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="ui-field min-w-0">
            <span className="ui-field__label">Группа</span>
            <select
              aria-label="Фильтр по группе в модалке"
              className="ui-input"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
            >
              <option value="">Все группы</option>
              {groups.map((groupName) => (
                <option key={groupName} value={groupName}>
                  {groupName}
                </option>
              ))}
            </select>
          </label>

          <label className="ui-field min-w-0">
            <span className="ui-field__label">Поиск студента</span>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                className="ui-input pl-9"
                placeholder="Фамилия, ФИО, ник или группа"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
              />
            </div>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="ui-field min-w-0">
            <span className="flex items-center justify-between gap-2">
              <span className="ui-field__label">Студент</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                Найдено: {filteredStudents.length}
              </span>
            </span>
            <select
              aria-label="Студент"
              className="ui-input"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              required
            >
              {filteredStudents.length === 0 ? (
                <option value="">Студенты не найдены</option>
              ) : (
                filteredStudents.map((student) => {
                  const groupName = student.group || "Без группы";
                  const showNick =
                    student.nickname &&
                    student.nickname.trim() !== "" &&
                    student.nickname.trim() !== student.fullName.trim();
                  return (
                    <option key={student.id} value={student.id}>
                      {student.fullName} · {groupName}
                      {showNick ? ` (${student.nickname})` : ""}
                    </option>
                  );
                })
              )}
            </select>
          </label>

          <label className="ui-field min-w-0">
            <span className="ui-field__label">Соревнование</span>
            <select
              aria-label="Соревнование"
              className="ui-input"
              value={competitionId}
              onChange={(e) => setCompetitionId(e.target.value)}
            >
              <option value="">Не связано с соревнованием (общий баланс CTF)</option>
              {competitions.map((comp) => (
                <option key={comp.id} value={comp.id}>
                  {comp.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="rounded-sm border border-border bg-muted/40 p-3 text-sm" role="status">
          {!studentId ? (
            <span className="text-muted-foreground">Выберите студента, чтобы увидеть баланс CTF.</span>
          ) : isBalanceLoading ? (
            <span className="text-muted-foreground">Загрузка фактического баланса…</span>
          ) : balanceError ? (
            <span className="text-danger">{balanceError}</span>
          ) : balance ? (
            <div className="space-y-1.5">
              {balance.disqualified && (
                <div>
                  <Badge tone="danger">Дисквалифицирован — в рейтинге 0</Badge>
                </div>
              )}
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-muted-foreground">Фактический баланс:</span>
                <strong
                  className={
                    balance.actualBalance < 0
                      ? "font-bold text-danger tabular-nums"
                      : "font-bold text-foreground tabular-nums"
                  }
                >
                  {balance.actualBalance} б.
                </strong>
                {(balance.actualBalance < 0 ||
                  balance.actualBalance !== balance.displayedBalance) && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    (в рейтинге отображается: {balance.displayedBalance} б.)
                  </span>
                )}
              </div>

              {preview && parsedDelta !== null && (
                <>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="text-muted-foreground">Изменение:</span>
                    <strong
                      className={
                        parsedDelta < 0
                          ? "font-bold text-danger tabular-nums"
                          : parsedDelta > 0
                            ? "font-bold text-success tabular-nums"
                            : "font-bold text-muted-foreground tabular-nums"
                      }
                    >
                      {formatSigned(parsedDelta)} б.
                    </strong>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="text-muted-foreground">Станет:</span>
                    <strong
                      className={
                        preview.nextActual < 0
                          ? "font-bold text-danger tabular-nums"
                          : preview.nextActual > balance.actualBalance
                            ? "font-bold text-success tabular-nums"
                            : "font-bold text-foreground tabular-nums"
                      }
                    >
                      {preview.nextActual} б.
                    </strong>
                    {(preview.nextActual < 0 ||
                      preview.nextActual !== preview.nextDisplayed) && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        (в рейтинге станет: {preview.nextDisplayed} б.)
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : null}
        </div>

        <Input
          label="Баллы (положительное или отрицательное целое число)"
          type="number"
          step="1"
          placeholder="Например, -10 или 15"
          value={points}
          onChange={(e) => setPoints(e.target.value)}
          required
        />

        <label className="ui-field min-w-0">
          <span className="ui-field__label">Причина корректировки</span>
          <textarea
            className="ui-input ui-textarea"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Укажите причину начисления/списания баллов..."
            required
          />
        </label>

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
          <Button
            type="button"
            variant="secondary"
            className="w-full sm:w-auto"
            onClick={onClose}
          >
            Отмена
          </Button>
          <Button type="submit" className="w-full sm:w-auto" disabled={isSaving}>
            {isSaving ? "Сохраняем..." : "Сохранить"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
