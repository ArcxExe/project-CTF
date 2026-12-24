import { useEffect, useId, useState, type CSSProperties } from "react";
import { defaultLook, drop, paints, type Appearance, type Theme } from "./api";

export function color(theme:Theme) {
  return {"--accent":paints[theme][1]} as CSSProperties;
}

const metals = {
  STEEL:["#dad4c9","#99958e","#585757","#858580"],
  BRASS:["#ffedb3","#daa760","#775032","#c9904c"],
  GRAPHITE:["#939fac","#56616e","#252e38","#414a53"],
};

// A six-case reel can render the same icon dozens of times in one frame.
const ARTWORK_CACHE_LIMIT = 100;
const artworkCache = new Map<string,string>();
const requests = new Map<string,ReturnType<typeof drop.artwork>>();

function readCachedArtwork(id:string) {
  const cached = artworkCache.get(id);
  if (cached === undefined) return undefined;
  artworkCache.delete(id);
  artworkCache.set(id,cached);
  return cached;
}

function writeCachedArtwork(id:string,data:string) {
  if (artworkCache.has(id)) artworkCache.delete(id);
  artworkCache.set(id,data);
  while (artworkCache.size > ARTWORK_CACHE_LIMIT) {
    const oldest = artworkCache.keys().next().value;
    if (oldest === undefined) break;
    artworkCache.delete(oldest);
  }
}

export function useArtwork(id?:string|null) {
  const cached = id ? artworkCache.get(id) : undefined;
  const [loaded,setLoaded] = useState<{id:string;data:string}|undefined>(
    ()=> id && cached !== undefined ? {id,data:cached} : undefined,
  );
  useEffect(()=>{
    if (!id) return;
    const hit = readCachedArtwork(id);
    if (hit !== undefined) {
      setLoaded(prev=>prev?.id===id && prev.data===hit ? prev : {id,data:hit});
      return;
    }
    let current = true;
    let request = requests.get(id);
    if (!request) {
      request = drop.artwork(id)
        .then(res=>{
          writeCachedArtwork(id,res.data);
          return res;
        })
        .finally(()=>requests.delete(id));
      requests.set(id,request);
    }
    request.then(({data})=>{ if(current)setLoaded({id,data}); })
      .catch(()=>{ /* Leave the built-in model visible if the image was removed. */ });
    return ()=>{current=false;};
  },[id]);
  if (!id) return undefined;
  if (cached !== undefined) return cached;
  return loaded?.id===id ? loaded.data : undefined;
}

function Picture({data,look,width,height}:{data:string;look:Appearance;width:number;height:number}) {
  const scale = look.zoom/100;
  return <svg width={width} height={height} overflow="hidden">
    <image href={"data:image/png;base64,"+data} preserveAspectRatio="xMidYMid meet"
      x={width*((1-scale)/2+look.x/100)} y={height*((1-scale)/2+look.y/100)}
      width={width*scale} height={height*scale}/>
  </svg>;
}

