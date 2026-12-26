import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { History, Plus, Search, Sparkles, Trash2, User } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  CREATABLE_PROMO_TYPE_OPTIONS,
  PROMO_STATUS_META,
  formatPromoEffect,
  formatPromoTypeLabel,
  isLegacyPromoType,
} from "@/features/promo/lib/promoFormat";
import { AdminPromoHistoryModal } from "@/features/promo/ui/AdminPromoHistoryModal";
import { BatchPromoCodesModal } from "@/features/promo/ui/BatchPromoCodesModal";
import {
  adminPromoCodesApi,
  type CreatablePromoEffectType,
  type PromoCode,
  type PromoCodeClaim,
  type PromoCodePayload,
  type PromoCodeStatus,
} from "@/shared/api/services/promoCodes";
import { formatDateTime } from "@/shared/lib/formatDuration";
import { Badge } from "@/shared/ui/Badge/Badge";
import { Button } from "@/shared/ui/Button/Button";
import { Card } from "@/shared/ui/Card/Card";
import { ConfirmModal } from "@/shared/ui/ConfirmModal/ConfirmModal";
import { DataTable } from "@/shared/ui/DataTable/DataTable";
import { Input } from "@/shared/ui/Input/Input";
import { Loader } from "@/shared/ui/Loader/Loader";
import { Modal } from "@/shared/ui/Modal/Modal";
import { PageHeader } from "@/shared/ui/PageHeader/PageHeader";

type StatusFilter = "ALL" | PromoCodeStatus;

const STATUS_FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "Все" },
  { value: "ACTIVE", label: "Активные" },
  { value: "EXPIRED", label: "Истекшие" },
  { value: "EXHAUSTED", label: "Исчерпанные" },
];

const EXAM_GRADE_OPTIONS = ["2", "3", "4", "5"];

function getDefaultValueForType(type: CreatablePromoEffectType): string {
  switch (type) {
    case "EXAM_GRADE":
      return "5";
    case "ADD_CTF":
    case "SUB_CTF":
      return "50";
    case "ADD_LAB":
    case "SUB_LAB":
    case "ADD_KT":
    case "SUB_KT":
      return "1";
  }
}

function getValueConstraints(type: CreatablePromoEffectType): {
  min: string;
  max: string;
  step: string;
  hint: string;
} {
  switch (type) {
    case "ADD_CTF":
    case "SUB_CTF":
      return { min: "1", max: "10000", step: "1", hint: "Целое число от 1 до 10000." };
    case "ADD_LAB":
    case "SUB_LAB":
      return {
        min: "0.01",
        max: "143",
        step: "0.01",
        hint: "До 143 баллов (не более 2 знаков после запятой).",
      };
    case "ADD_KT":
    case "SUB_KT":
      return {
        min: "0.01",
        max: "100",
        step: "0.01",
        hint: "До 100 баллов (не более 2 знаков после запятой).",
      };
    case "EXAM_GRADE":
      return { min: "2", max: "5", step: "1", hint: "Оценка не понижает уже стоящую выше." };
  }
}

interface PromoFormState {
  code: string;
  modifierType: CreatablePromoEffectType;
  value: string;
  maxUses: string;
  expiresAt: string;
}

const createInitialFormState = (): PromoFormState => ({
  code: "",
  modifierType: "ADD_CTF",
  value: getDefaultValueForType("ADD_CTF"),
  maxUses: "1",
  expiresAt: "",
});

