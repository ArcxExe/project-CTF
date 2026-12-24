import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Clock, Dices, Sparkles, Volume2, VolumeX } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  classifySpinOutcome,
  getSoundMuted,
  playLoseSound,
  playWheelTick,
  playWinFanfare,
  setSoundMuted,
  type SpinOutcome,
} from "@/features/lottery/lib/casinoAudio";
import { LotteryEffectsOverlay } from "@/features/lottery/ui/LotteryEffectsOverlay";
import { LotteryWheel } from "@/features/lottery/ui/LotteryWheel";
import { SpinOutcomeBadge } from "@/features/lottery/ui/SpinOutcomeBadge";
import "@/features/lottery/ui/casinoWheel.css";
import { lotteryApi } from "@/shared/api/services/lottery";
import { ParticipantGames } from "@/features/lottery/ui/ParticipantGames";
import {
  REWARD_TYPE_LABELS,
  STAKE_SOURCE_LABELS,
  formatAllocationTarget,
  scaleRewardValue,
  type LotterySpin,
  type LotteryStakeSource,
  type StudentLotteryState,
} from "@/shared/types/lottery";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { cn } from "@/shared/lib/cn";

function formatNumber(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "0";
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatSpinAllocations(spin: LotterySpin): string {
  const unit = spin.rewardType.includes("LAB") ? "ЛР" : spin.rewardType.includes("KT") ? "КТ" : "CTF";
  if (spin.allocations && spin.allocations.length > 0) {
    return spin.allocations
      .map(
        (a) =>
          `${formatAllocationTarget(a, spin.rewardType)}: ${a.delta > 0 ? "+" : ""}${formatNumber(a.delta)} (${formatNumber(a.newValue)})`,
      )
      .join(", ");
  }
  return `${spin.targetSlot != null ? `${unit} ${spin.targetSlot}: ` : "CTF: "}${spin.appliedDelta != null && spin.appliedDelta > 0 ? "+" : ""}${formatNumber(spin.appliedDelta)} (${formatNumber(spin.newValue)})`;
}

function formatScaledDisplayLabel(
  label: string,
  type: LotterySpin["rewardType"],
  baseValue: number,
  multiplier: number,
): string {
  if (type === "EXAM_GRADE" || multiplier <= 1.005) {
    return label;
  }
  const scaled = scaleRewardValue(type, baseValue, multiplier);
  const sign = type.startsWith("SUB_") ? "−" : "+";
  const target = type.includes("CTF") ? "CTF" : type.includes("LAB") ? "ЛР" : "КТ";
  return `${sign}${formatNumber(scaled)} ${target}`;
}
function formatRemainingTime(deadlineIso: string | null | undefined, nowMs: number): string | null {
  if (!deadlineIso) return null;
  const target = new Date(deadlineIso).getTime();
  if (Number.isNaN(target)) return null;
  const diffSec = Math.max(0, Math.floor((target - nowMs) / 1000));
  const min = Math.floor(diffSec / 60);
  const sec = diffSec % 60;
  return `${min}:${String(sec).padStart(2, "0")}`;
}

interface StakeOption {
  key: string;
  source: LotteryStakeSource;
  slot: number | null;
  label: string;
  current: number;
  max: number | null;
  minBet: number;
  step: number;
  eligible: boolean;
}

export const ParticipantLotteryPage = () => (
  <ParticipantGames><WheelPage /></ParticipantGames>
);

const WheelPage = () => {
  const { push } = useToastStore();
  const [state, setState] = useState<StudentLotteryState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedStakeKey, setSelectedStakeKey] = useState<string>("");
  const [stakeAmount, setStakeAmount] = useState<string>("");

  const [isSpinning, setIsSpinning] = useState(false);
  const [wheelTargetIdx, setWheelTargetIdx] = useState<number | null>(null);
  const [spinKey, setSpinKey] = useState(0);
  const [pendingRevealState, setPendingRevealState] = useState<StudentLotteryState | null>(null);
  const [lastSpin, setLastSpin] = useState<LotterySpin | null>(null);

  const [isTargetModalOpen, setIsTargetModalOpen] = useState(false);
  const [isApplyingTarget, setIsApplyingTarget] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [soundMuted, setSoundMutedState] = useState(() => getSoundMuted());
  const [activeEffect, setActiveEffect] = useState<SpinOutcome | null>(null);
  const [effectKey, setEffectKey] = useState(0);
  const [lastOutcome, setLastOutcome] = useState<SpinOutcome | null>(null);
  const [frozenSectors, setFrozenSectors] = useState<Array<{ id: string; label: string; weight: number; color: string }> | null>(null);

  const loadState = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await lotteryApi.getStudentState();
      setState(data);
      if (data.pendingSpin) {
        setIsTargetModalOpen(true);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Не удалось загрузить лотерею";
      setErrorMsg(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handleToggleSound = () => {
    const next = !soundMuted;
    setSoundMutedState(next);
    setSoundMuted(next);
  };

  useEffect(() => {
    if (!state?.pendingSpin?.targetDeadlineAt) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [state?.pendingSpin?.targetDeadlineAt]);

  const stakeOptions = useMemo<StakeOption[]>(() => {
    if (!state) return [];
    const opts: StakeOption[] = [];
    if (state.config.acceptCtf) {
      opts.push({
        key: "CTF",
        source: "CTF",
        slot: null,
        label: "Баллы CTF",
        current: state.balances.ctf,
        max: null,
        minBet: state.config.minBetCtf,
        step: 1,
        eligible: state.balances.ctf >= state.config.minBetCtf,
      });
    }
    if (state.config.acceptLab) {
      for (const lab of state.balances.labs) {
        opts.push({
          key: `LAB-${lab.slot}`,
          source: "LAB",
          slot: lab.slot,
          label: lab.label,
          current: lab.current,
          max: lab.max,
          minBet: state.config.minBetLab,
          step: 0.5,
          eligible: lab.current >= state.config.minBetLab,
        });
      }
    }
    if (state.config.acceptKt) {
      for (const kt of state.balances.kts) {
        opts.push({
          key: `KT-${kt.slot}`,
          source: "KT",
          slot: kt.slot,
          label: kt.label,
          current: kt.current,
          max: kt.max > 0 ? kt.max : null,
          minBet: state.config.minBetKt,
          step: 0.5,
          eligible: kt.current >= state.config.minBetKt,
        });
      }
    }
    return opts;
  }, [state]);

  const selectedOption = useMemo(
    () => stakeOptions.find((o) => o.key === selectedStakeKey) ?? null,
    [stakeOptions, selectedStakeKey],
  );

  useEffect(() => {
    if (stakeOptions.length === 0) return;
    if (!selectedOption || !selectedOption.eligible) {
      const firstEligible = stakeOptions.find((o) => o.eligible) ?? stakeOptions[0];
      setSelectedStakeKey(firstEligible.key);
      setStakeAmount(String(firstEligible.minBet));
    }
  }, [stakeOptions, selectedOption]);

  const handleSelectOption = (opt: StakeOption) => {
    setSelectedStakeKey(opt.key);
    setStakeAmount(String(Math.min(opt.current, opt.minBet)));
  };

  const parsedAmount = Number(stakeAmount);
  const stakeMultiplier = useMemo(() => {
    if (!selectedOption || !Number.isFinite(parsedAmount) || parsedAmount <= 0 || selectedOption.minBet <= 0) {
      return 1;
    }
    return Math.max(1, Number((parsedAmount / selectedOption.minBet).toFixed(2)));
  }, [selectedOption, parsedAmount]);

  const liveWheelSectors = useMemo(
    () =>
      (state?.rewards ?? []).map((r) => ({
        id: r.id,
        label: formatScaledDisplayLabel(r.label, r.rewardType, r.rewardValue, stakeMultiplier),
        weight: r.weight,
        color: r.color,
      })),
    [state?.rewards, stakeMultiplier],
  );

  const canSpin =
    Boolean(state?.config.enabled) &&
    !state?.blackjackActive &&
    !state?.pendingSpin &&
    !isSpinning &&
    Boolean(selectedOption?.eligible) &&
    Number.isFinite(parsedAmount) &&
    selectedOption != null &&
    parsedAmount >= selectedOption.minBet &&
    parsedAmount <= selectedOption.current &&
    (selectedOption.source !== "CTF" || Number.isInteger(parsedAmount));

  const handleSpin = async () => {
    if (!selectedOption || !canSpin) return;
    setIsSpinning(true);
    setFrozenSectors(liveWheelSectors);
    setLastSpin(null);
    setLastOutcome(null);
    setActiveEffect(null);
    try {
      const result = await lotteryApi.spin({
        stakeSource: selectedOption.source,
        stakeSlot: selectedOption.slot,
        stakeAmount: parsedAmount,
      });
      setWheelTargetIdx(result.rewardIndex);
      setSpinKey((k) => k + 1);
      setPendingRevealState(result.state);
      setLastSpin(result.spin);
    } catch (error) {
      setIsSpinning(false);
      setFrozenSectors(null);
      push({
        title: error instanceof Error ? error.message : "Не удалось прокрутить колесо",
        variant: "error",
      });
    }
  };

  const handlePegPass = useCallback(
    (speedRatio: number) => {
      if (!soundMuted) {
        playWheelTick(speedRatio);
      }
    },
    [soundMuted],
  );

  const handleWheelAnimationEnd = useCallback(() => {
    setIsSpinning(false);
    setFrozenSectors(null);
    if (pendingRevealState) {
      setState(pendingRevealState);
      setPendingRevealState(null);
      if (lastSpin) {
        const outcome = classifySpinOutcome(lastSpin);
        setLastOutcome(outcome);
        setActiveEffect(outcome);
        setEffectKey((k) => k + 1);

        if (!soundMuted) {
          if (outcome === "lose") {
            playLoseSound();
          } else {
            playWinFanfare(outcome === "jackpot");
          }
        }
      }
      if (pendingRevealState.pendingSpin) {
        setIsTargetModalOpen(true);
      } else if (lastSpin) {
        push({
          title: `Выпало: ${lastSpin.rewardLabel}`,
          variant: lastSpin.rewardType.startsWith("SUB_") ? "info" : "success",
        });
      }
    }
  }, [pendingRevealState, lastSpin, soundMuted, push]);

  const handleApplyTarget = async (targetSlot: number | null, targetSource?: LotteryStakeSource) => {
    if (!state?.pendingSpin) return;
    setIsApplyingTarget(true);
    try {
      const result = targetSource
        ? await lotteryApi.applyTarget(state.pendingSpin.id, targetSlot, targetSource)
        : await lotteryApi.applyTarget(state.pendingSpin.id, targetSlot);
      setState(result.state);
      setLastSpin(result.spin);
      if (result.spin.status === "PENDING_TARGET") {
        const verb = result.spin.rewardType.startsWith("SUB_") ? "списать" : "распределить";
        push({
          title: `Начислено! Осталось ${verb}: ${formatNumber(result.spin.remainingValue)} б.`,
          variant: "info",
        });
      } else {
        setIsTargetModalOpen(false);
        push({
          title: `Награда применена: ${result.spin.rewardLabel}`,
          variant: result.spin.rewardType.startsWith("SUB_") ? "info" : "success",
        });
      }
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось применить награду",
        variant: "error",
      });
    } finally {
      setIsApplyingTarget(false);
    }
  };

  if (isLoading) {
    return <Loader label="Загрузка лотерейного колеса..." />;
  }

  if (errorMsg || !state) {
    return (
      <div className="space-y-4">
        <PageHeader title="Додеп" />
        <Card>
          <div className="flex items-center gap-3 text-sm text-danger">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{errorMsg ?? "Не удалось загрузить данные"}</span>
          </div>
        </Card>
      </div>
    );
  }

  const remainingAfterStake =
    selectedOption && Number.isFinite(parsedAmount)
      ? Math.max(0, selectedOption.current - parsedAmount)
      : selectedOption?.current ?? 0;

  const deadlineCountdown = formatRemainingTime(state.pendingSpin?.targetDeadlineAt, nowMs);

  return (
    <div className="space-y-6">
      <LotteryEffectsOverlay
        effect={activeEffect}
        effectKey={effectKey}
        onComplete={() => setActiveEffect(null)}
      />
      <PageHeader
        title={state.config.title || "Додеп"}
        subtitle={
          state.config.description ||
          "Выберите, какие баллы поставить, крутите колесо и получайте награду."
        }
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label="Переключить звук"
            onClick={handleToggleSound}
          >
            {soundMuted ? (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4 text-primary" aria-hidden="true" />
            )}
            <span>{soundMuted ? "Звук выкл" : "Звук вкл"}</span>
          </Button>
        }
      />

      {state.blackjackActive && (
        <Card className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>Баллы зарезервированы. Завершите раздачу в игре «Блэкджек», чтобы крутить колесо.</span>
          <Button size="sm" variant="secondary" onClick={() => void loadState()}>Обновить</Button>
        </Card>
      )}

      {!state.config.enabled && (
        <Card className="border-amber-500/30 bg-amber-500/[0.08]">
          <div className="flex items-center gap-3 text-sm text-warning">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              Лотерейное колесо сейчас отключено преподавателем. Новые прокруты временно недоступны.
            </span>
          </div>
        </Card>
      )}

      {state.pendingSpin && (
        <Card className="border-primary/40 bg-primary/5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-foreground">
                Ожидает выбора: {state.pendingSpin.rewardLabel}
              </div>
              <div className="text-xs text-muted-foreground">
                Выберите цель для распределения баллов, чтобы завершить прокрут.
                {deadlineCountdown && ` Осталось времени: ${deadlineCountdown}.`}
              </div>
            </div>
            <Button type="button" onClick={() => setIsTargetModalOpen(true)}>
              Выбрать цель
            </Button>
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div
          className={cn(
            "casino-stage p-5 sm:p-6",
            !isSpinning && lastOutcome === "lose" && "casino-stage--lose",
            !isSpinning && (lastOutcome === "win" || lastOutcome === "jackpot") && "casino-stage--win",
          )}
        >
          <div className="casino-stage__rays" aria-hidden="true" />
          <Sparkles className="casino-sparkle left-5 top-5 h-5 w-5" style={{ animationDelay: "0s" }} aria-hidden="true" />
          <Sparkles className="casino-sparkle right-6 top-8 h-4 w-4" style={{ animationDelay: "0.8s" }} aria-hidden="true" />
          <Sparkles className="casino-sparkle bottom-14 left-7 h-4 w-4" style={{ animationDelay: "1.4s" }} aria-hidden="true" />
          <Sparkles className="casino-sparkle bottom-10 right-7 h-5 w-5" style={{ animationDelay: "0.4s" }} aria-hidden="true" />

          <div className="relative z-10 flex flex-col items-center gap-5">
            <div className="text-center">
              <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-300">
                ★ Испытай удачу ★
              </div>
              <h2 className="mt-0.5 text-lg font-extrabold tracking-tight text-white">
                Колесо фортуны
              </h2>
            </div>

            <LotteryWheel
              sectors={frozenSectors ?? liveWheelSectors}
              spinning={isSpinning}
              targetIndex={wheelTargetIdx}
              spinKey={spinKey}
              onSpinEnd={handleWheelAnimationEnd}
              onPegPass={handlePegPass}
            />

            <button
              type="button"
              disabled={!canSpin}
              onClick={handleSpin}
              className="casino-spin-btn inline-flex min-h-[46px] w-full max-w-xs items-center justify-center gap-2 rounded-sm px-6 py-2.5 text-base disabled:pointer-events-none disabled:opacity-50"
            >
              <Dices className="h-5 w-5" aria-hidden="true" />
              <span>{isSpinning ? "Крутится..." : "Крутить колесо"}</span>
            </button>

            {lastSpin && !isSpinning && (
              <div
                className={cn(
                  "w-full rounded-sm p-3 text-center transition-all",
                  lastOutcome === "lose" ? "casino-lose-banner" : "casino-win-banner",
                )}
              >
                <div className="flex items-center justify-center gap-2 text-sm font-bold">
                  <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {lastOutcome === "jackpot"
                      ? `ДЖЕКПОТ! ${lastSpin.rewardLabel}`
                      : lastOutcome === "lose"
                        ? `Не повезло: ${lastSpin.rewardLabel}`
                        : `Поздравляем! ${lastSpin.rewardLabel}`}
                  </span>
                </div>
                {lastSpin.status === "APPLIED" && (
                  <div className="mt-1 text-xs opacity-90">
                    {lastSpin.rewardType === "EXAM_GRADE"
                      ? `Оценка за экзамен установлена: ${formatNumber(lastSpin.newValue)}`
                      : lastSpin.allocations && lastSpin.allocations.length > 0
                        ? formatSpinAllocations(lastSpin)
                        : `Изменение: ${lastSpin.appliedDelta != null && lastSpin.appliedDelta > 0 ? "+" : ""}${formatNumber(lastSpin.appliedDelta)} (итог: ${formatNumber(lastSpin.newValue)})`}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="mb-3 text-base font-semibold text-foreground">Что ставим</h2>
            {stakeOptions.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                Преподаватель ещё не разрешил ни один источник баллов для ставок.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid max-h-[260px] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {stakeOptions.map((opt) => {
                    const isSelected = selectedOption?.key === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={!opt.eligible || isSpinning}
                        onClick={() => handleSelectOption(opt)}
                        className={cn(
                          "flex flex-col items-start rounded-sm border px-3 py-2 text-left transition-colors",
                          isSelected
                            ? "border-primary bg-primary/10 text-foreground"
                            : "border-border bg-surface hover:bg-surface-hover",
                          (!opt.eligible || isSpinning) && "cursor-not-allowed opacity-50",
                        )}
                      >
                        <div className="flex w-full items-center justify-between gap-2 text-xs font-semibold">
                          <span>{opt.label}</span>
                          <span className="text-muted-foreground">
                            {formatNumber(opt.current)}
                            {opt.max != null ? ` / ${formatNumber(opt.max)}` : ""} б.
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                          {opt.eligible
                            ? `Мин. ставка: ${formatNumber(opt.minBet)}`
                            : `Недостаточно (нужно от ${formatNumber(opt.minBet)})`}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedOption && (
                  <div className="space-y-3 rounded-sm border border-border bg-muted/30 p-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="min-w-[140px] flex-1">
                        <Input
                          label={`Сумма ставки (${selectedOption.label})`}
                          type="number"
                          min={selectedOption.minBet}
                          max={selectedOption.current}
                          step={selectedOption.source === "CTF" ? 1 : "any"}
                          disabled={!selectedOption.eligible || isSpinning}
                          value={stakeAmount}
                          onChange={(e) => setStakeAmount(e.target.value)}
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={!selectedOption.eligible || isSpinning}
                        onClick={() => setStakeAmount(String(selectedOption.minBet))}
                      >
                        Мин
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={!selectedOption.eligible || isSpinning}
                        onClick={() => setStakeAmount(String(selectedOption.current))}
                      >
                        Макс
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        Доступно: <strong className="text-foreground">{formatNumber(selectedOption.current)}</strong>
                      </span>
                      <Badge tone={stakeMultiplier > 1 ? "warning" : "neutral"}>
                        Множитель наград: ×{formatNumber(stakeMultiplier)}
                      </Badge>
                      <span>
                        Останется после ставки:{" "}
                        <strong className="text-foreground">{formatNumber(remainingAfterStake)}</strong>
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </Card>

          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">Возможные награды</h2>
              {stakeMultiplier > 1 && (
                <Badge tone="warning">С учётом ×{formatNumber(stakeMultiplier)}</Badge>
              )}
            </div>
            <div className="space-y-2">
              {state.rewards.map((reward) => {
                const scaledLabel = formatScaledDisplayLabel(
                  reward.label,
                  reward.rewardType,
                  reward.rewardValue,
                  stakeMultiplier,
                );
                const isScaled = reward.rewardType !== "EXAM_GRADE" && stakeMultiplier > 1.005;
                return (
                  <div
                    key={reward.id}
                    className="flex items-center justify-between gap-3 rounded-sm border border-border px-3 py-2 text-sm"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: reward.color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-medium text-foreground">{scaledLabel}</div>
                        {isScaled && (
                          <div className="text-[11px] text-muted-foreground">
                            База: {reward.label}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="hidden text-xs text-muted-foreground sm:inline">
                        {REWARD_TYPE_LABELS[reward.rewardType]}
                      </span>
                      <Badge tone="neutral">{formatNumber(reward.probabilityPercent)}%</Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>

      <Card>
        <h2 className="mb-3 text-base font-semibold text-foreground">История прокрутов</h2>
        {state.history.length === 0 ? (
          <div className="py-4 text-center text-sm text-muted-foreground">
            У вас пока нет прокрутов.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2 pr-3 font-semibold">Дата</th>
                  <th className="py-2 pr-3 font-semibold">Ставка</th>
                  <th className="py-2 pr-3 font-semibold">Награда</th>
                  <th className="py-2 pr-3 font-semibold">Результат</th>
                  <th className="py-2 pr-3 font-semibold">Исход</th>
                  <th className="py-2 font-semibold">Статус</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {state.history.map((spin) => (
                  <tr key={spin.id}>
                    <td className="py-2 pr-3 whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(spin.createdAt)}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {STAKE_SOURCE_LABELS[spin.stakeSource]}
                      {spin.stakeSlot != null ? ` ${spin.stakeSlot}` : ""}: −{formatNumber(spin.stakeAmount)}
                      {spin.stakeMultiplier > 1 && (
                        <span className="ml-1.5 text-xs font-semibold text-amber-500">
                          ×{formatNumber(spin.stakeMultiplier)}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-medium" style={{ color: spin.rewardColor }}>
                      {spin.rewardLabel}
                    </td>
                    <td className="py-2 pr-3 text-xs">
                      {spin.status === "PENDING_TARGET"
                        ? `Осталось распределить: ${formatNumber(spin.remainingValue > 0 ? spin.remainingValue : spin.rewardValue)}`
                        : spin.rewardType === "EXAM_GRADE"
                          ? `Экзамен: ${formatNumber(spin.newValue)}`
                          : formatSpinAllocations(spin)}
                    </td>
                    <td className="py-2 pr-3"><SpinOutcomeBadge spin={spin} /></td>
                    <td className="py-2">
                      <Badge tone={spin.status === "PENDING_TARGET" ? "warning" : "success"}>
                        {spin.status === "PENDING_TARGET"
                          ? "Выбрать цель"
                          : spin.autoApplied
                            ? "Авто"
                            : "Готово"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(state.pendingSpin) && isTargetModalOpen}
        title={
          state.pendingSpin
            ? `Выберите цель: ${state.pendingSpin.rewardLabel}`
            : "Выберите цель"
        }
        onClose={() => {
          if (!isApplyingTarget) {
            setIsTargetModalOpen(false);
          }
        }}
      >
        {state.pendingSpin && (() => {
          const pendingSpin = state.pendingSpin;
          const pendingRemaining =
            pendingSpin.remainingValue > 0 ? pendingSpin.remainingValue : pendingSpin.rewardValue;
          const isSub = pendingSpin.rewardType === "SUB_LAB" || pendingSpin.rewardType === "SUB_KT";
          const nativeSource: LotteryStakeSource = pendingSpin.rewardType.includes("LAB") ? "LAB" : "KT";
          const hasNativeLabCapacity = state.balances.labs.some((l) => l.max - l.current > 0.005);
          const hasNativeKtCapacity = state.balances.kts.some(
            (k) => k.selectableForAdd && k.max - k.current > 0.005,
          );
          const hasAnyKtConfigured = state.balances.kts.some((k) => k.selectableForAdd);
          const crossCategoryUnlocked =
            !isSub &&
            ((nativeSource === "KT" && !hasNativeKtCapacity) ||
              (nativeSource === "LAB" && !hasNativeLabCapacity));
          const ctfAddPts = Math.max(1, Math.round(pendingRemaining));

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-primary/30 bg-primary/5 px-3 py-2">
                <span className="text-sm text-foreground">
                  {isSub ? "Осталось списать:" : "Осталось распределить:"}{" "}
                  <strong className="text-primary">{formatNumber(pendingRemaining)} б.</strong>
                </span>
                {pendingSpin.stakeMultiplier > 1 && (
                  <Badge tone="warning">×{formatNumber(pendingSpin.stakeMultiplier)}</Badge>
                )}
              </div>

              {pendingSpin.allocations && pendingSpin.allocations.length > 0 && (
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {pendingSpin.allocations.map((a, idx) => (
                    <Badge key={`${a.source ?? "native"}-${a.slot ?? "ctf"}-${idx}`} tone="neutral">
                      {formatAllocationTarget(a, pendingSpin.rewardType)}: {a.delta > 0 ? "+" : ""}
                      {formatNumber(a.delta)}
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
                  : (
                    <>
                      {pendingSpin.rewardType === "ADD_LAB" &&
                        "Выберите лабораторную работу для начисления баллов (при достижении максимума остаток можно распределить дальше):"}
                      {pendingSpin.rewardType === "SUB_LAB" &&
                        "Выберите лабораторную работу для списания штрафных баллов:"}
                      {pendingSpin.rewardType === "ADD_KT" &&
                        "Выберите контрольную точку (КТ) для начисления баллов (при достижении максимума остаток можно распределить дальше):"}
                      {pendingSpin.rewardType === "SUB_KT" &&
                        "Выберите контрольную точку (КТ) для списания штрафных баллов:"}
                    </>
                  )}
              </div>

              {deadlineCountdown && (
                <div className="flex items-center gap-2 rounded-sm border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-warning">
                  <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Если не выбрать в течение <strong>{deadlineCountdown}</strong>, штраф спишется автоматически с работы с наибольшим баллом.
                  </span>
                </div>
              )}

              {!crossCategoryUnlocked ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {pendingSpin.rewardType.includes("LAB")
                    ? state.balances.labs.map((lab) => {
                        const isFull = !isSub && lab.max - lab.current <= 0.005;
                        const isZero = isSub && lab.current <= 0.005;
                        const disabled = isApplyingTarget || isZero || isFull;
                        const nextVal = isSub
                          ? Math.max(0, lab.current - pendingRemaining)
                          : Math.min(lab.max, lab.current + pendingRemaining);
                        const stepDelta = Number((nextVal - lab.current).toFixed(2));
                        const leftover = Number(Math.max(0, pendingRemaining - Math.abs(stepDelta)).toFixed(2));
                        return (
                          <Button
                            key={lab.slot}
                            type="button"
                            variant="secondary"
                            disabled={disabled}
                            className="h-auto flex-col items-start gap-1 py-2.5 text-left"
                            onClick={() => handleApplyTarget(lab.slot)}
                          >
                            <div className="flex w-full items-center justify-between text-sm font-semibold">
                              <span>{lab.label}</span>
                              <span>
                                {formatNumber(lab.current)} / {formatNumber(lab.max)}
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {isZero
                                ? "Нет баллов для списания"
                                : isFull
                                  ? "Уже максимум"
                                  : `Станет: ${formatNumber(nextVal)} / ${formatNumber(lab.max)}${leftover > 0 ? ` (остаток ${formatNumber(leftover)})` : ""}`}
                            </div>
                          </Button>
                        );
                      })
                    : state.balances.kts.map((kt) => {
                        const isFull = !isSub && kt.selectableForAdd && kt.max - kt.current <= 0.005;
                        const isZero = isSub && kt.current <= 0.005;
                        const disabled =
                          isApplyingTarget ||
                          (isSub ? isZero : !kt.selectableForAdd || isFull);
                        const nextVal = isSub
                          ? Math.max(0, kt.current - pendingRemaining)
                          : Math.min(kt.max, kt.current + pendingRemaining);
                        const stepDelta = Number((nextVal - kt.current).toFixed(2));
                        const leftover = Number(Math.max(0, pendingRemaining - Math.abs(stepDelta)).toFixed(2));
                        return (
                          <Button
                            key={kt.slot}
                            type="button"
                            variant="secondary"
                            disabled={disabled}
                            className="h-auto flex-col items-start gap-1 py-2.5 text-left"
                            onClick={() => handleApplyTarget(kt.slot)}
                          >
                            <div className="flex w-full items-center justify-between text-sm font-semibold">
                              <span>{kt.label}</span>
                              <span>
                                {formatNumber(kt.current)}
                                {kt.max > 0 ? ` / ${formatNumber(kt.max)}` : ""}
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {isZero
                                ? "Нет баллов для списания"
                                : !isSub && !kt.selectableForAdd
                                  ? "КТ ещё не настроена"
                                  : isFull
                                    ? "Уже максимум"
                                    : `Станет: ${formatNumber(nextVal)}${kt.max > 0 ? ` / ${formatNumber(kt.max)}` : ""}${leftover > 0 ? ` (остаток ${formatNumber(leftover)})` : ""}`}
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
                        {state.balances.labs.map((lab) => {
                          const isFull = lab.max - lab.current <= 0.005;
                          const nextVal = Math.min(lab.max, lab.current + pendingRemaining);
                          const stepDelta = Number((nextVal - lab.current).toFixed(2));
                          const leftover = Number(Math.max(0, pendingRemaining - stepDelta).toFixed(2));
                          return (
                            <Button
                              key={lab.slot}
                              type="button"
                              variant="secondary"
                              disabled={isApplyingTarget || isFull}
                              className="h-auto flex-col items-start gap-1 py-2.5 text-left"
                              onClick={() => handleApplyTarget(lab.slot, "LAB")}
                            >
                              <div className="flex w-full items-center justify-between text-sm font-semibold">
                                <span>{lab.label}</span>
                                <span>
                                  {formatNumber(lab.current)} / {formatNumber(lab.max)}
                                </span>
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {isFull
                                  ? "Уже максимум"
                                  : `Станет: ${formatNumber(nextVal)} / ${formatNumber(lab.max)}${leftover > 0 ? ` (остаток ${formatNumber(leftover)})` : ""}`}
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
                        {state.balances.kts.map((kt) => {
                          const isFull = kt.selectableForAdd && kt.max - kt.current <= 0.005;
                          const disabled = isApplyingTarget || !kt.selectableForAdd || isFull;
                          const nextVal = Math.min(kt.max, kt.current + pendingRemaining);
                          const stepDelta = Number((nextVal - kt.current).toFixed(2));
                          const leftover = Number(Math.max(0, pendingRemaining - stepDelta).toFixed(2));
                          return (
                            <Button
                              key={kt.slot}
                              type="button"
                              variant="secondary"
                              disabled={disabled}
                              className="h-auto flex-col items-start gap-1 py-2.5 text-left"
                              onClick={() => handleApplyTarget(kt.slot, "KT")}
                            >
                              <div className="flex w-full items-center justify-between text-sm font-semibold">
                                <span>{kt.label}</span>
                                <span>
                                  {formatNumber(kt.current)}
                                  {kt.max > 0 ? ` / ${formatNumber(kt.max)}` : ""}
                                </span>
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {!kt.selectableForAdd
                                  ? "КТ ещё не настроена"
                                  : isFull
                                    ? "Уже максимум"
                                    : `Станет: ${formatNumber(nextVal)}${kt.max > 0 ? ` / ${formatNumber(kt.max)}` : ""}${leftover > 0 ? ` (остаток ${formatNumber(leftover)})` : ""}`}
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
                      disabled={isApplyingTarget}
                      className="h-auto w-full flex-col items-start gap-1 py-2.5 text-left"
                      onClick={() => handleApplyTarget(null, "CTF")}
                    >
                      <div className="flex w-full items-center justify-between text-sm font-semibold">
                        <span>Зачислить остаток в CTF (+{ctfAddPts} б.)</span>
                        <span>{formatNumber(state.balances.ctf)} б.</span>
                      </div>
                      <div className="text-xs opacity-90">
                        Станет: {formatNumber(state.balances.ctf + ctfAddPts)} б.
                      </div>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};
