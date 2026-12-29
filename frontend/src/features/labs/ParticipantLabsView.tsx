import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Clock, FlaskConical } from "lucide-react";
import {
  labsApi,
  type LabDetailItemDto,
  type LabStatus,
  type StudentLabsOverviewDto,
} from "@/shared/api/services/labs";
import { cn } from "@/shared/lib/cn";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { LabHistoryPanel } from "./LabHistoryPanel";
import { LabStatusBadge } from "./labSourceMeta";

type StatusFilter = "all" | LabStatus;

const formatScore = (value: number): string => value.toFixed(2);

const getStatusBorderClass = (status: LabStatus, isSelected: boolean): string => {
  if (isSelected) {
    return "border-primary bg-muted";
  }
  switch (status) {
    case "accepted":
      return "border-border bg-surface hover:border-success";
    case "needs_confirm":
      return "border-border bg-surface hover:border-warning";
    case "not_started":
      return "border-border bg-surface hover:border-primary";
  }
};

const getProgressBarClass = (status: LabStatus): string => {
  switch (status) {
    case "accepted":
      return "bg-success";
    case "needs_confirm":
      return "bg-warning";
    case "not_started":
      return "bg-muted-foreground";
  }
};

export const ParticipantLabsView = () => {
  const [overview, setOverview] = useState<StudentLabsOverviewDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedLabNumber, setSelectedLabNumber] = useState<number | null>(null);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setErrorMessage(null);

    void labsApi
      .getMyLabs()
      .then((data) => {
        if (!isMounted) return;
        setOverview(data);
        if (data && data.labs.length > 0) {
          const firstNeedsConfirm = data.labs.find((l) => l.status === "needs_confirm");
          setSelectedLabNumber(firstNeedsConfirm?.labNumber ?? data.labs[0].labNumber);
        } else {
          setSelectedLabNumber(null);
        }
      })
      .catch((error: unknown) => {
        if (!isMounted) return;
        setErrorMessage(
          error instanceof Error ? error.message : "Не удалось загрузить лабораторные работы",
        );
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const labs = useMemo(() => {
    if (!overview) return [];
    return [...overview.labs].sort((a, b) => a.labNumber - b.labNumber);
  }, [overview]);

  const filteredLabs = useMemo(() => {
    if (statusFilter === "all") return labs;
    return labs.filter((lab) => lab.status === statusFilter);
  }, [labs, statusFilter]);

  const selectedLab: LabDetailItemDto | null = useMemo(() => {
    if (filteredLabs.length === 0) return null;
    return (
      filteredLabs.find((lab) => lab.labNumber === selectedLabNumber) ?? filteredLabs[0] ?? null
    );
  }, [filteredLabs, selectedLabNumber]);

  const totalLabsCount = labs.length > 0 ? labs.length : 8;
  const labRangeLabel = totalLabsCount === 1 ? "ЛР 1" : `ЛР 1–${totalLabsCount}`;

  const counts = useMemo(
    () => ({
      all: labs.length,
      needs_confirm: labs.filter((l) => l.status === "needs_confirm").length,
      not_started: labs.filter((l) => l.status === "not_started").length,
      accepted: labs.filter((l) => l.status === "accepted").length,
    }),
    [labs],
  );

  if (isLoading) {
    return <Loader label="Загружаем лабораторные работы..." />;
  }

  if (errorMessage) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Лабораторные работы"
          subtitle="Статус зачёта и история изменения баллов по каждой ЛР."
        />
        <Card className="border-border bg-surface">
          <div className="flex items-start gap-3 text-sm text-danger">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>{errorMessage}</p>
          </div>
        </Card>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Лабораторные работы"
          subtitle="Статус зачёта и история изменения баллов по каждой ЛР."
        />
        <Card>
          <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
            <FlaskConical className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-base font-semibold text-foreground">
                Профиль студента ещё не привязан или не активен
              </p>
              <p className="text-sm text-muted-foreground">
                После подтверждения привязки преподавателем здесь появятся ваши баллы и история по
                лабораторным работам.
              </p>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const filterButtons: Array<{ key: StatusFilter; label: string; count: number }> = [
    { key: "all", label: "Все", count: counts.all },
    { key: "needs_confirm", label: "Ожидают зачёта", count: counts.needs_confirm },
    { key: "not_started", label: "Не сдано", count: counts.not_started },
    { key: "accepted", label: "Зачтено", count: counts.accepted },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Лабораторные работы"
        subtitle={`${overview.fullName}${overview.groupName ? ` · ${overview.groupName}` : ""} — статус зачёта и история баллов по ${labRangeLabel}.`}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Сумма баллов за ЛР</p>
          <p className="text-2xl font-bold text-foreground tabular-nums">
            {`${formatScore(overview.totalScore)} / ${formatScore(overview.maxTotalScore)}`}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {`Доля ЛР (L): ${overview.lPercent.toFixed(2)}%`}
          </p>
        </Card>

        <Card className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">Зачтено работ</p>
          <p className="text-2xl font-bold text-foreground tabular-nums">
            {`${overview.acceptedLabsCount} / ${totalLabsCount}`}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="tabular-nums text-warning">
              {`Ждут зачёта: ${overview.pendingConfirmationCount}`}
            </span>
            <span className="tabular-nums">{`Не сдано: ${overview.notStartedCount}`}</span>
          </div>
        </Card>

        <Card className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Допуск по ЛР</p>
          <div className="flex items-center gap-2">
            {overview.isEligible ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden="true" />
            ) : (
              <Clock className="h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
            )}
            <p
              className={cn(
                "text-xl font-bold",
                overview.isEligible ? "text-success" : "text-danger",
              )}
            >
              {overview.isEligible ? "Допущен" : "Нет допуска"}
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            {overview.isEligible
              ? "Требование по зачёту лабораторных выполнено."
              : `Для допуска необходимо получить зачёт по всем ${totalLabsCount} ЛР.`}
          </p>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Фильтр лабораторных работ">
        {filterButtons.map((btn) => (
          <Button
            key={btn.key}
            size="sm"
            variant={statusFilter === btn.key ? "primary" : "secondary"}
            onClick={() => setStatusFilter(btn.key)}
          >
            <span>{btn.label}</span>
            <span className="tabular-nums opacity-80">({btn.count})</span>
          </Button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section
          aria-label="Список лабораторных работ"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1 lg:self-start"
        >
          {filteredLabs.length === 0 ? (
            <Card>
              <p className="text-sm text-muted-foreground">
                Нет лабораторных работ с выбранным статусом.
              </p>
            </Card>
          ) : (
            filteredLabs.map((lab) => {
              const isSelected = selectedLab?.labNumber === lab.labNumber;
              const pct =
                lab.maxScore > 0 ? Math.min(100, Math.max(0, (lab.score / lab.maxScore) * 100)) : 0;

              return (
                <button
                  key={lab.labNumber}
                  type="button"
                  onClick={() => setSelectedLabNumber(lab.labNumber)}
                  aria-pressed={isSelected}
                  className={cn(
                    "w-full rounded-md border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    getStatusBorderClass(lab.status, isSelected),
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {`ЛР ${lab.labNumber}`}
                    </span>
                    <LabStatusBadge status={lab.status} short />
                  </div>

                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-lg font-bold text-foreground tabular-nums">
                      {formatScore(lab.score)}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {`из ${formatScore(lab.maxScore)}`}
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn("h-full rounded-full transition-all", getProgressBarClass(lab.status))}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })
          )}
        </section>

        <div className="lg:col-span-7">
          {selectedLab ? (
            <Card className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-foreground">
                      {`Лабораторная работа №${selectedLab.labNumber}`}
                    </h2>
                    <LabStatusBadge status={selectedLab.status} />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {selectedLab.status === "accepted"
                      ? "Работа зачтена преподавателем."
                      : selectedLab.status === "needs_confirm"
                        ? "Баллы начислены, но зачёт ещё не подтверждён преподавателем."
                        : "Баллы за эту лабораторную работу пока не начислены."}
                  </p>
                </div>
                <Badge tone="info" className="tabular-nums">
                  {`${formatScore(selectedLab.score)} / ${formatScore(selectedLab.maxScore)}`}
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5">
                  <p className="text-xs text-muted-foreground">Выполнение</p>
                  <p className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                    {`${formatScore(selectedLab.rawScore)} / ${formatScore(selectedLab.maxRawScore)}`}
                  </p>
                </div>
                <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5">
                  <p className="text-xs text-muted-foreground">Защита</p>
                  <p className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                    {`${formatScore(selectedLab.defenseScore)} / ${formatScore(selectedLab.maxDefenseScore)}`}
                  </p>
                </div>
                <div className="rounded-sm border border-border bg-muted px-3.5 py-2.5">
                  <p className="text-xs text-muted-foreground">Коэффициент</p>
                  <p className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                    {selectedLab.penaltyCoefficient.toFixed(2)}
                  </p>
                </div>
              </div>

              <LabHistoryPanel
                history={selectedLab.history}
                hasScoreOrAccepted={selectedLab.score > 0 || selectedLab.accepted}
              />
            </Card>
          ) : (
            <Card>
              <p className="text-sm text-muted-foreground">
                Выберите лабораторную работу слева, чтобы посмотреть детали и историю баллов.
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};
