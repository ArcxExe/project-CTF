import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminChallengesApi } from "@/shared/api/services/challenges";
import { TasksBulkActionBar } from "./TasksBulkActionBar";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/shared/api/services/challenges", () => ({
  adminChallengesApi: {
    bulkAction: vi.fn(),
  },
}));

describe("TasksBulkActionBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminChallengesApi.bulkAction).mockResolvedValue({
      updatedCount: 2,
      skippedCount: 0,
      errors: [],
    });
  });

  it("publishes selected tasks via ConfirmModal and clears selection", async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    const onCompleted = vi.fn();

    render(
      <TasksBulkActionBar
        selectedIds={["t1", "t2"]}
        banks={["GLOBAL", "BANK_A"]}
        categories={["Web", "Crypto"]}
        onClearSelection={onClear}
        onCompleted={onCompleted}
      />,
    );

    expect(screen.getByText("Выбрано: 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Опубликовать" }));

    const dialog = await screen.findByRole("dialog", { name: "Опубликовать выбранные задания?" });
    await user.click(within(dialog).getByRole("button", { name: "Опубликовать" }));

    await waitFor(() => {
      expect(adminChallengesApi.bulkAction).toHaveBeenCalledWith({
        ids: ["t1", "t2"],
        action: "PUBLISH",
      });
      expect(onClear).toHaveBeenCalledTimes(1);
      expect(onCompleted).toHaveBeenCalledTimes(1);
    });
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success" }),
    );
  });

  it("updates metadata via modal and deletes via ConfirmModal", async () => {
    const user = userEvent.setup();
    const onClear = vi.fn();
    const onCompleted = vi.fn();

    render(
      <TasksBulkActionBar
        selectedIds={["t1", "t2"]}
        banks={["GLOBAL"]}
        categories={["Web"]}
        onClearSelection={onClear}
        onCompleted={onCompleted}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Изменить пул/банк" }));
    const metaDialog = await screen.findByRole("dialog", { name: "Изменить метаданные (2)" });
    await user.selectOptions(within(metaDialog).getByLabelText("Пул"), "RESERVE");
    await user.type(within(metaDialog).getByLabelText("Волна"), "3");
    await user.click(within(metaDialog).getByRole("button", { name: "Применить" }));

    await waitFor(() => {
      expect(adminChallengesApi.bulkAction).toHaveBeenCalledWith({
        ids: ["t1", "t2"],
        action: "UPDATE_META",
        pool: "RESERVE",
        wave: 3,
      });
    });

    await user.click(screen.getByRole("button", { name: "Удалить" }));
    const delDialog = await screen.findByRole("dialog", { name: "Удалить выбранные задания?" });
    await user.click(within(delDialog).getByRole("button", { name: "Удалить" }));

    await waitFor(() => {
      expect(adminChallengesApi.bulkAction).toHaveBeenCalledWith({
        ids: ["t1", "t2"],
        action: "DELETE",
      });
    });
  });
});
