import { memo, useId } from "react";

const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const suitNames = ["пик", "червей", "бубен", "треф"];
const rankNames = ["Туз", "Двойка", "Тройка", "Четвёрка", "Пятёрка", "Шестёрка", "Семёрка",
  "Восьмёрка", "Девятка", "Десятка", "Валет", "Дама", "Король"];
const ink = "#151c2a", scarlet = "#bd102c", gold = "#edb935", blue = "#204990", paper = "#fffefa";
const suits = [
  "M0 -10C-2 -6 -9 -3 -9 2C-9 7 -3 9 -1 4Q-1 8 -4 10H4Q1 8 1 4C3 9 9 7 9 2C9 -3 2 -6 0 -10Z",
  "M0 10C-2 5 -9 0 -9 -5C-9 -11 -2 -11 0 -6C2 -11 9 -11 9 -5C9 0 2 5 0 10Z",
  "M0 -10Q3 -4 8 0Q3 4 0 10Q-3 4 -8 0Q-3 -4 0 -10Z",
  "M-2 -1C-10 -11 10 -11 2 -1C12 -6 12 11 1 4Q1 8 4 10H-4Q-1 8 -1 4C-12 11 -12 -6 -2 -1Z",
];

type Point = [number, number];
const row = (y: number): Point[] => [[32, y], [68, y]];
const sides = [...row(27), ...row(113)];
const six = [...sides, ...row(70)];
const eight = [...sides, ...row(56), ...row(84)];
const layouts: Point[][] = [
  [], [], [[50, 27], [50, 113]], [[50, 27], [50, 70], [50, 113]],
  sides, [...sides, [50, 70]], six, [...six, [50, 48]], [...six, [50, 48], [50, 92]],
  [...eight, [50, 70]], [...eight, [50, 41], [50, 99]],
];

function Pip({ suit, x, y, size = 1 }: { suit: number; x: number; y: number; size?: number }) {
  return <path d={suits[suit]} transform={`translate(${x} ${y}) scale(${size}) rotate(${y > 70 ? 180 : 0})`} />;
}

function Corner({ suit, rank }: { suit: number; rank: number }) {
  return (
    <g>
      <text x="10.5" y="21" fontFamily="Georgia,'Liberation Serif','Times New Roman',serif" fontWeight="bold"
        fontSize={rank === 10 ? 17.5 : 21} letterSpacing={rank === 10 ? "-0.8" : undefined}
        textAnchor="middle">{ranks[rank - 1]}</text>
      <Pip suit={suit} x={10.5} y={32.5} size={0.64} />
    </g>
  );
}

function Ace({ suit }: { suit: number }) {
  if (suit !== 0) return <Pip suit={suit} x={50} y={70} size={2.3} />;
  return (
    <g>
      <Pip suit={0} x={50} y={70} size={3.45} />
      <g stroke={paper} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M50 42C42 54 23 62 23 78C23 94 41 96 47 83M50 42C58 54 77 62 77 78C77 94 59 96 53 83" />
        {[0, 1].map(i => <path key={i} transform={i ? "translate(100 0) scale(-1 1)" : ""}
          d="M50 51Q44 60 36 65C22 76 30 91 39 86C47 82 39 70 34 78Q33 82 37 81M44 64Q27 72 31 84M45 95L50 82" />)}
      </g>
      <path fill={paper} d="M50 54L53 67L61 71L53 74L50 86L47 74L39 71L47 67Z" />
      <path d="M50 63L53 71L50 77L47 71Z" />
    </g>
  );
}

