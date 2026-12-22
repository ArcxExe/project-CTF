import { Input } from "@/shared/ui/Input/Input";
import { icons, names, specials, bonusKeys, type Rules } from "./api";
import { Fruit } from "./Symbols";
import { distribution, percent } from "./slotMath";

export function CombinationSettings({field,rules,edit}:{
  field:"payouts"|"factors"; rules:Rules; edit:(patch:Partial<Rules>)=>void;
}) {
  const {table} = rules;
  const {chance,bonusChance,lineRate} = distribution(rules);
  const frequency = field==="factors";
  return <>
    <p className="rounded-md bg-muted p-3 text-sm">{frequency
      ? "Здесь меняется состав выигрышей. Общий шанс выигрыша задаётся ползунком вверху."
      : "Введите множитель от 2 до 1 000. Например, при ставке 10 и множителе 3× игрок получит 30 баллов вместе со ставкой. Из совпавших комбинаций оплачивается самая дорогая."}</p>
    <h3 className="font-semibold">Бонусы по всему полю</h3>
    {frequency && <p className="text-sm text-muted-foreground">Укажите долю каждого бонуса среди выигрышей.
      Например, 1% означает один такой бонус в среднем на 100 выигрышей. Ноль отключает бонус.</p>}
    <div className="divide-y divide-border">{bonusKeys.map(key =>
      <div key={key} className="flex flex-wrap items-center gap-3 py-2 text-sm">
        <span className="w-9 shrink-0"><Fruit icon={specials[key].icon}/></span>
        <div className="min-w-36 flex-1"><strong>{specials[key].title}</strong>
          <p className="text-xs text-muted-foreground">{specials[key].rule}</p>
        </div>
        {frequency && <div className="w-32 text-xs text-muted-foreground">За вращение
          <div className="mt-1 text-sm font-semibold text-foreground">{percent(bonusChance(key))}</div>
        </div>}
        {!frequency ? <label className="text-xs">Выплата, ×
          <input type="number" required min={2} max={1000} step={1} value={table.bonuses[key]||""}
            aria-label={"Выплата · "+specials[key].title} className="ui-input mt-1 block max-w-28"
            onChange={e=>edit({table:{...table,bonuses:{...table.bonuses,[key]:+e.target.value}}})}/>
        </label> :
        <label className="text-xs">Доля побед, %
          <input type="number" className="ui-input mt-1 block max-w-28" min={0} max={100} step={0.01} required
            aria-label={"Доля выигрышей · "+specials[key].title} value={rules.bonusRates[key]/100}
            onChange={e => edit({bonusRates:{...rules.bonusRates,[key]:Math.round(+e.target.value*100)}})}/>
        </label>}
      </div>)}</div>
    <h3 className="font-semibold">Линии{frequency && lineRate>=0 && " · "+percent(lineRate/100)+" всех выигрышей"}</h3>
    {frequency && <p className="text-sm text-muted-foreground">Чем больше вес, тем чаще выпадает символ или длина линии.
      Для отдельной комбинации можно изменить её вес в процентах. 100% оставляет его прежним, 200% удваивает, 0% отключает.
      Синим показан шанс за одно вращение.</p>}
    {frequency && <div className="grid grid-cols-3 gap-2">
      {rules.lengths.map((v,i) =>
        <Input key={i} type="number" min={1} max={1000} step={1} required value={v || ""}
          label={"Вес · "+(i+3)+" подряд"}
          onChange={e => edit({lengths:rules.lengths.map((n,j)=>i===j ? +e.target.value : n)})}/>)}
    </div>}
    <div className="divide-y divide-border text-sm">
      {icons.map(icon => <div key={icon} className="grid grid-cols-3 items-center gap-2 py-3 md:grid-cols-[1.8fr_1fr_1fr_1fr]">
        <div className="col-span-3 flex items-center gap-2 md:col-span-1">
          <span className="w-9 shrink-0"><Fruit icon={icon}/></span>
          <span className="min-w-0 flex-1 font-medium">{names[icon]}</span>
          {frequency && <label className="text-xs text-muted-foreground">Вес
            <input className="ui-input mt-1 block max-w-20" aria-label={"Вес · "+names[icon]}
              type="number" min={1} max={1000} step={1} required value={rules.symbols[icon] || ""}
              onChange={e => edit({symbols:{...rules.symbols,[icon]:+e.target.value}})}/>
          </label>}
        </div>
        {table[field][icon].map((value,i) => <label className="min-w-0 text-xs text-muted-foreground" key={field+i}>
          {i+3} подряд, {field==="payouts"?"×":"%"}
          <input type="number" className="ui-input my-1 block w-full" min={field==="payouts"?2:0} max={1000} step={1}
            aria-label={(field==="payouts"?"Выплата":"Частота")+" · "+names[icon]+" · "+(i+3)}
            required value={field==="payouts" && !value ? "" : value}
            onChange={e=>edit({table:{...table,[field]:{...table[field],
              [icon]:table[field][icon].map((v,j)=>i===j ? +e.target.value : v)}}})}/>
          {frequency && <span className="font-medium tabular-nums text-primary">{lineRate<0 ? "—" : percent(chance(icon,i))}</span>}
        </label>)}
      </div>)}
    </div>
  </>;
}
