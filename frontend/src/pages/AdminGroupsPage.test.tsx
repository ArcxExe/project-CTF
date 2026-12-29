import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupsApi } from "@/shared/api/services/groups";
import { streamsApi } from "@/shared/api/services/streams";
import { AdminGroupsPage } from "./AdminPages";
import { useAuthStore } from "@/features/auth/model/authStore";
import * as client from "@/shared/api/client";

const mockPush = vi.fn();

vi.mock("@/entities/notification/model/toastStore", () => ({
  useToastStore: () => ({ push: mockPush }),
}));

vi.mock("@/shared/api/services/groups");
vi.mock("@/shared/api/services/streams");

describe("AdminGroupsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(streamsApi.getAll).mockResolvedValue([
      { id: "stream-1", name: "Поток 1" },
    ]);
    vi.mocked(groupsApi.getAll).mockResolvedValue([
      { id: "g1", name: "БИСТ-24-1", streamId: "stream-1", maxLabs: 8, ctfNorm: 40 },
      { id: "g2", name: "БИСТ-24-2", streamId: "stream-1", maxLabs: 8, ctfNorm: 75 },
    ]);
    vi.mocked(groupsApi.create).mockResolvedValue({
      id: "g3",
      name: "БИСТ-24-3",
      streamId: "stream-1",
      maxLabs: 8,
      ctfNorm: 90,
    });
    vi.mocked(groupsApi.update).mockResolvedValue({
      id: "g1",
      name: "БИСТ-24-1",
      streamId: "stream-1",
      maxLabs: 8,
      ctfNorm: 120,
    });
  });

  it("lets admin set the course of a specific group while keeping its assigned teacher", async () => {
    useAuthStore.setState({ currentUser: {
      id: "a", role: "admin", backendRole: "ADMIN", fullName: "Тест", email: "", isBlocked: false,
    } });
    const call = vi.spyOn(client, "apiRequest").mockResolvedValue({
      groups: [{ id: "g1", name: "БИСТ-24-1", teacherId: "a", studyYear: null }],
      teachers: [{ id: "a", username: "admin" }],
    });
    const view = render(<MemoryRouter><AdminGroupsPage /></MemoryRouter>);
    try {
      await userEvent.click((await screen.findAllByRole("button", { name: "Курс и чат" }))[0]);
      await userEvent.type(await screen.findByLabelText("Курс"), "2");
      await userEvent.click(screen.getByRole("button", { name: "Сохранить" }));
      expect(call).toHaveBeenCalledWith("/api/messages/routing/g1", {
        method: "PUT", body: JSON.stringify({ studyYear: 2, teacherId: "a" }),
      });
    } finally {
      view.unmount();
      useAuthStore.setState({ currentUser: null });
      call.mockRestore();
    }
  });

  it("hides group chat routing button from instructors", async () => {
    useAuthStore.setState({ currentUser: {
      id: "i", role: "admin", backendRole: "INSTRUCTOR", fullName: "Тест", email: "", isBlocked: false,
    } });
    const view = render(<MemoryRouter><AdminGroupsPage /></MemoryRouter>);
    try {
      await screen.findAllByText("БИСТ-24-1");
      expect(screen.queryByRole("button", { name: "Курс и чат" })).toBeNull();
    } finally {
      view.unmount();
      useAuthStore.setState({ currentUser: null });
    }
  });

  it("renders per-group CTF norm column in groups table", async () => {
    render(
      <MemoryRouter>
        <AdminGroupsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("БИСТ-24-1").length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText("Норматив CTF").length).toBeGreaterThan(0);
    expect(screen.getAllByText("40").length).toBeGreaterThan(0);
    expect(screen.getAllByText("75").length).toBeGreaterThan(0);
  });

  it("creates a group with custom ctfNorm", async () => {
    render(
      <MemoryRouter>
        <AdminGroupsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("БИСТ-24-1").length).toBeGreaterThan(0);
    });

    await userEvent.click(screen.getByRole("button", { name: /Добавить группу/i }));
    const dialog = screen.getByRole("dialog");

    const nameInput = within(dialog).getByLabelText("Название");
    const labsInput = within(dialog).getByLabelText("Всего лабораторных работ");
    const normInput = within(dialog).getByLabelText(/Норматив CTF/i);

    expect((normInput as HTMLInputElement).value).toBe("40");

    await userEvent.type(nameInput, "БИСТ-24-3");
    await userEvent.clear(labsInput);
    await userEvent.type(labsInput, "8");
    await userEvent.clear(normInput);
    await userEvent.type(normInput, "90");

    await userEvent.click(within(dialog).getByRole("button", { name: "Добавить" }));

    await waitFor(() => {
      expect(groupsApi.create).toHaveBeenCalledWith({
        name: "БИСТ-24-3",
        streamId: undefined,
        maxLabs: 8,
        ctfNorm: 90,
        lecturesCount: 8,
        practicesCount: 8,
      });
    });
  });

  it("edits existing group ctfNorm and rejects invalid value", async () => {
    render(
      <MemoryRouter>
        <AdminGroupsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText("БИСТ-24-1").length).toBeGreaterThan(0);
    });

    const editButtons = screen.getAllByRole("button", { name: "Редактировать" });
    await userEvent.click(editButtons[0]);

    const dialog = screen.getByRole("dialog");
    const normInput = within(dialog).getByLabelText(/Норматив CTF/i) as HTMLInputElement;
    expect(normInput.value).toBe("40");

    await userEvent.clear(normInput);
    await userEvent.type(normInput, "0");
    const form = normInput.closest("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    expect(groupsApi.update).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "error" }),
    );

    await userEvent.clear(normInput);
    await userEvent.type(normInput, "120");
    await userEvent.click(within(dialog).getByRole("button", { name: "Сохранить" }));

    await waitFor(() => {
      expect(groupsApi.update).toHaveBeenCalledWith("g1", {
        name: "БИСТ-24-1",
        streamId: "stream-1",
        maxLabs: 8,
        ctfNorm: 120,
        lecturesCount: 8,
        practicesCount: 8,
      });
    });
  });

  it("initializes group search filter from URL ?search= query", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/groups?search=БИСТ-24-2"]}>
        <AdminGroupsPage />
      </MemoryRouter>,
    );

    expect((await screen.findAllByText("БИСТ-24-2")).length).toBeGreaterThan(0);
    expect(screen.queryByText("БИСТ-24-1")).not.toBeInTheDocument();
  });
});
