import { Link } from "react-router-dom";

type Game = "wheel" | "blackjack" | "crash" | "slots" | "poker" | "drop" | "roulette";
type Props = {
  game: Game;
  label: string;
} & ({ to: string } | { onClick: () => void });

export function GameTile(props: Props) {
  const className = "casino-tile casino-" + props.game;
  const content = <>
    <span className="casino-art" aria-hidden="true">
      {props.game === "slots" && <span className="casino-reels"><i /><i /><i /></span>}
      {props.game === "drop" && <span className="casino-lining" />}
      {props.game === "roulette" && <span className="casino-track"><span><i /></span></span>}
    </span>
    <span className="casino-label">{props.label}</span>
  </>;
  return "to" in props
    ? <Link className={className} to={props.to}>{content}</Link>
    : <button type="button" className={className} onClick={props.onClick}>{content}</button>;
}
