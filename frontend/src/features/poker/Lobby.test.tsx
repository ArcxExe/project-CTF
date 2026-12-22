import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { poker, type Admin, type State } from "./api";
import { AdminJournal } from "./History";
import PokerPage from "./PokerPage";
import PokerAdmin from "./PokerAdmin";
import { ClubNav } from "./Lobby";
import { rateSeries } from "./rateSeries";

const state: State = {
  access: { enabled: true, seated: false, balance: 600 }, practiceOnly: false, grouped: true,
  blind: 10, seconds: 30, serverTime: 100, version: 5, play: null, rates: { ctf: 10, lab: 100, kt: 100 },
  rooms: [{ id: "one", title: "Стол A", capacity: 3, count: 2, practice: false, groupOnly: false,
    version: 7, locked: true, live: true, blind: 10, seconds: 30 }],
};

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("finds students outside the journals and saves explicit rules independently of group membership", async () => {
  const data: Admin = {
    config: { revision: 8, settings: { enabled: true, practiceOnly: false, groups: ["g"],
      onlySelected: false, studentRules: {}, seconds: 30, blind: 10, ctf: 10, lab: 100, kt: 100 } },
    rooms: [], groups: [{ id: "g", name: "104" }], historyStudents: [],
    students: [
      { id: "a", name: "Фёдор Котов", username: "fedya", nickname: "Лис", groupId: "g" },
      { id: "b", name: "Анна Игнатьева", username: "anna", nickname: null, groupId: null },
    ],
  };
  vi.spyOn(poker,"history").mockResolvedValue([]);
  vi.spyOn(poker,"admin").mockResolvedValue(data);
  const save = vi.spyOn(poker,"configure").mockImplementation(async config => ({ ...data, config }));
  render(<MemoryRouter><PokerAdmin/></MemoryRouter>);
  const panel = within(await screen.findByRole("region", { name: "Личный доступ" }));
  const search = panel.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "федор лис" } });
  expect(panel.getByText("Есть доступ")).toBeVisible();
  expect(panel.queryByText("Анна Игнатьева")).toBeNull();
  fireEvent.click(panel.getByText("Запретить"));
  expect(panel.getByText("Нет доступа")).toBeVisible();
  fireEvent.change(search, { target: { value: "ANNA" } });
  expect(panel.getByText("Нет доступа")).toBeVisible();
  fireEvent.click(panel.getByText("Разрешить"));
  expect(panel.getByText("Есть доступ")).toBeVisible();
  fireEvent.click(panel.getByText("Сбросить фильтры"));
  fireEvent.change(panel.getByLabelText("Группа студента"), { target: { value: "g" } });
  expect(panel.getByText("Запретить")).toHaveAttribute("aria-pressed","true");
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Сохранить"));
  await screen.findByText("Сохранено");
  expect(save).toHaveBeenCalledWith({ revision: 8, settings: { ...data.config.settings,
    studentRules: { a: "DENY", b: "ALLOW" } } });
  fireEvent.click(panel.getByText("По умолчанию"));
  expect(panel.getByText("Есть доступ")).toBeVisible();
  fireEvent.click(screen.getByLabelText("Только по личному разрешению"));
  expect(panel.getByText("Нет доступа")).toBeVisible();
  fireEvent.click(panel.getByText("Сбросить фильтры"));
  fireEvent.change(panel.getByLabelText("Фильтр личных правил"), { target: { value: "custom" } });
  expect(panel.getByText("Анна Игнатьева")).toBeVisible();
  expect(panel.queryByText("Фёдор Котов")).toBeNull();
  fireEvent.click(screen.getByLabelText("Открыть покер студентам"));
  expect(panel.getByText("Нет доступа")).toBeVisible();
  fireEvent.click(screen.getByText("Сохранить"));
  await screen.findByText("Сохранено");
  expect(save).toHaveBeenLastCalledWith({ revision: 8, settings: { ...data.config.settings,
    enabled: false, onlySelected: true, studentRules: { b: "ALLOW" } } });
});

it("only offers a direct return to Dodep in the lobby", () => {
  const nav = (data: State) => <MemoryRouter><ClubNav data={data} open={vi.fn()}/></MemoryRouter>;
  const view = render(nav(state));
  expect(screen.getByRole("link", { name: "Додеп" })).toHaveAttribute("href","/participant/lottery");
  view.rerender(nav({ ...state, play: { room: state.rooms[0] } as State["play"] }));
  expect(screen.queryByText("Додеп")).toBeNull();
});

