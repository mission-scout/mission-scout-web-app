import type { ComponentProps } from "react";
import { cn } from "cn";

// Text input, styled to the "NEW Tech Fleet" field design (repo ADR-0021 screen).
// A plain native <input> so it posts in a standard form with no client JS and is
// accessible and cross-browser by construction; `aria-invalid` drives the error ring.
function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "block h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground transition-colors",
        "placeholder:text-muted-foreground",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
