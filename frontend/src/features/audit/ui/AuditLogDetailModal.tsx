import {
  formatAuditTimestamp,
  formatSummary,
  formatTargetDisplay,
  getActionMeta,
  getActorDisplay,
  getRoleMeta,
} from "@/features/audit/lib/auditFormat";
import type { AuditLog } from "@/shared/api/services/auditLogs";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Modal } from "@/shared/ui/Modal/Modal";

interface AuditLogDetailModalProps {
  log: AuditLog | null;
  onClose: () => void;
}

export const AuditLogDetailModal = ({ log, onClose }: AuditLogDetailModalProps) => {
  if (!log) {
    return null;
  }

  const actionMeta = getActionMeta(log.action);
  const roleMeta = getRoleMeta(log.role);
  const actor = getActorDisplay(log);
  const targetDisplay = formatTargetDisplay(log);
  const timestamp = formatAuditTimestamp(log.timestamp);
  const hasDiff = Boolean(log.oldValue?.trim() && log.newValue?.trim());
  const rawDetails = log.newValue?.trim() || log.oldValue?.trim() || log.details?.trim() || "—";
  const rawTarget = (log.target || log.targetObject || "").trim();

  return (
    <Modal open={Boolean(log)} title={actionMeta.label} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone={actionMeta.tone}>{actionMeta.label}</Badge>
          <span className="text-xs text-muted-foreground tabular-nums">{timestamp.full}</span>
        </div>

        <p className="m-0 text-sm text-foreground break-words">{formatSummary(log)}</p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-border bg-bg p-3 text-xs">
            <div className="mb-1 text-muted-foreground">Пользователь</div>
            <div className="font-medium text-foreground break-words">{actor.primary}</div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-muted-foreground">
              <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
              {(log.username || log.user) && (
                <span className="break-all">логин/код: {log.username || log.user}</span>
              )}
              {log.actorGroupName && <span>· {log.actorGroupName}</span>}
            </div>
          </div>

          <div className="rounded-md border border-border bg-bg p-3 text-xs">
            <div className="mb-1 text-muted-foreground">Объект</div>
            <div className="font-medium text-foreground break-words">{targetDisplay}</div>
            {rawTarget && rawTarget !== targetDisplay && (
              <div className="mt-1 font-mono text-muted-foreground break-all">{rawTarget}</div>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-muted-foreground">Подробности / изменение</div>
          {hasDiff ? (
            <div className="space-y-2">
              <div className="rounded-md border border-red-500/30 bg-red-500/[0.08] p-3">
                <div className="mb-1 text-xs font-medium text-danger">Было</div>
                <pre className="m-0 whitespace-pre-wrap break-all font-mono text-xs text-foreground">
                  {log.oldValue}
                </pre>
              </div>
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/[0.08] p-3">
                <div className="mb-1 text-xs font-medium text-success">Стало</div>
                <pre className="m-0 whitespace-pre-wrap break-all font-mono text-xs text-foreground">
                  {log.newValue}
                </pre>
              </div>
            </div>
          ) : (
            <div className="rounded-md border border-border bg-bg p-3">
              <pre className="m-0 whitespace-pre-wrap break-all font-mono text-xs text-foreground">
                {rawDetails}
              </pre>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
          <span className="font-mono break-all">Код: {log.action || "—"}</span>
          {log.ip && <span className="font-mono">IP: {log.ip}</span>}
        </div>

        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Закрыть
          </Button>
        </div>
      </div>
    </Modal>
  );
};
