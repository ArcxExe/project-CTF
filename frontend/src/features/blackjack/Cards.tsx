import { Spade } from "lucide-react";
import { Badge } from "@/shared/ui/Badge/Badge";
import { names, score, sourceLabel } from "./History";
import type { Round } from "./api";
import "./cards.css";

const ranks = ["Т", "2", "3", "4", "5", "6", "7", "8", "9", "10", "В", "Д", "К"];
const suits = ["♠", "♥", "♦", "♣"];

function Cards({ cards, hidden }: { cards: number[]; hidden?: boolean }) {
  return (
    <div className="flex flex-wrap justify-center gap-1.5 py-2">
      {cards.map((id, index) => {
        const suit = Math.floor(id / 13);
        const rank = ranks[id % 13];
        return (
          <div className="bj-card" key={id} style={{ color: suit === 1 || suit === 2 ? "#bd233c" : "#172036",
            animationDelay: index * 65 + "ms" }}>
            <span>{rank}</span>
            <span className="self-center text-2xl sm:text-3xl">{suits[suit]}</span>
            <span aria-hidden className="rotate-180 self-end">{rank}</span>
          </div>
        );
      })}
      {hidden && <div aria-label="Закрытая карта" className="bj-card bj-back"><Spade size={26} /></div>}
      {!cards.length && <><div className="bj-empty" /><div className="bj-empty" /></>}
    </div>
  );
}

export function Board({ round }: { round?: Round }) {
  const live = round?.delta === null;
  return (
    <div className="bj-felt rounded-md px-3 py-5 text-center text-white" aria-live="polite">
      <div className="text-sm font-semibold">Дилер {round && " · " + round.dealerTotal + (live ? " + ?" : "")}</div>
      <Cards cards={round?.dealer ?? []} hidden={live} />
      <div className="my-3 flex items-center gap-3 text-xs font-medium tracking-wide text-white/75">
        <span className="h-px flex-1 bg-white/20" />
        {round ? sourceLabel(round) + " · Ставка " + round.stake : "БЛЭКДЖЕК  3 ∶ 2"}
        <span className="h-px flex-1 bg-white/20" />
      </div>
      <div className="flex flex-wrap justify-evenly gap-2">
        {round ? round.hands.map((hand, i) => (
          <div key={i} className={"min-w-0 flex-1 rounded-md p-1 " +
            (round.turn === i && round.hands.length > 1 ? "bg-white/10 ring-1 ring-amber-200" : "")}>
            <Cards cards={hand.cards} />
            <div className="text-sm font-semibold">
              {round.hands.length === 1 ? "Вы" : "Рука " + (i + 1) + " · Ставка " + hand.stake} · {hand.total}
            </div>
            <div className="text-xs text-amber-100">{hand.outcome ? names[hand.outcome]
              : hand.total > 21 ? "Перебор" : round.turn === i ? "Ваш ход" : ""}</div>
          </div>
        )) : <div><Cards cards={[]} /><span className="text-sm">Ваши карты</span></div>}
      </div>
      {round && round.delta !== null && (
        <div className="mt-3">
          <Badge className="border-white/20 bg-black/25 text-white">
            Итог по баллам · {score(round.delta)}
          </Badge>
        </div>
      )}
    </div>
  );
}
