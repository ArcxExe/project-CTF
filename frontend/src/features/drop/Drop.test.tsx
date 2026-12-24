import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaultLook, drop, names, type Box, type State, type Result, type Win } from "./api";
import { classifyDropOutcome, solveDropTickTimes } from "./dropAudio";
import { useArtwork } from "./Crate";
import { DropLink } from "./DropLink";
import { LiveFeed } from "./LiveFeed";
import { useAuthStore } from "@/features/auth/model/authStore";
import DropAdmin from "./DropAdmin";
import DropPage from "./DropPage";

const box:Box = {id:"ice",title:"Северное сияние",price:2,source:"LAB",theme:"ICE",active:true,replaceGrade:false,
  odds:{LAB_MAX:4000,KT_MAX:6000}};
const config = {revision:4,enabled:true,cases:[box]};
const state:State = {config,blocked:null,history:[],balances:{ctf:31,examScore:null,
  labs:[{slot:1,label:"ЛР 1",current:0,max:10,accepted:false},{slot:2,label:"ЛР 2",current:9,max:12,accepted:true}],
  kts:[{slot:1,label:"КТ 1",current:2,max:20,selectableForAdd:true}]}};
const result:Result = {...box,sourceSlot:2,id:71,prize:"KT_MAX",pending:true,openedAt:"2026-12-16T12:00:00Z",
  oldGrade:null,newGrade:null,lost:0,gained:0,target:null};
beforeEach(()=>{
  vi.spyOn(drop,"state").mockResolvedValue(state);
  vi.spyOn(drop,"feed").mockResolvedValue({enabled:true,revision:4,wins:[
    {id:13,theme:"ICE",title:"Призма",player:"student1",prize:"EXAM_5"},
  ]});
});
afterEach(()=>{vi.restoreAllMocks();});

it("hides disabled cases from students and retains the admin entry", async ()=>{
  const access = vi.spyOn(drop,"access").mockResolvedValue({enabled:false,pending:false});
  const view = render(<MemoryRouter><DropLink/></MemoryRouter>);
  await waitFor(()=>expect(access).toHaveBeenCalled());
  expect(screen.queryByText("Кейсы")).toBeNull();
  view.rerender(<MemoryRouter><DropLink admin/></MemoryRouter>);
  expect(screen.getByText("Кейсы")).toBeVisible();
});

it("shows the public win, confirms payment and waits for a KT choice",async ()=>{
  const open = vi.spyOn(drop,"open").mockResolvedValue({...state,history:[result]});
  const choose = vi.spyOn(drop,"choose").mockResolvedValue({...state,history:[{...result,pending:false,target:1,gained:18}]});
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  expect(await screen.findByRole("button",{name:/student1/})).toBeVisible();
  fireEvent.click(screen.getByText(box.title));
  expect(screen.getByText("40%")).toBeVisible();
  fireEvent.click(screen.getByText(/Открыть за/));
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Подтвердить открытие"));
  expect(open).toHaveBeenCalledWith({id:"ice",revision:4,funding:[{slot:2,balance:9}],previous:null,count:1});
  fireEvent.click(await screen.findByText("Пропустить анимацию"));
  fireEvent.click(screen.getByText("КТ 1"));
  fireEvent.click(screen.getByText("Зачесть КТ 1"));
  expect(choose).toHaveBeenCalledWith(71,1,0);
  expect(await screen.findByText(/Зачтено · \+18 б/)).toBeVisible();
});

it("restores choices even after the case is removed and offers only eligible targets",async ()=>{
  vi.mocked(drop.state).mockResolvedValue({...state,config:{...config,cases:[]},
    history:[{...result,prize:"LAB_ONE"}]});
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  expect((await screen.findByText("ЛР 1")).closest("button")).toBeDisabled();
  fireEvent.click(screen.getByText("ЛР 2"));
  expect(screen.getByText("Обнулить ЛР 2")).toBeEnabled();
});

it("allows full marks for a lab that lacks acceptance", async ()=>{
  vi.mocked(drop.state).mockResolvedValue({...state,balances:{...state.balances!,
    labs:state.balances!.labs.map(w=>({...w,current:w.max}))},history:[{...result,prize:"LAB_MAX"}]});
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  expect((await screen.findByText("ЛР 2")).closest("button")).toBeDisabled();
  fireEvent.click(screen.getByText("ЛР 1"));
  expect(screen.getByText("Зачесть ЛР 1")).toBeEnabled();
});

it("keeps draft values while editing a design, supports cancel and saves the selected design",async ()=>{
  vi.spyOn(drop,"config").mockResolvedValue(config);
  const save = vi.spyOn(drop,"save").mockResolvedValue(config);
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Изменить"));
  fireEvent.change(screen.getByDisplayValue(box.title),{target:{value:"Легенда"}});
  fireEvent.click(screen.getByText("Оформление"));
  fireEvent.click(screen.getByText("Сейф"));
  fireEvent.click(screen.getByText("Отмена"));
  fireEvent.click(screen.getByText("Оформление"));
  expect(screen.getByRole("button",{name:"Кейс"})).toHaveAttribute("aria-pressed","true");
  fireEvent.click(screen.getByText("Сундук"));
  fireEvent.click(screen.getByText("Латунь"));
  fireEvent.click(screen.getByText("Кристалл"));
  fireEvent.click(screen.getByLabelText("Шалфей"));
  fireEvent.click(screen.getByText("Готово"));
  fireEvent.click(screen.getByText("Применить"));
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(save).toHaveBeenCalledWith({...config,cases:[{...box,title:"Легенда",theme:"MINT",
    appearance:{...defaultLook,model:"CHEST",trim:"BRASS",emblem:"GEM"}}]});
  await screen.findByText("Сохранено");
});

