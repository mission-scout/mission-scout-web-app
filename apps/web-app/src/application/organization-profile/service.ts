// Application layer: the "build the organization profile from a website and files"
// use-case (UC78). Orchestrates the pure domain rules (source gate, file validation,
// fact validation, readiness gaps) and two ports (the extractor, the facts store). Holds
// no HTTP, cookie, or Supabase detail; depends on the domain only; unit-tested with
// fakes to 100%. Extraction runs behind the ExtractionPort, so website reading + LLM
// extraction can be wired in later without changing this logic (repo ADR-0037).
//
// The flow mirrors the task's acceptance criteria exactly: clear each source through the
// gate (login-gated/banned/SSRF refused), validate each file (size/type), read the
// cleared sources through the extractor, map and validate what it proposes against the
// canonical facet catalog, store the survivors as DRAFTS (never confirmed — a member
// reviews them later, UC79), and compute what is still missing, grouped by readiness
// area with the funding each helps win.

import { ok, err, isErr, type Result } from "@/domain/result";
import {
  evaluateSource,
  type AllowedSourceUrl,
  type SourceGateConfig,
  type SourceGateRejection,
  EMPTY_SOURCE_GATE_CONFIG,
} from "@/domain/organization-profile/source-gate";
import {
  validateUpload,
  type UploadedFile,
  type ValidatedUpload,
  type UploadRejection,
} from "@/domain/organization-profile/uploaded-file";
import {
  validateProposedFact,
  reviewedStatus,
  type ProposedFact,
  type FactReviewDecision,
} from "@/domain/organization-profile/profile-fact";
import {
  computeReadinessGaps,
  type ReadinessGaps,
} from "@/domain/organization-profile/readiness";
import type {
  ExtractionPort,
  ExtractionError,
} from "@/application/organization-profile/extraction-port";
import type {
  ProfileFactsGateway,
  ProfileFactsGatewayError,
  ReviewFactError,
  StoredFact,
} from "@/application/organization-profile/gateway";

/** What a member supplied to build the profile from. */
export interface BuildProfileInput {
  readonly orgId: string;
  /** The organization's website, if they gave one. Blank/absent is allowed (files-only). */
  readonly website?: string;
  /** Files the member attached. May be empty (website-only). */
  readonly uploads: readonly UploadedFile[];
}

/** Why a build could not start or complete. A single, clear reason is surfaced. */
export type BuildProfileFailure =
  | { readonly kind: "no-sources" }
  | { readonly kind: "source-rejected"; readonly reason: SourceGateRejection }
  | {
      readonly kind: "upload-rejected";
      readonly fileName: string;
      readonly reason: UploadRejection;
    }
  | { readonly kind: "extraction-failed"; readonly reason: ExtractionError }
  | { readonly kind: "store-failed"; readonly reason: ProfileFactsGatewayError };

/** The result of a successful build: the drafts proposed and the remaining gaps. */
export interface BuildProfileOutcome {
  readonly proposed: readonly StoredFact[];
  readonly gaps: ReadinessGaps;
}

/** A read of the current profile: its facts and its readiness gaps. */
export interface ProfileView {
  readonly facts: readonly StoredFact[];
  readonly gaps: ReadinessGaps;
}

/** The facet keys a profile currently "has" — any fact that was not rejected. */
function presentFacetKeys(facts: readonly StoredFact[]): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const fact of facts) {
    if (fact.status !== "rejected") keys.add(fact.facetKey);
  }
  return keys;
}

export class OrganizationProfileService {
  constructor(
    private readonly facts: ProfileFactsGateway,
    private readonly extractor: ExtractionPort,
    private readonly sourceGateConfig: SourceGateConfig = EMPTY_SOURCE_GATE_CONFIG,
  ) {}

  /**
   * Build the organization's profile from a website and files. Clears the website
   * through the source gate and validates every file before anything is read; requires
   * at least one usable source; reads the cleared sources through the extractor; stores
   * the valid proposed facts as drafts; and returns the drafts plus the readiness gaps.
   * The first refusal found (a gated URL, an unreadable file) is returned so the member
   * sees one clear message.
   */
  async buildProfile(
    input: BuildProfileInput,
  ): Promise<Result<BuildProfileOutcome, BuildProfileFailure>> {
    // 1. Clear the website through the source gate (SSRF/login-gated/banned refused).
    const urls: AllowedSourceUrl[] = [];
    const website = (input.website ?? "").trim();
    if (website.length > 0) {
      const cleared = evaluateSource(website, this.sourceGateConfig);
      if (isErr(cleared)) {
        return err({ kind: "source-rejected", reason: cleared.error });
      }
      urls.push(cleared.value);
    }

    // 2. Validate every uploaded file (size/type) before processing.
    const files: ValidatedUpload[] = [];
    for (const upload of input.uploads) {
      const validated = validateUpload(upload);
      if (isErr(validated)) {
        return err({
          kind: "upload-rejected",
          fileName: upload.name,
          reason: validated.error,
        });
      }
      files.push(validated.value);
    }

    // 3. There must be something to read.
    if (urls.length === 0 && files.length === 0) {
      return err({ kind: "no-sources" });
    }

    // 4. Read the cleared sources through the extractor (behind the port; off the
    //    request path in the real adapter, so a large document never blocks).
    const extracted = await this.extractor.extract({
      orgId: input.orgId,
      urls,
      files,
    });
    if (isErr(extracted)) {
      return err({ kind: "extraction-failed", reason: extracted.error });
    }

    // 5. Map and validate what the extractor proposed against the catalog. An imperfect
    //    extractor may propose a fact for an unknown facet or with a missing field; those
    //    are dropped here so only catalog-valid, provenance-complete drafts are stored.
    const proposed: ProposedFact[] = [];
    for (const item of extracted.value) {
      const valid = validateProposedFact(item);
      if (!isErr(valid)) proposed.push(valid.value);
    }

    // 6. Store the survivors as DRAFTS (never confirmed).
    const stored = await this.facts.proposeFacts(input.orgId, proposed);
    if (isErr(stored)) {
      return err({ kind: "store-failed", reason: stored.error });
    }

    // 7. Compute what is still missing, from the whole profile as it now stands.
    const all = await this.facts.listFacts(input.orgId);
    if (isErr(all)) {
      return err({ kind: "store-failed", reason: all.error });
    }
    const gaps = computeReadinessGaps(presentFacetKeys(all.value));
    return ok({ proposed: stored.value, gaps });
  }

  /** Read the current profile: all of its facts and its readiness gaps. */
  async getProfile(
    orgId: string,
  ): Promise<Result<ProfileView, ProfileFactsGatewayError>> {
    const all = await this.facts.listFacts(orgId);
    if (isErr(all)) return all;
    const gaps = computeReadinessGaps(presentFacetKeys(all.value));
    return ok({ facts: all.value, gaps });
  }

  /**
   * Apply a member's review decision to one draft fact (UC79): confirm keeps it, reject
   * discards it. The domain owns which status a decision means (reviewedStatus); the
   * store applies it as an atomic, once-only conditional update on a draft, so nothing is
   * confirmed without the member's review and a fact already reviewed cannot be flipped.
   * No value is edited here — review is the keep/discard decision over what was proposed.
   */
  async reviewFact(
    orgId: string,
    factId: string,
    decision: FactReviewDecision,
  ): Promise<Result<StoredFact, ReviewFactError>> {
    return this.facts.reviewFact(orgId, factId, reviewedStatus(decision));
  }
}
