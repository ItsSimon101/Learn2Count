# Learn2Count — Mandatory Development Workflow

**Applies to every human and coding agent working on this repository. Read this file in full before every development task, including follow-up patches, bug fixes, automated work and release attempts.** These rules are requirements, not suggestions. A small change is not an exemption. Use only the checks relevant to its impact, but never skip a correctness or release gate that applies.

**Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before choosing a code path.** For financial releases, also use [docs/OPERATIONS.md](docs/OPERATIONS.md) and run the actual production-helper pipeline test. It identifies authoritative entry points, still-live legacy consumers and safe refactor boundaries. Remove superseded code when its last caller is migrated; do not layer competing fixes or duplicate business cutoffs.

## 1. Product purpose and non-negotiable principles

Learn2Count is a practical tool for understanding and managing household finances. It is not a bookkeeping interface for professional accountants. The owner should be able to understand the household's finances, spending, savings and planning without performing calculations or interpreting technical implementation details.

**Identify → Classify → Calculate → Display → Verify.** Keep complexity in the engine, simplicity in the interface and evidence behind every financial figure.

- Solve the user's actual problem, not merely the symptom they reported. A correct-looking screen is not proof of correct financial meaning.
- Preserve approved behavior, definitions, privacy rules, account scope, manual classifications, and existing features unless explicitly changing them. Do not revive parked features or create unrelated tabs, analyses or settings.
- Correctness and financial meaning take priority over speed, styling and release count. Never force a result to look right by manipulating data or inventing an adjustment.
- Work independently within the agreed scope. Reuse earlier decisions; do not make the owner repeat known requirements. Ask whenever meaningful doubt remains about the intended outcome, behavior, definition, scope or design. The owner explicitly prefers answering five questions before implementation to having work redone afterward. Follow Gate 0.
- The owner must not be used as the primary tester. A report of a defect is input to a reproducible test, not a substitute for one.

## 2. Mandatory workflow before any change

### Gate 0 — ASK before assuming (mandatory, repeat throughout the task)

**If in doubt, ask. The owner explicitly prefers answering five questions over having development start on the wrong premise.** Clarification is a quality gate, not a failure of independence. Do not equate permission to implement with permission to invent requirements.

- First read the request, available prior decisions, this file, relevant documentation and current implementation. Do not ask the owner to repeat an answer already established. Distinguish an observed fact from your interpretation of the desired behavior.
- If meaningful uncertainty remains about the goal, business rules, financial definitions, account/date scope, expected calculations, interface or interaction, priorities, edge cases, privacy, or what must remain unchanged, ask the owner before implementing the affected change. This applies equally to follow-up fixes and apparently simple requests.
- Ask as many focused questions as necessary (five or more if genuinely useful), preferably in one concise numbered message. Explain why the answer matters when it is not obvious. Offer concrete alternatives or a small numerical example when helpful. Do not bias the question toward an unverified assumption.
- For a financial task, use an example with explicit dates, amounts and accounts to confirm the intended meaning if competing interpretations are possible. For UI/UX work, consult the playbook first and clarify the user task or desired interaction if it remains uncertain. Do not substitute personal aesthetic judgment for an unresolved product decision.
- Wait for clarification before making the affected behavioral changes, publishing them, or treating the assumption as an acceptance criterion. Read-only investigation and genuinely independent, safe work may continue. If an answer is partial, ask targeted follow-up questions for remaining meaningful doubts.
- Reapply this gate if new ambiguity appears during investigation, implementation, testing, or release review. A failed test or a contradiction with existing requirements is a reason to reassess and, where needed, ask—not to silently redefine the requirement.
- Record the resolved decisions in the task contract and relevant acceptance tests. If the owner explicitly delegates a decision, document the choice and reasoning. Routine reversible implementation choices with no meaningful effect on the user outcome need not generate questions.

**Exit condition:** The intended outcome, material requirements and acceptance criteria are clear enough to proceed without guessing. If not, the affected implementation is blocked pending clarification. Never ship speculative behavior to discover what the owner meant.

### Gate A — Understand the task and establish the baseline

