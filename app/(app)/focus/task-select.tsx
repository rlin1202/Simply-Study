import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { FocusTaskOption } from "@/db/queries/focus";

/** Radix does not allow an empty value. */
const NO_TASK = "none";

export function TaskSelect({
  id,
  taskId,
  options,
  onChange,
}: {
  id: string;
  taskId: string | null;
  options: FocusTaskOption[];
  onChange: (taskId: string | null) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Linked task</Label>
      <Select
        value={taskId ?? NO_TASK}
        onValueChange={(value) => onChange(value === NO_TASK ? null : value)}
      >
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_TASK}>No task</SelectItem>
          {options.map((task) => (
            <SelectItem key={task.id} value={task.id}>
              {task.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
