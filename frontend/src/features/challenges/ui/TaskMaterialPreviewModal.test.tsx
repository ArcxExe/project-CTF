import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { challengesApi } from "@/shared/api/services/challenges";
import { TaskMaterialPreviewModal } from "./TaskMaterialPreviewModal";

vi.mock("@/shared/api/services/challenges", () => ({
  challengesApi: {
    getMaterialContent: vi.fn(),
  },
}));

describe("TaskMaterialPreviewModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders markdown read-only without download or code copy buttons and blocks copy events", async () => {
    vi.mocked(challengesApi.getMaterialContent).mockResolvedValue({
      id: "m1",
      title: "SQLi Guide",
      category: "CTF Web",
      originalFilename: "sqli.md",
      fileSize: 512,
      content: "# SQL Injection\n\n```sql\nSELECT 1;\n```",
    });

    render(
      <TaskMaterialPreviewModal
        taskId="t1"
        material={{
          id: "m1",
          title: "SQLi Guide",
          category: "CTF Web",
          originalFilename: "sqli.md",
          fileSize: 512,
        }}
        onClose={vi.fn()}
      />,
    );

    const dialog = await screen.findByRole("dialog", { name: "SQLi Guide" });
    await waitFor(() => {
      expect(within(dialog).getByText("SQL Injection")).toBeInTheDocument();
    });

    expect(within(dialog).getByText("Только чтение")).toBeInTheDocument();
    expect(within(dialog).getByText("CTF Web")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Скачать/i })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Копировать/i })).not.toBeInTheDocument();

    const protectedBox = within(dialog).getByText("Только чтение").closest("div.select-none")!;
    expect(protectedBox).toBeTruthy();

    const copyEvent = new Event("copy", { bubbles: true, cancelable: true });
    protectedBox.dispatchEvent(copyEvent);
    expect(copyEvent.defaultPrevented).toBe(true);

    const ctxEvent = new Event("contextmenu", { bubbles: true, cancelable: true });
    protectedBox.dispatchEvent(ctxEvent);
    expect(ctxEvent.defaultPrevented).toBe(true);

    const keyDownPrevented = !fireEvent.keyDown(window, { key: "c", code: "KeyC", ctrlKey: true });
    expect(keyDownPrevented).toBe(true);

    const cyrillicPrevented = !fireEvent.keyDown(window, { key: "с", code: "KeyC", ctrlKey: true });
    expect(cyrillicPrevented).toBe(true);
  });
});
