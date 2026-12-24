import {useState, type PointerEvent} from "react";

function hsv(hex:string) {
  const [r,g,b] = [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const v = Math.max(r,g,b), d = v-Math.min(r,g,b);
  const h = d===0 ? 0 : v===r ? (g-b)/d : v===g ? 2+(b-r)/d : 4+(r-g)/d;
  return {h:((h+6)%6)*60,s:v ? d/v : 0,v};
}

function rgb({h,s,v}:ReturnType<typeof hsv>) {
  return "#"+[5,3,1].map(n=>{
    const k = (n+h/60)%6;
    return Math.round(255*v*(1-s*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,"0");
  }).join("");
}

export function PaintPicker({value,change}:{value:string;change:(hex:string)=>void}) {
  const [last,remember] = useState(()=>hsv(value));
  const [input,write] = useState<string>();
  // Preserve hue on the gray axis while the user drags across black or white.
  const current = rgb(last)===value.toLowerCase() ? last : hsv(value);
  function update(patch:Partial<typeof current>) {
    const next = {...current,...patch};
    remember(next);
    change(rgb(next));
  }
  function pick(e:PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const clamp = (n:number)=>Math.min(1,Math.max(0,n));
    update({s:clamp((e.clientX-r.left)/r.width),v:clamp(1-(e.clientY-r.top)/r.height)});
  }
  return <div className="mt-3 space-y-2">
    <div className="relative h-28 touch-none cursor-crosshair rounded-sm"
      style={{background:"linear-gradient(transparent,#000),linear-gradient(to right,#fff,hsl("+current.h+" 100% 50%))"}}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);pick(e);}}
      onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))pick(e);}}>
      <span className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ring-1 ring-black/50"
        style={{left:current.s*100+"%",top:(1-current.v)*100+"%",background:value}}/>
    </div>
    <div className="flex items-center gap-2">
      <input type="range" className="h-3 min-w-0 flex-1 appearance-none rounded-full accent-white" min={0} max={360}
        aria-label="Оттенок корпуса" value={Math.round(current.h)} onChange={e=>update({h:Number(e.target.value)})}
        style={{background:"linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)"}}/>
      <input aria-label="Свой цвет" className="h-9 w-9 cursor-pointer" type="color" value={value} onChange={e=>change(e.target.value)}/>
      <input aria-label="Цвет корпуса HEX" className="ui-input !w-24 !px-2 font-mono text-sm" maxLength={7}
        value={input??value.toUpperCase()} onBlur={()=>write(undefined)} onChange={e=>{
          const hex=e.target.value;
          write(hex);
          if (/^#?[a-f0-9]{6}$/i.test(hex)) change("#"+hex.replace("#",""));
        }}/>
    </div>
  </div>;
}
