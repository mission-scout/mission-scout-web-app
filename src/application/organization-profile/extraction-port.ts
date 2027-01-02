// Application layer: the port behind which website reading and LLM fact extraction live
// (UC78; requirements ADR-0029 source gate, ADR-0014 cheapest source first, ADR-0059
// build-from-website-and-files). The service depends only on this interface, so the real
// adapter (self-hosted Firecrawl for fetching + a US-hosted DeepSeek model for
// extraction, per the project infra plan) can be wired in later without touching the
// use-case logic, and the service is unit-tested with a fake that returns canned facts.
//
// Contract the adapter MUST honor (recorded in repo ADR-0033):
//   - It is only ever given URLs the domain source gate already cleared
//     (AllowedSourceUrl) and files the domain already validated (ValidatedUpload), so
//     the SSRF and file-type checks happen before anything is fetched or read.
//   - It must still re-check the resolved IP at connect time (the source gate is a
//     string-level first layer; DNS can rebind), and it runs OFF the request path so a
//     large document never blocks the app (UC78 "handled without blocking").
//   - It returns raw proposed facts; mapping to the catalog and provenance validation is
//     the domain's job, not the adapter's.

import type { Result } from "@/domain/result";
import type { AllowedSourceUrl } from "@/domain/organization-profile/source-gate";
import type { ValidatedUpload } from "@/domain/organization-profile/uploaded-file";
import type { ExtractedFact } from "@/domain/organization-profile/profile-fact";

/** What the extractor is asked to read: cleared URLs and validated files. */
export interface ExtractionRequest {
  /** The organization the profile is being built for (for logging/quotas only). */
  readonly orgId: string;
  /** URLs already cleared by the source gate. May be empty (files-only build). */
  readonly urls: readonly AllowedSourceUrl[];
  /** Files already validated. May be empty (website-only build). */
  readonly files: readonly ValidatedUpload[];
}

/**
 * Why extraction could not complete:
 * - unreadable-source: a given source could not be read (a corrupt file, a page that
 *   turned out to be login-gated at fetch time, a fetch failure). UC78 edge case.
 * - failed: any other extraction failure (fail closed).
 */
export type ExtractionError = "unreadable-source" | "failed";

/** The boundary to website reading + LLM fact extraction. */
export interface ExtractionPort {
  /**
   * Read the cleared sources and propose organization facts. Returns raw extracted
   * facts (each naming a facet, a value, its source, and a confidence), which the
   * service then validates against the catalog and stores as drafts. Never throws —
   * failure is a Result value.
   */
  extract(
    request: ExtractionRequest,
  ): Promise<Result<readonly ExtractedFact[], ExtractionError>>;
}
