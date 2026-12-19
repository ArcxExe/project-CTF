import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CollapsibleDescription,
  HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY,
} from "./CollapsibleDescription";

describe("CollapsibleDescription", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns null for empty, whitespace-only, or missing content", () => {
    const empty = render(<CollapsibleDescription storageKey="c1" content="" />);
    expect(empty.container).toBeEmptyDOMElement();
    empty.unmount();

    const whitespace = render(<CollapsibleDescription storageKey="c1" content={"   \n  "} />);
    expect(whitespace.container).toBeEmptyDOMElement();
    whitespace.unmount();

    const nullContent = render(<CollapsibleDescription storageKey="c1" content={null} />);
    expect(nullContent.container).toBeEmptyDOMElement();
    nullContent.unmount();

    const missingContent = render(<CollapsibleDescription storageKey="c1" />);
    expect(missingContent.container).toBeEmptyDOMElement();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("renders description expanded by default and toggles visibility with aria attributes", async () => {
    const user = userEvent.setup();
    render(<CollapsibleDescription storageKey="c1" content="Подробные условия CTF" />);

    const hideButton = screen.getByRole("button", { name: "Скрыть описание" });
    expect(hideButton).toHaveAttribute("aria-expanded", "true");
    const controlsId = hideButton.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();

    const contentRegion = document.getElementById(controlsId!);
    expect(contentRegion).toBeInTheDocument();
    expect(contentRegion).toHaveTextContent("Подробные условия CTF");

    await user.click(hideButton);

    const showButton = screen.getByRole("button", { name: "Показать описание" });
    expect(showButton).toHaveAttribute("aria-expanded", "false");
    expect(showButton).toHaveAttribute("aria-controls", controlsId);
    expect(screen.queryByText("Подробные условия CTF")).not.toBeInTheDocument();

    await user.click(showButton);

    expect(screen.getByRole("button", { name: "Скрыть описание" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(screen.getByText("Подробные условия CTF")).toBeInTheDocument();
  });

  it("persists collapsed state per storageKey across remounts", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <>
        <CollapsibleDescription storageKey="comp-1" content="Описание первого" />
        <CollapsibleDescription storageKey="comp-2" content="Описание второго" />
      </>,
    );

    const hideButtons = screen.getAllByRole("button", { name: "Скрыть описание" });
    await user.click(hideButtons[0]);

    expect(localStorage.getItem(HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY)).toBe(
      JSON.stringify(["comp-1"]),
    );
    expect(screen.queryByText("Описание первого")).not.toBeInTheDocument();
    expect(screen.getByText("Описание второго")).toBeInTheDocument();

    unmount();

    render(
      <>
        <CollapsibleDescription storageKey="comp-1" content="Описание первого" />
        <CollapsibleDescription storageKey="comp-2" content="Описание второго" />
      </>,
    );

    expect(screen.queryByText("Описание первого")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Показать описание" })).toBeInTheDocument();
    expect(screen.getByText("Описание второго")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Скрыть описание" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Показать описание" }));
    expect(screen.getByText("Описание первого")).toBeInTheDocument();
    expect(localStorage.getItem(HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY)).toBe(
      JSON.stringify([]),
    );
  });

  it("falls back to expanded when localStorage contains corrupt JSON or non-array data", () => {
    const invalidValues = ["{bad", "123", '{"a":true}', "[1, null]"];

    for (const raw of invalidValues) {
      localStorage.setItem(HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY, raw);
      const { unmount } = render(
        <CollapsibleDescription storageKey="c1" content="Текст описания" />,
      );
      expect(screen.getByText("Текст описания")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Скрыть описание" })).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      unmount();
    }
  });

  it("still toggles in memory when localStorage throws", async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    render(<CollapsibleDescription storageKey="c1" content="Текст описания" />);
    expect(screen.getByText("Текст описания")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Скрыть описание" }));
    expect(screen.queryByText("Текст описания")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Показать описание" }));
    expect(screen.getByText("Текст описания")).toBeInTheDocument();
  });

  it("updates collapsed state when storageKey prop changes", () => {
    localStorage.setItem(
      HIDDEN_COMPETITION_DESCRIPTIONS_STORAGE_KEY,
      JSON.stringify(["comp-b"]),
    );

    const { rerender } = render(
      <CollapsibleDescription storageKey="comp-a" content="Общее описание" />,
    );
    expect(screen.getByText("Общее описание")).toBeInTheDocument();

    rerender(<CollapsibleDescription storageKey="comp-b" content="Общее описание" />);
    expect(screen.queryByText("Общее описание")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Показать описание" })).toBeInTheDocument();
  });
});