it("loads a saved image, rejects unsupported files, adjusts and removes artwork",async ()=>{
  const illustrated = {...box,appearance:{...defaultLook,imageId:"old"}};
  vi.spyOn(drop,"config").mockResolvedValue({...config,cases:[illustrated]});
  vi.spyOn(drop,"artwork").mockResolvedValue({data:"dGVzdA=="});
  const save = vi.spyOn(drop,"save").mockResolvedValue(config);
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Изменить"));
  fireEvent.click(screen.getByText("Оформление"));
  const dialog = screen.getByRole("dialog");
  await waitFor(()=>expect(dialog.querySelector("image")).toHaveAttribute("href","data:image/png;base64,dGVzdA=="));
  fireEvent.change(screen.getByLabelText("Файл изображения"),{target:{files:[new File(["test"],"test.svg",{type:"image/svg+xml"})]}});
  expect(await screen.findByRole("alert")).toHaveTextContent("PNG");
  fireEvent.click(screen.getByText("Вместо кейса"));
  fireEvent.change(screen.getByLabelText("Масштаб"),{target:{value:125}});
  expect(dialog.querySelector("image")).toHaveAttribute("width","400");
  fireEvent.click(screen.getByLabelText("Удалить картинку"));
  expect(dialog.querySelector("image")).toBeNull();
  fireEvent.click(screen.getByText("Готово"));
  fireEvent.click(screen.getByText("Применить"));
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(save).toHaveBeenCalledWith({...config,cases:[{...box,appearance:{...defaultLook,upload:null,imageId:null}}]});
  await screen.findByText("Сохранено");
});

it("divides only the remaining hundredths, keeps manual fields and reindexes after deleting points",async ()=>{
  vi.spyOn(drop,"config").mockResolvedValue({...config,cases:[{...box,fixedOdds:["LAB_MAX"]}]});
  const save = vi.spyOn(drop,"save").mockResolvedValue(config);
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Изменить"));
  const divide=screen.getByText("Разделить шансы поровну");
  const lab=screen.getByLabelText("Шанс · "+names.LAB_MAX);
  const kt=screen.getByLabelText("Шанс · "+names.KT_MAX);
  fireEvent.change(lab,{target:{value:"25.01"}});
  fireEvent.click(divide);
  expect(kt).toHaveValue(74.99);
  fireEvent.click(screen.getByText("Добавить баллы"));
  fireEvent.click(screen.getByText("Добавить баллы"));
  fireEvent.change(screen.getAllByLabelText("Шанс, %")[1],{target:{value:"12.5"}});
  fireEvent.click(screen.getByLabelText("Удалить награду 1"));
  fireEvent.click(screen.getByLabelText(names.EXAM_3));
  fireEvent.click(divide);
  expect(screen.getByLabelText("Шанс, %")).toHaveValue(12.5);
  expect(kt).toHaveValue(31.25);
  expect(screen.getByLabelText("Шанс · "+names.EXAM_3)).toHaveValue(31.24);
  fireEvent.change(lab,{target:{value:"87.49"}});
  expect(divide).toBeDisabled();
  fireEvent.change(lab,{target:{value:""}});
  fireEvent.click(divide);
  expect(lab).toHaveValue(29.17);
  fireEvent.click(screen.getByText("Применить"));
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(save.mock.calls[0][0].cases[0].points?.[0]).toMatchObject({weight:1250,fixed:true});
  await screen.findByText("Сохранено");
});

it("keeps per-option icons and a custom body color through both editors",async ()=>{
  vi.spyOn(drop,"config").mockResolvedValue(config);
  const save=vi.spyOn(drop,"save").mockResolvedValue(config);
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Изменить"));
  fireEvent.click(screen.getByText("Оформление"));
  fireEvent.change(screen.getByLabelText("Цвет корпуса HEX"),{target:{value:"207AD4"}});
  fireEvent.click(screen.getByText("Готово"));
  fireEvent.click(screen.getByLabelText("Иконка · "+names.LAB_MAX));
  fireEvent.click(screen.getByLabelText("Корона"));
  fireEvent.click(screen.getByText("Круг"));
  fireEvent.click(screen.getByText("Готово"));
  fireEvent.click(screen.getByText("Добавить баллы"));
  fireEvent.click(screen.getByLabelText(/Иконка · \+1 б. ЛР/));
  fireEvent.click(screen.getByText("Текст"));
  fireEvent.change(screen.getByLabelText("Текст иконки"),{target:{value:"ЛР"}});
  fireEvent.click(screen.getByText("Готово"));
  fireEvent.click(screen.getByText("Разделить шансы поровну"));
  fireEvent.click(screen.getByText("Применить"));
  fireEvent.click(screen.getByText("Сохранить настройки"));
  const saved=save.mock.calls[0][0].cases[0];
  expect(saved.appearance?.paint).toBe("#207AD4");
  expect(saved.icons?.LAB_MAX).toMatchObject({symbol:"CROWN",shape:"ROUND"});
  expect(saved.points?.[0].icon).toMatchObject({symbol:"TEXT",text:"ЛР"});
  await screen.findByText("Сохранено");
});

