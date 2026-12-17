import { useEffect, useState } from "react";
import { Coins, Timer, LogOut, Trophy, History, ScrollText, Plus } from "lucide-react";
import { Face, Back } from "@/features/blackjack/CardArt";
import "@/features/blackjack/cards.css";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";
import { type Command, type Play, signed } from "./api";
import { useDeal } from "./useDeal";
import "./poker.css";

const positions = [[0], [0], [0,3], [0,2,4], [0,1,3,5], [0,1,2,4,5], [0,1,2,3,4,5]];

type CardProps = {
  cards: number[]; count: number; down?: boolean; placed?: number; open?: number; highlights?: number[];
};

export function Cards({ cards, count, down, placed = count, open = count, highlights = [] }: CardProps) {
  return <div className="pk-cards">
    {Array.from({ length: count }, (_, i) => {
      const face = i < open && cards[i] != null;
      const present = i < placed && (face || down);
      return <div key={i} className={"pk-card" + (face && highlights.includes(cards[i]) ? " pk-highlight" : "")}>
        {present && <div className="pk-deal">
          <div className={"pk-turn" + (face ? " pk-face-up" : "")}>
            <Back />{face && <Face id={cards[i]} />}
          </div>
        </div>}
      </div>;
    })}
  </div>;
}

type Controls = { play: Play; busy: boolean; send: (c: Command) => void };
type Props = Controls & { serverTime: number; history: () => void };

export function Table({ play: p, serverTime, busy, send, history }: Props) {
  const [dialog, setDialog] = useState<"leave" | "log" | null>(null);
  const [selected, select] = useState(0);
  const [now, setNow] = useState(serverTime);
  const { room, players, me, turn, hand, awards } = p;
  const self = players[me];
  const mine = me === turn;
  const finished = hand > 0 && !room.live;
  const deal = useDeal(p.board.length, finished, self.cards.length > 0);
  const waiting = finished && !deal.result;
  const short = finished && self.stack < room.blind;
  const showdown = awards.some(a => a.cards.length > 0);
  const award = deal.result ? awards[selected] : undefined;
  const combo = deal.dealing || waiting ? null : award ? award.combination : p.combination;
  const showing = award ? players.findIndex(s => s.awardIndex === selected) : me;
  const pot = award ? awards.reduce((n, a) => n + a.amount, 0) : p.pot;
  const street = deal.placed === 5 ? "Ривер" : deal.placed === 4 ? "Тёрн" : deal.placed ? "Флоп" : "Префлоп";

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
  const exit = () => room.live ? setDialog("leave") : send({ move: "LEAVE" });

  return <section className="pk-frame" aria-label="Покерный стол">
    <header className="pk-toolbar">
      <div>
        <b>{room.title} · {room.practice ? "Тренировка" : "На фишки"}</b>
        <p>Блайнды {room.blind/2} / {room.blind} · {players.length} из {room.capacity} мест · {room.groupOnly ? "Группа" : "Открытый"}</p>
      </div>
      <div className="pk-tools">
        <button type="button" aria-label="Ходы раздачи" title="Ходы раздачи" disabled={!p.log.length || waiting}
          onClick={() => setDialog("log")}><ScrollText size={17} /></button>
        <button type="button" aria-label="История" title="История" disabled={waiting} onClick={history}><History size={17} /></button>
        <button type="button" disabled={busy || self.leaving} onClick={exit}>
          <LogOut size={16} /> {self.leaving ? "Выход после раздачи" : "Выйти из-за стола"}</button>
      </div>
    </header>
    {p.closing && <p className="text-center text-sm" role="status">После этой раздачи стол закроется. Остаток фишек сохранится.</p>}
    <div className="pk-felt">
      <div className="pk-center">
        {hand > 0 ? <>
          <span className="pk-tag">№ {hand} · {deal.result ? "Итог" : deal.reveal && showdown ? "Вскрытие" : street}</span>
          <Cards cards={p.board} count={5} placed={deal.placed} open={deal.open} down highlights={combo?.cards} />
          <div className="pk-pot"><Coins size={15} /> Банк {pot}
            {combo && <span>{combo.rank}</span>}
          </div>
        </> : <><span className="pk-suits">♠ ♥ ♦ ♣</span><b>Техасский холдем</b>
          <span className="pk-tag">{players.length === 1 ? "Ждём соперников" : "Готовы " + players.filter(s => s.ready).length + " / " + players.length}</span></>}
      </div>
      {players.map((s,i) => {
        const pos = positions[players.length][(i - me + players.length) % players.length];
        const winner = deal.result && s.awardIndex >= 0;
        const showHand = i === me || deal.reveal;
        const label = s.leaving ? "Выходит" : waiting ? (s.folded ? "Пас" : "В игре")
          : s.ready ? "Готов" : room.live ? s.last || "В игре" : s.stack < room.blind && i !== me && deal.rebuy ? "Нужны фишки"
          : s.cards.length ? (s.rank || (s.folded ? "Пас" : "Итог")) + " " + signed(s.won - s.paid) : "Ожидает";
        return <div key={i} className={["pk-player", "pk-pos-" + pos, i === turn ? "pk-current" : "",
          winner ? "pk-winner" : "", s.folded && !s.ready ? "pk-out" : ""].join(" ")}>
          {hand > 0 && (s.cards.length > 0 || room.live || waiting) &&
            <Cards count={2} cards={showHand ? s.cards : []} down highlights={i === showing ? combo?.cards : []} />}
          <div className="pk-info">
            <div className="pk-name">{winner && <Trophy size={13} />}{p.dealer === i && <b>D</b>}
              <span title={s.name}>{i === me ? "Вы" : s.name}</span></div>
            <strong>{(waiting ? s.stack - s.won : s.stack).toLocaleString("ru-RU")} ф.</strong>
            <div className="pk-status">{label}</div>
          </div>
        </div>;
      })}
    </div>
    <footer className="pk-dock">
      {room.live ? <>
        <div className="pk-row" role="status">
          <b>{mine ? "Ваш ход" : "Ходит " + active.name}</b>
          <span>Ставка {self.bet} · В банке {self.paid}</span>
          <span title="После окончания резерва сработает чек или пас и выход со стола"><Timer size={16} /> {seconds - bank} с · Резерв {bank} с</span>
        </div>
        {mine && !self.leaving && <Actions key={room.version} play={p} send={send} busy={busy || !seconds || deal.dealing} />}
      </> : waiting ? <p role="status">{deal.dealing ? "Открываем общие карты…" : showdown ? "Показываем карты…" : "Подводим итог…"}</p> : <>
        {award && <div className="pk-results" role="status">
          <b><Trophy size={17} /> {awards.length > 1 ? "Банк разделён" : "Победитель"}</b>
          {awards.map((a,i) => <button type="button" key={i} aria-pressed={selected === i} onClick={() => select(i)}>
            {self.awardIndex === i ? "Вы" : a.name} · {a.amount} ф.</button>)}
          {showing === -1 && award.cards.length > 0 && <Cards count={2} cards={award.cards} highlights={combo?.cards} />}
          {self.cards.length > 0 && <span>Ваш итог <b>{signed(self.won - self.paid)} ф.</b></span>}
        </div>}
        {short ? deal.rebuy && <Rebuy play={p} send={send} busy={busy} /> :
          <div className="pk-row">
            <span>{players.some(s => s.stack < room.blind) ? "Ждём пополнения" : "Для игры нужны двое и готовность всех участников"}</span>
            <button className="pk-main" disabled={busy} onClick={() => send({ move: "READY" })}>
              {self.ready ? "Отменить готовность" : "Я готов"}</button>
          </div>}
      </>}
    </footer>
    <Modal open={dialog === "log"} title={"Ходы раздачи № " + hand} onClose={() => setDialog(null)}>
      <ol className="space-y-1 text-sm">{!waiting && p.log.map((l,i) => <li key={i}>{l}</li>)}</ol>
    </Modal>
    <Modal open={dialog === "leave"} title="Покинуть стол?" onClose={() => setDialog(null)}>
      <p>До конца раздачи сервер будет играть чек или пас за вас. Уже поставленные фишки останутся в банке.</p>
      <Button className="mt-4" disabled={busy} onClick={() => { setDialog(null); send({ move: "LEAVE" }); }}>Подтвердить выход</Button>
    </Modal>
  </section>;
}

