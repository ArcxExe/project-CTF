import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  promoCodesApi,
  type PromoCodeClaim,
  type StudentPromoState,
} from "@/shared/api/services/promoCodes";
import { formatDateTime } from "@/shared/lib/formatDuration";
import type { StudentLotteryBalances } from "@/shared/types/lottery";
import { ParticipantPromoCodesView } from "./ParticipantPromoCodesView";

vi.mock("@/shared/api/services/promoCodes", () => ({
  promoCodesApi: {
    getMyState: vi.fn(),
    redeem: vi.fn(),
    applyTarget: vi.fn(),
  },
}));

const makeBalances = (
  overrides: Partial<StudentLotteryBalances> = {},
): StudentLotteryBalances => ({
  ctf: 100,
  labs: [
    { slot: 1, label: "ЛР 1", current: 5, max: 5, accepted: true },
    { slot: 2, label: "ЛР 2", current: 3, max: 5, accepted: false },
    { slot: 3, label: "ЛР 3", current: 0, max: 5, accepted: false },
  ],
  kts: [
    { slot: 1, label: "КТ 1", current: 10, max: 10, selectableForAdd: true },
    { slot: 2, label: "КТ 2", current: 6, max: 10, selectableForAdd: true },
  ],
  examScore: 4,
  ...overrides,
});

const makeClaim = (overrides: Partial<PromoCodeClaim> = {}): PromoCodeClaim => ({
  id: "claim-1",
  promoCodeId: "promo-1",
  code: "SPRING2026",
  modifierType: "ADD_LAB",
  value: 3,
  studentId: "student-1",
  studentName: "Иванов Иван",
  groupName: "ИКБО-01-23",
  claimedAt: "2026-12-25T10:00:00.000Z",
  appliedAt: "2026-12-25T10:02:00.000Z",
  status: "APPLIED",
  remainingValue: 0,
  appliedDelta: 3,
  previousValue: null,
  newValue: null,
  allocations: [
    { source: "LAB", slot: 2, delta: 2, previousValue: 3, newValue: 5 },
    { source: "LAB", slot: 3, delta: 1, previousValue: 0, newValue: 1 },
  ],
  ...overrides,
});

const makeState = (
  overrides: Partial<StudentPromoState> = {},
): StudentPromoState => ({
  balances: makeBalances(),
  pendingClaims: [],
  history: [],
  ...overrides,
});

