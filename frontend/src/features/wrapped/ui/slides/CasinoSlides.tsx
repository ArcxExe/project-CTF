import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Dices, Gamepad2, ShieldCheck } from "lucide-react";
import type {
  CasinoGameCode,
  CasinoGameDetail,
  CurrencySummary,
  WrappedCasino,
} from "@/shared/api/services/wrapped";
import { cn } from "@/shared/lib/cn";
import {
  AnimatedNumber,
  MetricPill,
  SlideShell,
  formatCurrencyUnit,
  formatDecimal,
  formatInt,
  formatPercent,
  formatSigned,
  safeNumber,
  sortCurrencyEntries,
} from "./WrappedSlideParts";

const GAME_META: Record<CasinoGameCode, { label: string; emoji: string }> = {
  ROULETTE: { label: "Рулетка", emoji: "🎡" },
  DROP: { label: "Кейсы", emoji: "📦" },
  POKER: { label: "Покер", emoji: "🃏" },
  CRASH: { label: "Краш", emoji: "📈" },
  BLACKJACK: { label: "Блэкджек", emoji: "🂡" },
  SLOTS: { label: "Слоты", emoji: "🎰" },
  WHEEL: { label: "Колесо", emoji: "🎯" },
};

function readNumberHighlight(highlights: Record<string, unknown>, key: string): number | null {
  const raw = highlights[key];
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw;
  }
  return null;
}

function readStringHighlight(highlights: Record<string, unknown>, key: string): string | null {
  const raw = highlights[key];
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw.trim();
  }
  return null;
}

interface HighlightItem {
  label: string;
  value: string;
}

function buildGameHighlights(game: CasinoGameDetail): HighlightItem[] {
  const h = game.highlights ?? {};
  const items: HighlightItem[] = [];

  switch (game.code) {
    case "ROULETTE": {
      const zeroHits = readNumberHighlight(h, "zeroHits");
      const totalBetsPlaced = readNumberHighlight(h, "totalBetsPlaced");
      const wonBetsCount = readNumberHighlight(h, "wonBetsCount");
      if (zeroHits !== null) {
        items.push({ label: "Попаданий в зеро", value: formatInt(zeroHits) });
      }
      if (totalBetsPlaced !== null) {
        items.push({ label: "Всего ставок", value: formatInt(totalBetsPlaced) });
      }
      if (wonBetsCount !== null) {
        items.push({ label: "Выиграно ставок", value: formatInt(wonBetsCount) });
      }
      break;
    }
    case "DROP": {
      const favoriteCaseTitle = readStringHighlight(h, "favoriteCaseTitle");
      const examGradesWon = readNumberHighlight(h, "examGradesWon");
      const maxRewardsWon = readNumberHighlight(h, "maxRewardsWon");
      const resetsHit = readNumberHighlight(h, "resetsHit");
      if (favoriteCaseTitle !== null) {
        items.push({ label: "Любимый кейс", value: favoriteCaseTitle });
      }
      if (examGradesWon !== null) {
        items.push({ label: "Оценок за экзамен", value: formatInt(examGradesWon) });
      }
      if (maxRewardsWon !== null) {
        items.push({ label: "Макс. призов", value: formatInt(maxRewardsWon) });
      }
      if (resetsHit !== null) {
        items.push({ label: "Сбросов/откатов", value: formatInt(resetsHit) });
      }
      break;
    }
    case "POKER": {
      const handsPlayed = readNumberHighlight(h, "handsPlayed");
      const biggestPotWin = readNumberHighlight(h, "biggestPotWin");
      const biggestPotLoss = readNumberHighlight(h, "biggestPotLoss");
      const chipsDeposited = readNumberHighlight(h, "chipsDeposited");
      const chipsReturned = readNumberHighlight(h, "chipsReturned");
      const chipsProfitWithdrawn = readNumberHighlight(h, "chipsProfitWithdrawn");
      if (handsPlayed !== null) {
        items.push({ label: "Раздач сыграно", value: formatInt(handsPlayed) });
      }
      if (biggestPotWin !== null) {
        items.push({ label: "Макс. банк (+)", value: formatInt(biggestPotWin) });
      }
      if (biggestPotLoss !== null) {
        items.push({ label: "Макс. банк (-)", value: formatInt(biggestPotLoss) });
      }
      if (chipsDeposited !== null) {
        items.push({ label: "Внесено фишек", value: formatInt(chipsDeposited) });
      }
      if (chipsReturned !== null) {
        items.push({ label: "Возвращено фишек", value: formatInt(chipsReturned) });
      }
      if (chipsProfitWithdrawn !== null) {
        items.push({ label: "Выведено профита", value: formatInt(chipsProfitWithdrawn) });
      }
      break;
    }
    case "CRASH": {
      const maxMultiplier = readNumberHighlight(h, "maxMultiplier");
      const cashoutsCount = readNumberHighlight(h, "cashoutsCount");
      const crashesCount = readNumberHighlight(h, "crashesCount");
      if (maxMultiplier !== null) {
        items.push({ label: "Макс. множитель", value: `${formatDecimal(maxMultiplier, 2)}x` });
      }
      if (cashoutsCount !== null) {
        items.push({ label: "Выводов (кэшаут)", value: formatInt(cashoutsCount) });
      }
      if (crashesCount !== null) {
        items.push({ label: "Крашей", value: formatInt(crashesCount) });
      }
      break;
    }
    case "BLACKJACK": {
      const doubleDownsCount = readNumberHighlight(h, "doubleDownsCount");
      const pushesCount = readNumberHighlight(h, "pushesCount");
      if (doubleDownsCount !== null) {
        items.push({ label: "Дабл-даунов", value: formatInt(doubleDownsCount) });
      }
      if (pushesCount !== null) {
        items.push({ label: "Ничьих (пуш)", value: formatInt(pushesCount) });
      }
      break;
    }
    case "SLOTS": {
      const maxMultiplier = readNumberHighlight(h, "maxMultiplier");
      const bonusHitsCount = readNumberHighlight(h, "bonusHitsCount");
      if (maxMultiplier !== null) {
        items.push({ label: "Макс. множитель", value: `x${formatInt(maxMultiplier)}` });
      }
      if (bonusHitsCount !== null) {
        items.push({ label: "Бонусных спинов", value: formatInt(bonusHitsCount) });
      }
      break;
    }
    case "WHEEL": {
      const examGradesWon = readNumberHighlight(h, "examGradesWon");
      const bestExamGrade = readNumberHighlight(h, "bestExamGrade");
      if (examGradesWon !== null) {
        items.push({ label: "Оценок за экзамен", value: formatInt(examGradesWon) });
      }
      if (bestExamGrade !== null) {
        items.push({ label: "Лучшая оценка", value: formatInt(bestExamGrade) });
      }
      break;
    }
  }

  return items;
}