// One half of an original, reversible court illustration in four printing inks.
function CourtHalf({ rank, suit }: { rank: number; suit: number }) {
  const queen = rank === 12, king = rank === 13;
  const coat = suit % 2 ? scarlet : blue;
  const sash = suit % 2 ? blue : scarlet;
  return (
    <g stroke={ink} strokeWidth="1.25" strokeLinejoin="round" strokeLinecap="round">
      <path fill={coat} d="M20 70V51L40 42L58 44L80 55V70Z" />
      <path fill={gold} d="M20 52L39 42L65 70H54L38 52L20 61Z" />
      <path fill={sash} d="M38 43L45 45L66 70H57L35 46Z" />
      <path fill={paper} d="M44 44L57 39L69 50L57 58Z" />
      <path fill={gold} d="M53 45L70 50L55 63L51 58L62 51L52 49Z" />
      <path fill={sash} d="M65 70L80 55V70Z" />
      <path d="M23 63L34 56L48 70M27 65L34 61L43 70M31 68L35 65L39 70M67 65L78 54" fill="none" stroke={paper} />
      <path d="M39 48L59 69M68 69L79 58" stroke={gold} strokeWidth="1.7" strokeDasharray="2.6 2.2" />
      <path fill={queen ? gold : ink} d="M36 25C27 35 38 39 29 46Q32 51 40 45L47 35L55 49Q69 51 67 43Q60 39 62 26Z" />
      <path fill={paper} d="M40 25L57 25L57 34L54 38V44L48 49L42 44L44 41H39L38 38L39 36L35 35L39 31Z" />
      <path d="M40 30Q44 27 47 30M41 31L45 31L43 32ZM41 33L39 35M38 37H42M44 41L48 39M51 31Q56 27 54 34L52 35"
        fill="none" strokeWidth="1.05" />
      <path d="M55 27Q54 41 62 43M58 27Q58 40 65 42M55 38Q56 46 63 46M34 40L37 37" fill="none" stroke={queen ? ink : paper} strokeWidth=".95" />
      {king && <path fill={ink} d="M38 36Q41 34 44 36L48 35L45 38L41 36ZM39 39Q46 41 50 32L50 41L46 48L40 46L37 41Z" />}
      {rank === 11 ? <>
        <path fill={scarlet} d="M33 21Q32 14 46 15Q54 10 62 16L66 24L45 26Z" />
        <path fill={gold} d="M49 24Q57 10 72 13Q67 22 56 20L53 24Z" />
        <path d="M53 22L69 14" />
      </> : <>
        <path fill={gold} d="M36 24L32 13L42 19L43 12L49 18L55 12L57 19L65 13L62 25Z" />
        <path fill={scarlet} d="M39 23L49 18L59 23Z" />
      </>}
      <path fill={gold} d="M34 23H63V27H34Z" />
      <path d="M36 25H61" strokeDasharray="2.6 2.2" />
      <g stroke="none"><Pip suit={suit} x={28} y={33} size={0.65} /></g>
      {queen ? <g transform="translate(73 40)">
        <path d="M0 4L-2 19M-1 14Q-9 13 -7 8Q-2 8 -1 14" fill={gold} />
        {[0, 72, 144, 216, 288].map(a => <circle key={a} transform={`rotate(${a})`} cy="-4" r="3" fill={scarlet} />)}
        <circle r="2.6" fill={gold} />
      </g> : <g fill={gold}>
        <path d="M71 55V36H75V54Z" />
        <path d="M73 20L79 31L73 37L67 31Z" />
        <path fill={sash} d="M73 25L76 30L73 33L70 30Z" />
        <path d="M69 38H77V41H69Z" />
      </g>}
      <path fill={paper} d="M70 48L77 46L78 51L72 55L67 52Z" />
      <path d="M73 49L77 48M74 51L77 50" strokeWidth=".9" />
    </g>
  );
}

export const Face = memo(function Face({ id }: { id: number }) {
  const suit = Math.floor(id / 13), rank = id % 13 + 1;
  const courtId = useId();
  return (
    <svg className="bj-face" viewBox="0 0 100 140" role="img" aria-label={rankNames[rank - 1] + " " + suitNames[suit]}
      shapeRendering="geometricPrecision" textRendering="geometricPrecision"
      fill={suit === 1 || suit === 2 ? scarlet : ink}>
      <Corner rank={rank} suit={suit} />
      <g transform="rotate(180 50 70)"><Corner rank={rank} suit={suit} /></g>
      {rank === 1 ? <Ace suit={suit} /> : rank <= 10 ?
        layouts[rank].map(([x, y]) => <Pip key={x + "-" + y} x={x} y={y} suit={suit} size={rank === 10 ? 0.98 : 1.1} />) :
        <g>
          <rect x="20" y="10" width="60" height="120" fill="none" stroke={ink} strokeWidth="1.5" />
          <g id={courtId}><CourtHalf rank={rank} suit={suit} /></g>
          <use href={"#" + courtId} transform="rotate(180 50 70)" />
        </g>}
    </svg>
  );
});

export const Back = memo(function Back() {
  const ornament = useId();
  return (
    <svg className="bj-back" viewBox="0 0 100 140" aria-hidden="true" fill="none" stroke={paper}>
      <rect x="5" y="5" width="90" height="130" rx="4" fill="#163e84" stroke="none" />
      <rect x="8" y="8" width="84" height="124" rx="2" />
      <rect x="10" y="10" width="80" height="120" rx="1" strokeWidth=".6" />
      <g id={ornament}>
        <g transform="translate(50 40)">
          {[11, 13, 24, 27].map(r => <circle key={r} r={r} strokeWidth={r === 24 ? 1.3 : .65} />)}
          {Array.from({ length: 24 }, (_, i) =>
            <g key={i} transform={`rotate(${15 * i})`}>
              <ellipse cy="-18" rx="2.7" ry="7" strokeWidth=".6" />
              <path d="M0 -3L0 -10" strokeWidth=".65" />
            </g>)}
          <circle r="4" fill={paper} />
        </g>
        {[0, 1].map(side => (
          <g key={side} transform={side ? "translate(100 0) scale(-1 1)" : ""}>
            <path d="M13 39Q26 14 41 13C10 7 8 29 20 24C26 20 20 15 17 19Q16 22 20 21M13 42Q14 68 43 67C21 64 29 51 18 54C11 55 13 67 19 64C24 62 20 57 18 60" />
            <path d="M13 12H22L13 18ZM12 32L18 28L12 45L19 52L12 50ZM27 67L34 70H22ZM14 65L18 69H12Z" fill={paper} />
          </g>
        ))}
      </g>
      <use href={"#" + ornament} transform="rotate(180 50 70)" />
      <path fill={paper} d="M37 70L50 65L63 70L50 75Z" />
      <path fill="#163e84" d="M43 70L50 67L57 70L50 73Z" />
    </svg>
  );
});
