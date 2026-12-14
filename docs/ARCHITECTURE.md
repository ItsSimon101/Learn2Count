# Learn2Count architecture — maintenance entry point

Read alongside AGENTS.md before changing financial behavior. **Rådata is the source of truth.** No historical amount may be invented to balance a calculation. The purpose of this map is to prevent accidental reuse of older or differently scoped logic.

## Where to start

| Concern | Current owner / code |
| --- | --- |
| Raw live bank evidence and display | backend `rawBankAction`, `rawBankAccount`, `rawBankReadPages`; frontend `raw-bank-ui.js` |
| Bank import and retained evidence | backend `archiveAnalysis`, `collectBudget`, `netArchive` |
| Date boundaries | backend `cycleInfo`; salary-funded month labels are not calendar start dates |
| Shared account and classification inputs | backend `sharedScope`, `accountingScope`, `applyRawRoutes`; `classification-engine.mjs`: `bookedClassifier`, `applyBookedRow` |
| Historik annual/monthly actuals | backend `retainedCalendarHistory` → `history-engine.mjs` / `calendarYearHistory` → API `calendarHistory`; frontend `history-ui.js` presents that report without imposing a second start date |
| Current Budget | `current-accounting-engine.mjs`: `accountingPeriod` → `accountingCore` → API `accounting`; frontend `accountingSummary` in index.html |
| Forbrug | backend `spendView` and `spendingAction`; frontend in index.html |
| Planlægning | backend plan response and frontend `planCalculate` in index.html; projections never rewrite raw history |
| Owner audit | backend `auditSnapshot`, plus `calendarHistory` on full exports |
| Accounting tests | `tests/accounting-reconciliation.mjs`, run on the backend plus all financial frontend scripts |

Backend symbols live in `supabase/functions/learn2count-bank/index.ts` unless stated otherwise. The `.mjs` engines are in the same directory; each uses explicit injected dependencies. The edge-function entry point imports them; release all four files with index.ts. The accounting tests import the actual module code. The frontend is a static classic-script app. `history-ui.js` and `raw-bank-ui.js` load before the main inline script; callbacks and render functions run after shared state initializes. Do not initialize UI-dependent work at module load. Do not duplicate these functions in index.html.

## Shared interface and responsiveness

`learn2count.css` contains the original application, electricity, shopping and shared UI cascade in one external stylesheet. Keep shared tokens and components there rather than adding inline style blocks. `ui-state.js` preserves keyed disclosure state on a same-scope refresh and decides whether a cached page needs warming. Loaded inactive views are not refreshed just because their periodic TTL expires; missing or invalidated Budget, Forbrug, planning and settings views are still warmed in the background. Rådata is fetched when visited or explicitly refreshed. Existing financial request serialization is deliberately retained; planning edits remain local while a read is in flight and use the existing merge/save path. Use the actual browser smoke tests for navigation, editing and financial display.

## Current technical debt — not authoritative alternatives

- `historicalCash` / API `bankHistory`: still used by closed Budget periods, historical details, planning and exports. It is not the canonical Historik year/month report; do not delete or silently repurpose it until consumers are migrated.
- `forecast-diagnostics.mjs`: `cashBudget`, `cashForecastTrace` and `spendingMoneyTrace` are still-connected cash/forecast diagnostic paths. Do not use these estimates as actual income or historical balances. The unused `budgetBalanceBridge` and no-op `ledgerRefunds` wrapper were removed; they must not be recreated. The obsolete `reconciliation` response field had no current frontend consumer.
- `bookedClassifier` has payments and household scopes; `calendarReviewReturns` and `calendarTransferEvidence` add history-only interpretation. A future consolidation must move shared classification policy to one place and keep account scope explicit. Prove matching raw transaction IDs, classification decisions and exact øre totals before replacing a live path.
- Legacy reporting adjustments are still accessible in financing and older Budget data. Preserve existing records and removal controls; never use an adjustment to invent bank income or alter current Historik actuals. Do not add a new adjustment-based fix.
- Raw live display, retained archive and accounting views have different freshness and scopes. Compare like-for-like, and never treat a stale snapshot as a current bank balance.

## Next safe refactor boundaries

1. Establish fixture-level parity between Rådata, normalized rows, classifications and rendered results; carry source ID, observed date, account and integer øre through every step.
2. The booked classifier and canonical history aggregation now live in tested modules. Current accounting and cash/forecast diagnostics now have separate modules. Next extract account-scope helpers and migrate the remaining historical/forecast consumers against explicit scope fixtures. Keep existing API compatibility while migrating consumers one at a time; remove replaced paths in the same change.
3. Isolate forecast assumptions from observed actuals. Replace remaining historical details with canonical history output only when their different savings/account scopes are resolved and documented.
4. Split remaining frontend domains (Budget, Forbrug, planning, settings) without changing UI or data definitions. Keep shared API/state and money formatting in dedicated modules; avoid a new framework migration.

## Stability and operations

See [OPERATIONS.md](OPERATIONS.md) for cross-view integration tests, backup/restore procedure and privacy-safe monitoring. The production pipeline smoke test imports actual pure helpers; do not replace it with a duplicate implementation. Retain the old Budget bank-history path only until its remaining consumers migrate; it now filters unmatched manual records just as canonical Historik does.

## Rules for each change

Search callers, tests and data contracts before deleting code. Remove dead functions instead of layering another fallback. Add a regression that fails on the previous revision and tests the actual consumer. Never hard-code a business cutoff in a second layer. Preserve raw records, confirmed classifications and privacy. A passing build is not live-data verification.
