import prisma from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";
import type { APIRequestContext } from "@playwright/test";
import { expect } from "@playwright/test";
import { v4 as uuidv4 } from "uuid";
import { test } from "./lib/fixtures";

/**
 * One signed-in user (the attacker) calls the server procedures that take the id of a resource,
 * each time with the id of a resource that belongs to someone else (the victim).
 *
 * Every call has to be refused, and afterwards the victim's data has to be exactly as it was.
 * The calls go over HTTP through the real application, so session handling, middleware and the
 * handlers are all part of what is tested.
 */

// A word that only appears in the victim's data. If a response contains it, data leaked.
const MARKER = `victim-marker-${uuidv4().slice(0, 8)}`;

const REFUSED = [401, 403, 404];

type Call = {
  name: string;
  path: string;
  type: "query" | "mutation";
  input: Record<string, unknown>;
  /**
   * Some lookups answer "nothing found" with a normal 200 instead of an error.
   * That is acceptable as long as the response carries none of the victim's data.
   */
  emptyAnswerAllowed?: boolean;
};

async function trpc(request: APIRequestContext, call: Call) {
  const url = `/api/trpc/${call.path}?batch=1`;
  if (call.type === "query") {
    const input = encodeURIComponent(JSON.stringify({ 0: { json: call.input } }));
    return request.get(`${url}&input=${input}`);
  }
  return request.post(url, { data: { 0: { json: call.input } } });
}

