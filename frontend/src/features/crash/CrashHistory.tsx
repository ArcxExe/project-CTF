import { History } from "lucide-react";
import { Card } from "@/shared/ui/Card/Card";
import { Badge } from "@/shared/ui/Badge/Badge";
import { GameHistoryFilters, type HistoryFilters } from "@/features/lottery/ui/GameHistoryFilters";
import { sourceLabel, score } from "@/features/blackjack/History";
import type { GameHistoryInfo } from "@/shared/types/lottery";
import { multiple, outcomes, type Result } from "./api";

const orders = {
  STAKE_DESC: "Ставка ↓", STAKE_ASC: "Ставка ↑", MULTIPLIER_DESC: "Множитель ↓",
  MULTIPLIER_ASC: "Множитель ↑", DELTA_DESC: "Баллы ↓", DELTA_ASC: "Баллы ↑",
};
const date = new Intl.DateTimeFormat("ru-RU", {day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"});

export function CrashHistory({ rows, info, controls, busy }: {
  rows: Result[]; info?: GameHistoryInfo; controls?: HistoryFilters; busy: boolean;
}) {
  const players = new Map(info?.players.map(p => [p.id, p]));
  const title = info ? "История полётов студентов" : "История полётов";
  return <Card>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-semibold"><History size={18}/>{title}</h2>
      <span className="text-xs text-muted-foreground">{info ? "Всего записей · " + info.total : "Последние 30 полётов"}</span>
    </div>
    {info && controls && <GameHistoryFilters {...{info, controls, busy, orders, outcomes}}/>}
    {!rows.length ? <p className="py-5 text-center text-sm text-muted-foreground">
      {controls?.changed ? "По этим фильтрам полётов нет" : "Завершённых полётов пока нет"}
    </p> : <div className="overflow-x-auto">
      <table aria-label={title} className="w-full whitespace-nowrap text-left text-sm tabular-nums">
        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
          <tr>{["Время", ...(info ? ["Студент"] : []), "Ставка", "Множитель", ...(info ? ["Могла долететь"] : []), "Исход", "Баллы", "Начисление"].map(h =>
            <th key={h} className="py-2 pr-4 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-border">{rows.map(r => {
          const p = players.get(r.studentId);
          const lost = r.outcome === "CRASH";
          const f = r.flight;
          const outcome = info && lost && r.multiplier > f.cap ? "Превышен предел" : outcomes[r.outcome];
          return <tr key={f.id} className="hover:bg-surface-hover">
            <td className="py-3 pr-4 text-xs text-muted-foreground">{date.format(new Date(f.createdAt))}</td>
            {info && <td className="pr-4 font-medium">{p?.name}<div className="text-xs text-muted-foreground">{p?.groupName ?? "Без группы"}</div></td>}
            <td className="pr-4">{sourceLabel(f)} · {f.stake.toLocaleString("ru-RU")}</td>
            <td className="pr-4 font-semibold">{multiple(r.multiplier)}</td>
            {info && <td className="py-2 pr-4">
              <strong>{r.crashAt == null ? multiple(f.cap) : r.crashAt <= 1 ? "—" : multiple(r.crashAt - 0.01)}</strong>
              <div className="text-xs text-muted-foreground">{r.crashAt == null ? "Предел полёта" :
                r.crashAt <= 1 ? "Авария на старте" : "Авария на " + multiple(r.crashAt)}</div>
            </td>}
            <td className="pr-4"><Badge tone={lost ? "danger" : "success"}>{outcome}</Badge></td>
            <td className={lost ? "pr-4 text-danger" : "pr-4 text-success"}>{score(r.delta)}</td>
            <td className="text-xs">{r.remaining > 0 ? "Остаток · " + r.remaining.toLocaleString("ru-RU") : "Применено"}
              {r.transfers.map((t,i) => <div key={i}>{sourceLabel({...t,slot:t.slot ?? null})} {score(t.delta)}</div>)}
              {r.ctfCarry > 0 && r.transfers.some(t=>t.source==="CTF") && <div>В накоплении · {r.ctfCarry.toLocaleString("ru-RU")}</div>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </Card>;
}
