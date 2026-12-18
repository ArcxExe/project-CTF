import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Club, WalletCards } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { poker, type Access } from "./api";
import { Exchange } from "./Exchange";

export function PokerLink({ admin }: { admin?: boolean }) {
  const navigate = useNavigate();
  const [access, setAccess] = useState<Access>();
  const [refund, setRefund] = useState(false);
  useEffect(() => {
    if (admin || refund) return;
    let active = true;
    const check = () => poker.access().then(a => { if (active) setAccess(a); }).catch(() => {});
    void check();
    const timer = window.setInterval(check, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [admin, refund]);
  if (admin || access?.enabled || access?.seated) return (
    <Button variant="secondary" onClick={() => navigate(admin ? "/admin/poker" : "/participant/poker")}>
      <Club size={17} /> {access?.seated ? "Вернуться за стол" : "Покер"}
    </Button>
  );
  if (!access?.balance) return null;
  return <>
    <Button variant="secondary" onClick={() => setRefund(true)}><WalletCards size={17} /> Вернуть фишки</Button>
    {refund && <Exchange close={() => setRefund(false)} onDone={() => window.location.reload()} />}
  </>;
}
