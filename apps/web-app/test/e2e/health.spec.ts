import { test, expect } from "@playwright/test";

// E2E smoke: the health endpoint responds through the real running app. This is
// the one journey the foundation runs end to end; it needs no browser (API
// request only), so it is fast and stable. UI journeys arrive with the first
// screen. Mirrors features/health/health.feature at the whole-system layer.
test("@audience:internal health endpoint reports ok through the running app", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: "ok", down: [] });
});
