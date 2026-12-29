import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TaskAttachments } from "./TaskAttachments";

describe("TaskAttachments", () => {
  it("renders empty state when attachments are missing or empty", () => {
    const { rerender } = render(<TaskAttachments />);

    expect(screen.getByText("Материалы")).toBeInTheDocument();
    expect(screen.getByText("Дополнительные файлы не прикреплены.")).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ файл/)).not.toBeInTheDocument();

    rerender(<TaskAttachments attachments={[]} />);
    expect(screen.getByText("Дополнительные файлы не прикреплены.")).toBeInTheDocument();
  });

  it("parses filename and extension from URLs with query tokens and hash", () => {
    const url =
      "https://cdn.example.com/files/traffic%20capture.pcapng?token=secret123&expires=999#section";
    render(<TaskAttachments attachments={[url]} />);

    expect(screen.getByText("1 файл")).toBeInTheDocument();
    const nameEl = screen.getByText("traffic capture.pcapng");
    expect(nameEl).toHaveAttribute("title", "traffic capture.pcapng");
    expect(screen.getByText("PCAPNG")).toBeInTheDocument();

    const downloadLink = screen.getByRole("link", { name: "Скачать" });
    expect(downloadLink).toHaveAttribute("href", url);
    expect(downloadLink).toHaveAttribute("download");
    expect(downloadLink).toHaveAttribute("target", "_blank");
    expect(downloadLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("handles relative paths and invalid percent-encoding safely", () => {
    render(
      <TaskAttachments
        attachments={[
          "/api/files/task-4/archive.zip?download=1",
          "/api/files/bad%E0%A4%A.py",
        ]}
      />,
    );

    expect(screen.getByText("2 файла")).toBeInTheDocument();
    expect(screen.getByText("archive.zip")).toBeInTheDocument();
    expect(screen.getByText("ZIP")).toBeInTheDocument();
    expect(screen.getByText("bad%E0%A4%A.py")).toBeInTheDocument();
    expect(screen.getByText("PY")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Скачать" })).toHaveLength(2);
  });

  it("handles URLs without file extension", () => {
    render(<TaskAttachments attachments={["https://example.com/challenges/web-portal"]} />);

    expect(screen.getByText("1 файл")).toBeInTheDocument();
    expect(screen.getByText("web-portal")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Скачать" })).toHaveAttribute(
      "href",
      "https://example.com/challenges/web-portal",
    );
  });

  it("renders plain text attachments without a download link", () => {
    render(<TaskAttachments attachments={["Пароль к архиву: ctf2026"]} />);

    expect(screen.getByText("1 файл")).toBeInTheDocument();
    expect(screen.getByText("Пароль к архиву: ctf2026")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Скачать" })).not.toBeInTheDocument();
  });

  it("uses proper Russian pluralization for attachment counts", () => {
    const makeItems = (n: number) => Array.from({ length: n }, (_, i) => `item-${i + 1}`);

    const { rerender } = render(<TaskAttachments attachments={makeItems(1)} />);
    expect(screen.getByText("1 файл")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(2)} />);
    expect(screen.getByText("2 файла")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(4)} />);
    expect(screen.getByText("4 файла")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(5)} />);
    expect(screen.getByText("5 файлов")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(11)} />);
    expect(screen.getByText("11 файлов")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(14)} />);
    expect(screen.getByText("14 файлов")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(21)} />);
    expect(screen.getByText("21 файл")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(23)} />);
    expect(screen.getByText("23 файла")).toBeInTheDocument();
  });
});
