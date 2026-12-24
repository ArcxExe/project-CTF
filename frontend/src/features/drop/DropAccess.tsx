import { useEffect, useState } from "react";
import { ChevronDown, Users } from "lucide-react";
import { AccessList } from "../poker/StudentAccess";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { drop, errorText, type Policy, type Roster } from "./api";

const modes = {ALL:"Все группы",INCLUDE:"Только выбранные группы",EXCLUDE:"Все, кроме выбранных групп",PERSONAL:"Только по личному разрешению"};

export function DropAccess({policy,enabled,update}:{policy:Policy;enabled:boolean;update:(policy:Policy)=>void}) {
  const [open,toggle] = useState(false);
  const [roster,set] = useState<Roster>();
  const [error,fail] = useState("");
  useEffect(()=>{
    if (!open) return;
    let active = true;
    fail("");
    drop.roster().then(data=>{if(active)set(data);}).catch(e=>{if(active)fail(errorText(e));});
    return ()=>{active=false;};
  },[open]);
  const {mode,groups,studentRules} = policy;
  const grouped = mode==="INCLUDE" || mode==="EXCLUDE";
  const inherits = (group:string|null) => mode==="ALL" || (grouped && (mode==="INCLUDE")===groups.includes(group??""));
  const patch = (v:Partial<Policy>)=>update({...policy,...v});
  return <Card className="space-y-4">
    <button type="button" className="flex w-full flex-wrap items-center gap-2 text-left" aria-expanded={open} onClick={()=>toggle(!open)}>
      <Users size={18}/><b>Доступ к кейсам</b>
      <span className="ml-auto text-sm text-muted-foreground">{modes[mode]}{grouped && " · "+groups.length} · Личных правил {Object.keys(studentRules).length}</span>
      <ChevronDown size={18} className={open?"rotate-180":""}/>
    </button>
    {open && (error ? <p role="alert" className="text-danger">{error}</p> : !roster ? <p>Загрузка…</p> : <>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(modes) as Policy["mode"][]).map(m=><Button key={m} size="sm" type="button"
          aria-pressed={mode===m} variant={mode===m?"primary":"secondary"} onClick={()=>patch({mode:m})}>{modes[m]}</Button>)}
      </div>
      {grouped && <fieldset className="space-y-2 rounded-md bg-muted p-3">
        <b className="text-sm">{mode==="INCLUDE"?"Разрешённые группы":"Запрещённые группы"}</b>
        <div className="flex max-h-40 flex-wrap gap-2 overflow-auto">
          {roster.groups.map(g=><Button type="button" key={g.id} size="sm" aria-pressed={groups.includes(g.id)}
            variant={groups.includes(g.id)?"primary":"secondary"} onClick={()=>patch({groups:groups.includes(g.id)?groups.filter(id=>id!==g.id):[...groups,g.id]})}>{g.name}</Button>)}
        </div>
        {!groups.length && <p className="text-sm">{mode==="INCLUDE"?"Пока доступны только личные разрешения.":"Пока доступны все группы."}</p>}
      </fieldset>}
      <AccessList {...roster} game="Кейсы" rules={studentRules} enabled={enabled} onlySelected={mode==="PERSONAL"}
        inherits={inherits} save={rules=>patch({studentRules:rules})}/>
      <p className="text-xs text-muted-foreground">После сохранения запрет закроет новые открытия. Уже оплаченные награды можно распределить до конца.</p>
    </>)}
  </Card>;
}
