import { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { getSoundMuted, playLoseSound, playWheelTick, playWinFanfare, setSoundMuted } from "@/features/lottery/lib/casinoAudio";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { blackjackApi, type Action, type Source, type State } from "./api";
import { Board } from "./Cards";
import { dealSequence, type Frame } from "./dealSequence";
import { History, sourceLabel } from "./History";

const moves: Record<Action, string> = { HIT: "Взять карту", STAND: "Хватит", DOUBLE: "Удвоить", SPLIT: "Разделить" };

function choices({ balances, limits }: State) {
  const options: { source: Source; slot: number | null; current: number; max?: number }[] = [
    { source: "CTF", slot: null, current: balances.ctf },
    ...balances.labs.map(l => ({ ...l, source: "LAB" as const })),
    ...balances.kts.filter(k => k.max > 0).map(k => ({ ...k, source: "KT" as const, max: Math.min(k.max, 100) })),
  ];
  return options.filter(o => limits[o.source].enabled).map(o => ({
    ...o, label: sourceLabel(o), limit: limits[o.source], step: o.source === "CTF" ? 2 : 0.02,
  }));
}

export function BlackjackTable() {
  const [state, setState] = useState<State>();
  const [selected, setSelected] = useState("");
  const [input, setInput] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [playback, setPlayback] = useState<{ data: State; frames: Frame[] }>();
  const [showResult, setShowResult] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(getSoundMuted);
  const current = state?.current;
  const frame = playback?.frames[0];

  useEffect(() => {
    if (!playback) return;
    const { data, frames } = playback;
    if (frames.length) playWheelTick();
    const timer = window.setTimeout(() => {
      if (frames.length > 1) {
        setPlayback({ data, frames: frames.slice(1) });
        return;
      }
      // Commit the scores, history and final board in one render, without
      // briefly remounting the old hand between the flip and the result.
      setState(data);
      setPlayback(undefined);
      setShowResult(!data.current);
      setBusy(false);
      if (!data.current) {
        const last = data.history[0];
        const change = last?.delta ?? 0;
        if (change > 0) playWinFanfare(last.hands[0].outcome === "BLACKJACK");
        else if (change < 0) playLoseSound();
      }
    }, frames[0]?.wait ?? 0);
    return () => window.clearTimeout(timer);
  }, [playback]);

  useEffect(() => {
    let cancelled = false;
    const load = () => blackjackApi.state().then(data => {
      if (cancelled) return;
      if (current && !data.current && data.history[0]?.id === current.id) {
        present(data, current);
      } else {
        setState(data);
      }
    }).catch(e => { if (!cancelled) setError(e.message); });
    if (!state) void load();
    const timer = current && !busy ? window.setTimeout(load,
      Math.max(2000, Date.parse(current.deadline) - Date.now() + 500)) : undefined;
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [state, current, busy]);

  function present(data: State, previous: State["current"]) {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    setBusy(true);
    setPlayback({ data, frames: dealSequence(previous, data.current ?? data.history[0], reduced) });
  }

  async function submit(request: () => Promise<State>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setAccepted(false);
    setShowResult(false);
    try {
      present(await request(), current ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось выполнить ход");
      // The server may have committed the action before the connection was interrupted.
      await blackjackApi.state().then(setState).catch(() => setState(undefined));
      setBusy(false);
    }
  }

  if (!state) return error ? <p role="alert" className="text-danger">{error}</p> : <Loader label="Загрузка стола…" />;
  const options = choices(state);
  const latest = state.history[0];
  const visible = frame?.round ?? current ?? (showResult ? latest : undefined);
  const preferred = selected || (latest && sourceLabel(latest));
  const option = options.find(o => o.label === preferred) ?? options.find(o => o.current >= o.limit.min) ?? options[0];
  const amount = Number(input ?? option?.limit.min);
  const valid = option && amount >= option.limit.min && amount <= Math.min(option.limit.max, option.current)
    && Math.abs(amount / option.step - Math.round(amount / option.step)) < 1e-7;
  const blocked = !state.enabled || state.pendingSpin || !option;

  return (
    <div className="space-y-5">
      <PageHeader title="Блэкджек" subtitle="Наберите больше очков, чем дилер, не превышая 21."
        actions={<Button variant="secondary" size="sm" onClick={() => { setSoundMuted(!muted); setMuted(!muted); }}>
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />} Звук {muted ? "выкл" : "вкл"}
        </Button>} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
        <Card className="space-y-4">
          <Board key={visible?.id} round={visible} frame={frame} />
          {current && <>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(moves) as Action[]).map(action =>
                <Button key={action} disabled={busy || !current.actions.includes(action)}
                  variant={action === "HIT" ? "primary" : "secondary"}
                  onClick={() => submit(() => blackjackApi.move(current, action))}>{moves[action]}</Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Ставка зарезервирована. До конца раздачи колесо недоступно.
              Если не сделать ход до {new Date(current.deadline).toLocaleTimeString("ru-RU")}, сервер выберет «Хватит» для всех рук.
            </p>
          </>}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </Card>
        <Card className="space-y-4">
          <h2 className="font-semibold">{current ? "Правила раздачи" : "Ставка в баллах"}</h2>
          {state.dealerAlwaysWins ? (
            <p role="alert" className="rounded-sm border border-danger/40 bg-danger/5 p-3 text-sm font-medium text-danger">
              Дилер всегда выигрывает. Любая ставка будет потеряна, включая дополнительные ставки при удвоении и разделении.
            </p>
          ) : (
            <p className="rounded-sm border border-primary/30 bg-primary/5 p-3 text-sm">
              Преподаватель может настраивать вероятность раздачи в пользу дилера.
            </p>
          )}
          {!current && (blocked ? <p className="text-sm text-warning">
            {!state.enabled ? "Блэкджек отключён преподавателем." : state.pendingSpin
              ? "Сначала примените результат на вкладке колеса." : "Нет доступных источников баллов."}
          </p> : <>
            <label className="ui-field">
              <span className="ui-field__label">Источник баллов</span>
              <select className="ui-input" disabled={busy} value={option.label} onChange={e => {
                setAccepted(false);
                setSelected(e.target.value);
                setInput(undefined);
              }}>
                {options.map(o => <option key={o.label} value={o.label}>{o.label} · {o.current} балл.</option>)}
              </select>
            </label>
            <Input label="Размер ставки" type="number" min={option.limit.min} max={Math.min(option.limit.max, option.current)}
              disabled={busy} step={option.step} value={input ?? option.limit.min}
              onChange={e => { setAccepted(false); setInput(e.target.value); }} />
            <div className="space-y-1 text-xs text-muted-foreground">
              <p>От {option.limit.min} до {option.limit.max} за раздачу · Шаг {option.step.toLocaleString("ru-RU")}</p>
              <p>Доступно {option.current} {option.max != null && "из " + option.max}</p>
              {option.max != null && <p>Выигрыш ограничен максимумом. Можно получить до {Math.max(0, option.max - option.current).toLocaleString("ru-RU")} балл.</p>}
              {option.source === "LAB" && <p className="text-warning">Проигрыш может снять зачёт лабораторной при результате ниже 40%.</p>}
              {option.source === "KT" && <p>Изменение баллов фиксирует ручную оценку КТ.</p>}
              {!valid && <p className="text-danger">{option.current < option.limit.min ? "Недостаточно баллов." : "Проверьте сумму и шаг ставки."}</p>}
            </div>
            {state.dealerAlwaysWins && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" disabled={busy || !valid} checked={accepted}
                  onChange={e => setAccepted(e.target.checked)} />
                Понимаю, что потеряю ставку в баллах ({option.label} · {amount}).
              </label>
            )}
            <Button fullWidth disabled={busy || !valid || (state.dealerAlwaysWins && !accepted)} onClick={() => submit(() => blackjackApi.deal({
              source: option.source, slot: option.slot, stake: amount, previousRoundId: latest?.id ?? null,
              acceptCertainLoss: accepted,
            }))}>{busy ? "Раздача…" : "Раздать карты"}</Button>
          </>)}
          <div className="space-y-2 border-t border-border pt-4 text-sm text-muted-foreground">
            <p>Победа +1 ставка, блэкджек +1,5 ставки, ничья без изменения баллов. При проигрыше ставка списывается.</p>
            <p>52 карты. Туз даёт 1 или 11. Дилер останавливается на любых 17. Через 10 минут без хода игра завершится действием «Хватит».</p>
            <details>
              <summary className="cursor-pointer font-medium text-foreground">Удвоение и разделение</summary>
              <p className="mt-2">Удвойте ставку на первых двух картах и получите одну карту. Пару одного ранга можно разделить один раз за дополнительную ставку. Разделённые тузы получают по одной карте. После разделения 21 оплачивается как обычная победа. Нужны доступные баллы в пределах лимита раздачи.</p>
            </details>
          </div>
        </Card>
      </div>
      <History entries={state.history.map(round => ({ round }))} />
    </div>
  );
}
