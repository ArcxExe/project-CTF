import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";
import { message, poker, type Wallet, type Target } from "./api";

export function quote(t: Target, amount: number, deposit: boolean, rate: number, available: number) {
  const chips = Math.round(amount * rate);
  const next = Math.round((t.current + (deposit ? -amount : amount)) * 100) / 100;
  const threshold = Math.round(t.max * 40) / 100;
  const risk = deposit && t.accepted && next < threshold;
  const valid = amount > 0 && Number.isSafeInteger(chips) && Math.abs(amount * rate - chips) < 1e-7
    && Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-7 && (t.source !== "CTF" || Number.isInteger(amount))
    && next >= 0 && (deposit || (chips <= available && next <= t.max));
  return { chips, next, threshold, risk, valid };
}

export function Exchange({ close, onDone }: { close: () => void; onDone: () => void }) {
  const [wallet, setWallet] = useState<Wallet>();
  const [mode, setMode] = useState("deposit");
  const [index, setIndex] = useState(0);
  const [amount, setAmount] = useState("");
  const [confirmed, confirm] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    poker.wallet().then(w => {
      setWallet(w);
      if (!w.canDeposit) setMode(w.lots.some(l => l.funded) ? "return" : "profit");
    }).catch(e => setError(message(e)));
  }, []);
  const deposit = mode === "deposit";
  const returning = mode === "return";
  const lots = wallet?.lots.filter(l => l.funded > 0) ?? [];
  const targets = wallet?.targets ?? [];
  const options = returning ? lots.map(l => {
    const target = targets.find(t => t.source === l.source && t.slot === l.slot)!;
    return l.source === "KT" ? { ...target, max: Math.max(target.max, l.originalMax) } : target;
  })
    : targets.filter(t => deposit ? t.current > 0 : t.current < t.max);
  const t = options[index];
  const lot = returning ? lots[index] : undefined;
  const rate = lot?.rate ?? t?.rate ?? 1;
  const available = lot?.funded ?? wallet?.profit ?? 0;
  const otherCompetition = lot?.source === "CTF" && lot.competition !== wallet?.competition;
  const q = t && quote(t, Number(amount), deposit, rate, available);
  function reset(value: string, i = 0) {
    setMode(value); setIndex(i); confirm(false); setAmount(""); setError("");
  }
  async function submit() {
    if (!wallet || !q?.valid || (q.risk && !confirmed) || busy) return;
    setBusy(true);
    try {
      await poker.transfer({ revision: wallet.revision, version: wallet.version, deposit, lotId: lot?.id,
        source: t.source, slot: t.slot, expected: t.current, points: Number(amount), confirmed });
      onDone();
      close();
    } catch (e) { setError(message(e)); setBusy(false); }
  }
  return <Modal open title="Обмен фишек" onClose={() => { if (!busy) close(); }}>
    <div className="space-y-4 text-sm">
      {wallet && <>
        <div className="flex flex-wrap gap-2">
          {[["deposit", "Пополнить", wallet.canDeposit], ["return", "Вернуть взнос", lots.length > 0],
            ["profit", "Вывести выигрыш", wallet.profit > 0]].map(([key, label, enabled]) =>
            <Button key={String(key)} size="sm" disabled={!enabled || busy} variant={mode === key ? "primary" : "secondary"}
              onClick={() => reset(String(key))}>{label}</Button>)}
        </div>
        <p>На счету <b>{wallet.balance}</b> фишек · Чистый выигрыш <b>{wallet.profit}</b></p>
        <p className="text-muted-foreground">Взнос возвращается на ту же работу по исходному курсу. Выигрыш сначала покрывает прошлые потери. Остаток можно направить на любую доступную работу или CTF.</p>
        {t ? <>
          <select className="ui-input" aria-label="Работа" value={index} onChange={e => reset(mode, +e.target.value)}>
            {options.map((v,i) => <option key={i} value={i}>{v.label} · {v.current}{v.source !== "CTF" && " / " + v.max} б.
              {returning ? " · " + lots[i].funded + " фишек" : ""} · 1 б. = {returning ? lots[i].rate : v.rate} ф.</option>)}
          </select>
          <Input type="number" label={deposit ? "Списать баллов" : "Зачислить баллов"} value={amount}
            min={0} step={t.source === "CTF" ? 1 : 0.01} placeholder="0" onChange={e => {
              setAmount(e.target.value); confirm(false); setError("");
            }} />
          {amount && (q.valid ? <div className="flex items-center gap-3 rounded-md border border-border p-3 font-semibold">
            {otherCompetition ? "На исходный счёт CTF +" + amount + " б." : <>{t.label} · {t.current} <ArrowRight size={15} /> {q.next} б.</>}
            <span className="ml-auto text-primary">{deposit ? "+" : "−"}{q.chips} ф.</span>
          </div> : <p className="text-danger">Проверьте остаток, максимум работы и сумму. Фишки и баллы CTF должны быть целыми.</p>)}
          {q.valid && q.risk && <div role="alert" className="space-y-3 rounded-md border border-amber-500/60 bg-amber-500/10 p-4">
            <strong className="flex items-center gap-2"><AlertTriangle size={18} /> Вы потеряете зачёт по {t.label}</strong>
            <p>Останется {q.next} б. при пороге {q.threshold} б. Для восстановления зачёта потребуется вернуть баллы. Проигранные фишки могут не вернуться.</p>
            <label className="flex items-start gap-2 font-medium"><input type="checkbox" className="mt-1" checked={confirmed} onChange={e => confirm(e.target.checked)} />
              Я понимаю риск потери зачёта и подтверждаю списание</label>
          </div>}
          <Button fullWidth disabled={busy || !q.valid || (q.risk && !confirmed)} onClick={submit}>
            {deposit ? "Обменять баллы на фишки" : "Зачислить баллы"}</Button>
        </> : <p>Нет доступных работ для этой операции.</p>}
      </>}
      {!wallet && !error && "Загружаем баланс…"}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  </Modal>;
}
