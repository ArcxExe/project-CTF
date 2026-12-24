import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { Input } from "@/shared/ui/Input/Input";
import { OverflowPicker } from "@/features/blackjack/OverflowPicker";
import { playLoseSound, playWinFanfare } from "@/features/lottery/lib/casinoAudio";
import { BettingTable } from "./BettingTable";
import { SpinHistory } from "./SpinHistory";
import { stakeChoices } from "./StakeBar";
import { SPIN_MS, Wheel } from "./Wheel";
import { rouletteApi, type BetRequest, type State, type TransferTarget } from "./api";
import { chipMax, parseStakeAmount, pendingChipMax, spinAllowed, spinCap } from "./stakes";
import "./roulette.css";

export default function RoulettePage() {
  const navigate = useNavigate();
  const [state, setState] = useState<State>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<BetRequest[]>([]);
  const [sourceKey, setSourceKey] = useState("");
  const [stakeInput, setStakeInput] = useState<string>();
  const [lastPocket, setLastPocket] = useState<string | null>(null);
  const [animating, setAnimating] = useState(false);
  const finishSpin = useRef<(() => void) | null>(null);
  const finishTimer = useRef<number>();
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    rouletteApi.state().then(s => {
      if (!active) return;
      setState(s);
      const choices = stakeChoices(s);
      if (choices.length) setSourceKey(`${choices[0].source}:${choices[0].slot ?? ""}`);
    }).catch(e => {
      if (active) setError(e instanceof Error ? e.message : "Ошибка загрузки");
    });
    return () => {
      active = false;
      mounted.current = false;
      finishSpin.current = null;
      clearTimeout(finishTimer.current);
    };
  }, []);

  if (!state) return <main className="rl-club"><p className="p-6">{error || "Загрузка рулетки…"}</p></main>;
  if (!state.enabled && !state.overflow) return <Navigate to="/participant/lottery" replace />;

  const choices = stakeChoices(state);
  const { overflow } = state;
  const selected = choices.find(c => sourceKey === `${c.source}:${c.slot ?? ""}`) ?? choices[0];
  const totalPending = pending.reduce((s, b) => s + b.stake, 0);
  const remainingBudget = selected ? chipMax(selected, totalPending) : 0;
  const chipInputMax = selected ? pendingChipMax(selected, pending.length) : 0;
  const chipAmount = parseStakeAmount(stakeInput ?? String(selected?.limit.min ?? ""), selected, 0, chipInputMax);
  const canAddChip = !!chipAmount && pending.length < 20;
  const canSpin = state.enabled && spinAllowed(selected, totalPending, state) && pending.length > 0 && !busy && !overflow;
  const blocked = !choices.length || state.pendingSpin;

  function handleStakeChange(raw: string) {
    const cleaned = raw.replace(/[^\d]/g, "");
    setStakeInput(cleaned);
    if (!selected) return;
    const nextAmount = parseStakeAmount(cleaned, selected, 0, pendingChipMax(selected, pending.length));
    if (nextAmount && pending.length > 0) {
      setPending(prev => prev.map(b => ({ ...b, stake: nextAmount })));
      setError("");
    }
  }

  async function spin() {
    if (!state || !selected || !canSpin || overflow) return;
    setBusy(true);
    setError("");
    try {
      const next = await rouletteApi.spin({
        source: selected.source,
        slot: selected.slot,
        bets: pending,
        expectedHouseEdge: state.houseEdge,
      });
      if (!mounted.current) return;
      const pocket = next.history[0]?.pocket ?? null;
      setLastPocket(pocket);
      setAnimating(true);
      const finish = () => {
        if (finishSpin.current !== finish) return;
        clearTimeout(finishTimer.current);
        finishSpin.current = null;
        setAnimating(false);
        setState(next);
        setPending([]);
        const d = next.history[0]?.totalDelta ?? 0;
        if (d > 0 || next.overflow) playWinFanfare(false);
        else if (d < 0) playLoseSound();
        setBusy(false);
      };
      finishSpin.current = finish;
      finishTimer.current = window.setTimeout(finish, SPIN_MS + 400);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось крутить");
      setBusy(false);
    }
  }

  async function transfer(target: TransferTarget) {
    if (!overflow || busy) return;
    setBusy(true);
    setError("");
    try {
      setState(await rouletteApi.transfer(overflow, target));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось распределить баллы");
      if (mounted.current) await rouletteApi.state().then(setState).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  function toggleBet(bet: { type: BetRequest["type"]; pocket?: string | null }) {
    const k = `${bet.type}:${bet.pocket ?? ""}`;
    if (pending.some(b => `${b.type}:${b.pocket ?? ""}` === k)) {
      setPending(prev => prev.filter(b => `${b.type}:${b.pocket ?? ""}` !== k));
      setError("");
      return;
    }
    if (!canAddChip || !chipAmount) {
      setError(chipInputMax < (selected?.limit.min ?? 0)
        ? "Недостаточно баллов для минимальной ставки."
        : "Проверьте номинал фишки, шаг и лимиты.");
      return;
    }
    setError("");
    const full: BetRequest = { ...bet, stake: chipAmount };
    const nextTotal = totalPending + chipAmount;
    const cap = spinCap(selected!);
    if (nextTotal > cap) {
      setError(`Сумма ставок не больше ${cap} за спин.`);
      return;
    }
    setPending(prev => [...prev, full]);
  }

  const payout = overflow && (
    <OverflowPicker key={overflow.id} overflow={overflow} balances={state.balances}
      busy={busy} error={error} onTransfer={target => void transfer(target)} />
  );

  if (!state.enabled) return (
    <main className="rl-club">
      <div className="rl-shell">
        <button type="button" className="rl-back-btn" disabled={busy} onClick={() => navigate("/participant/lottery")}>
          <ArrowLeft size={16} aria-hidden /> Додеп
        </button>
        <section className="rl-panel mx-auto max-w-md space-y-3 p-5">
          <h1 className="text-xl font-semibold">Выигрыш в рулетке</h1>
          <p>Рулетка отключена. Вы можете распределить оставшийся выигрыш.</p>
          {payout}
        </section>
      </div>
    </main>
  );

  return (
    <main className="rl-club">
      <div className="rl-shell">
        <header className="rl-top-bar">
          <button type="button" className="rl-back-btn" disabled={busy} onClick={() => navigate("/participant/lottery")}>
            <ArrowLeft size={16} aria-hidden /> Додеп
          </button>
          <h1 className="rl-title">
            <span className="rl-title__kind">Американская</span>
            Рулетка
          </h1>
        </header>
        {error && !overflow && <p role="alert" className="text-sm text-danger">{error}</p>}

        <div className="rl-stage">
          <div className="rl-wheel-slot">
            <Wheel
              pocket={lastPocket}
              spinning={animating}
              onSettled={() => finishSpin.current?.()}
            />
          </div>

          <div className="rl-control-col">
            <section className="rl-panel rl-stake-panel space-y-3">
              {payout ?? (blocked ? (
                <p className="text-sm text-warning">
                  {state.pendingSpin ? "Сначала примените результат в игре «Колесо фортуны»." : "Нет доступных источников баллов."}
                </p>
              ) : (
                <>
                  <div className="rl-stake-row">
                    <label className="ui-field min-w-0">
                      <span className="ui-field__label">Источник баллов</span>
                      <select className="ui-input" disabled={busy} value={sourceKey} onChange={e => {
                        setSourceKey(e.target.value);
                        setPending([]);
                        setStakeInput(undefined);
                        setError("");
                      }}>
                        {choices.map(c => (
                          <option key={`${c.source}:${c.slot ?? ""}`} value={`${c.source}:${c.slot ?? ""}`}>{c.label}</option>
                        ))}
                      </select>
                    </label>
                    {selected && (
                      <>
                        <Input
                          label="Номинал фишки"
                          type="number"
                          disabled={busy}
                          min={selected.limit.min}
                          max={chipInputMax}
                          step={selected.step}
                          value={stakeInput ?? String(selected.limit.min)}
                          placeholder={`до ${chipInputMax.toLocaleString("ru-RU")}`}
                          onChange={e => handleStakeChange(e.target.value)}
                        />
                        <div className="rl-stake-meta rl-muted tabular-nums">
                          <p>От {selected.limit.min} до {selected.limit.max} за спин{selected.step > 1 ? ` · шаг ${selected.step.toLocaleString("ru-RU")}` : ""}</p>
                          <p>Доступно: <strong className="text-[#fff5f5]">{selected.current.toLocaleString("ru-RU")}{selected.max != null && ` из ${selected.max}`}</strong></p>
                          <p>На поле: <strong className="rl-stake-meta__pending">{totalPending.toLocaleString("ru-RU")}</strong>{totalPending > 0 && ` (осталось до ${remainingBudget.toLocaleString("ru-RU")})`}</p>
                        </div>
                      </>
                    )}
                  </div>
                  {selected && !chipAmount && (
                    <p className="text-xs text-danger">Номинал вне лимита или баланса.</p>
                  )}
                  {selected && selected.max != null && (
                    <p className="text-xs rl-muted">
                      Сверх максимума баллы можно перенести на другие работы. Когда категория заполнена, доступны другие категории и CTF.
                    </p>
                  )}
                </>
              ))}
            </section>

            <BettingTable
              pending={pending}
              onToggle={toggleBet}
              disabled={busy || !!overflow || blocked}
            />

            {pending.length > 0 && (
              <form className="rl-pending" onSubmit={e => e.preventDefault()}>
                {pending.map(b => (
                  <button
                    type="button"
                    key={`${b.type}:${b.pocket}`}
                    className="rl-chip"
                    disabled={busy || !!overflow}
                    onClick={() => toggleBet(b)}
                  >
                    {b.type}{b.pocket ? ` ${b.pocket}` : ""} · {b.stake}
                  </button>
                ))}
              </form>
            )}

            <div className="rl-actions">
              <button type="button" className="rl-spin-btn" disabled={!canSpin} onClick={() => void spin()}>
                {busy ? <LoaderCircle className="animate-spin" size={18} aria-hidden /> : null}
                Крутить · {totalPending.toLocaleString("ru-RU")}
              </button>
              <button type="button" className="rl-ghost-btn" disabled={busy || !!overflow || !pending.length} onClick={() => setPending([])}>
                Сбросить ставки
              </button>
            </div>
          </div>
        </div>

        <SpinHistory history={state.history} busy={busy} onClear={async () => {
          setBusy(true);
          try { setState(await rouletteApi.clearHistory()); } finally { setBusy(false); }
        }} />
      </div>
    </main>
  );
}
