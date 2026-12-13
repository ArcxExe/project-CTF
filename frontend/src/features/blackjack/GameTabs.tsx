import { useState, type ReactNode } from "react";
import { Dices, Spade } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { BlackjackTable } from "./BlackjackTable";
import { BlackjackAdmin } from "./BlackjackAdmin";

export function GameTabs({ admin, children }: { admin?: boolean; children: ReactNode }) {
  const [blackjack, setBlackjack] = useState(() => window.location.hash === "#blackjack");
  function select(value: boolean) {
    setBlackjack(value);
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + (value ? "#blackjack" : ""));
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Игры">
        <Button variant={!blackjack ? "primary" : "secondary"} aria-pressed={!blackjack} onClick={() => select(false)}>
          <Dices size={17} /> Колесо фортуны
        </Button>
        <Button variant={blackjack ? "primary" : "secondary"} aria-pressed={blackjack} onClick={() => select(true)}>
          <Spade size={17} /> Блэкджек
        </Button>
      </div>
      {blackjack ? admin ? <BlackjackAdmin /> : <BlackjackTable /> : children}
    </div>
  );
}
