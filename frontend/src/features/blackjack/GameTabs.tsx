import { useState, type ReactNode } from "react";
import { Cherry, Dices, Rocket, Spade, Trophy } from "lucide-react";
import { SlotAdmin } from "@/features/slots/SlotAdmin";
import { SlotGame } from "@/features/slots/SlotGame";
import { CrashGame } from "@/features/crash/CrashGame";
import { CrashAdmin } from "@/features/crash/CrashAdmin";
import { Button } from "@/shared/ui/Button/Button";
import { LotteryRatingTab } from "@/features/lottery/ui/LotteryRatingTab";
import { BlackjackTable } from "./BlackjackTable";
import { BlackjackAdmin } from "./BlackjackAdmin";
import { PokerLink } from "@/features/poker/PokerLink";
import { RouletteLink } from "@/features/roulette/RouletteLink";
import { DropLink } from "@/features/drop/DropLink";

type Tab = "wheel" | "blackjack" | "crash" | "slots" | "rating";

function readInitialTab(): Tab {
  if (window.location.hash === "#slots") return "slots";
  if (window.location.hash === "#crash") return "crash";
  if (window.location.hash === "#blackjack") return "blackjack";
  if (window.location.hash === "#rating") return "rating";
  return "wheel";
}

export function GameTabs({ admin, children }: { admin?: boolean; children: ReactNode }) {
  const [tab, setTab] = useState<Tab>(readInitialTab);
  function select(value: Tab) {
    setTab(value);
    const hash = value === "wheel" ? "" : `#${value}`;
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + hash);
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Игры">
        <Button variant={tab === "wheel" ? "primary" : "secondary"} aria-pressed={tab === "wheel"} onClick={() => select("wheel")}>
          <Dices size={17} /> Колесо фортуны
        </Button>
        <Button variant={tab === "blackjack" ? "primary" : "secondary"} aria-pressed={tab === "blackjack"} onClick={() => select("blackjack")}>
          <Spade size={17} /> Блэкджек
        </Button>
        <Button variant={tab === "crash" ? "primary" : "secondary"} aria-pressed={tab === "crash"} onClick={() => select("crash")}>
          <Rocket size={17} /> Ракета
        </Button>
        <Button variant={tab === "slots" ? "primary" : "secondary"} aria-pressed={tab === "slots"} onClick={() => select("slots")}>
          <Cherry size={17} /> Слоты
        </Button>
        <PokerLink admin={admin} />
        <RouletteLink admin={admin} />
        <DropLink admin={admin} />
        <Button variant={tab === "rating" ? "primary" : "secondary"} aria-pressed={tab === "rating"} onClick={() => select("rating")}>
          <Trophy size={17} /> Рейтинг
        </Button>
      </div>
      {tab === "blackjack" ? (
        admin ? <BlackjackAdmin /> : <BlackjackTable />
      ) : tab === "crash" ? (
        admin ? <CrashAdmin /> : <CrashGame />
      ) : tab === "slots" ? (
        admin ? <SlotAdmin /> : <SlotGame />
      ) : tab === "rating" ? (
        <LotteryRatingTab admin={admin} />
      ) : (
        children
      )}
    </div>
  );
}
