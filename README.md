# Sinking Fund Monitoring

A web-based application for an administrator/custodian to manage sinking-fund workspaces, members, contributions, loans, repayments, fiscal years, reports, and audit history.

> **Product principle:** The administrator owns the data; the application provides the tools to manage it.

This repository currently contains an earlier DLMSF implementation. The target architecture described below is the agreed direction for the ongoing migration. Existing screens and business rules will be migrated in phases; documentation of the target architecture does not mean every feature is already implemented.

## Product scope

- **Web application only.** Mobile/Android work is out of scope until the web application is ready.
- **One administrator/custodian** manages their own workspaces. There are no member accounts, member sign-ins, invitations, or additional administrators in the initial release.
- **Multiple workspaces** can be created by the administrator. Each workspace is an independent group with its own members, contributions, loans, repayments, fiscal years, settings, reports, and audit history.
- **Google Sign-In** is used for administrator access.
- **IndexedDB** in the administrator's browser is the primary/live application database.
- **Google Drive** is an optional administrator-owned destination for complete workspace backup and restore. It is not the live database and does not provide automatic cross-device synchronization.
- **CSV exports** are available for periodic reporting and are separate from full backup files.

## Target architecture

| Area | Direction |
|---|---|
| Web framework | Next.js + React + TypeScript |
| Primary persistence | Browser IndexedDB |
| Authentication | Google Sign-In for the single administrator |
| Backup and restore | User-authorized Google Drive files/folders |
| Reporting exports | CSV, including monthly exports |
| Financial API/database | No hosted financial database in the target architecture |
| Mobile | Out of scope for the current web migration |

### Data ownership and privacy

Financial records remain in the administrator's browser profile. The application is not intended to host or access customers' financial records on a central database.

IndexedDB is browser-local storage. It does not automatically synchronize between devices, and it is not encrypted by default. Anyone with sufficient access to the same browser profile or device may be able to inspect or alter local data. Google Sign-In can gate the application experience, but in a browser-only application it is not server-enforced authorization and must not be described as protection against a technically capable local user. Do not claim absolute privacy or tamper-proof security.

Google Drive access is optional and user-authorized. Backups should be versioned, validated before restore, and scoped to the selected workspace. Credentials and OAuth client secrets must never be committed. A future client-side encryption/passphrase option may be evaluated separately; it is not a prerequisite for the initial IndexedDB implementation.

## Workspace and fiscal-year model

Every business record must belong to a workspace. Repository operations must always be scoped by the active `workspaceId`; data from one workspace must never appear in another.

Each workspace has its own:
- Members and registered head counts.
- Contribution rules and collection settings.
- Loans, loan repayments, and loan terms.
- Fiscal years and fiscal-year settings.
- Reports, exports, and audit history.

Fiscal years are **workspace-scoped**, not global. Preserve the existing fiscal-year capabilities and business rules during migration, including:
- Creating, activating, closing, and deleting fiscal years with appropriate safeguards.
- Assigning members to a fiscal year.
- Bronze, Silver, and Gold tiers and their related head-allocation rules.
- Tier-based eligibility and loan limits.
- Fiscal-year attribution for financial records and audit events.
- Fiscal-year reporting/export and any approved retention or purge workflows.

Fiscal-year deletion or purge is destructive. It must require clear confirmation, explain the effect, and encourage a current backup before proceeding. Do not port database-specific SQL/RLS implementation as application logic; express the relevant domain rules in TypeScript and enforce them in the application data layer.

## Core financial workflows to preserve

The existing DLMSF application contains workflows that must be retained and adapted to workspace settings:

### Contributions

- Weekly sinking-fund contributions are calculated per registered head.
- The existing default is PHP 50.00 per head per week; this must become a workspace-configurable setting rather than a global hard-coded constant.
- Collection weeks start on Sunday.
- Administrators can record full or partial contributions.
- Bulk weekly generation records only the remaining amount due and prevents duplicate collection for the same member and week.
- Contribution records and related audit events must retain workspace and fiscal-year attribution.

### Loans and repayments

- Administrators can create and manage loans.
- Preserve existing loan calculation behavior while moving interest, penalty, due-date, and duration rules into workspace-specific settings where appropriate.
- Record repayments against the correct loan.
- Loan, repayment, eligibility, and tier rules must be evaluated within the active workspace and fiscal year.
- Do not mix balances or financial records between workspaces or currencies.

### Audit history

Maintain an append-only, traceable history for important actions, including member changes, contributions, loan creation/updates, repayments, fiscal-year operations, imports, exports, backup/restore events, and destructive actions. Audit entries must be associated with the relevant workspace and, where applicable, fiscal year.