1. Read this file, relevant project documentation, recent commits and the actual current implementation. Confirm the repository, branch, revision and deployed versions when relevant. Inspect outstanding work so concurrent changes are not overwritten.
2. Write a short internal or PR-level task contract: user goal; expected result; scope (screen, accounts, dates, currency, data state); what must remain unchanged; acceptance criteria. For bugs, record expected versus observed behavior and one concrete reproduction. The task contract is not UI copy.
3. Trace the relevant data and user flow end to end. For financial changes, follow bank data → normalization/deduplication → account scope → classification → calculation → API → rendering. Identify which shared helpers and neighboring views consume the same figures.
4. Identify the root cause. Do not start by editing the visible number, label or layout merely because that is where the symptom appears. Distinguish evidence from hypotheses. If a financial definition or missing evidence blocks verification, record that before changing behavior.
5. Plan a coherent development batch, including tests and the services actually affected. Avoid unrelated refactors, repeated tool calls, duplicate features and unnecessary database migrations.

**Exit condition:** A concrete acceptance criterion exists and the relevant baseline and source of truth are understood. Otherwise investigate further and apply Gate 0; do not make speculative production fixes.

### Gate B — Specify the solution before implementing it

- Define the expected behavior with a representative example and independently calculated expected output before modifying the implementation. For a financial bug, include exact amounts in øre and a period/account scope.
- Fix shared causes at their source. A display-only defect may be fixed in the frontend; a semantic/calculation defect must be corrected at the canonical calculation layer. Never introduce a second competing calculation solely to repair one screen.
- List affected views, exports, persisted settings and API consumers. Maintain compatibility between currently deployed frontend and backend versions, or define a safe coordinated release order.
- **Any interface or user-experience change must first follow section 4 and read the complete UI/UX playbook.** This includes labels, signs, sorting, loading behavior, navigation, responsive behavior and data presentation, not just styling.

### Gate C — Implement a focused patch

- Make the smallest coherent change that addresses the root cause and preserves the task contract. Avoid compensating fixes layered over earlier incorrect assumptions.
- Use existing domain helpers, data contracts, design tokens and components. Do not duplicate classification or aggregation logic in different views.
- Add or update regression tests alongside the change. Expected values must come from the business rule or an independent fixture calculation, not from whatever the current implementation returns.
- Protect user data. Never modify real bank records as a test, expose credentials, bypass access controls, or commit private data, transaction identifiers, raw audit exports or screenshots of private accounts. Use synthetic or appropriately anonymized fixtures for repository tests.

### Gate D — Test, review, then release

1. Run applicable unit, integration and regression tests; check syntax and build integrity. Exercise the affected task and its nearest neighboring flows. For financial changes, meet section 3; for UI/UX changes, meet section 4.
2. Review the entire diff, including generated files, data contracts, privacy boundaries, and unintended scope changes. Compare against the latest target branch again. Re-run affected tests if concurrent changes require reconciliation.
3. Follow section 5 before publishing. Release only the tested batch and only the services that need it.
4. Verify the exact deployed revision and the relevant production path. Follow section 6 for evidence and reporting. If a release gate fails or cannot be checked, preserve the patch in a draft/non-production state and report the blocker. Do not describe it as a verified fix.

## 3. Financial correctness — mandatory domain rules

### 3.1 Define the number before calculating it

Every financial metric must have one documented meaning, source, account scope, date range, inclusion/exclusion rules, sign convention, and actual/forecast status. Use the same definition across Budget, Historik, Forbrug, Planlægning and exports whenever they refer to the same metric and scope. Different scopes or concepts must be clearly distinguished, not silently substituted.

| Concept | Required meaning |
| --- | --- |
| Årets regnskab / YTD | Owner-approved first displayed budget month December 2026; earlier budget months remain in Rådata but are not included in Historik. All documented recurring bills, confirmed payments, agreement samples and budget settings remain intact, including older evidence used for Budget and Planlægning. History reads retained records from the reporting start rather than dropping older completed years as the normal rolling budget window advances. History follows the configured Budget periods: when salary mode is selected, the actual funding payday starts the labelled budget month (including the November 2026 payday for December). Group periods by their budget-month year, with real date ranges and no duplicated payday or carried opening balance. Calendar mode retains calendar months. Do not guess missing salary dates. Preserve incomplete coverage explicitly. |
| Budgetperiode | The user's configured cycle: salary day to salary day or calendar month. Historik uses the same labelled period boundaries; future forecasts remain excluded. |
| Årets indtægter | Actual recognized income within the documented history periods for the selected year. Not every positive bank transaction is income. |
| Årets udgifter | Actual classified expenses within the same scope, including forbrug exactly once. Separate capital/transfer movements and forecast-only obligations. |
| Årets resultat | Total shared historical balance including savings, excluding all future transactions except positively identified ordinary consumption already incurred on or before the as-of date. Separate the bank's unadjusted current balance. Carry the genuine opening balance forward; it is not income. Mark historical reconstructions and unknowns. |
| Øvrige indbetalinger / bankbevægelser | Non-income receipts and other movements, classified separately with traceable evidence. They can change available cash without changing earned income. |
| Nuværende saldo | The latest authoritative booked bank balance for the included shared accounts, with a known as-of date. Distinguish shared savings, spendable balance and available bank balance where applicable. |
| Rådighedsbeløb / forecast | Apply the established budget or cash-availability rules. Show actual and projected amounts separately; never present a forecast as booked money. |

