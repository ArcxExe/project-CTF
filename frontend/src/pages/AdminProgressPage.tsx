import { useEffect, useState } from "react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { adminProgressApi } from "@/shared/api/services/adminProgress";
import type { AdminProgressRow } from "@/shared/api/services/adminProgress";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Card } from "@/shared/ui/Card/Card";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Loader } from "@/shared/ui/Loader/Loader";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

export const AdminProgressPage = () => {
  const { push } = useToastStore();
  const [rows, setRows] = useState<AdminProgressRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    void adminProgressApi
      .getAll()
      .then(setRows)
      .catch((error: unknown) => {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить прогресс",
          variant: "error",
        });
      })
      .finally(() => setIsLoading(false));
  }, [push]);

  if (isLoading) {
    return <Loader label="Загружаем прогресс..." />;
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Прогресс участников"
        subtitle="Результаты, количество решенных задач и число попыток по каждому студенту."
        actions={
          <Badge tone="info" className="tabular-nums">
            Участников: {rows.length}
          </Badge>
        }
      />

      <Card className="p-3 sm:p-5">
        <DataTable
          columns={[
            { key: "participant", title: "Участник" },
            { key: "group", title: "Группа" },
            {
              key: "score",
              title: "Баллы",
              render: (row) => <span className="font-medium tabular-nums">{row.score}</span>,
            },
            {
              key: "solved",
              title: "Решено",
              render: (row) => <span className="tabular-nums">{row.solved}</span>,
            },
            {
              key: "attempts",
              title: "Попытки",
              render: (row) => <span className="tabular-nums">{row.attempts}</span>,
            },
          ]}
          rows={rows}
        />
      </Card>
    </div>
  );
};