it("reframes a saved image without overwriting its draft on cancel",async ()=>{
  const icon = {symbol:"IMAGE",imageId:"saved",shape:"ROUND" as const,size:80,ink:"#ffffff",background:"#123456"};
  vi.spyOn(drop,"config").mockResolvedValue({...config,cases:[{...box,icons:{LAB_MAX:icon}}]});
  vi.spyOn(drop,"artwork").mockResolvedValue({data:"YWJj"});
  const source = vi.spyOn(drop,"iconSource").mockResolvedValue({data:"ZGVm",crop:{zoom:150,x:25,y:80}});
  const save = vi.spyOn(drop,"save").mockResolvedValue(config);
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Изменить"));
  fireEvent.click(screen.getByLabelText("Иконка · "+names.LAB_MAX));
  fireEvent.click(screen.getByText("Обрезать"));
  expect(await screen.findByLabelText("Масштаб картинки")).toHaveValue("150");
  fireEvent.click(screen.getByText("Вписать"));
  fireEvent.click(screen.getByText("Отмена"));
  fireEvent.click(screen.getByText("Обрезать"));
  fireEvent.change(await screen.findByLabelText("Масштаб картинки"),{target:{value:"240"}});
  fireEvent.keyDown(screen.getByLabelText("Положение картинки"),{key:"ArrowRight",shiftKey:true});
  fireEvent.click(screen.getByText("Применить кадр"));
  fireEvent.click(screen.getByText("Обрезать"));
  expect(screen.getByLabelText("Масштаб картинки")).toHaveValue("240");
  expect(source).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText("Сбросить"));
  fireEvent.click(screen.getByText("Отмена"));
  fireEvent.click(screen.getByText("Готово"));
  fireEvent.click(screen.getByText("Применить"));
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(save.mock.calls[0][0].cases[0].icons?.LAB_MAX).toEqual({
    ...icon,upload:"ZGVm",imageId:null,crop:{zoom:240,x:35,y:80},
  });
  await screen.findByText("Сохранено");
});

it("lets a teacher override a group exclusion for one student",async ()=>{
  vi.spyOn(drop,"config").mockResolvedValue({...config,policy:{mode:"ALL",groups:[],studentRules:{}}});
  vi.spyOn(drop,"roster").mockResolvedValue({groups:[{id:"g",name:"104"}],
    students:[{id:"abc",name:"Пётр Тестов",groupId:"g",username:"tester"}]});
  const save=vi.spyOn(drop,"save").mockResolvedValue(config);
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Доступ к кейсам"));
  fireEvent.click(await screen.findByText("Все, кроме выбранных групп"));
  fireEvent.click(screen.getByRole("button",{name:"104"}));
  fireEvent.change(screen.getByLabelText("Поиск студента для настройки доступа"),{target:{value:"петр"}});
  expect(screen.getByText("Нет доступа")).toBeVisible();
  fireEvent.click(screen.getByText("Разрешить"));
  expect(screen.getByText("Есть доступ")).toBeVisible();
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(save.mock.calls[0][0].policy).toEqual({mode:"EXCLUDE",groups:["g"],studentRules:{abc:"ALLOW"}});
  await screen.findByText("Сохранено");
});

it("keeps the last known case access on a failed refresh and recovers online", async () => {
  const access = vi.spyOn(drop, "access")
    .mockResolvedValueOnce({ enabled: true, pending: false })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ enabled: false, pending: true });
  render(<MemoryRouter><DropLink /></MemoryRouter>);
  await screen.findByText("Кейсы");
  fireEvent.focus(window);
  await waitFor(() => expect(access).toHaveBeenCalledTimes(2));
  expect(screen.getByText("Кейсы")).toBeVisible();
  fireEvent(window, new Event("online"));
  expect(await screen.findByText("Завершить выбор награды")).toBeVisible();
});

it("keeps a route to unfinished rewards when new openings are blocked",async ()=>{
  vi.spyOn(drop,"access").mockResolvedValue({enabled:false,pending:true});
  render(<MemoryRouter><DropLink/></MemoryRouter>);
  expect(await screen.findByText("Завершить выбор награды")).toBeVisible();
  expect(screen.queryByText("Кейсы")).toBeNull();
});

it("closes the catalog when a group change revokes access without editing the cases",async ()=>{
  vi.mocked(drop.feed).mockResolvedValue({enabled:false,revision:4,wins:[]});
  vi.mocked(drop.state).mockResolvedValueOnce(state).mockResolvedValue({...state,
    config:{...config,enabled:false,cases:[]},balances:null});
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  await waitFor(()=>expect(drop.state).toHaveBeenCalledTimes(2));
  expect(screen.queryByText(box.title)).toBeNull();
});

it("checks percentage totals and saves a per-case grade policy",async ()=>{
  vi.spyOn(drop,"config").mockResolvedValue(config);
  const save = vi.spyOn(drop,"save").mockResolvedValue(config);
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Изменить"));
  fireEvent.click(screen.getByLabelText(names.EXAM_3));
  expect(screen.getByText("Применить")).toBeDisabled();
  fireEvent.click(screen.getByText("Разделить шансы поровну"));
  fireEvent.click(screen.getByText("Разрешить понижение оценки за экзамен"));
  fireEvent.click(screen.getByText("Применить"));
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(save).toHaveBeenCalledWith({...config,cases:[{...box,replaceGrade:true,odds:{LAB_MAX:3334,KT_MAX:3333,EXAM_3:3333}}]});
  await screen.findByText("Сохранено");
});

