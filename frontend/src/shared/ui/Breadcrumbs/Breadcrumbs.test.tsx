import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import {
  Breadcrumbs,
  BreadcrumbsProvider,
  useBreadcrumbTitle,
} from "./Breadcrumbs";

function DetailWithOverride({ title }: { title: string }) {
  useBreadcrumbTitle(title);
  return <div>detail</div>;
}

function renderAt(path: string, element?: JSX.Element) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <BreadcrumbsProvider>
        <Breadcrumbs />
        <Routes>
          <Route path="*" element={element ?? null} />
        </Routes>
      </BreadcrumbsProvider>
    </MemoryRouter>,
  );
}

describe("Breadcrumbs", () => {
  it("hides on root dashboard routes", () => {
    const { container: c1 } = renderAt("/participant/dashboard");
    expect(c1.querySelector("nav")).toBeNull();

    const { container: c2 } = renderAt("/admin/dashboard");
    expect(c2.querySelector("nav")).toBeNull();

    const { container: c3 } = renderAt("/participant");
    expect(c3.querySelector("nav")).toBeNull();
  });

  it("renders accessible Russian breadcrumbs for participant route", () => {
    renderAt("/participant/notifications");

    const nav = screen.getByRole("navigation", { name: "Хлебные крошки" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Главная" })).toHaveAttribute(
      "href",
      "/participant/dashboard",
    );
    const current = screen.getByText("Уведомления");
    expect(current).toHaveAttribute("aria-current", "page");
  });

  it("maps admin segments and supports dynamic leaf override", () => {
    renderAt(
      "/admin/competitions/12345",
      <DetailWithOverride title="Кубок весны 2026" />,
    );

    expect(screen.getByRole("link", { name: "Панель управления" })).toHaveAttribute(
      "href",
      "/admin/dashboard",
    );
    expect(screen.getByRole("link", { name: "Соревнования" })).toHaveAttribute(
      "href",
      "/admin/competitions",
    );
    expect(screen.getByText("Кубок весны 2026")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("uses clean fallback for UUID detail segments without override", () => {
    renderAt("/participant/tasks/550e8400-e29b-41d4-a716-446655440000");

    expect(screen.getByRole("link", { name: "CTF-задачи" })).toHaveAttribute(
      "href",
      "/participant/ctf",
    );
    expect(screen.getByText("Задача")).toHaveAttribute("aria-current", "page");
  });
});
