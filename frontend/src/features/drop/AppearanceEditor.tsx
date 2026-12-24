import { useRef, useState } from "react";
import { ImagePlus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";
import { defaultLook, paints, type Appearance, type Box, type Theme } from "./api";
import { prepareImage } from "./prepareImage";
import { PaintPicker } from "./PaintPicker";
import { Crate } from "./Crate";

const bodies = {CLASSIC:"Кейс",CHEST:"Сундук",VAULT:"Сейф"};
const trims = {STEEL:"Сталь",BRASS:"Латунь",GRAPHITE:"Графит"};
const emblems = {CTF:"CTF",STAR:"Звезда",GEM:"Кристалл",NONE:"Без знака"};
const placements = {COVER:"Вместо кейса",BADGE:"На корпусе"};
const center = {zoom:100,x:0,y:0};
const sliders = [["zoom","Масштаб"],["x","По горизонтали"],["y","По вертикали"]] as const;
const choice = "min-w-0 rounded-sm border border-border px-1 py-2 text-xs font-medium hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary";

function Options<K extends string>({title,labels,value,onChange}:{
  title:string;labels:Record<K,string>;value:K;onChange:(v:K)=>void;
}) {
  return <fieldset className="min-w-0">
    <legend className="mb-2 text-sm font-semibold">{title}</legend>
    <div className={Object.keys(labels).length===4 ? "grid grid-cols-2 gap-1.5 min-[365px]:grid-cols-4" : "grid grid-flow-col auto-cols-fr gap-1.5"}>
      {(Object.keys(labels) as K[]).map(key=><button type="button" key={key} className={choice}
        aria-pressed={value===key} onClick={()=>onChange(key)}>{labels[key]}</button>)}
    </div>
  </fieldset>;
}

export function AppearanceEditor({box,apply,close}:{
  box:Box;apply:(style:Pick<Box,"theme"|"appearance">)=>void;close:()=>void;
}) {
  const [theme,paint] = useState(box.theme);
  const [look,set] = useState(box.appearance??defaultLook);
  const [busy,wait] = useState(false);
  const [error,fail] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const image = !!(look.upload||look.imageId);
  const patch = (change:Partial<Appearance>)=>set(prev=>({...prev,...change}));
  async function upload(selected:File) {
    wait(true);
    fail("");
    try {
      const data = await prepareImage(selected);
      patch({upload:data,imageId:null,placement:image ? look.placement : "COVER",...center});
    } catch(e) {fail(e instanceof Error ? e.message : "Не удалось загрузить картинку");}
    finally {wait(false);}
  }

  return <Modal open size="lg" title="Оформление кейса" onClose={close}>
    <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[40%_1fr] sm:gap-5">
      <div className="contents sm:sticky sm:top-0 sm:block sm:space-y-3">
        <div className="sticky -top-4 z-10 bg-surface py-2 sm:static sm:py-0">
          <div className="overflow-hidden rounded-md border border-slate-700 bg-[radial-gradient(ellipse_at_center,#354152,#101621)] max-sm:[&>svg]:max-h-[min(20dvh,175px)]">
            <Crate theme={theme} appearance={look}/>
          </div>
        </div>
        <input ref={file} hidden aria-label="Файл изображения" type="file" accept="image/png,image/jpeg,image/webp"
          onChange={e=>{const f=e.target.files?.[0]; e.target.value=""; if(f)void upload(f);}}/>
        <div className="flex gap-2">
          <Button fullWidth variant="secondary" disabled={busy} onClick={()=>file.current?.click()}>
            <ImagePlus size={17}/>{busy?"Загрузка…":image?"Заменить картинку":"Своя картинка"}
          </Button>
          {image && <Button variant="secondary" disabled={busy} aria-label="Удалить картинку" title="Удалить картинку"
            className="text-danger" onClick={()=>{fail("");patch({...center,imageId:null,upload:null,placement:"BADGE"});}}>
            <Trash2 size={16}/>
          </Button>}
        </div>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        {!image && <p className="text-xs leading-relaxed text-muted-foreground">PNG, JPEG или WebP до 8 МБ. Картинку можно разместить на корпусе или вместо кейса.</p>}
      </div>
      <fieldset className="min-w-0 space-y-3 sm:space-y-4" disabled={busy}>
        {image && <>
          <Options title="Размещение картинки" labels={placements} value={look.placement}
            onChange={placement=>patch({placement,...center})}/>
          <div className="space-y-2 rounded-md bg-muted p-3">
            {sliders.map(([field,label])=><label key={field} className="block text-xs">
              <span className="flex justify-between">{label}<span className="tabular-nums">{look[field]}%</span></span>
              <input type="range" aria-label={label} className="block h-6 w-full accent-primary" min={field==="zoom"?50:-45}
                max={field==="zoom"?250:45} value={look[field]} onChange={e=>patch({[field]:Number(e.target.value)})}/>
            </label>)}
            <button className="text-xs font-medium text-primary" onClick={()=>patch(center)}>Вернуть в центр и сбросить масштаб</button>
          </div>
        </>}
        {(!image || look.placement==="BADGE") && <>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Корпус</legend>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(bodies) as Appearance["model"][]).map(model=><button key={model} className={choice}
                aria-pressed={look.model===model} onClick={()=>patch({model})}>
                <div className="mx-auto mb-1 max-w-24"><Crate theme={theme} appearance={{...defaultLook,model,trim:look.trim,paint:look.paint}}/></div>
                {bodies[model]}
              </button>)}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Цвет корпуса</legend>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(paints) as Theme[]).map(key=><button key={key} title={paints[key][0]} aria-label={paints[key][0]}
                aria-pressed={!look.paint && theme===key} onClick={()=>{paint(key);patch({paint:undefined});}} style={{background:paints[key][1]}}
                className="h-8 w-8 rounded-full border-2 border-surface aria-pressed:ring-2 aria-pressed:ring-primary"/>)}
            </div>
            <PaintPicker value={look.paint??paints[theme][1]} change={paint=>patch({paint})}/>
          </fieldset>
          <Options title="Отделка" labels={trims} value={look.trim} onChange={trim=>patch({trim})}/>
          {!image && <Options title="Эмблема" labels={emblems} value={look.emblem} onChange={emblem=>patch({emblem})}/>}
        </>}
      </fieldset>
    </div>
    <div className="mt-5 flex flex-wrap justify-between gap-2 border-t border-border pt-4">
      <Button variant="ghost" disabled={busy} onClick={()=>{set(defaultLook);paint("ICE");fail("");}}>
        <RotateCcw size={15}/>Сбросить
      </Button>
      <div className="flex gap-2">
        <Button variant="secondary" className="max-sm:px-2" onClick={close}>Отмена</Button>
        <Button className="max-sm:px-2" disabled={busy} onClick={()=>apply({theme,appearance:look})}>Готово</Button>
      </div>
    </div>
  </Modal>;
}
