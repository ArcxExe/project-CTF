import { useEffect, useState } from "react";
import { useAuthStore } from "@/features/auth/model/authStore";
import { Link } from "react-router-dom";
import { ArrowLeft, EyeOff, Palette, Pencil, Plus, Save, Shuffle, Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";
import { contents, drop, errorText, format, label, names, prizes, sources, type Box, type Config, type Points, type Standard, type Item, type RewardIcon } from "./api";
import { AppearanceEditor } from "./AppearanceEditor";
import { Crate } from "./Crate";
import { DropAccess } from "./DropAccess";
import { Emblem, generateIcon, IconEditor } from "./RewardIcon";
import "./drop.css";

function createBox():Box {
  // The classroom can be served over HTTP on a local network.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]&15)|64;
  bytes[8] = (bytes[8]&63)|128;
  const hex = Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
  const id = [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
  return {id,title:"",theme:"ICE",active:true,source:"CTF",price:10,replaceGrade:false,odds:{}};
}

function Editor({box,apply,close,others}:{box:Box;apply:(value:Box)=>void;close:()=>void;others:Box[]}) {
  const [styling,style] = useState(false);
  const [editingIcon,editIcon] = useState<Standard|number>();
  const [draft,set] = useState(box);
  const [raw,setRaw] = useState<Record<string,string>>({});
  const patch = (change:Partial<Box>)=>set(d=>({...d,...change}));
  function clearRawPrice() {
    setRaw(r=>{
      if (!("price" in r)) return r;
      const next = {...r};
      delete next.price;
      return next;
    });
  }
  const picked = prizes.filter(key=>draft.odds[key]!=null);
  const points = draft.points??[];
  const fixed = draft.fixedOdds??[];
  const items = contents(draft);
  const count = picked.length+points.length;
  const total = items.reduce((n,item)=>n+item.weight,0);
  function changePoint(index:number,change:Partial<Points>) {
    patch({points:points.map((r,i)=>i===index ? {...r,...change} : r)});
  }
  const duplicate = others.some(b=>b.id!==box.id && b.title.trim().toLowerCase()===draft.title.trim().toLowerCase());
  const max = {CTF:100000,LAB:143,KT:400}[draft.source];
  const disabled = !draft.title.trim() || duplicate || !count || total!==10000 ||
    points.some(p=>!p.weight || !p.amount) ||
    picked.some(key=>!draft.odds[key]) || draft.price<=0 || draft.price>max;
  const freeCount = count-fixed.length-points.filter(r=>r.fixed).length;
  const remainder = 10000-fixed.reduce((n,key)=>n+(draft.odds[key]??0),0)
    -points.reduce((n,r)=>n+(r.fixed?r.weight:0),0);
  function balance() {
    if (!freeCount || remainder<freeCount) return;
    let i=0;
    const share = ()=>Math.floor(remainder/freeCount)+Number(i++<remainder%freeCount);
    const odds = {...draft.odds};
    const next = {...raw};
    picked.forEach(key=>{
      if (!fixed.includes(key)) {odds[key]=share(); delete next[key];}
    });
    const distributed = points.map((r,j)=>{
      if(r.fixed) return r;
      delete next["weight"+j];
      return {...r,weight:share()};
    });
    setRaw(next);
    patch({odds,...(points.length?{points:distributed}:{})});
  }
  function removePoint(index:number) {
    const next = {...raw};
    for (const name of ["amount","weight"]) {
      for(let j=index;j<points.length-1;j++) {
        delete next[name+j];
        if (raw[name+(j+1)]!=null) next[name+j]=raw[name+(j+1)];
      }
      delete next[name+(points.length-1)];
    }
    setRaw(next);
    patch({points:points.filter((_,j)=>index!==j)});
  }
  function item(key:Standard|number):Item {
    return typeof key==="number"?points[key]:{prize:key,icon:draft.icons?.[key]};
  }
  function iconButton(key:Standard|number) {
    const entry=item(key);
    return <button type="button" className="drop-icon-button" title="Изменить иконку"
      aria-label={"Иконка · "+label(entry)+(typeof key==="number"?" · "+(key+1):"")} onClick={()=>editIcon(key)}>
      <Emblem item={entry}/>
    </button>;
  }
  function randomizeIcons() {
    const used = new Set<string>();
    const icons: Partial<Record<Standard, RewardIcon>> = {...draft.icons};
    picked.forEach(key => {
      if (icons[key]?.symbol === "IMAGE") return;
      const next = generateIcon(key, {avoidSymbols: used, previous: icons[key]});
      used.add(next.symbol);
      icons[key] = next;
    });
    const nextPoints = points.map(p => {
      if (p.icon?.symbol === "IMAGE") return p;
      const next = generateIcon(p.prize, {avoidSymbols: used, previous: p.icon});
      used.add(next.symbol);
      return {...p, icon: next};
    });
    patch({icons, ...(points.length ? {points: nextPoints} : {})});
  }
  function saveIcon(icon:RewardIcon|null) {
    if (typeof editingIcon==="number") changePoint(editingIcon,{icon});
    else if (editingIcon) {
      const icons = {...draft.icons};
      if (icon) icons[editingIcon] = icon;
      else delete icons[editingIcon];
      patch({icons});
    }
    editIcon(undefined);
  }
  if (editingIcon!==undefined) return <IconEditor item={item(editingIcon)} apply={saveIcon} close={()=>editIcon(undefined)}/>;
  if (styling) return <AppearanceEditor box={draft} close={()=>style(false)} apply={change=>{patch(change);style(false);}}/>;
  return <Modal open size="lg" title={box.title ? "Настройки кейса" : "Новый кейс"} onClose={()=>{clearRawPrice();close();}}>
    <form className="space-y-5" onSubmit={e=>{e.preventDefault(); if(!disabled){clearRawPrice();apply({...draft,title:draft.title.trim()});}}}>
      <div className="grid items-center gap-4 sm:grid-cols-[190px_1fr]">
        <div>
          <div className="rounded-md bg-slate-950"><Crate theme={draft.theme} appearance={draft.appearance}/></div>
          <Button type="button" fullWidth variant="secondary" className="mt-2" onClick={()=>style(true)}>
            <Palette size={16}/>Оформление
          </Button>
        </div>
        <div className="space-y-3">
          <Input label="Название" required maxLength={48} value={draft.title} placeholder="Например, Северное сияние"
            error={duplicate ? "Это название уже занято" : undefined} onChange={e=>patch({title:e.target.value})}/>
          <div className="grid grid-cols-2 gap-3">
            <label className="ui-field"><span className="ui-field__label">Оплата баллами</span>
              <select className="ui-input" value={draft.source} onChange={e=>{
                clearRawPrice();
                patch({source:e.target.value as Box["source"]});
              }}>
                <option value="CTF">CTF</option><option value="LAB">Лабораторные</option><option value="KT">Контрольные точки</option>
              </select>
            </label>
            <Input type="number" required label="Цена" min={draft.source==="CTF"?1:0.01} max={max}
              step={draft.source==="CTF"?1:0.01} value={raw.price??(draft.price||"")} onChange={e=>{
                setRaw(r=>({...r,price:e.target.value}));
                patch({price:+e.target.value});
              }}/>
          </div>
          {draft.source!=="CTF" && <p className="text-xs text-muted-foreground">
            До {max} б. Студент может оплатить кейс баллами нескольких {sources[draft.source]}.
          </p>}
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={draft.active}
            onChange={e=>patch({active:e.target.checked})}/>Показывать в каталоге</label>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Содержимое · {count}</strong>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" disabled={!count} onClick={randomizeIcons}>
            <Shuffle size={15}/>Подобрать иконки</Button>
          <Button type="button" size="sm" variant="secondary" disabled={!freeCount || remainder<freeCount} onClick={balance}>Разделить шансы поровну</Button>
        </div>
      </div>
      <div className="space-y-1 rounded-md bg-muted p-3 text-xs text-muted-foreground">
        <p>Поля с синей рамкой сохраняют свой шанс. Очистите поле, чтобы вернуть вариант в расчёт. Нажмите на иконку, чтобы изменить её.</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className={remainder<freeCount?"text-danger":"text-foreground"}>{remainder<0 ?
            "Превышение на "+format(-remainder/100)+"%" : freeCount && remainder<freeCount ?
            "Не хватает долей по 0,01%. Уменьшите заданные шансы." :
            "Задано вручную · "+(count-freeCount)+" · Остаток "+format(remainder/100)+"% · Вариантов для деления "+freeCount}</strong>
          {freeCount<count && <button type="button" className="font-semibold text-primary" onClick={()=>{
            patch({fixedOdds:[],points:points.map(p=>({...p,fixed:false}))});
          }}>Включить все в расчёт</button>}
        </div>
      </div>
      <div className="space-y-3 rounded-md border border-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b className="text-sm">Награды и списания</b>
          <Button type="button" size="sm" variant="secondary" onClick={()=>patch({
            points:[...points,{prize:"ADD_LAB",amount:1,weight:0}],
          })}><Plus size={15}/>Добавить баллы</Button>
        </div>
        {points.map((r,i)=><div key={i} className="drop-editor-line">
          {iconButton(i)}
          <label className="ui-field"><span className="ui-field__label">Действие</span>
            <select className="ui-input" value={r.prize} onChange={e=>changePoint(i,{prize:e.target.value as Points["prize"]})}>
              {(["LAB","KT","CTF"] as const).map(k=><optgroup key={k} label={sources[k]}>
                <option value={"ADD_"+k}>Начислить · {sources[k]}</option>
                <option value={"SUB_"+k}>Снять · {sources[k]}</option>
              </optgroup>)}
            </select>
          </label>
          <Input label="Баллы" required type="number" min={r.prize.endsWith("CTF")?1:.01}
            step={r.prize.endsWith("CTF")?1:.01} max={100000} value={raw["amount"+i]??(r.amount||"")}
            onChange={e=>{
              setRaw({...raw,["amount"+i]:e.target.value});
              changePoint(i,{amount:+e.target.value});
            }}/>
          <Input label="Шанс, %" className={r.fixed?"!border-primary":""} placeholder="Авто" required type="number" min=".01" max="100" step=".01"
            value={raw["weight"+i]??(r.weight/100||"")} onChange={e=>{
              setRaw({...raw,["weight"+i]:e.target.value});
              changePoint(i,{weight:Math.round(+e.target.value*100),fixed:e.target.value!==""});
            }}/>
          <Button type="button" variant="ghost" aria-label={"Удалить награду "+(i+1)}
            onClick={()=>removePoint(i)}><Trash2 size={16}/></Button>
        </div>)}
        <p className="text-xs text-muted-foreground">Можно добавить несколько сумм для одного вида баллов. Для CTF укажите целое число. ЛР и КТ студент выбирает сам.</p>
      </div>
      <div className="grid gap-2 md:grid-cols-2">
        {prizes.map(key=><div key={key} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-2 py-2 text-sm">
          {draft.odds[key]!=null && iconButton(key)}
          <label className="flex min-h-9 min-w-28 flex-1 items-center gap-2">
            <input type="checkbox" checked={draft.odds[key]!=null} onChange={e=>{
              const odds = {...draft.odds};
              if (e.target.checked) odds[key]=0;
              else {
                delete odds[key];
                const icons={...draft.icons};
                delete icons[key];
                patch({fixedOdds:fixed.filter(k=>k!==key),icons});
                const next = {...raw};
                delete next[key];
                setRaw(next);
              }
              patch({odds});
            }}/>{names[key]}
          </label>
          {draft.odds[key]!=null && <><input placeholder="Авто" className={"ui-input !w-20 !px-2"+(fixed.includes(key)?" !border-primary":"")} type="number" min=".01" max="100" step=".01"
            aria-label={"Шанс · "+names[key]} required value={raw[key]??((draft.odds[key]||0)/100 || "")}
            onChange={e=>{
              setRaw({...raw,[key]:e.target.value});
              const rest = fixed.filter(k=>k!==key);
              patch({fixedOdds:e.target.value===""?rest:[...rest,key],odds:{...draft.odds,[key]:Math.round(+e.target.value*100)}});
            }}/>%</>}
        </div>)}
      </div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span>Выберите исходы и задайте каждому шанс больше нуля.</span>
        <strong className={total===10000?"text-success":"text-danger"}>{format(total/100)} / 100%</strong>
      </div>
      {picked.some(key=>key.startsWith("EXAM")) &&
        <label className="flex items-start gap-2 rounded-md bg-muted p-3 text-sm">
          <input type="checkbox" className="mt-1" checked={draft.replaceGrade} onChange={e=>patch({replaceGrade:e.target.checked})}/>
          <span>Разрешить понижение оценки за экзамен
            <span className="mt-1 block text-xs text-muted-foreground">{draft.replaceGrade ?
              "Выпавшая оценка заменит текущую, даже если она ниже." : "Студент сохранит более высокую оценку."}</span>
          </span>
        </label>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={()=>{clearRawPrice();close();}}>Отмена</Button>
        <Button type="submit" disabled={disabled}>Применить</Button>
      </div>
    </form>
  </Modal>;
}

export default function DropAdmin() {
  const isAdmin = useAuthStore(s=>s.currentUser?.backendRole==="ADMIN");
  const [confirmClear,askClear] = useState(false);
  const [cleared,setCleared] = useState(false);
  const [config,set] = useState<Config>();
  const [initial,record] = useState<Config>();
  const [edit,editBox] = useState<Box>();
  const [remove,removeBox] = useState<Box>();
  const [busy,wait] = useState(false);
  const [saving,setSaving] = useState(false);
  const [error,fail] = useState("");
  const [saved,notify] = useState(false);
  function receive(data: Config) { set(data); record(data); }
  useEffect(()=>{
    let active = true;
    drop.config().then(data=>{if(active)receive(data);}).catch(e=>{if(active)fail(errorText(e));});
    return ()=>{active=false;};
  },[]);
  async function clearFeed() {
    if (busy) return;
    wait(true); fail(""); setCleared(false);
    try {await drop.clearFeed(); setCleared(true);}
    catch(e) {fail(errorText(e));}
    finally {wait(false); askClear(false);}
  }
  async function save(next = config) {
    if (!next || busy) return;
    wait(true); setSaving(true); fail(""); notify(false);
    try {receive(await drop.save(next)); notify(true);}
    catch(e) {fail(errorText(e));}
    finally {setSaving(false); wait(false);}
  }
  if (!config) return <p role="status">{error || "Загрузка…"}</p>;
  const dirty = config !== initial;
  return <div className="space-y-5">
    <Link className="inline-flex items-center gap-2 text-sm text-muted-foreground" to="/admin/lottery"><ArrowLeft size={16}/>Додеп</Link>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold">CTF-drop</h1>
      {isAdmin && <div className="flex flex-wrap items-center gap-3">
        {cleared && <span role="status" className="text-sm text-success">Live-лента очищена</span>}
        <Button variant="secondary" disabled={busy} onClick={()=>{setCleared(false);askClear(true);}}>
          <Trash2 size={16}/>Очистить Live-ленту
        </Button>
      </div>}
    </div>
    {confirmClear && <Modal open title="Очистить Live-ленту?" onClose={()=>{if(!busy)askClear(false);}}>
      <p>У всех студентов исчезнут старые записи из общей ленты. Личная история, баллы и нераспределённые награды сохранятся.</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={()=>askClear(false)}>Отмена</Button>
        <Button variant="danger" disabled={busy} onClick={clearFeed}>Очистить</Button>
      </div>
    </Modal>}
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-3 font-semibold">
          <input type="checkbox" checked={config.enabled} className="h-5 w-5 accent-primary"
            onChange={e=>set({...config,enabled:e.target.checked})}/>Включить кейсы для студентов
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {saving ? <span role="status" className="text-sm text-muted-foreground">Сохраняем…</span>
            : dirty ? <Button variant="ghost" onClick={()=>{set(initial);fail("");notify(false);}}>Отменить правки</Button>
            : saved && <span role="status" className="text-sm text-success">Сохранено</span>}
          <Button onClick={()=>void save()} disabled={!dirty}><Save size={16}/>Сохранить настройки</Button>
        </div>
        {error && <p role="alert" className="w-full text-danger">{error}</p>}
      </Card>
      {config.policy && <DropAccess policy={config.policy} enabled={config.enabled} update={policy=>set({...config,policy})}/>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Каталог · {config.cases.length}</h2>
        <Button onClick={()=>editBox(createBox())}><Plus size={17}/>Создать кейс</Button>
      </div>
      {!config.cases.length && <Card><p className="text-sm text-muted-foreground">Создайте первый кейс. Выберите оформление, цену и исходы. После сохранения включите доступ для студентов.</p></Card>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {config.cases.map(b=><Card key={b.id} className="space-y-3">
          <div className="rounded-md bg-slate-950"><Crate theme={b.theme} appearance={b.appearance}/></div>
          <h3 className="flex items-center gap-2 break-all font-semibold">{!b.active && <EyeOff aria-label="Скрыт" size={18}/>}{b.title}</h3>
          <p className="text-sm text-muted-foreground">{format(b.price)} б. {sources[b.source]} · Исходов {contents(b).length}</p>
          <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={()=>editBox(b)}><Pencil size={14}/>Изменить</Button>
            <Button size="sm" variant="ghost" className="text-danger" aria-label={"Удалить "+b.title} onClick={()=>removeBox(b)}><Trash2 size={15}/></Button>
          </div>
        </Card>)}
      </div>
    </fieldset>
    {edit && <Editor box={edit} others={config.cases} close={()=>editBox(undefined)} apply={box=>{
      const next = {...config,cases:config.cases.some(b=>b.id===box.id) ? config.cases.map(b=>b.id===box.id?box:b) : [...config.cases,box]};
      set(next);
      editBox(undefined);
      void save(next);
    }}/>}
    {remove && <Modal open title="Удалить кейс?" onClose={()=>removeBox(undefined)}>
      <p>«{remove.title}» исчезнет после сохранения. История открытий останется.</p>
      <div className="mt-5 flex justify-end gap-2"><Button variant="secondary" onClick={()=>removeBox(undefined)}>Отмена</Button>
        <Button variant="danger" onClick={()=>{set({...config,cases:config.cases.filter(b=>b.id!==remove.id)});removeBox(undefined);}}>Удалить</Button></div>
    </Modal>}
  </div>;
}
