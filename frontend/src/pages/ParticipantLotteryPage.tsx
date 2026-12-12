import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Clock, Dices, Sparkles, Volume2, VolumeX } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  classifySpinOutcome,
  getSoundMuted,
  playLoseSound,
  playWinFanfare,
  setSoundMuted,
  startWheelTickSequence,
  type SpinOutcome,
} from "@/features/lottery/lib/casinoAudio";
import { LotteryEffectsOverlay } from "@/features/lottery/ui/LotteryEffectsOverlay";
import { LotteryWheel } from "@/features/lottery/ui/LotteryWheel";
import "@/features/lottery/ui/casinoWheel.css";
import { lotteryApi } from "@/shared/api/services/lottery";
import { GameTabs } from "@/features/blackjack/GameTabs";
import {
  REWARD_TYPE_LABELS,
  STAKE_SOURCE_LABELS,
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
  <GameTabs><WheelPage /></GameTabs>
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
  const stopTicksRef = useRef<(() => void) | null>(null);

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

  useEffect(() => {
    return () => {
      stopTicksRef.current?.();
    };
  }, []);

  const handleToggleSound = () => {
    const next = !soundMuted;
    setSoundMutedState(next);
    setSoundMuted(next);
    if (next) {
      stopTicksRef.current?.();
      stopTicksRef.current = null;
    }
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

      const prefersReducedMotion =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      stopTicksRef.current?.();
      stopTicksRef.current = soundMuted
        ? null
        : startWheelTickSequence(prefersReducedMotion ? 150 : 4000);
    } catch (error) {
      stopTicksRef.current?.();
      stopTicksRef.current = null;
      setIsSpinning(false);
      push({
        title: error instanceof Error ? error.message : "Не удалось прокрутить колесо",
        variant: "error",
      });
    }
  };

  const handleWheelAnimationEnd = useCallback(() => {
    stopTicksRef.current?.();
    stopTicksRef.current = null;
    setIsSpinning(false);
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

  const handleApplyTarget = async (targetSlot: number) => {
    if (!state?.pendingSpin) return;
    setIsApplyingTarget(true);
    try {
      const result = await lotteryApi.applyTarget(state.pendingSpin.id, targetSlot);
      setState(result.state);
      setLastSpin(result.spin);
      setIsTargetModalOpen(false);
      push({
        title: `Награда применена: ${result.spin.rewardLabel}`,
        variant: result.spin.rewardType.startsWith("SUB_") ? "info" : "success",
      });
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
          <span>Баллы зарезервированы. Завершите раздачу на вкладке «Блэкджек», чтобы крутить колесо.</span>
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
                Выберите лабораторную или контрольную точку, чтобы завершить прокрут.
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
              sectors={state.rewards.map((r) => ({
                id: r.id,
                label: r.label,
                weight: r.weight,
                color: r.color,
              }))}
              spinning={isSpinning}
              targetIndex={wheelTargetIdx}
              spinKey={spinKey}
              onSpinEnd={handleWheelAnimationEnd}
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
                    <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        Доступно: <strong className="text-foreground">{formatNumber(selectedOption.current)}</strong>
                      </span>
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
            <h2 className="mb-3 text-base font-semibold text-foreground">Возможные награды</h2>
            <div className="space-y-2">
              {state.rewards.map((reward) => (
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
                    <span className="truncate font-medium text-foreground">{reward.label}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="hidden text-xs text-muted-foreground sm:inline">
                      {REWARD_TYPE_LABELS[reward.rewardType]}
                    </span>
                    <Badge tone="neutral">{formatNumber(reward.probabilityPercent)}%</Badge>
                  </div>
                </div>
              ))}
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
                    </td>
                    <td className="py-2 pr-3 font-medium" style={{ color: spin.rewardColor }}>
                      {spin.rewardLabel}
                    </td>
                    <td className="py-2 pr-3 text-xs">
                      {spin.status === "PENDING_TARGET"
                        ? "Ожидает выбора цели"
                        : spin.rewardType === "EXAM_GRADE"
                          ? `Экзамен: ${formatNumber(spin.newValue)}`
                          : `${spin.targetSlot != null ? `${spin.rewardType.includes("LAB") ? "ЛР" : "КТ"} ${spin.targetSlot}: ` : "CTF: "}${spin.appliedDelta != null && spin.appliedDelta > 0 ? "+" : ""}${formatNumber(spin.appliedDelta)} (${formatNumber(spin.newValue)})`}
                    </td>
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
        {state.pendingSpin && (
          <div className="space-y-4">
            <div className="text-sm text-muted-foreground">
              {state.pendingSpin.rewardType === "ADD_LAB" &&
                "Выберите лабораторную работу для начисления баллов (не выше максимума ЛР):"}
              {state.pendingSpin.rewardType === "SUB_LAB" &&
                "Выберите лабораторную работу для списания штрафных баллов:"}
              {state.pendingSpin.rewardType === "ADD_KT" &&
                "Выберите контрольную точку (КТ) для начисления баллов (не выше максимума КТ):"}
              {state.pendingSpin.rewardType === "SUB_KT" &&
                "Выберите контрольную точку (КТ) для списания штрафных баллов:"}
            </div>

            {deadlineCountdown && (
              <div className="flex items-center gap-2 rounded-sm border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-warning">
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Если не выбрать в течение <strong>{deadlineCountdown}</strong>, штраф спишется автоматически с работы с наибольшим баллом.
                </span>
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              {state.pendingSpin.rewardType.includes("LAB")
                ? state.balances.labs.map((lab) => {
                    const isSub = state.pendingSpin!.rewardType === "SUB_LAB";
                    const disabled = isApplyingTarget || (isSub && lab.current <= 0);
                    const deltaVal = state.pendingSpin!.rewardValue;
                    const nextVal = isSub
                      ? Math.max(0, lab.current - deltaVal)
                      : Math.min(lab.max, lab.current + deltaVal);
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
                          {isSub && lab.current <= 0
                            ? "Нет баллов для списания"
                            : `Станет: ${formatNumber(nextVal)} / ${formatNumber(lab.max)}`}
                        </div>
                      </Button>
                    );
                  })
                : state.balances.kts.map((kt) => {
                    const isSub = state.pendingSpin!.rewardType === "SUB_KT";
                    const disabled =
                      isApplyingTarget ||
                      (isSub ? kt.current <= 0 : !kt.selectableForAdd);
                    const deltaVal = state.pendingSpin!.rewardValue;
                    const nextVal = isSub
                      ? Math.max(0, kt.current - deltaVal)
                      : Math.min(kt.max, kt.current + deltaVal);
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
                          {isSub && kt.current <= 0
                            ? "Нет баллов для списания"
                            : !isSub && !kt.selectableForAdd
                              ? "КТ ещё не настроена"
                              : `Станет: ${formatNumber(nextVal)}${kt.max > 0 ? ` / ${formatNumber(kt.max)}` : ""}`}
                        </div>
                      </Button>
                    );
                  })}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
