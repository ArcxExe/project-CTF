import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CircleDot } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { rouletteApi } from "./api";

export function RouletteLink({ admin }: { admin?: boolean }) {
  const navigate = useNavigate();
  const [enabled, setEnabled] = useState(admin);
  useEffect(() => {
    if (admin) return;
    let active = true;
    rouletteApi.state().then(s => { if (active) setEnabled(s.enabled); }).catch(() => {});
    return () => { active = false; };
  }, [admin]);
  if (!enabled) return null;
  return (
    <Button variant="secondary" onClick={() => navigate(admin ? "/admin/roulette" : "/participant/roulette")}>
      <CircleDot size={17} /> Рулетка
    </Button>
  );
}