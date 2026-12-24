import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { PackageOpen } from "lucide-react";
import { Button } from "@/shared/ui/Button/Button";
import { drop } from "./api";

export function DropLink({admin}:{admin?:boolean}) {
  const navigate = useNavigate();
  const [access,setAccess] = useState<{enabled:boolean;pending:boolean}>();
  useEffect(()=>{
    if (admin) return;
    let generation = 0;
    const check = async () => {
      const current = ++generation;
      try {
        const next = await drop.access();
        if (generation===current) setAccess(next);
      } catch { if (generation===current) setAccess(undefined); }
    };
    void check();
    const timer = window.setInterval(check,10000);
    window.addEventListener("focus",check);
    return ()=>{ generation++; clearInterval(timer); window.removeEventListener("focus",check); };
  },[admin]);
  if (!admin && !access?.enabled && !access?.pending) return null;
  return <Button variant="secondary" onClick={()=>navigate(admin ? "/admin/drop" : "/participant/drop")}>
    <PackageOpen size={17}/>{!admin && !access?.enabled ? "Завершить выбор награды" : "Кейсы"}
  </Button>;
}
