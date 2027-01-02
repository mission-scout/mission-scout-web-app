// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// The rule for accepting an uploaded file as a profile source (UC78: "uploaded files are
// validated and size-limited before processing"; edge cases "an unreadable or corrupt
// file is rejected" and "a very large document is handled without blocking"). This pure
// rule decides, from a file's metadata alone, whether it is the right KIND and SIZE to
// process. Whether the bytes actually parse (a corrupt PDF, a truncated upload) can only
// be known by trying to read them, which is the extraction adapter's job; this rule is
// the first, cheap gate that keeps oversized or unsupported files from ever reaching it.

import { ok, err, type Result } from "@/domain/result";

/** A file the member attached, as the upload boundary describes it (no bytes here). */
export interface UploadedFile {
  readonly name: string;
  readonly sizeBytes: number;
  readonly contentType: string;
}

/** A file that passed validation and may be handed to the extractor. Branded. */
export interface ValidatedUpload {
  readonly name: string;
  readonly sizeBytes: number;
  readonly contentType: string;
  readonly __brand: "ValidatedUpload";
}

/**
 * The largest file we accept (25 MiB). A document larger than this is refused up front
 * rather than read, so one huge upload cannot tie up processing; genuinely large corpora
 * are a later, explicitly-batched concern, not this path.
 */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/**
 * The most files one build accepts at once, so a flood of parts cannot tie up a request.
 * The single owner of the cap: the HTTP boundary enforces it and the UI copy cites it, so
 * the number cannot drift between them.
 */
export const MAX_UPLOAD_FILES = 20;

/** The document types the extractor can read. A type outside this set is refused. */
export const ALLOWED_UPLOAD_TYPES: ReadonlySet<string> = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/html",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

/** Why an uploaded file was refused. */
export type UploadRejection =
  | "empty-file"
  | "too-large"
  | "unsupported-type";

/**
 * Validate an uploaded file's metadata. Refuses an empty file, one over the size cap,
 * or one whose content type the extractor cannot read. Pure: no I/O, never throws. A
 * pass means the file is worth trying to read; it does not promise the bytes are
 * well-formed (that is caught when the extractor reads them and reports a per-file
 * error).
 */
export function validateUpload(
  file: UploadedFile,
): Result<ValidatedUpload, UploadRejection> {
  if (file.sizeBytes <= 0) return err("empty-file");
  if (file.sizeBytes > MAX_UPLOAD_BYTES) return err("too-large");
  if (!ALLOWED_UPLOAD_TYPES.has(file.contentType)) return err("unsupported-type");
  return ok({
    name: file.name,
    sizeBytes: file.sizeBytes,
    contentType: file.contentType,
    __brand: "ValidatedUpload",
  });
}
