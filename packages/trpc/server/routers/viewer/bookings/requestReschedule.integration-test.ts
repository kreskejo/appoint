import { randomUUID } from "node:crypto";
import AttendeeEmail from "@calcom/emails/templates/attendee-was-requested-to-reschedule-email";
import OrganizerEmail from "@calcom/emails/templates/organizer-requested-to-reschedule-email";
import { Task } from "@calcom/features/tasker/repository";
import { TaskProcessor } from "@calcom/features/tasker/task-processor";
import { prisma } from "@calcom/prisma";
import { expect, it, vi } from "vitest";
import { requestRescheduleHandler } from "./requestReschedule.handler";

const deleteEvent = vi.hoisted(() => vi.fn());
vi.mock("@calcom/app-store/_utils/getCalendar", () => ({ getCalendar: () => ({ deleteEvent }) }));

it.each(["cron", "manual"])("retries only pending reschedule deliveries via %s", async (retry) => {
  const uid = randomUUID();
  const user = await prisma.user.create({ data: { email: `${uid}@example.test`, username: uid } });
  const cohost = await prisma.user.create({ data: { email: `host-${uid}@example.test` } });
  const team = await prisma.team.create({ data: { name: uid } });
  const eventType = await prisma.eventType.create({
    data: {
      title: "Visit",
      slug: uid,
      length: 30,
      teamId: team.id,
      schedulingType: "COLLECTIVE",
      userId: user.id,
      users: { connect: { id: user.id } },
      hosts: { create: { userId: cohost.id } },
    },
  });
  const where = { referenceUid_type: { referenceUid: uid, type: "requestReschedule" } };
  try {
    const credential = await prisma.credential.create({
      data: { userId: user.id, type: "google_calendar", key: {} },
    });
    await prisma.booking.create({
      data: {
        uid,
        userId: user.id,
        eventTypeId: eventType.id,
        title: "Visit",
        status: "ACCEPTED",
        startTime: new Date("2028-01-04T10:00:00Z"),
        endTime: new Date("2028-01-04T10:30:00Z"),
        references: { create: { type: credential.type, credentialId: credential.id, uid: "external-event" } },
        attendees: {
          create: [
            { name: "Guest", email: "guest@example.test", timeZone: "UTC" },
            { name: "Co-host", email: cohost.email, timeZone: "UTC" },
          ],
        },
      },
    });
    const host = vi.spyOn(OrganizerEmail.prototype, "sendEmail").mockResolvedValue(undefined);
    const guest = vi
      .spyOn(AttendeeEmail.prototype, "sendEmail")
      .mockRejectedValueOnce(new Error("SMTP unavailable"))
      .mockResolvedValue(undefined);
    deleteEvent.mockRejectedValueOnce(new Error("Calendar unavailable")).mockResolvedValue(undefined);
    const request = { ctx: { user }, input: { bookingUid: uid }, source: "WEBAPP" };
    await expect(requestRescheduleHandler(request)).rejects.toThrow("reschedule_request_delivery_pending");
    expect(await prisma.booking.findUniqueOrThrow({ where: { uid } })).toMatchObject({
      status: "CANCELLED",
      rescheduled: true,
    });
    const task = await prisma.task.findUniqueOrThrow({ where });
    expect(task.succeededAt).toBeNull();
    expect(task.lastError).toMatch(/reference-\d+.*attendee-email/);
    expect(JSON.parse(task.payload).completed).toEqual(
      expect.arrayContaining(["organizer-email", `team-host-email-${cohost.id}`])
    );
    expect(host).toHaveBeenCalledTimes(2);
    if (retry === "manual") {
      await prisma.task.update({ where, data: { maxAttempts: 1 } });
      await requestRescheduleHandler(request);
    } else {
      await prisma.task.update({ where, data: { scheduledAt: new Date(0) } });
      vi.spyOn(Task, "getNextBatch").mockResolvedValue([task]);
      const log = vi.spyOn(console, "info");
      const queue = new TaskProcessor();
      guest.mockRejectedValueOnce(new Error("SMTP still unavailable"));
      await queue.processQueue();
      expect(log).toHaveBeenCalledWith("Task result", { id: task.id, type: task.type, outcome: "retry" });
      expect((await prisma.task.findUniqueOrThrow({ where })).succeededAt).toBeNull();
      await queue.processQueue();
      expect(log).toHaveBeenCalledWith("Task result", { id: task.id, type: task.type, outcome: "busy" });
      await prisma.task.update({ where, data: { scheduledAt: new Date(0) } });
      await Promise.all([queue.processQueue(), queue.processQueue()]);
      expect(log).toHaveBeenCalledWith("Task result", { id: task.id, type: task.type, outcome: "done" });
    }
    expect((await prisma.task.findUniqueOrThrow({ where })).succeededAt).toBeInstanceOf(Date);
    await requestRescheduleHandler(request);
    expect(host).toHaveBeenCalledTimes(2);
    expect(guest).toHaveBeenCalledTimes(retry === "cron" ? 3 : 2);
    expect(deleteEvent).toHaveBeenCalledTimes(2);
  } finally {
    deleteEvent.mockReset();
    vi.restoreAllMocks();
    await prisma.task.deleteMany({ where: { referenceUid: uid } });
    await prisma.booking.deleteMany({ where: { uid } });
    await prisma.eventType.delete({ where: { id: eventType.id } });
    await prisma.team.delete({ where: { id: team.id } });
    await prisma.user.deleteMany({ where: { id: { in: [user.id, cohost.id] } } });
  }
});
