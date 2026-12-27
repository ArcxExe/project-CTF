import { RotateCcw } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import {
  isWhatIfModified,
  type WhatIfContext,
  type WhatIfInput,
  type WhatIfResult,
} from "./whatIfCalculator";

export interface WhatIfCalculatorProps {
  input: WhatIfInput;
  initialInput: WhatIfInput;
  context: WhatIfContext;
  result: WhatIfResult;
  actualCtfScore: number;
  onChange: (next: WhatIfInput) => void;
  onReset: () => void;
}

function formatNum(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "");
}

function clampValue(raw: string, min: number, max: number): number {
  const normalized = Number(raw.replace(",", "."));
  if (!Number.isFinite(normalized)) return min;
  return Math.max(min, Math.min(max, normalized));
}

export const WhatIfCalculator = ({
  input,
  initialInput,
  context,
  result,
  actualCtfScore,
  onChange,
  onReset,
}: WhatIfCalculatorProps) => {
  const modified = isWhatIfModified(input, initialInput);
  const ktStep = context.ktMax <= 50 ? 0.5 : 1;

  const missingConditions: string[] = [];
  if (result.missingHonorsLabs) {
    missingConditions.push("ЛР ≥ 60%");
  }
  if (result.missingHonorsKt) {
    missingConditions.push("КТ ≥ 60%");
  }

  const rows = [
    {
      key: "lab",
      label: "Лабораторные (ЛР)",
      value: input.labScore,
      max: context.labMax,
      step: 1,
      percent: result.lPercent,
      contribution: Math.round((0.5 * result.lPercent + Number.EPSILON) * 100) / 100,
      weightLabel: "50%",
      update: (nextVal: number) => onChange({ ...input, labScore: nextVal }),
    },
    {
      key: "kt",
      label: "Контрольные точки (КТ)",
      value: input.ktScore,
      max: context.ktMax,
      step: ktStep,
      percent: result.kPercent,
      contribution: Math.round((0.25 * result.kPercent + Number.EPSILON) * 100) / 100,
      weightLabel: "25%",
      update: (nextVal: number) => onChange({ ...input, ktScore: nextVal }),
    },
    {
      key: "ctf",
      label: "CTF",
      value: input.ctfScore,
      max: context.ctfNorm,
      step: 1,
      percent: result.cPercent,
      contribution: Math.round((0.25 * result.cPercent + Number.EPSILON) * 100) / 100,
      weightLabel: "25%",
      update: (nextVal: number) => onChange({ ...input, ctfScore: nextVal }),
    },
  ];

  return (
    <div className="space-y-4 rounded-sm border border-border bg-muted/60 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="m-0 text-sm font-semibold text-foreground">
            Калькулятор «Что если?»
          </p>
          <p className="m-0 text-xs text-muted-foreground">
            Изменения не сохраняются и не влияют на реальные баллы в ведомости.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!modified}
          onClick={onReset}
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Сбросить</span>
        </Button>
      </div>

      <div className="space-y-3">
        {rows.map((row) => (
          <div
            key={row.key}
            className="space-y-1.5 rounded-sm border border-border bg-surface px-3 py-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">
                {row.label}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  (вес {row.weightLabel})
                </span>
              </span>
              <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                <span>
                  {formatNum(row.percent)}% · +{formatNum(row.contribution)} к S
                </span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    max={row.max}
                    step={row.step}
                    value={row.value}
                    aria-label={`${row.label} (значение)`}
                    onChange={(e) => row.update(clampValue(e.target.value, 0, row.max))}
                    className="h-7 w-16 rounded-sm border border-border bg-background px-1.5 text-right text-xs font-semibold text-foreground tabular-nums focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <span>/ {formatNum(row.max)}</span>
                </div>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={row.max}
              step={row.step}
              value={row.value}
              aria-label={row.label}
              onChange={(e) => row.update(clampValue(e.target.value, 0, row.max))}
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-muted accent-primary"
            />

            {row.key === "ctf" && actualCtfScore > context.ctfNorm && (
              <p className="m-0 text-[11px] text-muted-foreground tabular-nums">
                У вас уже {formatNum(actualCtfScore)} б. при норме {formatNum(context.ctfNorm)} — вклад CTF уже максимальный (100%).
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-2 border-t border-border pt-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
          <input
            type="checkbox"
            checked={input.isEligible}
            onChange={(e) => onChange({ ...input, isEligible: e.target.checked })}
            className="h-4 w-4 rounded-sm border-border accent-primary"
          />
          <span>Все 8 ЛР зачтены</span>
        </label>

        {!input.isEligible && (
          <p className="m-0 text-xs text-warning">
            Без зачёта всех 8 обязательных ЛР — недопуск (накопительная оценка не выставляется).
          </p>
        )}

        {missingConditions.length > 0 && input.isEligible && (
          <p className="m-0 text-xs text-warning">
            Не выполнено условие для «5»: нужно {missingConditions.join(" и ")}.
          </p>
        )}

        {context.examScore !== null && (
          <p className="m-0 text-xs text-muted-foreground tabular-nums">
            С учётом экзамена (оценка {context.examScore}): итог {result.finalGrade}.
          </p>
        )}
      </div>
    </div>
  );
};
