import type { ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "cn";

// A dropdown selector styled to the design's combobox resting state (trigger + a
// chevron). It is a native <select>: fully accessible and cross-browser by
// construction (built-in keyboard type-ahead and the platform option list), it posts
// its value in a standard form with no client JS, and it keeps the page a server
// component. A searchable-combobox upgrade can layer on later as progressive
// enhancement without changing the form contract (repo ADR-0022). The native arrow is
// removed (appearance-none) and replaced with the design's chevron.
function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <div className="relative w-full">
      <select
        data-slot="select"
        className={cn(
          // -webkit-appearance:none is set globally for select[data-slot=select] so
          // WebKit honors the CSS box; min-h + vertical padding (not a fixed height)
          // keep the target ≥ 24px tall in every engine (WCAG 2.2 target-size).
          "block min-h-9 w-full appearance-none rounded-md border border-input bg-background py-2 pl-3 pr-9 text-sm text-foreground transition-colors",
          "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
          "disabled:cursor-not-allowed disabled:opacity-50",
          // an unchosen placeholder option is shown in the muted color
          "[&:has(option[value='']:checked)]:text-muted-foreground",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}

export { Select };
