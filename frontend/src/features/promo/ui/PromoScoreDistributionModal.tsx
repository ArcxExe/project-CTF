import { formatPromoNumber } from "@/features/promo/lib/promoFormat";
import type { PromoCodeClaim } from "@/shared/api/services/promoCodes";
import {
  formatAllocationTarget,
  type LotteryRewardType,
  type LotteryStakeSource,
  type StudentLotteryBalances,
} from "@/shared/types/lottery";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";

export interface PromoScoreDistributionModalProps {
  open: boolean;
  claim: PromoCodeClaim | null;
  balances: StudentLotteryBalances;
  isApplying: boolean;
  onApply: (targetSlot: number | null, targetSource: LotteryStakeSource) => void;
  onClose: () => void;
}

export const PromoScoreDistributionModal = ({
  open,
  claim,
  balances,
  isApplying,
  onApply,
  onClose,
}: PromoScoreDistributionModalProps) => {
  const modalTitle = claim?.code
    ? `Распределение баллов: ${claim.code}`
    : "Распределение баллов";

  return (
    <Modal
      open={open && Boolean(claim)}
      title={modalTitle}
      onClose={() => {
        if (!isApplying) {
          onClose();
        }
      }}
    >
      {claim && (() => {
        const pendingRemaining =
          claim.remainingValue > 0 ? claim.remainingValue : (claim.value ?? 0);
        const nativeSource: LotteryStakeSource = claim.modifierType?.includes("KT")
          ? "KT"
          : "LAB";
        const fallbackRewardType: LotteryRewardType =
          nativeSource === "KT" ? "ADD_KT" : "ADD_LAB";
        const hasNativeLabCapacity = balances.labs.some(
          (lab) => lab.max - lab.current > 0.005,
        );
        const hasNativeKtCapacity = balances.kts.some(
          (kt) => kt.selectableForAdd && kt.max - kt.current > 0.005,
        );
        const hasAnyKtConfigured = balances.kts.some((kt) => kt.selectableForAdd);
        const crossCategoryUnlocked =
          (nativeSource === "KT" && !hasNativeKtCapacity) ||
          (nativeSource === "LAB" && !hasNativeLabCapacity);
        const ctfAddPts = Math.max(1, Math.round(pendingRemaining));

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-primary/30 bg-primary/5 px-3 py-2">
              <span className="text-sm text-foreground">
                Осталось распределить:{" "}
                <strong className="text-primary">
                  {formatPromoNumber(pendingRemaining)} б.
                </strong>
              </span>
              {claim.code && (
                <Badge tone="neutral">
                  <span className="font-mono text-xs">{claim.code}</span>
                </Badge>
              )}
            </div>

            {claim.allocations && claim.allocations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-xs">
                {claim.allocations.map((allocation, idx) => (
                  <Badge
                    key={`${allocation.source ?? "native"}-${allocation.slot ?? "ctf"}-${idx}`}
                    tone="neutral"
                  >
                    {formatAllocationTarget(allocation, fallbackRewardType)}:{" "}
                    {allocation.delta > 0 ? "+" : ""}
                    {formatPromoNumber(allocation.delta)}
                  </Badge>
                ))}
              </div>
            )}

            <div className="text-sm text-muted-foreground">
              {crossCategoryUnlocked
                ? nativeSource === "KT"
                  ? hasAnyKtConfigured
                    ? "Все доступные контрольные точки (КТ) заполнены на максимум. Вы можете перенести остаток 1:1 в лабораторные работы или в баллы CTF:"
                    : "Контрольные точки (КТ) ещё не настроены. Вы можете перенести остаток 1:1 в лабораторные работы или в баллы CTF:"
                  : "Все лабораторные работы заполнены на максимум. Вы можете перенести остаток 1:1 в контрольные точки (КТ) или в баллы CTF:"
                : nativeSource === "LAB"
                  ? "Выберите лабораторную работу для начисления баллов (при достижении максимума остаток можно распределить дальше):"
                  : "Выберите контрольную точку (КТ) для начисления баллов (при достижении максимума остаток можно распределить дальше):"}
            </div>

            {!crossCategoryUnlocked ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {nativeSource === "LAB"
                  ? balances.labs.map((lab) => {
                      const isFull = lab.max - lab.current <= 0.005;
                      const nextVal = Math.min(lab.max, lab.current + pendingRemaining);
                      const stepDelta = Number((nextVal - lab.current).toFixed(2));
                      const leftover = Number(
                        Math.max(0, pendingRemaining - Math.abs(stepDelta)).toFixed(2),
                      );
                      return (
                        <Button
                          key={lab.slot}
                          type="button"
                          variant="secondary"
                          disabled={isApplying || isFull}
                          className="h-auto flex-col items-start gap-1 py-2.5 text-left"
                          onClick={() => onApply(lab.slot, "LAB")}
                        >
                          <div className="flex w-full items-center justify-between text-sm font-semibold">
                            <span>{lab.label}</span>
                            <span>
                              {formatPromoNumber(lab.current)} / {formatPromoNumber(lab.max)}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {isFull
                              ? "Уже максимум"
                              : `Станет: ${formatPromoNumber(nextVal)} / ${formatPromoNumber(lab.max)}${leftover > 0 ? ` (остаток ${formatPromoNumber(leftover)})` : ""}`}
                          </div>
                        </Button>
                      );
                    })
                  : balances.kts.map((kt) => {
                      const isFull = kt.selectableForAdd && kt.max - kt.current <= 0.005;
                      const disabled = isApplying || !kt.selectableForAdd || isFull;
                      const nextVal = Math.min(kt.max, kt.current + pendingRemaining);
                      const stepDelta = Number((nextVal - kt.current).toFixed(2));
                      const leftover = Number(
                        Math.max(0, pendingRemaining - Math.abs(stepDelta)).toFixed(2),
                      );
                      return (
                        <Button
                          key={kt.slot}
                          type="button"
                          variant="secondary"
                          disabled={disabled}
                          className="h-auto flex-col items-start gap-1 py-2.5 text-left"
                          onClick={() => onApply(kt.slot, "KT")}
                        >
                          <div className="flex w-full items-center justify-between text-sm font-semibold">
                            <span>{kt.label}</span>
                            <span>
                              {formatPromoNumber(kt.current)}
                              {kt.max > 0 ? ` / ${formatPromoNumber(kt.max)}` : ""}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {!kt.selectableForAdd
                              ? "КТ ещё не настроена"
                              : isFull
                                ? "Уже максимум"
                                : `Станет: ${formatPromoNumber(nextVal)}${kt.max > 0 ? ` / ${formatPromoNumber(kt.max)}` : ""}${leftover > 0 ? ` (остаток ${formatPromoNumber(leftover)})` : ""}`}
                          </div>
                        </Button>
                      );
                    })}
              </div>
            ) : (
              <div className="space-y-4">
                {nativeSource === "KT" && hasNativeLabCapacity && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Лабораторные работы (ЛР)
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {balances.labs.map((lab) => {
                        const isFull = lab.max - lab.current <= 0.005;
                        const nextVal = Math.min(lab.max, lab.current + pendingRemaining);
                        const stepDelta = Number((nextVal - lab.current).toFixed(2));
                        const leftover = Number(
                          Math.max(0, pendingRemaining - stepDelta).toFixed(2),
                        );
                        return (
                          <Button
                            key={lab.slot}
                            type="button"
                            variant="secondary"
                            disabled={isApplying || isFull}
                            className="h-auto flex-col items-start gap-1 py-2.5 text-left"
                            onClick={() => onApply(lab.slot, "LAB")}
                          >
                            <div className="flex w-full items-center justify-between text-sm font-semibold">
                              <span>{lab.label}</span>
                              <span>
                                {formatPromoNumber(lab.current)} / {formatPromoNumber(lab.max)}
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {isFull
                                ? "Уже максимум"
                                : `Станет: ${formatPromoNumber(nextVal)} / ${formatPromoNumber(lab.max)}${leftover > 0 ? ` (остаток ${formatPromoNumber(leftover)})` : ""}`}
                            </div>
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {nativeSource === "LAB" && hasNativeKtCapacity && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Контрольные точки (КТ)
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {balances.kts.map((kt) => {
                        const isFull = kt.selectableForAdd && kt.max - kt.current <= 0.005;
                        const disabled = isApplying || !kt.selectableForAdd || isFull;
                        const nextVal = Math.min(kt.max, kt.current + pendingRemaining);
                        const stepDelta = Number((nextVal - kt.current).toFixed(2));
                        const leftover = Number(
                          Math.max(0, pendingRemaining - stepDelta).toFixed(2),
                        );
                        return (
                          <Button
                            key={kt.slot}
                            type="button"
                            variant="secondary"
                            disabled={disabled}
                            className="h-auto flex-col items-start gap-1 py-2.5 text-left"
                            onClick={() => onApply(kt.slot, "KT")}
                          >
                            <div className="flex w-full items-center justify-between text-sm font-semibold">
                              <span>{kt.label}</span>
                              <span>
                                {formatPromoNumber(kt.current)}
                                {kt.max > 0 ? ` / ${formatPromoNumber(kt.max)}` : ""}
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {!kt.selectableForAdd
                                ? "КТ ещё не настроена"
                                : isFull
                                  ? "Уже максимум"
                                  : `Станет: ${formatPromoNumber(nextVal)}${kt.max > 0 ? ` / ${formatPromoNumber(kt.max)}` : ""}${leftover > 0 ? ` (остаток ${formatPromoNumber(leftover)})` : ""}`}
                            </div>
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Баллы CTF
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={isApplying}
                    className="h-auto w-full flex-col items-start gap-1 py-2.5 text-left"
                    onClick={() => onApply(null, "CTF")}
                  >
                    <div className="flex w-full items-center justify-between text-sm font-semibold">
                      <span>Зачислить остаток в CTF (+{ctfAddPts} б.)</span>
                      <span>{formatPromoNumber(balances.ctf)} б.</span>
                    </div>
                    <div className="text-xs opacity-90">
                      Станет: {formatPromoNumber(balances.ctf + ctfAddPts)} б.
                    </div>
                  </Button>
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </Modal>
  );
};
