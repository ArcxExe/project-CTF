import { useCallback, useEffect, useRef, useState } from "react";
import { ClubNav, Lobby } from "./Lobby";
import { ProfileEditor } from "./Profile";
import { Navigate } from "react-router-dom";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";
import { Input } from "@/shared/ui/Input/Input";
import "./lobby.css";
import { Exchange } from "./Exchange";
import { Table } from "./Table";
import { History, Leaders } from "./History";
import { poker, message, type State, type Command, type Room } from "./api";

export default function PokerPage() {
  const [data, setData] = useState<State>();
  const [dialog, open] = useState<"profile" | "wallet" | "history" | "leaders" | Room | "create" | null>(null);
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
        if (cmd) setError(message(e));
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
  if (!data) return <main className="pk-club p-6">{offline || "Загружаем столы…"}</main>;
  const { access, play, rooms } = data;
  if (!access.enabled && !play) return <Navigate to="/participant/lottery" replace />;
  const send = (cmd: Command) => {
    if (!busy) void refresh({ id: play?.room.id, version: play?.room.version ?? data.version, ...cmd });
  };
  const show = (next: typeof dialog) => { setError(""); open(next); };
  const close = () => show(null);
  const buyIn = dialog === "create" || (dialog && typeof dialog === "object");
  const target = typeof dialog === "object" && dialog ? rooms.find(r => r.id === dialog.id) ?? dialog : undefined;
  return <main className="pk-club">
    <div className="club-shell">
      <ClubNav data={data} open={show} />
      {offline && <p role="alert" className="text-danger">{offline} · Повторяем подключение…</p>}
      {error && !buyIn && <p role="alert" className="text-danger">{error}</p>}
      {play ? <Table key={play.room.id} play={play} serverTime={data.serverTime}
        busy={busy || !!offline} send={send} history={() => show("history")} />
        : <Lobby data={data} busy={busy || !!offline} open={show} />}
    </div>
    {dialog === "profile" && <ProfileEditor close={close} />}
    {dialog === "wallet" && <Exchange close={close} onDone={() => void refresh()} />}
    {(dialog === "history" || dialog === "leaders") && <Modal open title={dialog === "history" ? "Раздачи и обмены" : "Рейтинг игроков"} onClose={close}>
      {dialog === "history" ? <History /> : <Leaders />}
    </Modal>}
    {!play && buyIn && <BuyIn room={target} data={data} busy={busy} error={error} close={close} send={send} />}
  </main>;
}

function BuyIn({ room, data, busy, error, close, send }: {
  room?: Room; data: State; busy: boolean; error: string; close: () => void; send: (c: Command) => void;
}) {
  const blind = room?.blind ?? data.blind;
  const [capacity, setCapacity] = useState(6);
  const [groupOnly, setGroup] = useState(false);
  const [practice, setPractice] = useState(room?.practice ?? (data.practiceOnly || data.access.balance < blind*20));
  const [amount, setAmount] = useState(blind * 20);
  const enough = practice || amount <= data.access.balance;
  const [locked, setLocked] = useState(room?.locked ?? false);
  const [password, setPassword] = useState("");
  const valid = !locked || (password.trim() && [...password].length >= 4 && new TextEncoder().encode(password).length <= 72);
  const full = room && room.count >= room.capacity;
  const disabled = busy || full || !valid || !enough || !Number.isInteger(amount) || amount < blind*20 || amount > blind*100;
  const key = locked ? password : undefined;
  return <Modal open title={room?.title ?? "Новый стол"} onClose={close}>
    <form className="space-y-4 text-sm" onSubmit={event => {
      event.preventDefault();
      if (!disabled) send(room ? { move: "JOIN", id: room.id, version: room.version, amount, password: key }
        : { move: "CREATE", practice, groupOnly, amount, capacity, password: key });
    }}>
      {room?.live && <p className="rounded-sm bg-surface-hover p-3">Раздача уже идёт. Вы займёте место и начнёте играть со следующей раздачи.</p>}
      {!room && <>
        <label className="ui-field">Количество мест<select className="ui-input" value={capacity} onChange={e => setCapacity(+e.target.value)}>
          {[2,3,4,5,6].map(n => <option key={n}>{n}</option>)}</select></label>
        <label className="flex gap-2"><input type="checkbox" checked={practice} disabled={data.practiceOnly}
          onChange={e => setPractice(e.target.checked)} /> Тренировка без списания фишек</label>
        {data.grouped && <label className="flex gap-2"><input type="checkbox" checked={groupOnly}
          onChange={e => setGroup(e.target.checked)} /> Только для моей группы</label>}
        <label className="flex gap-2"><input type="checkbox" checked={locked}
          onChange={e => setLocked(e.target.checked)} /> Приватный стол</label>
      </>}
      {locked && <div className="space-y-1">
        <Input type="password" label="Пароль стола" required autoComplete={room ? "off" : "new-password"}
          value={password} onChange={e => setPassword(e.target.value)} />
        {(!room || (password && !valid)) && <p className="text-xs text-muted-foreground">От 4 символов, до 72 байт. Передайте пароль другим игрокам.</p>}
      </div>}
      <p>{practice ? "Тренировка" : "На фишки"} · Блайнды {blind/2} / {blind} · Ход {room?.seconds ?? data.seconds} с + резерв 60 с на стол</p>
      <Input type="number" label={"Фишки за столом (" + blind*20 + "–" + blind*100 + ")"} min={blind*20} max={blind*100}
        value={amount || ""} onChange={e => setAmount(+e.target.value)} />
      {!practice && <p className={enough ? "text-muted-foreground" : "text-danger"}>Доступно {data.access.balance} ф. Обмен доступен только вне стола.</p>}
      {(full || error) && <p role="alert" className="text-danger">{full ? "За столом больше нет мест" : error}</p>}
      <Button fullWidth type="submit" disabled={disabled}>{room ? "Сесть за стол" : "Создать и сесть за стол"}</Button>
    </form>
  </Modal>;
}
