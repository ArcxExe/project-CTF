import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminPromoCodesApi,
  type PromoCode,
  type PromoCodeClaim,
} from "@/shared/api/services/promoCodes";
import { formatDateTime } from "@/shared/lib/formatDuration";
import { AdminPromoCodesView } from "./AdminPromoCodesView";

vi.mock("@/shared/api/services/promoCodes", () => ({
  adminPromoCodesApi: {
    getAll: vi.fn(),
    getClaims: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
  },
}));

const makeClaim = (overrides: Partial<PromoCodeClaim> = {}): PromoCodeClaim => ({
  id: "claim-1",
  promoCodeId: "promo-1",
  code: "TESTCODE",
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
    { source: "LAB", slot: 2, delta: 2, previousValue: 1, newValue: 3 },
    { source: "LAB", slot: 3, delta: 1, previousValue: 0, newValue: 1 },
  ],
  ...overrides,
});

const fiveClaims: PromoCodeClaim[] = [
  makeClaim({
    id: "c-5",
    promoCodeId: "promo-many",
    code: "BULK5",
    studentId: "s-5",
    studentName: "Студент Пятый",
    groupName: "ИКБО-05-23",
    claimedAt: "2026-12-25T15:00:00.000Z",
    status: "APPLIED",
    allocations: [
      { source: "LAB", slot: 1, delta: 2, previousValue: 0, newValue: 2 },
      { source: "LAB", slot: 2, delta: 1, previousValue: 0, newValue: 1 },
    ],
  }),
  makeClaim({
    id: "c-4",
    promoCodeId: "promo-many",
    code: "BULK5",
    studentId: "s-4",
    studentName: "Студент Четвёртый",
    groupName: "ИКБО-04-23",
    claimedAt: "2026-12-25T14:00:00.000Z",
    status: "PENDING_TARGET",
    remainingValue: 1.5,
    appliedDelta: 1.5,
    appliedAt: null,
    allocations: [],
  }),
  makeClaim({
    id: "c-3",
    promoCodeId: "promo-many",
    code: "BULK5",
    studentId: "s-3",
    studentName: "Студент Третий",
    groupName: "ИКБО-03-23",
    claimedAt: "2026-12-25T13:00:00.000Z",
    status: "APPLIED",
    modifierType: "EXAM_GRADE",
    previousValue: 4,
    newValue: 5,
    appliedDelta: 1,
    allocations: [],
  }),
  makeClaim({
    id: "c-2",
    promoCodeId: "promo-many",
    code: "BULK5",
    studentId: "s-2",
    studentName: "Студент Второй",
    groupName: "ИКБО-02-23",
    claimedAt: "2026-12-25T12:00:00.000Z",
    status: "APPLIED",
    modifierType: "SUB_LAB",
    appliedDelta: -2,
    allocations: [{ source: "LAB", slot: 4, delta: -2, previousValue: 4, newValue: 2 }],
  }),
  makeClaim({
    id: "c-1",
    promoCodeId: "promo-many",
    code: "BULK5",
    studentId: "s-1",
    studentName: "Студент Первый",
    groupName: "ИКБО-01-23",
    claimedAt: "2026-12-25T11:00:00.000Z",
    status: "APPLIED",
    modifierType: "ADD_CTF",
    appliedDelta: 50,
    allocations: [{ source: "CTF", slot: null, delta: 50, previousValue: 100, newValue: 150 }],
  }),
];

const samplePromoCodes: PromoCode[] = [
  {
    id: "promo-active",
    code: "ACTLAB",
    modifierType: "ADD_LAB",
    value: 3,
    isUsed: false,
    maxUses: 10,
    usedCount: 0,
    expiresAt: null,
    status: "ACTIVE",
    recentClaims: [],
  },
  {
    id: "promo-expired",
    code: "OLDEXP",
    modifierType: "SUB_KT",
    value: 2,
    isUsed: true,
    maxUses: 5,
    usedCount: 1,
    expiresAt: "2026-11-01T12:00:00.000Z",
    status: "EXPIRED",
    recentClaims: [
      makeClaim({
        id: "c-exp-1",
        promoCodeId: "promo-expired",
        code: "OLDEXP",
        modifierType: "SUB_KT",
        value: 2,
        studentName: "Петров Пётр",
        claimedAt: "2026-10-15T09:30:00.000Z",
      }),
    ],
  },
  {
    id: "promo-many",
    code: "BULK5",
    modifierType: "ADD_LAB",
    value: 3,
    isUsed: true,
    maxUses: 5,
    usedCount: 5,
    expiresAt: "2027-01-15T18:30:00.000Z",
    status: "EXHAUSTED",
    recentClaims: fiveClaims.slice(0, 3),
  },
];

