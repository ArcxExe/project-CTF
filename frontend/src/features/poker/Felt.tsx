import { useId } from "react";

// The dealer and the padded rail are purely decorative. The button still rotates among the seats.
export function Felt() {
  const id = useId().replace(/:/g, "");
  const rail = "M500 123 C388 123 394 72 259 72 C94 72 44 195 44 288 C44 491 252 569 500 569 C748 569 956 491 956 288 C956 195 906 72 741 72 C606 72 612 123 500 123Z";
  return <svg className="pk-surface" viewBox="0 0 1000 620" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <radialGradient id={id+"cloth"} cy=".42" r=".65">
        <stop stopColor="#16745b"/><stop offset=".66" stopColor="#0b5146"/><stop offset="1" stopColor="#07312f"/>
      </radialGradient>
      <linearGradient id={id+"rail"} x2="0" y2="1">
        <stop stopColor="#405052"/><stop offset=".22" stopColor="#1b2b2d"/><stop offset="1" stopColor="#081317"/>
      </linearGradient>
      <pattern id={id+"weave"} width="4" height="4" patternUnits="userSpaceOnUse">
        <path d="M0 4L4 0" stroke="#fff" opacity=".026"/>
      </pattern>
    </defs>
    <path d={rail} fill="none" stroke="#020c0f" strokeWidth="48" transform="translate(0 10)"/>
    <path d={rail} fill={"url(#"+id+"cloth)"} stroke={"url(#"+id+"rail)"} strokeWidth="44"/>
    <path d={rail} fill={"url(#"+id+"weave)"} stroke="#956943" strokeWidth="13"/>
    <path d={rail} fill="none" stroke="#f5ce90" strokeWidth="2"/>
    <path d={rail} fill="none" stroke="#fed69b" strokeOpacity=".42" strokeWidth="1.6"
      transform="translate(36 25) scale(.928 .92)"/>
  </svg>;
}

export function Dealer() {
  return <div className="pk-dealer" aria-label="Дилер">
    <svg viewBox="0 0 160 106" aria-hidden="true">
      <path fill="#bacdcd" d="M67 46L37 57Q30 59 22 78L14 94H146L138 78Q130 59 123 57L93 46Z"/>
      <path fill="#f7faf3" d="M69 44L48 54L62 95H98L112 54L91 44Z"/>
      <path fill="#142328" d="M59 49L80 87L101 49L119 56L110 96H50L41 56Z"/>
      <path fill="#304045" d="M57 49L72 79L49 62L55 59L50 54ZM103 49L88 79L111 62L105 59L110 54Z"/>
      <path fill="#db9770" d="M71 38H89V51L80 59L71 51Z"/>
      <path fill="#eab188" d="M61 23Q57 23 59 30Q60 34 63 34C67 55 93 55 97 34Q100 34 101 30Q103 23 99 23L96 10H64Z"/>
      <path fill="#231f20" d="M63 30C59 23 56 14 63 9Q67 0 84 3C103 3 104 18 97 30L94 17L89 13Q74 20 66 18Z"/>
      <path d="M69 24L76 23M84 23L91 24M76 39Q80 41 84 39" stroke="#694431" fill="none" strokeWidth="1.6" strokeLinecap="round"/>
      <path d="M80 27L78 33H81" fill="none" stroke="#bd7b59"/>
      <g fill="#231f20"><circle cx="73" cy="28" r="1.5"/><circle cx="87" cy="28" r="1.5"/>
        <path d="M71 54L80 58L89 54V65L80 61L71 65Z"/></g>
      <circle cx="80" cy="60" r="2.6" fill="#c79a57"/><rect x="95" y="69" width="12" height="6" rx="2" fill="#e8bd72"/>
      <path fill="#f5f6ef" d="M13 91L30 68L47 83L62 86L60 100H22Q12 99 13 91ZM147 91L130 68L113 83L98 86L100 100H138Q148 99 147 91Z"/>
      <path fill="#edb38b" d="M58 86Q79 82 79 96Q78 101 72 101L58 99ZM102 86Q81 82 81 96Q82 101 88 101L102 99Z"/>
      <g className="pk-shoe" transform="translate(66 78) rotate(-7 13 10)">
        <rect width="28" height="21" rx="3" fill="#c1c6c4"/><rect width="28" height="18" rx="3" fill="#1c4d8b" stroke="#fff" strokeWidth="2"/>
        <path stroke="#bed6f3" d="M5 9L14 4L23 9L14 14Z" fill="none"/>
      </g>
    </svg>
    <span>Дилер</span>
  </div>;
}

const values = [1000, 500, 100, 25, 10, 5, 1];

export function Chips({ amount }: { amount: number }) {
  let rest = amount;
  const piles = values.flatMap(value => {
    const count = Math.floor(rest / value);
    rest %= value;
    return count > 0 ? [{ value, count }] : [];
  });
  return <span className="pk-chips" aria-label={amount + " фишек"}>
    {piles.slice(0, 3).map(({ value, count }) =>
      <span key={value} className={"pk-pile pk-chip-" + value} title={count + " × " + value}>
        {Array.from({ length: Math.min(5, count) }, (_,i) => <i key={i} style={{ bottom: i*3 }} />)}
      </span>)}
    <b>{amount.toLocaleString("ru-RU")}</b>
  </span>;
}
