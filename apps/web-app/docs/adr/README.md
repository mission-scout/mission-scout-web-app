# Architecture Decision Records

This directory holds **code-level** ADRs for the `mission-scout-app` repository
(the app tier, at `apps/web-app`). They are written in [MADR](https://adr.github.io/madr/) format,
numbered sequentially, and never reused. A reversed decision is superseded by a new
ADR, not edited.

## Two decision logs, on purpose

- **Product / system architecture decisions** live in the Mission Scout
  requirements workspace (Notion + the local requirements folder) as ADR-0001…ADR-0059.
  Those decide *what* to build and the system shape (multi-tenancy, Google-only
  sign-in, hosting, model access, and so on).
- **This log** records decisions about *this codebase* — stack realization, how the
  code is layered, and how quality is gated. Repo ADRs **reference** the requirements
  ADRs they implement; they do not re-decide them.

The two logs are numbered independently, so "ADR-0001" here (stack baseline) is a
different record from requirements ADR-0001 (multi-tenancy). Always say which log.

## Index

| # | Title | Status |
|---|---|---|
| [0001](0001-stack-and-app-tier-baseline.md) | Stack and app-tier baseline | Accepted |
| [0002](0002-layered-architecture-and-dependency-rule.md) | Layered architecture and the dependency rule | Accepted |
| [0003](0003-test-strategy-and-verifiable-quality-gates.md) | Test strategy and verifiable quality gates | Accepted |

## Adding one

Copy an existing file, take the next number, fill every section (Context, at least
two Considered Options, Decision Outcome, Consequences including the bad ones, and a
Confirmation that names the test or gate that holds it), set Status, and commit it in
the same change as the code it explains.
