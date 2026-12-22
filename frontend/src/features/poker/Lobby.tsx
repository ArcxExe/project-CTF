import { useState } from "react";
import { ArrowLeft, ArrowRight, Clock3, Coins, History, LockKeyhole, Plus, Spade, Trophy, UserRound, Users, WalletCards } from "lucide-react";
import { Link } from "react-router-dom";
import { Face } from "@/features/blackjack/CardArt";
import type { Room, State } from "./api";
import { ChipRates } from "./ChipRates";

type Props = { data: State; open: (dialog: "profile" | "wallet" | "history" | "leaders" | "create" | Room) => void };

export function ClubNav({ data, open }: Props) {
  const { access, play } = data;
  return <nav className="club-nav" aria-label="Покер">
    {play ? <span className="club-mark"><Spade size={18} fill="currentColor"/> Техасский холдем</span> : <>
      <Link to="/participant/lottery"><ArrowLeft size={18}/> Додеп</Link>
      <button aria-label="Мой профиль" title="Мой профиль" onClick={() => open("profile")}><UserRound size={18}/><span>Профиль</span></button>
      <button aria-label="Рейтинг" title="Рейтинг" onClick={() => open("leaders")}><Trophy size={17}/><span>Рейтинг</span></button>
      <button aria-label="История" title="История" onClick={() => open("history")}><History size={18}/><span>История</span></button>
      {(!data.practiceOnly || access.balance > 0) &&
        <button className="club-wallet" title="Обмен фишек" onClick={() => open("wallet")}>
          <WalletCards size={18}/> {access.balance.toLocaleString("ru-RU")} ф.<span>Обмен</span>
        </button>}
    </>}
  </nav>;
}

function CardFan() {
  return <div className="club-art" aria-hidden="true">
    {[38, 13, 0].map(id => <div key={id} className="club-card"><Face id={id}/></div>)}
    {["red","black","gold"].map(color => <span key={color} className={"club-chip " + color}><Spade fill="currentColor"/></span>)}
  </div>;
}

function RoomCard({ room: r, busy, join }: { room: Room; busy: boolean; join: () => void }) {
  const full = r.count >= r.capacity;
  return <article className="club-room">
    <header>
      <span className={r.practice ? "practice" : ""}>{r.practice ? "Тренировка" : "На фишки"}</span>
      <span className={r.live ? "live" : ""}>{r.live ? "Идёт раздача" : "Ожидание"}</span>
    </header>
    <div className="club-room-name">
      <h3>{r.title}</h3><span><Users size={16}/>{r.count} / {r.capacity}</span>
    </div>
    <p>{r.locked && <><LockKeyhole size={14}/> Приватный · </>}{r.groupOnly ? "Для моей группы" : r.locked ? "По паролю" : "Общий"}</p>
    <dl>
      <div><dt>Блайнды</dt><dd>{r.blind/2} / {r.blind}</dd></div>
      <div><dt>Вход</dt><dd><Coins size={15}/>{r.blind*20}–{r.blind*100}</dd></div>
      <div><dt>Ход</dt><dd><Clock3 size={15}/>{r.seconds} с</dd></div>
    </dl>
    <button disabled={busy || full} onClick={join}>
      {full ? "Нет мест" : <>{r.locked && <LockKeyhole size={16}/>} Занять место <ArrowRight size={16}/></>}
    </button>
  </article>;
}

const filters = {
  "Все": () => true,
  "На фишки": (r: Room) => !r.practice,
  "Тренировки": (r: Room) => r.practice,
  "Приватные": (r: Room) => r.locked,
};

export function Lobby({ data, busy, open }: Props & { busy: boolean }) {
  const [filter, setFilter] = useState<keyof typeof filters>("Все");
  const rooms = data.rooms.filter(filters[filter]);
  return <>
    <section className="club-hero">
      <div className="club-intro">
        <div className="club-mark"><span>♠ ♥ ♦ ♣</span> Безлимитная игра</div>
        <h1>Техасский холдем</h1>
        <p>От 2 до 6 игроков за столом</p>
        <button disabled={busy} onClick={() => open("create")}><Plus size={19}/> Создать стол</button>
      </div>
      <CardFan />
    </section>
    {data.rates && <ChipRates rates={data.rates} now={data.serverTime} />}
    <div className="club-tools">
      <h2>Игровые столы <span>{rooms.length}</span></h2>
      {!!data.rooms.length && <div role="group" aria-label="Фильтр столов">
        {(Object.keys(filters) as (keyof typeof filters)[]).map(f =>
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>)}
      </div>}
    </div>
    <div className="club-rooms">
      {rooms.map(r => <RoomCard key={r.id} room={r} busy={busy} join={() => open(r)}/>)}
      {!rooms.length && <div className="club-empty">
        <Spade size={28}/>
        <h3>{data.rooms.length ? "Нет подходящих столов" : "Пока нет открытых столов"}</h3>
        {data.rooms.length ? <button onClick={() => setFilter("Все")}>Показать все столы</button>
          : <p>Создайте первый стол и пригласите других игроков.</p>}
      </div>}
    </div>
    <p className="club-note">{data.practiceOnly && "Доступны только тренировки. "}Тренировки не влияют на баллы и рейтинг.</p>
  </>;
}
