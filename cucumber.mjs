// Cucumber-js configuration. Run via tsx (see package.json "test:bdd") so the
// TypeScript step definitions and the "@/*" path alias resolve.
//
// strict: true makes an undefined or pending step a hard failure, so a scenario
// that parses but is not wired to real code cannot pass (Week 5 / bdd skill).
const config = {
  import: ["features/steps/**/*.ts", "features/support/**/*.ts"],
  paths: ["features/**/*.feature"],
  format: ["summary", "json:reports/cucumber.json"],
  strict: true,
  publishQuiet: true,
};

export default config;