Do not change these definitions merely to make a displayed total agree. If a legitimate new business rule is needed, document the reason and update dependent calculations, tests and terminology together.

### 3.2 Classify transactions once and preserve provenance

- Rådata is the source of truth: raw booked bank transactions and independently observed bank balances are the financial evidence. Historik uses only observed bank rows and verified incurred purchases; unmatched manual Budget entries and forecasts must not enter historical totals or invalidate otherwise complete bank coverage. Preserve them unchanged. Deduplicate using stable transaction identity and inspect conflicts rather than discarding records silently.
- Apply a canonical, deterministic classification policy with explicit precedence and auditable reasons. Preserve confirmed owner classifications. A recognized salary or approved income source is not equivalent to an arbitrary incoming transfer.
- Transfers between included accounts must cancel across the household; transfers involving excluded accounts must respect the defined household boundary. Keep excluded private accounts out of shared totals, including historical reporting. Use the approved rules for designated income contributions. A change to the current savings designation must not silently erase historical household activity.
- Gifts received, released savings, loan disbursements, financing and unidentified receipts are not automatically income. They may affect cash. Refunds, reversals, savings withdrawals, loan payments, and expenses already moved to Budget must be counted once in their proper category. Do not count both a booked payment and its expected budget entry as actual expenditure.
- Preserve unknowns. Unclassified movements must be traceable and included in raw cash reconciliation, but must not be promoted to income or expense without sufficient evidence. Do not use a residual plug as a classification.
- Maintain booked, pending, future-dated, planned and manual-reporting entries separately. Historik excludes future bills, scheduled transfers and unidentified pending entries. A normal consumption purchase with a verified actual purchase date and positive purchase evidence may count before booking; stable-reference deduplication and conservative ambiguous-match handling must prevent double counting after settlement. Preserve raw bank booking dates. Future-dated booked movement affects the bank snapshot, not historical income or expenditure; remove its effect from the history closing balance, then count only evidenced incurred purchases.

### 3.3 Reconcile independently to the øre

Use integer minor units or equivalent exact decimal arithmetic. Apply rounding only at the display boundary; do not use floating-point tolerances to conceal øre differences.

Perform two independent checks, for the same accounts and period:

1. **Annual classified subtotal and balance:** recognized income + other non-income receipts − classified expenses excluding forbrug = rådighedsbeløb; rådighedsbeløb − actual savings deposits − actual forbrug = the subtotal after savings and consumption, not Årets resultat. Add separately evidenced net internal savings movements, other internal movements, financing and unresolved bank movements to obtain actual recorded bank movement. Add the actual opening balance to recorded historical movement, including positively identified incurred consumption not yet booked, to reconcile to Årets resultat. Remove all future-dated booked movements from the bank snapshot before adding back evidenced incurred purchases. Do not mix future bills into history. Keep income and expense classifications distinct from financing and transfers. Never use an unexplained residual as a transaction.
2. **Bank cash reconciliation:** opening booked balance + signed raw movements + any explicitly verified snapshot timing movements = closing booked balance. Every difference must be attributable to actual records, verified scope/timing differences or clearly identified uncertainty. Do not fabricate an opening balance, omit an inconvenient transaction or create an artificial correction. A reconstructed opening can test arithmetic but cannot independently verify itself.

For shared calculations, reconcile individual included accounts and their aggregate; avoid counting both sides of an internal transfer as income/expense. Compare independent raw-data sums, classified sums, API output and displayed totals. Confirm the same date range and scope at each layer. If the result cannot be independently established, report the exact missing evidence and mark the affected figures as provisional/unverified. A missing value is not zero.

