import { randomUUID } from "node:crypto";
import { prisma } from "@calcom/prisma";
import { expect, it } from "vitest";
import { ScheduleService } from "./ScheduleService";

it("patches scalar fields, weekly hours and overrides independently", async () => {
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.test` } });
  try {
    const schedule = await prisma.schedule.create({ data: { userId: user.id, name: "Summer" } });
    const service = new ScheduleService(prisma);
    const patch = (fields: Omit<Parameters<typeof service.update>[0]["input"], "scheduleId">) =>
      service.update({ user, input: { ...fields, scheduleId: schedule.id } });
    const hours = { start: new Date("2027-05-01T08:00:00Z"), end: new Date("2027-05-01T16:00:00Z") };
    await patch({ schedule: [[hours]], dateOverrides: [hours] });
    const renamed = await patch({ name: "Winter" });
    expect(renamed.schedule.availability).toHaveLength(2);
    const zoned = await patch({ timeZone: "Europe/Berlin", isDefault: true });
    expect(zoned.timeZone).toBe("Europe/Berlin");
    expect(zoned.isDefault).toBe(true);
    expect(zoned.schedule.availability).toHaveLength(2);
    expect((await patch({ dateOverrides: [hours] })).schedule.availability).toHaveLength(2);
    expect((await patch({ schedule: [] })).schedule.availability).toMatchObject([
      { date: new Date("2027-05-01T00:00:00Z") },
    ]);
    await patch({ schedule: [[hours]] });
    expect((await patch({ dateOverrides: [] })).schedule.availability).toMatchObject([{ date: null }]);
    const competingHours = { ...hours, start: new Date("2027-05-01T09:00:00Z") };
    await Promise.all([patch({ schedule: [[hours]] }), patch({ schedule: [[competingHours]] })]);
    expect(await prisma.availability.count({ where: { scheduleId: schedule.id } })).toBe(1);
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
  }
});
