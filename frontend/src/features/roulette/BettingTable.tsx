import type { BetRequest, BetType } from "./api";
import { pocketColor } from "./wheelOrder";

const OUTSIDE: { type: BetType; label: string }[] = [
  { type: "LOW", label: "1–18" },
  { type: "EVEN", label: "Чёт" },
  { type: "RED", label: "Красное" },
  { type: "BLACK", label: "Чёрное" },
  { type: "ODD", label: "Нечёт" },
  { type: "HIGH", label: "19–36" },
];

function cellNumber(col: number, row: number) {
  return 3 - row + col * 3;
}

export function BettingTable({
  pending,
  onToggle,
  disabled,
}: {
  pending: BetRequest[];
  onToggle: (bet: { type: BetType; pocket?: string | null }) => void;
  disabled?: boolean;
}) {
  function key(b: BetRequest) {
    return `${b.type}:${b.pocket ?? ""}`;
  }
  const selected = new Set(pending.map(key));

  function add(type: BetType, pocket?: string) {
    if (disabled) return;
    onToggle({ type, pocket: pocket ?? null });
  }

  return (
    <div className="rl-felt">
      <p className="mb-3 text-center text-xs rl-felt__hint">
        Нажмите на поле — поставить фишку. Повторное нажатие снимает выбор
      </p>
      <div className="rl-table-scroll">
        <div className="rl-board">
          <div className="rl-zeros">
            {(["0", "00"] as const).map(z => (
              <button
                type="button"
                key={z}
                className={`rl-cell green ${selected.has(key({ type: "STRAIGHT", pocket: z, stake: 0 })) ? "selected" : ""}`}
                disabled={disabled}
                onClick={() => add("STRAIGHT", z)}
              >
                {z}
              </button>
            ))}
          </div>
          <div className="rl-layout">
            <div className="rl-grid">
              {[0, 1, 2].flatMap(row =>
                Array.from({ length: 12 }, (_, col) => {
                  const n = String(cellNumber(col, row));
                  const cls = pocketColor(n);
                  return (
                    <button
                      type="button"
                      key={n}
                      className={`rl-cell ${cls} ${selected.has(key({ type: "STRAIGHT", pocket: n, stake: 0 })) ? "selected" : ""}`}
                      disabled={disabled}
                      onClick={() => add("STRAIGHT", n)}
                    >
                      {n}
                    </button>
                  );
                }),
              )}
            </div>
            <div className="rl-columns">
              {(["COLUMN_1", "COLUMN_2", "COLUMN_3"] as const).map(type => (
                <button
                  type="button"
                  key={type}
                  className={`rl-cell outside ${selected.has(key({ type, pocket: null, stake: 0 })) ? "selected" : ""}`}
                  disabled={disabled}
                  onClick={() => add(type)}
                >
                  2:1
                </button>
              ))}
            </div>
            <div className="rl-dozens">
              {([["DOZEN_1", "1-я 12"], ["DOZEN_2", "2-я 12"], ["DOZEN_3", "3-я 12"]] as const).map(([type, label]) => (
                <button
                  type="button"
                  key={type}
                  className={`rl-cell outside ${selected.has(key({ type, pocket: null, stake: 0 })) ? "selected" : ""}`}
                  disabled={disabled}
                  onClick={() => add(type)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="rl-outside-row">
              {OUTSIDE.map(({ type, label }) => (
                <button
                  type="button"
                  key={type}
                  className={`rl-cell outside ${selected.has(key({ type, pocket: null, stake: 0 })) ? "selected" : ""}`}
                  disabled={disabled}
                  onClick={() => add(type)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
