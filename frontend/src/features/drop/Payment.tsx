import { useState } from "react";
import { Check, FlaskConical, ListChecks, Wallet, Flag } from "lucide-react";
import { Modal } from "@/shared/ui/Modal/Modal";
import { format, sources, type Box, type Funding, type Result, type State } from "./api";

type Balances = NonNullable<State["balances"]>;
type Work = Balances["labs"][number] | Balances["kts"][number];
const cents = (amount:number)=>Math.round(amount*100);
const sum = (works:Work[])=>works.reduce((n,w)=>n+cents(w.current),0)/100;

export function BalanceButton({balances}:{balances:Balances}) {
  const [open,show] = useState(false);
  const totals = [
    {name:"Лабораторные работы",value:sum(balances.labs),Icon:FlaskConical},
    {name:"Контрольные точки",value:sum(balances.kts),Icon:ListChecks},
    {name:"CTF",value:balances.ctf,Icon:Flag},
  ];
  return <>
    <button className="drop-wallet" aria-label="Баланс" onClick={()=>show(true)}>
      <Wallet size={18}/>Баланс
    </button>
    {open && <Modal open title="Мои баллы" onClose={()=>show(false)}>
      <div className="drop-totals">
        {totals.map(({name,value,Icon})=><div key={name}>
          <Icon size={20}/><span>{name}</span><b>{format(value)} б.</b>
        </div>)}
        <p>Для оплаты можно объединять баллы нескольких ЛР или нескольких КТ. Тип баллов указан на кейсе.</p>
      </div>
    </Modal>}
  </>;
}

export function usePayment(balances:Balances,box:Box,count:number) {
  const works:Work[] = box.source==="LAB" ? balances.labs : box.source==="KT" ? balances.kts : [];
  const available = works.filter(w=>w.current>0);
  const [slots,setSlots] = useState<number[]>(()=>available.length===1 ? [available[0].slot] : []);
  const selected = slots.flatMap(slot=>available.filter(w=>w.slot===slot));
  const ctf = box.source==="CTF";
  const cost = cents(box.price)*count/100;
  const funds = ctf ? balances.ctf : sum(selected);
  const total = ctf ? balances.ctf : sum(works);
  let due = cents(cost);
  const charges = selected.map(work=>{
    const amount = Math.min(cents(work.current),due);
    due -= amount;
    const remaining = (cents(work.current)-amount)/100;
    const losesCredit = "accepted" in work && work.accepted && remaining+1e-9<work.max*.4;
    return {work,amount:amount/100,remaining,losesCredit};
  }).filter(c=>c.amount>0);
  const funding:Funding[] | undefined = ctf ? undefined :
    charges.map(({work})=>({slot:work.slot,balance:work.current}));
  return {works,available,slots,setSlots,charges,cost,funds,total,funding};
}

type Payment = ReturnType<typeof usePayment>;

export function WorkPicker({payment,busy}:{payment:Payment;busy:boolean}) {
  const {works,available,slots,setSlots,cost,funds,total} = payment;
  const all = available.length===slots.length;
  return <fieldset className="drop-picker" disabled={busy}>
    <legend>С каких работ списать баллы?</legend>
    <div className="drop-pick-title">
      <span>Всего {format(total)} б.</span>
      {!!available.length && <button type="button" onClick={()=>setSlots(prev=>all?[]:
        [...prev,...available.map(w=>w.slot).filter(slot=>!prev.includes(slot))])}>
        {all?"Снять выбор":"Выбрать все"}
      </button>}
    </div>
    <div className="drop-work-grid">
      {works.map(w=>{
        const order = slots.indexOf(w.slot);
        return <button key={w.slot} type="button" aria-pressed={order>=0} disabled={w.current<=0}
          onClick={()=>setSlots(prev=>prev.includes(w.slot)?prev.filter(n=>n!==w.slot):[...prev,w.slot])}>
          <i aria-hidden="true">{order>=0?order+1:""}</i>
          <b>{w.label}</b><span>{format(w.current)} б.</span>
        </button>;
      })}
    </div>
    <div className="drop-pick-total">
      <b>Выбрано {format(funds)} б.</b>
      {funds>=cost ? <span><Check size={16}/>Хватает</span> : <span>Не хватает {format(cost-funds)} б.</span>}
    </div>
    <p>Списываем в порядке выбора и только в пределах цены.</p>
  </fieldset>;
}

export function Breakdown({payment,source}:{payment:Payment;source:Box["source"]}) {
  const {cost,total,charges} = payment;
  return <>
    {charges.length>0 && <div className="drop-breakdown">
      {charges.map(({work,amount,remaining,losesCredit})=><div key={work.slot}>
        <b>{work.label}</b><span>{format(work.current)} → {format(remaining)} б.</span><strong>−{format(amount)} б.</strong>
        {losesCredit && <small className="drop-warning">Списание снимет зачёт по {work.label}</small>}
      </div>)}
    </div>}
    <p>После оплаты останется {format(total-cost)} б. {sources[source]}</p>
  </>;
}

export function receipt(r:Result) {
  if (r.charges?.length) {
    return r.charges.map(c=>sources[r.source]+" "+c.slot+" −"+format(c.amount)+" б.").join(" · ");
  }
  return sources[r.source]+(r.sourceSlot?" "+r.sourceSlot:"")+" −"+format(r.price)+" б.";
}
