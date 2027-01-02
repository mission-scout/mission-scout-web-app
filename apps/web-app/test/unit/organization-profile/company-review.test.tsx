import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { CompanyReview } from "@/components/company-review";
import type { ReviewView } from "@/lib/organization-profile/review-view";

// Component-level coverage of the review screen (UC79; repo ADR-0040), the client island of
// the "What I found" screen cloned from Figma frame 186:119. The rendered page gates on
// membership in the server component, so it cannot be driven through Playwright without a
// seeded session; this is the lowest layer that proves the screen's accessibility wiring and
// its confirm interaction. axe runs with the jsdom-incompatible rules disabled (the authed
// in-browser run is deferred to a test-auth seam), which still catches the failure this
// screen must avoid — a confirm control with no accessible name.

function fetchReturning(body: unknown): typeof fetch {
  return vi.fn().mockResolvedValue({ json: async () => body }) as unknown as typeof fetch;
}

const originalFetch = globalThis.fetch;

function view(overrides: Partial<ReviewView> = {}): ReviewView {
  return {
    foundations: [
      {
        factId: "f1",
        label: "Name",
        value: "Tech Fleet Professional Association",
        source: "techfleet.org",
        state: "found",
      },
      { factId: null, label: "Location", value: null, source: null, state: "missing" },
      {
        factId: "f2",
        label: "Mission Statement",
        value: "To build empowered teams.",
        source: "techfleet.org",
        state: "confirmed",
      },
    ],
    alsoNoticed: [
      {
        factId: "p1",
        label: "Programs and services offered",
        value: "Three leadership programs.",
        source: "techfleet.org",
        state: "found",
      },
    ],
    missingLabels: ["Location"],
    foundCount: 3,
    missingCount: 1,
    ...overrides,
  };
}

beforeEach(() => {
  globalThis.fetch = fetchReturning({ ok: true, status: "confirmed" });
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("CompanyReview", () => {
  it("has no axe-detectable violations (rules jsdom can evaluate)", async () => {
    const { container } = render(<CompanyReview orgId="org-1" view={view()} />);
    const results = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
        region: { enabled: false },
      },
    });
    expect(results.violations).toEqual([]);
  });

  it("shows each foundation and the also-noticed fact, with the found/missing counts", () => {
    render(<CompanyReview orgId="org-1" view={view()} />);
    expect(screen.getByRole("heading", { name: /name/i })).toBeInTheDocument();
    expect(screen.getByText("Not found yet")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /programs and services offered/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/found 3 things and couldn.t find 1/i)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /still missing: location/i }),
    ).toBeInTheDocument();
  });

  it("gives each confirm control an accessible name", () => {
    render(<CompanyReview orgId="org-1" view={view()} />);
    expect(
      screen.getByRole("button", { name: /confirm name/i }),
    ).toBeInTheDocument();
    // A confirmed fact has no confirm button (review is once-only).
    expect(
      screen.queryByRole("button", { name: /confirm mission statement/i }),
    ).not.toBeInTheDocument();
  });

  it("confirming a fact posts to the review route and marks it confirmed", async () => {
    const fetchMock = fetchReturning({ ok: true, status: "confirmed" });
    globalThis.fetch = fetchMock;
    const user = userEvent.setup();
    render(<CompanyReview orgId="org-42" view={view()} />);

    await user.click(screen.getByRole("button", { name: /confirm name/i }));

    await waitFor(() =>
      expect(screen.getAllByRole("img", { name: /confirmed/i }).length).toBeGreaterThan(1),
    );
    const call = (fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call[0]).toBe("/org/org-42/company/facts/review");
    expect((call[1] as RequestInit).method).toBe("POST");
    const body = (call[1] as RequestInit).body as FormData;
    expect(body.get("factId")).toBe("f1");
    expect(body.get("decision")).toBe("confirm");
  });

  it("shows a friendly, non-leaking message when a confirm is refused", async () => {
    globalThis.fetch = fetchReturning({ error: "not-reviewable" });
    const user = userEvent.setup();
    render(<CompanyReview orgId="org-1" view={view()} />);

    await user.click(screen.getByRole("button", { name: /confirm name/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/already reviewed/i),
    );
    expect(screen.queryByText(/not-reviewable/i)).not.toBeInTheDocument();
  });

  it("Finish shows the saved confirmation", async () => {
    const user = userEvent.setup();
    render(<CompanyReview orgId="org-1" view={view()} />);
    await user.click(screen.getByRole("button", { name: /finish without these/i }));
    expect(
      screen.getByRole("heading", { name: /your organization profile is saved/i }),
    ).toBeInTheDocument();
  });

  it("the gap-filling composer action is present but disabled (deferred slice)", () => {
    render(<CompanyReview orgId="org-1" view={view()} />);
    expect(
      screen.getByRole("button", { name: /i.ll provide them/i }),
    ).toBeDisabled();
  });
});
