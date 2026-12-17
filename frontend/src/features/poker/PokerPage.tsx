import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Plus, Users, History as Clock, Trophy, WalletCards, Club } from "lucide-react";
import { Navigate } from "react-router-dom";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Modal } from "@/shared/ui/Modal/Modal";
import { Input } from "@/shared/ui/Input/Input";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";
import { Exchange } from "./Exchange";
import { Table } from "./Table";
import { History, Leaders } from "./History";
import { poker, message, type State, type Command, type Room } from "./api";

export default function PokerPage() {
  const [data, setData] = useState<State>();
  const [dialog, open] = useState<"wallet" | "history" | "leaders" | Room | "create" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState("");
  const sequence = useRef(0);
  const refresh = useCallback(async (cmd?: Command) => {
    const ticket = ++sequence.current;
    if (cmd) { setBusy(true); setError(""); }
    try {
      const state = await (cmd ? poker.move(cmd) : poker.state());
      if (ticket !== sequence.current) return;
      setData(state); setOffline("");
      if (cmd) open(null);
    } catch (e) {
      if (ticket === sequence.current) {
        if (cmd) { setError(message(e)); open(null); }
        else setOffline(message(e));
      }
    } finally { if (cmd) setBusy(false); }
  }, []);
  const seated = !!data?.play;
  useEffect(() => {
    if (busy) return;
    let active = true;
    let timer: number;
    async function poll() {
      await refresh();
      if (active) timer = window.setTimeout(poll, seated ? 1200 : 4000);
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [busy, seated, refresh]);
  if (!data) return <p>{offline || "Загружаем столы…"}</p>;
  const { access, play, rooms } = data;
  if (!access.enabled && !play) return <Navigate to="/participant/lottery" replace />;
  const send = (cmd: Command) => {
    if (!busy) void refresh({ id: play?.room.id, version: play?.room.version ?? data.version, ...cmd });
  };
  return <div className={play ? "space-y-2 sm:space-y-5" : "space-y-5"}>
    <a href="/participant/lottery" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={15} /> Додеп</a>
    {!play && <PageHeader title="Техасский холдем" subtitle="Безлимитная игра · 2–6 игроков" actions={<>
      <Button variant="secondary" onClick={() => open("leaders")}><Trophy size={16} /> Рейтинг</Button>
      <Button variant="secondary" onClick={() => open("history")}><Clock size={16} /> История</Button>
      {(!data.practiceOnly || access.balance > 0) && <Button onClick={() => open("wallet")}><WalletCards size={17} /> {access.balance} ф. · Обмен</Button>}
    </>} />}
    {offline && <p role="alert" className="text-danger">{offline} · Повторяем подключение…</p>}
    {error && <p role="alert" className="text-danger">{error}</p>}
    {play ? <Table key={play.room.id + ":" + play.hand} play={play} serverTime={data.serverTime}
      busy={busy || !!offline} send={send} history={() => open("history")} /> : <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Игровые столы</h2>
          <p className="text-sm text-muted-foreground">{data.practiceOnly ? "Доступны только тренировки." : "Тренировки не влияют на баллы и рейтинг."} Сесть за стол можно между раздачами.</p></div>
        <Button disabled={busy} onClick={() => open("create")}><Plus size={17} /> Создать стол</Button>
      </div>
      {!rooms.length && <Card className="space-y-3 py-12 text-center">
        <Club size={38} className="mx-auto text-emerald-600" />
        <h3 className="font-semibold">Пока нет открытых столов</h3>
        <p className="text-sm text-muted-foreground">Создайте стол для своей группы или для всех участников.</p>
      </Card>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{rooms.map(r => <Card key={r.id} className="space-y-4">
        <div className="flex justify-between gap-2"><b>{r.title}</b><span className="flex items-center gap-1 text-sm"><Users size={16} />{r.count} / {r.capacity}</span></div>
        <div className="text-sm"><p className="font-medium text-primary">{r.practice ? "Тренировка" : "На фишки"} · {r.groupOnly ? "Для группы" : "Общий"}</p>
          <p>Блайнды {r.blind/2} / {r.blind} · Ход {r.seconds} с</p><p>Вход {r.blind*20}–{r.blind*100} ф.</p></div>
        <Button fullWidth variant="secondary" disabled={r.live || busy || r.count === r.capacity} onClick={() => open(r)}>
          {r.live ? "Идёт раздача" : r.count === r.capacity ? "Нет мест" : "Занять место"}</Button>
      </Card>)}</div>
    </>}
    {dialog === "wallet" && <Exchange close={() => open(null)} onDone={() => void refresh()} />}
    {(dialog === "history" || dialog === "leaders") && <Modal open title={dialog === "history" ? "Раздачи и обмены" : "Рейтинг игроков"} onClose={() => open(null)}>
      {dialog === "history" ? <History /> : <Leaders />}
    </Modal>}
    {!play && dialog && (dialog === "create" || typeof dialog === "object") &&
      <BuyIn room={dialog === "create" ? undefined : dialog} data={data} busy={busy} close={() => open(null)} send={send} />}
  </div>;
}

function BuyIn({ room, data, busy, close, send }: {
  room?: Room; data: State; busy: boolean; close: () => void; send: (c: Command) => void;
}) {
  const blind = room?.blind ?? data.blind;
  const [capacity, setCapacity] = useState(6);
  const [groupOnly, setGroup] = useState(false);
  const [practice, setPractice] = useState(room?.practice ?? (data.practiceOnly || data.access.balance < blind*20));
  const [amount, setAmount] = useState(blind * 20);
  const enough = practice || amount <= data.access.balance;
  return <Modal open title={room?.title ?? "Новый стол"} onClose={close}>
    <div className="space-y-4 text-sm">
      {!room && <>
        <label className="ui-field">Количество мест<select className="ui-input" value={capacity} onChange={e => setCapacity(+e.target.value)}>
          {[2,3,4,5,6].map(n => <option key={n}>{n}</option>)}</select></label>
        <label className="flex gap-2"><input type="checkbox" checked={practice} disabled={data.practiceOnly}
          onChange={e => setPractice(e.target.checked)} /> Тренировка без списания фишек</label>
        {data.grouped && <label className="flex gap-2"><input type="checkbox" checked={groupOnly}
          onChange={e => setGroup(e.target.checked)} /> Только для моей группы</label>}
      </>}
      <p>{practice ? "Тренировка" : "На фишки"} · Блайнды {blind/2} / {blind} · Ход {room?.seconds ?? data.seconds} с + резерв 60 с на стол</p>
      <Input type="number" label={"Фишки за столом (" + blind*20 + "–" + blind*100 + ")"} min={blind*20} max={blind*100}
        value={amount || ""} onChange={e => setAmount(+e.target.value)} />
      {!practice && <p className={enough ? "text-muted-foreground" : "text-danger"}>Доступно {data.access.balance} ф. Обмен доступен только вне стола.</p>}
      <Button fullWidth disabled={busy || !enough || !Number.isInteger(amount) || amount < blind*20 || amount > blind*100}
        onClick={() => send(room ? { move: "JOIN", id: room.id, version: room.version, amount }
          : { move: "CREATE", practice, groupOnly, amount, capacity })}>{room ? "Сесть за стол" : "Создать и сесть за стол"}</Button>
    </div>
  </Modal>;
}
