import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Timer, LogOut, Trophy, History, ScrollText, Plus, Minus, Users, CircleDot, Wallet, Coins, Volume2, VolumeX, BookOpen, Crown, KeyRound, LockKeyhole } from "lucide-react";
import { TableChat } from "./TableChat";
import { TablePassword } from "./TablePassword";
import { Chips, Dealer, Felt } from "./Felt";
import { Avatar } from "./Profile";
import { TablePanel, useTablePanel } from "./TablePanel";
import { Face, Back } from "@/features/blackjack/CardArt";
import "@/features/blackjack/cards.css";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";
import { type Command, type Play, signed } from "./api";
import { useDeal } from "./useDeal";
import { usePokerAudio, useTableCues } from "./usePokerAudio";
import "./poker.css";

// Walk the same ring in every view. Opposite seats use the slot order to break the tie.
function seatPosition(slot: number, viewer: number, capacity: number) {
  if (slot === viewer) return 6;
  const delta = slot - viewer;
  const offset = Math.abs(delta) * 2 > capacity ? delta - Math.sign(delta) * capacity : delta;
  return offset > 0 ? 2 + offset : 3 + offset;
}
const presets = [["½ банка", .5], ["¾ банка", .75], ["Банк", 1], ["2× банк", 2]] as const;

