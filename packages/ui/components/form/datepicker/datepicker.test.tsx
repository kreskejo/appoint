import { render, fireEvent } from "@testing-library/react";
import { format } from "date-fns";
import { vi } from "vitest";

import DatePicker from "./DatePicker";

const onChangeMock = vi.fn();

describe("Tests for DatePicker Component", () => {
  const testDate = new Date("2024-02-20");

  test("Should render correctly with default date", () => {
    const testDate = new Date("2024-02-20");
    const { getByTestId } = render(<DatePicker date={testDate} />);

    const dateButton = getByTestId("pick-date");
    expect(dateButton).toHaveTextContent(format(testDate, "LLL dd, y"));
  });

  test("Should show placeholder when no date is provided", () => {
    const { getByTestId } = render(<DatePicker date={null as unknown as Date} />);

    const dateButton = getByTestId("pick-date");
    expect(dateButton).toHaveTextContent("Pick a date");
  });

  test("Should handle date selection correctly", async () => {
    const testDate = new Date("2024-02-20");
    // Without a minimum the picker starts today and would not show the month of the test date.
    const { getByTestId, getAllByRole } = render(
      <DatePicker date={testDate} minDate={null} onDatesChange={onChangeMock} />
    );

    const dateButton = getByTestId("pick-date");
    fireEvent.click(dateButton);
    const selectedCell = getAllByRole("gridcell").find((cell) => cell.getAttribute("aria-selected") === "true");

    expect(selectedCell).toBeTruthy();
    expect(selectedCell).toHaveAttribute("data-day", "2024-02-20");
    expect(selectedCell).not.toHaveAttribute("data-disabled");
    // The selected day is the one the keyboard reaches.
    expect(selectedCell?.querySelector('button[name="day"]')).toHaveAttribute("tabindex", "0");
  });
  test("Should respect minDate prop", async () => {
    const testDate = new Date("2024-02-20");
    const minDate = new Date("2024-02-19");
    const { getByTestId, getAllByRole } = render(
      <DatePicker date={testDate} minDate={minDate} onDatesChange={onChangeMock} />
    );

    const dateButton = getByTestId("pick-date");
    fireEvent.click(dateButton);

    const cells = getAllByRole("gridcell");
    const disabledDates = cells.filter((cell) => cell.getAttribute("data-disabled") === "true");
    expect(disabledDates.length).toBeGreaterThan(0);
    // Exactly the days before the minimum are disabled, the minimum itself is not.
    const dayOf = (iso: string) => cells.find((cell) => cell.getAttribute("data-day") === iso);
    expect(dayOf("2024-02-18")?.querySelector('button[name="day"]')).toHaveAttribute("disabled");
    expect(dayOf("2024-02-19")?.querySelector('button[name="day"]')).not.toHaveAttribute("disabled");
    expect(dayOf("2024-02-18")).toHaveAttribute("data-disabled", "true");
    expect(dayOf("2024-02-19")).not.toHaveAttribute("data-disabled");
  });

  test("Should respect disabled prop", () => {
    const { getByTestId } = render(<DatePicker date={testDate} disabled={true} />);

    const dateButton = getByTestId("pick-date");
    expect(dateButton.classList.toString()).toContain("disabled:cursor-not-allowed");
    expect(dateButton.classList.toString()).toContain("disabled:opacity-30");
  });
});
