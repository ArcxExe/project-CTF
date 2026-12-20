import { useState } from "react";
import { CircleDot, Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";
import { STAKE_SOURCE_LABELS } from "@/shared/types/lottery";
import { score, sourceLabel } from "@/features/blackjack/History";
import type { SpinView } from "./api";
import { formatBetType } from "./stakes";

const dateTime = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});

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
          <table className="rl-history-table w-full min-w-[520px] border-collapse text-sm" aria-label="История спинов">
            <thead>
              <tr className="border-b border-[#6b3030] text-left text-xs uppercase rl-muted">
                <th className="py-2.5 pr-3 font-semibold">Дата</th>
                <th className="py-2.5 pr-3 font-semibold">Ставка</th>
                <th className="py-2.5 pr-3 font-semibold">Карман</th>
                <th className="py-2.5 pr-3 font-semibold">Позиции</th>
                <th className="py-2.5 pr-0 font-semibold">Итог</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#5a2828]">
              {history.map(h => (
                <tr key={h.id} className="hover:bg-[#ffffff08]">
                  <td className="whitespace-nowrap py-2.5 pr-3 text-xs rl-muted">
                    <time dateTime={h.createdAt}>{dateTime.format(new Date(h.createdAt))}</time>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3">
                    {STAKE_SOURCE_LABELS[h.source]}{h.slot != null && ` ${h.slot}`}:{" "}
                    <span className="font-semibold">{h.totalStake.toLocaleString("ru-RU")}</span>
                  </td>
                  <td className="py-2.5 pr-3 font-medium">{h.pocket}</td>
                  <td className="py-2.5 pr-3 text-xs rl-muted">
                    {h.bets.map(b => formatBetType(b.type, b.pocket)).join(", ")}
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-0">
                    <span className={`font-medium ${h.totalDelta >= 0 ? "text-success" : "text-danger"}`}>
                      {score(h.totalDelta)}
                    </span>
                    {h.transfers.map((t, i) => (
                      <div key={i} className="text-xs rl-muted">
                        {sourceLabel(t)} · {score(t.delta)}
                      </div>
                    ))}
                    {h.remaining > 0 && (
                      <div className="text-xs text-warning">
                        Остаток · {h.remaining.toLocaleString("ru-RU")} (к распределению)
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}