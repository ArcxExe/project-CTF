import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, Moon, Sun } from "lucide-react";
import { useDodepReward } from "./DodepGuard";
import { BlackjackTable } from "@/features/blackjack/BlackjackTable";
import { CrashGame } from "@/features/crash/CrashGame";
import { DropLink } from "@/features/drop/DropLink";
import { PokerLink } from "@/features/poker/PokerLink";
import { RouletteLink } from "@/features/roulette/RouletteLink";
import { SlotGame } from "@/features/slots/SlotGame";
import { GameTile } from "./GameTile";
import { LotteryRatingTab } from "./LotteryRatingTab";
import { CasinoSign } from "./CasinoSign";
import trophy from "./trophy.webp";
import "./casino.css";
import "./casino-motion.css";

const Room12 = lazy(() => import("@/features/room12/Room12"));
const suits = ["Пики", "Черви", "Бубны", "Трефы"];
const sequence = "131423";

function Suits({ open }: { open: () => void }) {
  const entered = useRef("");
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const clue = document.createComment(" ПОДВАЛ • " + [...sequence].map(n => "0" + n).join(" ") + " ");
    row.current?.append(clue);
    return () => clue.remove();
  }, []);
  function press(index: number) {
    entered.current = (entered.current + (index + 1)).slice(-sequence.length);
    if (entered.current === sequence) open();
  }
  return <div className="casino-suits" ref={row}>
    {["♠", "♥", "♦", "♣"].map((suit, i) =>
      <button key={suit} aria-label={suits[i]} onClick={() => press(i)}>
        {suit}
        {[...sequence].map((n, step) => Number(n) === i + 1 &&
          <span key={step} aria-hidden="true" style={{ animationDelay: 12 + step * .65 + "s" }}>{suit}</span>
        )}
      </button>
    )}
  </div>;
}

export function ParticipantGames({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const reward = useDodepReward();
  const [room, setRoom] = useState(false);
  const lobby = pathname + search;
  const games = [
    { id: "wheel", label: "Колесо фортуны", view: children },
    { id: "blackjack", label: "Блэкджек", view: <BlackjackTable /> },
    { id: "crash", label: "Ракета", view: <CrashGame /> },
    { id: "slots", label: "Слоты", view: <SlotGame /> },
  ] as const;
  const active = hash === "#rating"
    ? { label: "Рейтинг", view: <LotteryRatingTab /> }
    : games.find(game => hash === "#" + game.id);
  const title = room ? "Додеп: Подвал" : active ? active.label + " · Додеп" : "Додеп";
  const menu = useRef<HTMLElement>(null);
  const inLobby = !active && !room;

  useEffect(() => {
    if (!inLobby) return;
    const pause = () => menu.current?.toggleAttribute("data-paused", document.hidden);
    pause();
    document.addEventListener("visibilitychange", pause);
    return () => document.removeEventListener("visibilitychange", pause);
  }, [inLobby]);

  useEffect(() => {
    const previous = document.title;
    document.title = title;
    if (window.scrollY > 0) window.scrollTo(0, 0);
    return () => { document.title = previous; };
  }, [title]);

  if (room) return (
    <Suspense fallback={<main className="min-h-screen bg-black" aria-label="Открываем подвал…" />}>
      <Room12 exit={() => { setRoom(false); reward?.refresh(); }} />
    </Suspense>
  );

  if (active) return (
    <main className="casino-game" data-theme="dark">
      <div className="casino-game-content">
        <Link className="casino-nav" to={lobby}><ArrowLeft size={18} /> Додеп</Link>
        {active.view}
      </div>
    </main>
  );

  return (
    <main className="casino" ref={menu}>
      <header className="casino-header">
        <Link className="casino-nav" to="/participant/dashboard"><ArrowLeft size={18} /> На платформу</Link>
        <CasinoSign />
        <Link className="casino-nav casino-rating" to={lobby + "#rating"}>
          <img src={trophy} width={60} height={60} alt="" />
          Рейтинг
        </Link>
      </header>
      <nav className="casino-games" aria-label="Игры">
        {games.map(({ id, label }) =>
          <GameTile key={id} game={id} label={label} to={lobby + "#" + id} />
        )}
        <PokerLink />
        <DropLink />
        <RouletteLink />
      </nav>
      <Suits open={() => setRoom(true)} />
      {reward?.theme && (
        <button className="casino-theme" disabled={reward.saving} aria-pressed={reward.theme === "night"}
          onClick={() => reward.select(reward.theme === "night" ? "classic" : "night")}>
          {reward.theme === "night" ? <Moon size={16} /> : <Sun size={16} />}
          Ночная тема <span className="casino-theme-track" aria-hidden="true" />
        </button>
      )}
    </main>
  );
}
