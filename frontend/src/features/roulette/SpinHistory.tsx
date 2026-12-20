import { useState } from "react";
import { CircleDot, Trash2 } from "lucide-react";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";
import { STAKE_SOURCE_LABELS } from "@/shared/types/lottery";
import { score, sourceLabel } from "@/features/blackjack/History";
import type { SpinView } from "./api";
import { formatBetType } from "./stakes";
import { pocketColor } from "./wheelOrder";

const dateTime = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});

const pocketDotClass = {
  red: "bg-[#c41e2a]",
  black: "bg-[#141414] ring-1 ring-[#f6e8e8]/45",
  green: "bg-[#0a9e52]",
} as const;

const pocketColorLabel = {
  red: "красное",
  black: "чёрное",
  green: "зеро",
} as const;

export function SpinHistory({
  history,
  onClear,
  busy,
}: {
  history: SpinView[];
  onClear?: () => Promise<void>;
  busy?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  async function clear() {
    if (!onClear || busy) return;
    setError("");
    try {
      await onClear();
      setConfirming(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось очистить историю");
    }
  }

  const wins = history.filter(h => h.totalDelta > 0 || h.remaining > 0).length;
  const losses = history.filter(h => h.totalDelta < 0).length;
  const draws = history.length - wins - losses;
  const allBets = history.flatMap(h => h.bets);
  const wonBets = allBets.filter(b => b.won).length;
  const netDelta = history.reduce((sum, h) => sum + h.totalDelta, 0);
  const pendingTotal = history.reduce((sum, h) => sum + h.remaining, 0);

  return (
    <section className="rl-panel rl-history-panel">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="rl-panel__title">История спинов</h2>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs rl-muted">
            <CircleDot className="h-4 w-4" aria-hidden />
            Всего: {history.length}
          </span>
          {onClear && (
            <button type="button" className="rl-ghost-btn rl-ghost-btn--sm" disabled={busy || !history.length}
              onClick={() => { setError(""); setConfirming(true); }}>
              <Trash2 size={15} aria-hidden /> Очистить историю
            </button>
          )}
        </div>
      </div>
      <Modal open={confirming} title="Очистить историю спинов?" onClose={() => { if (!busy) setConfirming(false); }}>
        <p className="text-sm text-muted-foreground">
          Записи исчезнут только из вашей истории. Баллы и данные для преподавателя сохранятся.
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>Отмена</Button>
          <Button type="button" variant="danger" disabled={busy} onClick={() => void clear()}>Очистить</Button>
        </div>
      </Modal>
      {!history.length ? (
        <div className="py-6 text-center text-sm rl-muted">Спинов пока нет</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="rl-history-table w-full min-w-[680px] border-collapse text-sm" aria-label="История спинов">
            <thead>
              <tr className="border-b border-[#6b3030] text-left text-xs uppercase rl-muted">
                {["Дата", "Ставка", "Карман", "Позиции и расчёт", "Баллы", "Исход", "Статус"].map(label => (
                  <th key={label} scope="col" className="py-2.5 pr-3 font-semibold last:pr-0">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#5a2828]">
              {history.map(h => {
                const color = pocketColor(h.pocket);
                const won = h.totalDelta > 0 || h.remaining > 0;
                const lost = h.totalDelta < 0;
                return (
                  <tr key={h.id} className="hover:bg-[#ffffff08]">
                    <td className="whitespace-nowrap py-2.5 pr-3 text-xs rl-muted">
                      <time dateTime={h.createdAt}>{dateTime.format(new Date(h.createdAt))}</time>
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <div>
                        {STAKE_SOURCE_LABELS[h.source]}{h.slot != null && ` ${h.slot}`}:{" "}
                        <span className="font-semibold">{h.totalStake.toLocaleString("ru-RU")}</span>
                      </div>
                      {h.bets.length > 1 && (
                        <div className="text-xs rl-muted">Ставок: {h.bets.length}</div>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${pocketDotClass[color]}`} />
                        {h.pocket}
                      </span>
                      <div className="text-xs rl-muted">{pocketColorLabel[color]}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-wrap gap-1.5">
                        {h.bets.map((b, i) => (
                          <span
                            key={`${b.type}:${b.pocket ?? ""}:${i}`}
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs tabular-nums ${
                              b.won
                                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                            }`}
                          >
                            <span>{formatBetType(b.type, b.pocket)}</span>
                            <span className="opacity-70">({b.stake.toLocaleString("ru-RU")})</span>
                            <span className="font-semibold">{score(b.delta)}</span>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <span className={`font-medium tabular-nums ${
                        !h.totalDelta ? "rl-muted" : h.totalDelta > 0 ? "text-success" : "text-danger"
                      }`}>
                        {score(h.totalDelta)}
                      </span>
                      {h.transfers.map((t, i) => (
                        <div key={i} className="text-xs rl-muted tabular-nums">
                          {sourceLabel(t)} · {score(t.delta)}
                        </div>
                      ))}
                      {h.remaining > 0 && (
                        <div className="text-xs text-warning tabular-nums">
                          Остаток · {h.remaining.toLocaleString("ru-RU")}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <Badge tone={won ? "success" : lost ? "danger" : "neutral"}
                        className={!won && !lost ? "rl-badge-neutral" : undefined}>
                        {won ? "Победа" : lost ? "Проигрыш" : "В ноль"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap py-2.5">
                      {h.remaining > 0
                        ? <Badge tone="warning">К распределению</Badge>
                        : <Badge tone="success">Готово</Badge>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {history.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#6b3030] pt-3 text-xs rl-muted tabular-nums">
          <span>В плюсе {wins} · В минусе {losses} · В ноль {draws}</span>
          {allBets.length > 0 && (
            <span>Сыграло ставок: {wonBets} из {allBets.length} ({(100 * wonBets / allBets.length).toFixed(0)}%)</span>
          )}
          <span>
            Итог: <strong className={!netDelta ? "rl-muted" : netDelta > 0 ? "text-success" : "text-danger"}>{score(netDelta)}</strong>
          </span>
          {pendingTotal > 0 && (
            <span className="text-warning">К распределению: {pendingTotal.toLocaleString("ru-RU")}</span>
          )}
        </div>
      )}
    </section>
  );
}
