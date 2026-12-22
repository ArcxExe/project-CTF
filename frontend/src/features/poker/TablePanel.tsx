import { useEffect, useRef, useState } from "react";
import { UserMinus, X } from "lucide-react";
import { Avatar, PlayerStats } from "./Profile";
import { poker, type Play, type PublicProfile } from "./api";

// Fetch avatar bytes independently of the frequent game state polls.
export function useTablePanel(play: Play) {
  const [panel, select] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<Record<string, PublicProfile>>({});
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const roster = play.players.map(p => p.profileKey).filter(Boolean).join(",");
  const completed = play.hand - Number(play.room.live);
  useEffect(() => {
    if (!roster) return;
    let active = true;
    setFailed(false);
    poker.profiles().then(data => { if (active) setProfiles(data); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [roster, completed, attempt]);
  const player = play.players.find(p => p.profileKey === panel);
  const removed = !!panel && panel !== "guide" && panel !== "chat" && !player;
  useEffect(() => {
    if (!panel) return;
    if (removed) { select(null); return; }
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") select(null); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [panel, removed]);
  return { panel, player, profiles, failed, reload: () => retry(n => n+1),
    toggle: (key: string) => select(current => current === key ? null : key), close: () => select(null) };
}

const ranks = [
  ["Роял-флеш", "10♠ J♠ Q♠ K♠ A♠"],
  ["Стрит-флеш", "5♥ 6♥ 7♥ 8♥ 9♥"],
  ["Каре", "K♣ K♦ K♥ K♠ 3♣"],
  ["Фулл-хаус", "Q♦ Q♣ Q♠ 8♦ 8♥"],
  ["Флеш", "2♣ 6♣ 8♣ J♣ A♣"],
  ["Стрит", "4♥ 5♠ 6♦ 7♣ 8♦"],
  ["Тройка", "9♣ 9♥ 9♠ 4♣ J♦"],
  ["Две пары", "J♣ J♦ 6♥ 6♠ 2♥"],
  ["Пара", "7♠ 7♥ 3♦ 9♣ K♥"],
  ["Старшая карта", "A♦ 10♣ 8♥ 5♠ 2♦"],
];

function myRank(p: Play) {
  const { folded, cards, dealt } = p.players[p.me];
  if (!dealt || folded || cards.length !== 2) return;
  const combo = p.combination;
  if (!combo) return cards[0] % 13 === cards[1] % 13 ? "Пара" : undefined;
  if (combo.rank === "Стрит-флеш" && combo.cards.some(c => c % 13 === 0) && combo.cards.some(c => c % 13 === 12))
    return "Роял-флеш";
  return combo.rank;
}

function Guide({ rank }: { rank?: string }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    const row = el?.querySelector<HTMLElement>("[aria-current]");
    if (el && row) el.scrollTop = row.offsetTop - (el.clientHeight - row.offsetHeight) / 2;
  }, [rank]);
  return <ol className="pk-guide" ref={list}>
    {ranks.map(([name, cards]) => <li key={name} aria-current={name === rank || undefined}>
      <span>{name}</span>
      <span>{cards.split(" ").map(c => <i key={c} className={/[♥♦]/.test(c) ? "red" : ""}>{c}</i>)}</span>
    </li>)}
  </ol>;
}

export function TablePanel({ ui, play, waiting, busy, kick }: {
  ui: ReturnType<typeof useTablePanel>; play: Play; waiting: boolean; busy: boolean; kick: (key: string) => void;
}) {
  const { panel, player, profiles, failed } = ui;
  const [confirming, setConfirming] = useState(false);
  if (!panel || (panel !== "guide" && !player)) return null;
  const profile = profiles[panel];
  const canKick = player?.canKick && player !== play.players[play.me] && !player.kickPending && !play.closing;
  const title = panel === "guide" ? "Комбинации" : "Профиль игрока";
  return <aside className="pk-panel" aria-label={title}>
    <header>
      {player ? <><Avatar name={player.name} photo={profile?.avatar}/><strong>{player.name}
        {player.host && <small className="pk-host-label">Владелец стола</small>}</strong></> : title}
      <button type="button" aria-label="Закрыть панель" onClick={ui.close}><X size={17}/></button>
    </header>
    {!player ? <Guide rank={waiting ? undefined : myRank(play)}/> :
      canKick && confirming ? <div className="pk-bio pk-kick-confirm">
        <p>{play.room.live && player.dealt ? "Игрок покинет стол после расчёта раздачи." : "Место освободится сразу."} Игрок сможет войти снова.</p>
        <div>
          <button type="button" onClick={() => setConfirming(false)}>Отмена</button>
          <button type="button" className="pk-kick" disabled={busy} onClick={() => {
            setConfirming(false);
            kick(panel);
          }}>Выгнать</button>
        </div>
      </div> : <>
        <div className="pk-bio">
          {waiting && !play.room.live ? <p>Подводим итог…</p> :
            failed ? <button type="button" onClick={ui.reload}>Загрузить ещё раз</button> :
            profile ? <PlayerStats stats={profile.stats}/> : <p>Загрузка…</p>}
          {player.kickPending && <p className="pk-kick-pending" role="status">Выход после раздачи</p>}
        </div>
        {canKick && <button type="button" className="pk-kick" disabled={busy} onClick={() => setConfirming(true)}>
          <UserMinus size={16}/> Выгнать из комнаты
        </button>}
      </>}
  </aside>;
}
