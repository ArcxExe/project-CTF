import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "@/shared/ui/Modal/Modal";
import {
  DatePicker,
  TimePicker,
  addMinutesClamped,
  formatDurationRu,
  generateEndSlots,
  generateStartSlots,
  parseIsoDate,
  parseTimeToMinutes,
  shiftEndTimePreservingDuration,
} from "./index";

describe("dateTimeUtils", () => {
  it("parses valid time inputs with and without colon", () => {
    expect(parseTimeToMinutes("18:30")).toBe(18 * 60 + 30);
    expect(parseTimeToMinutes("1830")).toBe(18 * 60 + 30);
    expect(parseTimeToMinutes("0930")).toBe(9 * 60 + 30);
    expect(parseTimeToMinutes("9:5")).toBe(9 * 60 + 5);
    expect(parseTimeToMinutes("19.20")).toBe(19 * 60 + 20);
    expect(parseTimeToMinutes("00:00")).toBe(0);
    expect(parseTimeToMinutes("23:59")).toBe(23 * 60 + 59);
  });

  it("rejects invalid time strings", () => {
    expect(parseTimeToMinutes("24:00")).toBeNull();
    expect(parseTimeToMinutes("18:60")).toBeNull();
    expect(parseTimeToMinutes("99:99")).toBeNull();
    expect(parseTimeToMinutes("abc")).toBeNull();
    expect(parseTimeToMinutes("")).toBeNull();
  });

  it("formats durations in Russian", () => {
    expect(formatDurationRu(90)).toBe("1 ч 30 м");
    expect(formatDurationRu(60)).toBe("1 ч");
    expect(formatDurationRu(45)).toBe("45 мин");
    expect(formatDurationRu(0)).toBe("");
    expect(formatDurationRu(-15)).toBe("");
  });

  it("parses ISO dates in local timezone without UTC rollover", () => {
    const parsed = parseIsoDate("2026-12-30");
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(11);
    expect(parsed?.getDate()).toBe(30);
    expect(parseIsoDate("2026-02-31")).toBeNull();
  });

  it("clamps added minutes and preserves duration when shifting start time", () => {
    expect(addMinutesClamped("23:00", 90)).toBe("23:59");
    expect(shiftEndTimePreservingDuration("18:00", "19:30", "10:15")).toBe("11:45");
    expect(shiftEndTimePreservingDuration("18:00", "19:30", "23:00")).toBe("23:59");
  });

  it("generates 15-minute start and end slots", () => {
    const startSlots = generateStartSlots();
    expect(startSlots[0]).toBe(0);
    expect(startSlots[startSlots.length - 1]).toBe(23 * 60 + 45);
    expect(startSlots).toHaveLength(96);

    const endSlots = generateEndSlots(23 * 60 + 30);
    expect(endSlots).toEqual([23 * 60 + 45]);

    const lateEndSlots = generateEndSlots(23 * 60 + 50);
    expect(lateEndSlots).toEqual([23 * 60 + 59]);
  });
});

describe("DatePicker", () => {
  const fixedToday = new Date(2026, 11, 29);

  it("displays DD.MM.YYYY, navigates months, switches month grid, and highlights weekend/today/selected", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <DatePicker
        label="Дата"
        value="2026-12-30"
        onChange={onChange}
        today={fixedToday}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Дата" });
    expect(trigger).toHaveTextContent("30.12.2026");

    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Выбор даты" });
    expect(dialog).toBeInTheDocument();

    // Weekend headers have danger tint
    expect(within(dialog).getByText("сб")).toHaveClass("text-danger/80");
    expect(within(dialog).getByText("вс")).toHaveClass("text-danger/80");

    // Selected date and today indicator
    const selectedBtn = within(dialog).getByRole("button", { name: "30.12.2026" });
    expect(selectedBtn).toHaveAttribute("aria-pressed", "true");
    const todayBtn = within(dialog).getByRole("button", { name: "29.12.2026" });
    expect(todayBtn).toHaveAttribute("aria-current", "date");

    // Month arrow navigation
    await user.click(within(dialog).getByRole("button", { name: "Следующий месяц" }));
    expect(within(dialog).getByRole("button", { name: /Январь 2027/ })).toBeInTheDocument();

    // Open 3x4 month grid and pick March
    await user.click(within(dialog).getByRole("button", { name: /Январь 2027/ }));
    await user.click(within(dialog).getByRole("button", { name: "Мар" }));
    expect(within(dialog).getByRole("button", { name: /Март 2027/ })).toBeInTheDocument();

    // Pick quick button
    await user.click(within(dialog).getByRole("button", { name: "Завтра" }));
    expect(onChange).toHaveBeenCalledWith("2026-12-30");
    expect(screen.queryByRole("dialog", { name: "Выбор даты" })).not.toBeInTheDocument();
  });

  it("supports quick chips Сегодня and +1 нед. and closes on outside click", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <div>
        <DatePicker
          label="Дата"
          value="2026-12-30"
          onChange={onChange}
          today={fixedToday}
        />
        <button type="button">Outside</button>
      </div>,
    );

    await user.click(screen.getByRole("button", { name: "Дата" }));
    await user.click(screen.getByRole("button", { name: "+1 нед." }));
    expect(onChange).toHaveBeenCalledWith("2027-01-05");

    await user.click(screen.getByRole("button", { name: "Дата" }));
    await user.click(screen.getByRole("button", { name: "Сегодня" }));
    expect(onChange).toHaveBeenCalledWith("2026-12-29");

    await user.click(screen.getByRole("button", { name: "Дата" }));
    expect(screen.getByRole("dialog", { name: "Выбор даты" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("dialog", { name: "Выбор даты" })).not.toBeInTheDocument();
  });
});

