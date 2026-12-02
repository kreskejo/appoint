import { prisma } from "@calcom/prisma";
import {
  deliverRescheduleRequest,
  type RescheduleRequest,
} from "../../bookings/lib/deliverRescheduleRequest";

const leaseMs = 15 * 60_000;
const retryMs = 60_000;

// The HTTP handler and the cron worker share this claim. A crashed worker's claim expires.
export async function runRescheduleRequest(taskId: string, manual = false) {
  const task = await prisma.task.findUniqueOrThrow({ where: { id: taskId } });
  if (task.succeededAt) return "done";
  if (!manual && task.attempts >= task.maxAttempts) return "failed";
  const now = new Date();
  const lease = new Date(now.getTime() + leaseMs);
  const claim = await prisma.task.updateMany({
    where: {
      id: taskId,
      succeededAt: null,
      attempts: task.attempts,
      scheduledAt: task.scheduledAt,
      OR: [{ scheduledAt: { lte: now } }, ...(manual ? [{ lastFailedAttemptAt: { not: null } }] : [])],
    },
    data: {
      scheduledAt: lease,
      lastFailedAttemptAt: null,
      ...(manual && task.attempts >= task.maxAttempts && { attempts: 0 }),
    },
  });
  if (!claim.count) return "busy";

  const owned = { id: taskId, scheduledAt: lease, succeededAt: null };
  const failed: string[] = [];
  try {
    const request: RescheduleRequest = JSON.parse(task.payload);
    await deliverRescheduleRequest(request, async (key, deliver) => {
      if (request.completed.includes(key)) return;
      // Renew before every external call and fence off workers whose claim expired.
      const nextLease = new Date(Math.max(Date.now() + leaseMs, owned.scheduledAt.getTime() + 1));
      await prisma.task.update({ where: owned, data: { scheduledAt: nextLease } });
      owned.scheduledAt = nextLease;
      try {
        await deliver();
      } catch {
        failed.push(key);
        return;
      }
      request.completed.push(key);
      await prisma.task.update({ where: owned, data: { payload: JSON.stringify(request) } });
    });
    if (failed.length) throw new Error("Delivery steps pending");
    await prisma.task.update({
      where: owned,
      data: { succeededAt: new Date(), attempts: { increment: 1 }, payload: "{}", lastError: null },
    });
    return "done";
  } catch {
    const updated = await prisma.task.update({
      where: owned,
      select: { attempts: true, maxAttempts: true },
      data: {
        lastError: failed.length
          ? `Pending: ${failed.join(", ")}`
          : "Could not complete the reschedule request",
        lastFailedAttemptAt: new Date(),
        scheduledAt: new Date(Date.now() + retryMs),
        attempts: { increment: 1 },
      },
    });
    return updated.attempts < updated.maxAttempts ? "retry" : "failed";
  }
}

export async function requestRescheduleTask(_payload: string, id?: string) {
  if (!id) throw new Error("Reschedule request task requires an ID");
  return runRescheduleRequest(id);
}
