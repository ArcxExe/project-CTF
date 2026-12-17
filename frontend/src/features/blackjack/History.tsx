import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Modal } from "@/shared/ui/Modal/Modal";
import type { Entry, Outcome, Round } from "./api";

export const names: Record<Outcome, string> = {
  WIN: "Победа", LOSS: "Проигрыш", PUSH: "Ничья", BLACKJACK: "Блэкджек",
};
export const sourceLabel = (r: Pick<Round, "source" | "slot">) =>
  r.source === "CTF" ? "CTF" : (r.source === "LAB" ? "ЛР " : "КТ ") + r.slot;
export const score = (delta: number) => (delta > 0 ? "+" : "") + delta.toLocaleString("ru-RU");

interface HistoryProps {
  entries: Entry[];
  admin?: boolean;
  busy: boolean;
  onClear: () => Promise<void>;
}

export function History({ entries, admin, busy, onClear }: HistoryProps) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  async function clear() {
    if (busy) return;
    setError("");
    try {
      await onClear();
      setConfirming(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось очистить историю");
    }
  }
  const complete = entries.filter(e => e.round.delta !== null);
  const hands = complete.flatMap(e => e.round.hands);
  const wonHands = hands.filter(h => h.outcome === "WIN" || h.outcome === "BLACKJACK").length;
  const wins = complete.filter(e => e.round.delta! > 0 || e.round.remaining > 0).length;
  const losses = complete.filter(e => e.round.delta! < 0).length;
  const predetermined = entries.filter(e => e.predetermined === true).length;
  const random = entries.filter(e => e.predetermined === false).length;
  const unknown = entries.length - predetermined - random;
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">История раздач</h2>
        <Button type="button" variant="secondary" size="sm" disabled={busy || !complete.length}
          onClick={() => { setError(""); setConfirming(true); }}>
          <Trash2 size={15} aria-hidden /> Очистить историю
        </Button>
      </div>
      <Modal open={confirming} title="Очистить историю раздач?" onClose={() => { if (!busy) setConfirming(false); }}>
        <p className="text-sm text-muted-foreground">
          Все завершённые раздачи и их статистика исчезнут только из вашей истории.
          Баллы, текущие партии и история других пользователей сохранятся.
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>Отмена</Button>
          <Button type="button" variant="danger" disabled={busy} onClick={clear}>Очистить</Button>
        </div>
      </Modal>
      <p className="mt-1 text-sm text-muted-foreground">
        {entries.length ? `Последние ${entries.length} · В плюсе ${wins} · В минусе ${losses} · Без изменения ${complete.length - wins - losses}` : "Раздач пока нет"}
      </p>
      {admin && entries.length > 0 && (
        <p className="mt-1 text-sm text-muted-foreground">
          Предрешённых — {predetermined} · Случайных — {random}
          {unknown > 0 && ` · Тип не записан — ${unknown}`}
        </p>
      )}
      {admin && hands.length > 0 && (
        <p className="mt-1 text-sm text-muted-foreground">
          Студенты выиграли {wonHands} из {hands.length} рук ({(100 * wonHands / hands.length).toFixed(1)}%)
        </p>
      )}
      {entries.length > 0 && <div className="mt-4 overflow-x-auto">
        <table className="w-full whitespace-nowrap text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>{[...(admin ? ["Студент", "Преимущество", "Раздача"] : []), "Дата", "Ставка", "Руки", "Дилер", "Результат", "Баллы"].map(h =>
              <th key={h} className="py-2 pr-5 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>{entries.map(({ round: r, student, dealerEdge, predetermined: fixed }) => (
            <tr key={r.id} className="border-t border-border">
              {admin && <>
                <td className="pr-5">{student}</td><td>{dealerEdge}%</td>
                <td className="pr-5">{fixed == null ? "—" : fixed ? "Предрешённая" : "Случайная"}</td>
              </>}
              <td className="py-3 pr-5">{new Date(r.createdAt).toLocaleString("ru-RU")}</td>
              <td className="pr-5">{sourceLabel(r)} · {r.stake}</td>
              <td>{r.hands.map(h => h.total).join(" / ")}</td>
              <td>{r.delta === null ? "—" : r.dealerTotal}</td>
              <td className="pr-5">{r.hands.map(h => h.outcome ? names[h.outcome] : "В игре").join(" / ")}</td>
              <td className={r.delta === null || !r.delta ? "" : r.delta > 0 ? "text-success" : "text-danger"}>
                {r.delta === null ? "—" : score(r.delta)}
                {r.transfers.map((t, i) => <div key={i} className="text-xs text-muted-foreground">
                  {sourceLabel(t)} · {score(t.delta)}
                </div>)}
                {r.remaining > 0 && <div className="text-xs text-warning">Остаток · {r.remaining.toLocaleString("ru-RU")}</div>}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>}
    </Card>
  );
}
