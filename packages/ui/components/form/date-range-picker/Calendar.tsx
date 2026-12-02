"use client";

import dayjs from "@calcom/dayjs";
import cn from "@calcom/ui/classNames";
import { ChevronLeftIcon, ChevronRightIcon } from "@coss/ui/icons";
import type * as React from "react";
import type { ChevronProps, DayButtonProps, DayEventHandler, Matcher, MonthCaptionProps } from "react-day-picker";
import { DayButton, DayPicker } from "react-day-picker";
import { buttonClasses } from "../../button/Button";

export type CalendarProps = React.ComponentProps<typeof DayPicker> & {
  /** First day that can be picked. Earlier days are shown as disabled and earlier months cannot be opened. */
  fromDate?: Date;
  /** Last day that can be picked. Later days are shown as disabled and later months cannot be opened. */
  toDate?: Date;
  /** Moves the keyboard focus into the calendar when it appears. */
  initialFocus?: boolean;
};

function CalendarMonthCaption({ calendarMonth, displayIndex: _displayIndex, ...divProps }: MonthCaptionProps) {
  return (
    <div {...divProps}>
      <div className="px-2">
        <span className="text-emphasis font-semibold leading-none">
          {dayjs(calendarMonth.date).format("MMMM")}{" "}
        </span>
        <span className="text-subtle font-medium leading-none">{dayjs(calendarMonth.date).format("YYYY")}</span>
      </div>
    </div>
  );
}

function CalendarChevron({ orientation }: ChevronProps) {
  if (orientation === "left") {
    return <ChevronLeftIcon className="h-4 w-4 stroke-2" />;
  }
  return <ChevronRightIcon className="h-4 w-4 stroke-2" />;
}

// The names let tests and scripts find the buttons the same way as before.
function CalendarDayButton(props: DayButtonProps) {
  return <DayButton {...props} name="day" />;
}

function CalendarPreviousMonthButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} type="button" name="previous-month" />;
}

function CalendarNextMonthButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} type="button" name="next-month" />;
}

function toMatchers(disabled: CalendarProps["disabled"]): Matcher[] {
  if (disabled === undefined) return [];
  return Array.isArray(disabled) ? disabled : [disabled];
}

function Calendar({
  className,
  classNames,
  fromDate,
  toDate,
  initialFocus,
  disabled,
  onDayClick,
  showOutsideDays = true,
  ...props
}: CalendarProps) {
  const disabledMatchers = [
    ...toMatchers(disabled),
    ...(fromDate ? [{ before: fromDate }] : []),
    ...(toDate ? [{ after: toDate }] : []),
  ];

  // The day that holds the keyboard focus stays clickable even when it is disabled, so it is refused here.
  const handleDayClick: DayEventHandler<React.MouseEvent> = (day, modifiers, event) => {
    if (modifiers.disabled) return;
    onDayClick?.(day, modifiers, event);
  };

  // Without an `onSelect` the picker keeps its own selection and ignores later values of `selected`. The
  // callers decide the selection themselves in `onDayClick`, so an empty handler keeps the picker showing
  // exactly what it is given.
  const controlled = "selected" in props && !("onSelect" in props && props.onSelect) ? { onSelect: () => {} } : {};

  const dayPickerProps = {
    ...props,
    ...controlled,
    startMonth: fromDate ?? props.startMonth,
    endMonth: toDate ?? props.endMonth,
    autoFocus: initialFocus ?? props.autoFocus,
    disabled: disabledMatchers,
    onDayClick: handleDayClick,
    showOutsideDays,
  } as React.ComponentProps<typeof DayPicker>;

  return (
    <DayPicker
      {...dayPickerProps}
      className={cn("rdp p-3", className)}
      classNames={{
        months: "relative flex flex-col sm:flex-row stack-y-4 sm:space-x-4 sm:stack-y-0",
        month: "stack-y-4 w-full",
        month_caption: "flex h-9 pt-1 items-center",
        caption_label: "text-sm font-medium",
        nav: "absolute right-0 top-0 z-10 flex h-9 items-center pt-1",
        button_previous: cn(buttonClasses({ color: "minimal", variant: "icon" })),
        button_next: cn(buttonClasses({ color: "minimal", variant: "icon" })),
        month_grid: "w-full border-collapse stack-y-1",
        weekdays: "flex w-full items-center justify-between",
        weekday: "w-8 md:w-11 h-8 text-sm font-medium text-default text-center",
        week: "flex w-full mt-0.5 gap-0.5",
        day: "w-8 h-8 md:h-11 md:w-11 text-center text-sm p-0 relative focus-within:relative focus-within:z-20",
        day_button: cn(
          buttonClasses({ color: "minimal" }),
          "w-8 h-8 md:h-11 md:w-11 p-0 text-sm font-medium inline-flex items-center justify-center"
        ),
        range_end: "[&>button]:hover:bg-inverted! [&>button]:text-inverted!",
        range_start: "[&>button]:hover:bg-inverted! [&>button]:text-inverted!",
        selected: "[&>button]:bg-inverted [&>button]:text-inverted",
        today: "",
        outside: "",
        disabled: "[&>button]:text-muted",
        range_middle: "[&>button]:bg-emphasis! [&>button]:text-emphasis!",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        MonthCaption: CalendarMonthCaption,
        Chevron: CalendarChevron,
        DayButton: CalendarDayButton,
        PreviousMonthButton: CalendarPreviousMonthButton,
        NextMonthButton: CalendarNextMonthButton,
      }}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
