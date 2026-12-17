import { useEffect, useState } from "react";
import { Button } from "@/shared/ui/Button/Button";
import { poker, message, signed, type Entry, type Leader } from "./api";
import { Cards } from "./Table";

const labels = { HAND: "Раздача", PRACTICE: "Тренировка", DEPOSIT: "Взнос", RETURN: "Возврат", PROFIT: "Вывод выигрыша" };

export function History({ admin = false }: { admin?: boolean }) {
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Entry[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setRows(undefined); setError("");
    poker.history(admin, page).then(data => { if (active) setRows(data); }).catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, [page, admin]);
  if (error) return <p role="alert">{error}</p>;
  if (!rows) return <p>Загрузка…</p>;
  return <div className="space-y-3 text-sm">
    {!rows.length && <p>Записей пока нет.</p>}
    {rows.map(({ student, groupName, at, detail, event, delta, balance },i) =>
      <div key={i} className="border-b border-border pb-3">
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            <p className="text-xs text-muted-foreground">{new Date(at).toLocaleString("ru-RU")}</p>
            {admin && <p className="font-medium">{student} · {groupName || "Без группы"}</p>}
            <b>{labels[event]}</b> · {detail.title} {detail.hand ? "№ " + detail.hand : "· " + detail.points + " б. × " + detail.rate}
            {detail.rank && <p>{detail.rank}</p>}
          </div>
          <div className="text-right">
            <b className={delta < 0 ? "text-danger" : "text-emerald-500"}>{signed(delta)} ф.</b>
            <div className="text-xs text-muted-foreground">Баланс {balance}</div>
          </div>
        </div>
        {detail.log && <details className="mt-1"><summary className="cursor-pointer text-primary">Ходы</summary>
          {!!detail.board?.length && <div className="my-2 [--card:42px]"><Cards cards={detail.board} count={detail.board.length}/></div>}
          {detail.log.map((l,j) => <p key={j}>{l}</p>)}</details>}
      </div>)}
    <div className="flex justify-between">
      <Button variant="secondary" disabled={!page} onClick={() => setPage(page-1)}>Назад</Button>
      <Button variant="secondary" disabled={rows.length < 50} onClick={() => setPage(page+1)}>Далее</Button>
    </div>
  </div>;
}

export function Leaders() {
  const [rows, setRows] = useState<Leader[]>();
  const [error, setError] = useState("");
  useEffect(() => { poker.leaders().then(setRows).catch(e => setError(message(e))); }, []);
  if (!rows) return <p>{error || "Загрузка…"}</p>;
  return <div className="space-y-3 text-sm">
    <p className="text-muted-foreground">До 100 игроков по сумме результатов раздач без тренировок и обменов.</p>
    {!rows.length && <p>Пока нет завершённых раздач.</p>}
    {rows.map((r,i) => <div key={i} className="flex items-center justify-between gap-2 border-b border-border pb-2">
      <div><b>{i+1}. {r.name}</b><p>{r.groupName} · Раздач {r.hands}</p></div><b>{signed(r.net)} ф.</b>
    </div>)}
  </div>;
}
