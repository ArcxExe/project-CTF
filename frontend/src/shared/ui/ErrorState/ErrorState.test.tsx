import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ErrorState } from "./ErrorState";

describe("ErrorState", () => {
  it("renders alert role with title, message, retry action and home link", () => {
    const onRetry = vi.fn();

    render(
      <MemoryRouter>
        <ErrorState
          title="Ошибка загрузки"
          message="Сервер временно недоступен"
          onRetry={onRetry}
          homeTo="/participant"
        />
      </MemoryRouter>,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toBeTruthy();
    expect(screen.getByText("Ошибка загрузки")).toBeTruthy();
    expect(screen.getByText("Сервер временно недоступен")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    const homeLink = screen.getByRole("link", { name: "На главную" });
    expect(homeLink.getAttribute("href")).toBe("/participant");
  });

  it("renders with default title and without optional actions", () => {
    render(<ErrorState message="Что-то пошло не так" />);

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("Не удалось загрузить данные")).toBeTruthy();
    expect(screen.getByText("Что-то пошло не так")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Повторить" })).toBeNull();
    expect(screen.queryByRole("link", { name: "На главную" })).toBeNull();
  });
});
