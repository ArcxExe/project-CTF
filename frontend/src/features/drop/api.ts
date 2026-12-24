import { apiRequest } from "@/shared/api/client";
import type { LotteryStakeSource, StudentLotteryBalances } from "@/shared/types/lottery";

export const paints = {
  ICE: ["Сланец","#91a9bd"], VIOLET: ["Вереск","#afa2bc"], EMBER: ["Терракота","#c78e75"],
  MINT: ["Шалфей","#91aa9c"], GOLD: ["Латунь","#c9ac78"], ROSE: ["Пыльная роза","#be9399"],
} as const;
export const names = {
  LAB_MAX:"Максимальный балл и зачёт за ЛР на выбор", KT_MAX:"Максимальный балл и зачёт за КТ на выбор",
  EXAM_5:"5 за экзамен", EXAM_4:"4 за экзамен", EXAM_3:"3 за экзамен",
  LAB_ONE:"Обнуление одной ЛР на выбор", KT_ONE:"Обнуление одной КТ на выбор",
  LAB_ALL:"Обнуление всех ЛР", KT_ALL:"Обнуление всех КТ", BOTH_ALL:"Обнуление всех ЛР и КТ",
};
export const sources = {CTF:"CTF",LAB:"ЛР",KT:"КТ"};
export type Theme = keyof typeof paints;
export type Standard = keyof typeof names;
export type PointPrize = `${"ADD"|"SUB"}_${LotteryStakeSource}`;
export type Crop = {zoom:number;x:number;y:number};
export type IconSource = {data:string;crop:Crop|null};
export type RewardIcon = {
  symbol:string; shape:"SQUARE"|"ROUND"|"DIAMOND"; ink:string; background:string; size:number;
  text?:string|null; imageId?:string|null; upload?:string|null; crop?:Crop|null;
};
export type Points = {prize:PointPrize;amount:number;weight:number;icon?:RewardIcon|null;fixed?:boolean};
export type Prize = Standard | PointPrize;
export type Item = {prize:Prize;amount?:number|null;icon?:RewardIcon|null};
export function label({prize,amount}:Item,short=false) {
  if (prize in names) {
    if (short && prize.endsWith("_MAX")) return (prize==="LAB_MAX"?"ЛР":"КТ")+" на максимум";
    if (short && prize.endsWith("_ONE")) return "Обнуление "+(prize==="LAB_ONE"?"ЛР":"КТ");
    return names[prize as Standard];
  }
  return (prize.startsWith("ADD") ? "+" : "−")+format(amount??0)+" б. "+sources[prize.slice(4) as LotteryStakeSource];
}
export function contents(box:Box): Array<Item & {weight:number}> {
  return [...prizes.filter(p=>box.odds[p]).map(prize=>({prize,weight:box.odds[prize]!,icon:box.icons?.[prize]})),...box.points??[]];
}
export type Appearance = {
  paint?:string|null; model:"CLASSIC"|"CHEST"|"VAULT"; trim:"STEEL"|"BRASS"|"GRAPHITE"; emblem:"CTF"|"STAR"|"GEM"|"NONE";
  placement:"BADGE"|"COVER"; zoom:number; x:number; y:number; imageId?:string|null; upload?:string|null;
};
export const defaultLook:Appearance = {
  model:"CLASSIC",trim:"STEEL",emblem:"CTF",placement:"BADGE",zoom:100,x:0,y:0,
};
export type Box = { id:string; title:string; theme:Theme; appearance?:Appearance|null; source:LotteryStakeSource; active:boolean; price:number;
  icons?:Partial<Record<Standard,RewardIcon>>; fixedOdds?:Standard[];
  replaceGrade:boolean; odds:Partial<Record<Standard,number>>; points?:Points[] };
