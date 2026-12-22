import { useState } from "react";
import { Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Modal } from "@/shared/ui/Modal/Modal";
import { Button } from "@/shared/ui/Button/Button";
import { LinePreview, Payline } from "./Payline";

type Props = { lines: string[]; change: (next: string[]) => void };
const blank = ["","","","",""];

export function LineSettings({lines,change}: Props) {
  const [index, select] = useState<number | null>(null);
  const [rows, setRows] = useState(blank);
  const [deleting, setDeleting] = useState(false);
  const path = rows.join("");
  const duplicate = lines.findIndex((line,i) => i !== index && line === path);
  const adding = index === lines.length;
  function open(i:number) {
    setRows(lines[i]?.split("") ?? blank);
    select(i);
    setDeleting(false);
  }
  function apply(next:string[]) {
    change(next);
    select(null);
  }
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">Нажмите на схему, чтобы изменить или удалить линию.</p>
      <Button type="button" size="sm" disabled={lines.length >= 243} onClick={() => open(lines.length)}>
        <Plus size={16}/>Добавить линию
      </Button>
    </div>
    <div className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3 lg:grid-cols-5">
      {lines.map((line,i) => <button key={line} type="button" aria-label={"Изменить линию "+(i+1)}
        className="group flex items-center justify-between gap-1 rounded-md border border-border px-3 py-2.5 text-sm tabular-nums hover:border-primary hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary"
        onClick={() => open(i)}>
        <span className="text-muted-foreground">№{i+1}</span><LinePreview path={line}/>
        <Pencil size={14} className="text-muted-foreground group-hover:text-primary"/>
      </button>)}
    </div>
    <p className="text-xs text-muted-foreground">Изменения вступят в силу после нажатия «Сохранить настройки».</p>
    {index !== null && <Modal open onClose={() => select(null)}
      title={adding ? "Новая линия выплат" : "Линия выплат №"+(index+1)}>
      <p className="text-sm text-muted-foreground">Выберите по одной клетке в каждом столбце. Повторное нажатие снимает выбор.</p>
      <div className="slot-line-editor" role="group" aria-label="Схема линии">
        {Array.from({length:15},(_,i) => {
          const col = i%5, row = String(Math.floor(i/5));
          const selected = rows[col] === row;
          return <button key={i} type="button" aria-label={"Барабан "+(col+1)+", ряд "+(+row+1)}
            aria-pressed={selected} disabled={deleting}
            onClick={() => setRows(rows.map((prev,j) => j !== col ? prev : selected ? "" : row))}/>;
        })}
        {path.length === 5 && <Payline path={path}/>}
      </div>
      {deleting ? <div className="space-y-3">
        <p>Удалить линию №{index+1}? Остальные линии получат новые номера.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setDeleting(false)}>Назад</Button>
          <Button type="button" variant="danger" onClick={() => apply(lines.filter((_,i) => i !== index))}>Удалить</Button>
        </div>
      </div> : <>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span role="status" className={duplicate >= 0 ? "text-danger" : "text-muted-foreground"}>
            {duplicate >= 0 ? "Уже есть линия №"+(duplicate+1) : "Выбрано "+path.length+" из 5"}
          </span>
          <Button type="button" size="sm" variant="ghost" disabled={!path.length} onClick={() => setRows(blank)}>
            <RotateCcw size={14}/>Очистить
          </Button>
        </div>
        {path.length === 5 && duplicate < 0 && lines.some((v,i) => i !== index && v.startsWith(path.slice(0,3))) &&
          <p className="mt-2 text-xs text-muted-foreground">Первые три клетки совпадают с другой линией. Из таких линий оплачивается одно самое длинное совпадение.</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
          {!adding && <Button type="button" variant="ghost" className="text-danger" disabled={lines.length===1}
            title={lines.length===1 ? "Оставьте хотя бы одну линию" : undefined}
            onClick={() => setDeleting(true)}><Trash2 size={16}/>Удалить линию</Button>}
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" onClick={() => select(null)}>Отмена</Button>
            <Button type="button" disabled={path.length!==5 || duplicate>=0 || path===lines[index]}
              onClick={() => apply(adding ? [...lines,path] : lines.map((v,i) => i===index ? path : v))}>
              {adding ? "Добавить" : "Применить"}
            </Button>
          </div>
        </div>
      </>}
    </Modal>}
  </>;
}
