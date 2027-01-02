import { describe, it, expect } from "vitest";
import { isOk, isErr } from "@/domain/result";
import {
  validateUpload,
  ALLOWED_UPLOAD_TYPES,
  MAX_UPLOAD_BYTES,
  type UploadedFile,
} from "@/domain/organization-profile/uploaded-file";

function file(overrides: Partial<UploadedFile> = {}): UploadedFile {
  return {
    name: "annual-report.pdf",
    sizeBytes: 1024,
    contentType: "application/pdf",
    ...overrides,
  };
}

describe("validateUpload", () => {
  it("accepts a normal PDF and carries its metadata through", () => {
    const result = validateUpload(file());
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.name).toBe("annual-report.pdf");
      expect(result.value.sizeBytes).toBe(1024);
      expect(result.value.contentType).toBe("application/pdf");
    }
  });

  it("accepts every allowed content type", () => {
    for (const contentType of ALLOWED_UPLOAD_TYPES) {
      expect(isOk(validateUpload(file({ contentType })))).toBe(true);
    }
  });

  it("refuses an empty file", () => {
    expect(isErr(validateUpload(file({ sizeBytes: 0 }))) && true).toBe(true);
    const negative = validateUpload(file({ sizeBytes: -5 }));
    expect(isErr(negative) && negative.error).toBe("empty-file");
  });

  it("refuses a file over the size cap", () => {
    const result = validateUpload(file({ sizeBytes: MAX_UPLOAD_BYTES + 1 }));
    expect(isErr(result) && result.error).toBe("too-large");
  });

  it("accepts a file exactly at the size cap", () => {
    expect(isOk(validateUpload(file({ sizeBytes: MAX_UPLOAD_BYTES })))).toBe(true);
  });

  it("refuses an unsupported content type", () => {
    const result = validateUpload(
      file({ name: "logo.png", contentType: "image/png" }),
    );
    expect(isErr(result) && result.error).toBe("unsupported-type");
  });
});
