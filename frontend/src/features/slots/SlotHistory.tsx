import { useState } from "react";
import { History, Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";
import { Card } from "@/shared/ui/Card/Card";
import { Badge } from "@/shared/ui/Badge/Badge";
import { GameHistoryFilters, type HistoryFilters } from "@/features/lottery/ui/GameHistoryFilters";
import { sourceLabel, score } from "@/features/blackjack/History";
import type { GameHistoryInfo } from "@/shared/types/lottery";
import { message, specials, type Result } from "./api";
import { Fruit } from "./Symbols";
import { Payline, winningPath } from "./Payline";

const orders = { STAKE_DESC:"Ставка ↓", STAKE_ASC:"Ставка ↑", DELTA_DESC:"Баллы ↓", DELTA_ASC:"Баллы ↑" };
const outcomes = { WIN:"Победа", LOSS:"Проигрыш" };
const date = new Intl.DateTimeFormat("ru-RU", {day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"});

export function SlotHistory({ rows, info, controls, busy, onClear }: {
  rows: Result[]; info?: GameHistoryInfo; controls?: HistoryFilters; busy: boolean; onClear:()=>Promise<void>;
}) {
  const [confirm,setConfirm] = useState(false);
  const [error,setError] = useState("");
  async function clear() {
    setError("");
    try {
      await onClear();
      setConfirm(false);
    } catch (e) { setError(message(e)); }
  }
  const players = new Map(info?.players.map(p => [p.id, p]));
  const title = info ? "История вращений студентов" : "История вращений";
  return <Card>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-semibold"><History size={18}/>{title}</h2>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs text-muted-foreground">{info ? "Всего записей · " + info.total : "Последние 30 вращений"}</span>
        <Button type="button" size="sm" variant="secondary"
          disabled={busy || controls?.loading || !(info ? info.players.length : rows.length)}
          onClick={()=>{setError("");setConfirm(true);}}>
          <Trash2 size={15}/>Очистить историю
        </Button>
      </div>
    </div>
    <Modal open={confirm} title="Очистить историю вращений?" onClose={()=>{if (!busy) setConfirm(false);}}>
      <p className="text-sm">{info
        ? "Из вашей истории исчезнут все предыдущие вращения студентов, включая скрытые фильтрами. У других пользователей история сохранится."
        : "Все предыдущие вращения исчезнут из вашей истории. Преподаватель по-прежнему сможет их просматривать."}</p>
      <p className="mt-2 text-sm">Баллы, рейтинг и остаток выигрыша сохранятся.</p>
      {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={()=>setConfirm(false)}>Отмена</Button>
        <Button type="button" disabled={busy} onClick={clear}>Очистить</Button>
      </div>
    </Modal>
    {info && controls && <GameHistoryFilters {...{info, controls, busy, orders, outcomes}}/>}
    {!rows.length ? <p className="py-4 text-center text-sm text-muted-foreground">
      {controls?.changed ? "По этим фильтрам вращений нет" : "Вращений пока нет"}
    </p> : <div className="overflow-x-auto">
      <table aria-label={title} className="slot-history w-full whitespace-nowrap text-left text-sm tabular-nums">
        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
          <tr>{["Время", ...(info ? ["Студент"] : []), "Ставка", "Барабаны", "Исход", "Баллы", "Начисление"].map(h =>
            <th key={h} className="py-2 pr-4 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-border">{rows.map(r => {
          const p = players.get(r.studentId);
          const {line, cells, multiplier, bonus} = r.draw;
          const path = winningPath(r.draw);
          return <tr key={r.id} className="hover:bg-surface-hover">
            <td className="py-3 pr-4 text-xs text-muted-foreground">{date.format(new Date(r.createdAt))}</td>
            {info && <td className="pr-4 font-medium">{p?.name}<div className="text-xs text-muted-foreground">{p?.groupName ?? "Без группы"}</div></td>}
            <td className="pr-4">{sourceLabel(r)} · {r.stake.toLocaleString("ru-RU")}</td>
            <td className="slot-board py-2 pr-4"><div className="slot-thumbnail">
              {cells.map((icon,i) => <Fruit key={i} icon={icon}/>)}
              {path && <Payline path={path} small/>}</div></td>
            <td className="pr-4"><Badge tone={multiplier ? "success" : "danger"}>
              {multiplier ? "Победа · " + multiplier + "×" : "Проигрыш"}</Badge>
              {bonus && <div className="mt-1 text-xs">{specials[bonus].title} · {r.draw.matched} шт.</div>}
              {line != null && <div className="mt-1 text-xs">Линия {line+1} · {r.draw.matched} подряд</div>}</td>
            <td className={multiplier ? "pr-4 text-success" : "pr-4 text-danger"}>{score(r.delta)}</td>
            <td className="text-xs">{r.remaining > 0 ? "Остаток · " + r.remaining.toLocaleString("ru-RU") : "Применено"}
              {r.transfers.map((t,i) => <div key={i}>{sourceLabel(t)} {score(t.delta)}</div>)}
              {r.ctfCarry > 0 && r.transfers.some(t=>t.source==="CTF") && <div>В накоплении · {r.ctfCarry.toLocaleString("ru-RU")}</div>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
  </Card>;
}