it("charges once, animates six items together and restores the first unresolved choice",async ()=>{
  const ctfBox: Box = {...box,source:"CTF",price:5,odds:{LAB_MAX:5000},points:[{prize:"SUB_CTF",amount:5,weight:5000}]};
  const history:Result[] = Array.from({length:6},(_,i)=>({...result,id:6-i,batchId:"batch",prize:i===5?"LAB_MAX":"SUB_CTF",
    amount:i===5?null:5,pending:i===5}));
  vi.mocked(drop.state).mockResolvedValue({...state,config:{...config,cases:[ctfBox]}});
  const open = vi.spyOn(drop,"open").mockResolvedValue({...state,history});
  const choose = vi.spyOn(drop,"choose").mockResolvedValue({...state,history:history.map(r=>({...r,pending:false}))});
  const {container}=render(<MemoryRouter><DropPage/></MemoryRouter>);
  fireEvent.click(await screen.findByText(box.title));
  fireEvent.click(screen.getByText("×6"));
  fireEvent.click(screen.getByText("Открыть за 30 б. CTF"));
  fireEvent.click(screen.getByText("Подтвердить открытие"));
  await screen.findByText("Пропустить анимацию");
  expect(open).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledWith({id:"ice",revision:4,funding:undefined,previous:null,count:6});
  expect(container.querySelectorAll(".drop-reel")).toHaveLength(6);
  fireEvent.click(screen.getByText("Пропустить анимацию"));
  fireEvent.click(screen.getByText("ЛР 1"));
  fireEvent.click(screen.getByText("Зачесть ЛР 1"));
  expect(choose).toHaveBeenCalledWith(1,1,0);
  expect(await screen.findByText("Итоги открытия")).toBeVisible();
});

it("disables unaffordable batches and displays penalties in Live",async ()=>{
  vi.mocked(drop.feed).mockResolvedValue({enabled:true,revision:4,wins:[
    {id:31,title:"Поляна",theme:"MINT",prize:"SUB_KT",amount:1.75,player:"alice"},
  ]});
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  expect(await screen.findByRole("button",{name:/−1,75 б. КТ · alice/})).toBeVisible();
  fireEvent.click(screen.getByText(box.title));
  fireEvent.click(screen.getByText("×5"));
  expect(screen.getByText("Открыть за 10 б. ЛР")).toBeDisabled();
});

it("saves two independent amounts for one category",async ()=>{
  vi.spyOn(drop,"config").mockResolvedValue(config);
  const save = vi.spyOn(drop,"save").mockResolvedValue(config);
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Изменить"));
  fireEvent.click(screen.getByText("Добавить баллы"));
  fireEvent.click(screen.getByText("Добавить баллы"));
  fireEvent.change(screen.getAllByLabelText("Баллы")[1],{target:{value:"3.5"}});
  fireEvent.click(screen.getByText("Разделить шансы поровну"));
  fireEvent.click(screen.getByText("Применить"));
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(save.mock.calls[0][0].cases[0].points).toEqual([
    {prize:"ADD_LAB",amount:1,weight:2500},{prize:"ADD_LAB",amount:3.5,weight:2500},
  ]);
  await screen.findByText("Сохранено");
});

it("resumes a partial award after refresh with the amount already distributed",async ()=>{
  const row:Result = {...result,prize:"ADD_LAB",amount:5,gained:3,allocations:[{slot:2,delta:3}]};
  vi.mocked(drop.state).mockResolvedValue({...state,history:[row]});
  const choose = vi.spyOn(drop,"choose").mockResolvedValue({...state,history:[{...row,pending:false,gained:5}]});
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  expect(await screen.findByText(/Осталось 2 б/)).toBeVisible();
  fireEvent.click(screen.getByText("ЛР 1"));
  fireEvent.click(screen.getByText("Начислить на ЛР 1"));
  expect(choose).toHaveBeenCalledWith(71,1,3);
  await screen.findByText("К каталогу");
});

it("combines labs in the chosen order and previews the exact partial debit",async ()=>{
  const balances = {...state.balances!,labs:[
    {slot:1,label:"ЛР 1",current:9.5,max:10,accepted:true},
    {slot:6,label:"ЛР 6",current:28,max:28,accepted:true},
    {slot:8,label:"ЛР 8",current:22,max:22,accepted:true},
  ]};
  vi.mocked(drop.state).mockResolvedValue({...state,balances,config:{...config,cases:[{...box,price:32.25}]}});
  const open = vi.spyOn(drop,"open").mockResolvedValue({...state,history:[result]});
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  fireEvent.click(await screen.findByText(box.title));
  fireEvent.click(screen.getByText("ЛР 8"));
  expect(screen.getByText("Открыть за 32,25 б. ЛР")).toBeDisabled();
  fireEvent.click(screen.getByText("ЛР 6"));
  fireEvent.click(screen.getByText("Открыть за 32,25 б. ЛР"));
  expect(screen.getByText("Списание снимет зачёт по ЛР 8")).toBeVisible();
  expect(screen.getByText("28 → 17,75 б.")).toBeVisible();
  expect(screen.queryByText("Списание снимет зачёт по ЛР 6")).toBeNull();
  fireEvent.click(screen.getByText("Подтвердить открытие"));
  expect(open).toHaveBeenCalledWith({id:"ice",revision:4,previous:null,count:1,
    funding:[{slot:8,balance:22},{slot:6,balance:28}]});
  await screen.findByText("Пропустить анимацию");
});

it("appends unselected work without changing the debit priority on select all",async ()=>{
  const balances = {...state.balances!,labs:state.balances!.labs.map(w=>({...w,current:6}))};
  vi.mocked(drop.state).mockResolvedValue({...state,balances});
  const open = vi.spyOn(drop,"open").mockResolvedValue({...state,history:[result]});
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  fireEvent.click(await screen.findByText(box.title));
  fireEvent.click(screen.getByText("ЛР 2"));
  fireEvent.click(screen.getByText("Выбрать все"));
  fireEvent.click(screen.getByText("Открыть за 2 б. ЛР"));
  fireEvent.click(screen.getByText("Подтвердить открытие"));
  expect(open).toHaveBeenCalledWith(expect.objectContaining({funding:[{slot:2,balance:6}]}));
  await screen.findByText("Пропустить анимацию");
});

