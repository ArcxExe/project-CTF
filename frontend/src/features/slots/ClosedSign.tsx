import { useId } from "react";
import "./closedSign.css";

export function ClosedSign() {
  const id = useId();
  return <div className="slot-reels slot-closed" role="status">
    <div className="slot-hanger">
      <svg aria-hidden="true" viewBox="0 0 800 360" preserveAspectRatio="none">
        <defs>
          <linearGradient id={id+"metal"} x1="0" y1="0" x2="1" y2="0">
            {["#734021","#f3bf60","#fff7bb","#9b5523","#ffde86","#65361e"].map((color,i)=>
              <stop key={color} offset={i/5} stopColor={color}/>)}
          </linearGradient>
          <filter id={id+"grain"} colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency=".007 .17" numOctaves="3" seed="6"/>
            <feColorMatrix type="saturate" values="0"/>
            <feComponentTransfer><feFuncA type="linear" slope="0" intercept="1"/></feComponentTransfer>
          </filter>
        </defs>
        {[135,665].map(x=><g key={x} transform={"translate("+x+" 0)"} stroke={"url(#"+id+"metal)"} fill="none">
          {Array.from({length:6},(_,i)=><g key={i} transform={"translate(0 "+(i*26-8)+")"}>
            <rect x="-8" y="-14" width="16" height="26" rx="8" strokeWidth="6"/>
            <rect x="-2" y="5" width="4" height="17" rx="2" strokeWidth="5"/>
          </g>)}
          <circle cy="162" r="23" strokeWidth="9"/>
        </g>)}
      </svg>
      <div className="slot-wood">
        <svg aria-hidden="true" viewBox="0 0 800 240" preserveAspectRatio="none">
          <rect width="800" height="240" filter={"url(#"+id+"grain)"}/>
        </svg>
        <i aria-hidden="true"/><i aria-hidden="true"/>
        <strong>Слоты отключены</strong>{" "}
        <span>преподавателем</span>
      </div>
    </div>
  </div>;
}
