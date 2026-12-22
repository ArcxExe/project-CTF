import { names, type Icon } from "./api";

const colors = {
  cherry: ["#ff8eaf","#ff143d","#be0024","#590020"],
  orange: ["#ffed81","#ffab08","#ff6a00","#b41f00"],
  lemon: ["#ffffbb","#fff231","#ffba00","#d37002"],
  plum: ["#e6c8ff","#9062ff","#4b1fb7","#200146"],
  grape: ["#ffd5fe","#f64af2","#ac0ca0","#450144"],
  green: ["#d0ff50","#73d804","#2a9206","#035314"],
  melon: ["#ffc074","#ff5441","#f62228","#a9031b"],
};

function Gloss() {
  return <ellipse cx="0" cy="0" rx="8" ry="4" fill="white" fillOpacity=".72" transform="rotate(-40)"/>;
}

export function SymbolDefs() {
  return <svg width="0" height="0" className="absolute" aria-hidden="true">
    <defs>
      {Object.entries(colors).map(([key, list]) => <radialGradient key={key} id={"fruit-"+key} cx=".32" cy=".24" r=".79">
        {list.map((color,i) => <stop key={color} offset={[0,.27,.72,1][i]} stopColor={color}/>)}
      </radialGradient>)}
      <linearGradient id="fruit-gold" x2=".22" y2="1">
        {["#fff9b3","#ffb40c","#fff99a","#ff9f04","#ac4100","#ffe464"].map((color,i) =>
          <stop key={color} offset={i*.2} stopColor={color}/>)}
      </linearGradient>
      <linearGradient id="fruit-red" x2=".1" y2="1">
        {["#fff2b9","#ff3034","#f70012","#a40005","#ff2717"].map((color,i) =>
          <stop key={color} offset={i*.25} stopColor={color}/>)}
      </linearGradient>
      <g id="fruit-leaf">
        <path d="M0 0Q10 -19 34 -9Q23 13 0 0" fill="url(#fruit-green)" stroke="#326608" strokeWidth=".8"/>
        <path d="M0 0Q13 -7 28 -8" stroke="#e4ff6a" strokeWidth="1" fill="none"/>
      </g>
      <g id="fruit-CHERRY">
        <path d="M28 62Q48 43 55 9Q54 30 69 66" stroke="#663808" fill="none" strokeWidth="5"/>
        <path d="M28 62Q48 43 55 9Q54 30 69 66" stroke="#c2d933" fill="none" strokeWidth="2"/>
        <use href="#fruit-leaf" transform="translate(54 13) rotate(35)"/>
        <use href="#fruit-leaf" transform="translate(53 14) scale(-.86 .88)"/>
        {[ [29,60,-16],[67,69,14] ].map(([x,y,a]) => <g key={x} transform={"translate("+x+" "+y+") rotate("+a+")"}>
          <path d="M0 -18C30 -29 33 13 9 22C-17 32 -35 -3 -18 -17Q-12 -22 0 -18" fill="url(#fruit-cherry)" stroke="#ff7780"/>
          <path d="M-6 -17Q1 -12 7 -18" fill="none" stroke="#980519" strokeWidth="2"/>
          <g transform="translate(-11 -8)"><Gloss/></g>
          <path d="M19 1Q16 15 6 17" fill="none" stroke="#ff587a" strokeWidth="2"/>
        </g>)}
      </g>
      <g id="fruit-ORANGE">
        <circle cx="50" cy="55" r="39" fill="url(#fruit-orange)" stroke="#ffa92a" strokeWidth="1.4"/>
        {Array.from({length:100},(_,i) => <circle key={i} cx={50+Math.cos(i*2.4)*Math.sqrt(i)*3.7}
          cy={55+Math.sin(i*2.4)*Math.sqrt(i)*3.7} r=".8" fill={i%2 ? "#fffcaf" : "#ad2300"} opacity=".32"/>)}
        <path d="M40 21L50 20L46 13L54 19L62 16L57 22L63 25L53 24L49 28L50 24Z" fill="#5c7f06"/>
        <use href="#fruit-leaf" transform="translate(53 20) rotate(-6)"/>
        <g transform="translate(29 35)"><Gloss/></g>
      </g>
      <g id="fruit-PLUM">
        <path d="M55 25Q71 16 70 5" fill="none" stroke="#d49939" strokeWidth="5"/>
        <path d="M67 21C30 5 -9 68 30 89C72 111 112 34 67 21" fill="url(#fruit-plum)" stroke="#a886ff"/>
        <path d="M63 21Q90 49 38 90" fill="none" stroke="#261063" strokeWidth="2" opacity=".7"/>
        <path d="M62 22Q84 49 40 87" fill="none" stroke="#c19fff" strokeWidth="1.5" opacity=".6"/>
        <use href="#fruit-leaf" transform="translate(65 16) scale(-1 1)"/>
        <g transform="translate(34 40) scale(1.5)"><Gloss/></g>
      </g>
      <g id="fruit-LEMON">
        <path d="M15 61Q4 56 13 46C16 19 54 9 74 21Q91 17 87 33C95 62 49 97 15 61"
          fill="url(#fruit-lemon)" stroke="#ffdf37" strokeWidth="2"/>
        <use href="#fruit-leaf" transform="translate(71 23) scale(-1 1) rotate(14)"/>
        <g transform="translate(32 35)"><Gloss/></g>
        <g transform="translate(58 55) rotate(19)">
          <path d="M-34 0A34 34 0 0 0 34 0Z" fill="#ffdb04" stroke="#ffe77c" strokeWidth="4"/>
          <path d="M-31 0A31 31 0 0 0 31 0Z" fill="#ffdc34" stroke="#fffbc7" strokeWidth="3"/>
          {[0,30,60,90,120,150].map(a => <path key={a} d="M0 0L30 0" stroke="#ffffdb" strokeWidth="2" transform={"rotate("+a+")"}/>)}
        </g>
      </g>
      <g id="fruit-GRAPES">
        <use href="#fruit-leaf" transform="translate(55 19) rotate(8)"/>
        <use href="#fruit-leaf" transform="translate(55 19) scale(-1 1)"/>
        <path d="M51 28Q65 9 53 5" stroke="#aadb28" strokeWidth="4" fill="none"/>
        {[[30,83],[24,63],[46,69],[65,56],[75,37],[34,42],[55,30],[45,51],[29,28],[59,48],[33,61]].map(([x,y]) =>
          <g key={x} transform={"translate("+x+" "+y+")"}>
            <circle r="13" fill="url(#fruit-grape)" stroke="#72006b" strokeWidth=".8"/>
            <g transform="translate(-5 -5) scale(.48)"><Gloss/></g>
          </g>)}
      </g>
      <g id="fruit-MELON" transform="rotate(34 50 50)">
        <ellipse cx="53" cy="50" rx="33" ry="45" fill="url(#fruit-green)" stroke="#ace625" strokeWidth="2"/>
        <path d="M57 7Q94 49 57 93Q107 49 57 7" fill="#14571b"/>
        <ellipse cx="43" cy="50" rx="28" ry="43" fill="url(#fruit-melon)" stroke="#fbffac" strokeWidth="5"/>
        {[[36,23],[49,23],[28,40],[45,36],[56,46],[30,59],[44,55],[52,67],[37,76]].map(([x,y]) =>
          <path key={x} d="M0 -4Q-5 4 0 4Q5 4 0 -4" transform={"translate("+x+" "+y+") rotate("+(x-40)+")"} fill="#41151a"/>)}
      </g>
      <g id="fruit-STAR">
        <path d="M50 4L64 34L97 38L73 61L79 94L50 78L21 94L27 61L3 38L36 34Z"
          fill="url(#fruit-gold)" stroke="#ffeb77" strokeWidth="2" strokeLinejoin="round"/>
        {[0,72,144,216,288].map(a => <g key={a} transform={"rotate("+a+" 50 53)"}>
          <path d="M50 10L62 37L50 53Z" fill="#d36102"/><path d="M50 10L38 37L50 53Z" fill="url(#fruit-gold)"/>
        </g>)}
      </g>
      <g id="fruit-SEVEN">
        <path d="M13 16Q29 6 51 13Q75 19 84 9L94 21Q59 57 60 92L22 92Q28 64 63 35Q28 43 20 31L16 42H7Z"
          stroke="#782800" strokeWidth="9" strokeLinejoin="round" fill="#930004"/>
        <path d="M13 14Q29 4 51 11Q75 17 84 7L94 19Q59 55 60 90L22 90Q28 62 63 33Q28 41 20 29L16 40H7Z"
          stroke="url(#fruit-gold)" strokeWidth="6" strokeLinejoin="round" fill="url(#fruit-red)"/>
        <path d="M15 21Q29 12 50 18T81 16M31 80Q38 59 63 39" fill="none" stroke="#ff9580" strokeWidth="2.5"/>
      </g>
    </defs>
  </svg>;
}

export function Fruit({icon}: {icon: Icon}) {
  return <svg className="slot-fruit" viewBox="0 0 100 100" role="img" aria-label={names[icon]}>
    <use href={"#fruit-"+icon}/>
  </svg>;
}