it("dismisses stale confirmation on return when the balance changed in another tab",async ()=>{
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  fireEvent.click(await screen.findByText(box.title));
  fireEvent.click(screen.getByText("Открыть за 2 б. ЛР"));
  expect(screen.getByText("Подтвердить открытие")).toBeVisible();
  vi.mocked(drop.state).mockResolvedValue({...state,balances:{...state.balances!,
    labs:state.balances!.labs.map(w=>({...w,current:0}))}});
  fireEvent(window,new Event("focus"));
  await waitFor(()=>expect(screen.queryByText("Подтвердить открытие")).toBeNull());
  expect(screen.getByText("Открыть за 2 б. ЛР")).toBeDisabled();
});

it("explains when another game prevents applying a pending reward",async ()=>{
  vi.mocked(drop.state).mockResolvedValue({...state,history:[result],blocked:"Завершите полёт в «Ракете»"});
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  expect(await screen.findByText("Завершите полёт в «Ракете»")).toBeVisible();
  expect(screen.getByText("КТ 1").closest("button")).toBeDisabled();
  vi.mocked(drop.state).mockResolvedValue({...state,history:[result]});
  fireEvent(window,new Event("focus"));
  await waitFor(()=>expect(screen.getByText("КТ 1").closest("button")).toBeEnabled());
});

it("shows totals by category and recalculates available KT for a batch",async ()=>{
  const balances = {...state.balances!,kts:[{slot:1,label:"КТ 1",current:1.1,max:10,selectableForAdd:true},
    {slot:2,label:"КТ 2",current:3.1,max:10,selectableForAdd:true}]};
  vi.mocked(drop.state).mockResolvedValue({...state,balances,config:{...config,cases:[{...box,source:"KT",price:2.1}]}});
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Баланс"));
  for (const value of ["9 б.","4,2 б.","31 б."]) expect(screen.getByText(value)).toBeVisible();
  fireEvent.click(screen.getByLabelText("Закрыть"));
  fireEvent.click(screen.getByText(box.title));
  expect(screen.queryByText("ЛР 2")).toBeNull();
  fireEvent.click(screen.getByText("Выбрать все"));
  fireEvent.click(screen.getByText("×2"));
  expect(screen.getByText("Открыть за 4,2 б. КТ")).toBeEnabled();
  fireEvent.click(screen.getByText("КТ 1"));
  expect(screen.getByText("Открыть за 4,2 б. КТ")).toBeDisabled();
});

it("clears the public feed only after admin confirmation without saving drafts",async ()=>{
  useAuthStore.setState({currentUser:{id:"a",role:"admin",backendRole:"ADMIN",fullName:"Admin",email:"a@test.invalid",isBlocked:false}});
  vi.spyOn(drop,"config").mockResolvedValue(config);
  const save = vi.spyOn(drop,"save");
  const clear = vi.spyOn(drop,"clearFeed").mockResolvedValue(undefined);
  const view = render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  try {
    fireEvent.click(await screen.findByText("Включить кейсы для студентов"));
    fireEvent.click(screen.getByText("Очистить Live-ленту"));
    fireEvent.click(screen.getByText("Отмена"));
    expect(clear).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Очистить Live-ленту"));
    fireEvent.click(screen.getByText("Очистить"));
    expect(await screen.findByText("Live-лента очищена")).toBeVisible();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText("Сохранить настройки")).toBeEnabled();
  } finally {
    view.unmount();
    useAuthStore.setState({currentUser:null});
  }
});

it("caches resolved artwork across remounts and retries after failure", async ()=>{
  const artwork = vi.spyOn(drop,"artwork").mockResolvedValue({data:"Y2FjaGVk"});
  const first = renderHook(()=>useArtwork("cache-test-id"));
  await waitFor(()=>expect(first.result.current).toBe("Y2FjaGVk"));
  first.unmount();
  const second = renderHook(()=>useArtwork("cache-test-id"));
  expect(second.result.current).toBe("Y2FjaGVk");
  second.unmount();
  expect(artwork).toHaveBeenCalledTimes(1);

  artwork.mockRejectedValueOnce(new Error("transient"));
  artwork.mockResolvedValueOnce({data:"cmV0cmllZA=="});
  const failed = renderHook(()=>useArtwork("retry-test-id"));
  await waitFor(()=>expect(artwork).toHaveBeenCalledTimes(2));
  expect(failed.result.current).toBeUndefined();
  failed.unmount();
  const retried = renderHook(()=>useArtwork("retry-test-id"));
  await waitFor(()=>expect(retried.result.current).toBe("cmV0cmllZA=="));
  expect(artwork).toHaveBeenCalledTimes(3);
  retried.unmount();
});

it("preserves fractional prices under 1 while typing in DropAdmin", async ()=>{
  vi.spyOn(drop,"config").mockResolvedValue(config);
  const save = vi.spyOn(drop,"save").mockResolvedValue(config);
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Изменить"));
  const price = screen.getByLabelText("Цена");
  fireEvent.change(price,{target:{value:"0"}});
  expect(price).toHaveValue(0);
  expect(price).toHaveDisplayValue("0");
  fireEvent.change(price,{target:{value:"0.5"}});
  expect(price).toHaveValue(0.5);
  expect(price).toHaveDisplayValue("0.5");
  fireEvent.click(screen.getByText("Применить"));
  fireEvent.click(screen.getByText("Сохранить настройки"));
  expect(save).toHaveBeenCalledWith({...config,cases:[{...box,price:0.5}]});
  await screen.findByText("Сохранено");
});

it("navigates via React Router without full page reloads", async ()=>{
  vi.spyOn(drop,"access").mockResolvedValue({enabled:true,pending:false});
  const participantView = render(
    <MemoryRouter initialEntries={["/participant/lottery"]}>
      <Routes>
        <Route path="/participant/lottery" element={<DropLink/>}/>
        <Route path="/participant/drop" element={<div>participant-drop-route</div>}/>
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByText("Кейсы"));
  expect(screen.getByText("participant-drop-route")).toBeVisible();
  participantView.unmount();

  render(
    <MemoryRouter initialEntries={["/admin/lottery"]}>
      <Routes>
        <Route path="/admin/lottery" element={<DropLink admin/>}/>
        <Route path="/admin/drop" element={<div>admin-drop-route</div>}/>
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByText("Кейсы"));
  expect(screen.getByText("admin-drop-route")).toBeVisible();
});

