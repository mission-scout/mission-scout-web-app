import { Given, When, Then, DataTable, setWorldConstructor } from "@cucumber/cucumber";
import assert from "node:assert/strict";
import {
  summarizeHealth,
  downDependencies,
  type DependencyCheck,
  type HealthStatus,
} from "@/domain/health";

// Each scenario gets a fresh World, so state never leaks between scenarios.
class HealthWorld {
  checks: DependencyCheck[] = [];
  status: HealthStatus | null = null;
}
setWorldConstructor(HealthWorld);

Given("the dependency checks:", function (this: HealthWorld, table: DataTable) {
  this.checks = table.hashes().map((row) => ({
    name: row.name,
    up: row.up === "true",
  }));
});

Given("there are no dependency checks", function (this: HealthWorld) {
  this.checks = [];
});

When("the health is summarized", function (this: HealthWorld) {
  this.status = summarizeHealth(this.checks);
});

Then("the status is {string}", function (this: HealthWorld, expected: string) {
  assert.equal(this.status, expected);
});

Then(
  "the down dependencies include {string}",
  function (this: HealthWorld, name: string) {
    assert.ok(
      downDependencies(this.checks).includes(name),
      `expected "${name}" among down dependencies`,
    );
  },
);