export type Policy = {mode:"ALL"|"INCLUDE"|"EXCLUDE"|"PERSONAL";groups:string[];studentRules:Partial<Record<string,"ALLOW"|"DENY">>};
export type Roster = {groups:{id:string;name:string}[];students:{id:string;name:string;username:string|null;groupId:string|null}[]};
export type Config = { revision:number; enabled:boolean; cases:Box[]; policy?:Policy|null };
export type Funding = {slot:number; balance:number};
export type Win = Item & {id:number; title:string; theme:Theme; player:string};
export type Result = Omit<Win,"player"> & Pick<Box,"source"|"price"> & { openedAt:string; sourceSlot:number|null;
  batchId?:string|null; allocations?:{slot:number;delta:number}[]; charges?:{slot:number;amount:number}[];
  target:number|null; pending:boolean; lost:number; gained:number; oldGrade:number|null; newGrade:number|null };
export type State = {config:Config; balances:StudentLotteryBalances|null; history:Result[]; blocked:string|null};
type Feed = {enabled:boolean; revision:number; wins:Win[]};
const url = "/api/lottery/drop";
const admin = "/api/admin/lottery/drop";
export const drop = {
  artwork: (id:string) => apiRequest<{data:string}>(url+"/artwork/"+id),
  iconSource: (id:string) => apiRequest<IconSource>(admin+"/icons/"+id+"/source"),
  roster: () => apiRequest<Roster>(admin+'/roster'),
  config: () => apiRequest<Config>(admin),
  clearFeed: () => apiRequest<void>(admin+"/feed",{method:"DELETE"}),
  save: (config:Config) => apiRequest<Config>(admin,{method:"PUT",body:JSON.stringify(config)}),
  access: (signal?: AbortSignal) => apiRequest<{enabled:boolean;pending:boolean}>(url+"/access", { signal }),
  state: () => apiRequest<State>(url),
  feed: () => apiRequest<Feed>(url+"/feed"),
  open: (body:{id:string;revision:number;previous:number|null;funding?:Funding[];count:number}) =>
    apiRequest<State>(url+"/open",{method:"POST",body:JSON.stringify(body)}),
  choose: (id:number,slot:number,applied=0) => apiRequest<State>(url+"/choose",{method:"POST",body:JSON.stringify({id,slot,applied})}),
};
export const format = (n:number) => n.toLocaleString("ru-RU",{maximumFractionDigits:2});
export const prizes = Object.keys(names) as Standard[];
export const errorText = (e:unknown) => e instanceof Error ? e.message : "Не удалось загрузить данные";
export function details(r: Result) {
  if (r.amount!=null) {
    const used = r.gained+r.lost;
    const parts = (r.allocations??[]).map(a=>(r.prize.endsWith("LAB")?"ЛР ":"КТ ")+a.slot+" "+(a.delta>0?"+":"")+format(a.delta));
    if (r.pending) parts.push("Осталось "+format(r.amount-used)+" б.");
    else if (!parts.length) parts.push(used ? (r.gained?"Начислено ":"Списано ")+format(used)+" б." : "Баллы не изменились");
    if (!r.pending && used<r.amount) parts.push("Нет доступных баллов или места для остатка");
    return parts.join(" · ");
  }
  if (r.pending) return "Ожидает выбора работы";
  if (r.prize.endsWith("_MAX")) {
    if (!r.target) return "Все доступные работы уже на максимуме";
    return (r.prize==="LAB_MAX" ? "ЛР " : "КТ ")+r.target+" · Зачтено"+(r.gained ? " · +"+format(r.gained)+" б." : "");
  }
  if (r.prize.startsWith("EXAM")) {
    if (r.oldGrade === r.newGrade) return "Сохранена оценка "+r.newGrade;
    return r.oldGrade == null ? "Выставлена оценка "+r.newGrade : "Оценка "+r.oldGrade+" → "+r.newGrade;
  }
  return (r.target ? (r.prize==="LAB_ONE" ? "ЛР " : "КТ ")+r.target+" · " : "")+
    (r.lost ? "−"+format(r.lost)+" б." : "Баллов для обнуления нет");
}