export const AdminPromoCodesView = () => {
  const { push } = useToastStore();
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PromoCode | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isBatchOpen, setIsBatchOpen] = useState(false);
  const [form, setForm] = useState<PromoFormState>(createInitialFormState);

  const [historyPromo, setHistoryPromo] = useState<PromoCode | null>(null);
  const [historyClaims, setHistoryClaims] = useState<PromoCodeClaim[]>([]);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historyRequestIdRef = useRef(0);

  useEffect(() => {
    void adminPromoCodesApi
      .getAll()
      .then(setPromoCodes)
      .catch((error: unknown) => {
        push({
          title: error instanceof Error ? error.message : "Не удалось загрузить промокоды",
          variant: "error",
        });
      })
      .finally(() => setIsLoading(false));
  }, [push]);

  const filteredPromoCodes = useMemo(() => {
    const query = search.trim().toLowerCase();
    return promoCodes.filter((promoCode) => {
      if (statusFilter !== "ALL" && promoCode.status !== statusFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      const studentNames = promoCode.recentClaims.map((claim) => claim.studentName);
      if (promoCode.usedByStudentName) {
        studentNames.push(promoCode.usedByStudentName);
      }
      const haystack = [
        promoCode.code,
        promoCode.modifierType,
        formatPromoTypeLabel(promoCode.modifierType),
        formatPromoEffect(promoCode.modifierType, promoCode.value),
        ...studentNames,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [promoCodes, search, statusFilter]);

  const handleOpenHistory = async (promoCode: PromoCode) => {
    const requestId = ++historyRequestIdRef.current;
    setHistoryPromo(promoCode);
    setHistoryClaims([]);
    setHistoryError(null);
    setIsHistoryLoading(true);
    try {
      const claims = await adminPromoCodesApi.getClaims(promoCode.id);
      if (historyRequestIdRef.current !== requestId) {
        return;
      }
      setHistoryClaims(claims);
    } catch (error) {
      if (historyRequestIdRef.current !== requestId) {
        return;
      }
      setHistoryError(
        error instanceof Error ? error.message : "Не удалось загрузить историю применений",
      );
    } finally {
      if (historyRequestIdRef.current === requestId) {
        setIsHistoryLoading(false);
      }
    }
  };

  const handleCloseHistory = () => {
    historyRequestIdRef.current += 1;
    setHistoryPromo(null);
    setHistoryClaims([]);
    setHistoryError(null);
    setIsHistoryLoading(false);
  };

  const handleTypeChange = (nextType: CreatablePromoEffectType) => {
    setForm((current) => ({
      ...current,
      modifierType: nextType,
      value: getDefaultValueForType(nextType),
    }));
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);

    try {
      const payload: PromoCodePayload = {
        code: form.code.trim().toUpperCase(),
        modifierType: form.modifierType,
        value: Number(form.value),
        maxUses: Number(form.maxUses) || 1,
      };
      if (form.expiresAt.trim()) {
        const parsed = new Date(form.expiresAt);
        if (Number.isNaN(parsed.getTime())) {
          push({ title: "Некорректная дата окончания действия", variant: "error" });
          setIsSaving(false);
          return;
        }
        payload.expiresAt = parsed.toISOString();
      }

      const created = await adminPromoCodesApi.create(payload);
      setPromoCodes((current) => [created, ...current]);
      setForm(createInitialFormState());
      setIsCreateOpen(false);
      push({ title: "Промокод создан", variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось создать промокод",
        variant: "error",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = (promoCode: PromoCode) => {
    setDeleteTarget(promoCode);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    setIsDeleting(true);
    try {
      await adminPromoCodesApi.delete(deleteTarget.id);
      setPromoCodes((current) => current.filter((item) => item.id !== deleteTarget.id));
      push({ title: "Промокод удалён", variant: "success" });
      setDeleteTarget(null);
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось удалить промокод",
        variant: "error",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoading) {
    return <Loader label="Загружаем промокоды..." />;
  }

  const valueConstraints = getValueConstraints(form.modifierType);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Промокоды"
        subtitle="Управление промокодами: баллы CTF, ЛР и КТ, оценка за экзамен, срок действия и история применений."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setIsBatchOpen(true)}>
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Сгенерировать пачку</span>
            </Button>
            <Button onClick={() => setIsCreateOpen(true)}>
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Создать промокод</span>
            </Button>
          </div>
        }
      />

      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <div className="min-w-0 flex-1">
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Поиск</span>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  className="ui-input pl-9"
                  placeholder="Код, тип или студент"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Фильтр по статусу">
            {STATUS_FILTER_OPTIONS.map((option) => (
              <Button
                key={option.value}
                type="button"
                size="sm"
                variant={statusFilter === option.value ? "primary" : "secondary"}
                onClick={() => setStatusFilter(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      <DataTable
        columns={[
          {
            key: "code",
            title: "Код",
            render: (promoCode) => (
              <span className="font-mono text-xs font-semibold tabular-nums">{promoCode.code}</span>
            ),
          },
          {
            key: "effect",
            title: "Эффект",
            render: (promoCode) => (
              <div className="space-y-0.5">
                <div className="font-medium text-foreground tabular-nums">
                  {formatPromoEffect(promoCode.modifierType, promoCode.value)}
                </div>
                <div className="text-xs text-muted-foreground">
                  {formatPromoTypeLabel(promoCode.modifierType)}
                  {isLegacyPromoType(promoCode.modifierType) && " · только чтение"}
                </div>
              </div>
            ),
          },
          {
            key: "status",
            title: "Статус",
            render: (promoCode) => {
              const meta = PROMO_STATUS_META[promoCode.status];
              return <Badge tone={meta.tone}>{meta.label}</Badge>;
            },
          },
          {
            key: "expiresAt",
            title: "Срок действия",
            render: (promoCode) =>
              promoCode.expiresAt ? (
                <span className="whitespace-nowrap tabular-nums">
                  До {formatDateTime(promoCode.expiresAt)}
                </span>
              ) : (
                <span className="text-muted-foreground">Без срока</span>
              ),
          },
          {
            key: "usage",
            title: "Использования",
            render: (promoCode) => (
              <span className="whitespace-nowrap tabular-nums">
                {promoCode.usedCount} из {promoCode.maxUses}
              </span>
            ),
          },
          {
            key: "history",
            title: "История применений",
            render: (promoCode) => {
              if (promoCode.usedCount === 0) {
                return <span className="text-muted-foreground">Не использован</span>;
              }

              const visibleClaims = promoCode.recentClaims.slice(0, 3);
              if (visibleClaims.length === 0) {
                return (
                  <button
                    type="button"
                    className="inline-flex items-center justify-end gap-1.5 text-left text-xs text-foreground hover:text-primary hover:underline md:justify-start"
                    onClick={() => void handleOpenHistory(promoCode)}
                  >
                    <User className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span>
                      {promoCode.usedByStudentName || "Студент"}
                      {promoCode.usedAt ? ` · ${formatDateTime(promoCode.usedAt)}` : ""}
                    </span>
                  </button>
                );
              }

              return (
                <div className="space-y-1">
                  {visibleClaims.map((claim) => (
                    <button
                      key={claim.id}
                      type="button"
                      className="flex w-full items-center justify-end gap-1.5 text-left text-xs text-foreground transition-colors hover:text-primary hover:underline md:justify-start"
                      onClick={() => void handleOpenHistory(promoCode)}
                    >
                      <User className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="truncate">
                        {claim.studentName} · {formatDateTime(claim.claimedAt)}
                      </span>
                    </button>
                  ))}
                  {promoCode.usedCount > 3 && (
                    <button
                      type="button"
                      className="text-xs font-medium text-primary hover:underline"
                      onClick={() => void handleOpenHistory(promoCode)}
                    >
                      Все применения ({promoCode.usedCount})
                    </button>
                  )}
                </div>
              );
            },
          },
          {
            key: "actions",
            title: "Действия",
            render: (promoCode) => (
              <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                {promoCode.usedCount > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="min-h-[40px] md:min-h-[34px]"
                    onClick={() => void handleOpenHistory(promoCode)}
                  >
                    <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>История</span>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="danger"
                  className="min-h-[40px] md:min-h-[34px]"
                  onClick={() => void handleDelete(promoCode)}
                  disabled={isSaving}
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Удалить</span>
                </Button>
              </div>
            ),
          },
        ]}
        rows={filteredPromoCodes}
        emptyLabel="Промокоды не найдены"
      />

      <Modal open={isCreateOpen} title="Новый промокод" onClose={() => setIsCreateOpen(false)}>
        <form className="space-y-4" onSubmit={handleCreate}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Код"
              value={form.code}
              onChange={(event) =>
                setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))
              }
              required
            />

            <label className="ui-field min-w-0">
              <span className="ui-field__label">Тип бонуса</span>
              <select
                className="ui-input"
                value={form.modifierType}
                onChange={(event) =>
                  handleTypeChange(event.target.value as CreatablePromoEffectType)
                }
                required
              >
                {CREATABLE_PROMO_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            {form.modifierType === "EXAM_GRADE" ? (
              <div className="space-y-1">
                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Оценка за экзамен</span>
                  <select
                    className="ui-input"
                    value={form.value}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, value: event.target.value }))
                    }
                    required
                  >
                    {EXAM_GRADE_OPTIONS.map((grade) => (
                      <option key={grade} value={grade}>
                        {grade}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-xs text-muted-foreground">{valueConstraints.hint}</p>
              </div>
            ) : (
              <div className="space-y-1">
                <label className="ui-field min-w-0">
                  <span className="ui-field__label">Значение</span>
                  <input
                    className="ui-input"
                    type="number"
                    min={valueConstraints.min}
                    max={valueConstraints.max}
                    step={valueConstraints.step}
                    value={form.value}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, value: event.target.value }))
                    }
                    required
                  />
                </label>
                <p className="text-xs text-muted-foreground">{valueConstraints.hint}</p>
              </div>
            )}

            <Input
              label="Лимит использований"
              type="number"
              min={1}
              step={1}
              value={form.maxUses}
              onChange={(event) =>
                setForm((current) => ({ ...current, maxUses: event.target.value }))
              }
              required
            />

            <div className="space-y-1 md:col-span-2">
              <label className="ui-field min-w-0">
                <span className="ui-field__label">Действует до (необязательно)</span>
                <input
                  className="ui-input"
                  type="datetime-local"
                  value={form.expiresAt}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, expiresAt: event.target.value }))
                  }
                />
              </label>
              <p className="text-xs text-muted-foreground">
                Оставьте пустым, чтобы ограничить промокод только лимитом использований.
              </p>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end sm:gap-3">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() => setIsCreateOpen(false)}
            >
              Отмена
            </Button>
            <Button type="submit" className="w-full sm:w-auto" disabled={isSaving}>
              {isSaving ? "Сохраняем..." : "Создать"}
            </Button>
          </div>
        </form>
      </Modal>

      <AdminPromoHistoryModal
        open={historyPromo !== null}
        promoCode={historyPromo}
        claims={historyClaims}
        isLoading={isHistoryLoading}
        error={historyError}
        onClose={handleCloseHistory}
      />

      <BatchPromoCodesModal
        open={isBatchOpen}
        onClose={() => setIsBatchOpen(false)}
        onCreated={(created) => setPromoCodes((current) => [...created, ...current])}
      />

      <ConfirmModal
        isOpen={deleteTarget !== null}
        title="Удалить промокод?"
        description={
          deleteTarget && (
            <div className="space-y-2">
              <p>
                Промокод <strong className="font-mono text-foreground">{deleteTarget.code}</strong>{" "}
                будет удалён безвозвратно.
              </p>
              {deleteTarget.usedCount > 0 && (
                <p className="text-warning">
                  Уже начисленные или списанные баллы и оценки за экзамен не откатываются.
                </p>
              )}
            </div>
          )
        }
        confirmLabel="Удалить"
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!isDeleting) {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
