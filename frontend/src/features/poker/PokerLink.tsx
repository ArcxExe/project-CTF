import { useState } from "react";
import { useAccessPoll } from "@/features/lottery/model/useAccessPoll";
import { useNavigate } from "react-router-dom";
import { Club } from "lucide-react";
import { GameTile } from "@/features/lottery/ui/GameTile";
import { Button } from "@/shared/ui/Button/Button";
import { poker } from "./api";
import { Exchange } from "./Exchange";

export function PokerLink({ admin }: { admin?: boolean }) {
  const navigate = useNavigate();
  const [refund, setRefund] = useState(false);
  const { data: access } = useAccessPoll(poker.access, !admin && !refund);
  if (admin) return (
    <Button variant="secondary" onClick={() => navigate("/admin/poker")}>
      <Club size={17} /> Покер
    </Button>
  );
  if (access?.enabled || access?.seated) return (
    <GameTile game="poker" to="/participant/poker" label={access.seated ? "Вернуться за стол" : "Покер"} />
  );
  if (!access?.balance) return null;
  return <>
    <GameTile game="poker" label="Вернуть фишки" onClick={() => setRefund(true)} />
    {refund && <Exchange close={() => setRefund(false)} onDone={() => window.location.reload()} />}
  </>;
}
