import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LiveStatusBadge } from "./LiveStatusBadge";

describe("LiveStatusBadge", () => {
  it("renders online state with SSE label and reduced-motion-safe ping", () => {
    const { container } = render(<LiveStatusBadge status="online" />);
    const badge = screen.getByRole("status");
    expect(badge).toHaveAttribute("aria-live", "polite");
    expect(badge).toHaveTextContent("Live · SSE");
    const ping = container.querySelector(".animate-ping");
    expect(ping).toBeInTheDocument();
    expect(ping).toHaveClass("motion-reduce:animate-none");
  });

  it("renders polling state without ping animation", () => {
    const { container } = render(<LiveStatusBadge status="polling" />);
    const badge = screen.getByRole("status");
    expect(badge).toHaveAttribute("aria-live", "polite");
    expect(badge).toHaveTextContent("Polling");
    expect(container.querySelector(".animate-ping")).not.toBeInTheDocument();
  });

  it("renders reconnecting state with ping animation and reduced-motion safety", () => {
    const { container } = render(<LiveStatusBadge status="reconnecting" />);
    const badge = screen.getByRole("status");
    expect(badge).toHaveAttribute("aria-live", "polite");
    expect(badge).toHaveTextContent("Переподключение…");
    const ping = container.querySelector(".animate-ping");
    expect(ping).toBeInTheDocument();
    expect(ping).toHaveClass("motion-reduce:animate-none");
  });

  it("renders connecting state without ping animation", () => {
    const { container } = render(<LiveStatusBadge status="connecting" />);
    const badge = screen.getByRole("status");
    expect(badge).toHaveAttribute("aria-live", "polite");
    expect(badge).toHaveTextContent("Подключение…");
    expect(container.querySelector(".animate-ping")).not.toBeInTheDocument();
  });
});
