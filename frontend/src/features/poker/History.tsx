import { useEffect, useState } from "react";
import { Button } from "@/shared/ui/Button/Button";
import { ChevronRight, RotateCcw, Trophy, Users } from "lucide-react";
import { Modal } from "@/shared/ui/Modal/Modal";
import { Card } from "@/shared/ui/Card/Card";
import { StudentSearch } from "@/features/lottery/ui/StudentSearch";
import { poker, message, signed, type Admin, type Entry, type Leader, type Participant } from "./api";
import { Cards } from "./Table";

const labels = { HAND: "Раздача", PRACTICE: "Тренировка", DEPOSIT: "Взнос", RETURN: "Возврат", PROFIT: "Вывод выигрыша" };

function HandDetails({ player }: { player: Participant }) {
  const rank = player.rank || (player.cards ? "До флопа" : "");
  return <section className="space-y-3 rounded-md border border-border p-3">
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0 break-words">
        <b>{player.student}</b>
        <div className="text-xs text-muted-foreground">
          {[player.groupName, player.slot != null && "Место " + (player.slot+1)].filter(Boolean).join(" · ")}
        </div>
      </div>
      <b className={"shrink-0 " + (player.delta < 0 ? "text-danger" : "text-emerald-500")}>{signed(player.delta)} ф.</b>
    </div>
    <div className="flex flex-wrap items-center gap-3 [--card:44px]">
      {player.cards?.length ? <Cards cards={player.cards} count={2} /> : <span className="text-muted-foreground">Карты не сохранились</span>}
      <div>
        {player.winner && <span className="flex items-center gap-1 font-medium text-emerald-500"><Trophy size={15}/> Получил банк</span>}
        {player.folded && <p className="text-muted-foreground">Пас</p>}
        <b>{player.folded && player.rank ? "По итоговому борду · " + rank : rank}</b>
      </div>
    </div>
    {player.start != null && <div className="rounded-sm bg-surface-hover p-2 text-xs">
      Стек {player.start} → {player.end} ф. · Вложено {player.paid} · Получено {player.won}
    </div>}
    {!!player.actions?.length && <ol className="space-y-1 text-xs text-muted-foreground">
      {player.actions.map((line,i) => <li key={i}>{line}</li>)}
    </ol>}
  </section>;
}

function HandModal({ entry, close }: { entry: Entry; close: () => void }) {
  const { detail, at, event } = entry;
  return <Modal open size="lg" title={detail.title + " · Раздача № " + detail.hand} onClose={close}>
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
        <span>{new Date(at).toLocaleString("ru-RU")}</span>
        <span>{event === "HAND" ? "На фишки" : "Тренировка"} · Игроков {detail.players?.length}</span>
      </div>
      <div className="space-y-2 rounded-md bg-emerald-950 px-2 py-4 text-center text-white [--card:clamp(34px,10vw,60px)]">
        <p>{detail.board?.length ? "Общие карты" : "Раздача завершилась до флопа"}</p>
        {!!detail.board?.length && <Cards cards={detail.board} count={detail.board.length} />}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {detail.players?.map((player,i) => <HandDetails key={i} player={player} />)}
      </div>
      {!!detail.log?.length && <details><summary className="cursor-pointer font-medium text-primary">Все ходы по порядку</summary>
        <ol className="mt-2 space-y-1">{detail.log.map((line,i) => <li key={i}>{line}</li>)}</ol>
      </details>}
    </div>
  </Modal>;
}

const defaults = { groupId: "", studentId: "", kind: "", oldest: "false" };

