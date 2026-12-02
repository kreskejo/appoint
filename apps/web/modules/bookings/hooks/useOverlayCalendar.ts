import dayjs from "@calcom/dayjs";
import { useOverlayCalendarStore } from "@calcom/features/bookings/Booker/components/OverlayCalendar/store";
import { useLocalSet } from "@calcom/features/bookings/Booker/hooks/useLocalSet";
import type { ToggledConnectedCalendars } from "@calcom/features/bookings/Booker/types";
import { useTimePreferences } from "@calcom/features/bookings/lib";
import { useEffect, useState } from "react";
import { shallow } from "zustand/shallow";
import type { WrappedBookerPropsMain } from "../types";

export const useOverlayCalendar = ({
  connectedCalendars,
  overlayBusyDates,
  onToggleCalendar,
}: Pick<
  WrappedBookerPropsMain["calendars"],
  "overlayBusyDates" | "onToggleCalendar" | "connectedCalendars"
>): {
  isOpenOverlayContinueModal: boolean;
  isOpenOverlaySettingsModal: boolean;
  handleCloseContinueModal: (val: boolean) => void;
  handleCloseSettingsModal: (val: boolean) => void;
  handleToggleConnectedCalendar: (externalCalendarId: string, credentialId: number) => void;
  checkIsCalendarToggled: (externalId: string, credentialId: number) => boolean;
} => {
  const { set, addValue, toggleValue, hasItem } = useLocalSet<ToggledConnectedCalendars>(
    "toggledConnectedCalendars",
    []
  );
  const [initalised, setInitalised] = useState(false);
  const [continueWithProvider, setContinueWithProvider] = useOverlayCalendarStore(
    (state) => [state.continueWithProviderModal, state.setContinueWithProviderModal],
    shallow
  );
  const [calendarSettingsOverlay, setCalendarSettingsOverlay] = useOverlayCalendarStore(
    (state) => [state.calendarSettingsOverlayModal, state.setCalendarSettingsOverlayModal],
    shallow
  );
  const setOverlayBusyDates = useOverlayCalendarStore((state) => state.setOverlayBusyDates);
  const { timezone } = useTimePreferences();

  useEffect(() => {
    if (overlayBusyDates) {
      const shiftedToSelectedTz = (value: string | Date) => {
        const date = dayjs(value);
        const shift = (date.tz(timezone).utcOffset() - date.utcOffset()) / 60;
        let out = date.add(shift, "hours");
        // The shifted instant may cross a DST boundary in the browser tz; re-evaluate there once.
        const shiftAtOut = (out.tz(timezone).utcOffset() - out.utcOffset()) / 60;
        if (shiftAtOut !== shift) out = date.add(shiftAtOut, "hours");
        return out.toDate();
      };

      const offsettedArray = overlayBusyDates.map((item) => {
        return {
          ...item,
          start: shiftedToSelectedTz(item.start),
          end: shiftedToSelectedTz(item.end),
        };
      });
      setOverlayBusyDates(offsettedArray);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayBusyDates, setOverlayBusyDates, timezone]);

  useEffect(() => {
    // Wait for the connected calendars to load, otherwise we'd initialise with nothing
    if (connectedCalendars?.length && !initalised) {
      if (set.size === 0) {
        // Start with the calendars the user checks for conflicts, that's what they consider themselves busy with
        const defaultCalendars = connectedCalendars.flatMap((item) =>
          (item.calendars ?? [])
            .filter((cal) => cal.isSelected ?? cal.primary)
            .map((cal) => ({ credentialId: item.credentialId, externalId: cal.externalId }))
        );
        defaultCalendars.forEach(addValue);
        onToggleCalendar(new Set(defaultCalendars));
      }
      setInitalised(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectedCalendars, set, initalised, addValue, onToggleCalendar]);

  const handleToggleConnectedCalendar = (externalCalendarId: string, credentialId: number): void => {
    const calendarsToLoad = toggleValue({
      credentialId: credentialId,
      externalId: externalCalendarId,
    });
    setOverlayBusyDates([]);
    onToggleCalendar(calendarsToLoad);
  };

  return {
    isOpenOverlayContinueModal: continueWithProvider,
    isOpenOverlaySettingsModal: calendarSettingsOverlay,
    handleCloseContinueModal: (val: boolean) => setContinueWithProvider(val),
    handleCloseSettingsModal: (val: boolean) => setCalendarSettingsOverlay(val),
    handleToggleConnectedCalendar,
    checkIsCalendarToggled: (externalId: string, credentialId: number) => {
      return hasItem({
        credentialId: credentialId,
        externalId: externalId,
      });
    },
  };
};
