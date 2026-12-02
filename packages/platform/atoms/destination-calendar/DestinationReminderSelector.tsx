"use client";

import { useLocale } from "@calcom/lib/hooks/useLocale";
import { Select } from "@calcom/ui/components/form";

/** Minutes before an event at which the calendar reminds, or null for the calendar's own default. */
export type ReminderMinutes = 0 | 10 | 30 | 60 | null;

const REMINDER_OPTIONS: Array<{ value: ReminderMinutes; label: string }> = [
  { value: null, label: "use_default_reminders" },
  { value: 0, label: "just_in_time" },
  { value: 10, label: "remind_minutes_before" },
  { value: 30, label: "remind_minutes_before" },
  { value: 60, label: "remind_minutes_before" },
];

interface DestinationReminderSelectorProps {
  value: ReminderMinutes;
  onChange: (value: ReminderMinutes) => void;
  isPending?: boolean;
}

export const DestinationReminderSelector = ({
  value,
  onChange,
  isPending,
}: DestinationReminderSelectorProps) => {
  const { t } = useLocale();

  const options = REMINDER_OPTIONS.map((opt) => ({
    value: opt.value,
    label: typeof opt.value === "number" ? t(opt.label, { count: opt.value }) : t(opt.label),
  }));

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];

  return (
    <Select
      name="reminderDuration"
      options={options}
      value={selectedOption}
      onChange={(newValue) => {
        if (newValue) {
          onChange(newValue.value);
        }
      }}
      isLoading={isPending}
      isSearchable={false}
      className="mt-2 block w-full text-sm"
    />
  );
};