function DealtCard({ children, delay }: { children: ReactNode; delay: number }) {
  const target = useRef<HTMLDivElement>(null);
  const initialDelay = useRef(delay);
  useLayoutEffect(() => {
    const el = target.current;
    const deck = el?.closest(".pk-felt")?.querySelector(".pk-shoe");
    if (!el?.animate || !deck || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const from = deck.getBoundingClientRect();
    const to = el.getBoundingClientRect();
    const x = from.left - to.left + (from.width - to.width) / 2;
    const y = from.top - to.top + (from.height - to.height) / 2;
    const animation = el.animate([
      { transform: "translate(" + x + "px," + y + "px) scale(.45) rotate(-18deg)", opacity: 0 },
      { opacity: 1, offset: .25 },
      { transform: "translate(0,0) scale(1) rotate(0deg)", opacity: 1 },
    ], { duration: 310, delay: initialDelay.current, easing: "cubic-bezier(.23,.72,.36,1)", fill: "backwards" });
    return () => animation.cancel();
  }, []);
  return <div className="pk-deal" ref={target}>{children}</div>;
}

type CardProps = {
  order?: number; seats?: number;
  cards: number[]; count: number; down?: boolean; placed?: number; open?: number; highlights?: number[];
};

export function Cards({ cards, count, down, placed = count, open = count, highlights = [], order = 0, seats = 0 }: CardProps) {
  return <div className="pk-cards">
    {Array.from({ length: count }, (_, i) => {
      const face = i < open && cards[i] != null;
      const present = i < placed && (face || down);
      return <div key={i} className={"pk-card" + (face && highlights.includes(cards[i]) ? " pk-highlight" : "")}>
        {present && <DealtCard delay={(order + i * seats) * 70}>
          <div className={"pk-turn" + (face ? " pk-face-up" : "")}>
            <Back />{face && <Face id={cards[i]} />}
          </div>
        </DealtCard>}
      </div>;
    })}
  </div>;
}

type Controls = { play: Play; busy: boolean; send: (c: Command) => void };
type Props = Controls & { serverTime: number; history: () => void };

export function Table(props: Props) {
  const audio = usePokerAudio();
  const ui = useTablePanel(props.play);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const { room, hand, players, me, chatVersion, closing } = props.play;
  const self = players[me];
  const canChange = room.locked && self.host && !closing && !self.leaving;
  useEffect(() => { if (!canChange) setPasswordOpen(false); }, [canChange]);
  return <section className="pk-frame" aria-label="Покерный стол" data-layout={hand ? "playing" : "waiting"}
    onPointerDownCapture={audio.unlock} onClickCapture={audio.unlock} onKeyDownCapture={audio.unlock}>
    <Hand key={hand} {...props} audio={audio} ui={ui}
      changePassword={canChange ? () => { ui.close(); setPasswordOpen(true); } : undefined}/>
    {canChange && passwordOpen && <TablePassword table={room.id} close={() => setPasswordOpen(false)}/>}
    {!closing && !self.leaving && <TableChat key={room.id} table={room.id} author={self.profileKey}
      version={chatVersion ?? 0} open={ui.panel === "chat"} toggle={() => ui.toggle("chat")}/>}
  </section>;
}

function Hand({ play: p, serverTime, busy, send, history, audio, ui, changePassword }: Props & {
  changePassword?: () => void;
  audio: ReturnType<typeof usePokerAudio>; ui: ReturnType<typeof useTablePanel>;
}) {
  const [dialog, setDialog] = useState<"leave" | "log" | null>(null);
  const [selected, select] = useState(0);
  const [now, setNow] = useState(serverTime);
  const { room, players, me, turn, hand, awards } = p;
  const self = players[me];
  const mine = me === turn;
  const finished = hand > 0 && !room.live;
  const deal = useDeal(p.board.length, finished, self.dealt);
  useTableCues(p, deal, audio.play);
  const soundLabel = audio.muted ? "Включить звук" : "Выключить звук";
  const waiting = finished && !deal.result;
  const skipping = room.live && !self.dealt;
  const short = (!room.live || skipping) && self.stack < room.blind;
  const eligible = players.filter(s => s.stack >= room.blind);
  const readyCount = eligible.filter(s => s.ready).length;
  const dealt = players.filter(s => s.dealt);
  const seatPositions = Array.from({ length: room.capacity }, (_, slot) => seatPosition(slot, self.slot, room.capacity));
  const occupied = players.map(s => seatPositions[s.slot]);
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
  const reserve = seconds === bank;
  const timeLeft = reserve ? bank / 60 : (seconds - bank) / room.seconds;
  const exit = () => room.live && self.dealt ? setDialog("leave") : send({ move: "LEAVE" });

  return <>
    <header className="pk-toolbar">
      <div>
        {changePassword ? <button type="button" className="pk-password" onClick={changePassword}
          title="Сменить пароль стола" aria-label="Сменить пароль стола">
          <b>{room.title}</b><LockKeyhole size={14}/><span className="pk-long">Сменить пароль</span>
        </button> : <b>{room.title} <span className="pk-long">· {room.locked ? "Приватный" : room.groupOnly ? "Группа" : "Открытый"}</span></b>}
        <p>{room.practice ? "Тренировка" : "На фишки"} · <span className="pk-long">Блайнды </span>{room.blind/2}/{room.blind} · {players.length}/{room.capacity}<span className="pk-long"> мест</span></p>
      </div>
      <div className="pk-tools">
        <button type="button" aria-label="Комбинации" title="Комбинации" aria-expanded={ui.panel === "guide"}
          onClick={() => ui.toggle("guide")}><BookOpen size={17}/><span className="pk-long">Комбинации</span></button>
        <button type="button" aria-label={soundLabel} title={soundLabel} onClick={audio.toggle}>
          {audio.muted ? <VolumeX size={17}/> : <Volume2 size={17}/>}
        </button>
        <button type="button" aria-label="Ходы раздачи" title="Ходы раздачи" disabled={!p.log.length || waiting}
          onClick={() => setDialog("log")}><ScrollText size={17} /></button>
        <button type="button" aria-label="История" title="История" disabled={waiting} onClick={history}><History size={17} /></button>
        <button type="button" aria-label={self.leaving ? "Выход после раздачи" : "Выйти из-за стола"} disabled={busy || self.leaving} onClick={exit}>
          <LogOut size={16} /><span className="pk-long">{self.leaving ? "Выход после раздачи" : "Выйти из-за стола"}</span></button>
      </div>
    </header>
    {p.closing ? <p className="text-center text-sm" role="status">После этой раздачи вы выйдете из-за стола. Остаток фишек сохранится.</p>
      : self.kickPending && <p className="text-center text-sm" role="status">Владелец стола освободит ваше место после раздачи. Вы сможете войти снова.</p>}
    <div className="pk-felt">
      <Felt />
      <Dealer />
      <TablePanel key={ui.panel} ui={ui} play={p} waiting={waiting || deal.dealing} busy={busy}
        kick={targetKey => send({ move: "KICK", targetKey })}/>
      <div className="pk-center">
        {hand > 0 ? <>
          <span className="pk-tag">№ {hand} · {deal.result ? "Итог" : deal.reveal && showdown ? "Вскрытие" : street}</span>
          <Cards cards={p.board} count={5} placed={deal.placed} open={deal.open} down highlights={combo?.cards} />
          <div className="pk-pot">Банк <Chips amount={pot} />
            {combo && <span className="pk-combo">{combo.rank}</span>}
          </div>
        </> : <><span className="pk-suits">♠ ♥ ♦ ♣</span><b>Техасский холдем</b>
          <span className="pk-tag">{players.length === 1 ? "Ждём соперников" : "Готовы " + readyCount + " / " + eligible.length}</span></>}
      </div>
      {!hand && seatPositions.map((pos,slot) => !occupied.includes(pos) &&
        <div key={slot} className={"pk-vacancy pk-pos-" + pos}>Место {slot+1}</div>)}
      {players.map((s,i) => {
        const pos = occupied[i];
        const winner = deal.result && s.awardIndex >= 0;
        const showHand = i === me || deal.reveal;
        const pocket = s.dealt && (i === me || !s.folded) && (s.cards.length > 0 || room.live || waiting) &&
          <Cards count={2} cards={showHand ? s.cards : []} down highlights={i === showing ? combo?.cards : []}
            order={(dealt.indexOf(s) - dealt.indexOf(players[p.dealer]) - 1 + dealt.length) % dealt.length} seats={dealt.length} />;
        const label = s.leaving ? "Выходит" : room.live && !s.dealt ? "Пропуск" : waiting && s.dealt ? (s.folded ? "Пас" : "В игре")
          : s.ready ? "Готов" : room.live ? s.last || "В игре" : s.stack < room.blind && i !== me && deal.rebuy ? "Нужны фишки"
          : s.cards.length ? (s.rank || (s.folded ? "Пас" : "Итог")) + " " + signed(s.won - s.paid) : "Ожидает";
        return <div key={s.slot} data-seat={s.slot + 1} className={["pk-player", "pk-pos-" + pos, i === me ? "pk-self" : "", i === turn ? "pk-current" : "",
          winner ? "pk-winner" : "", s.folded && !s.ready ? "pk-out" : ""].join(" ")}>
          {i === me && pocket}
          {room.live && s.bet > 0 && <div className="pk-bet" title={label}>
            <span>{label.replace(/ (до )?\d+$/, "")}</span><Chips amount={s.bet} />
          </div>}
          <div className="pk-info">
            <button type="button" aria-label={"Профиль " + s.name} title={s.name}
              aria-expanded={ui.panel === s.profileKey} onClick={() => s.profileKey && ui.toggle(s.profileKey)}/>
            <div className="pk-portrait">
              <Avatar name={s.name} photo={s.profileKey ? ui.profiles[s.profileKey]?.avatar : null}/>
              {i !== me && pocket && <div className={showHand && s.cards.length ? "pk-pocket is-open" : "pk-pocket"}>
                {pocket}
              </div>}
              {winner && <Crown className="pk-crown" size={19} fill="currentColor"/>}
              {p.dealer === i && <b title="Баттон">D</b>}
            </div>
            <div className="pk-name">
              {s.host && <KeyRound className="pk-host-icon" size={13} aria-label="Владелец стола"/>}
              <span title={s.name}>{i === me ? "Вы" : s.name}</span>
            </div>
            <strong>{(waiting ? s.stack - s.won : s.stack).toLocaleString("ru-RU")} ф.</strong>
            <div className="pk-status" title={label}>{label}</div>
            {room.live && i === turn && <div className="pk-clock" aria-hidden="true">
              <div style={{ width: Math.min(100, timeLeft * 100) + "%" }} />
            </div>}
          </div>
        </div>;
      })}
    </div>
    <footer className="pk-dock">
      {room.live ? <>
        <div className="pk-row pk-time" role="status">
          <b>{mine ? "Ваш ход" : "Ходит " + active.name}</b>
          {mine && <span className="pk-long">Вложено <Chips amount={self.paid} /></span>}
          <span className={reserve ? "pk-reserve" : ""} title="После окончания резерва — пас. Место остаётся за игроком">
            <Timer size={16} /> {seconds - bank} с · Резерв {bank} с
          </span>
        </div>
        {skipping ? <>
          <p className="pk-skip">Вы пропускаете раздачу. {short ? "Можно пополнить фишки уже сейчас." : "Подтвердите готовность перед следующей раздачей."}</p>
          {short && !p.closing && <Rebuy play={p} send={send} busy={busy} />}
        </> : mine && !self.leaving ?
          <Actions key={room.version} play={p} send={send} busy={busy || !seconds || deal.dealing} /> :
          <div className="pk-summary">
            <div><Wallet size={17}/>Ваш стек<strong>{self.stack.toLocaleString("ru-RU")}</strong></div>
            <div><CircleDot size={17}/>Ставка<strong>{self.bet.toLocaleString("ru-RU")}</strong></div>
            <div><Coins size={17}/>Вложено<strong>{self.paid.toLocaleString("ru-RU")}</strong></div>
            <p>{self.leaving ? "Выход после раздачи" : self.folded ? "Вы сбросили карты" : !self.stack ? "Вы пошли ва-банк" : "Ждём хода соперника"}</p>
          </div>}
      </> : waiting ? <p role="status">{deal.dealing ? "Открываем общие карты…" : showdown ? "Показываем карты…" : "Подводим итог…"}</p> : <>
        {award && <div className="pk-results" role="status">
          <b><Trophy size={17} /> {awards.length > 1 ? "Банк разделён" : "Победитель"}</b>
          {awards.map((a,i) => <button type="button" key={i} aria-pressed={selected === i} onClick={() => select(i)}>
            <span>{self.awardIndex === i ? "Вы" : a.name}</span>
            <strong title="Получено из банка">{a.amount.toLocaleString("ru-RU")} ф.</strong></button>)}
          {showing === -1 && award.cards.length > 0 && <Cards count={2} cards={award.cards} highlights={combo?.cards} />}
          {self.cards.length > 0 && <span>Ваш итог <b>{signed(self.won - self.paid)} ф.</b></span>}
        </div>}
        {short ? (!self.dealt || deal.rebuy) && <Rebuy play={p} send={send} busy={busy} /> :
          <div className="pk-row pk-ready">
            <span><Users size={18}/>{eligible.length < 2 ? "Нужен ещё один игрок" : "Готовы " + readyCount + " из " + eligible.length}
              {eligible.length < players.length && " · Без фишек пропускают"}</span>
            <button className="pk-main" disabled={busy} onClick={() => send({ move: "READY", hand, ready: !self.ready })}>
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
  </>;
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
  const valid = Number.isInteger(amount) && amount >= p.minimum && amount <= p.maximum;
  const clamp = (n: number) => Math.min(p.maximum, Math.max(p.minimum, Math.round(n)));
  const chosen = clamp(amount);
  const canPush = p.mayRaise && p.call < p.players[p.me].stack;
  return <div className={"pk-controls" + (raise ? "" : " pk-limited")}>
    {raise && <>
      <div className="pk-presets" role="group" aria-label="Быстрый размер ставки">
        {presets.map(([label, multiplier]) => {
          const target = Math.round(p.pot * multiplier);
          return <button key={label} type="button" disabled={busy || target < p.minimum || target > p.maximum}
            aria-pressed={target === amount} onClick={() => setAmount(target)}>{label}{target < 10000 && <span className="pk-long"> · {target}</span>}</button>;
        })}
      </div>
      <div className="pk-raise">
        <label htmlFor="pk-amount">Ставка до</label>
        <button type="button" aria-label="Уменьшить на блайнд" disabled={busy || chosen <= p.minimum}
          onClick={() => setAmount(clamp(chosen - p.room.blind))}><Minus size={16}/></button>
        <input type="number" id="pk-amount" inputMode="numeric" min={p.minimum} max={p.maximum}
          aria-invalid={!valid} disabled={busy} value={amount || ""} onChange={e => setAmount(+e.target.value)} />
        <button type="button" aria-label="Увеличить на блайнд" disabled={busy || chosen >= p.maximum}
          onClick={() => setAmount(clamp(chosen + p.room.blind))}><Plus size={16}/></button>
      </div>
      <div className="pk-slider">
        <input type="range" aria-label="Размер повышения" aria-orientation="vertical" min={p.minimum} max={p.maximum}
          disabled={busy || p.minimum === p.maximum} value={chosen} onChange={e => setAmount(+e.target.value)} />
      </div>
    </>}
    <div className="pk-actions">
      <button className="pk-fold" disabled={busy} onClick={() => send({ move: "FOLD" })}>Пас</button>
      <button className="pk-call" disabled={busy} onClick={() => send({ move: p.call ? "CALL" : "CHECK" })}>
        {p.call ? <>{p.call === p.players[p.me].stack ? "Ва-банк" : "Колл"} <strong>{p.call}</strong></> : "Чек"}</button>
      {raise && <button className="pk-main" disabled={busy || !valid} onClick={() => send({ move: "RAISE", amount })}>
        Повысить <strong>{valid ? amount : "—"}</strong></button>}
      {canPush && <button className="pk-all-in" disabled={busy} onClick={() => send({ move: "ALL_IN" })}>Ва-банк</button>}
    </div>
  </div>;
}