interface CurrencyBreakdownTableProps {
  byCurrency: Record<string, CurrencySummary>;
  emptyLabel?: string;
}

export const CurrencyBreakdownTable = ({
  byCurrency,
  emptyLabel = "Движений по валютам пока не зафиксировано.",
}: CurrencyBreakdownTableProps) => {
  const entries = sortCurrencyEntries(byCurrency);

  if (entries.length === 0) {
    return (
      <div className="wrapped-glass rounded-2xl px-4 py-3 text-xs text-white/70">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="wrapped-glass overflow-x-auto rounded-2xl">
      <table className="w-full min-w-[300px] border-collapse text-left text-xs sm:text-sm">
        <thead>
          <tr className="border-b border-white/15 text-[10px] uppercase tracking-wider text-white/60 sm:text-[11px]">
            <th className="px-3 py-2.5 font-semibold">Валюта</th>
            <th className="px-2.5 py-2.5 text-right font-semibold">Поставил</th>
            <th className="px-2.5 py-2.5 text-right font-semibold">Выиграл</th>
            <th className="px-2.5 py-2.5 text-right font-semibold">Проиграл</th>
            <th className="px-3 py-2.5 text-right font-semibold">Итог</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/10">
          {entries.map(([unit, summary]) => {
            const net = safeNumber(summary.net, 0);
            const netClass =
              net > 0 ? "text-emerald-300" : net < 0 ? "text-rose-300" : "text-white/85";
            return (
              <tr key={unit}>
                <td className="px-3 py-2.5 font-bold text-white">
                  {formatCurrencyUnit(unit)}
                </td>
                <td className="wrapped-tabular px-2.5 py-2.5 text-right text-white/85">
                  {formatDecimal(summary.wagered, 2)}
                </td>
                <td className="wrapped-tabular px-2.5 py-2.5 text-right text-emerald-200">
                  {formatDecimal(summary.won, 2)}
                </td>
                <td className="wrapped-tabular px-2.5 py-2.5 text-right text-rose-200">
                  {formatDecimal(summary.lost, 2)}
                </td>
                <td className={cn("wrapped-tabular px-3 py-2.5 text-right font-bold", netClass)}>
                  {formatSigned(net, 2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export interface CasinoOverviewSlideProps {
  casino: WrappedCasino;
  quote: string;
}

export const CasinoOverviewSlide = ({ casino, quote }: CasinoOverviewSlideProps) => {
  const winHighlights = sortCurrencyEntries(casino.biggestWinByCurrency);
  const lossHighlights = sortCurrencyEntries(casino.biggestLossByCurrency);

  return (
    <SlideShell
      eyebrow="Казино «Додеп»"
      icon={<Dices className="h-3.5 w-3.5" aria-hidden="true" />}
      title="Общий счёт с удачей"
      subtitle="Каждая валюта считается отдельно — CTF, ЛР, КТ и фишки не смешиваются."
      quote={quote}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <MetricPill
            label="Раундов"
            value={<AnimatedNumber value={casino.totalRounds} />}
            hint={`Побед: ${formatInt(casino.totalWins)} · Поражений: ${formatInt(casino.totalLosses)}`}
            tone="accent"
          />
          <MetricPill
            label="Винрейт"
            value={<AnimatedNumber value={casino.overallWinRatePercent} decimals={1} suffix="%" />}
            hint="Доля выигранных раундов"
          />
          <MetricPill
            label="Любимая игра"
            value={casino.favoriteGame?.title ?? "—"}
            hint={
              casino.favoriteGame
                ? `${formatInt(casino.favoriteGame.rounds)} раунд.`
                : "Нет сыгранных игр"
            }
          />
          <MetricPill
            label="Особые трофеи"
            value={
              casino.maxCrashMultiplier !== null
                ? `${formatDecimal(casino.maxCrashMultiplier, 2)}x`
                : formatInt(casino.casesOpened)
            }
            hint={
              casino.maxCrashMultiplier !== null
                ? `Кейсов: ${formatInt(casino.casesOpened)} · Оценок: ${formatInt(casino.examGradesWon)}`
                : `Кейсов открыто · Оценок: ${formatInt(casino.examGradesWon)}`
            }
          />
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-white/65">
            Сводка по валютам (без смешивания)
          </div>
          <CurrencyBreakdownTable byCurrency={casino.byCurrency} />
        </div>

        {(winHighlights.length > 0 || lossHighlights.length > 0) && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {winHighlights.length > 0 && (
              <div className="wrapped-glass rounded-2xl p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  Лучшие заносы
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {winHighlights.map(([unit, highlight]) => (
                    <span
                      key={unit}
                      className="wrapped-tabular rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-100"
                    >
                      +{formatDecimal(highlight.amount, 2)} {formatCurrencyUnit(unit)} ·{" "}
                      {highlight.gameTitle}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {lossHighlights.length > 0 && (
              <div className="wrapped-glass rounded-2xl p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                  Крупные качели вниз
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {lossHighlights.map(([unit, highlight]) => (
                    <span
                      key={unit}
                      className="wrapped-tabular rounded-full bg-rose-500/20 px-2.5 py-1 text-xs font-semibold text-rose-100"
                    >
                      -{formatDecimal(highlight.amount, 2)} {formatCurrencyUnit(unit)} ·{" "}
                      {highlight.gameTitle}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </SlideShell>
  );
};

export interface CasinoGamesSlideProps {
  casino: WrappedCasino;
}

export const CasinoGamesSlide = ({ casino }: CasinoGamesSlideProps) => {
  const games = casino.gamesBreakdown ?? [];
  const tabRefs = useRef<Partial<Record<CasinoGameCode, HTMLButtonElement | null>>>({});
  const [selectedCode, setSelectedCode] = useState<CasinoGameCode | null>(
    games[0]?.code ?? null,
  );

  useEffect(() => {
    if (games.length === 0) {
      setSelectedCode(null);
      return;
    }
    if (!selectedCode || !games.some((g) => g.code === selectedCode)) {
      setSelectedCode(games[0].code);
    }
  }, [games, selectedCode]);

  const activeGame = games.find((g) => g.code === selectedCode) ?? games[0] ?? null;

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (games.length === 0 || !activeGame) {
      return;
    }
    const currentIndex = games.findIndex((g) => g.code === activeGame.code);
    if (currentIndex === -1) {
      return;
    }

    let nextIndex = -1;
    switch (event.key) {
      case "ArrowRight":
        nextIndex = (currentIndex + 1) % games.length;
        break;
      case "ArrowLeft":
        nextIndex = (currentIndex - 1 + games.length) % games.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = games.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    event.stopPropagation();
    const nextGame = games[nextIndex];
    setSelectedCode(nextGame.code);
    tabRefs.current[nextGame.code]?.focus();
  };

  return (
    <SlideShell
      eyebrow="Разбор по играм"
      icon={<Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />}
      title="Где именно крутилась удача"
      subtitle="Переключай вкладки игр, чтобы посмотреть статистику, валютный баланс и хайлайты."
    >
      {!activeGame ? (
        <div className="wrapped-glass rounded-2xl p-5 text-sm text-white/80">
          В этом периоде сыгранных игр пока нет.
        </div>
      ) : (
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="Игры казино Додеп"
            onKeyDown={handleTabKeyDown}
            className="wrapped-tabs-scroll flex gap-2 overflow-x-auto pb-1"
          >
            {games.map((game) => {
              const meta = GAME_META[game.code];
              const label = game.title || meta?.label || game.code;
              const isSelected = game.code === activeGame.code;
              return (
                <button
                  key={game.code}
                  ref={(el) => {
                    tabRefs.current[game.code] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  id={`casino-tab-${game.code}`}
                  aria-controls={`casino-panel-${game.code}`}
                  onClick={() => setSelectedCode(game.code)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:text-sm",
                    isSelected
                      ? "border-amber-200/80 bg-amber-300/25 text-white shadow-sm"
                      : "border-white/15 bg-white/10 text-white/75 hover:bg-white/15 hover:text-white",
                  )}
                >
                  <span aria-hidden="true">{meta?.emoji ?? "🎲"}</span>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id={`casino-panel-${activeGame.code}`}
            aria-labelledby={`casino-tab-${activeGame.code}`}
            className="wrapped-glass-strong space-y-4 rounded-2xl p-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-lg font-extrabold text-white sm:text-xl">
                <span aria-hidden="true" className="mr-2">
                  {GAME_META[activeGame.code]?.emoji ?? "🎲"}
                </span>
                {activeGame.title || GAME_META[activeGame.code]?.label || activeGame.code}
              </h3>
              <span className="wrapped-tabular rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85">
                Винрейт {formatPercent(activeGame.winRatePercent)}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <MetricPill label="Раундов" value={formatInt(activeGame.roundsCount)} />
              <MetricPill
                label="Побед"
                value={formatInt(activeGame.winsCount)}
                tone="positive"
              />
              <MetricPill
                label="Поражений"
                value={formatInt(activeGame.lossesCount)}
                tone="negative"
              />
              <MetricPill label="Ничьих" value={formatInt(activeGame.pushesCount)} />
            </div>

            <CurrencyBreakdownTable
              byCurrency={activeGame.byCurrency}
              emptyLabel="По этой игре валютные движения не зафиксированы."
            />

            {(() => {
              const highlights = buildGameHighlights(activeGame);
              if (highlights.length === 0) {
                return null;
              }
              return (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {highlights.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5"
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-white/60">
                        {item.label}
                      </div>
                      <div className="wrapped-tabular mt-1 break-words text-sm font-bold text-white sm:text-base">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            {activeGame.quote && activeGame.quote.trim().length > 0 && (
              <blockquote className="rounded-xl border border-amber-200/20 bg-amber-300/10 px-3.5 py-2.5 text-xs italic leading-relaxed text-amber-100 sm:text-sm">
                «{activeGame.quote.trim()}»
              </blockquote>
            )}
          </div>
        </div>
      )}
    </SlideShell>
  );
};

export interface CasinoMonkSlideProps {
  quote: string;
}

export const CasinoMonkSlide = ({ quote }: CasinoMonkSlideProps) => (
  <SlideShell
    eyebrow="Казино «Додеп»"
    icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
    title="Монах ведомости"
    subtitle="Ни одного раунда за весь период. Твои баллы прошли семестр в полном спокойствии."
    quote={quote || "Железная выдержка: ни одного спина — только чистый скилл."}
  >
    <div className="wrapped-glass-strong flex flex-col items-center gap-4 rounded-3xl p-6 text-center sm:p-8">
      <div className="text-6xl leading-none" aria-hidden="true">
        🧘
      </div>
      <div className="space-y-1.5">
        <div className="wrapped-tabular text-4xl font-extrabold text-white sm:text-5xl">0</div>
        <div className="text-sm font-medium text-white/80">
          сыгранных раундов в «Додепе»
        </div>
      </div>
      <p className="max-w-md text-xs leading-relaxed text-white/75 sm:text-sm">
        Пока кто-то ловил зеро и множители в краше, ты уверенно держал курс только на CTF,
        лабы и тесты.
      </p>
    </div>
  </SlideShell>
);
