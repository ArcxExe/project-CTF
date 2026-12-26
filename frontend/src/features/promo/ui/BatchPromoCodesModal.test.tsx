import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BatchPromoCodesModal } from "@/features/promo/ui/BatchPromoCodesModal";
import { adminPromoCodesApi, type PromoCode } from "@/shared/api/services/promoCodes";

vi.mock("@/shared/api/services/promoCodes", async () => {
  const actual = await vi.importActual<typeof import("@/shared/api/services/promoCodes")>(
    "@/shared/api/services/promoCodes",
  );
  return {
    ...actual,
    adminPromoCodesApi: {
      ...actual.adminPromoCodesApi,
      createBatch: vi.fn(),
    },
  };
});

describe("BatchPromoCodesModal", () => {
  it("submits batch request, displays generated codes, and copies all to clipboard", async () => {
    const generated: PromoCode[] = [
      {
        id: "p1",
        code: "SPR-AAA11111",
        modifierType: "ADD_CTF",
        value: 50,
        isUsed: false,
        maxUses: 1,
        usedCount: 0,
        status: "ACTIVE",
        recentClaims: [],
      },
      {
        id: "p2",
        code: "SPR-BBB22222",
        modifierType: "ADD_CTF",
        value: 50,
        isUsed: false,
        maxUses: 1,
        usedCount: 0,
        status: "ACTIVE",
        recentClaims: [],
      },
    ];
    vi.mocked(adminPromoCodesApi.createBatch).mockResolvedValueOnce(generated);
    const writeText = vi.fn().mockResolvedValueOnce(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const onCreated = vi.fn();

    render(<BatchPromoCodesModal open onClose={vi.fn()} onCreated={onCreated} />);

    fireEvent.change(screen.getByPlaceholderText("SPRING26"), { target: { value: "spr" } });
    fireEvent.change(screen.getByLabelText(/Количество/), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Сгенерировать" }));

    await waitFor(() => {
      expect(adminPromoCodesApi.createBatch).toHaveBeenCalledWith({
        prefix: "SPR",
        count: 2,
        modifierType: "ADD_CTF",
        value: 50,
        maxUses: 1,
      });
    });

    expect(onCreated).toHaveBeenCalledWith(generated);
    expect(screen.getByLabelText("Сгенерированные промокоды")).toHaveValue(
      "SPR-AAA11111\nSPR-BBB22222",
    );

    fireEvent.click(screen.getByRole("button", { name: "Скопировать все" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("SPR-AAA11111\nSPR-BBB22222");
    });
    expect(screen.getByRole("button", { name: "Скачать CSV" })).toBeInTheDocument();
  });
});
