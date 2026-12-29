// Domain layer: pure. Summarizes the health of the app's dependencies into a
// single status. Used by the health endpoint and as the first end-to-end proof
// that the BDD harness binds scenarios to real code.

export type HealthStatus = "ok" | "degraded";

export interface DependencyCheck {
  readonly name: string;
  readonly up: boolean;
}

/**
 * "ok" only when every dependency is up; "degraded" if any is down.
 * An empty set of checks is "ok" (nothing is known to be down).
 */
export function summarizeHealth(checks: readonly DependencyCheck[]): HealthStatus {
  return checks.every((c) => c.up) ? "ok" : "degraded";
}

/** Names of the dependencies currently reporting down. */
export function downDependencies(
  checks: readonly DependencyCheck[],
): readonly string[] {
  return checks.filter((c) => !c.up).map((c) => c.name);
}