## Data model direction

The initial IndexedDB design should include stores or equivalent repositories for:

- `workspaces`
- `fiscalYears`
- `members`
- `tierSettings`
- `memberFiscalYears`
- `contributions` / `payments`
- `loans`
- `loanRepayments`
- `auditLogs`
- `workspaceSettings`
- `backupMetadata` (if needed for local backup history)

All workspace-owned records should include a `workspaceId`. Financial records should also include a `fiscalYearId` when they belong to a fiscal year. Use stable IDs, timestamps, explicit currency values, and schema-versioned migrations. Avoid floating-point arithmetic for money; use integer minor units (for example, centavos) or a carefully defined decimal representation.

The final store layout and indexes should be confirmed against the existing domain types and workflows before implementation. Do not create a second competing persistence layer.

## Backup, restore, and CSV exports

### Full workspace backup

A full backup is a portable, versioned snapshot of the selected workspace and all records required to restore it, including its members, fiscal years, settings, financial records, and audit history. Backup and restore must:
- Be explicitly initiated by the administrator.
- Use normal, user-visible files/folders in the administrator's Google Drive.
- Validate format version, workspace identity, record relationships, and data integrity before applying a restore.
- Clearly explain whether restore replaces or merges data. The initial restore behavior should be explicit and predictable; never silently merge conflicting financial records.
- Preserve IDs and relationships where appropriate and prevent cross-workspace imports.

Manual device-based export/import should remain possible even when Google Drive is not connected.

### Monthly CSV exports

CSV exports are reporting outputs, not full backups. Provide separate, clearly named exports for relevant monthly information, such as contributions, loans, repayments, financial summaries, and audit activity. Include date range, workspace, fiscal year, and currency context in exported data where applicable.

## Migration approach

The current repository is an earlier monorepo with a Next.js frontend, Express backend, and Supabase integration. The current frontend depends on API requests, so removing the backend or Supabase before replacing those dependencies would break the application.

Migrate incrementally:

1. **Document and baseline:** keep this README aligned with approved product decisions; inspect existing types, API contracts, calculations, and workflows.
2. **Domain and persistence foundation:** define workspace-scoped TypeScript domain models, IndexedDB schema/versioning, repositories, and tests.
3. **Business rules:** port contribution, loan, repayment, fiscal-year, tier, eligibility, and audit rules into tested TypeScript services.
4. **Authentication and workspace shell:** add administrator Google Sign-In and workspace selection/management without implying server-enforced security.
5. **Feature migration:** migrate dashboard, members, contributions, loans, repayments, reports, and audit screens from API calls to repositories.
6. **Backup and exports:** implement validated workspace backup/restore and monthly CSV exports.
7. **Retirement of legacy services:** remove Express/Supabase dependencies only after no active web feature relies on them and the replacement has been verified.

Keep the existing web UI where practical and migrate the data layer underneath it. Do not wholesale merge the diverged `main` branch into `dev`; selectively port and test relevant fiscal-year business rules. Preserve historical source code until the replacement is verified.

## Development

The repository is currently being migrated. Check the relevant package scripts and environment examples before running commands; the legacy frontend/backend setup may still require its existing services until the migration is complete.

Typical current frontend commands (run from the repository root):

```sh
npm --prefix frontend install
npm --prefix frontend run dev
npm --prefix frontend run lint
npm --prefix frontend run build
```

Do not add real credentials or local environment files to version control. Keep OAuth configuration limited to the required public client configuration; never expose a client secret in browser code.

## Project workflow

- Work on the existing `dev` branch for implementation unless explicitly agreed otherwise.
- Avoid creating extra branches or merging `main` wholesale.
- Keep changes focused and phased; prefer one coherent commit per phase.
- Before considering the web migration complete, run the available lint, typecheck, test, and production-build checks and resolve failures.
- Update this README whenever an approved architecture or product decision changes.

## Current implementation status

The README describes the **target architecture and migration requirements**. The repository still contains legacy DLMSF frontend/backend/Supabase code at the start of this migration. Treat individual features as complete only after their replacement is implemented and verified.


## Implementation progress

The initial browser-persistence foundation is now present on `dev`:

