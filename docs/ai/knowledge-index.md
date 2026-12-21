# AI Knowledge Index

Use this index to locate verified application knowledge. Implementation paths are the primary verification targets; documents explain behavior in administrator-friendly language.

| Topic | Knowledge document | Implementation sources |
|---|---|---|
| Application purpose, architecture, data boundaries | [Architecture](../application/architecture.md) | `app/layout.tsx`, `app/(system)/layout.tsx`, `lib/db/indexed-db.ts` |
| Main navigation and screens | [Workflows](../application/workflows.md) | `components/layout/Header.tsx`, `components/workspaces/AdminWorkspaceConsole.tsx`, `app/(system)/*/page.tsx` |
| Group setup and policy fields | [Business rules](../application/business-rules.md) | `components/workspaces/GroupSetupWizard.tsx`, `lib/db/group-configuration.ts`, `lib/db/workspaces.ts` |
| Fiscal-year lifecycle | [Workflows](../application/workflows.md), [Business rules](../application/business-rules.md) | `lib/db/fiscal-years.ts`, `components/workspaces/AdminWorkspaceConsole.tsx` |
| Contributions | [Workflows](../application/workflows.md), [Business rules](../application/business-rules.md) | `components/tabs/Contributions.tsx`, `lib/db/contributions.ts`, `lib/db/contribution-status.ts`, `lib/db/financial-rules.ts`, `lib/db/financial-transaction.ts` |
| Loans and repayments | [Workflows](../application/workflows.md), [Business rules](../application/business-rules.md) | `components/tabs/Loans.tsx`, `lib/db/loans.ts`, `lib/db/loan-calculations.ts`, `lib/db/financial-rules.ts` |
| Members, tiers, and active-year head changes | [Workflows](../application/workflows.md), [Business rules](../application/business-rules.md) | `components/tabs/Members.tsx`, `lib/db/members.ts`, `lib/db/fiscal-years.ts`, `lib/db/member-allocation.ts`, `lib/db/head-allocations.ts` |
| Distribution | [Workflows](../application/workflows.md), [Business rules](../application/business-rules.md) | `components/workspaces/SinkingFundDistribution.tsx`, `lib/db/distributions.ts` |
| Audit history | [Workflows](../application/workflows.md), [Known limitations](../application/known-limitations.md) | `components/tabs/GroupRulesAndAuditTrail.tsx`, `lib/db/audit.ts` |
| Reports, CSV exports, backups and restore | [Business rules](../application/business-rules.md), [Architecture](../application/architecture.md), [Workflows](../application/workflows.md), [Known limitations](../application/known-limitations.md) | `components/workspaces/AdminWorkspaceConsole.tsx`, `lib/db/workspace-backup.ts`, `lib/google-drive.ts` |
| Group lifecycle, settings and Demo Space | [Business rules](../application/business-rules.md), [Workflows](../application/workflows.md), [Known limitations](../application/known-limitations.md) | `lib/db/workspaces.ts`, `lib/db/workspace-settings.ts`, `lib/db/sample-workspace.ts`, `components/workspaces/AdminWorkspaceConsole.tsx` |
| Privacy, analytics and terms | [Architecture](../application/architecture.md), [AI response policy](./response-policy.md) | `app/privacy-policy/page.tsx`, `app/terms-of-service/page.tsx`, `app/layout.tsx` |
| Known gaps and unsupported options | [Known limitations](../application/known-limitations.md) | Relevant implementation sources listed in that document |

## Verification targets

- `tests/` contains fast repository tests run with `npm run test:logic`; use them alongside current code to verify fiscal/member rules, cash and loan calculations, contribution date/partial policies, backups, payouts, and demo parity. Passing tests are evidence for their covered cases, not proof of every UI flow.
- New and legacy data have different entry/compatibility rules: new payments restrict dates and partial amounts, while restore preserves valid historical snapshots. Check the relevant branch before describing a saved record as invalid.
- A new FY's marked loan-policy snapshot is authoritative; older unmarked FYs retain the former group-first mode precedence. Always obtain the effective limit through the repository rather than interpreting a tier row alone.
- Active-year head changes are locked unless explicitly enabled during setup. A permitted change is prospective from the next Sunday strictly after both today and the FY start; read effective heads for the requested week and distinguish current use from reserved capacity. The latest scalar may be a pending target; its displayed date must match that latest target, and legacy assignments may have no history.
- Demo scenarios differ in starting state, not in permissions: Active Treasury has outstanding loans; Year-End Ready has settled loans and reached distribution dates. A sample badge is not a bypass.
- Local JSON restore is available from Settings and the empty-group screen and shares Drive's validation/atomic repository. A matching file group ID means replacement, not merging with the selected group. Check `e2e/release-readiness.spec.ts` for focused UI recovery coverage and the actual command result before claiming it passed.
- Historical Overpaid derives from paid exceeding due, while excess is separate from the remaining balance. New group terms match executable calculator terms; backup compatibility for 7/8-month settings does not enable new loans with those terms.

## Live-data query candidates

These are existing read functions that may be wrapped by a future narrow query layer. They are not currently exposed to an AI model.

- Contributions: `getWeeklyContributionSummary`, `getFiscalYearContributionTotals`, `getContributionHistory` in `lib/db/contributions.ts`.
- Loans: `getLoanPortfolio`, `getLoanRepaymentHistory`, `checkLoanEligibility`, `getTreasurySnapshot` in `lib/db/loans.ts`.
- Members: `listMembers` in `lib/db/members.ts`.
- Fiscal years: `listFiscalYears`, `getActiveFiscalYear`, `getFiscalYearConfiguration` in `lib/db/fiscal-years.ts`.
- Distribution: `getSinkingFundDistributionPreview` in `lib/db/distributions.ts`.
- Audit: `getAuditHistory` in `lib/db/audit.ts`.
- Workspaces: `listWorkspaces` in `lib/db/workspaces.ts`.

Before exposing any function, verify its workspace and fiscal-year scoping, output fields, performance, and whether it returns more personal data than the question requires. Add dedicated aggregate/query functions where existing functions return excessive detail. Never expose write functions to the assistant.
