import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter, MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminGameTabs } from "@/features/blackjack/GameTabs";
import { ParticipantGames } from "./ParticipantGames";
import { lotteryApi } from "@/shared/api/services/lottery";
import type { LotteryRatingResponse } from "@/shared/types/lottery";
import { LotteryRatingTab } from "./LotteryRatingTab";

vi.mock("@/shared/api/services/lottery", () => ({
  lotteryApi: {
    getRating: vi.fn(),
  },
}));

const sampleResponse: LotteryRatingResponse = {
  game: "ALL",
  currentStudentId: "s-1",
  rows: [
    {
      studentId: "s-1",
      studentName: "Иванов Иван Иванович",
      groupName: "БИСТ-22-1",
      gamesCount: 15,
      wheelSpinsCount: 7,
      blackjackRoundsCount: 5,
      crashRoundsCount: 3,
      slotRoundsCount: 0,
      wonLab: 4.5,
      wonCtf: 30,
      wonKt: 2,
      lostLab: 2,
      lostCtf: 50,
      lostKt: 0,
      examGradesWon: 2,
      examGradeCounts: { "5": 1, "4": 1 },
    },
    {
      studentId: "s-2",
      studentName: "Петров Пётр Петрович",
      groupName: "БИСТ-22-2",
      gamesCount: 6,
      wheelSpinsCount: 2,
      blackjackRoundsCount: 4,
      crashRoundsCount: 0,
      slotRoundsCount: 0,
      wonLab: 0,
      wonCtf: 10,
      wonKt: 5,
      lostLab: 3,
      lostCtf: 80,
      lostKt: 1,
      examGradesWon: 0,
      examGradeCounts: {},
    },
  ],
};

describe("LotteryRatingTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(lotteryApi.getRating).mockResolvedValue(sampleResponse);
  });

  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("renders student rows, won/lost points, exam grade breakdown, and highlights current user only in student mode", async () => {
    const { rerender } = render(<LotteryRatingTab />);

    expect(await screen.findByText("Иванов Иван Иванович")).toBeInTheDocument();
    expect(lotteryApi.getRating).toHaveBeenCalledWith("ALL", false);
    expect(within(screen.getByRole("table")).getByText("БИСТ-22-1")).toBeInTheDocument();
    expect(screen.getByText("4.5")).toBeInTheDocument();
    expect(screen.getByText("К: 7 · Б: 5 · Р: 3")).toBeVisible();
    expect(screen.getByText("(5×1, 4×1)")).toBeInTheDocument();
    expect(screen.getByText("Вы")).toBeInTheDocument();

    rerender(<LotteryRatingTab admin />);
    await waitFor(() => {
      expect(lotteryApi.getRating).toHaveBeenCalledWith("ALL", true);
    });
    expect(screen.queryByText("Вы")).not.toBeInTheDocument();
  });

  it.each([true, false])("shows only rocket players in the rocket rating (admin=%s)", async admin => {
    const user = userEvent.setup();
    render(<LotteryRatingTab admin={admin} />);
    await screen.findByText("К: 7 · Б: 5 · Р: 3");
    vi.mocked(lotteryApi.getRating).mockResolvedValueOnce({
      ...sampleResponse, game:"CRASH",
      rows:[{...sampleResponse.rows[0], gamesCount:3, wheelSpinsCount:0, blackjackRoundsCount:0}],
    });
    await user.click(screen.getByRole("button",{name:"Ракета"}));
    expect(lotteryApi.getRating).toHaveBeenLastCalledWith("CRASH",admin);
    expect(await screen.findByText("Иванов Иван Иванович")).toBeVisible();
    expect(screen.queryByText("Петров Пётр Петрович")).toBeNull();
    expect(screen.queryByText("К: 7 · Б: 5 · Р: 3")).toBeNull();
  });

  it("requests slot statistics separately", async () => {
    render(<LotteryRatingTab />);
    await userEvent.click(await screen.findByRole("button", {name:"Слоты"}));
    expect(lotteryApi.getRating).toHaveBeenLastCalledWith("SLOTS",false);
  });

  it("switches game filters and filters by group and search", async () => {
    const user = userEvent.setup();
    render(<LotteryRatingTab />);

    expect(await screen.findByText("Иванов Иван Иванович")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Блэкджек" }));
    await waitFor(() => {
      expect(lotteryApi.getRating).toHaveBeenCalledWith("BLACKJACK", false);
    });

    await user.click(screen.getByRole("button", { name: "Колесо" }));
    await waitFor(() => {
      expect(lotteryApi.getRating).toHaveBeenCalledWith("WHEEL", false);
    });

    await user.selectOptions(screen.getByLabelText("Группа"), "БИСТ-22-2");
    expect(screen.queryByText("Иванов Иван Иванович")).not.toBeInTheDocument();
    expect(screen.getByText("Петров Пётр Петрович")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Группа"), "ALL");
    await user.type(screen.getByLabelText("Поиск по ФИО"), "Иванов");
    expect(screen.getByText("Иванов Иван Иванович")).toBeInTheDocument();
    expect(screen.queryByText("Петров Пётр Петрович")).not.toBeInTheDocument();
  });

  it("sorts rows when clicking column header and recovers from load error", async () => {
    const user = userEvent.setup();
    vi.mocked(lotteryApi.getRating)
      .mockRejectedValueOnce(new Error("Ошибка сервера"))
      .mockResolvedValueOnce(sampleResponse);

    render(<LotteryRatingTab />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Ошибка сервера");
    await user.click(screen.getByRole("button", { name: "Повторить" }));

    const table = await screen.findByRole("table");
    const bodyRows = () => within(table).getAllByRole("row").slice(2);
    expect(bodyRows()[0]).toHaveTextContent("Иванов Иван Иванович");

    // Click Проиграно -> CTF header to sort descending by lostCtf (80 > 50)
    const ctfButtons = within(table).getAllByRole("button", { name: "CTF" });
    await user.click(ctfButtons[1]);
    expect(bodyRows()[0]).toHaveTextContent("Петров Пётр Петрович");
  });

  it("opens from the student lobby and from the admin #rating hash", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ParticipantGames>Колесо контент</ParticipantGames>, { wrapper: BrowserRouter });

    expect(screen.queryByText("Колесо контент")).toBeNull();
    expect(lotteryApi.getRating).not.toHaveBeenCalled();

    await user.click(screen.getByRole("link", { name: "Рейтинг" }));
    expect(await screen.findByText("Рейтинг Додепа")).toBeInTheDocument();
    expect(window.location.hash).toBe("#rating");
    expect(lotteryApi.getRating).toHaveBeenCalledWith("ALL", false);

    unmount();

    window.history.replaceState(null, "", "/#rating");
    render(<AdminGameTabs>Админ колесо</AdminGameTabs>, { wrapper: MemoryRouter });
    expect(await screen.findByText("Додеп / Рейтинг")).toBeInTheDocument();
    expect(lotteryApi.getRating).toHaveBeenCalledWith("ALL", true);
  });
});
