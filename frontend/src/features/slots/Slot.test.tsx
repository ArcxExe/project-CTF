import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ApiError } from "@/shared/api/client";
import { SlotGame } from "./SlotGame";
import { SlotAdmin } from "./SlotAdmin";
import { WinShow } from "./WinShow";
import { slots, icons, type State, type Result, type Payouts } from "./api";
import { frameAt, prizeOf, sequence } from "./winSequence";
import { distribution } from "./slotMath";

const limit = {enabled:true,min:1,max:10};
const bonuses = {FRUITS:5,BASKET:8,STARS:10,ORCHARD:40,SEVENS:100};
const base: State = {
  revision:3, enabled:true, limits:{CTF:{enabled:true,min:10,max:100},KT:limit,LAB:limit},
  balances:{ctf:30,labs:[{slot:1,label:"ЛР 1",current:8,max:10,accepted:true}],kts:[],examScore:null},
  lastRoundId:null,ctfCarry:0,blocked:null,history:[],overflow:null,lines:["11111"],bonuses,levels:{superWin:25,megaWin:50,speedPercent:100},
  payouts:{CHERRY:[2,3,6],LEMON:[2,4,8],PLUM:[2,5,10],ORANGE:[3,6,12],GRAPES:[3,7,14],MELON:[4,8,20],STAR:[5,12,30],SEVEN:[7,20,50]},
};
const win: Result = {
  id:"spin1",studentId:"a",source:"CTF",slot:null,createdAt:new Date().toISOString(),stake:10,
  delta:60,remaining:0,ctfCarry:0,transfers:[],
  draw:{line:0,matched:3,multiplier:7,cells:["STAR","SEVEN","PLUM","LEMON","SEVEN","GRAPES","PLUM","SEVEN","MELON",
    "SEVEN","CHERRY","LEMON","MELON","LEMON","GRAPES"]},
};

afterEach(() => {
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.removeItem("dodep.slots.muted");
});

it("shows payouts without exposing odds", async () => {
  vi.spyOn(slots,"state").mockResolvedValue(base);
  render(<SlotGame/>);
  fireEvent.click(await screen.findByText("Выплаты"));
  expect(screen.getByText("50×")).toBeVisible();
  expect(screen.getByText("100×")).toBeVisible();
  expect(screen.getByText("Фруктовый микс")).toBeVisible();
  expect(screen.queryByText(/Вероятность выигрыша/)).toBeNull();
});

it("replaces disabled reels with a notice even with a previous win", async () => {
  vi.spyOn(slots,"state").mockResolvedValue({...base,enabled:false,history:[win]});
  const view = render(<SlotGame/>);
  expect(await screen.findByText("Слоты отключены")).toBeVisible();
  expect(view.container.querySelector(".slot-closed")).toHaveTextContent("Слоты отключены преподавателем");
  expect(screen.queryByLabelText("Барабаны")).toBeNull();
  expect(screen.getByText("Крутить")).toBeDisabled();
  expect(screen.getByText("Победа · 7×")).toBeVisible();
});

it("clears student history and keeps the last round for the next wager",async()=>{
  vi.spyOn(slots,"state").mockResolvedValue({...base,history:[win],lastRoundId:win.id});
  const clear = vi.spyOn(slots,"clearHistory").mockResolvedValue({...base,lastRoundId:win.id});
  const spin = vi.spyOn(slots,"spin").mockResolvedValue(base);
  render(<SlotGame/>);
  fireEvent.click(await screen.findByText("Очистить историю"));
  fireEvent.click(screen.getByText("Отмена"));
  expect(clear).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Очистить историю"));
  fireEvent.click(screen.getByText("Очистить"));
  expect(await screen.findByText("Вращений пока нет")).toBeVisible();
  fireEvent.click(screen.getByText("Крутить"));
  expect(spin).toHaveBeenCalledWith(expect.objectContaining({previousRoundId:win.id}));
});

