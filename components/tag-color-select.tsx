import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TAG_COLORS, type TagColor } from "@/lib/tasks/tag-colors";

const COLOR_LABELS: Record<TagColor, string> = {
  neutral: "Gray",
  info: "Blue",
  success: "Green",
  warning: "Yellow",
  danger: "Red",
};

/** Give it a visible label through `id`. */
export function TagColorSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: TagColor;
  onChange: (color: TagColor) => void;
}) {
  return (
    <Select value={value} onValueChange={(color) => onChange(color as TagColor)}>
      <SelectTrigger id={id}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {TAG_COLORS.map((color) => (
          <SelectItem key={color} value={color}>
            {COLOR_LABELS[color]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
