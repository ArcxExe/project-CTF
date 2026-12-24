import logo from "./dodep.webp";

// Bulb centres in the 1120 × 373 artwork. Animate five banks of lights as a wave.
const first = [
  [189,84],[215,84],[242,84],[269,84],[190,108],[185,133],[179,159],[171,183],[162,207],
  [263,108],[263,134],[262,160],[262,185],[262,210],[134,235],[157,233],[181,233],[210,233],
  [237,233],[261,233],[284,235],[131,259],[287,259],
];
const letters = [
  first,
  [[392,82],[419,87],[439,105],[449,131],[451,160],[449,189],[438,214],[418,234],[390,241],
    [362,234],[342,214],[332,187],[331,160],[334,131],[344,105],[363,87]],
  first.map(([x, y]) => [x + 348, y]),
  [[699,84],[726,84],[752,84],[777,84],[702,108],[703,133],[703,159],[703,185],[703,211],
    [704,234],[729,234],[755,234],[780,232],[729,157],[754,157]],
  [[851,84],[879,84],[905,84],[933,84],[959,84],
    ...[108,134,160,186,211,234].flatMap(y => [[851,y],[948,y]])],
];

export function CasinoSign() {
  return (
    <div className="casino-sign">
      <span className="casino-brand">CTF Platform</span>
      <h1>
        <img src={logo} width={1120} height={373} alt="Додеп" />
        <svg aria-hidden="true" viewBox="0 0 1120 373" className="casino-bulbs">
          <defs>
            <radialGradient id="casino-bulb">
              <stop offset="0.22" stopColor="white" />
              <stop offset="0.42" stopColor="#fffbbc" />
              <stop offset="1" stopColor="#ffbb23" stopOpacity="0" />
            </radialGradient>
          </defs>
          {letters.map((bulbs, i) => (
            <g key={i} style={{ animationDelay: i * 0.22 + "s" }} fill="url(#casino-bulb)">
              {bulbs.map(([x, y]) => <circle key={x + "-" + y} cx={x} cy={y} r="24" />)}
            </g>
          ))}
        </svg>
        <span className="casino-shine" aria-hidden="true" />
      </h1>
    </div>
  );
}