function lobby() {
  vi.spyOn(poker, "state").mockResolvedValue(state);
  const move = vi.spyOn(poker, "move").mockResolvedValue(state);
  render(<MemoryRouter><PokerPage /></MemoryRouter>);
  return move;
}

it("shows rates in the lobby and loads history only when a chart opens", async () => {
  const history = vi.spyOn(poker, "rateHistory").mockResolvedValue([
    { at: 0, ctf: 8, lab: 100, kt: 200 }, { at: 80, ctf: 10, lab: 100, kt: 100 },
  ]);
  lobby();
  const strip = within(await screen.findByRole("region", { name: "Курс фишек" }));
  expect(strip.getByRole("button", { name: "КТ 100 ф." })).toBeVisible();
  expect(history).not.toHaveBeenCalled();
  fireEvent.click(strip.getByRole("button", { name: "CTF 10 ф." }));
  const dialog = within(await screen.findByRole("dialog"));
  const chart = await dialog.findByRole("slider", { name: "Курс CTF" });
  const dots = chart.querySelectorAll(".rate-dot");
  expect(dots).toHaveLength(3);
  expect(dots[0]).toHaveStyle({ left: "0%", top: "90%" });
  expect(dots[1]).toHaveStyle({ left: "80%", top: "10%" });
  expect(dots[2]).toHaveStyle({ left: "100%", top: "10%" });
  expect(chart.querySelector(".rate-marker")).toBeNull();
  vi.spyOn(chart, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 100));
  fireEvent(chart, new MouseEvent("pointermove", { bubbles: true, clientX: 65 }));
  expect(chart.querySelector(".rate-marker")).toHaveStyle({ left: "80%" });
  expect(chart.querySelectorAll(".rate-dot")).toHaveLength(3);
  expect(chart).toHaveAttribute("aria-valuenow", "80");
  expect(chart.getAttribute("aria-valuetext")).toMatch(/^10 ф/);
  fireEvent.keyDown(chart, { key: "ArrowLeft" });
  expect(chart).toHaveAttribute("aria-valuenow", "0");
  fireEvent.keyDown(chart, { key: "Home" });
  expect(chart.getAttribute("aria-valuetext")).toMatch(/^8 ф/);
  fireEvent.keyDown(chart, { key: "ArrowRight" });
  expect(chart.getAttribute("aria-valuetext")).toMatch(/^10 ф/);
  expect(dialog.getByRole("heading", { name: "Обмен баллов" })).toBeVisible();
  expect(dialog.getByRole("button", { name: "Баллы CTF, 1 балл = 10 ф." })).toHaveAttribute("aria-pressed","true");
  expect(dialog.getByRole("button", { name: "Баллы контрольных точек, 1 балл = 100 ф." })).toBeVisible();
  const lab = dialog.getByRole("button", { name: "Баллы лабораторных работ, 1 балл = 100 ф." });
  fireEvent.click(lab);
  expect(lab).toHaveAttribute("aria-pressed","true");
  expect(dialog.getByRole("slider", { name: "Курс ЛР" })).toBeVisible();
  fireEvent.click(dialog.getByText("Всё время"));
  expect(dialog.getByText("Без изменений")).toBeVisible();
  expect(history).toHaveBeenCalledTimes(1);
  fireEvent.click(dialog.getByLabelText("Закрыть"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("lights the bottom endpoints of the LED digits without duplicating corners", async () => {
  vi.spyOn(poker, "rateHistory").mockResolvedValue([]);
  lobby();
  fireEvent.click(await screen.findByText("График курса"));
  const row = screen.getByRole("button", { name: "Баллы CTF, 1 балл = 10 ф." });
  const [one, zero] = row.querySelectorAll(".rate-led:last-child svg > g");
  expect(one.querySelectorAll('circle[cx="10"][cy="18"]')).toHaveLength(1);
  expect(zero.querySelectorAll('circle[cx="10"][cy="18"]')).toHaveLength(1);
  expect(zero.querySelectorAll("circle")).toHaveLength(24);
});

it("lets the student retry loading and does not invent an empty trend", async () => {
  vi.spyOn(poker, "rateHistory").mockRejectedValueOnce(new Error()).mockResolvedValue([]);
  lobby();
  fireEvent.click(await screen.findByText("График курса"));
  fireEvent.click(await screen.findByText("Повторить"));
  expect(await screen.findByText("История курса пока пуста")).toBeVisible();
  expect(screen.queryByRole("slider")).toBeNull();
});

it("connects only actual rate changes with straight lines at their timestamps", () => {
  const history = [
    { at: 0, ctf: 10, lab: 40, kt: 100 }, { at: 10, ctf: 10, lab: 90, kt: 100 },
    { at: 20, ctf: 20, lab: 90, kt: 100 }, { at: 80, ctf: 15, lab: 90, kt: 100 },
  ];
  expect(rateSeries(history, "ctf", 0, 100)?.line).toBe("M0 90L20 10L80 50L100 50");
  expect(rateSeries(history, "kt", 0, 100)?.line).toBe("M0 50L100 50");
});

it("carries the previous price into a window and skips unrelated changes", () => {
  const day = 86400000;
  const history = [
    { at: day, ctf: 5, lab: 40, kt: 100 }, { at: 4*day, ctf: 8, lab: 40, kt: 100 },
    { at: 6*day, ctf: 8, lab: 90, kt: 100 }, { at: 7*day, ctf: 10, lab: 90, kt: 100 },
  ];
  expect(rateSeries(history, "ctf", 7, 12*day)).toMatchObject({
    points: [{ at: 5*day, value: 8 }, { at: 7*day, value: 10 }], change: 0.25,
  });
  expect(rateSeries(history, "lab", 30, 12*day)?.start).toBe(day);
  expect(rateSeries(history, "ctf", 1, 8*day)?.points).toEqual([{ at: 7*day, value: 10 }]);
});

it("saves a separate poker name and can reset the name and avatar to CTF defaults", async () => {
  const profile = { nickname: "Лис", ctfName: "ctf_user", avatar: "YQ==",
    stats: { wins: 2, losses: 1, ties: 0, chipsWon: 80, chipsLost: 20 } };
  vi.spyOn(poker, "profile").mockResolvedValue(profile);
  const save = vi.spyOn(poker, "saveProfile").mockResolvedValue(profile);
  lobby();
  fireEvent.click(await screen.findByLabelText("Мой профиль"));
  fireEvent.change(await screen.findByDisplayValue("Лис"), { target: { value: " Мой ник " } });
  fireEvent.click(screen.getByText("Сохранить"));
  expect(save).toHaveBeenCalledWith({ nickname: "Мой ник", avatar: "YQ==" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByLabelText("Мой профиль"));
  fireEvent.click(await screen.findByText("Сбросить"));
  expect(screen.getByPlaceholderText("ctf_user")).toHaveValue("");
  fireEvent.click(screen.getByText("Сохранить"));
  await waitFor(() => expect(save).toHaveBeenLastCalledWith({ nickname: null, avatar: null }));
});

it("previews a bounded square, cancels or saves the same selected image area", async () => {
  const profile = { nickname: null, ctfName: "player", avatar: "before",
    stats: { wins: 0, losses: 0, ties: 0, chipsWon: 0, chipsLost: 0 } };
  vi.spyOn(poker, "profile").mockResolvedValue(profile);
  const save = vi.spyOn(poker, "saveProfile").mockResolvedValue(profile);
  const image = { width: 900, height: 300, close: vi.fn() };
  vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(image));
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage, fillRect: vi.fn() } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,after");
  lobby();
  fireEvent.click(await screen.findByLabelText("Мой профиль"));
  await screen.findByText("Выбрать фото");
  const choose = () => fireEvent.change(document.querySelector("input[type=file]")!,
    { target: { files: [new File(["image"], "wide.png", { type: "image/png" })] } });
  choose();
  fireEvent.click(await screen.findByText("Отмена"));
  expect(document.querySelector(".pk-edit img")).toHaveAttribute("src","data:image/jpeg;base64,before");
  choose();
  const canvas = await screen.findByLabelText("Область аватарки");
  expect(drawImage).toHaveBeenLastCalledWith(image,300,0,300,300,0,0,480,480);
  fireEvent.change(screen.getByLabelText("Масштаб фото"), { target: { value: "2" } });
  for (let i=0; i<6; i++) fireEvent.keyDown(canvas,{ key: "ArrowDown", shiftKey: true });
  fireEvent.keyDown(canvas,{ key: "ArrowLeft", shiftKey: true });
  expect(drawImage).toHaveBeenLastCalledWith(image,390,0,150,150,0,0,480,480);
  fireEvent.click(screen.getByText("Применить"));
  expect(drawImage).toHaveBeenLastCalledWith(image,390,0,150,150,0,0,160,160);
  expect(image.close).toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Сохранить"));
  await waitFor(() => expect(save).toHaveBeenCalledWith({ nickname: null, avatar: "after" }));
});

it("requires a password for private creation and submits it with the selected group", async () => {
  const move = lobby();
  fireEvent.click(await screen.findByText("Создать стол"));
  fireEvent.click(screen.getByLabelText("Приватный стол"));
  fireEvent.click(screen.getByLabelText("Только для моей группы"));
  const submit = screen.getByText("Создать и сесть за стол");
  const input = screen.getByLabelText("Пароль стола");
  fireEvent.change(input, { target: { value: "123" } });
  expect(submit).toBeDisabled();
  fireEvent.change(input, { target: { value: "мой стол" } });
  fireEvent.click(submit);
  await waitFor(() => expect(move).toHaveBeenCalledWith(expect.objectContaining({
    move: "CREATE", groupOnly: true, password: "мой стол", amount: 200,
  })));
});

it("allows joining a live table and retrying without losing the buy-in", async () => {
  const move = lobby().mockRejectedValueOnce(new Error("Неверный пароль стола"));
  fireEvent.click(await screen.findByText("Занять место"));
  expect(screen.getByRole("dialog")).toHaveTextContent("со следующей раздачи");
  const submit = screen.getByText("Сесть за стол");
  expect(submit).toBeDisabled();
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "300" } });
  fireEvent.change(screen.getByLabelText("Пароль стола"), { target: { value: "wrong" } });
  fireEvent.click(submit);
  expect(await screen.findByRole("alert")).toHaveTextContent("Неверный пароль стола");
  fireEvent.change(screen.getByLabelText("Пароль стола"), { target: { value: "correct" } });
  fireEvent.click(submit);
  await waitFor(() => expect(move).toHaveBeenLastCalledWith(expect.objectContaining({
    move: "JOIN", id: "one", amount: 300, password: "correct",
  })));
});

