# Learn2Count — Mandatory Development & Work Efficiency Guidelines

**Read this file in full before every development task, including follow-up patches, bug fixes, automated work and release attempts.** These guidelines apply to humans and coding agents working on this repository.

## 1. Vercel deployment discipline (mandatory)

Excessive Vercel deployments must be avoided. Learn2Count previously exhausted the daily deployment allowance after 100 deployments on 7 December 2026. A deployment is a release operation, not a way to test each small edit.

- Aim for **one Vercel deployment per completed development batch**. Do not deploy individual fixes, intermediate edits, version-number changes or documentation changes separately.
- A push to a connected Git branch can trigger a production or preview deployment. Check the project's Git deployment settings before pushing; a development branch is not automatically exempt from deployment quotas.
- Group related frontend, backend, documentation and version changes into one tested release commit or one atomic push where possible. If tools support multi-file commits, use them rather than sequential writes to the production branch.
- Test and review changes locally or in a non-deploying workspace first. Do not use production builds as a syntax checker or debugging loop.
- Backend-only changes should not trigger a Vercel frontend build. Use a verified deployment-skip mechanism or a properly configured non-deploying branch/workflow. Do not assume a skip marker works without verification.
- Never repeatedly redeploy the same commit, trigger redundant manual builds after an automatic build, or force a deployment merely to check whether a quota has reset.
- Check recent deployment history and current plan limits before releasing. If Vercel reports a rate limit, stop deployment attempts, preserve the tested changes and report the blocker. Do not upgrade the plan, bypass limits, or change billing without the owner's explicit approval.
- A second deployment in the same development batch is justified only by a concrete release-blocking defect or necessary recovery. Diagnose and test the fix before attempting it. Document any exception.

## 2. Required development workflow

1. **Read and inspect.** Read this file, inspect the latest repository state and relevant existing logic, and identify the intended behavior. Verify current live versions where relevant.
2. **Plan the batch.** Group related work; avoid unnecessary refactoring, duplicate features, new tabs and repeated tool calls. Decide what actually needs a frontend release, a backend release or neither.
3. **Implement and test before publishing.** Use representative synthetic fixtures and regression tests, validate frontend script syntax, and check affected accounting logic and UI states. Do not claim tests were performed if they were not.
4. **Review the entire diff.** Preserve existing approved features, privacy rules, historical adjustments, and unrelated changes. Verify backward compatibility between the currently live frontend and a changed backend.
5. **Publish once.** Commit the tested batch, including any version change, and release only the affected services. Preserve Git history and use a safe rollback path. Do not trigger a second Vercel build merely because the first is still building.
6. **Verify and report.** Confirm the deployed commit and production status. Distinguish committed code, active Supabase code, and the live Vercel frontend. Report failed checks, limitations, and whether real bank-data testing remains outstanding.

## 3. Accounting and product safeguards

- Correctness takes priority over release speed. Do not change real bank transactions, invent missing balances, silently force a historical result to match a bank balance, or add arbitrary accounting corrections.
- Use actual booked bank balances for current saldo and shared savings. Keep both excluded private accounts out of the shared calculation. Historical results and forecasts are separate concepts.
- Keep interface changes simple. Respect the owner's decisions about hidden or parked features, including card identification and unusual-spending detection.
- Do not expose credentials, bank data, transaction identifiers, or private purchases in logs or test fixtures.
- Avoid destructive changes, unnecessary database migrations and scope expansion. An emergency correctness or security fix may justify an extra release, but still requires focused testing and a documented reason.

## 4. Pre-release checklist

- [ ] Read AGENTS.md before starting.
- [ ] Changes are batched and the latest code has been reviewed.
- [ ] Relevant tests pass; untested areas are identified.
- [ ] No unnecessary frontend deployment is triggered by backend-only or documentation changes.
- [ ] Deployment allowance and automatic Git triggers have been checked.
- [ ] One intended release is sufficient, or an exception is documented.
- [ ] Production status and exact release commit are verified before calling the release live.

**Default rule: develop in batches, test first, deploy once.**
