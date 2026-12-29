import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gradebookApi, type GradebookRowDto } from "@/shared/api/services/gradebook";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { GradebookView } from "./GradebookView";

vi.mock("@/shared/api/services/gradebook");
vi.mock("@/shared/api/services/groups");
vi.mock("@/shared/api/services/streams");

const sampleRow: GradebookRowDto = {
  studentId: "s1",
  rowNumber: 1,
  pairNumber: 1,
  fullName: "Борис Волков",
  studentCode: "ST-101",
  groupId: "g1",
  groupName: "ИБ-101",
  status: "active",
  labs: {
    1: {
      labNumber: 1,
      score: 10,
      maxScore: 10,
      rawScore: 8,
      maxRawScore: 8,
      defenseScore: 2,
      maxDefenseScore: 2,
      penaltyCoefficient: 1,
      accepted: true,
    },
  },
  totalLab: 32,
  acceptedLabsCount: 4,
  isEligible: false,
  lPercent: 22.38,
  kt1: 15,
  kt2: 10,
  kt3: 0,
  kt4: 0,
  totalKt: 25,
  kPercent: 25,
  totalPoints: 57,
  ctfScore: 400,
  ctfCoeff: 0.5,
  cPercent: 50,
  token: "TOK-42",
  sScore: 30,
  examScore: null,
  recommendedGrade: 4,
  grade: 4,
  cumulativeGrade: 4,
  ctfNorm: 40,
};

