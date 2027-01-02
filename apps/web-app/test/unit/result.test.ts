import { describe, it, expect } from "vitest";
import {
  ok,
  err,
  isOk,
  isErr,
  map,
  unwrapOr,
  type Result,
} from "@/domain/result";

describe("Result", () => {
  it("ok() builds a success carrying its value", () => {
    const r = ok(42);
    expect(r).toEqual({ ok: true, value: 42 });
  });

  it("err() builds a failure carrying its error", () => {
    const r = err("boom");
    expect(r).toEqual({ ok: false, error: "boom" });
  });

  it("isOk() is true only for a success", () => {
    expect(isOk(ok(1))).toBe(true);
    expect(isOk(err("e"))).toBe(false);
  });

  it("isErr() is true only for a failure", () => {
    expect(isErr(err("e"))).toBe(true);
    expect(isErr(ok(1))).toBe(false);
  });

  it("map() transforms a success value", () => {
    const r = map(ok(2), (n) => n * 3);
    expect(r).toEqual({ ok: true, value: 6 });
  });

  it("map() leaves a failure untouched", () => {
    const original: Result<number, string> = err("nope");
    const r = map(original, (n: number) => n * 3);
    expect(r).toEqual({ ok: false, error: "nope" });
  });

  it("unwrapOr() returns the value on success", () => {
    expect(unwrapOr(ok(5), 0)).toBe(5);
  });

  it("unwrapOr() returns the fallback on failure", () => {
    expect(unwrapOr(err("e") as Result<number, string>, 0)).toBe(0);
  });
});