describe("AdminPromoCodesView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminPromoCodesApi.getAll).mockResolvedValue(samplePromoCodes);
    vi.mocked(adminPromoCodesApi.getClaims).mockResolvedValue(fiveClaims);
    vi.mocked(adminPromoCodesApi.delete).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders status badges, expiration column, and filters rows by status", async () => {
    const user = userEvent.setup();
    render(<AdminPromoCodesView />);

    const table = await screen.findByRole("table");
    expect(within(table).getByText("ACTLAB")).toBeInTheDocument();
    expect(within(table).getByText("OLDEXP")).toBeInTheDocument();
    expect(within(table).getByText("BULK5")).toBeInTheDocument();

    expect(within(table).getByText("Активен")).toBeInTheDocument();
    expect(within(table).getByText("Истёк")).toBeInTheDocument();
    expect(within(table).getByText("Исчерпан")).toBeInTheDocument();

    expect(within(table).getByText("Без срока")).toBeInTheDocument();
    expect(
      within(table).getByText(`До ${formatDateTime("2026-11-01T12:00:00.000Z")}`),
    ).toBeInTheDocument();
    expect(
      within(table).getByText(`До ${formatDateTime("2027-01-15T18:30:00.000Z")}`),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Истекшие" }));
    expect(within(table).queryByText("ACTLAB")).not.toBeInTheDocument();
    expect(within(table).getByText("OLDEXP")).toBeInTheDocument();
    expect(within(table).queryByText("BULK5")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Активные" }));
    expect(within(table).getByText("ACTLAB")).toBeInTheDocument();
    expect(within(table).queryByText("OLDEXP")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Исчерпанные" }));
    expect(within(table).getByText("BULK5")).toBeInTheDocument();
    expect(within(table).queryByText("ACTLAB")).not.toBeInTheDocument();
  });

  it("shows inline recent claims for <= 3 uses and opens full history modal for > 3 uses", async () => {
    const user = userEvent.setup();
    render(<AdminPromoCodesView />);

    const table = await screen.findByRole("table");

    // usedCount <= 3 inline preview
    expect(within(table).getByText(/Петров Пётр/)).toBeInTheDocument();
    // usedCount === 0
    expect(within(table).getByText("Не использован")).toBeInTheDocument();

    // usedCount === 5 shows 3 recent inline + "Все применения (5)" button
    expect(within(table).getByText(/Студент Пятый/)).toBeInTheDocument();
    expect(within(table).getByText(/Студент Четвёртый/)).toBeInTheDocument();
    expect(within(table).getByText(/Студент Третий/)).toBeInTheDocument();
    expect(within(table).queryByText(/Студент Второй/)).not.toBeInTheDocument();
    expect(within(table).queryByText(/Студент Первый/)).not.toBeInTheDocument();

    await user.click(within(table).getByRole("button", { name: "Все применения (5)" }));

    await waitFor(() => {
      expect(adminPromoCodesApi.getClaims).toHaveBeenCalledWith("promo-many");
    });

    const dialog = await screen.findByRole("dialog");
    const historyTable = within(dialog).getByRole("table");
    expect(within(historyTable).getByText("Студент Пятый")).toBeInTheDocument();
    expect(within(historyTable).getByText("Студент Четвёртый")).toBeInTheDocument();
    expect(within(historyTable).getByText("Студент Третий")).toBeInTheDocument();
    expect(within(historyTable).getByText("Студент Второй")).toBeInTheDocument();
    expect(within(historyTable).getByText("Студент Первый")).toBeInTheDocument();

    expect(within(historyTable).getByText("ИКБО-05-23")).toBeInTheDocument();
    expect(within(historyTable).getByText("ИКБО-01-23")).toBeInTheDocument();
    expect(within(historyTable).getByText("Ожидает распределения")).toBeInTheDocument();
    expect(within(historyTable).getAllByText("Применён").length).toBeGreaterThanOrEqual(1);
    expect(within(historyTable).getByText("ЛР 1: +2, ЛР 2: +1")).toBeInTheDocument();
    expect(within(historyTable).getByText("Экзамен: 4 → 5")).toBeInTheDocument();
    expect(within(historyTable).getByText("ЛР 4: -2")).toBeInTheDocument();
    expect(
      within(historyTable).getByText(formatDateTime("2026-12-25T15:00:00.000Z")),
    ).toBeInTheDocument();
  });

  it("offers only 7 new types, switches EXAM_GRADE input to 2-5 selector, and handles expiresAt", async () => {
    const user = userEvent.setup();
    const createdWithExpiry: PromoCode = {
      id: "promo-new-1",
      code: "EXAM5",
      modifierType: "EXAM_GRADE",
      value: 5,
      isUsed: false,
      maxUses: 3,
      usedCount: 0,
      expiresAt: "2027-02-01T12:00:00.000Z",
      status: "ACTIVE",
      recentClaims: [],
    };
    vi.mocked(adminPromoCodesApi.create).mockResolvedValue(createdWithExpiry);

    render(<AdminPromoCodesView />);
    await screen.findByRole("table");

    await user.click(screen.getByRole("button", { name: "Создать промокод" }));
    const dialog = await screen.findByRole("dialog");

    const typeSelect = within(dialog).getByLabelText("Тип бонуса") as HTMLSelectElement;
    const optionValues = Array.from(typeSelect.options).map((opt) => opt.value);
    expect(optionValues).toEqual([
      "ADD_CTF",
      "SUB_CTF",
      "ADD_LAB",
      "SUB_LAB",
      "ADD_KT",
      "SUB_KT",
      "EXAM_GRADE",
    ]);
    expect(optionValues).not.toContain("DOUBLE_COEFF");
    expect(optionValues).not.toContain("TEMP_MULTIPLIER");

    await user.type(within(dialog).getByLabelText("Код"), "exam5");
    await user.selectOptions(typeSelect, "ADD_LAB");

    const labValueInput = within(dialog).getByLabelText("Значение") as HTMLInputElement;
    expect(labValueInput).toHaveAttribute("min", "0.01");
    expect(labValueInput).toHaveAttribute("step", "0.01");
    expect(labValueInput.value).toBe("1");
    expect(labValueInput.checkValidity()).toBe(true);
    await user.clear(labValueInput);
    await user.type(labValueInput, "1.5");
    expect(labValueInput.checkValidity()).toBe(true);

    await user.selectOptions(typeSelect, "EXAM_GRADE");

    const gradeSelect = within(dialog).getByLabelText("Оценка за экзамен") as HTMLSelectElement;
    expect(Array.from(gradeSelect.options).map((opt) => opt.value)).toEqual(["2", "3", "4", "5"]);
    await user.selectOptions(gradeSelect, "5");

    const maxUsesInput = within(dialog).getByLabelText("Лимит использований");
    await user.clear(maxUsesInput);
    await user.type(maxUsesInput, "3");

    const localDateValue = "2027-02-01T12:00";
    fireEvent.change(within(dialog).getByLabelText("Действует до (необязательно)"), {
      target: { value: localDateValue },
    });

    await user.click(within(dialog).getByRole("button", { name: "Создать" }));

    await waitFor(() => {
      expect(adminPromoCodesApi.create).toHaveBeenCalledWith({
        code: "EXAM5",
        modifierType: "EXAM_GRADE",
        value: 5,
        maxUses: 3,
        expiresAt: new Date(localDateValue).toISOString(),
      });
    });

    // Second creation with empty expiresAt omits expiresAt
    await user.click(screen.getByRole("button", { name: "Создать промокод" }));
    const dialog2 = await screen.findByRole("dialog");
    await user.type(within(dialog2).getByLabelText("Код"), "NOEXP");
    await user.click(within(dialog2).getByRole("button", { name: "Создать" }));

    await waitFor(() => {
      expect(adminPromoCodesApi.create).toHaveBeenCalledTimes(2);
    });
    const secondPayload = vi.mocked(adminPromoCodesApi.create).mock.calls[1][0];
    expect(secondPayload.code).toBe("NOEXP");
    expect("expiresAt" in secondPayload).toBe(false);
  });

  it("warns in delete confirmation that applied points/grades are not rolled back when usedCount > 0", async () => {
    const user = userEvent.setup();

    render(<AdminPromoCodesView />);
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row");

    // Row for ACTLAB (usedCount = 0)
    const activeRow = rows.find((row) => within(row).queryByText("ACTLAB"))!;
    await user.click(within(activeRow).getByRole("button", { name: "Удалить" }));
    const activeDialog = await screen.findByRole("dialog");
    expect(within(activeDialog).getByText("ACTLAB")).toBeInTheDocument();
    expect(within(activeDialog).queryByText(/не откатываются/i)).not.toBeInTheDocument();
    await user.click(within(activeDialog).getByRole("button", { name: "Отмена" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(adminPromoCodesApi.delete).not.toHaveBeenCalled();

    // Row for BULK5 (usedCount = 5)
    const usedRow = rows.find((row) => within(row).queryByText("BULK5"))!;
    await user.click(within(usedRow).getByRole("button", { name: "Удалить" }));
    const usedDialog = await screen.findByRole("dialog");
    expect(within(usedDialog).getByText("BULK5")).toBeInTheDocument();
    expect(within(usedDialog).getByText(/не откатываются/i)).toBeInTheDocument();
    await user.click(within(usedDialog).getByRole("button", { name: "Удалить" }));
    await waitFor(() => {
      expect(adminPromoCodesApi.delete).toHaveBeenCalledWith("promo-many");
    });
    await waitFor(() => {
      expect(within(table).queryByText("BULK5")).not.toBeInTheDocument();
    });
  });

  it("ignores stale getClaims response when opening history for another promo code", async () => {
    const user = userEvent.setup();
    let resolvePromoA!: (claims: PromoCodeClaim[]) => void;
    let resolvePromoB!: (claims: PromoCodeClaim[]) => void;

    const promoA: PromoCode = {
      id: "promo-a",
      code: "PROMA",
      modifierType: "ADD_LAB",
      value: 2,
      isUsed: true,
      maxUses: 10,
      usedCount: 4,
      expiresAt: null,
      status: "ACTIVE",
      recentClaims: [],
    };
    const promoB: PromoCode = {
      id: "promo-b",
      code: "PROMB",
      modifierType: "ADD_KT",
      value: 3,
      isUsed: true,
      maxUses: 10,
      usedCount: 4,
      expiresAt: null,
      status: "ACTIVE",
      recentClaims: [],
    };

    vi.mocked(adminPromoCodesApi.getAll).mockResolvedValue([promoA, promoB]);
    vi.mocked(adminPromoCodesApi.getClaims).mockImplementation((id) => {
      if (id === "promo-a") {
        return new Promise((resolve) => {
          resolvePromoA = resolve;
        });
      }
      return new Promise((resolve) => {
        resolvePromoB = resolve;
      });
    });

    render(<AdminPromoCodesView />);
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row");

    const rowA = rows.find((row) => within(row).queryByText("PROMA"))!;
    const rowB = rows.find((row) => within(row).queryByText("PROMB"))!;

    // Open promo A (slow request), close modal, then open promo B
    await user.click(within(rowA).getByRole("button", { name: "История" }));
    const dialogA = await screen.findByRole("dialog");
    expect(within(dialogA).getByText("PROMA")).toBeInTheDocument();
    await user.click(within(dialogA).getByRole("button", { name: "Закрыть" }));

    await user.click(within(rowB).getByRole("button", { name: "История" }));
    const dialogB = await screen.findByRole("dialog");
    expect(within(dialogB).getByText("PROMB")).toBeInTheDocument();

    // Resolve promo B first
    resolvePromoB([
      makeClaim({
        id: "claim-b-1",
        promoCodeId: "promo-b",
        code: "PROMB",
        studentName: "Студент Из В",
      }),
    ]);

    const historyTableB = await within(dialogB).findByRole("table");
    expect(within(historyTableB).getByText("Студент Из В")).toBeInTheDocument();

    // Now stale promo A resolves — must NOT overwrite promo B's claims
    resolvePromoA([
      makeClaim({
        id: "claim-a-1",
        promoCodeId: "promo-a",
        code: "PROMA",
        studentName: "Устаревший Студент А",
      }),
    ]);

    await waitFor(() => {
      expect(within(historyTableB).getByText("Студент Из В")).toBeInTheDocument();
      expect(within(historyTableB).queryByText("Устаревший Студент А")).not.toBeInTheDocument();
    });
  });
});
