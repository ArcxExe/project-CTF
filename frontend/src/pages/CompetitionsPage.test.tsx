import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CompetitionsPage } from "./CompetitionsPage";
import { challengesApi } from "@/shared/api/services/challenges";
import { adminCompetitionsApi } from "@/shared/api/services/competitions";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { studentsApi } from "@/shared/api/services/students";
import type { Competition } from "@/shared/types/competition";
import type { Group, Stream } from "@/shared/types/education";

vi.mock("@/shared/api/services/competitions", () => ({
  adminCompetitionsApi: {
    getAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    clone: vi.fn(),
    linkTasks: vi.fn(),
  },
}));

vi.mock("@/shared/api/services/students", () => ({
  studentsApi: { getAll: vi.fn() },
}));

vi.mock("@/shared/api/services/challenges", () => ({
  challengesApi: { getAll: vi.fn() },
}));

vi.mock("@/shared/api/services/streams", () => ({
  streamsApi: { getAll: vi.fn() },
}));

vi.mock("@/shared/api/services/groups", () => ({
  groupsApi: { getAll: vi.fn() },
}));

const streams: Stream[] = [
  { id: "s1", name: "Поток 1", groupsCount: 2, studentsCount: 40 },
  { id: "s2", name: "Поток 2", groupsCount: 1, studentsCount: 20 },
];

const groups: Group[] = [
  { id: "g1", name: "БИСТ-26-1", streamId: "s1", streamName: "Поток 1" },
  { id: "g2", name: "БИСТ-26-2", streamId: "s1", streamName: "Поток 1" },
  { id: "g3", name: "КИБ-26-1", streamId: "s2", streamName: "Поток 2" },
];

const competitions: Competition[] = [
  {
    id: "c-all-active",
    title: "Общий CTF",
    description: "Открытый для всех",
    status: "active",
    startsAt: "2026-12-01T10:00:00.000Z",
    endsAt: "2099-12-31T10:00:00.000Z",
    ratingVisible: true,
    promoCodesEnabled: false,
    sumTestPoints: false,
    leaderboardHidden: false,
    hiddenStudentIds: [],
    tasksCount: 3,
    visibilityScope: "ALL",
    targetFlowIds: [],
    targetFlowNames: [],
    targetGroupIds: [],
    targetGroupNames: [],
  },
  {
    id: "c-g1-draft",
    title: "Черновик БИСТ-26-1",
    description: "Сужено до первой группы",
    status: "draft",
    startsAt: "2026-12-05T10:00:00.000Z",
    endsAt: null,
    ratingVisible: true,
    promoCodesEnabled: false,
    sumTestPoints: false,
    leaderboardHidden: false,
    hiddenStudentIds: [],
    tasksCount: 8,
    visibilityScope: "TARGETED",
    targetFlowIds: ["s1"],
    targetFlowNames: ["Поток 1"],
    targetGroupIds: ["g1"],
    targetGroupNames: ["БИСТ-26-1"],
  },
  {
    id: "c-s1-completed",
    title: "Поток 1 Архив",
    description: "Доступно всему первому потоку",
    status: "completed",
    startsAt: "2026-11-01T10:00:00.000Z",
    endsAt: "2026-11-10T10:00:00.000Z",
    ratingVisible: true,
    promoCodesEnabled: false,
    sumTestPoints: false,
    leaderboardHidden: false,
    hiddenStudentIds: [],
    tasksCount: 1,
    visibilityScope: "TARGETED",
    targetFlowIds: ["s1"],
    targetFlowNames: ["Поток 1"],
    targetGroupIds: [],
    targetGroupNames: [],
  },
  {
    id: "c-g3-upcoming",
    title: "Анонс КИБ",
    description: "Ожидает старта для КИБ",
    status: "active",
    startsAt: "2099-01-01T10:00:00.000Z",
    endsAt: "2099-01-10T10:00:00.000Z",
    ratingVisible: true,
    promoCodesEnabled: false,
    sumTestPoints: false,
    leaderboardHidden: false,
    hiddenStudentIds: [],
    tasksCount: 5,
    visibilityScope: "TARGETED",
    targetFlowIds: [],
    targetFlowNames: [],
    targetGroupIds: ["g3"],
    targetGroupNames: ["КИБ-26-1"],
  },
];