function Rebuy({ play: p, busy, send }: Controls) {
  const stack = p.players[p.me].stack;
  const min = p.room.blind - stack;
  const max = p.rebuyMax;
  const [amount, setAmount] = useState(Math.min(max, p.room.blind * 20 - stack));
  return <div className="pk-rebuy">
    <div role="status">
      <b>{stack ? "Не хватает фишек для блайнда" : "Фишки за столом закончились"}</b>
      <p>{max < min ? "На общем балансе не хватает фишек. Для обмена баллов выйдите из-за стола."
        : (p.room.practice ? "Тренировочные фишки" : "Из общего баланса") + " · Можно добавить от " + min + " до " + max + " ф."}</p>
    </div>
    <div className="pk-tools">
      {max >= min && <>
        <input aria-label="Сколько фишек добавить" type="number" min={min} max={max} value={amount || ""}
          onChange={e => setAmount(+e.target.value)} />
        <button className="pk-main" disabled={busy || !Number.isInteger(amount) || amount < min || amount > max}
          onClick={() => send({ move: "REBUY", amount })}><Plus size={15} /> Пополнить</button>
      </>}
      <button disabled={busy} onClick={() => send({ move: "LEAVE" })}>Выйти</button>
    </div>
  </div>;
}

function Actions({ play: p, send, busy }: Controls) {
  const [amount, setAmount] = useState(p.minimum);
  const raise = p.mayRaise && p.maximum >= p.minimum;
  return <div className="pk-actions">
    <button disabled={busy} onClick={() => send({ move: "FOLD" })}>Пас</button>
    <button className="pk-main" disabled={busy} onClick={() => send({ move: p.call ? "CALL" : "CHECK" })}>
      {p.call ? (p.call === p.players[p.me].stack ? "Ва-банк " : "Колл ") + p.call : "Чек"}</button>
    {raise && <div className="pk-raise">
      <input type="range" aria-label="Размер повышения" min={p.minimum} max={p.maximum} value={amount}
        onChange={e => setAmount(+e.target.value)} />
      <input type="number" aria-label="Ставка до" min={p.minimum} max={p.maximum} value={amount || ""}
        onChange={e => setAmount(+e.target.value)} />
      <button disabled={busy || !Number.isInteger(amount) || amount < p.minimum || amount > p.maximum}
        onClick={() => send({ move: "RAISE", amount })}>Повысить</button>
    </div>}
    {p.mayRaise && p.call < p.players[p.me].stack && <button className="pk-all-in" disabled={busy}
      onClick={() => send({ move: "ALL_IN" })}>Ва-банк</button>}
  </div>;
}
