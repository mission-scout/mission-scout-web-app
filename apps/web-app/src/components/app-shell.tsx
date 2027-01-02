import type { ReactNode } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Activity,
  Sparkles,
  Database,
  Search,
  Send,
  Building2,
  Workflow,
  Users,
  Settings,
  ChevronDown,
} from "lucide-react";
import { cn } from "cn";

// The authenticated app shell cloned from the Figma frame (556:337): a top nav with
// the brand + account control, a left sidebar grouped into Home / Lead Management /
// Settings, and a footer. Built with the established design system (Hanken display +
// Lexend body, navy primary) and the design library's lucide icon set.
//
// Scope note (repo ADR-0022): the sidebar links point at screens that do not exist
// yet, so they are non-navigating placeholders (aria-disabled), except the active
// "Company" item for this create-org / company area. The sidebar is hidden below lg
// and the content goes full width; a mobile nav drawer and wiring the real signed-in
// user into the account control are tracked follow-ups. Nothing here collects input or
// makes a decision — it is layout.

interface NavItem {
  readonly label: string;
  readonly icon: typeof LayoutDashboard;
  readonly active?: boolean;
}

const SECTIONS: ReadonlyArray<{ heading: string; items: readonly NavItem[] }> = [
  { heading: "Home", items: [{ label: "Dashboard", icon: LayoutDashboard }] },
  {
    heading: "Lead Management",
    items: [
      { label: "Activity Feed", icon: Activity },
      { label: "Assistant", icon: Sparkles },
      { label: "Data", icon: Database },
      { label: "Discovery", icon: Search },
      { label: "Outreach", icon: Send },
    ],
  },
  {
    heading: "Settings",
    items: [
      { label: "Company", icon: Building2, active: true },
      { label: "Business Rules", icon: Workflow },
      { label: "Users", icon: Users },
      { label: "Account", icon: Settings },
    ],
  },
];

function BrandMark({ className }: { className?: string }) {
  // The Mission Scout mark (custom brand asset, exported from Figma). Decorative: the
  // adjacent "Mission Scout" wordmark is the accessible name.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/mission-scout-mark.svg"
      alt=""
      width={50}
      height={50}
      className={cn("shrink-0", className)}
    />
  );
}

function SidebarNav() {
  return (
    <nav aria-label="Primary" className="flex flex-col gap-8">
      {SECTIONS.map((section) => (
        <div key={section.heading} className="flex flex-col gap-0.5">
          <p className="px-2.5 pt-1 pb-1.5 text-sm font-semibold tracking-wide text-foreground">
            {section.heading}
          </p>
          {section.items.map((item) => {
            const Icon = item.icon;
            const content = (
              <>
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span>{item.label}</span>
              </>
            );
            // Active item: a soft grey highlight (#eff2f5) with the label and icon
            // in the foreground ink (the Company frame 176:61 active state); others
            // are quiet until hover.
            const classes = cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm",
              item.active
                ? "bg-[#eff2f5] font-medium text-foreground"
                : "text-foreground/80 hover:bg-muted hover:text-foreground",
            );
            return item.active ? (
              <span
                key={item.label}
                aria-current="page"
                className={classes}
              >
                {content}
              </span>
            ) : (
              <span
                key={item.label}
                aria-disabled="true"
                title="Coming soon"
                className={cn(classes, "cursor-not-allowed opacity-70")}
              >
                {content}
              </span>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      {/* Top nav */}
      <header className="flex h-[3.75rem] items-center justify-between border-b border-border px-6">
        <Link href="/" className="flex items-center gap-3 rounded-md">
          <BrandMark className="size-9" />
          <span className="font-heading text-xl font-semibold text-foreground">
            Mission Scout
          </span>
        </Link>
        <div className="flex items-center gap-2 rounded-md px-1.5 py-1">
          <span
            aria-hidden="true"
            className="flex size-7 items-center justify-center rounded-full bg-foreground text-xs font-bold text-background"
          >
            MS
          </span>
          <span className="hidden text-sm font-semibold text-foreground sm:inline">
            Your account
          </span>
          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
        </div>
      </header>

      {/* Body: sidebar + main */}
      <div className="flex flex-1">
        <aside className="hidden w-[16.25rem] shrink-0 border-r border-border px-3 py-4 lg:block">
          <SidebarNav />
        </aside>
        <main className="flex-1 bg-muted/30 px-5 py-7 sm:px-8">{children}</main>
      </div>

      {/* Footer */}
      <footer className="flex flex-col gap-3 bg-[#1f2328] px-6 py-6 text-[#c9cdd2] sm:flex-row sm:items-center sm:justify-between sm:px-20">
        <div className="flex items-center gap-2.5">
          <span className="font-heading text-[0.95rem] font-bold text-white">
            Mission Scout
          </span>
          <span className="text-sm font-light">Copyright 2027</span>
        </div>
        <div className="flex gap-6 text-sm">
          <span>Product</span>
          <span>Policies</span>
          <span>Support</span>
        </div>
      </footer>
    </div>
  );
}
