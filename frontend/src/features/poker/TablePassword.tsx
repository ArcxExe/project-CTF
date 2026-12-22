import { useState } from "react";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";
import { message, poker, validTablePassword } from "./api";

export function TablePassword({ table, close }: { table:string; close:() => void }) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const valid = validTablePassword(password);

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setError("");
    try {
      await poker.changePassword(table,password);
      setPassword("");
      setSaved(true);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return <Modal open title="Сменить пароль стола" onClose={close}>
    {saved ? <div className="space-y-4">
      <p role="status">Пароль изменён. Все игроки остались за столом.</p>
      <Button onClick={close}>Готово</Button>
    </div> : <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save(); }}>
      <p className="text-sm text-muted-foreground">Новый пароль потребуется при следующем входе. Игроки за столом продолжат игру.</p>
      <Input type={visible ? "text" : "password"} label="Новый пароль" autoComplete="new-password" required
        value={password} disabled={busy} onChange={e => setPassword(e.target.value)}/>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span className="text-muted-foreground">От 4 символов, до 72 байт</span>
        <label className="flex items-center gap-2"><input type="checkbox" checked={visible}
          onChange={e => setVisible(e.target.checked)}/>Показать пароль</label>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={close} disabled={busy}>Отмена</Button>
        <Button type="submit" disabled={!valid || busy}>{busy ? "Сохраняем…" : "Сменить пароль"}</Button>
      </div>
    </form>}
  </Modal>;
}