export function AdminJournal({ journal, data }: { journal: "HANDS" | "EXCHANGES"; data: Admin }) {
  const [filters, set] = useState(defaults);
  const { groupId, studentId, kind, oldest } = filters;
  const players = data.historyStudents.filter(p => !groupId || groupId === p.groupId);
  const hands = journal === "HANDS";
  const title = hands ? "История раздач" : "История обменов";
  const query = new URLSearchParams({ journal, oldest });
  if (groupId) query.set("groupId", groupId);
  if (studentId) query.set("studentId", studentId);
  if (kind) query.set("kind", kind);
  const choose = (id: string) => set({ ...filters, studentId: id });
  return <Card className="min-w-0 space-y-4">
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-semibold">{title}</h2>
      <Button size="sm" variant="secondary" onClick={() => set(defaults)}><RotateCcw size={14}/> Сбросить</Button>
    </div>
    <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label={title}>
      <select className="ui-input" aria-label="Группа" value={groupId}
        onChange={e => set({ ...filters, groupId: e.target.value, studentId: "" })}>
        <option value="">Все группы</option>
        {data.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <select className="ui-input" aria-label="Порядок по времени" value={oldest}
        onChange={e => set({ ...filters, oldest: e.target.value })}>
        <option value="false">Сначала новые</option><option value="true">Сначала старые</option>
      </select>
      <div className="flex min-w-0 gap-2 sm:col-span-2">
        <select className="ui-input min-w-0 flex-1" aria-label="Студент" value={studentId} onChange={e => choose(e.target.value)}>
          <option value="">Все студенты</option>
          {players.map(p => <option key={p.id} value={p.id}>{p.name} · {p.groupName ?? "Без группы"}</option>)}
        </select>
        <StudentSearch players={players} selected={studentId} group={data.groups.find(g => g.id === groupId)?.name} onSelect={choose}/>
      </div>
      <select className="ui-input sm:col-span-2" aria-label="Тип записи" value={kind}
        onChange={e => set({ ...filters, kind: e.target.value })}>
        <option value="">{hands ? "Все раздачи" : "Все обмены"}</option>
        {(hands ? ["HAND","PRACTICE"] as const : ["DEPOSIT","RETURN","PROFIT"] as const).map(k =>
          <option key={k} value={k}>{k === "HAND" ? "На фишки" : labels[k]}</option>)}
      </select>
    </div>
    <History key={query.toString()} admin query={query.toString()} refresh={data.historyStudents} />
  </Card>;
}

export function History({ admin = false, query = "", refresh }: { admin?: boolean; query?: string; refresh?: Admin["historyStudents"] }) {
  const [selected, select] = useState<Entry>();
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Entry[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setRows(undefined); setError("");
    poker.history(admin, page, query).then(data => { if (active) setRows(data); }).catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, [page, admin, query, refresh]);
  if (error) return <p role="alert">{error}</p>;
  if (!rows) return <p>Загрузка…</p>;
  return <div className="space-y-3 text-sm">
    {!rows.length && <p>Записей пока нет.</p>}
    <div className={admin ? "max-h-[70vh] space-y-3 overflow-y-auto pr-1" : "space-y-3"}>
    {rows.map((row,i) => {
      const { student, groupName, at, detail, event, delta, balance } = row;
      if (admin && detail.players) return <button type="button" key={i} onClick={() => select(row)}
        className="flex w-full items-center gap-3 rounded-md border border-border p-3 text-left hover:border-primary hover:bg-surface-hover">
        <div className="flex flex-1 flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground">{new Date(at).toLocaleString("ru-RU")} · {labels[event]}</p>
            <b>{detail.title} · № {detail.hand}</b>
            <span className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Users size={14}/> Игроков {detail.players.length}</span>
          </div>
          {detail.board?.length ? <div className="[--card:32px]"><Cards cards={detail.board} count={detail.board.length} /></div>
            : <span className="text-xs text-muted-foreground">До флопа</span>}
        </div>
        <ChevronRight size={18} className="shrink-0 text-muted-foreground" />
      </button>;
      return (
      <div key={i} className="border-b border-border pb-3">
        <div className="flex flex-wrap justify-between gap-2">
          <div>
            <p className="text-xs text-muted-foreground">{new Date(at).toLocaleString("ru-RU")}</p>
            {admin && <p className="font-medium">{student} · {groupName || "Без группы"}</p>}
            <b>{labels[event]}</b> · {detail.title} {detail.hand ? "№ " + detail.hand : "· " + detail.points + " б. × " + detail.rate}
          </div>
          <div className="text-right">
            <b className={delta < 0 ? "text-danger" : "text-emerald-500"}>{signed(delta)} ф.</b>
            <div className="text-xs text-muted-foreground">Баланс {balance}</div>
          </div>
        </div>
        {detail.hand != null && <div className="my-2">
          <div className="flex flex-wrap items-start gap-x-5 gap-y-2 [--card:clamp(28px,9vw,42px)]">
            <div>
              <p className="mb-1 text-xs text-muted-foreground">Ваши карты</p>
              {detail.cards?.length ? <Cards cards={detail.cards} count={detail.cards.length} /> : "Карты не сохранились"}
            </div>
            <div>
              <p className="mb-1 text-xs text-muted-foreground">На столе</p>
              {detail.board?.length ? <Cards cards={detail.board} count={detail.board.length} />
                : <span className="text-xs text-muted-foreground">{detail.board ? "До флопа" : "Карты не сохранились"}</span>}
            </div>
          </div>
          {(detail.folded || detail.rank) && <p className="mt-2">{[detail.folded && "Пас", detail.rank].filter(Boolean).join(" · ")}</p>}
        </div>}
        {detail.log && <details className="mt-1"><summary className="cursor-pointer text-primary">Ходы</summary>
          {detail.log.map((l,j) => <p key={j}>{l}</p>)}</details>}
      </div>);
    })}
    </div>
    {selected && <HandModal entry={selected} close={() => select(undefined)} />}
    <div className="flex justify-between">
      <Button variant="secondary" disabled={!page} onClick={() => setPage(page-1)}>Назад</Button>
      <Button variant="secondary" disabled={rows.length < 50} onClick={() => setPage(page+1)}>Далее</Button>
    </div>
  </div>;
}

export function Leaders() {
  const [rows, setRows] = useState<Leader[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    poker.leaders().then(data => { if (active) setRows(data); }).catch(e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, []);
  if (!rows) return <p>{error || "Загрузка…"}</p>;
  return <div className="space-y-3 text-sm">
    <p className="text-muted-foreground">До 100 игроков по сумме результатов раздач без тренировок и обменов.</p>
    {!rows.length && <p>Пока нет завершённых раздач.</p>}
    {rows.map((r,i) => <div key={i} className="flex items-center justify-between gap-2 border-b border-border pb-2">
      <div><b>{i+1}. {r.name}</b><p>{r.groupName} · Раздач {r.hands}</p></div><b>{signed(r.net)} ф.</b>
    </div>)}
  </div>;
}
