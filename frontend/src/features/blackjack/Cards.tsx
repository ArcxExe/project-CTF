import { useLayoutEffect, useRef } from "react";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Back, Face } from "./CardArt";
import { names, score, sourceLabel } from "./History";
import type { Round } from "./api";
import type { Frame } from "./dealSequence";
import "./cards.css";

function Cards({ cards, count, faceDown = false }: { cards: number[]; count: number; faceDown?: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  const positions = useRef<number[]>([]);
  useLayoutEffect(() => {
    const items = row.current?.querySelectorAll<HTMLElement>(".bj-card");
    if (!items || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const next = Array.from(items, item => item.offsetLeft);
    items.forEach((item, index) => {
      const dx = positions.current[index] - next[index];
      if (dx) item.animate?.([{ translate: dx + "px" }, { translate: "0px" }], { duration: 245, easing: "ease-out" });
    });
    positions.current = next;
  }, [count]);
  return (
    <div className="bj-row" ref={row}>
      {Array.from({ length: Math.max(2, count) }, (_, i) => {
        if (i >= count) return <div key={"space-" + i} className="bj-space" />;
        const hidden = faceDown && i === 1;
        return (
          <div key={i} className="bj-card" aria-label={hidden ? "Закрытая карта" : undefined}>
            <div className={"bj-turn" + (hidden ? " bj-down" : "")}>
              {i === 1 && <Back />}
              {!hidden && <Face id={cards[i]} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Board({ round, frame }: { round?: Round; frame?: Frame }) {
  const live = round?.delta === null;
  const result = round && !live && !frame;
  const noCredit = result && !round.remaining && round.delta === 0 && round.hands.every(h =>
    h.outcome === "WIN" || h.outcome === "BLACKJACK");
  return (
    <div className="bj-felt rounded-md px-3 py-5 text-center text-white" aria-live="polite" aria-busy={!!frame}>
      <div className="text-sm font-semibold">Дилер
        {round && !frame && " · " + round.dealerTotal + (live ? " + ?" : "")}
      </div>
      <Cards cards={round?.dealer ?? []} count={frame?.dealerCount ?? (live ? 2 : round?.dealer.length ?? 0)}
        faceDown={frame?.faceDown ?? live} />
      <div className="my-3 flex items-center gap-3 text-xs font-medium tracking-wide text-white/75">
        <span className="h-px flex-1 bg-white/20" />
        {round ? sourceLabel(round) + " · Ставка " + round.stake : "БЛЭКДЖЕК  3 ∶ 2"}
        <span className="h-px flex-1 bg-white/20" />
      </div>
      <div className="bj-hands">
        {round ? round.hands.map((hand, i) => (
          <div key={i} className={"min-w-0 rounded-md p-1 " +
            (!frame && round.turn === i && round.hands.length > 1 ? "bg-white/10 ring-1 ring-amber-200" : "")}>
            <Cards cards={hand.cards} count={frame?.playerCounts[i] ?? hand.cards.length} />
            <div className="text-sm font-semibold">
              {round.hands.length === 1 ? "Вы" : "Рука " + (i + 1) + " · Ставка " + hand.stake}
              {!frame && " · " + hand.total}
            </div>
            <div className="min-h-4 text-xs text-amber-100">{!frame && (hand.outcome ? names[hand.outcome]
              : hand.total > 21 ? "Перебор" : round.turn === i ? "Ваш ход" : "")}</div>
          </div>
        )) : <div><Cards cards={[]} count={0} /><div className="mb-4 text-sm">Ваши карты</div></div>}
      </div>
      {result && round.delta !== null && (
        <div className="mt-3">
          <Badge className="border-white/20 bg-black/25 text-white">
            {round.remaining > 0 ? "Начислено" : "Итог по баллам"} · {score(round.delta)}
          </Badge>
          {noCredit && <p className="mt-2 text-xs text-amber-100">Баллы не начислены — достигнут максимум.</p>}
        </div>
      )}
    </div>
  );
}
