import { isClientCredentialsRoute } from "@/modules/auth/strategies/api-auth/client-credentials-routes";

describe("isClientCredentialsRoute", () => {
  it.each([
    ["GET", "/v2/oauth-clients/:clientId/users"],
    ["POST", "/v2/oauth-clients/:clientId/users"],
    ["PATCH", "/v2/oauth-clients/:clientId/users/:userId"],
    ["POST", "/v2/oauth-clients/:clientId/users/:userId/force-refresh"],
    ["DELETE", "/v2/oauth-clients/:clientId/webhooks/:webhookId"],
    ["POST", "/v2/oauth/:clientId/refresh"],
    ["POST", "/v2/bookings"],
    ["GET", "/v2/bookings/:bookingUid"],
    ["GET", "/v2/bookings/by-seat/:seatUid"],
    ["POST", "/v2/bookings/:bookingUid/reschedule"],
    ["POST", "/v2/bookings/:bookingUid/cancel"],
    ["GET", "/v2/event-types"],
    ["GET", "/prefix/v2/event-types/"],
  ])("accepts client credentials on the documented route %s %s", (method, path) => {
    expect(isClientCredentialsRoute(method, path)).toBe(true);
  });

  it.each([
    ["GET", "/v2/me"],
    ["PATCH", "/v2/me"],
    ["GET", "/v2/bookings"],
    ["POST", "/v2/bookings/:bookingUid/confirm"],
    ["GET", "/v2/schedules"],
    ["POST", "/v2/event-types"],
    ["PATCH", "/v2/event-types/:eventTypeId"],
    ["GET", "/v2/oauth-clients"],
    ["POST", "/v2/oauth-clients"],
    ["GET", "/v2/oauth-clients/:clientId"],
    ["PATCH", "/v2/oauth-clients/:clientId"],
    ["DELETE", "/v2/oauth-clients/:clientId"],
    ["GET", "/v2/oauth-clients/:clientId/managed-users"],
    ["POST", "/v2/api-keys/refresh"],
    ["POST", "/v2/slots/reservations"],
    ["GET", "/v2/oauth/:clientId/refresh"],
    ["GET", undefined],
  ])("refuses client credentials on %s %s", (method, path) => {
    expect(isClientCredentialsRoute(method, path)).toBe(false);
  });
});
