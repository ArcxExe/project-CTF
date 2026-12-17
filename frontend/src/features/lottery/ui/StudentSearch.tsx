import { useState } from "react";
import { Check, Search, UserRound } from "lucide-react";
import type { GameHistoryInfo } from "@/shared/types/lottery";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";

interface Props {
  players: GameHistoryInfo["players"];
  selected: string;
  group?: string;
  onSelect: (id: string) => void;
}

const normalize = (value: string) => value.toLowerCase().replace(/ё/g, "е");

export function StudentSearch({ players, selected, group, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const terms = normalize(query).trim().split(/\s+/);
  const matches = open ? players.filter(player => {
    const label = normalize(player.name + " " + (player.groupName ?? "Без группы"));
    return terms.every(term => label.includes(term));
  }) : [];

  function choose(id: string) {
    setOpen(false);
    if (id !== selected) onSelect(id);
  }

  return <>
    <Button type="button" variant="secondary" aria-label="Найти студента" title="Найти студента"
      aria-haspopup="dialog" aria-expanded={open}
      className="w-10 shrink-0 border-primary/25 bg-primary/5 px-0 text-primary hover:bg-primary/10"
      onClick={() => { setQuery(""); setOpen(true); }}>
      <Search size={18} aria-hidden />
    </Button>
    <Modal open={open} title="Поиск студента" onClose={() => setOpen(false)}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          size={17} aria-hidden />
        <input autoFocus type="search" className="ui-input pl-10" aria-label="ФИО или группа"
          placeholder="ФИО или группа" value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && matches.length === 1) choose(matches[0].id);
          }} />
      </div>
      <div className="my-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{group ?? "Все группы"}</span>
        <span role="status">Найдено: {matches.length}</span>
      </div>
      <div className="max-h-[45dvh] overflow-y-auto rounded-sm border border-border">
        {matches.length === 0 && <p className="p-5 text-center text-sm text-muted-foreground">
          Студент не найден. Проверьте ФИО или выбранную группу.
        </p>}
        {matches.map(player => (
          <button type="button" key={player.id} aria-pressed={selected === player.id}
            className="flex w-full items-center gap-3 border-b border-border px-3 py-2.5 text-left text-sm last:border-0 hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary aria-pressed:bg-primary/5"
            onClick={() => choose(player.id)}>
            <UserRound className="shrink-0 text-muted-foreground" size={18} aria-hidden />
            <span className="min-w-0 flex-1 break-words font-medium">{player.name}</span>
            <span className="text-xs text-muted-foreground">{player.groupName ?? "Без группы"}</span>
            {selected === player.id && <Check className="shrink-0 text-primary" size={16} aria-hidden />}
          </button>
        ))}
      </div>
    </Modal>
  </>;
}
