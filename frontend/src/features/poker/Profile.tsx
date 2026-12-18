import { useEffect, useRef, useState } from "react";
import { Camera, RotateCcw } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";
import { message, poker, signed, type Profile, type Stats } from "./api";
import "./profile.css";

export function Avatar({ name, photo }: { name: string; photo?: string | null }) {
  const hue = Array.from(name).reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 160);
  return <span className="pk-avatar" aria-hidden="true" style={{ backgroundColor: "hsl(" + hue + " 41% 33%)" }}>
    {photo ? <img alt="" src={"data:image/jpeg;base64," + photo}/> : name.charAt(0).toUpperCase()}
  </span>;
}

export function PlayerStats({ stats: s }: { stats: Stats }) {
  return <div className="pk-stats">
    <div><span>Раздач · {s.wins + s.losses + s.ties}</span><strong>{signed(s.chipsWon - s.chipsLost)} ф.</strong></div>
    <div><span>Победы · {s.wins}</span><b>{signed(s.chipsWon)} ф.</b></div>
    <div><span>Поражения · {s.losses}</span><b>{signed(-s.chipsLost)} ф.</b></div>
    <div><span>Без изменений</span><span>{s.ties}</span></div>
    <p>Чистый результат без тренировок и обменов</p>
  </div>;
}

async function cropAvatar(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error("Выберите JPG, PNG или WebP до 5 МБ");
  const img = await createImageBitmap(file).catch(() => { throw new Error("Не удалось открыть изображение"); });
  try {
    const side = Math.min(img.width, img.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#133831";
    ctx.fillRect(0, 0, 160, 160);
    ctx.drawImage(img, (img.width-side)/2, (img.height-side)/2, side, side, 0, 0, 160, 160);
    return canvas.toDataURL("image/jpeg", .9).split(",")[1];
  } finally { img.close(); }
}

export function ProfileEditor({ close }: { close: () => void }) {
  const [profile, setProfile] = useState<Profile>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    poker.profile().then(p => { if (active) setProfile(p); }, e => { if (active) setError(message(e)); });
    return () => { active = false; };
  }, []);

  async function upload(file: File) {
    setBusy(true);
    setError("");
    try {
      const avatar = await cropAvatar(file);
      setProfile(p => p && { ...p, avatar });
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }

  async function save() {
    if (busy || !profile) return;
    setError("");
    setBusy(true);
    try {
      await poker.saveProfile({ nickname: profile.nickname?.trim() || null, avatar: profile.avatar });
      close();
    } catch (e) { setError(message(e)); setBusy(false); }
  }

  return <Modal open title="Мой профиль" onClose={close}>
    {!profile && !error && <p>Загрузка профиля…</p>}
    {profile && <form className="pk-edit" onSubmit={e => { e.preventDefault(); void save(); }}>
      <div>
        <Avatar name={profile.nickname?.trim() || profile.ctfName} photo={profile.avatar}/>
        <div>
          <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}/>
          <Button type="button" disabled={busy} variant="ghost" size="sm" onClick={() => input.current?.click()}>
            <Camera size={16}/> Выбрать фото
          </Button>
          {profile.avatar && <Button type="button" variant="ghost" size="sm" disabled={busy}
            onClick={() => setProfile({ ...profile, avatar: null })}>Убрать</Button>}
          <p>JPG, PNG или WebP до 5 МБ. Обрезка по центру.</p>
        </div>
      </div>
      <label>Никнейм в покере
        <input maxLength={24} value={profile.nickname ?? ""} placeholder={profile.ctfName}
          onChange={e => setProfile({ ...profile, nickname: e.target.value })}/>
        <small>Оставьте пустым, чтобы использовать ник CTF · {profile.ctfName}</small>
      </label>
      <PlayerStats stats={profile.stats}/>
      <footer>
        <Button type="button" variant="ghost" disabled={busy || (!profile.nickname && !profile.avatar)}
          onClick={() => { setProfile({ ...profile, nickname: null, avatar: null }); setError(""); }}>
          <RotateCcw size={15}/> Сбросить
        </Button>
        <Button type="submit" disabled={busy}>Сохранить</Button>
      </footer>
    </form>}
    {error && <p className="mt-2 text-danger" role="alert">{error}</p>}
  </Modal>;
}
