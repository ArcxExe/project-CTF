import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { useUrlSearchQuery } from "./useUrlSearchQuery";

const Probe = () => {
  const value = useUrlSearchQuery();
  const navigate = useNavigate();
  return (
    <div>
      <span data-testid="search-value">{value}</span>
      <button type="button" onClick={() => navigate("/admin/students?search=Петров")}>
        Switch
      </button>
    </div>
  );
};

const RouterlessProbe = () => {
  const value = useUrlSearchQuery();
  return <span data-testid="search-value">{value}</span>;
};

describe("useUrlSearchQuery", () => {
  it("returns empty string outside a Router without throwing", () => {
    render(<RouterlessProbe />);
    expect(screen.getByTestId("search-value")).toHaveTextContent("");
  });

  it("returns decoded search query parameter inside MemoryRouter", () => {
    render(
      <MemoryRouter initialEntries={["/admin/students?search=%D0%98%D0%B2%D0%B0%D0%BD%D0%BE%D0%B2"]}>
        <Probe />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("search-value")).toHaveTextContent("Иванов");
  });

  it("updates when URL search query changes on the same route", () => {
    render(
      <MemoryRouter initialEntries={["/admin/students?search=Иванов"]}>
        <Probe />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("search-value")).toHaveTextContent("Иванов");
    act(() => {
      screen.getByRole("button", { name: "Switch" }).click();
    });
    expect(screen.getByTestId("search-value")).toHaveTextContent("Петров");
  });
});