it("does not celebrate a previous spin from another tab when the server rejects this bet",async()=>{
  const other = {...win,draw:{...win.draw,multiplier:50}};
  vi.spyOn(slots,"state").mockResolvedValueOnce(base).mockResolvedValue({...base,lastRoundId:other.id,history:[other]});
  const spin = vi.spyOn(slots,"spin").mockRejectedValue(new ApiError("Ставка не принята",409));
  render(<SlotGame/>);
  fireEvent.click(await screen.findByText("Крутить"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Ставка не принята");
  expect(screen.queryByLabelText("Показать итог")).toBeNull();
  expect(spin).toHaveBeenCalledOnce();
});

it("requires a refresh before another wager if both the response and balance are unavailable",async()=>{
  vi.spyOn(slots,"state").mockResolvedValueOnce(base).mockRejectedValueOnce(new Error("Сеть")).mockResolvedValue(base);
  vi.spyOn(slots,"spin").mockRejectedValue(new Error("Сеть"));
  render(<SlotGame/>);
  fireEvent.click(await screen.findByText("Крутить"));
  await screen.findByRole("alert");
  expect(screen.getByText("Крутить")).toBeDisabled();
  fireEvent.click(screen.getByText("Обновить"));
  await act(async()=>{});
  expect(screen.getByText("Крутить")).toBeEnabled();
});

it("does not move a wager to another source after a settings change",async()=>{
  const changed = {...base,revision:4,limits:{...base.limits,LAB:{...limit,enabled:false}}};
  vi.spyOn(slots,"state").mockResolvedValueOnce(base).mockResolvedValue(changed);
  render(<SlotGame/>);
  const source = await screen.findByLabelText("Источник баллов");
  fireEvent.change(source,{target:{value:"ЛР 1"}});
  fireEvent.click(screen.getByText("Обновить"));
  await act(async()=>{});
  expect(source).toHaveValue("");
  expect(screen.getByText("Крутить")).toBeDisabled();
  fireEvent.change(source,{target:{value:"CTF"}});
  expect(screen.getByLabelText("Ставка")).toHaveValue(10);
  expect(screen.getByText("Крутить")).toBeEnabled();
});

it("rejects excessive precision in real and preview wagers",async()=>{
  vi.spyOn(slots,"state").mockResolvedValue(base);
  const view = render(<SlotGame/>);
  fireEvent.change(await screen.findByLabelText("Ставка"),{target:{value:"10.00000001"}});
  expect(screen.getByText("Крутить")).toBeDisabled();
  view.unmount();
  vi.spyOn(slots,"admin").mockResolvedValue(admin);
  render(<SlotAdmin/>);
  fireEvent.click(await screen.findByText("Анимации выигрыша"));
  fireEvent.change(screen.getByLabelText("Пробная ставка"),{target:{value:"0.015"}});
  expect(screen.getByText("Предпросмотр")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Пробная ставка"),{target:{value:"0.01"}});
  expect(screen.getByText("Предпросмотр")).toBeEnabled();
});

it("counts small fractional wins upwards through every tier",()=>{
  for (const stake of [.01,.02,.09,.1,1]) {
    const steps = sequence({stake,multiplier:50,jackpot:false},base.levels);
    for (const step of steps) expect(step.to).toBeGreaterThanOrEqual(step.from);
    expect(frameAt(steps,Infinity).amount).toBeCloseTo(stake*50);
  }
});

it("animates one spin and highlights only the paid symbols", async () => {
  vi.useFakeTimers();
  vi.spyOn(slots,"state").mockResolvedValue(base);
  const spin = vi.spyOn(slots,"spin").mockResolvedValue({...base,history:[win]});
  const view = render(<SlotGame/>);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  const button = screen.getByText("Крутить");
  fireEvent.click(button);
  fireEvent.click(button);
  await act(async () => { await vi.advanceTimersByTimeAsync(1700); });
  expect(spin).toHaveBeenCalledTimes(1);
  expect(spin).toHaveBeenCalledWith({source:"CTF",slot:null,stake:10,previousRoundId:null,revision:3});
  expect(view.container.querySelectorAll(".hit")).toHaveLength(3);
  expect(screen.getByText(/Линия 1 · 7× · \+60 б/)).toBeVisible();
});

it("recovers a pending transfer after a lost response and allows it when disabled", async () => {
  vi.spyOn(slots,"state").mockResolvedValueOnce(base).mockResolvedValue({
    ...base,enabled:false,history:[{...win,source:"LAB",slot:1,stake:1,delta:2,remaining:4}],
    overflow:{id:win.id,version:0,remaining:4,source:"LAB",slot:1,targets:[{source:"CTF",slot:null,amount:4}]},
  });
  const spin = vi.spyOn(slots,"spin").mockRejectedValue(new Error("Сеть"));
  render(<SlotGame/>);
  fireEvent.change(await screen.findByLabelText("Источник баллов"),{target:{value:"ЛР 1"}});
  fireEvent.click(screen.getByText("Крутить"));
  expect(await screen.findByRole("dialog")).toHaveTextContent("4 б.");
  expect(spin).toHaveBeenCalledTimes(1);
});

const table = {payouts:base.payouts,bonuses,levels:base.levels,lines:base.lines,
  factors:Object.fromEntries(icons.map(icon=>[icon,[100,100,100]])) as Payouts};
const settings = {version:3,rules:{table,limits:base.limits,enabled:true,winChance:30,lengths:[85,12,3],
    bonusRates:{FRUITS:100,BASKET:50,STARS:20,ORCHARD:2,SEVENS:1},
    symbols:{CHERRY:25,LEMON:20,PLUM:18,ORANGE:14,GRAPES:10,MELON:7,STAR:4,SEVEN:2}}};

const defaults = {...settings.rules,enabled:false};
const admin = {settings,defaults,history:[],historyInfo:{players:[],total:0,pageSize:100}};

it("edits, previews and removes lines before saving, and resets to the server defaults",async()=>{
  vi.spyOn(slots,"admin").mockResolvedValue(admin);
  const save = vi.spyOn(slots,"configure").mockImplementation(async s=>s);
  render(<SlotAdmin/>);
  fireEvent.click(await screen.findByText("Линии выплат"));
  fireEvent.click(screen.getByText("Добавить линию"));
  const cell = (col:number,row:number) => screen.getByLabelText("Барабан "+col+", ряд "+row);
  const choose = (col:number,row:number) => fireEvent.click(cell(col,row));
  expect(screen.getAllByLabelText(/^Барабан /)).toHaveLength(15);
  for (let i=1;i<=5;i++) choose(i,2);
  expect(screen.getByText("Уже есть линия №1")).toBeVisible();
  expect(screen.getByText("Добавить")).toBeDisabled();
  choose(1,2);
  expect(cell(1,2)).toHaveAttribute("aria-pressed","false");
  expect(document.querySelector(".slot-line-editor polyline")).toBeNull();
  choose(1,1); choose(3,3);
  expect(cell(3,2)).toHaveAttribute("aria-pressed","false");
  expect(document.querySelector(".slot-line-editor polyline")).toHaveAttribute("points","50,50 150,150 250,250 350,150 450,150");
  fireEvent.click(screen.getByText("Добавить"));
  fireEvent.click(screen.getByLabelText("Изменить линию 2"));
  choose(5,1);
  fireEvent.click(screen.getByText("Применить"));
  fireEvent.click(screen.getByLabelText("Изменить линию 1"));
  fireEvent.click(screen.getByText("Удалить линию"));
  fireEvent.click(screen.getByText("Удалить"));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("Изменить линию 1"));
  expect(screen.getByText("Удалить линию")).toBeDisabled();
  fireEvent.click(screen.getByText("Отмена"));
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(await screen.findByText("Настройки сохранены")).toBeVisible();
  expect(save.mock.calls[0][0].rules.table.lines).toEqual(["01210"]);
  fireEvent.click(screen.getByText("Сбросить настройки"));
  fireEvent.click(screen.getByText("Сбросить"));
  expect(await screen.findByText("Стандартные настройки восстановлены")).toBeVisible();
  expect(save.mock.calls[1][0].rules.table.lines).toEqual(["11111"]);
});

it("renders historical wins even if their line was deleted",async()=>{
  const previous = {...win,draw:{...win.draw,line:40,highlights:[1,4,7]}};
  vi.spyOn(slots,"state").mockResolvedValue({...base,lines:["00000"],history:[previous]});
  const view = render(<SlotGame/>);
  await screen.findByText("Крутить");
  for (const selector of [".slot-line polyline",".slot-line-mini polyline"]) {
    expect(view.container.querySelector(selector)).toHaveAttribute("points","50,150 150,150 250,150");
  }
  expect(view.container.querySelectorAll(".slot-strip .hit")).toHaveLength(3);
});

it("clears the staff view without replacing unsaved animation settings",async()=>{
  vi.spyOn(slots,"admin").mockResolvedValue({...admin,history:[win],historyInfo:{total:1,pageSize:100,
    players:[{id:"a",name:"Студент",groupId:null,groupName:null}]}});
  const clear = vi.spyOn(slots,"clearAdminHistory").mockResolvedValue(admin);
  const save = vi.spyOn(slots,"configure").mockImplementation(async s=>s);
  render(<SlotAdmin/>);
  fireEvent.click(await screen.findByText("Анимации выигрыша"));
  fireEvent.change(screen.getByLabelText("Скорость анимации"),{target:{value:150}});
  fireEvent.click(screen.getByText("Очистить историю"));
  fireEvent.click(screen.getByText("Очистить"));
  expect(await screen.findByText("Вращений пока нет")).toBeVisible();
  expect(clear).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(await screen.findByText("Настройки сохранены")).toBeVisible();
  expect(save.mock.calls[0][0].rules.table.levels.speedPercent).toBe(150);
});

it.each([50,100,200])("scales the counter and sound cues at %i percent",speedPercent=>{
  const sound = {stage:vi.fn(),tick:vi.fn(),hush:vi.fn()};
  let paint: FrameRequestCallback;
  vi.spyOn(performance,"now").mockReturnValue(0);
  vi.stubGlobal("requestAnimationFrame",(fn:FrameRequestCallback)=>{paint=fn;return 1;});
  const prize = {stake:10,multiplier:50,jackpot:false};
  render(<WinShow prize={prize} levels={{...base.levels,speedPercent}} sound={sound} onDone={vi.fn()}/>);
  act(()=>paint(729*100/speedPercent));
  expect(screen.getByText("Выигрыш")).toBeVisible();
  act(()=>paint(731*100/speedPercent));
  expect(screen.getByText("BIG WIN")).toBeVisible();
  expect(sound.stage).toHaveBeenLastCalledWith("big",speedPercent/100);
});

it("saves global odds and weights, preserving source limits", async () => {
  vi.spyOn(slots,"admin").mockResolvedValue(admin);
  const save = vi.spyOn(slots,"configure").mockImplementation(async s=>s);
  render(<SlotAdmin/>);
  fireEvent.change(await screen.findByRole("slider"),{target:{value:40}});
  expect(screen.queryByRole("spinbutton")).toBeNull();
  fireEvent.click(screen.getByText("Частота комбинаций"));
  fireEvent.change(screen.getByLabelText("Вес · Семёрка"),{target:{value:5}});
  fireEvent.change(screen.getByLabelText("Доля выигрышей · Джекпот"),{target:{value:100}});
  expect(screen.getByText("Сохранить настройки")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Доля выигрышей · Джекпот"),{target:{value:0.05}});
  fireEvent.change(screen.getByLabelText("Частота · Вишня · 4"),{target:{value:30}});
  fireEvent.click(screen.getByText("Выплаты"));
  expect(screen.queryByLabelText("Вес · Семёрка")).toBeNull();
  fireEvent.change(screen.getByLabelText("Выплата · Джекпот"),{target:{value:200}});
  fireEvent.change(screen.getByLabelText("Выплата · Вишня · 3"),{target:{value:15}});
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(await screen.findByText("Настройки сохранены")).toBeVisible();
  expect(save.mock.calls[0][0].rules).toMatchObject({winChance:40,symbols:{SEVEN:5},limits:base.limits,bonusRates:{SEVENS:5}});
  expect(save.mock.calls[0][0].rules.table).toMatchObject({payouts:{CHERRY:[15,3,6]},factors:{CHERRY:[100,30,100]},bonuses:{SEVENS:200}});
});

it("cancels a reset without losing edits and restores every default after confirmation",async()=>{
  vi.spyOn(slots,"admin").mockResolvedValue(admin);
  const save = vi.spyOn(slots,"configure").mockImplementation(async s=>s);
  render(<SlotAdmin/>);
  fireEvent.change(await screen.findByRole("slider"),{target:{value:75}});
  fireEvent.click(screen.getByText("Ставки"));
  fireEvent.change(screen.getAllByLabelText("Минимум")[0],{target:{value:500}});
  fireEvent.click(screen.getByText("Ставки"));
  expect(screen.getByText("Сохранить настройки")).toBeDisabled();
  fireEvent.click(screen.getByText("Сбросить настройки"));
  fireEvent.click(screen.getByText("Отмена"));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole("slider")).toHaveValue("75");
  fireEvent.click(screen.getByText("Сбросить настройки"));
  fireEvent.click(screen.getByText("Сбросить"));
  expect(await screen.findByText("Стандартные настройки восстановлены")).toBeVisible();
  expect(save).toHaveBeenCalledExactlyOnceWith({version:settings.version,rules:defaults});
  expect(screen.getByRole("slider")).toHaveValue("30");
  expect(screen.getByLabelText("Включить слоты на баллы")).not.toBeChecked();
});

it("keeps the same space and precision across 999.99 and 1000",()=>{
  const prize = {stake:10,multiplier:100,jackpot:false};
  const steps = sequence(prize,base.levels);
  const end = steps[steps.length-1].end;
  const sound = {stage:vi.fn(),tick:vi.fn(),hush:vi.fn()};
  let paint: FrameRequestCallback;
  vi.spyOn(performance,"now").mockReturnValue(0);
  vi.stubGlobal("requestAnimationFrame",(fn:FrameRequestCallback)=>{paint=fn;return 1;});
  const {container} = render(<WinShow prize={prize} levels={base.levels} sound={sound} onDone={vi.fn()}/>);
  const digits = container.querySelector(".win-digits")!;
  const reserved = digits.firstElementChild!.textContent;
  act(()=>paint(end-2));
  expect(digits.lastElementChild).toHaveTextContent("999,99");
  act(()=>paint(end));
  expect(digits.lastElementChild).toHaveTextContent(/1\s?000,00/);
  expect(digits.firstElementChild!.textContent).toEqual(reserved);
});

it("normalizes individual weights without changing the global win chance", () => {
  const factors = {...table.factors,SEVEN:[0,0,500]};
  const {chance,bonusChance,invalid} = distribution({...settings.rules,table:{...table,factors}});
  expect(invalid).toBe("");
  expect(chance("SEVEN",0)).toBe(0);
  const line = icons.flatMap(icon=>[0,1,2].map(i=>chance(icon,i)));
  expect([...line,...(["FRUITS","BASKET","STARS","ORCHARD","SEVENS"] as const).map(bonusChance)]
    .reduce((a,b)=>a+b,0)).toBeCloseTo(30);
});

it("counts gross points in stages, pausing on each boundary, and never awards jackpot by amount", () => {
  const prize = {stake:1.25,multiplier:150,jackpot:false};
  const stages = sequence(prize,base.levels);
  expect(sequence({...prize,multiplier:10},base.levels)).toHaveLength(0);
  expect(frameAt(stages,0).amount).toBe(1);
  expect(stages.filter(step=>step.from===step.to).map(s=>[s.tier,s.from])).toEqual([
    ["big",1250],["super",3125],["mega",6250],
  ]);
  for (const step of stages.filter(s=>s.from===s.to)) {
    expect(frameAt(stages,step.start+300).amount).toBe(step.from/100);
  }
  expect(frameAt(stages,Infinity)).toMatchObject({tier:"mega",amount:187.5});
  expect(prizeOf({...win,draw:{...win.draw,bonus:"SEVENS"}}).jackpot).toBe(false);
  const full = prizeOf({...win,draw:{...win.draw,bonus:"SEVENS",cells:Array(15).fill("SEVEN"),multiplier:100}});
  expect(frameAt(sequence(full,base.levels),Infinity).tier).toBe("jackpot");
  expect(frameAt(sequence({...prize,multiplier:25},base.levels),Infinity).tier).toBe("super");
  expect(frameAt(sequence({...prize,multiplier:50},base.levels),Infinity).tier).toBe("mega");
});

it("locks betting until the show ends and postpones the transfer picker",async()=>{
  vi.useFakeTimers();
  vi.spyOn(slots,"state").mockResolvedValue(base);
  vi.spyOn(slots,"spin").mockResolvedValue({...base,history:[{...win,source:"LAB",slot:1,stake:1,draw:{...win.draw,multiplier:75}}],
    overflow:{id:win.id,version:0,remaining:72,source:"LAB",slot:1,targets:[{source:"CTF",slot:null,amount:72}]}});
  render(<SlotGame/>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(0);});
  fireEvent.change(screen.getByLabelText("Источник баллов"),{target:{value:"ЛР 1"}});
  fireEvent.click(screen.getByText("Крутить"));
  await act(async()=>{await vi.advanceTimersByTimeAsync(1700);});
  expect(screen.getByText("Крутить")).toBeDisabled();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByLabelText("Показать итог"));
  await act(async()=>{await vi.advanceTimersByTimeAsync(60);});
  expect(screen.getByText("MEGA WIN")).toBeVisible();
  fireEvent.click(screen.getByLabelText("Закрыть выигрыш"));
  expect(screen.getByRole("dialog")).toHaveTextContent("72 б.");
});

