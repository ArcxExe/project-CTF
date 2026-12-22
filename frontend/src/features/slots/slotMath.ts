import { bonusKeys, icons, type Icon, type Rules } from "./api";

export const percent = (n:number) => n > 0 && n < .00001 ? "<0,00001%" :
  n.toLocaleString("ru-RU",{maximumFractionDigits:5}) + "%";
const sum = (a:number[]) => a.reduce((x,y)=>x+y,0);

function stakeError(rules:Rules) {
  if (rules.enabled && !Object.values(rules.limits).some(limit=>limit.enabled))
    return "В разделе «Ставки» включите хотя бы один источник баллов.";
  for (const key of ["CTF","LAB","KT"] as const) {
    const {min,max} = rules.limits[key];
    const scale = key==="CTF" ? 1 : 100;
    if (min<1/scale || min>max || max>{CTF:100000,LAB:143,KT:100}[key] ||
        [min,max].some(n=>Math.abs(n*scale-Math.round(n*scale))>1e-7))
      return "Проверьте минимум и максимум в разделе «Ставки» для "+{CTF:"CTF",LAB:"ЛР",KT:"КТ"}[key]+".";
  }
  return "";
}

export function distribution(rules: Rules) {
  const {payouts,bonuses,factors,levels} = rules.table;
  const lineRate = 10000 - sum(Object.values(rules.bonusRates));
  const weight = (icon:Icon,i:number) => rules.symbols[icon] * rules.lengths[i] * factors[icon][i];
  const total = sum(icons.flatMap(icon=>rules.lengths.map((_,i)=>weight(icon,i))));
  const chance = (icon:Icon,i:number) => total>0 ? rules.winChance * lineRate / 10000 * weight(icon,i)/total : 0;
  const bonusChance = (key:typeof bonusKeys[number]) => rules.winChance*rules.bonusRates[key]/10000;
  const expected = sum(icons.flatMap(icon=>payouts[icon].map((x,i)=>x*chance(icon,i)))) +
    sum(bonusKeys.map(key=>bonuses[key]*bonusChance(key)));
  const biggestFruit = Math.max(...icons.filter(i=>i!=="STAR" && i!=="SEVEN").map(i=>payouts[i][2]));
  const minGarden = Math.max(biggestFruit,bonuses.FRUITS,bonuses.BASKET);
  const minJackpot = Math.max(11,payouts.SEVEN[2]);
  const invalid = lineRate<0 ? "Сумма долей бонусов превышает 100%."
    : Object.values(rules.bonusRates).some(x=>x<0) ? "В разделе «Частота комбинаций» доли не могут быть отрицательными."
    : [...rules.lengths,...Object.values(rules.symbols)].some(x=>x<1 || x>1000 || !Number.isInteger(x))
      ? "В разделе «Частота комбинаций» укажите целые веса от 1 до 1000."
    : lineRate>0 && !total ? "Оставьте хотя бы одну линейную комбинацию."
    : bonuses.SEVENS<minJackpot ? "Для джекпота нужно минимум "+minJackpot+"×, чтобы он оплачивался при выпадении 15 семёрок."
    : bonuses.ORCHARD<minGarden ? "Для фруктового сада нужно минимум "+minGarden+"×, чтобы он покрывал совпадающие комбинации."
    : factors.STAR[2]>0 && payouts.STAR[2]<=bonuses.STARS ? "Пять звёзд на линии должны стоить больше Звездопада."
    : levels.superWin<12 || levels.megaWin>1000 || !Number.isInteger(levels.superWin) || !Number.isInteger(levels.megaWin)
      ? "В разделе «Анимации выигрыша» укажите целые пороги от 12 до 1000."
    : levels.superWin>=levels.megaWin ? "Порог Mega Win должен быть выше Super Win."
    : Object.values(payouts).flat().concat(Object.values(bonuses)).some(x=>x<2 || x>1000 || !Number.isInteger(x))
      ? "Множители должны быть целыми числами от 2 до 1000."
    : Object.values(factors).flat().some(x=>x<0 || x>1000 || !Number.isInteger(x))
      ? "Укажите целые поправки от 0 до 1000%." : stakeError(rules);
  return {lineRate,expected,chance,bonusChance,invalid};
}