describe("CompetitionsPage filtering and sorting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    vi.mocked(adminCompetitionsApi.getAll).mockResolvedValue(competitions);
    vi.mocked(studentsApi.getAll).mockResolvedValue([]);
    vi.mocked(challengesApi.getAll).mockResolvedValue([]);
    vi.mocked(streamsApi.getAll).mockResolvedValue(streams);
    vi.mocked(groupsApi.getAll).mockResolvedValue(groups);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("displays status counts and filters by quick status pills", async () => {
    const user = userEvent.setup();
    render(<CompetitionsPage />);

    expect(await screen.findByText("Общий CTF")).toBeInTheDocument();

    const allBtn = screen.getByRole("button", { name: /Все\s*\(4\)/i });
    const activeBtn = screen.getByRole("button", { name: /Активно\s*\(2\)/i });
    const draftBtn = screen.getByRole("button", { name: /Черновик\s*\(1\)/i });
    const completedBtn = screen.getByRole("button", { name: /Завершено\s*\(1\)/i });

    expect(allBtn).toHaveAttribute("aria-pressed", "true");

    await user.click(draftBtn);
    expect(screen.getByText("Черновик БИСТ-26-1")).toBeInTheDocument();
    expect(screen.queryByText("Общий CTF")).not.toBeInTheDocument();
    expect(screen.getByText("Показано 1 из 4")).toBeInTheDocument();

    await user.click(activeBtn);
    expect(screen.getByText("Общий CTF")).toBeInTheDocument();
    expect(screen.getByText("Анонс КИБ")).toBeInTheDocument();
    expect(screen.queryByText("Черновик БИСТ-26-1")).not.toBeInTheDocument();

    await user.click(completedBtn);
    expect(screen.getByText("Поток 1 Архив")).toBeInTheDocument();
    expect(screen.queryByText("Общий CTF")).not.toBeInTheDocument();

    await user.click(allBtn);
    expect(screen.getByText("Показано 4 из 4")).toBeInTheDocument();
  });

  it("filters by effective group visibility and combines with TARGETED access scope", async () => {
    const user = userEvent.setup();
    render(<CompetitionsPage />);
    await screen.findByText("Общий CTF");

    const groupSelect = screen.getByLabelText("Фильтр по группе");
    const scopeSelect = screen.getByLabelText("Фильтр по уровню доступа");

    // g2 (БИСТ-26-2) sees ALL, stream s1 competition, NOT narrowed g1 competition, NOT g3
    await user.selectOptions(groupSelect, "g2");
    expect(screen.getByText("Общий CTF")).toBeInTheDocument();
    expect(screen.getByText("Поток 1 Архив")).toBeInTheDocument();
    expect(screen.queryByText("Черновик БИСТ-26-1")).not.toBeInTheDocument();
    expect(screen.queryByText("Анонс КИБ")).not.toBeInTheDocument();

    // Narrow to TARGETED only -> hides ALL ("Общий CTF")
    await user.selectOptions(scopeSelect, "TARGETED");
    expect(screen.queryByText("Общий CTF")).not.toBeInTheDocument();
    expect(screen.getByText("Поток 1 Архив")).toBeInTheDocument();
  });

  it("cascades stream selection to group options and clears incompatible group", async () => {
    const user = userEvent.setup();
    render(<CompetitionsPage />);
    await screen.findByText("Общий CTF");

    const streamSelect = screen.getByLabelText("Фильтр по потоку");
    const groupSelect = screen.getByLabelText("Фильтр по группе");

    await user.selectOptions(groupSelect, "g3");
    expect((groupSelect as HTMLSelectElement).value).toBe("g3");

    await user.selectOptions(streamSelect, "s1");
    expect((groupSelect as HTMLSelectElement).value).toBe("");
    const optionTexts = within(groupSelect)
      .getAllByRole("option")
      .map((opt) => opt.textContent);
    expect(optionTexts).toEqual(["Все группы", "БИСТ-26-1", "БИСТ-26-2"]);
  });

  it("filters by search and window state, sorts cards, and resets empty filter state", async () => {
    const user = userEvent.setup();
    render(<CompetitionsPage />);
    await screen.findByText("Общий CTF");

    // Sort by tasks_desc: 8, 5, 3, 1
    await user.selectOptions(screen.getByLabelText("Сортировка соревнований"), "tasks_desc");
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual([
      "Черновик БИСТ-26-1",
      "Анонс КИБ",
      "Общий CTF",
      "Поток 1 Архив",
    ]);

    // Filter by submission window "not_started" -> only "Анонс КИБ"
    await user.selectOptions(screen.getByLabelText("Фильтр по окну сдачи"), "not_started");
    expect(screen.getByText("Анонс КИБ")).toBeInTheDocument();
    expect(screen.queryByText("Общий CTF")).not.toBeInTheDocument();

    // Search for something that matches nothing -> empty filter card
    await user.type(screen.getByLabelText("Поиск соревнований"), "несуществующий");
    expect(
      screen.getByText("По выбранным фильтрам соревнования не найдены"),
    ).toBeInTheDocument();

    // Click reset in empty card -> all 4 items restored
    const resetButtons = screen.getAllByRole("button", { name: /Сбросить фильтры/i });
    await user.click(resetButtons[resetButtons.length - 1]);
    expect(screen.getByText("Показано 4 из 4")).toBeInTheDocument();
    expect(screen.getByText("Общий CTF")).toBeInTheDocument();
  });

  it("shows testMode badge on test competitions and submits testMode checkbox value", async () => {
    const user = userEvent.setup();
    vi.mocked(adminCompetitionsApi.getAll).mockResolvedValue([
      {
        ...competitions[0],
        id: "c-test-mode",
        title: "Тренировочный CTF",
        testMode: true,
      },
    ]);
    vi.mocked(adminCompetitionsApi.create).mockResolvedValue({
      ...competitions[0],
      id: "c-created",
      title: "Новый тестовый",
      testMode: true,
    });
    vi.mocked(adminCompetitionsApi.linkTasks).mockResolvedValue(undefined);

    render(<CompetitionsPage />);
    expect(await screen.findByText("Тренировочный CTF")).toBeInTheDocument();
    expect(screen.getByText("Тестовое CTF")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Создать соревнование/i }));
    await user.type(screen.getByLabelText("Название"), "Новый тестовый");
    await user.click(screen.getByLabelText(/Тестовое CTF/i));
    await user.click(screen.getByRole("button", { name: /^Создать$/i }));

    expect(adminCompetitionsApi.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Новый тестовый",
        testMode: true,
      }),
    );
  });

  it("clones competition when clicking Дублировать", async () => {
    const user = userEvent.setup();
    vi.mocked(adminCompetitionsApi.clone).mockResolvedValueOnce({
      ...competitions[0],
      id: "c-clone",
      title: "Общий CTF (копия)",
      status: "draft",
    });

    render(<CompetitionsPage />);
    const titleEl = await screen.findByText("Общий CTF");
    const card = titleEl.closest("section") ?? titleEl.parentElement!.parentElement!.parentElement!;
    await user.click(within(card).getByRole("button", { name: "Дублировать" }));

    expect(adminCompetitionsApi.clone).toHaveBeenCalledWith(competitions[0].id);
    expect(await screen.findByText("Общий CTF (копия)")).toBeInTheDocument();
  });

  it("initializes competition search filter from URL ?search= query", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/competitions?search=Анонс%20КИБ"]}>
        <CompetitionsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Анонс КИБ")).toBeInTheDocument();
    expect(screen.queryByText("Общий CTF")).not.toBeInTheDocument();
  });

  it("shows specific reason when competition validation or creation fails", async () => {
    const user = userEvent.setup();
    render(<CompetitionsPage />);
    expect(await screen.findByText("Общий CTF")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Создать соревнование/i }));

    // Blank title shows clear inline message without calling API
    await user.click(screen.getByRole("button", { name: /^Создать$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Укажите название соревнования");
    expect(adminCompetitionsApi.create).not.toHaveBeenCalled();

    // Selecting active status with no tasks shows non-blocking warning
    await user.selectOptions(screen.getByLabelText("Статус"), "active");
    expect(
      screen.getByText(/Не выбрано ни одного задания CTF/i),
    ).toBeInTheDocument();

    // Server error displays both action and exact reason
    vi.mocked(adminCompetitionsApi.create).mockRejectedValueOnce(
      new Error("Поле «Название»: Название соревнования не должно превышать 200 символов"),
    );
    await user.type(screen.getByLabelText("Название"), "Тестовое соревнование");
    await user.click(screen.getByRole("button", { name: /^Создать$/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Не удалось создать соревнование: Поле «Название»: Название соревнования не должно превышать 200 символов",
    );
  });

  it("strips markdown tables from card preview and opens full description drawer", async () => {
    const user = userEvent.setup();
    vi.mocked(adminCompetitionsApi.getAll).mockResolvedValue([
      {
        ...competitions[0],
        id: "c-md",
        title: "Markdown CTF",
        description: [
          "## Правила",
          "",
          "Краткое введение для **участников**.",
          "",
          "| Категория | Баллы |",
          "| --- | --- |",
          "| Web | 100 |",
          "| Crypto | 200 |",
        ].join("\n"),
      },
    ]);

    render(<CompetitionsPage />);
    expect(await screen.findByText("Markdown CTF")).toBeInTheDocument();

    // Card shows clean plain-text preview without markdown table markup
    const card = screen.getByText("Markdown CTF").closest("section")!;
    expect(within(card).queryByRole("table")).not.toBeInTheDocument();
    expect(within(card).getByText(/Краткое введение для участников/i)).toBeInTheDocument();

    // Open drawer via "Описание" button
    await user.click(within(card).getByRole("button", { name: "Описание" }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("Markdown CTF")).toBeInTheDocument();
    expect(within(drawer).getByRole("table")).toBeInTheDocument();
    expect(within(drawer).getByText("Web")).toBeInTheDocument();
    expect(within(drawer).getByRole("button", { name: "Глазами студента" })).toBeInTheDocument();

    // Clicking "Редактировать" in drawer closes drawer and opens edit modal
    await user.click(within(drawer).getByRole("button", { name: "Редактировать" }));
    const editDialog = await screen.findByRole("dialog");
    expect(within(editDialog).getByText("Редактировать соревнование")).toBeInTheDocument();
  });

  it("switches between card and table views and supports row actions in table view", async () => {
    const user = userEvent.setup();
    vi.mocked(adminCompetitionsApi.clone).mockResolvedValueOnce({
      ...competitions[0],
      id: "c-table-clone",
      title: "Общий CTF (из таблицы)",
      status: "draft",
    });

    render(<CompetitionsPage />);
    await screen.findByText("Общий CTF");

    const tableToggle = screen.getByRole("button", { name: "Таблица" });
    const cardsToggle = screen.getByRole("button", { name: "Карточки" });
    expect(cardsToggle).toHaveAttribute("aria-pressed", "true");

    await user.click(tableToggle);
    expect(tableToggle).toHaveAttribute("aria-pressed", "true");

    const table = screen.getByRole("table");
    const row = within(table).getByText("Общий CTF").closest("tr")!;
    expect(within(row).getByText("3 CTF")).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Дублировать" }));
    expect(adminCompetitionsApi.clone).toHaveBeenCalledWith(competitions[0].id);
    expect(await within(table).findByText("Общий CTF (из таблицы)")).toBeInTheDocument();

    await user.click(cardsToggle);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 }).length).toBe(5);
  });

  it("renders clean header subtitle and blue white-text create button", async () => {
    render(<CompetitionsPage />);
    await screen.findByText("Общий CTF");

    expect(screen.queryByText(/из backend API/i)).not.toBeInTheDocument();
    const createBtn = screen.getByRole("button", { name: /Создать соревнование/i });
    expect(createBtn.className).toContain("!bg-[#2563eb]");
    expect(createBtn.className).toContain("!text-white");
  });
});
