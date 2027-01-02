import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { CompanyProfileCard } from "@/components/company-profile-card";

// The card navigates to the review screen on a successful build; stub the app router so
// useRouter() resolves in jsdom and the navigation target can be asserted.
const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

// Component-level coverage of the Company build card (UC78; repo ADR-0039), the client
// island of the Company screen cloned from Figma frame 176:61. This is the lowest layer
// that proves the card's accessibility wiring and its interaction behavior: the rendered
// page itself gates on membership (guard in the server component), so it cannot be driven
// through Playwright without a seeded session. The authed-page axe run in a real browser
// (which adds colour-contrast and layout rules jsdom cannot evaluate) is deferred until a
// test-auth seam exists; here axe runs over the card's DOM with those jsdom-incompatible
// rules disabled, which still catches the failure this card must avoid — a field with no
// accessible name (placeholder-only).

function fetchReturning(body: unknown): typeof fetch {
  return vi.fn().mockResolvedValue({
    json: async () => body,
  }) as unknown as typeof fetch;
}

const originalFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = fetchReturning({ ok: true });
  pushMock.mockClear();
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("CompanyProfileCard", () => {
  it("has no axe-detectable violations (rules jsdom can evaluate)", async () => {
    const { container } = render(<CompanyProfileCard orgId="org-1" />);
    const results = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
        region: { enabled: false },
      },
    });
    expect(results.violations).toEqual([]);
  });

  it("gives the website field an accessible name (not a placeholder alone)", () => {
    render(<CompanyProfileCard orgId="org-1" />);
    // getByRole('textbox', { name }) resolves the accessible name; a placeholder is not
    // an accessible name, so this fails if the sr-only label is dropped.
    expect(
      screen.getByRole("textbox", { name: /organization website/i }),
    ).toBeInTheDocument();
  });

  it("exposes both actions and the attach affordance by name", () => {
    render(<CompanyProfileCard orgId="org-1" />);
    expect(screen.getByRole("button", { name: /^go$/i })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /don.t have a website yet/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /attach a file/i }),
    ).toBeInTheDocument();
  });

  it("submits the website to the org-scoped build route and shows the acknowledgement", async () => {
    const fetchMock = fetchReturning({ ok: true });
    globalThis.fetch = fetchMock;
    const user = userEvent.setup();
    render(<CompanyProfileCard orgId="org-42" />);

    await user.type(
      screen.getByRole("textbox", { name: /organization website/i }),
      "https://example.org",
    );
    await user.click(screen.getByRole("button", { name: /^go$/i }));

    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: /we.re building your profile/i }),
      ).toBeInTheDocument(),
    );
    const call = (fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call[0]).toBe("/org/org-42/company/build");
    expect((call[1] as RequestInit).method).toBe("POST");
    // On success the member is taken to the review screen.
    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith("/org/org-42/company/review"),
    );
  });

  it("renders a friendly, non-leaking message when the build is refused", async () => {
    globalThis.fetch = fetchReturning({ error: "no-sources" });
    const user = userEvent.setup();
    render(<CompanyProfileCard orgId="org-1" />);

    await user.click(screen.getByRole("button", { name: /^go$/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        /add your website or attach at least one file/i,
      ),
    );
    // The raw failure kind never reaches the user.
    expect(screen.queryByText(/no-sources/i)).not.toBeInTheDocument();
  });

  it("reveals the deferred manual-setup note without navigating away", async () => {
    const user = userEvent.setup();
    render(<CompanyProfileCard orgId="org-1" />);

    await user.click(
      screen.getByRole("button", { name: /don.t have a website yet/i }),
    );

    expect(
      screen.getByText(/setting up without a website is coming soon/i),
    ).toBeInTheDocument();
  });
});
