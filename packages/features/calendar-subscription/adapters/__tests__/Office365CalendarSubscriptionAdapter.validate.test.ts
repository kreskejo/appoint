import { describe, expect, test } from "vitest";

import { Office365CalendarSubscriptionAdapter } from "../Office365CalendarSubscription.adapter";

const adapter = new Office365CalendarSubscriptionAdapter({ webhookToken: "instance-client-state" });
const url = "https://app.example.com/api/webhooks/calendar-subscription/office365_calendar";

describe("Office365CalendarSubscriptionAdapter.validate (CRY-06)", () => {
  test("a validationToken in the URL does not make a notification valid", async () => {
    await expect(adapter.validate(new Request(`${url}?validationToken=x`, { method: "POST" }))).resolves.toBe(
      false
    );
    await expect(
      adapter.validate(
        new Request(`${url}?validationToken=x`, { method: "POST", headers: { clientState: "wrong" } })
      )
    ).resolves.toBe(false);
  });

  test("a notification with the clientState of this instance is valid", async () => {
    await expect(
      adapter.validate(
        new Request(url, { method: "POST", headers: { clientState: "instance-client-state" } })
      )
    ).resolves.toBe(true);
  });

  test("nothing is valid when the instance has no token configured", async () => {
    const unconfigured = new Office365CalendarSubscriptionAdapter({ webhookToken: "" });
    await expect(
      unconfigured.validate(
        new Request(`${url}?validationToken=x`, { method: "POST", headers: { clientState: "" } })
      )
    ).resolves.toBe(false);
  });
});