### 3.4 Required accounting regression scenarios

Run existing `tests/accounting-reconciliation.mjs` and any other relevant suites. Add targeted cases when new defects are found. Depending on the affected calculation, include:

- Calendar-year boundaries, first/last dates, a salary cycle crossing New Year, a mid-month history start, missing January data, a prior year and current-year as-of dates.
- Multiple shared accounts, excluded private accounts, historical savings designation changes, paired/unpaired internal transfers and cross-boundary contributions.
- Salary, approved income sources, unknown receipts, gifts, savings deposits/withdrawals, loan disbursement and repayment, refunds, and recurring vs booked payments.
- Duplicate/conflicting imports, pending/future-dated movements, incomplete coverage, unknown vs zero, negative balances and cent rounding.
- Agreement between summary, detail, history, budget and export for matching definitions and scopes. Switching budget month or tabs must not change YTD values.
- Planning remains a scenario tool: moving spending or savings assumptions must affect projections, not rewrite historical actuals or raw balances.

**Example independent fixture:** opening balance 1,000 kr.; salary +10,000; gift +500; actual spending −3,000; transfer 2,000 between two included accounts (both sides present). Expected recognized income 10,000, expenses 3,000, other receipts 500, rådighedsbeløb 10,500, subtotal after savings/consumption 7,500, net bank movement +7,500, Årets resultat / closing balance 8,500. If the 2,000 transfer is into the designated savings account, the classified subtotal is 5,500 but the shared bank movement and Årets resultat remain 7,500 and 8,500. An additional loan receipt of 20,000 changes the bank movement/closing balance, not recognized income or the classified subtotal. Tests must assert independent expected figures and distinguish observed balances from reconstructed ones.

## 4. UI/UX — mandatory design and verification gate

**Before any interface or user-experience work, read [`docs/UI-UX-Playbook.md`](docs/UI-UX-Playbook.md) in full.** It is the repository's mandatory design brief (second edition, 13 December 2026). If it is missing or inaccessible, obtain the approved file before proceeding with interface changes. Do not replace consultation with a generic design checklist. Apply the playbook's review, task and responsive/accessibility requirements to the actual change.

For Learn2Count specifically:

- Start with the decision the owner is trying to make. Give the primary answer clear hierarchy; group the relevant comparison figures nearby. In Historik, preserve the distinction between annual financial performance, historical cash movement and current bank saldo.
- Keep the interface Danish, concise and self-explanatory. Use consistent familiar terminology and explicit dates/scope where necessary. Avoid unnecessary explanatory microcopy, competing KPIs, repetitive captions, nested cards, gratuitous gradients and technical labels on the primary screen.
- Reveal secondary accounting detail and diagnostics on demand through discoverable, accessible controls. Never hide material uncertainty, an active filter, errors or information needed to interpret the main result. Preserve useful functionality rather than deleting detail to make a screenshot look cleaner.
- Use existing typography, spacing and visual identity. Align numbers, use tabular numerals, preserve signed red expenses and meaningful contrast. Remove negative zero. Unknown/unavailable values must not look like zero; don't imply success with misleading color.
- Preserve useful tab data, loading state, selected period, edits and scroll context. Independent navigation must remain available during sync; protect against stale responses and duplicate actions.

**Required pre-release UI evidence:** Inspect a populated rendered screen, not just code or a design description. Check phone and desktop and sweep 320, 390, 768 and 1440 CSS px when applicable. Exercise relevant disclosure, navigation, refresh, loading/empty/error states, dark/light themes, keyboard focus, touch, long labels and large or negative amounts. Check for clipping, overflow, redundant rows and hierarchy. Compare before/after and inspect the nearest affected view. Use synthetic data for shared screenshots. Record the actual viewport/state tested, not a claimed test based on inspecting CSS alone.

**Exit condition:** The interface answers the intended task at a glance and remains usable without the owner having to perform arithmetic or interpret the engine. Fix observed issues and retest. If rendering or a required interaction test is unavailable, state the gap and do not mark the visual gate passed.

## 5. Vercel deployment discipline (mandatory)

Excessive Vercel deployments must be avoided. Learn2Count previously exhausted the daily deployment allowance after 100 deployments on 7 December 2026. A deployment is a release operation, not a way to test each small edit.

