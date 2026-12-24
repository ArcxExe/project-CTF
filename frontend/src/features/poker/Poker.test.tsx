import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { poker, type Target } from "./api";
import { Exchange, quote } from "./Exchange";
import { PokerLink } from "./PokerLink";
import { Cards } from "./Table";
import { History } from "./History";

const lab: Target = { source: "LAB", slot: 1, label: "ЛР 1", current: 8, max: 10, accepted: true, rate: 100 };
afterEach(() => { vi.restoreAllMocks(); });

it("opens one admin card for the table with both pockets and individual actions", async () => {
  vi.spyOn(poker, "history").mockResolvedValue([{ at: "2026-12-17T13:30:00Z", event: "HAND",
    student: "", groupName: "", balance: 0, delta: 0, detail: { hand: 12, title: "Стол ABC", board: [1,2,3],
      players: [{ student: "Анна", rank: "Пара", cards: [0,13], actions: ["Флоп · Чек"], delta: 20 },
        { student: "Олег", cards: [12,18], folded: true, actions: ["Флоп · Пас"], delta: -20 }] } }]);
  render(<History admin />);
  fireEvent.click(await screen.findByText("Стол ABC · № 12"));
  const dialog = screen.getByRole("dialog");
  expect(dialog.querySelectorAll(".bj-face")).toHaveLength(7);
  expect(dialog).toHaveTextContent("Флоп · Пас");
  expect(dialog).toHaveTextContent("Пара");
  expect(dialog).toHaveTextContent("Анна");
  expect(dialog).toHaveTextContent("Олег");
});

it("shows the student's own cards even if the hand ended before the flop", async () => {
  vi.spyOn(poker, "history").mockResolvedValue([{ at: "2026-12-17T13:30:00Z", event: "PRACTICE",
    student: "Кирилл", groupName: "", balance: 0, delta: 5, detail: { hand: 2, title: "Стол B", board: [], cards: [10,11] } }]);
  render(<History />);
  expect(await screen.findAllByRole("img")).toHaveLength(2);
  expect(screen.getByText("До флопа")).toBeVisible();
});

it.each([3, 4, 5])("shows the student's pocket and %i community cards outside the action log", async length => {
  vi.spyOn(poker, "history").mockResolvedValue([{ at: "2026-12-17T13:30:00Z", event: "HAND",
    student: "Кирилл", groupName: "", balance: 0, delta: 5, detail: { hand: 2, title: "Стол B",
      board: [0,1,2,3,4].slice(0, length), cards: [10,11], log: ["Чек"] } }]);
  render(<History />);
  expect(await screen.findByText("На столе")).toBeVisible();
  expect(screen.getByText("Ваши карты")).toBeVisible();
  expect(screen.getAllByRole("img")).toHaveLength(length + 2);
  fireEvent.click(screen.getByText("Ходы"));
  expect(screen.getAllByRole("img")).toHaveLength(length + 2);
});

it("uses the threshold only for an accepted lab and requires whole chips", () => {
  expect(quote(lab, 4, true, 100, 0).risk).toBe(false);
  expect(quote(lab, 4.01, true, 100, 0).risk).toBe(true);
  expect(quote({ ...lab, accepted: false }, 5, true, 100, 0).risk).toBe(false);
  expect(quote(lab, 0.01, true, 25, 0).valid).toBe(false);
  expect(quote(lab, 3, false, 100, 500).valid).toBe(false);
  expect(quote(lab, 1, false, 100, 99).valid).toBe(false);
});

it("requires fresh consent when a risky amount changes", async () => {
  vi.spyOn(poker, "wallet").mockResolvedValue({ revision: 1, version: 2, competition: null, balance: 0, profit: 0,
    canDeposit: true, targets: [lab], lots: [] });
  const submit = vi.spyOn(poker, "transfer").mockResolvedValue();
  render(<Exchange close={() => {}} onDone={() => {}} />);
  const amount = await screen.findByRole("spinbutton");
  const button = screen.getByRole("button", { name: "Обменять баллы на фишки" });
  fireEvent.change(amount, { target: { value: "5" } });
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(button).toBeEnabled();
  fireEvent.change(amount, { target: { value: "6" } });
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(button);
  await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ points: 6, confirmed: true, expected: 8, slot: 1 })));
});

it("refreshes the poker entry when the student returns from a different window", async () => {
  vi.spyOn(poker, "access")
    .mockResolvedValueOnce({ enabled: true, seated: false, balance: 0 })
    .mockResolvedValueOnce({ enabled: false, seated: false, balance: 40 });
  render(<MemoryRouter><PokerLink /></MemoryRouter>);
  await screen.findByText("Покер");
  await act(async () => { fireEvent.focus(window); });
  expect(screen.getByText("Вернуть фишки")).toBeVisible();
  expect(screen.queryByText("Покер")).toBeNull();
});

it("hides the game while keeping refunds available", async () => {
  vi.spyOn(poker, "access").mockResolvedValue({ enabled: false, seated: false, balance: 40 });
  render(<MemoryRouter><PokerLink /></MemoryRouter>);
  expect(await screen.findByText("Вернуть фишки")).toBeInTheDocument();
  expect(screen.queryByText("Покер")).toBeNull();
});

it("draws blackjack backs without exposing a rank", () => {
  const { container, rerender } = render(<Cards count={2} cards={[]} down />);
  expect(container.querySelectorAll(".bj-back")).toHaveLength(2);
  expect(screen.queryByRole("img")).toBeNull();
  rerender(<Cards count={2} cards={[0, 51]} />);
  expect(screen.getAllByRole("img")).toHaveLength(2);
});
