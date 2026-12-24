import {useRef, useState} from "react";
import {Award,BadgeCheck,BookOpen,CircleMinus,CirclePlus,Coins,Crown,Diamond,Flag,Flame,FlaskConical,
  Crop as CropIcon,Gift,GraduationCap,Heart,ImagePlus,KeyRound,Medal,Rocket,RotateCcw,Shield,ShieldAlert,Shuffle,Skull,Star,
  Target,Trophy,Type,Zap} from "lucide-react";
import {Button} from "@/shared/ui/Button/Button";
import {Modal} from "@/shared/ui/Modal/Modal";
import {IconCrop,IconPhoto,frame} from "./IconCrop";
import {drop,label,type IconSource,type Item,type Prize,type RewardIcon} from "./api";
import {useArtwork} from "./Crate";
import {prepareImage} from "./prepareImage";

const symbols = {
  STAR:[Star,"Звезда"],TROPHY:[Trophy,"Кубок"],CROWN:[Crown,"Корона"],GEM:[Diamond,"Алмаз"],
  GIFT:[Gift,"Подарок"],MEDAL:[Medal,"Медаль"],AWARD:[Award,"Награда"],CHECK:[BadgeCheck,"Зачёт"],
  PLUS:[CirclePlus,"Плюс"],MINUS:[CircleMinus,"Минус"],ALERT:[ShieldAlert,"Предупреждение"],SKULL:[Skull,"Череп"],
  FLASK:[FlaskConical,"Колба"],BOOK:[BookOpen,"Книга"],CAP:[GraduationCap,"Выпускник"],FLAG:[Flag,"Флаг"],
  SHIELD:[Shield,"Щит"],ROCKET:[Rocket,"Ракета"],HEART:[Heart,"Сердце"],ZAP:[Zap,"Молния"],
  FLAME:[Flame,"Огонь"],COINS:[Coins,"Монеты"],KEY:[KeyRound,"Ключ"],TARGET:[Target,"Мишень"],
} as const;
const shapes = {SQUARE:"Квадрат",ROUND:"Круг",DIAMOND:"Ромб"};
const shapeKeys = Object.keys(shapes) as RewardIcon["shape"][];

type Palette = readonly [ink: string, background: string];
const positivePalettes: readonly Palette[] = [
  ["#a3bfb0","#293936"], ["#7dd3c0","#1f3536"], ["#93c5fd","#1f2f42"],
  ["#b8d8a8","#273726"], ["#c4b5fd","#2d2642"], ["#86efac","#1f3428"],
];
const goldPalettes: readonly Palette[] = [
  ["#dab882","#3d3830"], ["#f2c97d","#3b3120"], ["#e8d5a3","#393326"],
  ["#d4a373","#3a2e25"], ["#c9b8f5","#2f2a42"],
];
const penaltyPalettes: readonly Palette[] = [
  ["#e2a89a","#403233"], ["#f0948a","#42272a"], ["#e8b08e","#3e2e26"],
  ["#d98e9a","#3d262e"], ["#c9a3a8","#35292d"],
];
const neutralPalettes: readonly Palette[] = [
  ["#c7b8a1","#38322b"], ["#b6c2cf","#283038"], ["#dab882","#363128"],
];

const symbolPools: Record<Prize, readonly (keyof typeof symbols)[]> = {
  EXAM_5: ["CROWN","TROPHY","AWARD","STAR","GEM","CAP","MEDAL"],
  EXAM_4: ["AWARD","MEDAL","STAR","CAP","CHECK","TROPHY"],
  EXAM_3: ["AWARD","BOOK","TARGET","SHIELD","CHECK"],
  LAB_MAX: ["FLASK","CROWN","GEM","TROPHY","ROCKET","CHECK","ZAP"],
  KT_MAX: ["TARGET","TROPHY","CROWN","STAR","SHIELD","CHECK","FLAME"],
  ADD_LAB: ["FLASK","PLUS","ZAP","ROCKET","HEART","STAR"],
  ADD_KT: ["TARGET","PLUS","SHIELD","KEY","COINS","BOOK"],
  ADD_CTF: ["FLAG","COINS","GEM","FLAME","ROCKET","KEY","PLUS"],
  SUB_LAB: ["MINUS","ALERT","SKULL","FLASK","ZAP"],
  SUB_KT: ["MINUS","ALERT","SKULL","TARGET","FLAME"],
  SUB_CTF: ["MINUS","ALERT","SKULL","FLAG","FLAME"],
  LAB_ONE: ["SKULL","ALERT","MINUS","FLAME"],
  KT_ONE: ["SKULL","ALERT","MINUS","FLAME"],
  LAB_ALL: ["SKULL","FLAME","ALERT"],
  KT_ALL: ["SKULL","FLAME","ALERT"],
  BOTH_ALL: ["SKULL","FLAME","ALERT"],
};