describe("TimePicker", () => {
  it("supports manual start input without colon, Enter confirm, and scrolls active slot into center", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy;

    render(
      <TimePicker
        mode="start"
        label="Начало"
        value="18:00"
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Начало" }));
    expect(scrollSpy).toHaveBeenCalledWith({ block: "center" });

    const manualInput = screen.getByLabelText("Своё время начала (ЧЧ:ММ)");
    await user.clear(manualInput);
    await user.type(manualInput, "1830{Enter}");

    expect(onChange).toHaveBeenCalledWith("18:30");
    expect(screen.queryByRole("dialog", { name: "Выбор времени начала" })).not.toBeInTheDocument();
  });

  it("validates manual end time and lists slots from start + 15m with durations", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <TimePicker
        mode="end"
        label="Конец"
        labelHint="1 ч 30 м"
        value="19:30"
        startTime="18:00"
        onChange={onChange}
      />,
    );

    expect(screen.getByText("1 ч 30 м")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Конец" }));

    const dialog = screen.getByRole("dialog", { name: "Выбор времени окончания" });
    expect(within(dialog).queryByRole("button", { name: /^18:00\b/ })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /18:15.*15 мин/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /19:30.*1 ч 30 м/ })).toBeInTheDocument();

    const manualInput = within(dialog).getByLabelText("Своё время окончания (ЧЧ:ММ)");

    // Invalid format
    await user.clear(manualInput);
    await user.type(manualInput, "2599");
    await user.click(within(dialog).getByRole("button", { name: "ОК" }));
    expect(manualInput).toHaveAttribute("aria-invalid", "true");
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Формат ЧЧ:ММ (например, 19:20)");

    // Earlier or equal to start time
    await user.clear(manualInput);
    await user.type(manualInput, "18:00");
    await user.click(within(dialog).getByRole("button", { name: "ОК" }));
    expect(manualInput).toHaveAttribute("aria-invalid", "true");
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Должно быть позже начала (18:00)");

    // Valid custom time
    await user.clear(manualInput);
    await user.type(manualInput, "1920");
    await user.click(within(dialog).getByRole("button", { name: "ОК" }));
    expect(onChange).toHaveBeenCalledWith("19:20");
  });

  it("closes only the popover on first Escape when nested inside Modal, and Modal on second Escape", async () => {
    const user = userEvent.setup();
    const onModalClose = vi.fn();

    const Harness = () => {
      const [date, setDate] = useState("2026-12-30");
      const [time, setTime] = useState("18:00");
      return (
        <Modal open title="Планирование" onClose={onModalClose}>
          <DatePicker label="Дата" value={date} onChange={setDate} />
          <TimePicker mode="start" label="Начало" value={time} onChange={setTime} />
        </Modal>
      );
    };

    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "Дата" }));
    expect(screen.getByRole("dialog", { name: "Выбор даты" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Выбор даты" })).not.toBeInTheDocument();
    expect(onModalClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Начало" }));
    expect(screen.getByRole("dialog", { name: "Выбор времени начала" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Выбор времени начала" })).not.toBeInTheDocument();
    expect(onModalClose).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(onModalClose).toHaveBeenCalledTimes(1);
  });

  it("supports empty placeholder, hideLabel, and top placement in DatePicker and mode='any' with 23:59 in TimePicker", async () => {
    const user = userEvent.setup();
    const onDateChange = vi.fn();
    const onTimeChange = vi.fn();

    render(
      <div>
        <DatePicker
          label="Дата показа"
          value=""
          placeholder="ДД.ММ.ГГГГ"
          hideLabel
          placement="top"
          onChange={onDateChange}
        />
        <TimePicker
          mode="any"
          label="Время показа"
          value=""
          placeholder="ЧЧ:ММ"
          hideLabel
          placement="top"
          onChange={onTimeChange}
        />
      </div>,
    );

    const dateTrigger = screen.getByRole("button", { name: "Дата показа" });
    expect(dateTrigger).toHaveTextContent("ДД.ММ.ГГГГ");
    await user.click(dateTrigger);
    const dateDialog = screen.getByRole("dialog", { name: "Выбор даты" });
    expect(dateDialog).toHaveClass("dt-popover--top");
    await user.keyboard("{Escape}");

    const timeTrigger = screen.getByRole("button", { name: "Время показа" });
    expect(timeTrigger).toHaveTextContent("ЧЧ:ММ");
    await user.click(timeTrigger);
    const timeDialog = screen.getByRole("dialog", { name: "Выбор времени" });
    expect(timeDialog).toHaveClass("dt-popover--top");
    expect(within(timeDialog).getByRole("button", { name: "23:59" })).toBeInTheDocument();

    const manualInput = within(timeDialog).getByLabelText("Своё время (ЧЧ:ММ)");
    await user.type(manualInput, "23:59{Enter}");
    expect(onTimeChange).toHaveBeenCalledWith("23:59");
  });
});