- Aim for **one Vercel deployment per completed development batch**. Do not deploy individual fixes, intermediate edits, version-number changes or documentation changes separately.
- A push to a connected Git branch can trigger a production or preview deployment. Check the project's Git deployment settings before pushing; a development branch is not automatically exempt from deployment quotas.
- Group related frontend, backend, documentation and version changes into one tested release commit or one atomic push where possible. If tools support multi-file commits, use them rather than sequential writes to the production branch.
- Test and review changes locally or in a non-deploying workspace first. Do not use production builds as a syntax checker or debugging loop.
- Backend-only or documentation-only changes should not trigger a Vercel frontend build. Use a verified deployment-skip mechanism or a properly configured non-deploying branch/workflow. Do not assume a skip marker works without verification.
- Never repeatedly redeploy the same commit, trigger redundant manual builds after an automatic build, or force a deployment merely to check whether a quota has reset.
- Check recent deployment history and current plan limits before releasing. If Vercel reports a rate limit, stop deployment attempts, preserve the tested changes and report the blocker. Do not upgrade the plan, bypass limits, or change billing without the owner's explicit approval.
- A second deployment in the same development batch is justified only by a concrete release-blocking defect or necessary recovery. Diagnose and test the fix before attempting it. Document any exception.
- Preserve Git history and a safe rollback path. Avoid direct production pushes for behavioral changes when a tested PR is feasible. A draft PR is not a completed release. Never merge over concurrent work or disable required checks to get a fix live.

## 6. Verification and honest handoff

Keep these evidence levels separate:

| Level | What it establishes |
| --- | --- |
| Source inspected | A plausible or confirmed code-level cause; not proof of deployed behavior. |
| Synthetic test passed | The specific tested inputs satisfy expected behavior; not proof of actual household figures. |
| Rendered preview tested | The specified visual state and interaction worked in that preview; not proof of authenticated production. |
| Deployment verified | The exact revision is active on the relevant service; not proof of correctness. |
| Real-data verification | An authorized, current bank/audit dataset for the matching revision, dates and account scope was independently checked against the actual output. |

Never claim a test, render, reconciliation, production status or live-data check that was not actually performed. A stale audit, a screenshot, passing CI or an encrypted database record is not a replacement for live-data verification. Do not infer inaccessible values or bypass encryption/access controls to obtain them. If a fresh audit is needed, request it once with a precise reason. Do not assert full verification until the evidence exists.

If a critical gate fails, stop release or use a tested rollback if necessary and authorized. If synthetic verification is complete but private live verification is unavailable, distinguish the limitation explicitly; release only within the agreed risk and authorization, never under a claim that the real financial outcome is verified. For a financial change with a known unresolved discrepancy, do not release it as a fix.

Handoff briefly: what changed and why; what remains unchanged; exact checks performed and results; commit/PR and actual deployment state; unresolved assumptions, discrepancies and blockers; next concrete action if needed. No filler, invented confidence, unnecessary analysis features or promises of work not done.

## 7. Mandatory pre-release checklist

Use the repository PR template when applicable; record evidence with each checked item. Mark irrelevant items N/A with a reason, not as passed.

- [ ] Read AGENTS.md; task contract, scope, reproduction and root cause established.
- [ ] Gate 0 (ASK): meaningful uncertainties were clarified with the owner before affected implementation; resolved decisions and any explicitly delegated choices are documented. No unresolved material assumptions.
- [ ] Expected behavior and independent acceptance examples defined before implementation.
- [ ] Relevant shared consumers, privacy boundaries and current branch/deployed versions checked.
- [ ] Financial definitions, date/account scope and classification rules preserved or explicitly updated; independent reconciliation and relevant regression tests pass (financial changes).
- [ ] Read the current UI/UX playbook before any interface work; rendered responsive and interaction review completed (UI/UX changes).
- [ ] Relevant failure, loading, persistence and neighboring workflows tested; no unaddressed regressions.
- [ ] Full diff reviewed; latest target branch reconciled; test evidence is truthful and remaining limitations are disclosed.
- [ ] Changes batched, deployment allowance and automatic triggers checked; no unnecessary builds; rollback path known.
- [ ] Exact release revision and relevant service status verified after publishing; live-data verification status reported separately.

**Default rule: understand first, ASK when in doubt, define precisely, fix the root cause, test independently, review visually, deploy once, verify honestly.**