describe("ParticipantPromoCodesView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useToastStore.setState({ items: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    useToastStore.setState({ items: [] });
  });

  it("loads getMyState on mount and renders personal promo history with code, effect, timestamp, status, and outcome", async () => {
    const appliedLabClaim = makeClaim({
      id: "c-lab",
      code: "LABBOOST",
      modifierType: "ADD_LAB",
      value: 3,
      claimedAt: "2026-12-25T10:00:00.000Z",
      status: "APPLIED",
      allocations: [
        { source: "LAB", slot: 2, delta: 2, previousValue: 3, newValue: 5 },
        { source: "LAB", slot: 3, delta: 1, previousValue: 0, newValue: 1 },
      ],
    });
    const appliedExamClaim = makeClaim({
      id: "c-exam",
      code: "EXAMFIVE",
      modifierType: "EXAM_GRADE",
      value: 5,
      claimedAt: "2026-12-24T08:30:00.000Z",
      status: "APPLIED",
      previousValue: 4,
      newValue: 5,
      appliedDelta: 1,
      allocations: [],
    });
    const pendingClaim = makeClaim({
      id: "c-pending",
      code: "WAITLAB",
      modifierType: "ADD_LAB",
      value: 2,
      claimedAt: "2026-12-25T11:15:00.000Z",
      appliedAt: null,
      status: "PENDING_TARGET",
      remainingValue: 2,
      appliedDelta: 0,
      allocations: [],
    });

    vi.mocked(promoCodesApi.getMyState).mockResolvedValue(
      makeState({
        pendingClaims: [pendingClaim],
        history: [pendingClaim, appliedLabClaim, appliedExamClaim],
      }),
    );

    render(<ParticipantPromoCodesView />);

    await waitFor(() => {
      expect(promoCodesApi.getMyState).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByText("Мои промокоды")).toBeInTheDocument();
    const table = within(screen.getByRole("table"));

    const labRow = table.getByText("LABBOOST").closest("tr")!;
    expect(within(labRow).getByText("+3 ЛР")).toBeInTheDocument();
    expect(within(labRow).getByText(formatDateTime(appliedLabClaim.claimedAt))).toBeInTheDocument();
    expect(within(labRow).getByText("Применён")).toBeInTheDocument();
    expect(within(labRow).getByText("ЛР 2: +2, ЛР 3: +1")).toBeInTheDocument();

    const examRow = table.getByText("EXAMFIVE").closest("tr")!;
    expect(within(examRow).getByText("Экзамен: 5")).toBeInTheDocument();
    expect(within(examRow).getByText(formatDateTime(appliedExamClaim.claimedAt))).toBeInTheDocument();
    expect(within(examRow).getByText("Применён")).toBeInTheDocument();
    expect(within(examRow).getByText("Экзамен: 4 → 5")).toBeInTheDocument();

    const pendingRow = table.getByText("WAITLAB").closest("tr")!;
    expect(within(pendingRow).getByText("Ожидает распределения")).toBeInTheDocument();
    expect(within(pendingRow).getByText("Осталось распределить: 2 б.")).toBeInTheDocument();
  });

  it("opens distribution modal on ADD_LAB redeem, keeps it open while PENDING_TARGET with badges, and closes when APPLIED", async () => {
    const user = userEvent.setup();
    vi.mocked(promoCodesApi.getMyState).mockResolvedValue(makeState());

    const pendingClaim = makeClaim({
      id: "claim-add-lab",
      code: "ADDLAB3",
      modifierType: "ADD_LAB",
      value: 3,
      appliedAt: null,
      status: "PENDING_TARGET",
      remainingValue: 3,
      appliedDelta: 0,
      allocations: [],
    });

    const partialClaim = makeClaim({
      ...pendingClaim,
      remainingValue: 1,
      appliedDelta: 2,
      allocations: [{ source: "LAB", slot: 2, delta: 2, previousValue: 3, newValue: 5 }],
    });

    const finalClaim = makeClaim({
      ...pendingClaim,
      appliedAt: "2026-12-25T10:05:00.000Z",
      status: "APPLIED",
      remainingValue: 0,
      appliedDelta: 3,
      allocations: [
        { source: "LAB", slot: 2, delta: 2, previousValue: 3, newValue: 5 },
        { source: "LAB", slot: 3, delta: 1, previousValue: 0, newValue: 1 },
      ],
    });

    vi.mocked(promoCodesApi.redeem).mockResolvedValue({
      accepted: true,
      message: "Промокод активирован — распределите баллы",
      bonusPoints: 0,
      bonusAttempts: 0,
      claim: pendingClaim,
      balances: makeBalances(),
    });

    const afterFirstApplyBalances = makeBalances({
      labs: [
        { slot: 1, label: "ЛР 1", current: 5, max: 5, accepted: true },
        { slot: 2, label: "ЛР 2", current: 5, max: 5, accepted: false },
        { slot: 3, label: "ЛР 3", current: 0, max: 5, accepted: false },
      ],
    });

    const afterSecondApplyBalances = makeBalances({
      labs: [
        { slot: 1, label: "ЛР 1", current: 5, max: 5, accepted: true },
        { slot: 2, label: "ЛР 2", current: 5, max: 5, accepted: false },
        { slot: 3, label: "ЛР 3", current: 1, max: 5, accepted: false },
      ],
    });

    vi.mocked(promoCodesApi.applyTarget)
      .mockResolvedValueOnce({
        claim: partialClaim,
        balances: afterFirstApplyBalances,
      })
      .mockResolvedValueOnce({
        claim: finalClaim,
        balances: afterSecondApplyBalances,
      });

    render(<ParticipantPromoCodesView />);
    await screen.findByText("Мои промокоды");

    const input = screen.getByPlaceholderText("SPRING-CTF-2026");
    await user.type(input, "addlab3");
    await user.click(screen.getByRole("button", { name: "Активировать" }));

    await waitFor(() => {
      expect(promoCodesApi.redeem).toHaveBeenCalledWith("ADDLAB3");
    });

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("3 б.")).toBeInTheDocument();
    expect(within(dialog).getByText("Станет: 5 / 5 (остаток 1)")).toBeInTheDocument();

    // First click on ЛР 2 -> stays PENDING_TARGET
    await user.click(within(dialog).getByRole("button", { name: /ЛР 2/ }));

    await waitFor(() => {
      expect(promoCodesApi.applyTarget).toHaveBeenNthCalledWith(1, "claim-add-lab", 2, "LAB");
    });

    // Modal stays open with updated remaining value and allocation badge
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(within(dialog).getByText("1 б.")).toBeInTheDocument();
    expect(within(dialog).getByText("ЛР 2: +2")).toBeInTheDocument();
    expect(within(dialog).getByText("Станет: 1 / 5")).toBeInTheDocument();

    // Second click on ЛР 3 -> becomes APPLIED, closes modal and updates history
    await user.click(within(dialog).getByRole("button", { name: /ЛР 3/ }));

    await waitFor(() => {
      expect(promoCodesApi.applyTarget).toHaveBeenNthCalledWith(2, "claim-add-lab", 3, "LAB");
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const historyRow = within(screen.getByRole("table")).getByText("ADDLAB3").closest("tr")!;
    expect(within(historyRow).getByText("Применён")).toBeInTheDocument();
    expect(within(historyRow).getByText("ЛР 2: +2, ЛР 3: +1")).toBeInTheDocument();
  });

  it("unlocks cross-category KT and CTF transfer immediately when all labs are at max on ADD_LAB", async () => {
    const user = userEvent.setup();
    const fullLabBalances = makeBalances({
      ctf: 50,
      labs: [
        { slot: 1, label: "ЛР 1", current: 5, max: 5, accepted: true },
        { slot: 2, label: "ЛР 2", current: 5, max: 5, accepted: true },
      ],
      kts: [
        { slot: 1, label: "КТ 1", current: 10, max: 10, selectableForAdd: true },
        { slot: 2, label: "КТ 2", current: 6, max: 10, selectableForAdd: true },
      ],
    });

    const pendingClaim = makeClaim({
      id: "claim-overflow",
      code: "OVERFLOW",
      modifierType: "ADD_LAB",
      value: 3,
      appliedAt: null,
      status: "PENDING_TARGET",
      remainingValue: 3,
      appliedDelta: 0,
      allocations: [],
    });

    const appliedCtfClaim = makeClaim({
      ...pendingClaim,
      status: "APPLIED",
      remainingValue: 0,
      appliedDelta: 3,
      appliedAt: "2026-12-25T10:05:00.000Z",
      allocations: [{ source: "CTF", slot: null, delta: 3, previousValue: 50, newValue: 53 }],
    });

    vi.mocked(promoCodesApi.getMyState).mockResolvedValue(
      makeState({
        balances: fullLabBalances,
        pendingClaims: [pendingClaim],
        history: [pendingClaim],
      }),
    );

    vi.mocked(promoCodesApi.applyTarget).mockResolvedValue({
      claim: appliedCtfClaim,
      balances: { ...fullLabBalances, ctf: 53 },
    });

    render(<ParticipantPromoCodesView />);

    await user.click(await screen.findByRole("button", { name: "Распределить баллы" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Контрольные точки (КТ)")).toBeInTheDocument();
    expect(within(dialog).getByText("Баллы CTF")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: /Зачислить остаток в CTF/ }));

    await waitFor(() => {
      expect(promoCodesApi.applyTarget).toHaveBeenCalledWith("claim-overflow", null, "CTF");
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const historyRow = within(screen.getByRole("table")).getByText("OVERFLOW").closest("tr")!;
    expect(within(historyRow).getByText("CTF: +3")).toBeInTheDocument();
  });

  it("shows reminder card with button to reopen distribution modal when existing pendingClaims are loaded", async () => {
    const user = userEvent.setup();
    const pendingClaim = makeClaim({
      id: "claim-existing",
      code: "RESUME2",
      modifierType: "ADD_KT",
      value: 2,
      appliedAt: null,
      status: "PENDING_TARGET",
      remainingValue: 2,
      appliedDelta: 0,
      allocations: [],
    });

    vi.mocked(promoCodesApi.getMyState).mockResolvedValue(
      makeState({
        pendingClaims: [pendingClaim],
        history: [pendingClaim],
      }),
    );

    render(<ParticipantPromoCodesView />);

    const distributeBtn = await screen.findByRole("button", { name: "Распределить баллы" });
    const reminderCard = distributeBtn.closest("section")!;
    expect(within(reminderCard).getByText(/RESUME2/)).toBeInTheDocument();

    await user.click(distributeBtn);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("2 б.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /КТ 2/ })).toBeInTheDocument();
  });

  it("shows toast, does not open modal, and refreshes history when redeeming EXAM_GRADE or SUB_LAB", async () => {
    const user = userEvent.setup();
    const examClaim = makeClaim({
      id: "claim-exam",
      code: "EXAM5",
      modifierType: "EXAM_GRADE",
      value: 5,
      status: "APPLIED",
      previousValue: 4,
      newValue: 5,
      appliedDelta: 1,
      allocations: [],
    });
    const subLabClaim = makeClaim({
      id: "claim-sublab",
      code: "PENALTY2",
      modifierType: "SUB_LAB",
      value: 2,
      status: "APPLIED",
      appliedDelta: -2,
      allocations: [{ source: "LAB", slot: 2, delta: -2, previousValue: 3, newValue: 1 }],
    });

    vi.mocked(promoCodesApi.getMyState)
      .mockResolvedValueOnce(makeState({ history: [] }))
      .mockResolvedValueOnce(makeState({ history: [examClaim] }))
      .mockResolvedValueOnce(makeState({ history: [subLabClaim, examClaim] }));

    vi.mocked(promoCodesApi.redeem)
      .mockResolvedValueOnce({
        accepted: true,
        message: "Оценка за экзамен обновлена: 5",
        bonusPoints: 0,
        bonusAttempts: 0,
        claim: examClaim,
        balances: makeBalances({ examScore: 5 }),
      })
      .mockResolvedValueOnce({
        accepted: true,
        message: "Списано 2 б. с ЛР",
        bonusPoints: 0,
        bonusAttempts: 0,
        claim: subLabClaim,
        balances: makeBalances(),
      });

    render(<ParticipantPromoCodesView />);
    await screen.findByText("Мои промокоды");

    const input = screen.getByPlaceholderText("SPRING-CTF-2026");

    await user.type(input, "EXAM5");
    await user.click(screen.getByRole("button", { name: "Активировать" }));

    await waitFor(() => {
      expect(promoCodesApi.redeem).toHaveBeenCalledWith("EXAM5");
      expect(promoCodesApi.getMyState).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(useToastStore.getState().items.map((t) => t.title)).toContain(
      "Оценка за экзамен обновлена: 5",
    );

    await user.type(input, "PENALTY2");
    await user.click(screen.getByRole("button", { name: "Активировать" }));

    await waitFor(() => {
      expect(promoCodesApi.redeem).toHaveBeenCalledWith("PENALTY2");
      expect(promoCodesApi.getMyState).toHaveBeenCalledTimes(3);
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(useToastStore.getState().items.map((t) => t.title)).toContain("Списано 2 б. с ЛР");
  });
});
