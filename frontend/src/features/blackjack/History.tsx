import { useState } from "react";
import { Dices, Trash2 } from "lucide-react";
import { STAKE_SOURCE_LABELS, type GameHistoryInfo } from "@/shared/types/lottery";
import { GameHistoryFilters, type HistoryFilters } from "@/features/lottery/ui/GameHistoryFilters";
import { Badge } from "@/shared/ui/Badge/Badge";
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

const dateTime = new Intl.DateTimeFormat("ru-RU", {
  day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});

function StudentLabel({ student }: Pick<Entry, "student">) {
  // The blackjack API returns "Full name (student code)" or a fallback ID.
  const parts = student?.match(/^(.+) \(([^()]+)\)$/);
  if (!parts) return student ?? "—";
  return <>
    <div>{parts[1]}</div>
    <div className="text-xs font-normal text-muted-foreground">{parts[2]}</div>
  </>;
}

interface HistoryProps {
  entries: Entry[];
  admin?: boolean;
  info?: GameHistoryInfo;
  controls?: HistoryFilters;
  busy: boolean;
  onClear: () => Promise<void>;
}

export function History({ entries, admin, info, controls, busy, onClear }: HistoryProps) {
  const players = new Map(info?.players.map(p => [p.id, p]));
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
  const title = admin ? "История раздач студентов" : "История раздач";
  const columns = admin
    ? ["Время", "Студент", "Ставка", "Раздача", "Очки", "Баллы", "Исход", "Статус"]
    : ["Дата", "Ставка", "Очки", "Баллы", "Исход", "Статус"];
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Dices className="h-4 w-4" aria-hidden />
            Всего записей: {info?.total ?? entries.length}
          </span>
          <Button type="button" variant="secondary" size="sm" disabled={busy || controls?.loading || !complete.length}
            onClick={() => { setError(""); setConfirming(true); }}>
            <Trash2 size={15} aria-hidden /> Очистить историю
          </Button>
        </div>
      </div>
      {admin && info && controls && <GameHistoryFilters info={info} controls={controls} busy={busy} />}
      <Modal open={confirming} title="Очистить историю раздач?" onClose={() => { if (!busy) setConfirming(false); }}>
        {admin && <p className="mb-2 text-sm font-medium">Очистка затронет все группы и страницы независимо от фильтров.</p>}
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
      {!entries.length ? (
        <div className="py-6 text-center text-sm text-muted-foreground">
          {controls?.changed ? "По выбранным фильтрам раздач нет." : "Раздач пока нет"}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table aria-label={title} className="w-full min-w-[600px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                {columns.map(label => (
                  <th key={label} scope="col" className="py-2.5 pr-3 font-semibold last:pr-0">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {entries.map(({ round: r, student, studentId, dealerEdge, predetermined: fixed }) => (
                <tr key={r.id} className="hover:bg-surface-hover/50">
                  <td className="whitespace-nowrap py-2.5 pr-3 text-xs text-muted-foreground">
                    <time dateTime={r.createdAt}>{dateTime.format(new Date(r.createdAt))}</time>
                  </td>
                  {admin && <td className="py-2.5 pr-3 font-medium">
                    <StudentLabel student={student} />
                    {studentId && <div className="text-xs font-normal text-muted-foreground">
                      {players.get(studentId)?.groupName ?? "Без группы"}
                    </div>}
                  </td>}
                  <td className="whitespace-nowrap py-2.5 pr-3">
                    {STAKE_SOURCE_LABELS[r.source]}{r.slot != null && ` ${r.slot}`}:{" "}
                    <span className="font-semibold">{r.stake.toLocaleString("ru-RU")}</span>
                  </td>
                  {admin && <td className="whitespace-nowrap py-2.5 pr-3">
                    <span className={`inline-flex items-center gap-1.5 font-medium ${fixed == null ? "text-muted-foreground" : fixed ? "text-warning" : "text-primary"}`}>
                      <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-current" />
                      {fixed == null ? "Тип не записан" : fixed ? "Предрешённая" : "Случайная"}
                    </span>
                    <div className="text-xs text-muted-foreground">Преимущество {dealerEdge}%</div>
                  </td>}
                  <td className="whitespace-nowrap py-2.5 pr-3">
                    <div className="font-medium">{admin ? "Игрок" : "Вы"} · {r.hands.map(h => h.total).join(" / ")}</div>
                    <div className="text-xs text-muted-foreground">Дилер · {r.delta === null ? "—" : r.dealerTotal}</div>
                  </td>
                  <td className="whitespace-nowrap py-2.5 pr-3">
                    <span className={r.delta === null || !r.delta ? "text-muted-foreground" : r.delta > 0 ? "font-medium text-success" : "font-medium text-danger"}>
                      {r.delta === null ? "—" : score(r.delta)}
                    </span>
                    {r.transfers.map((t, i) => <div key={i} className="text-xs text-muted-foreground">
                      {sourceLabel(t)} · {score(t.delta)}
                    </div>)}
                    {r.remaining > 0 && <div className="text-xs text-warning">Остаток · {r.remaining.toLocaleString("ru-RU")}</div>}
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="flex flex-col items-start gap-1">
                      {r.hands.map(({ outcome }, i) => outcome ? (
                        <Badge key={i} tone={outcome === "LOSS" ? "danger" : outcome === "PUSH" ? "neutral" : "success"}>
                          {r.hands.length > 1 && `${i + 1} · `}{names[outcome]}
                        </Badge>
                      ) : <span key={i} className="text-muted-foreground">—</span>)}
                    </div>
                  </td>
                  <td className="py-2.5">
                    {r.delta === null ? <Badge tone="info">В игре</Badge>
                      : r.remaining > 0 ? <Badge tone="warning">К распределению</Badge>
                      : <Badge tone="success">{admin ? "Применено" : "Готово"}</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {entries.length > 0 && (
        <div className="mt-4 space-y-1 border-t border-border pt-4 text-xs text-muted-foreground">
          {info && info.total > entries.length && <p className="font-semibold">Статистика текущей страницы</p>}
          {complete.length > 0 && <p>В плюсе {wins} · В минусе {losses} · Без изменения {complete.length - wins - losses}</p>}
          {admin && (
            <p>Предрешённых — {predetermined} · Случайных — {random}
              {unknown > 0 && ` · Тип не записан — ${unknown}`}
            </p>
          )}
          {admin && hands.length > 0 && (
            <p>Студенты выиграли {wonHands} из {hands.length} рук ({(100 * wonHands / hands.length).toFixed(1)}%)</p>
          )}
        </div>
      )}
    </Card>
  );
}
