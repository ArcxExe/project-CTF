import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { useAuthStore } from "@/features/auth/model/authStore";
import { NotFoundPage } from "./NotFoundPage";

describe("NotFoundPage", () => {
  it("links authenticated admin to /admin/dashboard and shows Back button", () => {
    useAuthStore.setState({
      currentUser: {
        id: "a1",
        fullName: "Админ",
        email: "admin@example.com",
        role: "admin",
      } as never,
      isAuthenticated: true,
    });

    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: "Назад" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "На главную" })).toHaveAttribute(
      "href",
      "/admin/dashboard",
    );
  });

  it("links authenticated participant to /participant/dashboard", () => {
    useAuthStore.setState({
      currentUser: {
        id: "p1",
        fullName: "Студент",
        email: "student@example.com",
        role: "participant",
      } as never,
      isAuthenticated: true,
    });

    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "На главную" })).toHaveAttribute(
      "href",
      "/participant/dashboard",
    );
  });

  it("links guest user to /login", () => {
    useAuthStore.setState({
      currentUser: null,
      isAuthenticated: false,
    });

    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "На страницу входа" })).toHaveAttribute(
      "href",
      "/login",
    );
  });
});
