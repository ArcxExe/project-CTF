import type { Round } from "./api";

// The API may settle a natural immediately. Never publish its scores or result
// until the initial four cards and the hole-card flip have been presented.
export interface Frame {
  round: Round;
  playerCounts: number[];
  dealerCount: number;
  faceDown: boolean;
  wait: number;
}

export function dealSequence(previous: Round | null, round: Round, reduced: boolean): Frame[] {
  const frames: Frame[] = [];
  const counts = round.hands.map(h => h.cards.length);
  function add(playerCounts: number[], dealerCount: number, faceDown: boolean, wait: number) {
    frames.push({ round, playerCounts, dealerCount, faceDown, wait });
  }

  if (!previous) {
    if (!reduced) {
      add([1], 0, false, 175);
      add([1], 1, false, 175);
      add([2], 1, false, 175);
    }
    add(counts, 2, true, round.delta === null ? (reduced ? 0 : 310) : 650);
  } else if (round.hands.length > previous.hands.length) {
    if (!reduced) add([2, 1], 2, true, 250);
    add(counts, 2, true, reduced ? 0 : 340);
  } else if (round.hands.some((h, i) => h.cards.length > previous.hands[i].cards.length)) {
    add(counts, 2, true, reduced ? 0 : 340);
  }

  if (round.delta !== null && !reduced) {
    add(counts, 2, false, 485);
    for (let count = 3; count <= round.dealer.length; count++) add(counts, count, false, 370);
  }
  return frames.filter(f => f.wait > 0);
}