// An isolated palette per SVG keeps the miniature and the main case independent.
export function Crate({theme,appearance}:{theme:Theme;appearance?:Appearance|null}) {
  const look = appearance ?? defaultLook;
  const saved = useArtwork(look.imageId);
  const data = look.upload || saved;
  const [shine,light,shade,edge] = metals[look.trim];
  const key = useId().replace(/:/g,"");
  const fill = (id:string) => "url(#"+key+id+")";
  const badge = <g>
    <rect width="85" height="50" rx="5" fill="#272b2d" stroke={fill("alloy")} strokeWidth="2"/>
    {data ? <g transform="translate(2 2)"><Picture data={data} look={look} width={81} height={46}/></g> : <>
      {look.emblem==="CTF" && <>
        <text x="44" y="28" fill="#e3ded3" fontSize="24" fontWeight="900" letterSpacing="4" textAnchor="middle">CTF</text>
        <text x="44" y="40" fill="currentColor" fontSize="8" fontWeight="800" letterSpacing="4" textAnchor="middle">DROP</text>
      </>}
      {look.emblem==="STAR" && <path d="M42 5 48 18 63 20 52 30 55 44 42 37 29 44 32 30 21 20 36 18Z" fill="currentColor" stroke={shine}/>}
      {look.emblem==="GEM" && <g stroke={shine} strokeWidth="1.5">
        <path d="M18 18 29 8H56L67 18 42 43Z" fill="currentColor"/>
        <path d="M18 18H67M29 8 34 18 42 8 51 18 56 8M34 18 42 43 51 18" fill="none"/>
      </g>}
      <path d="M8 8h1M8 42h1M76 8h1M76 42h1" stroke={light} strokeWidth="3"/>
    </>}
  </g>;
  if (data && look.placement==="COVER") return <svg viewBox="0 0 320 240" className="drop-crate" aria-hidden="true">
    <Picture data={data} look={look} width={320} height={240}/>
  </svg>;
  return <svg viewBox="0 0 320 240" className="drop-crate" style={look.paint ? {color:look.paint} : color(theme)} aria-hidden="true">
    <defs>
      <linearGradient id={key+"paint"} x2=".08" y2="1">
        <stop stopColor="currentColor"/><stop offset="1" stopColor="currentColor" stopOpacity=".62"/>
      </linearGradient>
      <linearGradient id={key+"alloy"} x2=".15" y2="1">
        <stop stopColor={shine}/><stop offset=".18" stopColor={light}/>
        <stop offset=".56" stopColor={shade}/><stop offset="1" stopColor={edge}/>
      </linearGradient>
      <linearGradient id={key+"rubber"} x2="0" y2="1">
        <stop stopColor="#454849"/><stop offset=".12" stopColor="#292c30"/><stop offset="1" stopColor="#141517"/>
      </linearGradient>
      <radialGradient id={key+"shadow"}><stop stopColor="#080a0b"/><stop offset="1" stopOpacity="0"/></radialGradient>
      <pattern id={key+"grain"} width="4" height="4" patternUnits="userSpaceOnUse">
        <path d="M0 1H2M2 3H4" stroke="#000" strokeOpacity=".1"/>
      </pattern>
    </defs>
    <ellipse cx="157" cy="192" rx="157" ry="35" fill={fill("shadow")}/>
    <g strokeLinejoin="round" strokeLinecap="round">
      {look.model==="CHEST" ? <g transform="matrix(1 .09 0 1 35 77)">
        <path d="M0 26Q0 -52 70 -52H181Q246 -52 246 0V92L192 120H0Z" fill="#1c1918" stroke="#19191a" strokeWidth="5"/>
        <path d="M0 26Q0 -52 70 -52H181Q246 -52 246 0L192 26Z" fill="currentColor"/>
        <path d="M0 26Q0 -52 70 -52H181Q246 -52 246 0L192 26V120H0Z" fill={fill("paint")}/>
        <path d="M192 26Q192 -40 219 -41Q246 -32 246 0V92L192 120Z" fill="currentColor"/>
        <path d="M192 26Q192 -40 219 -41Q246 -32 246 0V92L192 120Z" opacity=".6" fill="#171619"/>
        <path d="M4 4H192M11 -15H194M22 -32H198M39 -44H207M2 58H192L245 32M2 87H192L245 60" fill="none" stroke="#171719" opacity=".42" strokeWidth="3"/>
        <path d="M15 115V27Q15 -52 86 -52M177 115V27Q177 -52 214 -42" stroke={fill("alloy")} strokeWidth="19" fill="none"/>
        <path d="M0 113H192L245 86M0 23H192L246 -3" stroke={fill("alloy")} strokeWidth="14" fill="none"/>
        <path d="M0 30H192L246 4" stroke="#1e2020" strokeWidth="4" fill="none"/>
        {[15,177].map(x=><g key={x}>{[-7,22,49,82,112].map(y=><circle key={y} cx={x} cy={y} r="3" fill={shade} stroke={shine}/>)}</g>)}
        <path d="M80 9H112V30L96 44 80 30Z" fill={fill("alloy")} stroke={shade} strokeWidth="2"/>
        <path d="M96 20V30" stroke="#17191b" strokeWidth="5"/><circle cx="96" cy="20" r="5" fill="#17191b"/>
        <g transform="translate(54 49)">{badge}</g>
      </g> : look.model==="VAULT" ? <g transform="matrix(1 .09 0 1 51 34)">
        <path d="M9 171V185H38V171M132 171V185H161V171M190 154V168L211 157V143" fill="#14171b"/>
        <path d="M6 1 54 -22H211Q220 -22 220 -12V142Q220 151 211 155L167 175Z" fill="currentColor"/>
        <path d="M162 6 218 -19V147L163 174Z" fill="#181920" opacity=".58"/>
        {[0,8,16,24].map(i=><path key={i} d={"M183 "+(113+i)+"l24 -12"} stroke="#23252b" strokeWidth="4"/>)}
        <rect width="173" height="176" rx="12" fill={fill("rubber")} stroke={fill("alloy")} strokeWidth="6"/>
        <rect x="9" y="10" width="155" height="156" rx="9" fill={fill("paint")} stroke="#14181c" strokeWidth="3"/>
        <rect x="9" y="10" width="155" height="156" rx="9" fill={fill("grain")}/>
        {[29,114].map(y=><rect key={y} x="-3" y={y} width="20" height="33" rx="4" fill={fill("alloy")}/>)}
        <circle cx="86" cy="88" r="63" fill={fill("rubber")} stroke={fill("alloy")} strokeWidth="5"/>
        <circle cx="86" cy="88" r="55" fill="none" stroke={light} strokeWidth="6" strokeDasharray="2 6.23"/>
        <circle cx="86" cy="88" r="46" fill={fill("alloy")}/>
        <g transform="translate(44 63)">{badge}</g>
        <path d="M82 121H90L86 128Z" fill="#18191d"/>
        <path d="M149 66V110" stroke={fill("alloy")} strokeWidth="9"/>
      </g> : <>
      <path d="M43 69 109 36 270 55Q284 56 284 69V168Q284 181 274 186L214 216 43 196Q33 194 33 184V82Z" fill="#111315"/>
      <g transform="matrix(1 .12 -1 .5 106 37)">
        <rect width="183" height="74" rx="12" fill="currentColor"/>
        <rect x="8" y="6" width="167" height="60" rx="8" fill="#14171b" fillOpacity=".2" stroke="#fff" strokeOpacity=".25" strokeWidth="2"/>
        {[15,26,37,48].map(y=><path key={y} d={"M54 "+y+"h75"} stroke="#25282b" strokeOpacity=".28" strokeWidth="5"/>)}
        {[18,144].map(x=><rect key={x} x={x} width="21" height="74" rx="2" fill={fill("rubber")}/>)}
      </g>
      <g transform="matrix(1 -.5 0 1 215 96)">
        <rect width="67" height="118" rx="9" fill="currentColor"/>
        <rect width="67" height="118" rx="9" fill="#11151a" opacity=".59"/>
        <path d="M1 31H66" stroke="#16181a" strokeWidth="7"/>
        <rect x="12" y="48" width="44" height="42" rx="8" fill="#16191c" stroke="#91918b"/>
        <path d="M17 74V57H51V74" stroke="#424344" strokeWidth="7" fill="none"/>
        <path d="M8 4V26M8 41V109M60 4V26M60 41V109" stroke="#232629" strokeWidth="9"/>
        <path d="M19 100H46M19 107H46" stroke="#181a1d" strokeWidth="3"/>
      </g>
      <g transform="matrix(1 .12 0 1 33 74)">
        <rect width="183" height="118" rx="9" fill="#151819"/>
        <rect width="183" height="118" rx="9" fill={fill("paint")}/>
        <rect width="183" height="118" rx="9" fill={fill("grain")}/>
        <path d="M5 3H178" stroke="#fff" strokeOpacity=".5" strokeWidth="2"/>
        <path d="M1 31H182" stroke="#17191b" strokeWidth="7"/>
        <path d="M1 36H182" stroke="#fff" strokeOpacity=".35"/>
        <path d="M1 10Q1 0 11 0H23V14H13V23H0ZM0 96H13V105H23V119H9Q0 119 0 109Z" fill={fill("rubber")}/>
        <path d="M1 10Q1 0 11 0H23V14H13V23H0ZM0 96H13V105H23V119H9Q0 119 0 109Z" transform="translate(183) scale(-1 1)" fill={fill("rubber")}/>
        {[18,144].map(x=><g key={x} transform={"translate("+x+")"}>
          <rect width="21" height="120" rx="3" fill={fill("rubber")}/>
          <path d="M4 6V114M17 6V114" stroke="#878177" strokeWidth=".8" strokeDasharray="2 3"/>
          <rect x="-3" y="17" width="27" height="36" rx="4" stroke="#141516" strokeWidth="2" fill={fill("alloy")}/>
          <rect x="1" y="23" width="19" height="21" rx="2" fill="#242628"/>
          <rect x="4" y="26" width="13" height="15" rx="2" fill={fill("alloy")}/>
          <circle cx="10" cy="48" r="1.8" fill="#1b1e21"/>
        </g>)}
        <path d="M57 17V-3Q57 -10 65 -10H118Q126 -10 126 -3V17" stroke="#16181a" strokeWidth="9" fill="none"/>
        <path d="M60 -6H122" stroke="#696c6b" strokeWidth="2"/>
        <g transform="translate(49 47)">{badge}</g>
      </g>
      </>}
    </g>
  </svg>;
}
