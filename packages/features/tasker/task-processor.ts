import { Task } from "./repository";
import tasksMap, { tasksConfig } from "./tasks";

/**
 * TaskProcessor handles the processing of tasks from the queue.
 * This is separated from task creation to avoid importing all task handlers
 * when only creating tasks, which eliminates compilation overhead.
 */
export class TaskProcessor {
  async processQueue(): Promise<void> {
    const tasks = await Task.getNextBatch();
    // Task rows are not logged: their payloads hold webhook signing secrets and booking data
    console.info(
      `Processing ${tasks.length} tasks`,
      tasks.map((task) => ({ id: task.id, type: task.type }))
    );

    const tasksPromises = tasks.map(async (task) => {
      console.info(
        `Processing task ${task.id} (${task.type}), attempt:${task.attempts} maxAttempts:${task.maxAttempts} lastFailedAttempt:${task.lastFailedAttemptAt}`
      );
      const taskHandlerGetter = tasksMap[task.type as keyof typeof tasksMap];
      if (!taskHandlerGetter) throw new Error(`Task handler not found for type ${task.type}`);
      const taskConfig = tasksConfig[task.type as keyof typeof tasksConfig];
      const taskHandler = await taskHandlerGetter();
      // Reschedule requests share a lease and delivery checkpoints with the inline HTTP attempt.
      if (task.type === "requestReschedule") return taskHandler(task.payload, task.id);
      return taskHandler(task.payload, task.id)
        .then(async () => {
          await Task.succeed(task.id);
          return "done";
        })
        .catch(async (error) => {
          console.info(`Retrying task ${task.id}: ${error}`);
          const updated = await Task.retry({
            taskId: task.id,
            lastError: error instanceof Error ? error.message : "Unknown error",
            minRetryIntervalMins:
              taskConfig && "minRetryIntervalMins" in taskConfig ? taskConfig.minRetryIntervalMins : null,
          });
          return updated.attempts < updated.maxAttempts ? "retry" : "failed";
        });
    });
    const settled = await Promise.allSettled(tasksPromises);
    for (const [index, result] of settled.entries()) {
      const { id, type } = tasks[index];
      if (result.status === "rejected") {
        console.error("Task processing failed", { id, type });
      } else {
        console.info("Task result", { id, type, outcome: result.value });
      }
    }
  }
}
