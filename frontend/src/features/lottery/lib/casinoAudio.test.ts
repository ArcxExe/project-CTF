import { beforeEach, describe, expect, it } from "vitest";
import {
  classifySpinOutcome,
  getSoundMuted,
  playLoseSound,
  playWheelTick,
  playWinFanfare,
  setSoundMuted,
  startWheelTickSequence,
} from "./casinoAudio";

describe("casinoAudio", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("classifies all reward types into jackpot, win, or lose", () => {
    expect(classifySpinOutcome({ rewardType: "EXAM_GRADE", rewardValue: 5 })).toBe("jackpot");
    expect(classifySpinOutcome({ rewardType: "EXAM_GRADE", rewardValue: 4 })).toBe("win");
    expect(classifySpinOutcome({ rewardType: "EXAM_GRADE", rewardValue: 3 })).toBe("lose");
    expect(classifySpinOutcome({ rewardType: "EXAM_GRADE", rewardValue: 2 })).toBe("lose");

    expect(classifySpinOutcome({ rewardType: "ADD_CTF", rewardValue: 5 })).toBe("win");
    expect(classifySpinOutcome({ rewardType: "ADD_LAB", rewardValue: 3 })).toBe("win");
    expect(classifySpinOutcome({ rewardType: "ADD_KT", rewardValue: 3 })).toBe("win");

    expect(classifySpinOutcome({ rewardType: "SUB_CTF", rewardValue: 3 })).toBe("lose");
    expect(classifySpinOutcome({ rewardType: "SUB_LAB", rewardValue: 2 })).toBe("lose");
    expect(classifySpinOutcome({ rewardType: "SUB_KT", rewardValue: 2 })).toBe("lose");
  });

  it("persists mute preference and safely no-ops without AudioContext in jsdom", () => {
    expect(getSoundMuted()).toBe(false);
    setSoundMuted(true);
    expect(getSoundMuted()).toBe(true);
    setSoundMuted(false);

    expect(() => playWheelTick()).not.toThrow();
    expect(() => playWheelTick(0.2)).not.toThrow();
    expect(() => playWheelTick(1)).not.toThrow();
    setSoundMuted(true);
    expect(() => playWheelTick(0.8)).not.toThrow();
    setSoundMuted(false);
    expect(() => playWinFanfare(false)).not.toThrow();
    expect(() => playWinFanfare(true)).not.toThrow();
    expect(() => playLoseSound()).not.toThrow();

    const cancel = startWheelTickSequence(200);
    expect(() => cancel()).not.toThrow();
  });
});
