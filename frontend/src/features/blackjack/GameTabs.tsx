import { useState, type ReactNode } from "react";
import { Dices, Spade, Trophy } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { LotteryRatingTab } from "@/features/lottery/ui/LotteryRatingTab";
import { BlackjackTable } from "./BlackjackTable";
import { BlackjackAdmin } from "./BlackjackAdmin";
import { PokerLink } from "@/features/poker/PokerLink";
import { RouletteLink } from "@/features/roulette/RouletteLink";

type Tab = "wheel" | "blackjack" | "rating";

function readInitialTab(): Tab {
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
        <PokerLink admin={admin} />
        <RouletteLink admin={admin} />
        <Button variant={tab === "rating" ? "primary" : "secondary"} aria-pressed={tab === "rating"} onClick={() => select("rating")}>
          <Trophy size={17} /> Рейтинг
        </Button>
      </div>
      {tab === "blackjack" ? (
        admin ? <BlackjackAdmin /> : <BlackjackTable />
      ) : tab === "rating" ? (
        <LotteryRatingTab admin={admin} />
      ) : (
        children
      )}
    </div>
  );
}
