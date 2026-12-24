import { useAccessPoll } from "../model/useAccessPoll";
import { LockKeyhole, LockKeyholeOpen } from "lucide-react";
import { dodepApi } from "@/shared/api/services/dodep";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";

export function DodepAccessControl() {
  const { data, saving, checking, error, check, update } = useAccessPoll(dodepApi.status);
  const enabled = error ? undefined : data?.enabled;

  return (
    <Card className="flex flex-wrap items-center justify-between gap-4">
      <div className="basis-full space-y-2 sm:min-w-80 sm:flex-1">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold text-foreground">Доступ студентов к Додепу</h2>
          {enabled !== undefined && <Badge tone={enabled ? "success" : "danger"}>
            {enabled ? "Открыт" : "Закрыт"}
          </Badge>}
        </div>
        <p className="text-sm text-muted-foreground">
          {enabled === false
            ? "Меню и все игры заблокированы. После открытия Додепа будут действовать настройки каждой игры."
            : "Закрытие блокирует меню и все игры, включая уже открытые вкладки. Настройки игр сохраняются."}
          {" "}Таймеры текущих раундов продолжают идти.
        </p>
        {error && <p role="alert" className="text-sm text-danger">Не удалось подтвердить состояние доступа.</p>}
      </div>
      {enabled === undefined ? (
        <Button disabled={!error || checking} variant="secondary" onClick={check}>
          {checking ? "Проверяем…" : error ? "Повторить" : "Загрузка…"}
        </Button>
      ) : (
        <Button disabled={saving} variant={enabled ? "danger" : "primary"}
          onClick={() => update(signal => dodepApi.update(!enabled, signal))}>
          {enabled ? <LockKeyhole size={16} /> : <LockKeyholeOpen size={16} />}
          {saving ? "Сохраняем…" : enabled ? "Закрыть Додеп" : "Открыть Додеп"}
        </Button>
      )}
    </Card>
  );
}
