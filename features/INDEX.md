# BDD scenario index

Generated from the `.feature` files by `scripts/gen-bdd-index.mjs`. Do not edit by hand; run `npm run bdd:index`.

**3** scenario(s) total.

| Domain | Feature | Scenario | Audiences | Use case | Category | Quality | Severity | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| health | System health summary | A dependency that is down reports degraded | internal | health-summary | error | reliability | high | covered |
| health | System health summary | All dependencies up reports ok | internal | health-summary | happy | reliability | high | covered |
| health | System health summary | No dependency checks reports ok | internal | health-summary | empty-overflow | reliability | low | covered |