it("auto-saves a newly created case when applying in the editor", async ()=>{
  vi.spyOn(drop,"config").mockResolvedValue({...config,cases:[]});
  const save = vi.spyOn(drop,"save").mockImplementation(async next => ({...next,revision:next.revision+1}));
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Создать кейс"));
  fireEvent.change(screen.getByLabelText("Название"),{target:{value:"Новый кейс"}});
  fireEvent.click(screen.getByLabelText(names.EXAM_5));
  fireEvent.click(screen.getByText("Разделить шансы поровну"));
  fireEvent.click(screen.getByText("Применить"));
  await screen.findByText("Сохранено");
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][0].cases).toHaveLength(1);
  expect(save.mock.calls[0][0].cases[0]).toMatchObject({title:"Новый кейс",odds:{EXAM_5:10000}});
  expect(screen.getByText("Сохранить настройки")).toBeDisabled();
});

it("keeps a created case as a draft when auto-save fails and skips saving on cancel", async ()=>{
  vi.spyOn(drop,"config").mockResolvedValue({...config,cases:[]});
  const save = vi.spyOn(drop,"save").mockRejectedValueOnce(new Error("Сбой сети"));
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Создать кейс"));
  fireEvent.change(screen.getByLabelText("Название"),{target:{value:"Отменённый"}});
  fireEvent.click(screen.getByText("Отмена"));
  expect(save).not.toHaveBeenCalled();

  fireEvent.click(screen.getByText("Создать кейс"));
  fireEvent.change(screen.getByLabelText("Название"),{target:{value:"Черновик"}});
  fireEvent.click(screen.getByLabelText(names.EXAM_5));
  fireEvent.click(screen.getByText("Разделить шансы поровну"));
  fireEvent.click(screen.getByText("Применить"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Сбой сети");
  expect(screen.getByText("Черновик")).toBeVisible();
  expect(screen.getByText("Сохранить настройки")).toBeEnabled();

  save.mockImplementationOnce(async next => ({...next,revision:next.revision+1}));
  fireEvent.click(screen.getByText("Сохранить настройки"));
  await screen.findByText("Сохранено");
  expect(save).toHaveBeenCalledTimes(2);
});

it("remembers drop sound mute separately from the lottery wheel", async ()=>{
  const old = localStorage.getItem("lottery_sound_muted");
  localStorage.removeItem("drop_sound_muted");
  const view = render(<MemoryRouter><DropPage/></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"Выключить звук"}));
  expect(localStorage.getItem("drop_sound_muted")).toBe("true");
  expect(localStorage.getItem("lottery_sound_muted")).toBe(old);
  view.unmount();
  render(<MemoryRouter><DropPage/></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"Включить звук"}));
  expect(screen.getByRole("button",{name:"Выключить звук"})).toBeVisible();
  expect(localStorage.getItem("drop_sound_muted")).toBe("false");
});

it("classifies drop outcomes and generates decelerating tick timestamps", ()=>{
  expect(classifyDropOutcome([result])).toBe("rare");
  expect(classifyDropOutcome([{...result,prize:"EXAM_5"}])).toBe("rare");
  expect(classifyDropOutcome([{...result,prize:"ADD_LAB",amount:2}])).toBe("win");
  expect(classifyDropOutcome([{...result,prize:"EXAM_4",oldGrade:3,newGrade:4}])).toBe("win");
  expect(classifyDropOutcome([{...result,prize:"EXAM_3",oldGrade:4,newGrade:4}])).toBe("penalty");
  expect(classifyDropOutcome([{...result,prize:"EXAM_3",oldGrade:null,newGrade:3}])).toBe("win");
  expect(classifyDropOutcome([{...result,prize:"SUB_CTF",amount:5}])).toBe("penalty");
  expect(classifyDropOutcome([{...result,prize:"SUB_KT",amount:5},{...result,prize:"LAB_MAX"}])).toBe("rare");

  const ticks = solveDropTickTimes(2800);
  expect(ticks).toHaveLength(19);
  for (let i = 1; i < ticks.length; i++) {
    expect(ticks[i]).toBeGreaterThanOrEqual(ticks[i - 1]);
  }
  const firstGap = ticks[1] - ticks[0];
  const lastGap = ticks[ticks.length - 1] - ticks[ticks.length - 2];
  expect(lastGap).toBeGreaterThan(firstGap * 3);
});

