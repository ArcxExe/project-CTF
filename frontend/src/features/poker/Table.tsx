import { useEffect, useState } from "react";
import { Coins, Timer, LogOut } from "lucide-react";
import { Face, Back } from "@/features/blackjack/CardArt";
import "@/features/blackjack/cards.css";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Modal } from "@/shared/ui/Modal/Modal";
import { type Command, type Play, signed } from "./api";
import "./poker.css";

const positions = [[0], [0], [0,3], [0,2,4], [0,1,3,5], [0,1,2,4,5], [0,1,2,3,4,5]];

export function Cards({ cards, count, down }: { cards: number[]; count: number; down?: boolean }) {
  return <div className="pk-cards">
    {Array.from({ length: count }, (_, i) =>
      <div className="pk-card" key={i}>{cards[i] != null ? <Face id={cards[i]} /> : down ? <Back /> : null}</div>)}
  </div>;
}

type Props = { play: Play; serverTime: number; busy: boolean; send: (c: Command) => void };
export function Table({ play: p, serverTime, busy, send }: Props) {
  const [leave, setLeave] = useState(false);
  const [now, setNow] = useState(serverTime);
  const { room, players, me, turn, hand } = p;
  const self = players[me];
  const mine = me === turn;
  useEffect(() => {
    setNow(serverTime);
    if (!room.live) return;
    const start = Date.now();
    const timer = setInterval(() => setNow(serverTime + Date.now() - start), 250);
    return () => clearInterval(timer);
  }, [serverTime, room.live]);
  const seconds = Math.max(0, Math.ceil((p.deadline - now) / 1000));
  const active = players[turn];
  const bank = active && Math.min(active.bank, seconds);
  return <Card className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="font-semibold">{room.title} · {room.practice ? "Тренировка" : "На фишки"}</h2>
        <p className="text-sm text-muted-foreground">Блайнды {room.blind/2} / {room.blind} · {players.length} из {room.capacity} мест · {room.groupOnly ? "Группа" : "Открытый"}</p></div>
      <Button variant="secondary" disabled={busy || self.leaving} onClick={() => room.live ? setLeave(true) : send({ move: "LEAVE" })}>
        <LogOut size={16} /> {self.leaving ? "Выход после раздачи" : "Выйти из-за стола"}</Button>
    </div>
    {p.closing && <p role="status">После этой раздачи стол закроется. Остаток фишек сохранится.</p>}
    <div className="pk-frame">
      <div className="pk-felt">
        <div className="pk-center">
          {hand > 0 ? <>
            <span className="pk-tag">№ {hand} · {room.live ? p.street : "Итог"}</span>
            <Cards cards={p.board} count={5} key={hand}/>
            <strong className="pk-pot"><Coins size={16} /> Банк {p.pot}</strong>
          </> : <><span className="pk-suits">♠ ♥ ♦ ♣</span><b>Техасский холдем</b>
            <span className="pk-tag">{players.length === 1 ? "Ждём соперников" : "Готовы " + players.filter(s => s.ready).length + " / " + players.length}</span></>}
        </div>
        {players.map((s,i) => {
          const pos = positions[players.length][(i - me + players.length) % players.length];
          const label = s.leaving ? "Выходит" : s.ready ? "Готов" : room.live ? s.last || "В игре"
            : s.cards.length ? (s.rank || (s.folded ? "Пас" : "Итог")) + " " + signed(s.won - s.paid) : "Ожидает";
          return <div key={i} className={["pk-player", "pk-pos-" + pos, i === turn ? "pk-current" : "", s.folded && !s.ready ? "pk-out" : ""].join(" ")}>
            {hand > 0 && (s.cards.length > 0 || room.live) && <Cards key={hand} count={2} cards={s.cards} down />}
            <div className="pk-info">
              <div className="pk-name">{p.dealer === i && <b>D</b>}<span title={s.name}>{i === me ? "Вы" : s.name}</span></div>
              <strong>{s.stack.toLocaleString("ru-RU")} ф.</strong>
              <div className="pk-status">{label}</div>
            </div>
          </div>;
        })}
      </div>
    </div>
    {room.live ? <>
      <div className="flex flex-wrap justify-between gap-2 text-sm" role="status">
        <b>{mine ? "Ваш ход" : "Ходит " + active.name}</b>
        <span className="flex items-center gap-1 tabular-nums"><Timer size={16} /> {seconds - bank} с · Резерв {bank} с</span>
      </div>
      {mine && !self.leaving && <Actions key={room.version} play={p} send={send} busy={busy || !seconds} />}
      <p className="text-xs text-muted-foreground">Ваша ставка на улице {self.bet} · Вложено в банк {self.paid}. Когда время и резерв закончатся, сработает чек или пас и автоматический выход.</p>
    </> : <div className="flex flex-wrap items-center justify-between gap-3">
      <div><b>{self.cards.length > 0 ? "Ваш результат " + signed(self.won - self.paid) + " ф." : "Подтвердите готовность"}</b>
        <p className="text-sm text-muted-foreground">Нужно минимум двое. После пяти минут бездействия стол закроется.</p></div>
      <Button variant={self.ready ? "secondary" : "primary"} disabled={busy} onClick={() => send({ move: "READY" })}>
        {self.ready ? "Отменить готовность" : "Я готов"}</Button>
    </div>}
    {p.log.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-medium">Ходы раздачи № {hand}</summary>
      <ol className="mt-2 space-y-1 text-muted-foreground">{p.log.map((l,i) => <li key={i}>{l}</li>)}</ol></details>}
    <Modal open={leave} title="Покинуть стол?" onClose={() => setLeave(false)}>
      <p>До конца раздачи сервер будет играть чек или пас за вас. Уже поставленные фишки останутся в банке.</p>
      <Button className="mt-4" disabled={busy} onClick={() => { setLeave(false); send({ move: "LEAVE" }); }}>Подтвердить выход</Button>
    </Modal>
  </Card>;
}

function Actions({ play: p, send, busy }: Omit<Props, "serverTime">) {
  const [amount, setAmount] = useState(p.minimum);
  const raise = p.mayRaise && p.maximum >= p.minimum;
  return <div className="flex flex-wrap items-center gap-2">
    <Button variant="secondary" disabled={busy} onClick={() => send({ move: "FOLD" })}>Пас</Button>
    <Button disabled={busy} onClick={() => send({ move: p.call ? "CALL" : "CHECK" })}>
      {p.call ? (p.call === p.players[p.me].stack ? "Ва-банк " : "Колл ") + p.call : "Чек"}</Button>
    {raise && <>
      <input className="min-w-24 flex-1 accent-primary" type="range" aria-label="Размер повышения" min={p.minimum}
        max={p.maximum} value={amount} onChange={e => setAmount(+e.target.value)} />
      <input className="ui-input max-w-28" type="number" aria-label="Ставка до" min={p.minimum} max={p.maximum}
        value={amount || ""} onChange={e => setAmount(+e.target.value)} />
      <Button disabled={busy || !Number.isInteger(amount) || amount < p.minimum || amount > p.maximum}
        onClick={() => send({ move: "RAISE", amount })}>Повысить до {amount}</Button>
    </>}
    {p.mayRaise && p.call < p.players[p.me].stack && <Button variant="danger" disabled={busy}
      onClick={() => send({ move: "ALL_IN" })}>Ва-банк</Button>}
  </div>;
}
