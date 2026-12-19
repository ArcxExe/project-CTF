import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CrashGame } from "./CrashGame";
import { Trajectory } from "./Trajectory";
import { FlightScene } from "./FlightScene";
import { CrashAdmin } from "./CrashAdmin";
import { crash, type State, type Flight, type Result } from "./api";

const limit = {enabled:true,min:1,max:10};
const base: State = {
  settings:{version:7,rules:{enabled:true,launchRisk:3,survival:50,seconds:6,cap:10,minCashout:1.3,dailyLimit:30,
    limits:{CTF:{enabled:true,min:10,max:100},KT:limit,LAB:limit}}},
  balances:{ctf:30,labs:[{slot:1,label:"ЛР 1",current:8,max:10,accepted:true}],kts:[],examScore:null},
  blocked:null,current:null,history:[],overflow:null,serverTime:Date.now(),
};
const flight:Flight = {id:"flight1",stake:10,autoAt:2,createdAt:new Date().toISOString(),source:"CTF",slot:null,cap:10,seconds:6};
const result:Result = {flight,studentId:"a",outcome:"MANUAL",multiplier:1.58,delta:5,remaining:0,transfers:[],ctfCarry:0};
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); localStorage.removeItem("dodep.rocket.muted"); });

it("never shows a multiplier above the crash while waiting for the result", async () => {
  vi.useFakeTimers();
  const manual = {...flight,autoAt:null,seconds:2};
  const start = Date.parse(manual.createdAt);
  const lost: Result = {...result,flight:manual,outcome:"CRASH",delta:-10,multiplier:2.01};
  let finish!: (value: State) => void;
  const pending = new Promise<State>(resolve => { finish = resolve; });
  vi.spyOn(crash,"state").mockResolvedValueOnce({...base,current:manual,serverTime:start+2000})
    .mockReturnValue(pending);
  vi.spyOn(crash,"pulse").mockResolvedValue({ended:true,serverTime:start+2200});
  const view = render(<CrashGame/>);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  const display = () => view.container.querySelector(".flight-display strong")?.textContent;
  expect(display()).toBe("2,00×");
  await act(async () => { await vi.advanceTimersByTimeAsync(800); });
  expect(display()).toBe("2,00×");
  await act(async () => { finish({...base,history:[lost],serverTime:start+2800}); });
  expect(display()).toBe("2,01×");
  expect(screen.getByRole("cell",{name:"2,01×"})).toBeVisible();
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(display()).toBe("2,01×");
});

it("keeps the selected points source after a loss exhausts the balance", async () => {
  const lost: Result = {...result,outcome:"CRASH",delta:-10,multiplier:1};
  vi.spyOn(crash,"state").mockResolvedValue({...base,balances:{...base.balances,ctf:10}});
  vi.spyOn(crash,"launch").mockResolvedValue({...base,balances:{...base.balances,ctf:0},history:[lost]});
  render(<CrashGame/>);
  fireEvent.click(await screen.findByRole("button",{name:/Запустить/}));
  await screen.findByText("Ставка потеряна");
  expect(screen.getByRole("combobox")).toHaveValue("CTF");
  expect(screen.getByRole("button",{name:/Запустить/})).toBeDisabled();
});

it("retries a lost final response without reopening cashout or showing another tab's result", async () => {
  vi.useFakeTimers();
  const auto: Result = {...result,outcome:"AUTO",multiplier:2,delta:10};
  const other: Result = {...result,flight:{...flight,id:"another"},outcome:"CRASH",delta:-10};
  const state = vi.spyOn(crash,"state")
    .mockResolvedValueOnce({...base,current:flight,serverTime:Date.parse(flight.createdAt)+5000})
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({...base,history:[other,auto]});
  const pulse = vi.spyOn(crash,"pulse").mockResolvedValue({ended:true,serverTime:Date.now()});
  render(<CrashGame/>);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(screen.getByRole("alert")).toHaveTextContent("Полёт завершён");
  expect(screen.getByText("Ждём итог")).toBeVisible();
  expect(screen.queryByText(/Прибыль ·/)).toBeNull();
  expect(screen.getByRole("button",{name:/Проверяем результат/})).toBeDisabled();
  await act(async () => { await vi.advanceTimersByTimeAsync(550); });
  expect(state).toHaveBeenCalledTimes(3);
  expect(pulse).toHaveBeenCalledOnce();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Автовывод · +10 б.")).toBeVisible();
});

