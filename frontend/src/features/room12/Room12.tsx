import { useEffect, useState } from "react";
import { Volume2, VolumeX, Zap } from "lucide-react";
import { getSoundMuted, setSoundMuted } from "@/features/lottery/lib/casinoAudio";
import { useDuel } from "./useDuel";
import { canUse, inventory, items, lives, won,
  type Action, type Game, type Shell, type Side } from "./duel";
import { sound } from "./sound";
import { ActionLayer } from "./ActionLayer";
import "./room.css";

const sprites = import.meta.glob<string>("./*.webp", { eager: true, import: "default" });
const sprite = (id: string) => sprites["./" + id + ".webp"];
const names = { player: "Вы", keeper: "Дилер А.М." };
const shellNames = { live: "Боевой", blank: "Холостой" };
const positions = ["Первый", "Второй", "Третий", "Четвёртый", "Пятый", "Шестой", "Седьмой", "Восьмой"];

function Monitor({ game }: { game: Game }) {
  const { phase } = game;
  const max = lives[game.round - 1];
  return <section className="r12-monitor" aria-label="Жизни">
    <div className={phase.kind === "health" ? "r12-static" : ""}>
      {(["player", "keeper"] as const).map(side => {
        const hp = game[side].hp;
        const lost = (phase.kind === "eject" || phase.kind === "health") && phase.target === side ? phase.damage : 0;
        const visible = phase.kind === "eject" ? hp + lost : hp;
        return <div key={side}>
          <div>{names[side]}</div>
          <div role="img" aria-label={names[side] + " · " + visible + " из " + max}>
            {Array.from({ length: max }, (_, i) =>
              <Zap key={i} strokeWidth={1} fill="currentColor" data-dim={i >= visible}
                data-lost={phase.kind === "health" && i >= hp && i < hp + lost} />)}
          </div>
        </div>;
      })}
    </div>
  </section>;
}

function ShellSprite({ type }: { type: Shell }) {
  return <img className="r12-shell" alt={shellNames[type]} src={sprite(type + "_shell")} />;
}

function AmmoRail({ game }: { game: Game }) {
  const { phase } = game;
  return <div className="r12-load">
    {Array.from({ length: 8 }, (_, i) => <span key={i}>
      {phase.kind === "show" && i < phase.size && <ShellSprite type={i < phase.live ? "live" : "blank"} />}
    </span>)}
  </div>;
}

function Signal({ game }: { game: Game }) {
  const { phase, turn } = game;
  if (phase.kind === "skip" || (phase.kind === "use" && phase.item === "cuffs")) {
    const target = game.cuffed;
    return <div className="r12-signal">
      <img className="r12-used" src={sprite("cuffs")} alt="Наручники" />
      <p>{phase.kind === "skip"
        ? target === "player" ? "Вы пропускаете ход" : "Дилер А.М. пропускает ход"
        : target === "player" ? "Ваши руки скованы" : "Дилер А.М. в наручниках"}</p>
    </div>;
  }
  if (phase.kind === "show") {
    const { live, size } = phase;
    const blank = size - live;
    return <div className="r12-signal">
      <p>{live} {live === 1 ? "боевой" : "боевых"}. {blank} {blank === 1 ? "холостой" : "холостых"}.</p>
    </div>;
  }
  if (phase.kind === "eject") {
    return <div className="r12-eject"><ShellSprite type={phase.shell} /></div>;
  }
  if (phase.kind === "aim") {
    const target = phase.target === "self" ? "на себя" : turn === "player" ? "на Дилера А.М." : "на вас";
    return <p className="r12-cue">{names[turn]} · {target}</p>;
  }
  if (phase.kind !== "use") return null;
  const { item, position, reading } = phase;
  if (reading && item === "scope") {
    return <div className="r12-signal">
      <ShellSprite type={reading} /><p>{shellNames[reading]}</p>
    </div>;
  }
  if (item === "radio" && turn === "player") return <p className="r12-cue">
    {position === undefined || !reading ? "Как невезуче…" : positions[position] + " патрон — " + shellNames[reading]}
  </p>;
  return <div className="r12-signal">
    <img className="r12-used" src={sprite(item)} alt="" />
    <p>{names[turn]} · {items[item][0]}</p>
  </div>;
}

