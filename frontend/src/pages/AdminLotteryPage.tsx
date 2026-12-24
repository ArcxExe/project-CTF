import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Dices, Plus, Power, Save, Trash2 } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { LotteryWheel } from "@/features/lottery/ui/LotteryWheel";
import { DodepAccessControl } from "@/features/lottery/ui/DodepAccessControl";
import { SpinOutcomeBadge } from "@/features/lottery/ui/SpinOutcomeBadge";
import { GameHistoryFilters, useHistoryFilters } from "@/features/lottery/ui/GameHistoryFilters";
import { lotteryApi } from "@/shared/api/services/lottery";
import { AdminGameTabs } from "@/features/blackjack/GameTabs";
import {
  REWARD_TYPE_LABELS,
  STAKE_SOURCE_LABELS,
  formatAllocationTarget,
  suggestRewardLabel,
  type LotteryConfig,
  type LotteryRewardInput,
  type LotteryRewardType,
  type LotterySpin,
  type GameHistoryInfo,
} from "@/shared/types/lottery";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

const PRESET_COLORS = [
  "#10b981",
  "#3b82f6",
  "#8b5cf6",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#06b6d4",
  "#6366f1",
];

interface EditableReward extends LotteryRewardInput {
  localKey: string;
  labelManuallyEdited: boolean;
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

function formatNumber(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

export const AdminLotteryPage = () => (
  <div className="space-y-5">
    <DodepAccessControl />
    <AdminGameTabs><WheelPage /></AdminGameTabs>
  </div>
);

const WheelPage = () => {
  const { push } = useToastStore();
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isToggling, setIsToggling] = useState(false);
  const [forcingSpinId, setForcingSpinId] = useState<string | null>(null);

  const [config, setConfig] = useState<LotteryConfig>({
    enabled: false,
    title: "Додеп",
    description: "",
    acceptCtf: true,
    minBetCtf: 10,
    acceptLab: true,
    minBetLab: 2,
    acceptKt: true,
    minBetKt: 2,
  });
  const [rewards, setRewards] = useState<EditableReward[]>([]);
  const [spins, setSpins] = useState<LotterySpin[]>([]);
  const [historyInfo, setHistoryInfo] = useState<GameHistoryInfo>();
  const controls = useHistoryFilters(async query => {
    const page = await lotteryApi.getAdminState(query);
    setSpins(page.spins);
    setHistoryInfo(page.historyInfo);
  });

  const loadState = async () => {
    setIsLoading(true);
    try {
      const state = await lotteryApi.getAdminState();
      setConfig({
        ...state.config,
        description: state.config.description ?? "",
      });
      setRewards(
        state.rewards.map((r, idx) => ({
          id: r.id,
          localKey: r.id || `r-${idx}`,
          label: r.label,
          rewardType: r.rewardType,
          rewardValue: r.rewardValue,
          weight: r.weight,
          color: r.color,
          sortOrder: idx,
          labelManuallyEdited: true,
        })),
      );
      setSpins(state.spins);
      setHistoryInfo(state.historyInfo);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось загрузить настройки лотереи",
        variant: "error",
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadState();
  }, []);

  const totalWeight = useMemo(
    () => rewards.reduce((acc, r) => acc + (Number.isFinite(r.weight) && r.weight > 0 ? r.weight : 0), 0),
    [rewards],
  );

  const handleToggle = async () => {
    setIsToggling(true);
    try {
      const updated = await lotteryApi.toggleEnabled(!config.enabled);
      setConfig((prev) => ({ ...prev, enabled: updated.enabled, updatedAt: updated.updatedAt }));
      push({
        title: updated.enabled ? "Лотерейное колесо включено" : "Лотерейное колесо отключено",
        variant: "success",
      });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось переключить статус колеса",
        variant: "error",
      });
    } finally {
      setIsToggling(false);
    }
  };

  const handleAddReward = () => {
    const nextIdx = rewards.length;
    const defaultType: LotteryRewardType = "ADD_CTF";
    const defaultVal = 5;
    setRewards((prev) => [
      ...prev,
      {
        id: null,
        localKey: `new-${Date.now()}-${nextIdx}`,
        label: suggestRewardLabel(defaultType, defaultVal),
        rewardType: defaultType,
        rewardValue: defaultVal,
        weight: 10,
        color: PRESET_COLORS[nextIdx % PRESET_COLORS.length],
        sortOrder: nextIdx,
        labelManuallyEdited: false,
      },
    ]);
  };

  const handleRemoveReward = (localKey: string) => {
    setRewards((prev) => prev.filter((r) => r.localKey !== localKey));
  };

  const handleMoveReward = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= rewards.length) return;
    setRewards((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy.map((r, i) => ({ ...r, sortOrder: i }));
    });
  };

  const updateRewardField = (
    localKey: string,
    patch: Partial<EditableReward>,
  ) => {
    setRewards((prev) =>
      prev.map((r) => {
        if (r.localKey !== localKey) return r;
        const next: EditableReward = { ...r, ...patch };
        if (next.rewardType === "EXAM_GRADE" && (next.rewardValue < 2 || next.rewardValue > 5)) {
          next.rewardValue = Math.min(5, Math.max(2, Math.round(next.rewardValue || 5)));
        }
        if (
          !next.labelManuallyEdited &&
          (patch.rewardType !== undefined || patch.rewardValue !== undefined)
        ) {
          next.label = suggestRewardLabel(next.rewardType, next.rewardValue || 1);
        }
        return next;
      }),
    );
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      const saved = await lotteryApi.updateAdminConfig({
        enabled: config.enabled,
        title: config.title.trim() || "Додеп",
        description: config.description?.trim() || null,
        acceptCtf: config.acceptCtf,
        minBetCtf: Math.max(1, Math.round(config.minBetCtf)),
        acceptLab: config.acceptLab,
        minBetLab: Math.max(0.01, Number(config.minBetLab)),
        acceptKt: config.acceptKt,
        minBetKt: Math.max(0.01, Number(config.minBetKt)),
        rewards: rewards.map((r, idx) => ({
          id: r.id ?? null,
          label: r.label.trim(),
          rewardType: r.rewardType,
          rewardValue: Number(r.rewardValue),
          weight: Number(r.weight),
          color: r.color,
          sortOrder: idx,
        })),
      });
      setConfig({
        ...saved.config,
        description: saved.config.description ?? "",
      });
      setRewards(
        saved.rewards.map((r, idx) => ({
          id: r.id,
          localKey: r.id || `r-${idx}`,
          label: r.label,
          rewardType: r.rewardType,
          rewardValue: r.rewardValue,
          weight: r.weight,
          color: r.color,
          sortOrder: idx,
          labelManuallyEdited: true,
        })),
      );
      if (!controls.changed) {
        setSpins(saved.spins);
        setHistoryInfo(saved.historyInfo);
      }
      push({ title: "Настройки лотерейного колеса сохранены", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сохранить настройки",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleForceApply = async (spinId: string) => {
    setForcingSpinId(spinId);
    try {
      const updated = await lotteryApi.forceApplySpin(spinId);
      setSpins((prev) => prev.map((s) => (s.id === spinId ? updated : s)));
      push({ title: "Результат прокрута принудительно применён", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось применить прокрут",
        variant: "error",
      });
    } finally {
      setForcingSpinId(null);
    }
  };

  if (isLoading) {
    return <Loader label="Загрузка настроек лотереи..." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Додеп / Лотерейное колесо"
        subtitle="Настройте доступность колеса для студентов, принимаемые баллы, минимальные ставки и секторы наград."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge tone={config.enabled ? "success" : "neutral"}>
              {config.enabled ? "Колесо включено" : "Отключено"}
            </Badge>
            <Button
              type="button"
              variant={config.enabled ? "danger" : "primary"}
              disabled={isToggling}
              onClick={handleToggle}
            >
              <Power className="h-4 w-4" aria-hidden="true" />
              <span>{config.enabled ? "Выключить колесо" : "Включить колесо"}</span>
            </Button>
          </div>
        }
      />

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Card>
            <h2 className="mb-4 text-base font-semibold text-foreground">Основные параметры и ставки</h2>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Название"
                  value={config.title}
                  maxLength={200}
                  onChange={(e) => setConfig((prev) => ({ ...prev, title: e.target.value }))}
                  required
                />
                <Input
                  label="Описание для студентов"
                  value={config.description ?? ""}
                  maxLength={2000}
                  onChange={(e) => setConfig((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Краткие правила для вкладки «Додеп»"
                />
              </div>

              <div className="space-y-2">
                <div className="text-sm font-medium text-foreground">
                  Что принимает колесо и минимальные ставки
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-sm border border-border bg-muted/40 p-3 space-y-2.5">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                      <input
                        type="checkbox"
                        checked={config.acceptCtf}
                        onChange={(e) => setConfig((prev) => ({ ...prev, acceptCtf: e.target.checked }))}
                        className="h-4 w-4 accent-primary"
                      />
                      <span>Баллы CTF</span>
                    </label>
                    <Input
                      label="Мин. ставка (целое)"
                      type="number"
                      min={1}
                      max={100000}
                      step={1}
                      disabled={!config.acceptCtf}
                      value={config.minBetCtf}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, minBetCtf: Number(e.target.value) || 1 }))
                      }
                    />
                  </div>

                  <div className="rounded-sm border border-border bg-muted/40 p-3 space-y-2.5">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                      <input
                        type="checkbox"
                        checked={config.acceptLab}
                        onChange={(e) => setConfig((prev) => ({ ...prev, acceptLab: e.target.checked }))}
                        className="h-4 w-4 accent-primary"
                      />
                      <span>Лабораторные (ЛР 1–8)</span>
                    </label>
                    <Input
                      label="Мин. ставка"
                      type="number"
                      min={0.01}
                      max={143}
                      step="any"
                      disabled={!config.acceptLab}
                      value={config.minBetLab}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, minBetLab: Number(e.target.value) || 0.5 }))
                      }
                    />
                  </div>

                  <div className="rounded-sm border border-border bg-muted/40 p-3 space-y-2.5">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
                      <input
                        type="checkbox"
                        checked={config.acceptKt}
                        onChange={(e) => setConfig((prev) => ({ ...prev, acceptKt: e.target.checked }))}
                        className="h-4 w-4 accent-primary"
                      />
                      <span>Тесты (КТ 1–4)</span>
                    </label>
                    <Input
                      label="Мин. ставка"
                      type="number"
                      min={0.01}
                      max={100}
                      step="any"
                      disabled={!config.acceptKt}
                      value={config.minBetKt}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, minBetKt: Number(e.target.value) || 0.5 }))
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <h2 className="mb-4 text-base font-semibold text-foreground">Предпросмотр колеса</h2>
            <div className="flex flex-col items-center gap-3">
              <LotteryWheel
                sectors={rewards.map((r) => ({
                  id: r.localKey,
                  label: r.label || "Сектор",
                  weight: r.weight,
                  color: r.color,
                }))}
                size={260}
              />
              <div className="text-xs text-muted-foreground text-center">
                Секторов: <span className="font-semibold text-foreground">{rewards.length}</span> · Сумма весов:{" "}
                <span className="font-semibold text-foreground">{formatNumber(totalWeight)}</span>
              </div>
            </div>
          </Card>
        </div>

        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-foreground">Секторы наград и шансы</h2>
            <Button type="button" variant="secondary" size="sm" onClick={handleAddReward}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Добавить сектор</span>
            </Button>
          </div>
          {rewards.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              Добавьте хотя бы один сектор награды, чтобы колесо можно было включить.
            </div>
          ) : (
            <div className="space-y-3">
              {rewards.map((reward, idx) => {
                const prob =
                  totalWeight > 0 && reward.weight > 0
                    ? ((reward.weight / totalWeight) * 100).toFixed(1)
                    : "0.0";
                return (
                  <div
                    key={reward.localKey}
                    className="grid gap-3 rounded-sm border border-border bg-muted/30 p-3 sm:grid-cols-2 lg:grid-cols-[180px_110px_minmax(150px,1fr)_110px_90px_auto] lg:items-end"
                  >
                    <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                      <span>Тип награды</span>
                      <select
                        value={reward.rewardType}
                        onChange={(e) =>
                          updateRewardField(reward.localKey, {
                            rewardType: e.target.value as LotteryRewardType,
                          })
                        }
                        className="h-10 rounded-sm border border-border bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {(Object.keys(REWARD_TYPE_LABELS) as LotteryRewardType[]).map((t) => (
                          <option key={t} value={t}>
                            {REWARD_TYPE_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </label>

                    {reward.rewardType === "EXAM_GRADE" ? (
                      <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                        <span>Оценка</span>
                        <select
                          value={Math.round(reward.rewardValue)}
                          onChange={(e) =>
                            updateRewardField(reward.localKey, {
                              rewardValue: Number(e.target.value),
                            })
                          }
                          className="h-10 rounded-sm border border-border bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {[2, 3, 4, 5].map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <Input
                        label="Значение"
                        type="number"
                        min={reward.rewardType.includes("CTF") ? 1 : 0.01}
                        step={reward.rewardType.includes("CTF") ? 1 : "any"}
                        value={reward.rewardValue}
                        onChange={(e) =>
                          updateRewardField(reward.localKey, {
                            rewardValue: Number(e.target.value),
                          })
                        }
                        required
                      />
                    )}

                    <Input
                      label="Текст на секторе"
                      value={reward.label}
                      maxLength={120}
                      onChange={(e) =>
                        updateRewardField(reward.localKey, {
                          label: e.target.value,
                          labelManuallyEdited: true,
                        })
                      }
                      required
                    />

                    <div>
                      <Input
                        label={`Вес (${prob}%)`}
                        type="number"
                        min={0.01}
                        step="any"
                        value={reward.weight}
                        onChange={(e) =>
                          updateRewardField(reward.localKey, {
                            weight: Number(e.target.value),
                          })
                        }
                        required
                      />
                    </div>

                    <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                      <span>Цвет</span>
                      <input
                        type="color"
                        value={reward.color}
                        onChange={(e) =>
                          updateRewardField(reward.localKey, { color: e.target.value })
                        }
                        className="h-10 w-full cursor-pointer rounded-sm border border-border bg-surface p-1"
                      />
                    </label>

                    <div className="flex items-center gap-1 lg:pb-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label="Переместить вверх"
                        disabled={idx === 0}
                        onClick={() => handleMoveReward(idx, -1)}
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label="Переместить вниз"
                        disabled={idx === rewards.length - 1}
                        onClick={() => handleMoveReward(idx, 1)}
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label="Удалить сектор"
                        className="text-danger"
                        onClick={() => handleRemoveReward(reward.localKey)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <Button type="submit" disabled={isSaving || controls.loading}>
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>{isSaving ? "Сохраняем..." : "Сохранить настройки"}</span>
            </Button>
          </div>
        </Card>
      </form>

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground">История прокрутов студентов</h2>
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Dices className="h-4 w-4" aria-hidden="true" />
            <span>Всего записей: {historyInfo?.total ?? spins.length}</span>
          </span>
        </div>
        {historyInfo && <GameHistoryFilters info={historyInfo} controls={controls} busy={isSaving || !!forcingSpinId} />}
        {spins.length === 0 ? (
          <div className="py-6 text-center text-sm text-muted-foreground">
            {controls.changed ? "По выбранным фильтрам прокрутов нет." : "Пока нет ни одного прокрута."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2.5 pr-3 font-semibold">Время</th>
                  <th className="py-2.5 pr-3 font-semibold">Студент</th>
                  <th className="py-2.5 pr-3 font-semibold">Ставка</th>
                  <th className="py-2.5 pr-3 font-semibold">Выпало</th>
                  <th className="py-2.5 pr-3 font-semibold">Применение</th>
                  <th className="py-2.5 pr-3 font-semibold">Исход</th>
                  <th className="py-2.5 font-semibold">Статус</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {spins.map((spin) => (
                  <tr key={spin.id} className="hover:bg-surface-hover/50">
                    <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(spin.createdAt)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-foreground">{spin.studentName}</div>
                      <div className="text-xs text-muted-foreground">{spin.groupName}</div>
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {STAKE_SOURCE_LABELS[spin.stakeSource]}
                      {spin.stakeSlot != null ? ` ${spin.stakeSlot}` : ""}:{" "}
                      <span className="font-semibold">−{formatNumber(spin.stakeAmount)}</span>
                      {spin.stakeMultiplier > 1 && (
                        <span className="ml-1.5 text-xs font-semibold text-amber-500">
                          ×{formatNumber(spin.stakeMultiplier)}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className="inline-flex items-center gap-1.5 font-medium"
                        style={{ color: spin.rewardColor }}
                      >
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: spin.rewardColor }}
                        />
                        {spin.rewardLabel}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-xs">
                      {spin.status === "PENDING_TARGET" ? (
                        <span className="text-warning">
                          Ожидает выбора (осталось {formatNumber(spin.remainingValue > 0 ? spin.remainingValue : spin.rewardValue)})
                        </span>
                      ) : spin.rewardType === "EXAM_GRADE" ? (
                        <span>Экзамен: {formatNumber(spin.newValue)}</span>
                      ) : spin.allocations && spin.allocations.length > 0 ? (
                        <span>
                          {spin.allocations
                            .map(
                              (a) =>
                                `${formatAllocationTarget(a, spin.rewardType)}: ${a.delta > 0 ? "+" : ""}${formatNumber(a.delta)} (${formatNumber(a.newValue)})`,
                            )
                            .join(", ")}
                        </span>
                      ) : (
                        <span>
                          {spin.targetSlot != null
                            ? `${spin.rewardType.includes("LAB") ? "ЛР" : "КТ"} ${spin.targetSlot}: `
                            : "CTF: "}
                          {spin.appliedDelta != null && spin.appliedDelta > 0 ? "+" : ""}
                          {formatNumber(spin.appliedDelta)} (итог: {formatNumber(spin.newValue)})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3"><SpinOutcomeBadge spin={spin} /></td>
                    <td className="py-2.5">
                      {spin.status === "PENDING_TARGET" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={controls.loading || !!forcingSpinId}
                          onClick={() => handleForceApply(spin.id)}
                        >
                          {forcingSpinId === spin.id ? "Применяем..." : "Применить принудительно"}
                        </Button>
                      ) : (
                        <Badge tone={spin.autoApplied ? "warning" : "success"}>
                          {spin.autoApplied ? "Авто-списание" : "Применено"}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
