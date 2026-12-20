import type { Limit, Source, State } from "./api";
import { STAKE_SOURCE_LABELS } from "@/shared/types/lottery";

export function stakeChoices(state: State) {
  const { balances, limits } = state;
  const options: { source: Source; slot: number | null; current: number; max?: number; label: string; limit: Limit; step: number }[] = [
    { source: "CTF", slot: null, current: balances.ctf, label: `${STAKE_SOURCE_LABELS.CTF} · ${balances.ctf} балл.`, limit: limits.CTF, step: 2 },
    ...balances.labs.map(l => ({
      ...l, source: "LAB" as const, label: `ЛР ${l.slot} · ${l.current} балл.`, limit: limits.LAB, step: 1,
    })),
    ...balances.kts.filter(k => k.max > 0).map(k => ({
      ...k, source: "KT" as const, max: Math.min(k.max, 100), label: `КТ ${k.slot} · ${k.current} балл.`, limit: limits.KT, step: 1,
    })),
  ];
  return options.filter(o => o.limit.enabled);
}