it("filters and searches each admin journal independently", async () => {
  const history = vi.spyOn(poker, "history").mockResolvedValue([]);
  const data: Admin = {
    students: [],
    config: { revision: 1, settings: { enabled: true, practiceOnly: false, groups: [], onlySelected: false, studentRules: {}, seconds: 30,
      blind: 10, ctf: 10, lab: 100, kt: 100 } },
    rooms: [], groups: [{ id: "group", name: "104" }], historyStudents: [
      { id: "anna", name: "Анна", groupId: "group", groupName: "104" },
      { id: "oleg", name: "Олег", groupId: null, groupName: null },
    ],
  };
  render(<><AdminJournal journal="HANDS" data={data}/><AdminJournal journal="EXCHANGES" data={data}/></>);
  const hands = within(screen.getByRole("group", { name: "История раздач" }));
  const exchanges = within(screen.getByRole("group", { name: "История обменов" }));
  fireEvent.change(hands.getByLabelText("Группа"), { target: { value: "group" } });
  expect(hands.queryByText(/Олег/)).toBeNull();
  fireEvent.click(hands.getByLabelText("Найти студента"));
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "анн" } });
  fireEvent.keyDown(search, { key: "Enter" });
  expect(history).toHaveBeenCalledWith(true, 0, "journal=HANDS&oldest=false&groupId=group&studentId=anna");
  fireEvent.change(exchanges.getByLabelText("Тип записи"), { target: { value: "RETURN" } });
  fireEvent.change(exchanges.getByLabelText("Порядок по времени"), { target: { value: "true" } });
  expect(history).toHaveBeenCalledWith(true, 0, "journal=EXCHANGES&oldest=true&kind=RETURN");
  expect(hands.getByLabelText("Студент")).toHaveValue("anna");
  await waitFor(() => expect(screen.getAllByText("Записей пока нет.")).toHaveLength(2));
});
