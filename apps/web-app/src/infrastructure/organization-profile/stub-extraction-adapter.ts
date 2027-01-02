import { ok, type Result } from "@/domain/result";
import type {
  ExtractionPort,
  ExtractionError,
} from "@/application/organization-profile/extraction-port";
import type { ExtractedFact } from "@/domain/organization-profile/profile-fact";

// Infrastructure: a deliberate PLACEHOLDER adapter for the ExtractionPort (repo ADR-0037).
// Website reading (self-hosted Firecrawl) and LLM fact extraction (a US-hosted DeepSeek
// model) are not stood up yet, so this adapter reads nothing and proposes no facts — it
// always succeeds with an empty set. That is the honest runtime behaviour while the infra
// is being connected: the build runs end to end, the source gate and file validation
// still apply, no facts are invented, and every template facet shows as a gap to fill by
// hand until the real extractor is wired.
//
// This is NOT a test fake (those live in the unit tests and return canned facts). It is
// the real runtime adapter for the current, pre-extraction state, and it is replaced by
// the Firecrawl + DeepSeek adapter in a later slice — the service and every other layer
// stay unchanged when it is.
export class StubExtractionAdapter implements ExtractionPort {
  // The ExtractionRequest is intentionally ignored: this placeholder reads nothing and
  // proposes no facts until the real Firecrawl + DeepSeek adapter is wired in.
  async extract(): Promise<Result<readonly ExtractedFact[], ExtractionError>> {
    return ok([]);
  }
}
