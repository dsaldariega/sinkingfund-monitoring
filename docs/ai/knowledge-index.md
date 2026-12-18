# AI Knowledge Index

Use this index to locate verified application knowledge. Implementation paths are the primary verification targets; documents explain behavior in administrator-friendly language.

| Topic | Knowledge document | Implementation sources |
|---|---|---|
| Application purpose, architecture, data boundaries | [Architecture](../application/architecture.md) | `app/layout.tsx`, `app/(system)/layout.tsx`, `lib/db/indexed-db.ts` |
| Main navigation and screens | [Workflows](../application/workflows.md) | `components/layout/Header.tsx`, `components/workspaces/AdminWorkspaceConsole.tsx`, `app/(system)/*/page.tsx` |
| Group setup and policy fields | [Business rules](../application/business-rules.md) | `components/workspaces/GroupSetupWizard.tsx`, `lib/db/group-configuration.ts`, `lib/db/workspaces.ts` |
| Fiscal-year lifecycle | [Workflows](../application/workflows.md), [Business rules](../application/business-rules.md) | `lib/db/fiscal-years.ts`, `components/workspaces/AdminWorkspaceConsole.tsx` |
| Contributions | [Workflows](../application/workflows.md), [Business rules](../application/business-rules.md) | `components/tabs/Contributions.tsx`, `lib/db/contributions.ts` |
| Loans and repayments | [Workflows](../application/workflows.md), [Business rules](../application/business-rules.md) | `components/tabs/Loans.tsx`, `lib/db/loans.ts`, `lib/db/loan-calculations.ts` |
| Members and tiers | [Workflows](../application/workflows.md), [Business rules](../application/business-rules.md) | `components/tabs/Members.tsx`, `lib/db/members.ts`, `lib/db/fiscal-years.ts` |
| Distribution | [Workflows](../application/workflows.md), [Business rules](../application/business-rules.md) | `components/workspaces/SinkingFundDistribution.tsx`, `lib/db/distributions.ts` |
| Audit history | [Workflows](../application/workflows.md) | `components/tabs/GroupRulesAndAuditTrail.tsx`, `lib/db/audit.ts` |
| Backups and restore | [Architecture](../application/architecture.md), [Workflows](../application/workflows.md) | `lib/db/workspace-backup.ts`, `lib/google-drive.ts`, `components/workspaces/AdminWorkspaceConsole.tsx` |
| Demo Space | [Workflows](../application/workflows.md) | `lib/db/sample-workspace.ts`, `components/workspaces/AdminWorkspaceConsole.tsx` |
| Known gaps and unsupported options | [Known limitations](../application/known-limitations.md) | Relevant implementation sources listed in that document |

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
