import { useAccessPoll } from "@/features/lottery/model/useAccessPoll";
import { useNavigate } from "react-router-dom";
import { PackageOpen } from "lucide-react";
import { GameTile } from "@/features/lottery/ui/GameTile";
import { Button } from "@/shared/ui/Button/Button";
import { drop } from "./api";

export function DropLink({admin}:{admin?:boolean}) {
  const navigate = useNavigate();
  const { data: access } = useAccessPoll(drop.access, !admin, 10000);
  if (admin) return <Button variant="secondary" onClick={() => navigate("/admin/drop")}>
    <PackageOpen size={17}/>Кейсы
  </Button>;
  if (!access?.enabled && !access?.pending) return null;
  return <GameTile game="drop" to="/participant/drop"
    label={access.enabled ? "Кейсы" : "Завершить выбор награды"} />;
}
