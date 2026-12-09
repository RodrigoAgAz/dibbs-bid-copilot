"use client";

import { Switch } from "@/components/ui/misc";
import { useShowMaths } from "@/lib/hooks";

/** On a line page only: the simple view by default; the switch reveals the model's working for that line. */
export function MathsSwitch() {
  const [on, set] = useShowMaths();
  return (
    <label
      className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground"
      title="Show the maths: the model's working behind every number on this line"
      data-testid="maths-switch"
    >
      <Switch checked={on} onCheckedChange={set} aria-label="Show the maths" />
      Show the maths
    </label>
  );
}
