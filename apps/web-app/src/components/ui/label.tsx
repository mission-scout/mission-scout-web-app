import type { ComponentProps } from "react";
import { cn } from "cn";

// Field label. A native <label> — pair it with the control via htmlFor/id so a click
// focuses the control and screen readers announce the name (WCAG 1.3.1 / 3.3.2).
function Label({ className, ...props }: ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn(
        "text-sm font-medium text-foreground select-none",
        className,
      )}
      {...props}
    />
  );
}

export { Label };
