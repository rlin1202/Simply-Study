import { createTask, setTaskStatus } from "@/db/queries/tasks";
import { TASK_STATUSES } from "@/db/schema";

export async function POST(request: Request) {
  const { userId, title, position } = await request.json();
  if (typeof title !== "string" || title.trim() === "") {
    return Response.json({ error: "Title is required" }, { status: 400 });
  }
  const task = await createTask(userId, title.trim(), position);
  return Response.json(task, { status: 201 });
}

export async function PATCH(request: Request) {
  const { taskId, status } = await request.json();
  if (!TASK_STATUSES.includes(status)) {
    return Response.json({ error: "Unknown status" }, { status: 400 });
  }
  const task = await setTaskStatus(taskId, status);
  if (!task) return Response.json({ error: "Task not found" }, { status: 404 });
  return Response.json(task);
}
