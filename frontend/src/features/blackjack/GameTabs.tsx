import { useState, type ReactNode } from "react";
import { Cherry, Dices, Rocket, Spade, Trophy } from "lucide-react";
import { SlotAdmin } from "@/features/slots/SlotAdmin";
import { CrashAdmin } from "@/features/crash/CrashAdmin";
import { Button } from "@/shared/ui/Button/Button";
import { LotteryRatingTab } from "@/features/lottery/ui/LotteryRatingTab";
import { BlackjackAdmin } from "./BlackjackAdmin";
import { PokerLink } from "@/features/poker/PokerLink";
import { DropLink } from "@/features/drop/DropLink";
import { RouletteLink } from "@/features/roulette/RouletteLink";

type Tab = "wheel" | "blackjack" | "crash" | "slots" | "rating";

function readInitialTab(): Tab {
  if (window.location.hash === "#slots") return "slots";
  if (window.location.hash === "#crash") return "crash";
  if (window.location.hash === "#blackjack") return "blackjack";
  if (window.location.hash === "#rating") return "rating";
  return "wheel";
}

export function AdminGameTabs({ children }: { children: ReactNode }) {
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
        <PokerLink admin />
        <DropLink admin />
        <RouletteLink admin />
        <Button variant={tab === "rating" ? "primary" : "secondary"} aria-pressed={tab === "rating"} onClick={() => select("rating")}>
          <Trophy size={17} /> Рейтинг
        </Button>
      </div>
      {tab === "blackjack" ? (
        <BlackjackAdmin />
      ) : tab === "crash" ? (
        <CrashAdmin />
      ) : tab === "slots" ? (
        <SlotAdmin />
      ) : tab === "rating" ? (
        <LotteryRatingTab admin />
      ) : (
        children
      )}
    </div>
  );
}