it("shows a full board as a bonus without a payline, including in history", async () => {
  const draw: Result["draw"] = {cells:Array(15).fill("SEVEN"),line:null,matched:15,multiplier:100,
    bonus:"SEVENS",highlights:Array.from({length:15},(_,i)=>i)};
  vi.spyOn(slots,"state").mockResolvedValue({...base,history:[{...win,draw,delta:990}]});
  const view = render(<SlotGame/>);
  expect(await screen.findByText("Джекпот · 100× · +990 б.")).toBeVisible();
  expect(screen.getByText("Победа · 100×")).toBeVisible();
  expect(view.container.querySelectorAll(".hit")).toHaveLength(15);
  expect(screen.queryByText("Проигрыш")).toBeNull();
});

it("mutes queued notes immediately and remembers the switch independently of rocket", async () => {
  const close = vi.fn().mockResolvedValue(undefined);
  const createOscillator = vi.fn(() => { throw new Error("Audio unavailable"); });
  vi.stubGlobal("AudioContext",class { close = close; createOscillator = createOscillator; });
  vi.spyOn(slots,"state").mockResolvedValue(base);
  const spin = vi.spyOn(slots,"spin").mockResolvedValue({...base,history:[win]});
  const old = localStorage.getItem("dodep.rocket.muted");
  const view = render(<SlotGame/>);
  fireEvent.click(await screen.findByText("Крутить"));
  expect(createOscillator).toHaveBeenCalled();
  expect(spin).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByLabelText("Выключить звук"));
  expect(close).toHaveBeenCalledOnce();
  expect(localStorage.getItem("dodep.rocket.muted")).toBe(old);
  view.unmount();
  const restored = render(<SlotGame/>);
  fireEvent.click(await screen.findByLabelText("Включить звук"));
  expect(localStorage.getItem("dodep.slots.muted")).toBe("false");
  restored.unmount();
  expect(close).toHaveBeenCalledTimes(2);
});
