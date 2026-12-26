import { formatClaimOutcome, formatPromoEffect, PROMO_STATUS_META } from "@/features/promo/lib/promoFormat";
import type { PromoCode, PromoCodeClaim } from "@/shared/api/services/promoCodes";
import { formatDateTime } from "@/shared/lib/formatDuration";
import { Badge } from "@/shared/ui/Badge/Badge";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";

export interface AdminPromoHistoryModalProps {
  open: boolean;
  promoCode: PromoCode | null;
  claims: PromoCodeClaim[];
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
}

export const AdminPromoHistoryModal = ({
  open,
  promoCode,
  claims,
  isLoading,
  error,
  onClose,
}: AdminPromoHistoryModalProps) => {
  const statusMeta = promoCode ? PROMO_STATUS_META[promoCode.status] : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={
        promoCode
          ? `История применений промокода ${promoCode.code}`
          : "История применений промокода"
      }
    >
      <div className="space-y-4">
        {promoCode && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border bg-muted/50 px-4 py-3 text-sm">
            <span className="font-mono text-xs font-semibold tabular-nums">{promoCode.code}</span>
            <span className="font-medium text-foreground">
              {formatPromoEffect(promoCode.modifierType, promoCode.value)}
            </span>
            {statusMeta && <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>}
            <span className="text-muted-foreground tabular-nums">
              Использовано: {promoCode.usedCount} из {promoCode.maxUses}
            </span>
            <span className="text-muted-foreground">
              {promoCode.expiresAt ? `До ${formatDateTime(promoCode.expiresAt)}` : "Без срока"}
            </span>
          </div>
        )}

        {isLoading ? (
          <Loader label="Загружаем историю применений..." />
        ) : error ? (
          <div role="alert" className="rounded-md border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            {error}
          </div>
        ) : (
          <DataTable
            columns={[
              {
                key: "studentName",
                title: "Студент",
                render: (claim) => <span className="font-medium">{claim.studentName}</span>,
              },
              {
                key: "groupName",
                title: "Группа",
                render: (claim) => (
                  <span className="text-muted-foreground">{claim.groupName || "—"}</span>
                ),
              },
              {
                key: "claimedAt",
                title: "Дата и время",
                render: (claim) => (
                  <span className="whitespace-nowrap tabular-nums">
                    {formatDateTime(claim.claimedAt)}
                  </span>
                ),
              },
              {
                key: "status",
                title: "Статус",
                render: (claim) =>
                  claim.status === "PENDING_TARGET" ? (
                    <Badge tone="warning">Ожидает распределения</Badge>
                  ) : (
                    <Badge tone="success">Применён</Badge>
                  ),
              },
              {
                key: "outcome",
                title: "Результат",
                render: (claim) => (
                  <span className="text-foreground">{formatClaimOutcome(claim)}</span>
                ),
              },
            ]}
            rows={claims}
            emptyLabel="Пока никто не активировал этот промокод"
          />
        )}
      </div>
    </Modal>
  );
};
