import { useState } from "react";
import type { FormEvent } from "react";
import { Copy, Download, Sparkles } from "lucide-react";
import { useToastStore } from "@/entities/notification/model/toastStore";
import { CREATABLE_PROMO_TYPE_OPTIONS } from "@/features/promo/lib/promoFormat";
import {
  adminPromoCodesApi,
  type CreatablePromoEffectType,
  type PromoCode,
  type PromoCodeBatchPayload,
} from "@/shared/api/services/promoCodes";
import { Button } from "@/shared/ui/Button/Button";
import { Input } from "@/shared/ui/Input/Input";
import { Modal } from "@/shared/ui/Modal/Modal";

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

function getValueConstraints(type: CreatablePromoEffectType) {
  switch (type) {
    case "ADD_CTF":
    case "SUB_CTF":
      return { min: "1", max: "10000", step: "1", hint: "Целое число от 1 до 10000." };
    case "ADD_LAB":
    case "SUB_LAB":
      return { min: "0.01", max: "143", step: "0.01", hint: "До 143 баллов (до 2 знаков)." };
    case "ADD_KT":
    case "SUB_KT":
      return { min: "0.01", max: "100", step: "0.01", hint: "До 100 баллов (до 2 знаков)." };
    case "EXAM_GRADE":
      return { min: "2", max: "5", step: "1", hint: "Оценка не понижает уже стоящую выше." };
  }
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export interface BatchPromoCodesModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (codes: PromoCode[]) => void;
}

export const BatchPromoCodesModal = ({
  open,
  onClose,
  onCreated,
}: BatchPromoCodesModalProps) => {
  const { push } = useToastStore();
  const [prefix, setPrefix] = useState("");
  const [count, setCount] = useState("10");
  const [modifierType, setModifierType] = useState<CreatablePromoEffectType>("ADD_CTF");
  const [value, setValue] = useState(getDefaultValueForType("ADD_CTF"));
  const [maxUses, setMaxUses] = useState("1");
  const [expiresAt, setExpiresAt] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generatedCodes, setGeneratedCodes] = useState<PromoCode[]>([]);

  const handleClose = () => {
    setGeneratedCodes([]);
    onClose();
  };

  const handleTypeChange = (nextType: CreatablePromoEffectType) => {
    setModifierType(nextType);
    setValue(getDefaultValueForType(nextType));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const parsedCount = Number(count);
    if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 100) {
      push({ title: "Количество должно быть целым числом от 1 до 100", variant: "error" });
      return;
    }

    const payload: PromoCodeBatchPayload = {
      prefix: prefix.trim().toUpperCase() || undefined,
      count: parsedCount,
      modifierType,
      value: Number(value),
      maxUses: Number(maxUses) || 1,
    };

    if (expiresAt.trim()) {
      const parsed = new Date(expiresAt);
      if (Number.isNaN(parsed.getTime())) {
        push({ title: "Некорректная дата окончания действия", variant: "error" });
        return;
      }
      payload.expiresAt = parsed.toISOString();
    }

    setIsSubmitting(true);
    try {
      const created = await adminPromoCodesApi.createBatch(payload);
      setGeneratedCodes(created);
      onCreated(created);
      push({ title: `Сгенерировано промокодов: ${created.length}`, variant: "success" });
    } catch (error) {
      push({
        title: error instanceof Error ? error.message : "Не удалось сгенерировать промокоды",
        variant: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyAll = async () => {
    const text = generatedCodes.map((item) => item.code).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      push({ title: `Скопировано кодов: ${generatedCodes.length}`, variant: "success" });
    } catch {
      push({ title: "Не удалось скопировать в буфер обмена", variant: "error" });
    }
  };

  const handleDownloadCsv = () => {
    const header = "code,modifierType,value,maxUses,expiresAt";
    const rows = generatedCodes.map((item) =>
      [
        item.code,
        item.modifierType,
        String(item.value),
        String(item.maxUses),
        item.expiresAt ?? "",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
    const csv = "\uFEFF" + [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `promo-codes-${prefix.trim().toUpperCase() || "batch"}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const constraints = getValueConstraints(modifierType);

  return (
    <Modal open={open} size="lg" title="Сгенерировать пачку промокодов" onClose={handleClose}>
      {generatedCodes.length > 0 ? (
        <div className="space-y-4">
          <p className="text-sm text-foreground">
            Успешно создано промокодов:{" "}
            <strong className="tabular-nums">{generatedCodes.length}</strong>. Сохраните список или
            выгрузите в CSV.
          </p>

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={() => void handleCopyAll()}>
              <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Скопировать все</span>
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={handleDownloadCsv}>
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Скачать CSV</span>
            </Button>
          </div>

          <textarea
            aria-label="Сгенерированные промокоды"
            readOnly
            rows={Math.min(12, Math.max(5, generatedCodes.length))}
            className="ui-input w-full font-mono text-xs"
            value={generatedCodes.map((item) => item.code).join("\n")}
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setGeneratedCodes([])}>
              Сгенерировать ещё
            </Button>
            <Button type="button" onClick={handleClose}>
              Готово
            </Button>
          </div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Префикс (необязательно)"
              placeholder="SPRING26"
              value={prefix}
              onChange={(event) => setPrefix(event.target.value)}
            />
            <Input
              label="Количество (1–100)"
              type="number"
              min={1}
              max={100}
              step={1}
              value={count}
              onChange={(event) => setCount(event.target.value)}
              required
            />
          </div>

          <label className="ui-field min-w-0">
            <span className="ui-field__label">Тип эффекта</span>
            <select
              className="ui-input"
              value={modifierType}
              onChange={(event) => handleTypeChange(event.target.value as CreatablePromoEffectType)}
            >
              {CREATABLE_PROMO_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          {modifierType === "EXAM_GRADE" ? (
            <label className="ui-field min-w-0">
              <span className="ui-field__label">Оценка за экзамен</span>
              <select
                className="ui-input"
                value={value}
                onChange={(event) => setValue(event.target.value)}
              >
                {EXAM_GRADE_OPTIONS.map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>
              <span className="text-xs text-muted-foreground">{constraints.hint}</span>
            </label>
          ) : (
            <div className="space-y-1">
              <Input
                label="Значение"
                type="number"
                min={constraints.min}
                max={constraints.max}
                step={constraints.step}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                required
              />
              <span className="text-xs text-muted-foreground">{constraints.hint}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Лимит использований на код"
              type="number"
              min={1}
              step={1}
              value={maxUses}
              onChange={(event) => setMaxUses(event.target.value)}
              required
            />
            <Input
              label="Действует до (необязательно)"
              type="datetime-local"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
            />
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" onClick={handleClose}>
              Отмена
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isSubmitting ? "Генерация..." : "Сгенерировать"}</span>
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