it("auto-generates varied icons for all non-image items and inside the icon editor", async ()=>{
  const customImage = {symbol:"IMAGE",imageId:"keep-me",shape:"ROUND" as const,size:90,ink:"#ffffff",background:"#123456"};
  vi.spyOn(drop,"config").mockResolvedValue({...config,cases:[{...box,icons:{LAB_MAX:customImage}}]});
  const save = vi.spyOn(drop,"save").mockImplementation(async next => ({...next,revision:next.revision+1}));
  render(<MemoryRouter><DropAdmin/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Изменить"));
  fireEvent.click(screen.getByText("Добавить баллы"));
  fireEvent.click(screen.getByText("Подобрать иконки"));
  fireEvent.click(screen.getByLabelText(/Иконка · \+1 б. ЛР/));
  fireEvent.click(screen.getByText("Случайная"));
  fireEvent.click(screen.getByText("Готово"));
  fireEvent.click(screen.getByText("Разделить шансы поровну"));
  fireEvent.click(screen.getByText("Применить"));
  await screen.findByText("Сохранено");
  const saved = save.mock.calls[0][0].cases[0];
  expect(saved.icons?.LAB_MAX).toEqual(customImage);
  expect(saved.icons?.KT_MAX?.symbol).toBeTruthy();
  expect(saved.icons?.KT_MAX?.ink).toMatch(/^#[a-fA-F0-9]{6}$/);
  expect(saved.icons?.KT_MAX?.background).toMatch(/^#[a-fA-F0-9]{6}$/);
  expect(saved.points?.[0].icon?.symbol).toBeTruthy();
  expect(saved.points?.[0].icon?.ink).toMatch(/^#[a-fA-F0-9]{6}$/);
  expect(saved.points?.[0].icon?.background).toMatch(/^#[a-fA-F0-9]{6}$/);
  expect(saved.points?.[0].icon?.size).toBeGreaterThanOrEqual(40);
  expect(saved.points?.[0].icon?.size).toBeLessThanOrEqual(100);
});

const makeWin = (id: number, player = `player${id}`): Win => ({
  id,
  theme: "ICE",
  title: "Призма",
  player,
  prize: "EXAM_5",
});

function stubTrackLayout(container: HTMLElement) {
  const animateMock = vi.fn(() => {
    const anim = { onfinish: null, oncancel: null, cancel: vi.fn() } as unknown as Animation;
    return anim;
  });
  const track = container.querySelector(".drop-strip-track") as HTMLElement | null;
  if (track) {
    Object.defineProperty(track, "animate", { configurable: true, value: animateMock });
    Object.defineProperty(track, "children", {
      configurable: true,
      get: () => {
        const list = Array.from(track.querySelectorAll(":scope > button"));
        list.forEach((btn, idx) => {
          Object.defineProperty(btn, "offsetLeft", { configurable: true, value: idx * 212 });
          Object.defineProperty(btn, "offsetWidth", { configurable: true, value: 205 });
        });
        return list;
      },
    });
  }
  return { track, animateMock };
}

it("renders initial LiveFeed baseline without animating", () => {
  const { container, rerender } = render(<LiveFeed wins={null} offline={false} />);
  rerender(<LiveFeed wins={[makeWin(10), makeWin(9)]} offline={false} />);
  const { animateMock } = stubTrackLayout(container);
  expect(container.querySelectorAll(".drop-strip button")).toHaveLength(2);
  expect(container.querySelectorAll(".drop-live-enter")).toHaveLength(0);
  expect(animateMock).not.toHaveBeenCalled();
});

it("slides the track, highlights the new card and scrolls back to start on incoming win", () => {
  vi.useFakeTimers();
  try {
    const { container, rerender } = render(<LiveFeed wins={[makeWin(10), makeWin(9)]} offline={false} />);
    const { animateMock } = stubTrackLayout(container);
    const strip = container.querySelector(".drop-strip") as HTMLDivElement;
    const scrollToMock = vi.fn();
    Object.defineProperty(strip, "scrollLeft", { configurable: true, writable: true, value: 300 });
    Object.defineProperty(strip, "scrollTo", { configurable: true, value: scrollToMock });

    rerender(<LiveFeed wins={[makeWin(11, "alice"), makeWin(10), makeWin(9)]} offline={false} />);

    expect(animateMock).toHaveBeenCalledTimes(1);
    expect(animateMock).toHaveBeenCalledWith(
      [{ transform: "translateX(-212px)" }, { transform: "translateX(0px)" }],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    expect(scrollToMock).toHaveBeenCalledWith({ left: 0, behavior: "smooth" });
    const buttons = container.querySelectorAll(".drop-strip button");
    expect(buttons[0]).toHaveAttribute("aria-label", expect.stringContaining("alice"));
    expect(buttons[0]).toHaveClass("drop-live-enter");

    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(container.querySelectorAll(".drop-live-enter")).toHaveLength(0);
  } finally {
    vi.useRealTimers();
  }
});

it("staggers a batch of new wins oldest-first and ends newest-first", () => {
  vi.useFakeTimers();
  try {
    const { container, rerender } = render(<LiveFeed wins={[makeWin(1)]} offline={false} />);
    rerender(<LiveFeed wins={[makeWin(4), makeWin(3), makeWin(2), makeWin(1)]} offline={false} />);

    const labels = () =>
      Array.from(container.querySelectorAll(".drop-strip button")).map((b) => b.getAttribute("aria-label") ?? "");

    expect(labels()[0]).toContain("player2");
    expect(labels()).toHaveLength(2);

    act(() => {
      vi.advanceTimersByTime(260);
    });
    expect(labels()[0]).toContain("player3");
    expect(labels()).toHaveLength(3);

    act(() => {
      vi.advanceTimersByTime(260);
    });
    expect(labels()[0]).toContain("player4");
    expect(labels()).toHaveLength(4);
  } finally {
    vi.useRealTimers();
  }
});

it("pauses incoming wins while hovering and resumes on mouse leave", () => {
  vi.useFakeTimers();
  try {
    const { container, rerender } = render(<LiveFeed wins={[makeWin(1)]} offline={false} />);
    const strip = container.querySelector(".drop-strip") as HTMLDivElement;

    fireEvent.mouseEnter(strip);
    rerender(<LiveFeed wins={[makeWin(2, "hovered_new"), makeWin(1)]} offline={false} />);
    expect(container.querySelectorAll(".drop-strip button")).toHaveLength(1);

    fireEvent.mouseLeave(strip);
    const buttons = container.querySelectorAll(".drop-strip button");
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAttribute("aria-label", expect.stringContaining("hovered_new"));
  } finally {
    vi.useRealTimers();
  }
});

it("clears displayed cards and queued animations when the feed is emptied", () => {
  vi.useFakeTimers();
  try {
    const { container, rerender } = render(<LiveFeed wins={[makeWin(1)]} offline={false} />);
    rerender(<LiveFeed wins={[makeWin(3), makeWin(2), makeWin(1)]} offline={false} />);
    expect(container.querySelectorAll(".drop-strip button")).toHaveLength(2);

    rerender(<LiveFeed wins={[]} offline={false} />);
    expect(container.querySelectorAll(".drop-strip button")).toHaveLength(0);
    expect(screen.getByText("Здесь появятся первые открытия")).toBeVisible();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(container.querySelectorAll(".drop-strip button")).toHaveLength(0);
  } finally {
    vi.useRealTimers();
  }
});

it("polls drop.feed every 2 seconds and highlights a newly arriving win in DropPage", async () => {
  vi.useFakeTimers();
  try {
    const feedSpy = vi
      .mocked(drop.feed)
      .mockResolvedValueOnce({ enabled: true, revision: 4, wins: [makeWin(13, "student1")] })
      .mockResolvedValue({
        enabled: true,
        revision: 4,
        wins: [makeWin(14, "newcomer"), makeWin(13, "student1")],
      });

    const { container } = render(<MemoryRouter><DropPage /></MemoryRouter>);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(feedSpy).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll(".drop-strip button")).toHaveLength(1);
    expect(container.querySelectorAll(".drop-live-enter")).toHaveLength(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(feedSpy).toHaveBeenCalledTimes(2);
    const first = container.querySelectorAll(".drop-strip button")[0];
    expect(first).toHaveAttribute("aria-label", expect.stringContaining("newcomer"));
    expect(first).toHaveClass("drop-live-enter");
  } finally {
    vi.useRealTimers();
  }
});

it("requires confirm button by default even when clicking the same work twice", async () => {
  localStorage.removeItem("drop_quick_confirm");
  try {
    vi.mocked(drop.state).mockResolvedValue({ ...state, history: [{ ...result, prize: "LAB_MAX" }] });
    const choose = vi.spyOn(drop, "choose").mockResolvedValue({ ...state, history: [{ ...result, prize: "LAB_MAX", pending: false, target: 1 }] });
    render(<MemoryRouter><DropPage /></MemoryRouter>);

    const lab1 = await screen.findByText("ЛР 1");
    fireEvent.click(lab1);
    fireEvent.click(lab1);

    expect(choose).not.toHaveBeenCalled();
    expect(screen.queryByText("Нажмите ещё раз для подтверждения")).toBeNull();
    fireEvent.click(screen.getByText("Зачесть ЛР 1"));
    expect(choose).toHaveBeenCalledWith(71, 1, 0);
  } finally {
    localStorage.removeItem("drop_quick_confirm");
  }
});

it("supports optional persisted double-tap confirmation and switches safely between works", async () => {
  localStorage.removeItem("drop_quick_confirm");
  try {
    vi.mocked(drop.state).mockResolvedValue({
      ...state,
      balances: {
        ...state.balances!,
        labs: [
          { slot: 1, label: "ЛР 1", current: 0, max: 10, accepted: false },
          { slot: 2, label: "ЛР 2", current: 5, max: 12, accepted: false },
        ],
      },
      history: [{ ...result, prize: "LAB_MAX" }],
    });
    const choose = vi.spyOn(drop, "choose").mockResolvedValue({
      ...state,
      history: [{ ...result, prize: "LAB_MAX", pending: false, target: 2 }],
    });

    const view = render(<MemoryRouter><DropPage /></MemoryRouter>);
    const toggle = await screen.findByLabelText("Быстрый выбор двойным нажатием");
    expect(toggle).not.toBeChecked();

    fireEvent.click(toggle);
    expect(toggle).toBeChecked();
    expect(localStorage.getItem("drop_quick_confirm")).toBe("true");

    view.unmount();
    render(<MemoryRouter><DropPage /></MemoryRouter>);
    expect(await screen.findByLabelText("Быстрый выбор двойным нажатием")).toBeChecked();

    const lab1 = screen.getByText("ЛР 1");
    const lab2 = screen.getByText("ЛР 2");

    fireEvent.click(lab1);
    expect(choose).not.toHaveBeenCalled();
    expect(screen.getByText("Нажмите ещё раз для подтверждения")).toBeVisible();

    fireEvent.click(lab2);
    expect(choose).not.toHaveBeenCalled();
    expect(lab2.closest("button")).toHaveAttribute("aria-pressed", "true");
    expect(lab1.closest("button")).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(lab2);
    expect(choose).toHaveBeenCalledWith(71, 2, 0);
    await screen.findByText("К каталогу");
  } finally {
    localStorage.removeItem("drop_quick_confirm");
  }
});

it("persists disabling quick confirm and restores manual confirm button flow", async () => {
  localStorage.setItem("drop_quick_confirm", "true");
  try {
    vi.mocked(drop.state).mockResolvedValue({ ...state, history: [{ ...result, prize: "LAB_MAX" }] });
    const choose = vi.spyOn(drop, "choose").mockResolvedValue({ ...state, history: [{ ...result, prize: "LAB_MAX", pending: false, target: 1 }] });
    render(<MemoryRouter><DropPage /></MemoryRouter>);

    const toggle = await screen.findByLabelText("Быстрый выбор двойным нажатием");
    expect(toggle).toBeChecked();

    fireEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(localStorage.getItem("drop_quick_confirm")).toBe("false");

    const lab1 = screen.getByText("ЛР 1");
    fireEvent.click(lab1);
    fireEvent.click(lab1);
    expect(choose).not.toHaveBeenCalled();
  } finally {
    localStorage.removeItem("drop_quick_confirm");
  }
});
