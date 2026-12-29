import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TaskStudentPreviewModal } from "@/features/challenges/ui/TaskStudentPreviewModal";

describe("TaskStudentPreviewModal", () => {
  it("renders student-eye banner, task markdown, badges, attachments, and disabled flag box", () => {
    render(
      <TaskStudentPreviewModal
        open
        onClose={vi.fn()}
        task={{
          taskCode: "WEB-042",
          title: "SQL Injection Lab",
          description: "Find the **hidden** flag in `/login`.",
          category: "Web",
          difficulty: "hard",
          points: 250,
          attachments: ["https://example.com/app.zip"],
          isFirstBloodOnly: true,
          pool: "RESERVE",
        }}
      />,
    );

    expect(
      screen.getByText("Режим предпросмотра — глазами студента (флаги не отправляются)"),
    ).toBeInTheDocument();
    expect(screen.getByText("RESERVE (скрыто)")).toBeInTheDocument();
    expect(screen.getByText("WEB-042")).toBeInTheDocument();
    expect(screen.getByText("SQL Injection Lab")).toBeInTheDocument();
    expect(screen.getByText("hidden")).toBeInTheDocument();
    expect(screen.getByText("Web")).toBeInTheDocument();
    expect(screen.getByText("Сложная")).toBeInTheDocument();
    expect(screen.getByText("250 б.")).toBeInTheDocument();
    expect(screen.getByText("First Blood Only")).toBeInTheDocument();
    expect(screen.getByText("app.zip")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Перейти" })).toHaveAttribute(
      "href",
      "https://example.com/app.zip",
    );
    expect(screen.getByRole("link", { name: "Скачать" })).toHaveAttribute(
      "href",
      "https://example.com/app.zip",
    );

    const flagInput = screen.getByLabelText("Флаг (недоступно в предпросмотре)");
    expect(flagInput).toBeDisabled();
    expect(screen.getByRole("button", { name: "Отправить флаг" })).toBeDisabled();
  });

  it("returns null when task is null", () => {
    const { container } = render(<TaskStudentPreviewModal open onClose={vi.fn()} task={null} />);
    expect(container.firstChild).toBeNull();
  });
});
