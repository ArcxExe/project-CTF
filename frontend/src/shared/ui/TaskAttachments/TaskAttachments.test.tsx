import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  classifyAttachmentUrl,
  TaskAttachments,
} from "./TaskAttachments";

describe("TaskAttachments", () => {
  it("renders empty state when attachments and materials are missing or empty", () => {
    const { rerender } = render(<TaskAttachments />);

    expect(screen.getByText("Материалы")).toBeInTheDocument();
    expect(screen.getByText("Материалы не прикреплены.")).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ материал/)).not.toBeInTheDocument();

    rerender(<TaskAttachments attachments={[]} attachedMaterials={[]} />);
    expect(screen.getByText("Материалы не прикреплены.")).toBeInTheDocument();
  });

  it("shows both Перейти and Скачать for explicit file URLs with query tokens and hash", () => {
    const url =
      "https://cdn.example.com/files/traffic%20capture.pcapng?token=secret123&expires=999#section";
    render(<TaskAttachments attachments={[url]} />);

    expect(screen.getByText("1 материал")).toBeInTheDocument();
    const nameEl = screen.getByText("traffic capture.pcapng");
    expect(nameEl).toHaveAttribute("title", url);
    expect(screen.getByText("PCAPNG")).toBeInTheDocument();

    const openLink = screen.getByRole("link", { name: "Перейти" });
    expect(openLink).toHaveAttribute("href", url);
    expect(openLink).not.toHaveAttribute("download");
    expect(openLink).toHaveAttribute("target", "_blank");
    expect(openLink).toHaveAttribute("rel", "noopener noreferrer");

    const downloadLink = screen.getByRole("link", { name: "Скачать" });
    expect(downloadLink).toHaveAttribute("href", url);
    expect(downloadLink).toHaveAttribute("download");
    expect(downloadLink).toHaveAttribute("target", "_blank");
    expect(downloadLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("shows only Перейти and no Скачать for website URLs without file extension", () => {
    render(
      <TaskAttachments
        attachments={[
          "https://tacto.space/login",
          "https://example.com/challenges/web-portal",
          "https://tacto.space/",
        ]}
      />,
    );

    expect(screen.getByText("3 материала")).toBeInTheDocument();
    expect(screen.getByText("tacto.space/login")).toBeInTheDocument();
    expect(screen.getByText("example.com/challenges/web-portal")).toBeInTheDocument();
    expect(screen.getByText("tacto.space")).toBeInTheDocument();
    expect(screen.getAllByText("Ссылка на сайт")).toHaveLength(3);
    expect(screen.getAllByRole("link", { name: "Перейти" })).toHaveLength(3);
    expect(screen.queryByRole("link", { name: "Скачать" })).not.toBeInTheDocument();
  });

  it("classifies .html/.php routes as websites and .pdf/.tar.gz as files", () => {
    expect(classifyAttachmentUrl("https://site.local/index.html").isFile).toBe(false);
    expect(classifyAttachmentUrl("https://site.local/login.php").isFile).toBe(false);
    expect(classifyAttachmentUrl("https://site.local/files/report.pdf").isFile).toBe(true);
    expect(classifyAttachmentUrl("https://site.local/files/dump.tar.gz").extension).toBe("TAR.GZ");
  });

  it("handles relative file paths and invalid percent-encoding safely", () => {
    render(
      <TaskAttachments
        attachments={[
          "/api/files/task-4/archive.zip?download=1",
          "/api/files/bad%E0%A4%A.py",
        ]}
      />,
    );

    expect(screen.getByText("2 материала")).toBeInTheDocument();
    expect(screen.getByText("archive.zip")).toBeInTheDocument();
    expect(screen.getByText("ZIP")).toBeInTheDocument();
    expect(screen.getByText("bad%E0%A4%A.py")).toBeInTheDocument();
    expect(screen.getByText("PY")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Скачать" })).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "Перейти" })).toHaveLength(2);
  });

  it("renders attached markdown materials with Открыть button and no download link", async () => {
    const user = userEvent.setup();
    const onOpenMaterial = vi.fn();
    const mat = {
      id: "mat-1",
      title: "Шпаргалка SQLi",
      category: "CTF Web",
      originalFilename: "sqli.md",
      fileSize: 2048,
    };

    render(<TaskAttachments attachedMaterials={[mat]} onOpenMaterial={onOpenMaterial} />);

    expect(screen.getByText("1 материал")).toBeInTheDocument();
    expect(screen.getByText("Шпаргалка SQLi")).toBeInTheDocument();
    expect(screen.getByText("CTF Web")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Скачать" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Открыть" }));
    expect(onOpenMaterial).toHaveBeenCalledWith(mat);
  });

  it("renders plain text attachments without action buttons", () => {
    render(<TaskAttachments attachments={["Пароль к архиву: ctf2026"]} />);

    expect(screen.getByText("1 материал")).toBeInTheDocument();
    expect(screen.getByText("Пароль к архиву: ctf2026")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Скачать" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Перейти" })).not.toBeInTheDocument();
  });

  it("uses proper Russian pluralization for material counts", () => {
    const makeItems = (n: number) => Array.from({ length: n }, (_, i) => `item-${i + 1}`);

    const { rerender } = render(<TaskAttachments attachments={makeItems(1)} />);
    expect(screen.getByText("1 материал")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(2)} />);
    expect(screen.getByText("2 материала")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(4)} />);
    expect(screen.getByText("4 материала")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(5)} />);
    expect(screen.getByText("5 материалов")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(11)} />);
    expect(screen.getByText("11 материалов")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(14)} />);
    expect(screen.getByText("14 материалов")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(21)} />);
    expect(screen.getByText("21 материал")).toBeInTheDocument();

    rerender(<TaskAttachments attachments={makeItems(23)} />);
    expect(screen.getByText("23 материала")).toBeInTheDocument();
  });
});