- `frontend/lib/db/indexed-db.ts` defines the versioned IndexedDB schema and workspace-scoped stores.
- `frontend/lib/db/workspaces.ts` provides workspace create, list, update, and archive operations.
- `frontend/lib/db/fiscal-years.ts` provides workspace-scoped fiscal-year listing, active-year lookup, creation (active or draft), metadata/settings updates, tier configuration, member assignments, activation, and closure.
- Fiscal-year creation writes the default Bronze, Silver, and Gold settings in the same IndexedDB transaction. Custom tier and head/retention settings can be supplied at creation.
- Activation checks for another active year, chooses the first enabled tier for unassigned existing members, and creates those assignments in the same transaction as activation. Head caps and total-head limits are checked before assignments are written.
- Tier editing is restricted to draft fiscal years. Create a draft with `activate: false` when tier settings need to be customized before activation. Assignments validate workspace membership, tier availability, per-member limits, and the fiscal-year head pool.
- These repositories are not yet connected to the legacy screens; Express and Supabase remain in place until screen migration is complete.

Phase 3 completed the contribution, loan, repayment, settings, and audit domain services. Phase 4 now connects the first administrator workflows to IndexedDB; local checks and the remaining authentication/backup/reporting migration are still outstanding.

### Phase 3 — financial domain services

The first financial-domain services are now implemented in TypeScript over IndexedDB:

- `frontend/lib/db/contributions.ts` provides Sunday-week summaries, partial/full contribution recording, and bulk generation of each assigned member's remaining weekly due.
- Weekly contribution rate is workspace-configurable through `workspaceSettings.settings.weeklyContributionPerHeadMinor`; the legacy default remains PHP 50 per allocated head (5,000 minor units).
- Contribution and audit records are written in the same IndexedDB transaction.
- `frontend/lib/db/loans.ts` provides loan quotes, tier-based eligibility checks, loan creation, fund-availability checks, and repayments.
- Legacy loan defaults are preserved: minimum PHP 500, PHP 500 increments, supported terms of 1, 2, 3, 4, 5, 6, 9, 12, 18, and 24 months, and flat simple interest at 5% per month. The rate can be overridden through `workspaceSettings.settings.loanMonthlyInterestRatePercent`.
- Loan and repayment records, plus their audit events, are written atomically. Loan eligibility checks the member's fiscal-year tier and prevents a second outstanding loan.

All financial operations are workspace- and fiscal-year-scoped and use integer minor currency units. This phase adds domain services only; screens, CSV exports, and full end-to-end verification remain later work.

**Verification note:** these changes were authored through the GitHub repository interface. No local TypeScript build, lint run, or browser/IndexedDB tests have been executed in this environment. Review and run the frontend checks before treating the services as verified.

#### Phase 3 continuation — policy settings, tier loan limits, and audit history

- `frontend/lib/db/workspace-settings.ts` provides validated, workspace-specific weekly contribution and monthly loan-interest settings, preserving the other workspace settings when updated.
- `frontend/lib/db/audit.ts` provides newest-first, workspace-scoped audit history with fiscal-year, action, entity, date, and pagination filters.
- Contribution writes re-check the current weekly paid amount inside the same serialized IndexedDB read/write transaction as the insert. Bulk generation also checks all active members are assigned and only generates each remaining balance.
- Weekly contribution dates must fall within the selected fiscal year.
- Loan eligibility now applies the fiscal-year tier's contribution basis: member contributions for Bronze/Silver by default, and total fiscal-year contributions for Gold by default. Explicit `loanLimitMode` values `member_contribution` and `total_contribution` override those defaults.
- Loan creation rechecks outstanding-loan, tier-limit, and available-fund constraints inside one read/write transaction. Repayments re-read the loan and current repayment total inside their write transaction to prevent concurrent overpayment.
- Available funds are calculated from fiscal-year contributions plus repayments received, less the principal of loans that remain unsettled. Active loan principal is reserved until the loan is paid, rejected, or cancelled.

This completes the Phase 3 domain-service scope. It does not yet include screens or automated test results; the services still require local typecheck, lint, and browser-level verification.
- Additional read APIs include paginated contribution history, the fiscal-year loan portfolio, and per-loan repayment history.


### Phase 4 — administrator UI integration

The first IndexedDB-backed administrator UI is connected on `dev`: workspace selection/create/archive, fiscal-year draft creation/activation/closure, member registration/status, weekly contribution recording and bulk due generation, loan creation and repayments, workspace financial settings, and recent audit history. Dashboard, Members, Payments, Loans, and Audit routes share the workspace-scoped console. Member create/update operations write audit events. Financial amounts are converted to integer minor units before repository calls.

Frontend checks are standardized as `npm run typecheck`, `npm run lint`, `npm run test` (Playwright), and `npm run check` (all three); CI runs checks before the production build. This phase was authored through the GitHub repository interface only. No local TypeScript, lint, browser test, or production build result is available yet. Supabase authentication and remaining legacy API/backend files are retained until their migration is separately completed.
