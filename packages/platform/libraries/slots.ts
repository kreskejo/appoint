import { BusyTimesService } from "@calcom/features/busyTimes/services/getBusyTimes";
import { NoSlotsNotificationService } from "@calcom/features/slots/handleNotificationWhenNoSlots";
import { AvailableSlotsService } from "@calcom/trpc/server/routers/viewer/slots/util";

export type { GetScheduleOptions } from "@calcom/trpc/server/routers/viewer/slots/types";

export { AvailableSlotsService };

export { BusyTimesService };

export { NoSlotsNotificationService };

// The round-robin host check for slot reservations lives in API v2 itself
// (SlotsService_2024_09_04.assertRoundRobinSlotAvailable). A stub that always answered "available" used
// to be exported from here; it let anonymous callers reserve slots without a free host.
