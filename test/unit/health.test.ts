import { describe, it, expect } from "vitest";
import { summarizeHealth, downDependencies } from "@/domain/health";

describe("summarizeHealth", () => {
  it("is ok when every dependency is up", () => {
    expect(
      summarizeHealth([
        { name: "db", up: true },
        { name: "redis", up: true },
      ]),
    ).toBe("ok");
  });

  it("is degraded when any dependency is down", () => {
    expect(
      summarizeHealth([
        { name: "db", up: true },
        { name: "redis", up: false },
      ]),
    ).toBe("degraded");
  });

  it("is ok for an empty set of checks", () => {
    expect(summarizeHealth([])).toBe("ok");
  });
});

describe("downDependencies", () => {
  it("lists only the dependencies that are down", () => {
    expect(
      downDependencies([
        { name: "db", up: true },
        { name: "redis", up: false },
        { name: "model", up: false },
      ]),
    ).toEqual(["redis", "model"]);
  });

  it("is empty when all are up", () => {
    expect(downDependencies([{ name: "db", up: true }])).toEqual([]);
  });
});
