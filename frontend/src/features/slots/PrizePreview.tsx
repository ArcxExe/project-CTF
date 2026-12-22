import { useState } from "react";
import { Play, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";
import { bonusKeys, icons, names, specials, type Levels, type Paytable } from "./api";
import { useSlotSound } from "./useSlotSound";
import { WinShow } from "./WinShow";
import type { Prize } from "./winSequence";

export function PrizePreview({table, change, invalid}:{
  table:Paytable; change:(levels:Levels)=>void; invalid:boolean;
}) {
  const [stake,setStake] = useState(10);
  const [selected,setSelected] = useState("SEVENS");
  const [preview,setPreview] = useState<Prize>();
  const sound = useSlotSound();
  const levels = table.levels;
  const options = [
    ...bonusKeys.map(id=>({id,title:specials[id].title,x:table.bonuses[id]})),
    ...icons.flatMap(icon=>table.payouts[icon].map((x,i)=>({id:icon+i,title:names[icon]+" · "+(i+3)+" подряд",x}))),
  ];
  const multiplier = options.find(o=>o.id===selected)!.x;
  const valid = stake>=.01 && stake<=100000 && stake===Math.round(stake*100)/100 && !invalid;
  const points = (n:number) => (Math.round(stake*100)*n/100).toLocaleString("ru-RU")+" б.";
  return <Card className="space-y-4">
    <label className="block text-sm font-semibold">Скорость анимации
      <output className="float-right tabular-nums text-primary">{(levels.speedPercent/100).toLocaleString("ru-RU")}×</output>
      <input aria-label="Скорость анимации" aria-valuetext={(levels.speedPercent/100).toLocaleString("ru-RU")+"×"}
        className="mt-3 block w-full cursor-pointer accent-primary" type="range" min={50} max={200} step={10}
        value={levels.speedPercent} onChange={e=>change({...levels,speedPercent:+e.target.value})}/>
      <span className="mt-1 flex justify-between text-xs font-normal text-muted-foreground">
        <span>0,5× · Медленнее</span><span>2× · Быстрее</span>
      </span>
    </label>
    <p className="text-xs text-muted-foreground">1× — обычная скорость. Меняется отсчёт суммы, длительность пауз и эффектов.</p>
    <p className="text-sm text-muted-foreground">Big Win появляется при выплате выше 10×. JACKPOT возможен только при 15 семёрках.
      Проверьте анимацию и звук до сохранения. Пример не затрагивает баллы и историю.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <Input label="Super Win от, ×" type="number" min={12} max={999} step={1} required value={levels.superWin||""}
        onChange={e=>change({...levels,superWin:+e.target.value})}/>
      <Input label="Mega Win от, ×" type="number" min={13} max={1000} step={1} required value={levels.megaWin||""}
        onChange={e=>change({...levels,megaWin:+e.target.value})}/>
    </div>
    <div className="space-y-3 rounded-md bg-muted p-4">
      <div className="grid gap-3 sm:grid-cols-[1.5fr_1fr]">
        <label className="text-sm">Комбинация для примера
          <select className="ui-input mt-1.5 w-full" value={selected} onChange={e=>setSelected(e.target.value)}>
            {options.map(o=><option key={o.id} value={o.id}>{o.title} · {o.x}×</option>)}
          </select>
        </label>
        <Input label="Пробная ставка" type="number" step="any" value={stake||""} onChange={e=>setStake(+e.target.value)}/>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p>{valid ? "Выплата "+points(multiplier)+" · Прибыль +"+points(multiplier-1) : "Проверьте настройки и пробную ставку"}</p>
        <Button type="button" variant="secondary" disabled={!valid || multiplier<=10}
          onClick={()=>{sound.start();setPreview({stake,multiplier,jackpot:selected==="SEVENS"});}}>
          <Play size={15}/>{multiplier>10 ? "Предпросмотр" : "Анимация выше 10×"}
        </Button>
      </div>
    </div>
    <Modal open={!!preview} title="Предпросмотр выигрыша" size="lg" onClose={()=>setPreview(undefined)}>
      {preview && <>
        <div className="slot-frame"><div className="slot-reels"/>
          <WinShow prize={preview} levels={levels} sound={sound} onDone={()=>setPreview(undefined)}/>
        </div>
        <Button type="button" className="mt-3" variant="secondary" onClick={sound.toggle}>
          {sound.muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}
          {sound.muted ? "Включить звук" : "Выключить звук"}
        </Button>
      </>}
    </Modal>
  </Card>;
}