test.describe("A user cannot reach another user's data through the server procedures", () => {
  test.afterEach(async ({ users }) => {
    await users.deleteAll();
  });

  test("every id-taking procedure refuses a foreign id and leaves the data untouched", async ({
    page,
    users,
  }) => {
    const victim = await users.create();
    const attacker = await users.create();

    // --- The victim's data -------------------------------------------------------------------
    const eventType = await prisma.eventType.update({
      where: { id: victim.eventTypes[0].id },
      data: { description: MARKER },
    });
    const schedule = await prisma.schedule.create({
      data: { name: MARKER, userId: victim.id, timeZone: "Europe/Berlin" },
    });
    const start = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const booking = await prisma.booking.create({
      data: {
        uid: uuidv4(),
        title: MARKER,
        startTime: start,
        endTime: new Date(start.getTime() + 30 * 60 * 1000),
        status: BookingStatus.PENDING,
        userId: victim.id,
        eventTypeId: eventType.id,
        attendees: {
          create: { name: "Guest", email: `guest-${MARKER}@example.com`, timeZone: "Europe/Berlin" },
        },
      },
    });
    const webhook = await prisma.webhook.create({
      data: {
        id: uuidv4(),
        userId: victim.id,
        subscriberUrl: `https://hooks.example.com/${MARKER}`,
        eventTriggers: ["BOOKING_CREATED"],
      },
    });
    const apiKey = await prisma.apiKey.create({
      data: { userId: victim.id, note: MARKER, hashedKey: `hash-${uuidv4()}` },
    });
    const credential = await prisma.credential.create({
      data: { type: "daily_video", key: { note: MARKER }, userId: victim.id, appId: "daily-video" },
    });
    const outOfOffice = await prisma.outOfOfficeEntry.create({
      data: {
        uuid: uuidv4(),
        userId: victim.id,
        start,
        end: new Date(start.getTime() + 24 * 60 * 60 * 1000),
        notes: MARKER,
      },
    });

    const before = {
      eventType: await prisma.eventType.findUniqueOrThrow({ where: { id: eventType.id } }),
      schedule: await prisma.schedule.findUniqueOrThrow({ where: { id: schedule.id } }),
      booking: await prisma.booking.findUniqueOrThrow({
        where: { id: booking.id },
        include: { attendees: true },
      }),
      webhook: await prisma.webhook.findUniqueOrThrow({ where: { id: webhook.id } }),
      apiKey: await prisma.apiKey.findUniqueOrThrow({ where: { id: apiKey.id } }),
      credential: await prisma.credential.findUniqueOrThrow({ where: { id: credential.id } }),
      outOfOffice: await prisma.outOfOfficeEntry.findUniqueOrThrow({ where: { id: outOfOffice.id } }),
      eventTypeCountOfAttacker: await prisma.eventType.count({ where: { userId: attacker.id } }),
      scheduleCountOfAttacker: await prisma.schedule.count({ where: { userId: attacker.id } }),
    };

    // --- The attacker's calls ----------------------------------------------------------------
    const calls: Call[] = [
      // Event types
      { name: "read event type", path: "eventTypes/get", type: "query", input: { id: eventType.id } },
      {
        name: "update event type",
        path: "eventTypesHeavy/update",
        type: "mutation",
        input: { id: eventType.id, title: "taken over" },
      },
      {
        name: "duplicate event type",
        path: "eventTypesHeavy/duplicate",
        type: "mutation",
        input: {
          id: eventType.id,
          slug: `copy-${uuidv4().slice(0, 8)}`,
          title: "copy",
          description: "copy",
          length: 30,
        },
      },
      { name: "delete event type", path: "eventTypes/delete", type: "mutation", input: { id: eventType.id } },

      // Schedules
      {
        name: "read schedule",
        path: "availability/schedule.get",
        type: "query",
        input: { scheduleId: schedule.id },
      },
      {
        name: "update schedule",
        path: "availability/schedule.update",
        type: "mutation",
        input: { scheduleId: schedule.id, name: "taken over" },
      },
      {
        name: "duplicate schedule",
        path: "availability/schedule.duplicate",
        type: "mutation",
        input: { scheduleId: schedule.id },
      },
      {
        name: "delete schedule",
        path: "availability/schedule.delete",
        type: "mutation",
        input: { scheduleId: schedule.id },
      },

      // Bookings
      {
        name: "read booking details",
        path: "bookings/getBookingDetails",
        type: "query",
        input: { uid: booking.uid },
      },
      {
        name: "read booking history",
        path: "bookings/getBookingHistory",
        type: "query",
        input: { bookingUid: booking.uid },
      },
      {
        name: "confirm booking",
        path: "bookings/confirm",
        type: "mutation",
        input: { bookingId: booking.id, confirmed: true },
      },
      {
        name: "reject booking",
        path: "bookings/confirm",
        type: "mutation",
        input: { bookingId: booking.id, confirmed: false, reason: "no" },
      },
      {
        name: "request reschedule",
        path: "bookings/requestReschedule",
        type: "mutation",
        input: { bookingUid: booking.uid, rescheduleReason: "no" },
      },
      {
        name: "add guests to booking",
        path: "bookings/addGuests",
        type: "mutation",
        input: { bookingId: booking.id, guests: [{ email: "intruder@example.com" }] },
      },
      {
        name: "change booking location",
        path: "bookings/editLocation",
        type: "mutation",
        input: { bookingId: booking.id, newLocation: "somewhere else", credentialId: null },
      },
      {
        name: "charge card of booking",
        path: "payments/chargeCard",
        type: "mutation",
        input: { bookingId: booking.id },
      },

      // Webhooks
      {
        name: "read webhook",
        path: "webhook/get",
        type: "query",
        input: { webhookId: webhook.id },
        emptyAnswerAllowed: true,
      },
      {
        name: "edit webhook",
        path: "webhook/edit",
        type: "mutation",
        input: { id: webhook.id, subscriberUrl: "https://attacker.example.net/hook", active: false },
      },
      { name: "delete webhook", path: "webhook/delete", type: "mutation", input: { id: webhook.id } },

      // API keys
      {
        name: "edit API key",
        path: "apiKeys/edit",
        type: "mutation",
        input: { id: apiKey.id, note: "taken over" },
      },
      { name: "delete API key", path: "apiKeys/delete", type: "mutation", input: { id: apiKey.id } },

      // Credentials of connected apps
      {
        name: "delete app credential",
        path: "credentials/delete",
        type: "mutation",
        input: { id: credential.id },
      },
      {
        name: "update app credential",
        path: "apps/updateAppCredentials",
        type: "mutation",
        input: { credentialId: credential.id, key: { note: "taken over" } },
      },

      // Out of office
      {
        name: "delete out-of-office entry",
        path: "ooo/outOfOfficeEntryDelete",
        type: "mutation",
        input: { outOfOfficeUid: outOfOffice.uuid },
      },
      {
        name: "delete out-of-office entry naming the victim",
        path: "ooo/outOfOfficeEntryDelete",
        type: "mutation",
        input: { outOfOfficeUid: outOfOffice.uuid, userId: victim.id },
      },
    ];

    await attacker.apiLogin();

    // All calls are made before anything is asserted, so one run shows every procedure that misbehaves.
    const problems: string[] = [];
    for (const call of calls) {
      const response = await trpc(page.request, call);
      const body = await response.text();

      if (body.includes(MARKER)) {
        problems.push(`${call.name}: the response contains the victim's data`);
      }
      if (call.emptyAnswerAllowed && response.status() === 200) continue;
      if (!REFUSED.includes(response.status())) {
        problems.push(
          `${call.name}: expected a refusal, got HTTP ${response.status()} ${body.slice(0, 200)}`
        );
      }
    }
    // --- The victim's data is unchanged --------------------------------------------------------
    await test.step("the victim's data is unchanged", async () => {
      expect(await prisma.eventType.findUnique({ where: { id: eventType.id } })).toEqual(before.eventType);
      expect(await prisma.schedule.findUnique({ where: { id: schedule.id } })).toEqual(before.schedule);
      expect(
        await prisma.booking.findUnique({ where: { id: booking.id }, include: { attendees: true } })
      ).toEqual(before.booking);
      expect(await prisma.webhook.findUnique({ where: { id: webhook.id } })).toEqual(before.webhook);
      expect(await prisma.apiKey.findUnique({ where: { id: apiKey.id } })).toEqual(before.apiKey);
      expect(await prisma.credential.findUnique({ where: { id: credential.id } })).toEqual(before.credential);
      expect(await prisma.outOfOfficeEntry.findUnique({ where: { id: outOfOffice.id } })).toEqual(
        before.outOfOffice
      );
    });

    await test.step("nothing of the victim's was copied to the attacker", async () => {
      expect(await prisma.eventType.count({ where: { userId: attacker.id } })).toBe(
        before.eventTypeCountOfAttacker
      );
      expect(await prisma.schedule.count({ where: { userId: attacker.id } })).toBe(
        before.scheduleCountOfAttacker
      );
    });

    // Checked last, so a wrong status code does not hide whether the data stayed intact.
    expect(problems).toEqual([]);
  });

  test("the same procedures refuse a visitor who is not signed in", async ({ page, users }) => {
    const victim = await users.create();
    const eventTypeId = victim.eventTypes[0].id;

    const calls: Call[] = [
      { name: "read event type", path: "eventTypes/get", type: "query", input: { id: eventTypeId } },
      {
        name: "update event type",
        path: "eventTypesHeavy/update",
        type: "mutation",
        input: { id: eventTypeId, title: "taken over" },
      },
      { name: "delete event type", path: "eventTypes/delete", type: "mutation", input: { id: eventTypeId } },
      {
        name: "list bookings",
        path: "bookings/get",
        type: "query",
        input: { filters: {}, limit: 10, offset: 0 },
      },
      { name: "list webhooks", path: "webhook/list", type: "query", input: {} },
      { name: "list API keys", path: "apiKeys/list", type: "query", input: {} },
      { name: "read own profile", path: "me/get", type: "query", input: {} },
    ];

    for (const call of calls) {
      await test.step(call.name, async () => {
        const response = await trpc(page.request, call);
        expect(response.status(), `${call.name}: ${(await response.text()).slice(0, 200)}`).toBe(401);
      });
    }

    const title = (await prisma.eventType.findUniqueOrThrow({ where: { id: eventTypeId } })).title;
    expect(title).not.toBe("taken over");
  });

  test("the administration procedures refuse an ordinary signed-in user", async ({ page, users }) => {
    const victim = await users.create();
    const attacker = await users.create();
    const newUserEmail = `created-by-attacker-${uuidv4().slice(0, 8)}@example.com`;
    const watchlistValue = `blocked-by-attacker-${uuidv4().slice(0, 8)}@example.com`;

    const select = {
      locked: true,
      role: true,
      email: true,
      name: true,
      twoFactorEnabled: true,
      smsLockState: true,
    } as const;
    const before = {
      victim: await prisma.user.findUniqueOrThrow({ where: { id: victim.id }, select }),
      attacker: await prisma.user.findUniqueOrThrow({ where: { id: attacker.id }, select }),
      passwordOfVictim: await prisma.userPassword.findUnique({ where: { userId: victim.id } }),
      resetRequests: await prisma.resetPasswordRequest.count({ where: { email: victim.email } }),
      dailyVideo: await prisma.app.findUnique({ where: { slug: "daily-video" } }),
    };

    const calls: Call[] = [
      // Users
      { name: "list all users", path: "users/list", type: "query", input: {} },
      { name: "read another user", path: "users/get", type: "query", input: { userId: victim.id } },
      {
        name: "create a user",
        path: "users/add",
        type: "mutation",
        input: { name: "Created", email: newUserEmail, username: `created-${uuidv4().slice(0, 8)}` },
      },
      {
        name: "make oneself an administrator",
        path: "users/update",
        type: "mutation",
        input: { userId: attacker.id, role: "ADMIN" },
      },
      {
        name: "rename another user",
        path: "users/update",
        type: "mutation",
        input: { userId: victim.id, name: "taken over" },
      },
      { name: "delete another user", path: "users/delete", type: "mutation", input: { userId: victim.id } },

      // Account administration
      {
        name: "list members",
        path: "admin/listPaginated",
        type: "query",
        input: { limit: 10, searchTerm: victim.email },
      },
      {
        name: "lock another account",
        path: "admin/lockUserAccount",
        type: "mutation",
        input: { userId: victim.id, locked: true },
      },
      {
        name: "remove another user's two-factor",
        path: "admin/removeTwoFactor",
        type: "mutation",
        input: { userId: victim.id },
      },
      {
        name: "send a password reset for another user",
        path: "admin/sendPasswordReset",
        type: "mutation",
        input: { userId: victim.id },
      },
      {
        name: "lock SMS sending of another user",
        path: "admin/setSMSLockState",
        type: "mutation",
        input: { userId: victim.id, lock: true },
      },
      {
        name: "switch a feature flag",
        path: "admin/toggleFeatureFlag",
        type: "mutation",
        input: { slug: "emails", enabled: true },
      },

      // Blocklist
      { name: "read the blocklist", path: "admin/watchlist.list", type: "query", input: { limit: 10 } },
      {
        name: "add a blocklist entry",
        path: "admin/watchlist.create",
        type: "mutation",
        input: { type: "EMAIL", value: watchlistValue },
      },

      // Apps and deployment
      { name: "list installed apps", path: "apps/listLocal", type: "query", input: { category: "video" } },
      {
        name: "switch off an app",
        path: "apps/toggle",
        type: "mutation",
        input: { slug: "daily-video", enabled: false },
      },
      {
        name: "overwrite the keys of an app",
        path: "apps/saveKeys",
        type: "mutation",
        input: { slug: "daily-video", dirName: "dailyvideo", type: "daily_video", keys: { api_key: "x" } },
      },
      {
        name: "change the deployment setup",
        path: "deploymentSetup/update",
        type: "mutation",
        input: { licenseKey: "taken-over" },
      },

      // OAuth clients
      { name: "list OAuth clients", path: "oAuth/listClients", type: "query", input: {} },
      {
        name: "create an approved OAuth client",
        path: "oAuth/createClient",
        type: "mutation",
        input: { name: "Attacker", purpose: "none", redirectUri: "https://attacker.example.net/cb" },
      },
    ];

    await attacker.apiLogin();

    const problems: string[] = [];
    for (const call of calls) {
      const response = await trpc(page.request, call);
      const body = await response.text();
      if (body.includes(victim.email)) problems.push(`${call.name}: the response contains the victim's e-mail`);
      // 401 and 403 only. A 404 or 400 would mean the request got past the administrator check.
      if (![401, 403].includes(response.status())) {
        problems.push(`${call.name}: expected 401 or 403, got HTTP ${response.status()} ${body.slice(0, 200)}`);
      }
    }

    await test.step("nothing changed", async () => {
      expect(await prisma.user.findUnique({ where: { id: victim.id }, select })).toEqual(before.victim);
      expect(await prisma.user.findUnique({ where: { id: attacker.id }, select })).toEqual(before.attacker);
      expect(await prisma.userPassword.findUnique({ where: { userId: victim.id } })).toEqual(
        before.passwordOfVictim
      );
      expect(await prisma.resetPasswordRequest.count({ where: { email: victim.email } })).toBe(
        before.resetRequests
      );
      expect(await prisma.user.count({ where: { email: newUserEmail } })).toBe(0);
      expect(await prisma.watchlist.count({ where: { value: watchlistValue } })).toBe(0);
      expect(await prisma.app.findUnique({ where: { slug: "daily-video" } })).toEqual(before.dailyVideo);
      expect(await prisma.oAuthClient.count({ where: { name: "Attacker" } })).toBe(0);
    });

    expect(problems).toEqual([]);
  });
});
