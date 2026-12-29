import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, Search, XCircle } from "lucide-react";
import {
  studentsApi,
  type AdminStudentAttempt,
} from "@/shared/api/services/students";
import type { Student } from "@/shared/types/education";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";

type ResultFilter = "all" | "correct" | "incorrect";

const formatTimestamp = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso || "—";
  }
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

export interface StudentAttemptsModalProps {
  student: Student | null;
  onClose: () => void;
}

export const StudentAttemptsModal = ({ student, onClose }: StudentAttemptsModalProps) => {
  const [attempts, setAttempts] = useState<AdminStudentAttempt[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [taskSearch, setTaskSearch] = useState("");
  const [resultFilter, setResultFilter] = useState<ResultFilter>("all");

  const loadAttempts = useCallback(async () => {
    if (!student) {
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const data = await studentsApi.getStudentAttempts(student.id, { limit: 200 });
      setAttempts(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Не удалось загрузить попытки студента",
      );
    } finally {
      setIsLoading(false);
    }
  }, [student]);

  useEffect(() => {
    if (student) {
      setTaskSearch("");
      setResultFilter("all");
      void loadAttempts();
    } else {
      setAttempts([]);
      setError(null);
    }
  }, [student, loadAttempts]);

  const filteredAttempts = useMemo(() => {
    const query = taskSearch.trim().toLowerCase();
    return attempts.filter((attempt) => {
      if (resultFilter === "correct" && !attempt.isCorrect) return false;
      if (resultFilter === "incorrect" && attempt.isCorrect) return false;
      if (!query) return true;
      const haystack = [
        attempt.taskTitle,
        attempt.competitionTitle ?? "",
        attempt.submittedFlag ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [attempts, resultFilter, taskSearch]);

  const flaggedCount = useMemo(
    () => attempts.filter((a) => Array.isArray(a.signals) && a.signals.length > 0).length,
    [attempts],
  );

  return (
    <Modal
      open={Boolean(student)}
      title={student ? `Попытки студента: ${student.fullName}` : "Попытки студента"}
      size="xl"
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="ui-field">
              <span className="ui-field__label">Поиск по заданию или флагу</span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  className="ui-input pl-9"
                  placeholder="Название задания, соревнования или флаг"
                  value={taskSearch}
                  onChange={(e) => setTaskSearch(e.target.value)}
                />
              </div>
            </label>

            <div className="ui-field">
              <span className="ui-field__label">Результат</span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Фильтр результата">
                <Button
                  type="button"
                  size="sm"
                  variant={resultFilter === "all" ? "primary" : "secondary"}
                  onClick={() => setResultFilter("all")}
                >
                  Все
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={resultFilter === "correct" ? "primary" : "secondary"}
                  onClick={() => setResultFilter("correct")}
                >
                  Верно
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={resultFilter === "incorrect" ? "primary" : "secondary"}
                  onClick={() => setResultFilter("incorrect")}
                >
                  Неверно
                </Button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info" className="tabular-nums">
              Попыток: {filteredAttempts.length}
            </Badge>
            {flaggedCount > 0 && (
              <Badge tone="warning" className="tabular-nums">
                Сигналов: {flaggedCount}
              </Badge>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isLoading}
              onClick={() => void loadAttempts()}
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Обновить</span>
            </Button>
          </div>
        </div>

        {isLoading ? (
          <Loader label="Загружаем попытки..." />
        ) : error ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 rounded-md border border-danger/40 bg-danger/10 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
              <p className="m-0 text-sm text-foreground">{error}</p>
            </div>
            <Button type="button" size="sm" variant="secondary" onClick={() => void loadAttempts()}>
              Повторить
            </Button>
          </div>
        ) : filteredAttempts.length === 0 ? (
          <div className="rounded-md border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
            {attempts.length === 0
              ? "У студента пока нет отправленных попыток."
              : "По заданным фильтрам попытки не найдены."}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-hover/50 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5">Время</th>
                  <th className="px-3 py-2.5">Задание</th>
                  <th className="px-3 py-2.5">Отправленный флаг</th>
                  <th className="px-3 py-2.5">Результат</th>
                  <th className="px-3 py-2.5 text-right">Баллы</th>
                  <th className="px-3 py-2.5">Сигналы</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredAttempts.map((attempt) => (
                  <tr key={attempt.id} className="align-top hover:bg-surface-hover/40">
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                      {formatTimestamp(attempt.submittedAt)}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-foreground">{attempt.taskTitle}</div>
                      {attempt.competitionTitle && (
                        <div className="text-xs text-muted-foreground">
                          {attempt.competitionTitle}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <code className="break-all rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                        {attempt.submittedFlag || "—"}
                      </code>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {attempt.isCorrect ? (
                        <Badge tone="success">
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                          Верно
                        </Badge>
                      ) : (
                        <Badge tone="danger">
                          <XCircle className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                          Неверно
                        </Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums">
                      {attempt.scoreAwarded ?? 0}
                    </td>
                    <td className="px-3 py-2.5">
                      {attempt.signals && attempt.signals.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {attempt.signals.map((signal) => (
                            <Badge key={signal} tone="warning">
                              <AlertTriangle className="mr-1 h-3 w-3 shrink-0" aria-hidden="true" />
                              {signal}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
};