function Kit({ side, game, onUse }: { side: Side; game: Game; onUse?: (slot: number) => void }) {
  return <div className={"r12-kit r12-" + side} role="group" aria-label={"Предметы · " + names[side]}>
    {Array.from({ length: 8 }, (_, i) => {
      const { phase } = game;
      const gap = game.turn === side && (phase.kind === "use" || phase.kind === "eject") ? phase.slot : undefined;
      const item = game[side].kit[gap !== undefined && i >= gap ? i - 1 : i];
      if (i === gap) return <span key={i} />;
      if (!item) return <span key={i} />;
      const [name, description] = items[item];
      const fresh = game.phase.kind === "deal" && i >= game.phase[side];
      const image = <img src={sprite(item)} alt={name} data-fresh={fresh} draggable={false} />;
      if (side === "keeper") return <span key={i} title={name}>{image}</span>;
      const enabled = onUse && canUse(game, item);
      const tipId = "r12-tip-" + i;
      return <button key={i} disabled={!onUse} aria-disabled={!enabled} aria-label={name}
        aria-describedby={tipId} onClick={() => enabled && onUse(i)}>
        {image}
        <span id={tipId} className="r12-tip">{name} · {description}{!enabled && " Недоступно."}</span>
      </button>;
    })}
  </div>;
}

function Table({ game, move, raised, setRaised }: {
  game: Game; move: (action: Action) => void; raised: boolean; setRaised: (raised: boolean) => void;
}) {
  const ready = game.phase.kind === "turn" && game.turn === "player";
  const aim = ready && raised;
  const phase = game.phase.kind;
  return <section className="r12-table" data-phase={phase}>
    <div className="r12-board">
      <Kit game={game} side="keeper" />
      <AmmoRail game={game} />
      <div className="r12-weapon" data-raised={aim || phase === "aim"} data-charged={game.charged}>
        <button className="r12-pick" aria-expanded={aim} aria-label={aim ? "Опустить оружие" : "Поднять оружие"}
          disabled={!ready} onClick={() => setRaised(!raised)}>
          <img alt="" draggable={false} src={sprite("pump")} />
        </button>
      </div>
      <Kit game={game} side="player" onUse={ready && !raised ? move : undefined} />
    </div>
    <Monitor game={game} />
    {game.phase.kind === "deal" && game.phase.player < 8 &&
      <div className="r12-drawer" aria-hidden="true">
        {game.player.kit.slice(game.phase.player).map((item, i) =>
          <img key={i} alt="" src={sprite(item)} />)}
      </div>}
    <div className="r12-switch">
      <span>Раунд 0{game.round}</span>
      <span>{phase === "deal" ? "Раздача" : phase === "show" ? "Зарядка" :
        phase === "eject" ? "Перезарядка" : game.turn === "player" ? "Ваш ход" : "Дилер А.М."}</span>
    </div>
    {game.cuffed && <div className="r12-bound"><img src={sprite("cuffs")} alt="" />{names[game.cuffed]}</div>}
  </section>;
}

function Rules({ close }: { close: () => void }) {
  return <section className="r12-rules">
    <h2>Порядок дуэли</h2>
    <p>Победите Дилера А.М. в трёх раундах. После поражения дуэль начинается с первого раунда.</p>
    <p>Запомните состав зарядки. Красный патрон боевой, синий холостой. Порядок случаен.
      Нажмите на оружие и выберите цель. Холостой на себя сохраняет ход. Боевой снимает жизнь.</p>
    <p>При новой зарядке вы ходите первым, если на вас нет наручников. Камера следует за ходом.
      Наклониться — колесо вниз, W или ↓. Откинуться — колесо вверх, S или ↑.</p>
    <p>Слева и справа ваши приборы. Нажмите на предмет, чтобы применить его.
      Приборы Дилера А.М. лежат на дальнем краю.</p>
    <ul>{inventory.map(id => <li key={id}>
      <img src={sprite(id)} alt="" /><span><b>{items[id][0]}</b> · {items[id][1]}</span>
    </li>)}</ul>
    <button onClick={close}>[ Понятно ]</button>
  </section>;
}

function useCamera(turn: Side | undefined) {
  const [manual, setManual] = useState<Side>();
  useEffect(() => {
    setManual(undefined);
    if (!turn) return;
    function onWheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      setManual(e.deltaY > 0 ? "player" : "keeper");
    }
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (e.key === "ArrowDown" || e.code === "KeyW") setManual("player");
      else if (e.key === "ArrowUp" || e.code === "KeyS") setManual("keeper");
      else return;
      e.preventDefault();
    }
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  }, [turn]);
  const leaning = !!turn && (manual ?? turn) === "player";
  return { leaning, toggle: () => setManual(leaning ? "keeper" : "player") };
}

