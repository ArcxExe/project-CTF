import type { LotterySpin } from "@/shared/types/lottery";
import { Badge } from "@/shared/ui/Badge/Badge";
import { classifySpinOutcome } from "../lib/casinoAudio";

export function SpinOutcomeBadge({ spin }: { spin: LotterySpin }) {
  const lost = classifySpinOutcome(spin) === "lose";
  return <Badge tone={lost ? "danger" : "success"}>{lost ? "Проигрыш" : "Победа"}</Badge>;
}
