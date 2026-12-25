import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  formatClaimOutcome,
  formatPromoEffect,
  formatPromoNumber,
} from "@/features/promo/lib/promoFormat";
import {
  promoCodesApi,
  type PromoCodeClaim,
  type StudentPromoState,
} from "@/shared/api/services/promoCodes";
import { cn } from "@/shared/lib/cn";
import { formatDateTime } from "@/shared/lib/formatDuration";
import type { LotteryStakeSource } from "@/shared/types/lottery";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { PromoScoreDistributionModal } from "./PromoScoreDistributionModal";

function upsertClaim(list: PromoCodeClaim[], nextClaim: PromoCodeClaim): PromoCodeClaim[] {
  const exists = list.some((item) => item.id === nextClaim.id);
  if (!exists) {
    return [nextClaim, ...list];
  }
  return list.map((item) => (item.id === nextClaim.id ? nextClaim : item));
}

export const ParticipantPromoCodesView = () => {
  const { push } = useToastStore();
  const [state, setState] = useState<StudentPromoState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [code, setCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [activeClaimId, setActiveClaimId] = useState<string | null>(null);
  const [isApplyingTarget, setIsApplyingTarget] = useState(false);

  const isValidFormat = code.trim().length >= 1;
  const hasInput = code.length > 0;

  const loadState = useCallback(async () => {
    setLoadError(null);
    try {
      const nextState = await promoCodesApi.getMyState();
      setState(nextState);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "Не удалось загрузить данные по промокодам",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const activeClaim =
    state?.pendingClaims.find((claim) => claim.id === activeClaimId) ?? null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    const trimmedCode = code.trim().toUpperCase();
    if (!trimmedCode) {
      push({ title: "Слишком короткий промокод", variant: "error" });
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await promoCodesApi.redeem(trimmedCode);
      push({
        title: response.message,
        variant: response.accepted ? "success" : "error",
      });

      if (response.accepted) {
        setCode("");
        if (response.claim && response.claim.status === "PENDING_TARGET") {
          const pendingClaim = response.claim;
          setState((prev) => ({
            balances: response.balances,
            pendingClaims: upsertClaim(prev?.pendingClaims ?? [], pendingClaim),
            history: upsertClaim(prev?.history ?? [], pendingClaim),
          }));
          setActiveClaimId(pendingClaim.id);
        } else {
          await loadState();
        }
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось активировать промокод",
        variant: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApplyTarget = async (
    targetSlot: number | null,
    targetSource: LotteryStakeSource,
  ) => {
    if (!activeClaim) {
      return;
    }

    setIsApplyingTarget(true);
    try {
      const response = await promoCodesApi.applyTarget(
        activeClaim.id,
        targetSlot,
        targetSource,
      );

      setState((prev) => {
        const nextHistory = upsertClaim(prev?.history ?? [], response.claim);
        const nextPendingClaims =
          response.claim.status === "PENDING_TARGET"
            ? upsertClaim(prev?.pendingClaims ?? [], response.claim)
            : (prev?.pendingClaims ?? []).filter((item) => item.id !== response.claim.id);

        return {
          balances: response.balances,
          pendingClaims: nextPendingClaims,
          history: nextHistory,
        };
      });

      if (response.claim.status === "APPLIED") {
        setActiveClaimId(null);
        push({
          title: "Баллы по промокоду успешно распределены",
          variant: "success",
        });
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось распределить баллы",
        variant: "error",
      });
    } finally {
      setIsApplyingTarget(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ввод промокода"
        subtitle="Активация промокодов для начисления баллов CTF, ЛР, КТ или обновления оценки за экзамен."
      />

      <Card className="max-w-2xl">
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            Введите промокод, полученный от преподавателя. Баллы к ЛР и КТ можно распределить
            вручную сразу после активации.
          </p>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={handleSubmit}
          >
            <div className="min-w-0 flex-1">
              <Input
                label="Промокод"
                placeholder="SPRING-CTF-2026"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                className={cn(
                  hasInput && isValidFormat && "border-success focus:border-success",
                )}
                error={hasInput && !isValidFormat ? "Минимум 1 символ" : undefined}
              />
            </div>
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={isSubmitting || (hasInput && !isValidFormat)}
            >
              {isSubmitting ? "Активируем..." : "Активировать"}
            </Button>
          </form>
        </div>
      </Card>

      {state && state.pendingClaims.length > 0 && (
        <Card className="border-amber-500/30 bg-amber-500/10">
          <div className="space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-warning"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  У вас есть нераспределённые баллы по промокодам
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Выберите лабораторные работы, контрольные точки или баллы CTF для зачисления
                  остатка.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {state.pendingClaims.map((claim) => (
                <div
                  key={claim.id}
                  className="flex flex-col gap-2 rounded-sm border border-border bg-surface px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {claim.code ?? "—"}
                    </span>
                    <span className="text-muted-foreground">
                      Осталось распределить:{" "}
                      <strong className="text-foreground">
                        {formatPromoNumber(
                          claim.remainingValue > 0
                            ? claim.remainingValue
                            : (claim.value ?? 0),
                        )}{" "}
                        б.
                      </strong>
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setActiveClaimId(claim.id)}
                  >
                    Распределить баллы
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      <Card>
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-foreground">Мои промокоды</h2>

          {isLoading ? (
            <Loader label="Загружаем историю промокодов..." />
          ) : loadError ? (
            <div className="flex flex-col items-start gap-3 rounded-md border border-danger/30 bg-red-500/[0.08] px-4 py-3 text-sm text-danger sm:flex-row sm:items-center sm:justify-between">
              <span>{loadError}</span>
              <Button type="button" variant="secondary" size="sm" onClick={() => void loadState()}>
                Повторить
              </Button>
            </div>
          ) : (
            <DataTable
              columns={[
                {
                  key: "code",
                  title: "Код",
                  render: (claim) => (
                    <span className="font-mono text-xs font-semibold tabular-nums">
                      {claim.code ?? "—"}
                    </span>
                  ),
                },
                {
                  key: "effect",
                  title: "Эффект",
                  render: (claim) => (
                    <span className="font-medium text-foreground">
                      {claim.modifierType && claim.value != null
                        ? formatPromoEffect(claim.modifierType, claim.value)
                        : "—"}
                    </span>
                  ),
                },
                {
                  key: "claimedAt",
                  title: "Дата активации",
                  render: (claim) => (
                    <span className="whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatDateTime(claim.claimedAt)}
                    </span>
                  ),
                },
                {
                  key: "status",
                  title: "Статус",
                  render: (claim) =>
                    claim.status === "PENDING_TARGET" ? (
                      <Badge tone="warning">Ожидает распределения</Badge>
                    ) : (
                      <Badge tone="success">Применён</Badge>
                    ),
                },
                {
                  key: "outcome",
                  title: "Результат",
                  render: (claim) => (
                    <span className="text-foreground">{formatClaimOutcome(claim)}</span>
                  ),
                },
              ]}
              rows={state?.history ?? []}
              emptyLabel="Вы ещё не активировали ни одного промокода"
            />
          )}
        </div>
      </Card>

      {state && (
        <PromoScoreDistributionModal
          open={Boolean(activeClaim)}
          claim={activeClaim}
          balances={state.balances}
          isApplying={isApplyingTarget}
          onApply={handleApplyTarget}
          onClose={() => setActiveClaimId(null)}
        />
      )}
    </div>
  );
};
