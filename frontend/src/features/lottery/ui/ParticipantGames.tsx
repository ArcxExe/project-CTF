import { useEffect, useRef, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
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

export function ParticipantGames({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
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
  const title = active ? active.label + " · Додеп" : "Додеп";
  const menu = useRef<HTMLElement>(null);
  const inLobby = !active;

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
      <div className="casino-suits" aria-hidden="true">♠ ♥ ♦ ♣</div>
    </main>
  );
}