it("sends cashout on primary press, before release, and never doubles it on click", async () => {
  vi.spyOn(crash,"state").mockResolvedValue({...base,current:flight,serverTime:Date.parse(flight.createdAt)+3000});
  vi.spyOn(crash,"pulse").mockResolvedValue({ended:false,serverTime:Date.now()});
  let complete!: (value: State) => void;
  const cashout = vi.spyOn(crash,"cashout").mockReturnValue(new Promise<State>(resolve => { complete = resolve; }));
  render(<CrashGame/>);
  const button = await screen.findByRole("button",{name:/Забрать выигрыш/});
  fireEvent(button,new MouseEvent("pointerdown",{bubbles:true,button:2}));
  expect(cashout).not.toHaveBeenCalled();
  fireEvent(button,new MouseEvent("pointerdown",{bubbles:true,button:0}));
  expect(cashout).toHaveBeenCalledWith(flight.id);
  expect(button).toBeDisabled();
  fireEvent.pointerUp(button);
  fireEvent.click(button,{detail:1});
  expect(cashout).toHaveBeenCalledOnce();
  await act(async () => { complete({...base,history:[result]}); });
  expect(screen.getByText("Забрано · +5 б.")).toBeVisible();
});

it("recovers a successful withdrawal if the reply is lost, without resending it", async () => {
  vi.spyOn(crash,"state").mockResolvedValueOnce({...base,current:flight,serverTime:Date.parse(flight.createdAt)+3000})
    .mockResolvedValue({...base,history:[result]});
  vi.spyOn(crash,"pulse").mockResolvedValue({ended:false,serverTime:Date.now()});
  const cashout = vi.spyOn(crash,"cashout").mockRejectedValue(new Error("Нет связи"));
  render(<CrashGame/>);
  fireEvent.click(await screen.findByRole("button",{name:/Забрать выигрыш/}));
  expect(await screen.findByText("Забрано · +5 б.")).toBeVisible();
  expect(cashout).toHaveBeenCalledOnce();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("keeps an unconfirmed cashout visible through successful polls until the user retries", async () => {
  vi.useFakeTimers();
  const serverTime = Date.parse(flight.createdAt)+3000;
  vi.spyOn(crash,"state").mockImplementation(async () => ({...base,current:{...flight},serverTime}));
  vi.spyOn(crash,"pulse").mockResolvedValue({ended:false,serverTime:serverTime+300});
  const cashout = vi.spyOn(crash,"cashout").mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValue({...base,history:[result]});
  render(<CrashGame/>);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  const press = () => fireEvent.click(screen.getByRole("button",{name:/Забрать выигрыш/}));
  await act(async () => { press(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  expect(screen.getByRole("alert")).toHaveTextContent("Вывод не подтверждён");
  expect(cashout).toHaveBeenCalledOnce();
  await act(async () => { press(); });
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Забрано · +5 б.")).toBeVisible();
});

it("ignores a slow pulse after manual cashout succeeds", async () => {
  vi.useFakeTimers();
  let reply!: (value: Awaited<ReturnType<typeof crash.pulse>>) => void;
  const waiting = new Promise<Awaited<ReturnType<typeof crash.pulse>>>(resolve => { reply = resolve; });
  const state = vi.spyOn(crash,"state").mockResolvedValue({...base,current:flight,serverTime:Date.parse(flight.createdAt)+3000});
  const pulse = vi.spyOn(crash,"pulse").mockReturnValue(waiting);
  vi.spyOn(crash,"cashout").mockResolvedValue({...base,history:[result]});
  render(<CrashGame/>);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  expect(pulse).toHaveBeenCalledOnce();
  await act(async () => { fireEvent.click(screen.getByRole("button",{name:/Забрать выигрыш/})); });
  await act(async () => { reply({ended:true,serverTime:Date.now()}); });
  expect(state).toHaveBeenCalledOnce();
  expect(screen.getByText("Забрано · +5 б.")).toBeVisible();
});

it("uses the same arc for every cap and keeps flying at the end from 10x onwards", () => {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(800);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(400);
  const arc = (cap:number, x:number) => <Trajectory flight={{...flight,cap,autoAt:null}}
    elapsedMs={Math.ceil(Math.log2(x)*flight.seconds*1000)}><span/></Trajectory>;
  const {container,rerender} = render(arc(5,4));
  const ship = container.querySelector<HTMLElement>(".flight-object")!;
  const left = () => parseFloat(ship.style.transform.split("(")[1]);
  const atFour = left();
  expect(atFour).toBeGreaterThan(300);
  expect(atFour).toBeLessThan(800 * .87);
  rerender(arc(100,4));
  expect(left()).toBeCloseTo(atFour);
  rerender(arc(100,10));
  expect(left()).toBeCloseTo(800 * .87);
  const atTen = ship.style.transform;
  rerender(arc(1000,90));
  expect(left()).toBeCloseTo(800 * .87);
  expect(ship.style.transform).not.toBe(atTen);
});

it("turns the multiplier gold at 10x and resets for the next launch", async () => {
  vi.useFakeTimers();
  const active = {...flight,cap:100,autoAt:null};
  const scene = (x:number,id=active.id) => <FlightScene key={id} flight={{...active,id}} sound={{muted:true,toggle:vi.fn()}}
    serverTime={Date.parse(active.createdAt) + Math.ceil(Math.log2(x)*flight.seconds*1000)}/>;
  const {rerender} = render(scene(9.99));
  expect(screen.getByText("9,99×")).not.toHaveClass("flight-gold");
  rerender(scene(10));
  await act(async () => { await vi.advanceTimersByTimeAsync(160); });
  expect(screen.getByText("10,00×")).toHaveClass("flight-gold");
  rerender(scene(64));
  await act(async () => { await vi.advanceTimersByTimeAsync(160); });
  expect(screen.getByText("64,00×")).toHaveClass("flight-gold");
  rerender(scene(1,"next"));
  expect(screen.getByText("1,00×")).not.toHaveClass("flight-gold");
});

it("uses the same cashout minimum for manual and automatic collection", async () => {
  vi.spyOn(crash,"state").mockResolvedValue(base);
  vi.spyOn(crash,"pulse").mockResolvedValue({ended:false,serverTime:Date.now()});
  const launch = vi.spyOn(crash,"launch").mockResolvedValue({...base,current:flight,serverTime:Date.parse(flight.createdAt)});
  const cashout = vi.spyOn(crash,"cashout");
  render(<CrashGame/>);
  fireEvent.click(await screen.findByLabelText("Автовывод"));
  const auto = screen.getByLabelText("Множитель автовывода");
  fireEvent.change(auto,{target:{value:"1.1"}});
  expect(auto).toBeInvalid();
  fireEvent.change(auto,{target:{value:"2"}});
  fireEvent.click(screen.getByRole("button",{name:/Запустить/}));
  const locked = await screen.findByRole("button",{name:"Вывод с 1,30×"});
  expect(locked).toBeDisabled();
  fireEvent(locked,new MouseEvent("pointerdown",{bubbles:true,button:0}));
  fireEvent.click(locked);
  expect(launch).toHaveBeenCalledOnce();
  expect(cashout).not.toHaveBeenCalled();
});

it("omits betting hints and statistics while still rejecting invalid automatic targets", async () => {
  const rules = {...base.settings.rules,cap:15,minCashout:1.2,launchRisk:15};
  vi.spyOn(crash,"state").mockResolvedValue({...base,settings:{...base.settings,rules},
    quota:{used:1,availableAt:null},history:[{...result,ctfCarry:0.74}]});
  render(<CrashGame/>);
  fireEvent.click(await screen.findByLabelText("Автовывод"));
  expect(screen.queryByText(/Вывод от|ставка сгорит|заранее включите|Шанс достичь|Удвоение за|Накоплено для переноса|Полётов за 24 ч/)).toBeNull();
  const target = screen.getByLabelText("Множитель автовывода");
  fireEvent.change(target,{target:{value:"15.01"}});
  expect(target).toBeInvalid();
  fireEvent.change(target,{target:{value:"15"}});
  expect(target).toBeValid();
});

it("remembers sound separately and shows the next available launch",async () => {
  const quota = {used:30,availableAt:new Date(Date.now()+60000).toISOString()};
  vi.spyOn(crash,"state").mockResolvedValue({...base,quota,serverTime:Date.now()});
  const view = render(<CrashGame/>);
  expect(await screen.findByText(/Следующий запуск/)).toBeVisible();
  expect(screen.getByRole("button",{name:/Запустить/})).toBeDisabled();
  const old = localStorage.getItem("lottery_sound_muted");
  fireEvent.click(screen.getByRole("button",{name:"Выключить звук"}));
  view.unmount();
  render(<CrashGame/>);
  fireEvent.click(await screen.findByRole("button",{name:"Включить звук"}));
  expect(screen.getByRole("button",{name:"Выключить звук"})).toBeVisible();
  expect(localStorage.getItem("lottery_sound_muted")).toBe(old);
});

it("shows the last safe multiplier independently of the recorded payout and current ceiling",async () => {
  vi.spyOn(crash,"admin").mockResolvedValue({settings:base.settings,history:[{...result,crashAt:3.72},
    {...result,flight:{...flight,id:"2",cap:125,autoAt:null},crashAt:125.01,multiplier:125.01,outcome:"CRASH",delta:-10}],
    historyInfo:{total:2,pageSize:100,players:[]}});
  render(<CrashAdmin/>);
  expect(await screen.findByText("3,71×")).toBeVisible();
  expect(screen.getByText("Авария на 3,72×")).toBeVisible();
  expect(screen.getByText("125,00×")).toBeVisible();
  expect(screen.getByText("Авария на 125,01×")).toBeVisible();
  expect(screen.getByText("Превышен предел")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Предел полёта, ×"),{target:{value:"250.25"}});
  expect(screen.getByLabelText("Предел полёта, ×")).toBeValid();
  expect(screen.getByText("250,26×")).toBeVisible();
});

it("shows a regular crash above the limit on the student's board and in history", async () => {
  const manual = {...flight,cap:100,autoAt:null,createdAt:new Date().toISOString()};
  const lost: Result = {...result,flight:manual,multiplier:100.01,outcome:"CRASH",delta:-10};
  vi.spyOn(crash,"state").mockResolvedValueOnce({...base,current:manual,serverTime:Date.now()})
    .mockResolvedValue({...base,history:[lost]});
  vi.spyOn(crash,"pulse").mockResolvedValue({ended:true,serverTime:Date.now()});
  render(<CrashGame/>);
  expect(await screen.findByText("Выключен")).toBeVisible();
  expect(screen.queryByText(/Последняя отметка вывода|ставка сгорит|Удвоение/)).toBeNull();
  expect(await screen.findByText("Авария · -10 б.")).toBeVisible();
  expect(screen.getByText("Авария")).toBeVisible();
  expect(screen.queryByText(/Превышен предел/)).toBeNull();
  expect(screen.getByText("Ставка потеряна")).toBeVisible();
});

it("does not replay a previous loss when the next launch is rejected", async () => {
  const previous: Result = {...result,outcome:"CRASH",delta:-10};
  vi.spyOn(crash,"state").mockResolvedValue({...base,history:[previous]});
  vi.spyOn(crash,"launch").mockRejectedValue(new Error("Условия изменились. Ставка не принята, баллы не списаны."));
  render(<CrashGame/>);
  fireEvent.click(await screen.findByRole("button",{name:/Запустить/}));
  expect(await screen.findByRole("alert")).toHaveTextContent("Ставка не принята, баллы не списаны");
  expect(screen.queryByText("Ставка потеряна")).toBeNull();
  expect(screen.getByText("Готова к запуску")).toBeVisible();
});

it("recovers a new instant crash if the launch response is lost", async () => {
  const lost: Result = {...result,outcome:"CRASH",delta:-10,multiplier:1};
  vi.spyOn(crash,"state").mockResolvedValueOnce(base).mockResolvedValue({...base,history:[lost]});
  vi.spyOn(crash,"launch").mockRejectedValue(new Error("Нет связи"));
  render(<CrashGame/>);
  fireEvent.click(await screen.findByRole("button",{name:/Запустить/}));
  expect(await screen.findByText("Авария · -10 б.")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Ставка потеряна")).toBeVisible();
});

it("starts an individual flight and sends only its identifier for cashout", async () => {
  vi.spyOn(crash,"state").mockResolvedValue(base);
  vi.spyOn(crash,"pulse").mockResolvedValue({ended:false,serverTime:Date.now()});
  const launch = vi.spyOn(crash,"launch").mockResolvedValue({...base,current:flight,serverTime:Date.parse(flight.createdAt)+3000});
  const cashout = vi.spyOn(crash,"cashout").mockResolvedValue({...base,history:[result]});
  render(<CrashGame/>);
  fireEvent.click(await screen.findByLabelText("Автовывод"));
  fireEvent.click(screen.getByRole("button",{name:/Запустить/}));
  fireEvent.click(await screen.findByRole("button",{name:/Забрать выигрыш/}));
  expect(launch).toHaveBeenCalledWith({source:"CTF",slot:null,stake:10,autoAt:2,previousRoundId:null,revision:7});
  expect(cashout).toHaveBeenCalledWith("flight1");
  expect(await screen.findByText("Забрано · +5 б.")).toBeVisible();
});

it("resumes a flight and shows the server outcome without another bet", async () => {
  vi.spyOn(crash,"state").mockResolvedValueOnce({...base,current:flight})
    .mockResolvedValue({...base,history:[{...result,outcome:"CRASH",delta:-10}]});
  vi.spyOn(crash,"pulse").mockResolvedValue({ended:true,serverTime:Date.now()});
  render(<CrashGame/>);
  expect(await screen.findByText("Ставка потеряна")).toBeVisible();
  expect(screen.queryByText("Забрать выигрыш")).toBeNull();
});

it("blocks launches and reuses the score picker until the remaining points are applied",async () => {
  const overflow = {id:"abc",version:4,remaining:2,source:"LAB" as const,slot:2,
    targets:[{source:"LAB" as const,slot:1,amount:2}]};
  vi.spyOn(crash,"state").mockResolvedValue({...base,overflow});
  const move = vi.spyOn(crash,"transfer").mockResolvedValue({...base,blocked:"Завершите раздачу в блэкджеке"});
  render(<CrashGame/>);
  fireEvent.click(await screen.findByText("ЛР 1"));
  expect(move).toHaveBeenCalledWith(overflow,overflow.targets[0]);
  expect(await screen.findByRole("button",{name:/Запустить/})).toBeDisabled();
});

it("keeps unsaved settings when filtering and sorting completed flights",async () => {
  const data = {settings:base.settings,history:[result],historyInfo:{total:1,pageSize:100,
    players:[{id:"a",name:"Анна",groupId:"g",groupName:"104"}]}};
  const load = vi.spyOn(crash,"admin").mockResolvedValue(data);
  render(<CrashAdmin/>);
  const risk = await screen.findByRole("slider",{name:/Авария при старте/});
  fireEvent.change(risk,{target:{value:"25"}});
  fireEvent.change(screen.getByLabelText("Исход игры"),{target:{value:"MANUAL"}});
  await waitFor(() => expect(screen.getByLabelText("Сортировка истории")).toBeEnabled());
  fireEvent.change(screen.getByLabelText("Сортировка истории"),{target:{value:"STAKE_DESC"}});
  await waitFor(() => expect(load).toHaveBeenLastCalledWith("?order=STAKE_DESC&outcome=MANUAL"));
  expect(risk).toHaveValue("25");
});
