import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useToastStore } from "@/entities/notification/model/toastStore";
import {
  DEFAULT_TOAST_LIFETIME_MS,
  ERROR_TOAST_LIFETIME_MS,
  MAX_VISIBLE_TOASTS,
  Toaster,
} from "./Toaster";

describe("Toaster", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useToastStore.setState({ items: [] });
  });

  afterEach(() => {
    useToastStore.setState({ items: [] });
    vi.useRealTimers();
  });

  it("uses 7000ms lifetime and assertive alert role for error toasts", () => {
    render(<Toaster />);

    act(() => {
      useToastStore.getState().push({ title: "Ошибка сервера", variant: "error" });
    });

    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("aria-live", "assertive");
    expect(alert).toHaveTextContent("Ошибка сервера");

    act(() => {
      vi.advanceTimersByTime(ERROR_TOAST_LIFETIME_MS - 500);
    });
    expect(screen.getByText("Ошибка сервера")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByText("Ошибка сервера")).not.toBeInTheDocument();
  });

  it("uses 4000ms lifetime and polite status role for non-error toasts", () => {
    render(<Toaster />);

    act(() => {
      useToastStore.getState().push({ title: "Сохранено", variant: "success" });
    });

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Сохранено");

    act(() => {
      vi.advanceTimersByTime(DEFAULT_TOAST_LIFETIME_MS - 500);
    });
    expect(screen.getByText("Сохранено")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByText("Сохранено")).not.toBeInTheDocument();
  });

  it("pauses timer on hover and focus and resumes remaining time afterwards", () => {
    render(<Toaster />);

    act(() => {
      useToastStore.getState().push({ title: "Длинная ошибка", variant: "error" });
    });

    const toast = screen.getByRole("alert");

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    fireEvent.mouseEnter(toast);

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByText("Длинная ошибка")).toBeInTheDocument();

    fireEvent.mouseLeave(toast);

    act(() => {
      vi.advanceTimersByTime(4500);
    });
    expect(screen.getByText("Длинная ошибка")).toBeInTheDocument();

    const closeBtn = screen.getByRole("button", { name: "Закрыть уведомление" });
    fireEvent.focus(closeBtn);

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByText("Длинная ошибка")).toBeInTheDocument();

    fireEvent.blur(closeBtn);

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.queryByText("Длинная ошибка")).not.toBeInTheDocument();
  });

  it("caps simultaneous visible toasts to MAX_VISIBLE_TOASTS", () => {
    render(<Toaster />);

    act(() => {
      for (let i = 1; i <= MAX_VISIBLE_TOASTS + 3; i += 1) {
        useToastStore.getState().push({ title: `Тост ${i}`, variant: "info" });
      }
    });

    const statuses = screen.getAllByRole("status");
    expect(statuses).toHaveLength(MAX_VISIBLE_TOASTS);
    expect(screen.queryByText("Тост 1")).not.toBeInTheDocument();
    expect(screen.getByText(`Тост ${MAX_VISIBLE_TOASTS + 3}`)).toBeInTheDocument();
  });
});
