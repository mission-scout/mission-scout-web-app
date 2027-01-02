import { NextResponse, connection } from "next/server";
import { summarizeHealth, downDependencies, type DependencyCheck } from "@/domain/health";

// Operational health endpoint (SRE readiness). The route (presentation layer)
// translates input/output only; the decision of what "healthy" means lives in
// the domain (summarizeHealth). No downstream dependencies are wired yet, so the
// check list is empty and the status is "ok". As the DB, Redis, and model
// gateway are added, their probes get pushed into this list.
//
// connection() opts the route out of prerendering so health reflects live state
// on every request (Next 16 cacheComponents idiom, not the legacy `dynamic`).
export async function GET() {
  await connection();
  const checks: DependencyCheck[] = [];
  const status = summarizeHealth(checks);
  const body = { status, down: downDependencies(checks) };
  return NextResponse.json(body, { status: status === "ok" ? 200 : 503 });
}