describe("GradebookView", () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: 1024,
    });
    vi.mocked(groupsApi.getAll).mockResolvedValue([{ id: "g1", name: "ИБ-101", ctfNorm: 40 } as never]);
    vi.mocked(streamsApi.getAll).mockResolvedValue([]);
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([sampleRow]);
    vi.mocked(gradebookApi.updateStudentRow).mockResolvedValue({
      ...sampleRow,
      kt1: 20,
      totalKt: 30,
      totalPoints: 62,
    });
  });

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
  });

  it("renders without hardcoded dark rgba(30, 41, 59, 0.85) header and supports mobile cards mode", async () => {
    const { container } = render(<GradebookView editable />);
    await waitFor(() => expect(screen.getAllByText("Борис Волков").length).toBeGreaterThan(0));

    expect(container.innerHTML).not.toContain("rgba(30, 41, 59, 0.85)");
    expect(container.innerHTML).not.toContain("rgba(30, 41, 59, 0.95)");
    expect(container.innerHTML).not.toContain("rgba(15, 23, 42, 0.6)");
    expect(container.innerHTML).toContain("B_CTF / 40");
    expect(container.innerHTML).not.toContain("B_CTF / 800");

    await userEvent.click(screen.getByRole("button", { name: "Карточки" }));
    expect(screen.getByTestId("gradebook-mobile-cards")).toBeInTheDocument();
  });

  it("displays N_CTF range in header tooltip when rows have different per-group norms", async () => {
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([
      sampleRow,
      {
        ...sampleRow,
        studentId: "s2",
        rowNumber: 2,
        fullName: "Алина Смирнова",
        groupId: "g2",
        groupName: "ИБ-102",
        ctfNorm: 80,
      },
    ]);

    const { container } = render(<GradebookView editable />);
    await waitFor(() => expect(screen.getAllByText("Алина Смирнова").length).toBeGreaterThan(0));
    expect(container.innerHTML).toContain("B_CTF / N_CTF (40–80)");
  });

  it("opens detailed score editing modal from mobile card and saves via updateStudentRow", async () => {
    render(<GradebookView editable />);
    await waitFor(() => expect(screen.getAllByText("Борис Волков").length).toBeGreaterThan(0));

    await userEvent.click(screen.getByRole("button", { name: "Карточки" }));
    const openDetailBtn = screen.getByRole("button", { name: /Редактировать.*Борис Волков|Подробнее.*Борис Волков/i });
    await userEvent.click(openDetailBtn);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();

    const kt1Input = screen.getByLabelText(/КТ 1/i);
    await userEvent.clear(kt1Input);
    await userEvent.type(kt1Input, "20");

    const saveBtn = screen.getByRole("button", { name: /Сохранить изменения/i });
    await userEvent.click(saveBtn);

    await waitFor(() => {
      expect(gradebookApi.updateStudentRow).toHaveBeenCalledWith(
        "s1",
        expect.objectContaining({
          kt1: 20,
        }),
      );
    });
  });

  it("defaults to 'Карточки' on mobile viewport and switches to 'Таблица'", async () => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      writable: true,
      value: 375,
    });

    const { container } = render(<GradebookView editable={false} />);
    await waitFor(() => expect(screen.getByTestId("gradebook-mobile-cards")).toBeInTheDocument());
    expect(container.querySelector("table")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Таблица" }));
    expect(container.querySelector("table")).toBeInTheDocument();
  });

  it("hides token and scope filters in student read-only mode while showing classmates", async () => {
    const classmateRow: GradebookRowDto = {
      ...sampleRow,
      studentId: "s2",
      rowNumber: 2,
      pairNumber: 2,
      fullName: "Алиса Смирнова",
      studentCode: null,
      token: null,
      examScore: 5,
      cumulativeGrade: 4,
      grade: 5,
    };
    const viewerRow: GradebookRowDto = {
      ...sampleRow,
      studentCode: null,
      token: null,
    };
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([viewerRow, classmateRow]);

    const { container } = render(<GradebookView editable={false} />);
    await waitFor(() => expect(screen.getByText("Борис Волков")).toBeInTheDocument());
    expect(screen.getByText("Алиса Смирнова")).toBeInTheDocument();

    // Token column and values are hidden; stream/group filters are hidden and not fetched
    expect(screen.queryByRole("columnheader", { name: "Токен" })).not.toBeInTheDocument();
    expect(screen.queryByText("TOK-42")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Поток")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Учебная группа")).not.toBeInTheDocument();
    expect(groupsApi.getAll).not.toHaveBeenCalled();
    expect(streamsApi.getAll).not.toHaveBeenCalled();
    expect(screen.getByText("Группа: ИБ-101")).toBeInTheDocument();

    // Table header and footer column counts stay aligned (23 columns without Token and Actions)
    const headerCells = container.querySelectorAll("thead th");
    const footerCells = container.querySelectorAll("tfoot td");
    expect(headerCells.length).toBe(23);
    expect(footerCells.length).toBe(23);

    // Searching by student name filters rows, searching by hidden token yields no matches
    const searchInput = screen.getByLabelText("Поиск по ФИО");
    await userEvent.type(searchInput, "Алиса");
    expect(screen.getByText("Алиса Смирнова")).toBeInTheDocument();
    expect(screen.queryByText("Борис Волков")).not.toBeInTheDocument();

    await userEvent.clear(searchInput);
    await userEvent.type(searchInput, "TOK-42");
    expect(screen.queryByText("Борис Волков")).not.toBeInTheDocument();
    expect(screen.queryByText("Алиса Смирнова")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Очистить поиск" }));

    // Detail modal in read-only mode also omits token
    await userEvent.click(screen.getByRole("button", { name: "Карточки" }));
    expect(screen.getByTestId("gradebook-mobile-cards")).toBeInTheDocument();
    expect(screen.queryByText(/Токен:/i)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Подробнее — Борис Волков" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText(/Токен:/i)).not.toBeInTheDocument();
  });

  it("keeps token column and group filter visible in admin editable mode", async () => {
    render(<GradebookView editable />);
    await waitFor(() => expect(screen.getAllByText("Борис Волков").length).toBeGreaterThan(0));

    expect(screen.getByRole("columnheader", { name: "Токен" })).toBeInTheDocument();
    expect(screen.getByLabelText("Учебная группа")).toBeInTheDocument();
    expect(groupsApi.getAll).toHaveBeenCalled();
  });

  it("renders columns in order Успеваемость -> Оценка -> Экзамен -> Итоговая оценка and saves 2-5 exam grade", async () => {
    const raisedRow: GradebookRowDto = {
      ...sampleRow,
      isEligible: true,
      cumulativeGrade: 3,
      examScore: 4,
      recommendedGrade: 4,
      grade: 4,
    };
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([raisedRow]);
    vi.mocked(gradebookApi.updateStudentRow).mockResolvedValue(raisedRow);

    const { container } = render(<GradebookView editable />);
    await waitFor(() => expect(screen.getAllByText("Борис Волков").length).toBeGreaterThan(0));

    const headers = Array.from(container.querySelectorAll("thead th")).map((th) =>
      th.textContent?.trim(),
    );
    expect(headers.slice(-5)).toEqual([
      "Успеваемость",
      "Оценка",
      "Экзамен",
      "Итоговая оценка",
      "Действия",
    ]);

    const bodyCells = Array.from(container.querySelectorAll("tbody tr:first-child td"));
    const bodyValues = bodyCells.slice(-5, -1).map((td) => td.textContent?.trim());
    // Успеваемость=30,00; Оценка(накоп.)=3; Экзамен=select(4); Итоговая оценка=4
    expect(bodyValues[0]).toBe("30,00");
    expect(bodyValues[1]).toBe("3");
    expect(bodyValues[3]).toBe("4");

    const examSelect = screen.getByLabelText("Экзамен — Борис Волков") as HTMLSelectElement;
    expect(examSelect.value).toBe("4");

    await userEvent.selectOptions(examSelect, "5");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить*" }));

    await waitFor(() => {
      expect(gradebookApi.updateStudentRow).toHaveBeenCalledWith(
        "s1",
        expect.objectContaining({
          examScore: 5,
          clearExamScore: false,
        }),
      );
    });

    await userEvent.selectOptions(examSelect, "");
    await userEvent.click(screen.getByRole("button", { name: "Сохранить*" }));

    await waitFor(() => {
      expect(gradebookApi.updateStudentRow).toHaveBeenLastCalledWith(
        "s1",
        expect.objectContaining({
          examScore: null,
          clearExamScore: true,
        }),
      );
    });
  });

  it("updates Итоговая оценка live as max(cumulative, exam) even when cumulative is 2 or 5", async () => {
    const lowCumulativeRow: GradebookRowDto = {
      ...sampleRow,
      isEligible: false,
      cumulativeGrade: 2,
      examScore: null,
      recommendedGrade: null,
      grade: 2,
    };
    const highCumulativeRow: GradebookRowDto = {
      ...sampleRow,
      studentId: "s2",
      rowNumber: 2,
      fullName: "Елена Соколова",
      isEligible: true,
      cumulativeGrade: 5,
      examScore: null,
      recommendedGrade: 5,
      grade: 5,
    };
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([lowCumulativeRow, highCumulativeRow]);

    const { container } = render(<GradebookView editable />);
    await waitFor(() => expect(screen.getAllByText("Борис Волков").length).toBeGreaterThan(0));

    // Select exam 5 for student with cumulative 2 -> final becomes 5 immediately
    const examSelectLow = screen.getByLabelText("Экзамен — Борис Волков") as HTMLSelectElement;
    await userEvent.selectOptions(examSelectLow, "5");
    const firstRowFinalCell = container.querySelector(
      "tbody tr:nth-child(1) td:nth-last-child(2)",
    );
    expect(firstRowFinalCell?.textContent?.trim()).toBe("5");

    // Select exam 2 for student with cumulative 5 -> final stays 5
    const examSelectHigh = screen.getByLabelText("Экзамен — Елена Соколова") as HTMLSelectElement;
    await userEvent.selectOptions(examSelectHigh, "2");
    const secondRowFinalCell = container.querySelector(
      "tbody tr:nth-child(2) td:nth-last-child(2)",
    );
    expect(secondRowFinalCell?.textContent?.trim()).toBe("5");
  });

  it("sorts students alphabetically in Russian (including Е/Ё/Ж) in both table and cards views", async () => {
    const names = ["Яковлев Иван", "Жуков Пётр", "Ёлкин Сергей", "Егоров Андрей", "Абрамов Дмитрий"];
    const unsortedRows: GradebookRowDto[] = names.map((fullName, i) => ({
      ...sampleRow,
      studentId: `s-${i + 1}`,
      rowNumber: i + 1,
      pairNumber: i + 1,
      fullName,
    }));
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue(unsortedRows);

    const { container } = render(<GradebookView editable />);
    await waitFor(() => expect(screen.getByText("Абрамов Дмитрий")).toBeInTheDocument());

    const expectedOrder = [
      "Абрамов Дмитрий",
      "Егоров Андрей",
      "Ёлкин Сергей",
      "Жуков Пётр",
      "Яковлев Иван",
    ];

    const tableNames = Array.from(container.querySelectorAll("tbody tr")).map((tr) =>
      tr.querySelector("td:nth-child(3) span")?.textContent?.trim(),
    );
    expect(tableNames).toEqual(expectedOrder);

    await userEvent.click(screen.getByRole("button", { name: "Карточки" }));
    const cardsContainer = screen.getByTestId("gradebook-mobile-cards");
    const cardHeadings = Array.from(cardsContainer.querySelectorAll("h3")).map((h) =>
      h.textContent?.trim(),
    );
    expect(cardHeadings).toEqual(expectedOrder);
  });

  it("shows ConfirmModal before reloading or changing filters when edits are unsaved and guards beforeunload", async () => {
    const user = userEvent.setup();
    vi.mocked(groupsApi.getAll).mockResolvedValue([
      { id: "g1", name: "ИБ-101", ctfNorm: 40 } as never,
      { id: "g2", name: "ИБ-102", ctfNorm: 40 } as never,
    ]);

    render(<GradebookView editable />);
    await waitFor(() => expect(screen.getByText("Борис Волков")).toBeInTheDocument());
    expect(gradebookApi.getGradebook).toHaveBeenCalledTimes(1);

    // Edit a cell to mark the gradebook dirty
    const kt1Input = screen.getByLabelText("КТ 1 — Борис Волков") as HTMLInputElement;
    await user.clear(kt1Input);
    await user.type(kt1Input, "22");

    // Verify beforeunload calls preventDefault while dirty
    const unloadEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(true);

    // Clicking "Обновить" opens ConfirmModal instead of immediately reloading
    await user.click(screen.getByRole("button", { name: "Обновить" }));
    expect(gradebookApi.getGradebook).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("Есть несохранённые изменения в ведомости. Сбросить их?"),
    ).toBeInTheDocument();

    // Cancel keeps edits intact
    await user.click(screen.getByRole("button", { name: "Остаться" }));
    expect(gradebookApi.getGradebook).toHaveBeenCalledTimes(1);
    expect(kt1Input.value).toBe("22");

    // Changing group filter also intercepts with ConfirmModal; confirming discards and reloads
    await user.selectOptions(screen.getByLabelText("Учебная группа"), "g2");
    expect(gradebookApi.getGradebook).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("Есть несохранённые изменения в ведомости. Сбросить их?"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Сбросить" }));
    await waitFor(() => {
      expect(gradebookApi.getGradebook).toHaveBeenCalledWith("g2", undefined);
    });
  });

  it("shows inline error state with retry button when gradebook fails to load", async () => {
    const user = userEvent.setup();
    vi.mocked(gradebookApi.getGradebook)
      .mockRejectedValueOnce(new Error("Ведомость недоступна"))
      .mockResolvedValueOnce([sampleRow]);

    render(<GradebookView editable />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Ведомость недоступна");

    await user.click(screen.getByRole("button", { name: "Повторить" }));
    await waitFor(() => {
      expect(screen.getByText("Борис Волков")).toBeInTheDocument();
    });
  });

  it("adapts columns, subtitle, MAX row, eligibility, and save payload for custom 3-lab / 2-KT group", async () => {
    const user = userEvent.setup();
    const customRow: GradebookRowDto = {
      ...sampleRow,
      studentId: "s-3",
      groupId: "g-3",
      groupName: "3-104",
      labsCount: 3,
      maxLabScore: 34,
      ktCount: 2,
      labs: {
        1: { labNumber: 1, score: 5, maxScore: 10, rawScore: 4, maxRawScore: 8, defenseScore: 1, maxDefenseScore: 2, penaltyCoefficient: 1, accepted: true },
        2: { labNumber: 2, score: 6, maxScore: 12, rawScore: 5, maxRawScore: 10, defenseScore: 1, maxDefenseScore: 2, penaltyCoefficient: 1, accepted: true },
        3: { labNumber: 3, score: 8, maxScore: 12, rawScore: 6, maxRawScore: 10, defenseScore: 2, maxDefenseScore: 2, penaltyCoefficient: 1, accepted: true },
      },
      totalLab: 19,
      acceptedLabsCount: 3,
      isEligible: true,
      lPercent: 55.88,
      kt1: 10,
      kt2: 15,
      kt3: 0,
      kt4: 0,
      ktScores: { 1: 10, 2: 15 },
      maxKtScores: { 1: 20, 2: 30 },
      maxKt1: 20,
      maxKt2: 30,
      maxKt3: 0,
      maxKt4: 0,
      maxTotalKt: 50,
      maxTotalPoints: 84,
      totalKt: 25,
      kPercent: 50,
      totalPoints: 44,
    };

    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([customRow]);
    vi.mocked(gradebookApi.updateStudentRow).mockResolvedValue(customRow);

    const { container } = render(<GradebookView editable />);
    await waitFor(() => expect(screen.getByText("Борис Волков")).toBeInTheDocument());

    expect(screen.getByText(/ЛР 1–3 \(макс\. 34\), КТ 1–2/)).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "ЛР 3" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "ЛР 4" })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "КТ 2" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "КТ 3" })).not.toBeInTheDocument();
    expect(screen.getByText(/Допуск ЛР: 3\/3 ✓/)).toBeInTheDocument();

    const footerText = container.querySelector("tfoot")?.textContent ?? "";
    expect(footerText).toContain("34,00");
    expect(footerText).toContain("50,00");
    expect(footerText).not.toContain("143,00");

    const lab3Input = screen.getByLabelText("ЛР 3 — Борис Волков");
    await user.clear(lab3Input);
    await user.type(lab3Input, "10");
    await user.click(screen.getByRole("button", { name: "Сохранить*" }));

    await waitFor(() => {
      expect(gradebookApi.updateStudentRow).toHaveBeenCalledWith(
        "s-3",
        expect.objectContaining({
          labScores: { 1: 5, 2: 6, 3: 10 },
          ktScores: { 1: 10, 2: 15 },
        }),
      );
    });
  });

  it("supports expanded 10-lab / 6-KT group including live preview, save, and lab calculator modal", async () => {
    const user = userEvent.setup();
    const labs: GradebookRowDto["labs"] = {};
    for (let i = 1; i <= 10; i++) {
      labs[i] = {
        labNumber: i,
        score: i <= 8 ? 10 : 0,
        maxScore: 12,
        rawScore: 8,
        maxRawScore: 10,
        defenseScore: 2,
        maxDefenseScore: 2,
        penaltyCoefficient: 1,
        accepted: i <= 8,
      };
    }
    const expandedRow: GradebookRowDto = {
      ...sampleRow,
      studentId: "s-10",
      labsCount: 10,
      maxLabScore: 120,
      ktCount: 6,
      labs,
      totalLab: 80,
      acceptedLabsCount: 8,
      isEligible: false,
      ktScores: { 1: 10, 2: 10, 3: 10, 4: 10, 5: 5, 6: 0 },
      maxKtScores: { 1: 20, 2: 20, 3: 20, 4: 20, 5: 20, 6: 20 },
      maxTotalKt: 120,
      maxTotalPoints: 240,
      totalKt: 45,
    };

    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([expandedRow]);
    vi.mocked(gradebookApi.updateStudentRow).mockResolvedValue(expandedRow);

    render(<GradebookView editable />);
    await waitFor(() => expect(screen.getByText("Борис Волков")).toBeInTheDocument());

    expect(screen.getByRole("columnheader", { name: "ЛР 9" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "ЛР 10" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "КТ 5" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "КТ 6" })).toBeInTheDocument();

    const lab9Input = screen.getByLabelText("ЛР 9 — Борис Волков");
    await user.clear(lab9Input);
    await user.type(lab9Input, "12");
    const kt5Input = screen.getByLabelText("КТ 5 — Борис Волков");
    await user.clear(kt5Input);
    await user.type(kt5Input, "15");

    expect(screen.getByText("92,00*")).toBeInTheDocument();
    expect(screen.getByText("55,00*")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Сохранить*" }));
    await waitFor(() => {
      expect(gradebookApi.updateStudentRow).toHaveBeenCalledWith(
        "s-10",
        expect.objectContaining({
          labScores: expect.objectContaining({ 9: 12, 10: 0 }),
          ktScores: expect.objectContaining({ 5: 15, 6: 0 }),
        }),
      );
    });

    await user.click(screen.getByRole("button", { name: "Подробный расчёт ЛР 9 — Борис Волков" }));
    expect(await screen.findByText(/Расчёт ЛР 9 по регламенту/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Балл за выполнение \(0 – 10\)/)).toBeInTheDocument();
  });

  it("renders mixed groups cleanly with inactive N/A cells and shrinks columns when filtering to one group", async () => {
    const user = userEvent.setup();
    const groupARow: GradebookRowDto = {
      ...sampleRow,
      studentId: "s-a",
      fullName: "Алиса Первая",
      groupId: "g-a",
      groupName: "3-104",
      labsCount: 3,
      maxLabScore: 34,
      ktCount: 2,
      labs: {
        1: { labNumber: 1, score: 10, maxScore: 10, rawScore: 8, maxRawScore: 8, defenseScore: 2, maxDefenseScore: 2, penaltyCoefficient: 1, accepted: true },
        2: { labNumber: 2, score: 12, maxScore: 12, rawScore: 10, maxRawScore: 10, defenseScore: 2, maxDefenseScore: 2, penaltyCoefficient: 1, accepted: true },
        3: { labNumber: 3, score: 12, maxScore: 12, rawScore: 10, maxRawScore: 10, defenseScore: 2, maxDefenseScore: 2, penaltyCoefficient: 1, accepted: true },
      },
      totalLab: 34,
      acceptedLabsCount: 3,
      isEligible: true,
      ktScores: { 1: 15, 2: 20 },
      maxKtScores: { 1: 25, 2: 25 },
      maxTotalKt: 50,
      maxTotalPoints: 84,
    };
    const groupBRow: GradebookRowDto = {
      ...sampleRow,
      studentId: "s-b",
      fullName: "Борис Второй",
      groupId: "g-b",
      groupName: "ИБ-108",
      labsCount: 8,
      maxLabScore: 143,
      ktCount: 4,
      acceptedLabsCount: 4,
      isEligible: false,
      maxTotalKt: 100,
      maxTotalPoints: 243,
    };

    vi.mocked(groupsApi.getAll).mockResolvedValue([
      { id: "g-a", name: "3-104", ctfNorm: 40, labsCount: 3, ktCount: 2, maxLabScore: 34 } as never,
      { id: "g-b", name: "ИБ-108", ctfNorm: 40, labsCount: 8, ktCount: 4, maxLabScore: 143 } as never,
    ]);
    vi.mocked(gradebookApi.getGradebook).mockImplementation(async (groupId) => {
      if (groupId === "g-a") return [groupARow];
      return [groupARow, groupBRow];
    });

    const { container } = render(<GradebookView editable />);
    await waitFor(() => expect(screen.getByText("Алиса Первая")).toBeInTheDocument());

    expect(screen.getByText(/ЛР по плану группы \(3–8, макс\. 34–143\), КТ \(2–4\)/)).toBeInTheDocument();
    expect(screen.getByText(/Допуск ЛР: 3\/3/)).toBeInTheDocument();
    expect(screen.getByText(/Допуск ЛР: 4\/8/)).toBeInTheDocument();

    // Group A does not render editable inputs for ЛР 4..8 or КТ 3..4
    expect(screen.queryByLabelText("ЛР 4 — Алиса Первая")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("КТ 3 — Алиса Первая")).not.toBeInTheDocument();
    // Group B renders editable inputs for ЛР 4..8 and КТ 3..4
    expect(screen.getByLabelText("ЛР 4 — Борис Второй")).toBeInTheDocument();
    expect(screen.getByLabelText("КТ 3 — Борис Второй")).toBeInTheDocument();

    const footerText = container.querySelector("tfoot")?.textContent ?? "";
    expect(footerText).toContain("34,00–143,00");

    await user.selectOptions(screen.getByLabelText("Учебная группа"), "g-a");
    await waitFor(() => {
      expect(screen.queryByRole("columnheader", { name: "ЛР 4" })).not.toBeInTheDocument();
      expect(screen.queryByRole("columnheader", { name: "КТ 3" })).not.toBeInTheDocument();
    });
  });

  it("highlights the current student row and name in both table and cards views when read-only", async () => {
    const user = userEvent.setup();
    const classmateRow: GradebookRowDto = {
      ...sampleRow,
      studentId: "s2",
      rowNumber: 2,
      fullName: "Алиса Смирнова",
    };
    vi.mocked(gradebookApi.getGradebook).mockResolvedValue([sampleRow, classmateRow]);
    vi.mocked(gradebookApi.getMyGradebookRow).mockResolvedValue(classmateRow);

    const { container } = render(<GradebookView editable={false} />);
    await waitFor(() => expect(screen.getByText("Алиса Смирнова")).toBeInTheDocument());

    const highlightedRows = container.querySelectorAll('tbody tr[data-current-student="true"]');
    expect(highlightedRows).toHaveLength(1);
    const aliceRow = highlightedRows[0] as HTMLElement;
    expect(within(aliceRow).getByText("Алиса Смирнова")).toHaveClass("text-primary");
    expect(within(aliceRow).getByText("Вы")).toBeInTheDocument();
    expect(within(aliceRow).queryByText("Борис Волков")).not.toBeInTheDocument();
    const stickyCell = aliceRow.querySelector("td.sticky");
    expect(stickyCell).not.toBeNull();
    expect(stickyCell?.className).not.toMatch(/bg-primary\/\[/);
    expect(stickyCell?.className).toContain("color-mix");

    await user.click(screen.getByRole("button", { name: "Карточки" }));
    const cardsContainer = screen.getByTestId("gradebook-mobile-cards");
    const highlightedCards = cardsContainer.querySelectorAll('[data-current-student="true"]');
    expect(highlightedCards).toHaveLength(1);
    expect(within(highlightedCards[0] as HTMLElement).getByText("Алиса Смирнова")).toHaveClass("text-primary");
    expect(within(highlightedCards[0] as HTMLElement).getByText("Вы")).toBeInTheDocument();
  });

  it("does not highlight any student row in admin editable mode", async () => {
    const { container } = render(<GradebookView editable />);
    await waitFor(() => expect(screen.getByText("Борис Волков")).toBeInTheDocument());

    expect(gradebookApi.getMyGradebookRow).not.toHaveBeenCalled();
    expect(container.querySelectorAll('[data-current-student="true"]')).toHaveLength(0);
    expect(screen.queryByText("Вы")).not.toBeInTheDocument();
  });
});
