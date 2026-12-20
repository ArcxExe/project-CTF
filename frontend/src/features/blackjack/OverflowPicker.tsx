import { useState } from "react";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";
import type { State } from "./api";
import { sourceLabel } from "./History";

type Overflow = NonNullable<State["overflow"]>;
interface Props {
  ctfCarry?: number;
  overflow: Overflow;
  balances: State["balances"];
  busy: boolean;
  error: string;
  onTransfer: (target: Overflow["targets"][number]) => void;
}

const format = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });

export function OverflowPicker({ overflow, balances, busy, error, onTransfer, ctfCarry }: Props) {
  const [open, setOpen] = useState(true);
  const { remaining, targets, source } = overflow;
  const ctf = targets.find(t => t.source === "CTF");
  const showLabs = ctf ? source === "KT" : source === "LAB";
  const category = showLabs ? "LAB" : "KT";
  const slots = showLabs ? balances.labs : balances.kts;

  return <>
    <h2 className="font-semibold">Ожидает выбора · {sourceLabel(overflow)}</h2>
    <p className="text-sm text-muted-foreground">Осталось распределить {format(remaining)} б.</p>
    <Button type="button" fullWidth disabled={busy} onClick={() => setOpen(true)}>Выбрать цель</Button>
    <Modal open={open} title={`Выберите цель · Выигрыш с ${sourceLabel(overflow)}`}
      onClose={() => { if (!busy) setOpen(false); }}>
      <div className="space-y-4">
        <div role="status" className="rounded-sm border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          Осталось распределить <strong className="text-primary">{format(remaining)} б.</strong>
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <p className="text-sm text-muted-foreground">
          {ctf
            ? "Исходная категория заполнена. Выберите другую работу или перенесите остаток в CTF."
            : `Выберите ${showLabs ? "лабораторную работу" : "контрольную точку"} для начисления баллов. Если достигнете максимума, остаток можно будет распределить дальше.`}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {slots.map(slot => {
            const target = targets.find(t => t.source === category && t.slot === slot.slot);
            const max = showLabs ? slot.max : Math.min(100, slot.max);
            const left = target ? remaining - target.amount : 0;
            return (
              <Button key={category + slot.slot} type="button" variant="secondary"
                className="h-auto flex-col items-start gap-1 py-2.5 text-left"
                disabled={busy || !target} onClick={() => target && onTransfer(target)}>
                <span className="flex w-full items-center justify-between text-sm font-semibold">
                  <span>{slot.label}</span>
                  <span>{format(slot.current)} / {format(max)}</span>
                </span>
                <span className="text-xs text-muted-foreground">
                  {target
                    ? `Станет: ${format(slot.current + target.amount)} / ${format(max)}${left > 0 ? ` (остаток ${format(left)})` : ""}`
                    : max <= 0 ? "Не настроена" : "Уже максимум"}
                </span>
              </Button>
            );
          })}
        </div>
        {ctf && <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{ctfCarry == null
            ? "В CTF остаток округляется до целого, минимум 1 балл."
            : `В CTF начисляются целые баллы. Накоплено ${format(ctfCarry)} б. После переноса останется ${format(ctfCarry + remaining - ctf.amount)} б. до следующего переноса.`}</p>
          <Button type="button" fullWidth disabled={busy} onClick={() => onTransfer(ctf)}
            className="h-auto flex-col items-start gap-1 py-2.5 text-left">
            <span className="flex w-full justify-between gap-2 font-semibold">
              <span>{ctf.amount ? `Зачислить остаток в CTF (+${format(ctf.amount)} б.)` : "Сохранить дробную часть для CTF"}</span>
              <span>{format(balances.ctf)} б.</span>
            </span>
            <span className="text-xs opacity-90">Станет: {format(balances.ctf + ctf.amount)} б.</span>
          </Button>
        </div>}
      </div>
    </Modal>
  </>;
}
