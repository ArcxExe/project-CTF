import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary, RouteErrorFallback } from "./ErrorBoundary";

const ThrowingComponent = ({ message }: { message: string }) => {
  throw new Error(message);
};

describe("ErrorBoundary", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("renders children when no error occurs", () => {
    render(
      <ErrorBoundary>
        <div>Контент страницы</div>
      </ErrorBoundary>,
    );

    expect(screen.getByText("Контент страницы")).toBeInTheDocument();
  });

  it("catches render errors and displays Russian fallback UI with reload and home actions", async () => {
    const user = userEvent.setup();
    const onReload = vi.fn();
    const onGoHome = vi.fn();

    render(
      <ErrorBoundary onReload={onReload} onGoHome={onGoHome}>
        <ThrowingComponent message="Boom render error" />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("Произошла непредвиденная ошибка")).toBeInTheDocument();
    expect(screen.getByText("Boom render error")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Обновить страницу" }));
    expect(onReload).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "На главную" }));
    expect(onGoHome).toHaveBeenCalledTimes(1);
  });

  it("renders RouteErrorFallback when a route throws", async () => {
    const user = userEvent.setup();
    const onReload = vi.fn();
    const onGoHome = vi.fn();

    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: <div>Главная страница</div>,
        },
        {
          path: "/broken",
          element: <ThrowingComponent message="Route boom" />,
          errorElement: <RouteErrorFallback onReload={onReload} onGoHome={onGoHome} />,
        },
      ],
      { initialEntries: ["/broken"] },
    );

    render(<RouterProvider router={router} />);

    expect(screen.getByText("Произошла непредвиденная ошибка")).toBeInTheDocument();
    expect(screen.getByText("Route boom")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Обновить страницу" }));
    expect(onReload).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "На главную" }));
    expect(onGoHome).toHaveBeenCalledTimes(1);
  });
});