export default function Room12({ exit }: { exit: () => void }) {
  const { game, raised, setRaised, pending, failure, send } = useDuel();
  const busy = pending || !!failure;
  const [muted, setMuted] = useState(getSoundMuted);
  const [rules, setRules] = useState(false);
  const end = game?.phase.kind === "end";
  const victory = game && won(game);
  const loss = game && !game.player.hp;
  const phase = game?.phase;
  const hit = phase?.kind === "eject" && phase.target && phase.shell === "live";
  const allowHelp = !game || end || (phase?.kind === "turn" && game.turn === "player");
  const playing = game && !end && !rules;
  const shooting = phase?.kind === "aim" || (phase?.kind === "eject" && phase.target);
  const health = phase?.kind === "health";
  const preview = phase?.kind === "show";
  const restraint = phase?.kind === "skip" || (phase?.kind === "use" && phase.item === "cuffs");
  const freeLook = playing && (phase?.kind === "turn" || phase?.kind === "deal");
  const { leaning: lookingDown, toggle } = useCamera(freeLook ? game.turn : undefined);
  const leaning = freeLook ? lookingDown : playing && !shooting && !health && !restraint && game.turn === "player";
  const impact = phase?.kind === "eject" && phase.damage ? phase.target : undefined;
  const fallen = impact === "keeper" || (health && phase.target === "keeper") || (end && !loss);
  const face = fallen ? "shock" : impact === "player" || (end && loss) ? "laugh"
    : phase?.kind === "aim" || phase?.kind === "use" ? "angry" : "grin";

  useEffect(() => {
    if (game && !getSoundMuted()) sound(game.phase);
  }, [game]);

  // Warm all sprites on entry so a short reveal never waits on its first request.
  useEffect(() => {
    for (const src of Object.values(sprites)) new Image().src = src;
  }, []);

  useEffect(() => {
    if (busy) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (rules) setRules(false);
      else setRaised(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, rules, setRaised]);

  function move(action: Action) {
    if (!busy) void send(typeof action === "number" ? `${action}` : action);
  }

  function begin() {
    void send(game && !loss && !victory ? "next" : "start");
  }

  return <main className="r12" aria-busy={pending} data-view={preview ? "ammo" : health ? "health" : leaning ? "table" : "keeper"}>
    <div className="r12-room" {...(busy ? { inert: "" } : {})} data-hit={!!hit} data-impact={impact}>
      <div className="r12-scene">
        <div className="r12-operator" data-active={game?.turn === "keeper"} data-face={face} data-fallen={!!fallen} />
        {playing ? <Table game={game} raised={raised} setRaised={setRaised} move={move} /> :
          <div className="r12-table" aria-hidden="true"><div className="r12-board" /></div>}
      </div>
      <ActionLayer game={game} raised={raised} sprite={sprite} leaning={!!leaning} paused={!!end || rules} />
      {playing && <div className="r12-overlay" aria-live="polite">
        {raised && <>
          <button className="r12-up" onClick={() => move("opponent")}>↑ [ Выстрелить в Дилера А.М. ]</button>
          <button className="r12-down" onClick={() => move("self")}>↓ [ Выстрелить в себя ]</button>
        </>}
        <Signal game={game} />
      </div>}
      {(!game || end) && !rules && <section className="r12-start" data-victory={!!victory}>
        {victory && <div className="r12-prize" aria-hidden="true">
          <div>♠</div>
          {Array.from({ length: 18 }, (_, i) => <i key={i} style={{ transform: "rotate(" + i * 20 + "deg)" }} />)}
        </div>}
        <p>{game ? "Раунд 0" + game.round : "Подземная АТС"}</p>
        <h1>{!game ? "Додеп: Подвал" : victory ? "Вы победили" : loss ? "Связь прервана" : "Раунд пройден"}</h1>
        {victory && <p>«Ночная тема» открыта в меню Додепа</p>}
        <button onClick={victory ? exit : begin}>
          [ {!game ? "Начать дуэль" : victory ? "В меню Додепа" : loss ? "Начать заново" : "Следующий раунд"} ]
        </button>
        <button onClick={victory ? begin : () => setRules(true)}>
          [ {victory ? "Сыграть ещё" : "Правила и предметы"} ]
        </button>
      </section>}
    </div>
    {failure && <div className="r12-error" role="alert">
      <p>{failure.stale ? "Дуэль изменилась в другой вкладке." : failure.message || "Нет ответа от сервера."}</p>
      <button onClick={failure.forbidden ? exit : () => void send(failure.stale ? "start" : failure.action)}>
        {failure.forbidden ? "[ В меню Додепа ]" : failure.stale ? "[ Начать заново ]" : "[ Повторить запрос ]"}
      </button>
    </div>}
    <header>
      <button onClick={exit}>← Додеп</button>
      <button aria-label="Правила" aria-expanded={rules} disabled={busy || !allowHelp} onClick={() => { setRaised(false); setRules(!rules); }}>[ ? ]</button>
      <button aria-label={muted ? "Включить звук" : "Выключить звук"}
        onClick={() => { setSoundMuted(!muted); setMuted(!muted); }}>
        <span>[ Звук {muted ? "-" : "+"} ]</span>
        {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
      </button>
    </header>
    {freeLook && <button className="r12-camera" onClick={toggle}>
      {leaning ? "[ ▲ Взгляд на Дилера А.М. ]" : "[ ▼ Наклониться к столу ]"}
    </button>}
    {rules && <Rules close={() => setRules(false)} />}
  </main>;
}
