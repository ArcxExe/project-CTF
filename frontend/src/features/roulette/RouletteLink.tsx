import { useAccessPoll } from "@/features/lottery/model/useAccessPoll";
import { useNavigate } from "react-router-dom";
import { CircleDot } from "lucide-react";
import { GameTile } from "@/features/lottery/ui/GameTile";
import { Button } from "@/shared/ui/Button/Button";
import { rouletteApi } from "./api";

export function RouletteLink({ admin }: { admin?: boolean }) {
  const navigate = useNavigate();
  const { data: access } = useAccessPoll(rouletteApi.access, !admin);
  if (!admin && !access?.enabled && !access?.pending) return null;
  if (!admin) return (
    <GameTile game="roulette" label={access?.enabled ? "Рулетка" : "Забрать выигрыш рулетки"} to="/participant/roulette" />
  );
  return (
    <Button variant="secondary" onClick={() => navigate("/admin/roulette")}>
      <CircleDot size={17} /> Рулетка
    </Button>
  );
}
