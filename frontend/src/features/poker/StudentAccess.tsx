import { useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Search, UserRoundCog } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { cn } from "@/shared/lib/cn";
import type { Admin, Settings, StudentRule } from "./api";

type Choice = StudentRule | "DEFAULT";
const options = [
  ["DEFAULT", "По умолчанию", "border-primary bg-primary text-primary-foreground"],
  ["ALLOW", "Разрешить", "border-emerald-700 bg-emerald-700 text-white"],
  ["DENY", "Запретить", "border-red-700 bg-red-700 text-white"],
] as const;
const pageSize = 6;
const normalize = (text: string) => text.toLowerCase().replace(/ё/g, "е");
const initial = { search: "", group: "", rule: "" };

export function StudentAccess({ data, update }: { data: Admin; update: (s: Partial<Settings>) => void }) {
  const {studentRules,onlySelected,enabled,groups:selected} = data.config.settings;
  return <AccessList students={data.students} groups={data.groups} rules={studentRules} enabled={enabled}
    onlySelected={onlySelected} inherits={group=>!selected.length || selected.includes(group ?? "")}
    save={studentRules=>update({studentRules})} game="Покер"/>;
}

export function AccessList({students,groups,rules,onlySelected,enabled,inherits,save,game}:{
  students:(Omit<Admin["students"][number],"nickname">&{nickname?:string|null})[];
  groups:Admin["groups"]; rules:Settings["studentRules"]; onlySelected:boolean; enabled:boolean;
  inherits:(group:string|null)=>boolean; save:(rules:Settings["studentRules"])=>void; game:"Покер"|"Кейсы";
}) {
  const [expanded, setExpanded] = useState(false);
  const [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(0);
  const groupNames = useMemo(() => new Map(groups.map(g => [g.id, g.name])), [groups]);
  const values = Object.values(rules);
  const allowCount = values.filter(v => v === "ALLOW").length;
  const matches = useMemo(() => {
    const terms = normalize(filters.search.trim()).split(/\s+/);
    return students.filter(student => {
      if (filters.group && (student.groupId ?? "none") !== filters.group) return false;
      const rule = rules[student.id];
      if (filters.rule === "custom" ? !rule : filters.rule && rule !== filters.rule) return false;
      const text = normalize([student.name, student.username, student.nickname].join(" "));
      return terms.every(term => text.includes(term));
    });
  }, [students, filters, rules]);
  const last = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
  const current = Math.min(page, last);
  const start = current * pageSize;

  function filter(patch: Partial<typeof initial>) {
    setFilters({ ...filters, ...patch });
    setPage(0);
    setExpanded(true);
  }

  function change(id: string, choice: Choice) {
    const studentRules = { ...rules };
    if (choice === "DEFAULT") delete studentRules[id];
    else studentRules[id] = choice;
    save(studentRules);
  }

  return <section className="space-y-3 rounded-md border border-border p-3 sm:p-4" aria-label="Личный доступ">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-semibold"><UserRoundCog size={19} className="text-primary"/> Личный доступ</h2>
      <Button variant="secondary" type="button" size="sm" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>
        {expanded ? <>Свернуть <ChevronUp size={15}/></> : <>Выбрать студентов <ChevronDown size={15}/></>}
      </Button>
    </div>
    <p className="text-sm text-muted-foreground">
      {!enabled ? (game==="Кейсы"?"Кейсы отключены":"Покер выключен")+" для всех. Личные правила начнут действовать после включения." :
        onlySelected ? "Играть смогут только студенты с личным разрешением. Группы не учитываются." :
        "Личное правило важнее настроек группы. «По умолчанию» отменяет его."}
    </p>
    <div className="grid min-w-0 gap-2 lg:grid-cols-[minmax(0,1fr)_180px_210px]">
      <label className="relative flex min-w-0 items-center">
        <Search size={16} className="pointer-events-none absolute left-3 text-muted-foreground"/>
        <input className="ui-input min-w-0 pl-9" type="search" placeholder={game==="Покер"?"ФИО, логин или ник":"ФИО или логин"}
          aria-label="Поиск студента для настройки доступа" value={filters.search}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); setExpanded(true); } }}
          onChange={e => filter({ search: e.target.value })}/>
      </label>
      <select className="ui-input min-w-0" aria-label="Группа студента" value={filters.group}
        onChange={e => filter({ group: e.target.value })}>
        <option value="">Все группы</option>
        <option value="none">Без группы</option>
        {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
      <select className="ui-input min-w-0" aria-label="Фильтр личных правил" value={filters.rule}
        onChange={e => filter({ rule: e.target.value })}>
        <option value="">Все правила</option>
        <option value="custom">Личные правила · {values.length}</option>
        <option value="ALLOW">Разрешения · {allowCount}</option>
        <option value="DENY">Запреты · {values.length - allowCount}</option>
      </select>
    </div>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
      <span>Разрешений · <b className="text-success">{allowCount}</b></span>
      <span>Запретов · <b className="text-danger">{values.length - allowCount}</b></span>
      {(filters.search || filters.group || filters.rule) &&
        <button type="button" className="text-primary hover:underline" onClick={() => filter(initial)}>Сбросить фильтры</button>}
    </div>
    {expanded && <>
      <ul className="divide-y divide-border border-y border-border">
        {matches.slice(start, start + pageSize).map(student => {
          const choice = rules[student.id] ?? "DEFAULT";
          const inherited = !onlySelected && inherits(student.groupId);
          const allowed = enabled && (choice === "ALLOW" || (choice === "DEFAULT" && inherited));
          const group = groupNames.get(student.groupId ?? "") ?? "Без группы";
          return <li key={student.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 flex-[1_1_240px] [overflow-wrap:anywhere]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <strong className="text-sm font-semibold">{student.name}</strong>
                <span className={cn("text-xs font-medium", allowed ? "text-success" : "text-danger")}>
                  {allowed ? "Есть доступ" : "Нет доступа"}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {[group, student.username || "Без аккаунта", student.nickname && "Покер · " + student.nickname].filter(Boolean).join(" · ")}
              </p>
            </div>
            <div role="group" aria-label={"Доступ · " + student.name + " · " + (student.username ?? group)}
              className="grid w-full grid-cols-2 gap-1 rounded-sm bg-muted p-1 min-[400px]:flex min-[400px]:flex-wrap sm:w-auto">
              {options.map(([value, label, active]) =>
                <button type="button" key={value} aria-pressed={choice === value}
                  className={cn("min-h-[34px] flex-1 whitespace-nowrap rounded-sm border px-2 text-xs font-medium first:col-span-2 sm:px-3",
                    choice === value ? active : "border-transparent text-muted-foreground hover:bg-surface")}
                  onClick={() => change(student.id,value)}>{label}</button>)}
            </div>
          </li>;
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span aria-live="polite">{matches.length ? `Показано ${start + 1}–${Math.min(matches.length,start + pageSize)} из ${matches.length}` : "Студенты не найдены"}</span>
        {last > 0 && <div className="flex gap-2">
          <Button type="button" size="sm" variant="secondary" aria-label="Предыдущие студенты" disabled={!current}
            onClick={() => setPage(current-1)}><ChevronLeft size={16}/></Button>
          <Button type="button" size="sm" variant="secondary" aria-label="Следующие студенты" disabled={current === last}
            onClick={() => setPage(current+1)}><ChevronRight size={16}/></Button>
        </div>}
      </div>
    </>}
  </section>;
}