function pickOne<T>(list: readonly T[], exclude?: T): T {
  const candidates = exclude !== undefined && list.length > 1 ? list.filter(v => v !== exclude) : list;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function generateIcon(prize: Prize, options?: {avoidSymbols?: Set<string>; previous?: RewardIcon | null}): RewardIcon {
  const pool = symbolPools[prize];
  const free = options?.avoidSymbols ? pool.filter(s => !options.avoidSymbols!.has(s)) : pool;
  const symbol = pickOne(free.length ? free : pool, options?.previous?.symbol as keyof typeof symbols | undefined);
  const palettes = prize === "EXAM_5" || prize === "EXAM_4" || prize.endsWith("_MAX")
    ? goldPalettes
    : prize === "EXAM_3"
      ? neutralPalettes
      : positive(prize)
        ? positivePalettes
        : penaltyPalettes;
  const prevPalette = options?.previous ? palettes.find(p => p[0] === options.previous?.ink && p[1] === options.previous?.background) : undefined;
  const [ink, background] = pickOne(palettes, prevPalette);
  const shape = pickOne(shapeKeys, options?.previous?.shape);
  const size = prize.startsWith("EXAM") && symbol === "AWARD" ? 80 : 62 + Math.floor(Math.random() * 4) * 4;
  return {symbol, shape, ink, background, size};
}

export const positive = (key:Prize) => key.startsWith("ADD_") || key.endsWith("_MAX") || key.startsWith("EXAM");
function defaults(prize:Prize):RewardIcon {
  const exam = prize.startsWith("EXAM");
  return {
    symbol:prize.startsWith("ADD_")?"PLUS":prize.startsWith("SUB_")?"MINUS":exam?"AWARD":positive(prize)?"CHECK":"ALERT",
    shape:"SQUARE",size:exam?80:62,
    ink:exam?"#dab882":positive(prize)?"#a3bfb0":"#e2a89a",
    background:exam?"#3d3830":positive(prize)?"#303c3a":"#403233",
  };
}
export function Emblem({item}:{item:Item}) {
  const icon = item.icon??defaults(item.prize);
  const data = useArtwork(icon.symbol==="IMAGE"?icon.imageId:null);
  const image = icon.upload||data;
  const Glyph = symbols[icon.symbol as keyof typeof symbols]?.[0]??Gift;
  const size = icon.size+"%";
  const grade = item.prize.startsWith("EXAM") && icon.symbol==="AWARD";
  return <span className="drop-emblem" style={frame(icon)} aria-hidden="true">
    {icon.symbol==="IMAGE" && image ? <span className="block overflow-hidden" style={{width:size,height:size}}><IconPhoto data={image} crop={icon.crop}/></span> :
      icon.symbol==="TEXT" ? <span style={{fontWeight:800,fontSize:(icon.size/100*(2.6/Math.max(1,icon.text?.length??1)))+"em"}}>{icon.text}</span> :
      <Glyph style={{width:size,height:size}} strokeWidth={grade?1.5:2}/>}
    {grade && <b style={{fontSize:icon.size*.009+"em",top:50-icon.size*.14+"%"}}>{item.prize.slice(-1)}</b>}
  </span>;
}

export function IconEditor({item,close,apply}:{item:Item;close:()=>void;apply:(icon:RewardIcon|null)=>void}) {
  const [draft,set] = useState(item.icon??null);
  const look = draft??defaults(item.prize);
  const patch = (v:Partial<RewardIcon>)=>set({...look,...v});
  const [source,edit] = useState<IconSource>();
  const file = useRef<HTMLInputElement>(null);
  const [busy,wait] = useState(false);
  const [error,fail] = useState("");
  async function reframe() {
    if (look.upload) {edit({data:look.upload,crop:look.crop??null});return;}
    if (!look.imageId) return;
    wait(true);fail("");
    try {edit(await drop.iconSource(look.imageId));}
    catch {fail("Не удалось загрузить исходное изображение. Попробуйте ещё раз.");}
    finally {wait(false);}
  }
  async function upload(f:File) {
    wait(true);fail("");
    try {edit({data:await prepareImage(f),crop:{zoom:100,x:50,y:50}});}
    catch(e) {fail(e instanceof Error ? e.message : "Не удалось загрузить файл");}
    finally {wait(false);}
  }
  if (source) {
    const size = look.symbol==="IMAGE"?look.size:100;
    return <IconCrop source={source} look={{...look,size}} close={()=>edit(undefined)} apply={crop=>{
      patch({symbol:"IMAGE",imageId:null,upload:source.data,crop,size});
      edit(undefined);
    }}/>;
  }
  return <Modal open title="Иконка варианта" onClose={close}>
    <div className="sticky -top-4 z-10 flex items-center gap-4 rounded-md bg-slate-900 p-4 text-white">
      <div className="text-2xl"><Emblem item={{...item,icon:draft}}/></div>
      <b>{label(item)}</b>
    </div>
    <fieldset disabled={busy} className="mt-4 min-w-0 space-y-4">
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
        {Object.entries(symbols).map(([symbol,[Glyph,name]])=><button type="button" key={symbol} title={name}
          aria-label={name} aria-pressed={look.symbol===symbol} className="drop-glyph"
          onClick={()=>patch({symbol})}><Glyph size={19}/></button>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={()=>set(generateIcon(item.prize,{previous:look}))}>
          <Shuffle size={16}/>Случайная</Button>
        <Button variant={look.symbol==="TEXT"?"primary":"secondary"} onClick={()=>patch({symbol:"TEXT",text:look.text??"CTF"})}>
          <Type size={16}/>Текст</Button>
        <Button variant={look.symbol==="IMAGE"?"primary":"secondary"} onClick={()=>file.current?.click()}>
          <ImagePlus size={16}/>{busy?"Загрузка…":look.symbol==="IMAGE"?"Заменить":"Своя иконка"}</Button>
        {look.symbol==="IMAGE" && <Button variant="secondary" onClick={reframe}><CropIcon size={16}/>Обрезать</Button>}
        <input hidden type="file" aria-label="Файл иконки" ref={file} accept="image/png,image/jpeg,image/webp"
          onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void upload(f);}}/>
      </div>
      <p className="text-xs text-muted-foreground">PNG, JPEG или WebP до 8 МБ. Для иконки лучше подойдёт квадратная картинка.</p>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {look.symbol==="TEXT" && <input className="ui-input" aria-label="Текст иконки" maxLength={4}
        placeholder="До 4 символов" value={look.text??""} onChange={e=>patch({text:e.target.value})}/>}
      <div className="flex flex-wrap gap-2">{(Object.keys(shapes) as RewardIcon["shape"][]).map(shape=>
        <Button size="sm" key={shape} variant={look.shape===shape?"primary":"secondary"} onClick={()=>patch({shape})}>{shapes[shape]}</Button>)}</div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {look.symbol!=="IMAGE" && <label className="flex items-center gap-2">Знак<input className="cursor-pointer" type="color" value={look.ink} onChange={e=>patch({ink:e.target.value})}/></label>}
        <label className="flex items-center gap-2">Фон<input className="cursor-pointer" type="color" value={look.background} onChange={e=>patch({background:e.target.value})}/></label>
        <label className="flex flex-1 items-center gap-2">Размер<input type="range" min={40} max={100} className="w-24 flex-1 accent-primary" value={look.size} onChange={e=>patch({size:+e.target.value})}/>{look.size}%</label>
      </div>
    </fieldset>
    <div className="mt-5 flex flex-wrap justify-between gap-2 border-t border-border pt-4">
      <Button variant="ghost" disabled={busy} onClick={()=>{set(null);fail("");}}><RotateCcw size={16}/>Сбросить</Button>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={close}>Отмена</Button>
        <Button disabled={busy || (look.symbol==="TEXT" && !look.text?.trim())}
          onClick={()=>apply(draft?.symbol==="IMAGE" || !draft ? draft : {...draft,upload:null,imageId:null,crop:null})}>Готово</Button>
      </div>
    </div>
  </Modal>;
}
