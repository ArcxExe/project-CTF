import { useRef, useState, type PointerEvent } from "react";
import { Maximize, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";
import type { Crop, IconSource, RewardIcon } from "./api";

const center:Crop = {zoom:100,x:50,y:50};
const clamp = (n:number)=>Math.round(Math.max(0,Math.min(100,n)));

// The position is a fraction of the available travel, so both ends are reachable at any zoom.
export function IconPhoto({data,crop}:{data:string;crop?:Crop|null}) {
  const anchor = crop ? crop.x+"% "+crop.y+"%" : "center";
  return <img src={"data:image/png;base64,"+data} alt="" draggable={false}
    style={{display:"block",width:"100%",height:"100%",objectFit:crop?"cover":"contain",
      objectPosition:anchor,transformOrigin:anchor,transform:crop?"scale("+crop.zoom/100+")":undefined}}/>;
}

export function IconCrop({source,look,apply,close}:{
  source:IconSource;look:RewardIcon;apply:(crop:Crop|null)=>void;close:()=>void;
}) {
  const [crop,set] = useState(source.crop);
  const drag = useRef<{id:number;left:number;top:number;dx:number;dy:number;start:Crop}>();
  function start(e:PointerEvent<HTMLDivElement>) {
    if (!crop || !e.isPrimary || e.button!==0) return;
    const img = e.currentTarget.querySelector("img");
    if (!img?.naturalWidth) return;
    const side = e.currentTarget.clientWidth;
    const factor = side*crop.zoom/100/Math.min(img.naturalWidth,img.naturalHeight);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {id:e.pointerId,left:e.clientX,top:e.clientY,start:crop,
      dx:Math.max(0,img.naturalWidth*factor-side),dy:Math.max(0,img.naturalHeight*factor-side)};
  }
  function move(e:PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id!==e.pointerId) return;
    set({...d.start,x:d.dx>0.01?clamp(d.start.x-(e.clientX-d.left)*100/d.dx):50,
      y:d.dy>0.01?clamp(d.start.y-(e.clientY-d.top)*100/d.dy):50});
  }
  const zoom = crop?.zoom??100;
  function adjust(value:number) {
    set({...(crop??center),zoom:Math.min(400,Math.max(100,value))});
  }
  return <Modal open title="Обрезка иконки" onClose={close}>
    <div className="space-y-4">
      <div className="flex justify-center rounded-md bg-slate-950 p-4">
        <div className="drop-icon-crop" style={{background:look.background,cursor:crop?"grab":"default"}}
          role="group" aria-label="Положение картинки" tabIndex={0}
          onPointerDown={start} onPointerMove={move} onLostPointerCapture={()=>{drag.current=undefined;}}
          onKeyDown={e=>{
            if(!crop || !e.key.startsWith("Arrow")) return;
            e.preventDefault();
            const step=e.shiftKey?10:1;
            const dx=e.key==="ArrowRight"?step:e.key==="ArrowLeft"?-step:0;
            const dy=e.key==="ArrowDown"?step:e.key==="ArrowUp"?-step:0;
            set({...crop,x:clamp(crop.x+dx),y:clamp(crop.y+dy)});
          }}>
          <IconPhoto data={source.data} crop={crop}/>
          <span className="drop-crop-guide" aria-hidden="true"/>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{crop?"Перетащите картинку мышью или пальцем. Для точной настройки используйте стрелки на клавиатуре.":"Картинка поместится целиком. Для обрезки нажмите «Заполнить»."}</p>
      <div className="flex flex-wrap justify-between gap-2">
        <Button size="sm" variant={crop?"primary":"secondary"} aria-pressed={!!crop} onClick={()=>set(crop??center)}>Заполнить</Button>
        <Button size="sm" variant={!crop?"primary":"secondary"} aria-pressed={!crop} onClick={()=>set(null)}><Maximize size={14}/>Вписать</Button>
        <Button size="sm" variant="ghost" onClick={()=>set(center)}><RotateCcw size={14}/>Сбросить</Button>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" disabled={zoom<=100} aria-label="Уменьшить" onClick={()=>adjust(zoom-10)}><ZoomOut size={17}/></Button>
        <input type="range" aria-label="Масштаб картинки" min={100} max={400} value={zoom} onChange={e=>adjust(+e.target.value)} className="h-8 min-w-0 flex-1 accent-primary"/>
        <Button size="sm" variant="secondary" disabled={zoom>=400} aria-label="Увеличить" onClick={()=>adjust(zoom+10)}><ZoomIn size={17}/></Button>
        <span className="w-12 text-right text-sm tabular-nums">{zoom}%</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <div className="drop-emblem mr-auto text-base sm:text-xl" aria-label="Предпросмотр иконки" style={frame(look)}>
          <span className="block overflow-hidden" style={{width:look.size+"%",height:look.size+"%"}}>
            <IconPhoto data={source.data} crop={crop}/>
          </span>
        </div>
        <Button variant="secondary" className="max-sm:px-2" onClick={close}>Отмена</Button>
        <Button className="max-sm:px-2" onClick={()=>apply(crop)}>Применить кадр</Button>
      </div>
    </div>
  </Modal>;
}

export function frame(look:RewardIcon) {
  return {background:look.background,color:look.ink,borderRadius:look.shape==="ROUND"?"50%":"22%",
    clipPath:look.shape==="DIAMOND"?"polygon(50% 0,100% 50%,50% 100%,0 50%)":undefined};
}
