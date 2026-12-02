// @vitest-environment jsdom
import { fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { DatePickerWithRange } from "./DateRangePicker";

function Harness({ initial }: { initial: { startDate?: Date; endDate?: Date } }) {
  const [dates, setDates] = useState(initial);
  return (
    <>
      <DatePickerWithRange dates={dates} onDatesChange={setDates} minDate={null} allowPastDates withoutPopover />
      <output data-testid="range">
        {dates.startDate?.toISOString().slice(0, 10) ?? "-"}/{dates.endDate?.toISOString().slice(0, 10) ?? "-"}
      </output>
    </>
  );
}

const selectedDays = () =>
  Array.from(document.querySelectorAll('[role="gridcell"][aria-selected="true"]')).map((cell) =>
    cell.getAttribute("data-day")
  );
const clickDay = (iso: string) => {
  const button = document.querySelector(`[data-day="${iso}"] button[name="day"]`);
  if (!button) throw new Error(`day ${iso} is not shown`);
  fireEvent.click(button);
};

describe("DatePickerWithRange", () => {
  const initial = { startDate: new Date(2024, 1, 5), endDate: new Date(2024, 1, 7) };

  it("shows the range it is given", () => {
    render(<Harness initial={initial} />);
    expect(selectedDays()).toEqual(["2024-02-05", "2024-02-06", "2024-02-07"]);
  });

  // The picker must show what the caller decides, not a range of its own: a click on a set range starts a
  // new one, it does not stretch the old one.
  it("starts a new range on the first click and completes it on the second", () => {
    const { getByTestId } = render(<Harness initial={initial} />);

    clickDay("2024-02-13");
    expect(selectedDays()).toEqual(["2024-02-13"]);

    clickDay("2024-02-15");
    expect(selectedDays()).toEqual(["2024-02-13", "2024-02-14", "2024-02-15"]);
    expect(getByTestId("range").textContent).toMatch(/^2024-02-1[23]\/2024-02-1[45]$/);
  });

  it("marks the ends and the middle of the range", () => {
    render(<Harness initial={initial} />);
    const classOf = (iso: string) => document.querySelector(`[data-day="${iso}"]`)?.className ?? "";
    expect(classOf("2024-02-05")).toContain("text-inverted!");
    expect(classOf("2024-02-06")).toContain("bg-emphasis!");
    expect(classOf("2024-02-07")).toContain("text-inverted!");
    expect(classOf("2024-02-08")).not.toContain("bg-emphasis!");
  });
});
