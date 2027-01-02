import { ok, err, type Result } from "@/domain/result";
import type {
  ProfileFactsGateway,
  ProfileFactsGatewayError,
  ReviewFactError,
  ReviewedFactStatus,
  StoredFact,
} from "@/application/organization-profile/gateway";
import type {
  Confidence,
  FactStatus,
  ProposedFact,
} from "@/domain/organization-profile/profile-fact";
import type { SupabaseClient } from "@supabase/supabase-js";

// Infrastructure: the Supabase adapter implementing the ProfileFactsGateway port
// (repo ADR-0037). Thin I/O over the organization_profile_facts table; the request's
// session cookies bind the call, so every insert and select runs as the signed-in user
// and the table's member-scoped RLS applies — a member can only read or propose facts
// for an organization they belong to. Never throws; every failure is a Result value.
// Covered by integration tests against a real Postgres, not unit coverage
// (docs/adr/0003).

// 28000 is raised when auth.uid() is null; 42501 is "new row violates row-level security
// policy" / insufficient privilege (the caller is not a member of the organization).
// Anything else fails closed.
function mapError(code: string | undefined): ProfileFactsGatewayError {
  if (code === "28000") return "not-authenticated";
  if (code === "42501") return "not-authorized";
  return "failed";
}

interface FactRow {
  readonly id: string;
  readonly org_id: string;
  readonly facet_key: string;
  readonly value: string;
  readonly source: string;
  readonly confidence: string;
  readonly status: string;
  readonly created_at: string;
}

const COLUMNS = "id, org_id, facet_key, value, source, confidence, status, created_at";

function toStoredFact(value: unknown): StoredFact | null {
  const row = value as Partial<FactRow> | null | undefined;
  if (
    !row ||
    typeof row.id !== "string" ||
    typeof row.org_id !== "string" ||
    typeof row.facet_key !== "string" ||
    typeof row.value !== "string" ||
    typeof row.source !== "string" ||
    typeof row.confidence !== "string" ||
    typeof row.status !== "string" ||
    typeof row.created_at !== "string"
  ) {
    return null;
  }
  return {
    id: row.id,
    orgId: row.org_id,
    facetKey: row.facet_key,
    value: row.value,
    source: row.source,
    confidence: row.confidence as Confidence,
    status: row.status as FactStatus,
    createdAt: row.created_at,
  };
}

export class SupabaseProfileFactsGateway implements ProfileFactsGateway {
  constructor(private readonly client: SupabaseClient) {}

  async proposeFacts(
    orgId: string,
    facts: readonly ProposedFact[],
  ): Promise<Result<readonly StoredFact[], ProfileFactsGatewayError>> {
    // An empty batch stores nothing; short-circuit so an empty insert is never sent.
    if (facts.length === 0) return ok([]);
    const rows = facts.map((fact) => ({
      org_id: orgId,
      facet_key: fact.facetKey,
      value: fact.value,
      source: fact.source,
      confidence: fact.confidence,
      // status defaults to 'draft' in the database; never set to confirmed here.
    }));
    const { data, error } = await this.client
      .from("organization_profile_facts")
      .insert(rows)
      .select(COLUMNS);
    if (error) return err(mapError(error.code));
    const stored: StoredFact[] = [];
    for (const row of Array.isArray(data) ? data : []) {
      const fact = toStoredFact(row);
      if (fact === null) return err("failed");
      stored.push(fact);
    }
    return ok(stored);
  }

  async listFacts(
    orgId: string,
  ): Promise<Result<readonly StoredFact[], ProfileFactsGatewayError>> {
    const { data, error } = await this.client
      .from("organization_profile_facts")
      .select(COLUMNS)
      .eq("org_id", orgId)
      .order("created_at", { ascending: false });
    if (error) return err(mapError(error.code));
    const facts: StoredFact[] = [];
    for (const row of Array.isArray(data) ? data : []) {
      const fact = toStoredFact(row);
      if (fact === null) return err("failed");
      facts.push(fact);
    }
    return ok(facts);
  }

  async reviewFact(
    orgId: string,
    factId: string,
    status: ReviewedFactStatus,
  ): Promise<Result<StoredFact, ReviewFactError>> {
    // Atomic, once-only: update only a DRAFT row of this org with this id. A fact already
    // reviewed (status no longer 'draft'), not owned by the caller's org (RLS hides it),
    // or absent matches no row, so data is null and the review is "not-reviewable" — no
    // fact is changed. The database trigger holds the fact's content constant and stamps
    // who reviewed it and when (repo ADR-0040); this adapter sends only the new status.
    const { data, error } = await this.client
      .from("organization_profile_facts")
      .update({ status })
      .eq("id", factId)
      .eq("org_id", orgId)
      .eq("status", "draft")
      .select(COLUMNS)
      .maybeSingle();
    if (error) return err(mapError(error.code));
    const fact = toStoredFact(data);
    if (fact === null) return err("not-reviewable");
    return ok(fact);
  }
}
