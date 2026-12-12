# Sinking Fund Monitoring — Web Application

The application is being migrated from the legacy DLMSF web client to the Sinking Fund Monitoring product.

The **repository root [README](../README.md)** is the source of truth for product scope, architecture, data ownership, workspace/fiscal-year rules, backup strategy, migration phases, and development workflow. Keep this file focused on application implementation notes.

This repository is the web-only Sinking Fund Monitoring application. The legacy Node/Express backend has been removed; active development and runtime commands run directly from the repository root. Authentication is not required; the app opens directly for the administrator.

The administrator Dashboard, Members, Payments, Loans, and Audit routes now use the workspace-scoped IndexedDB console. The legacy sign-in, profile lookup, and API-backed notification flows have been removed. The app uses a single administrator interface backed by IndexedDB.

The persistence foundation is in `lib/db/`: `indexed-db.ts` defines the versioned database and workspace-scoped stores, `workspaces.ts` provides workspace operations, and `fiscal-years.ts` provides fiscal-year settings, Bronze/Silver/Gold tier configuration, member assignments, activation, and closure. Activation assigns existing unassigned members to the first enabled tier and validates head caps and the fiscal-year head pool in the same transaction. The administrator routes now call the workspace-scoped repositories. The legacy Supabase authentication and API dependencies have been removed. Google Drive backup/restore is planned as an optional workspace-level integration.

## Application architecture

- Next.js, React, and TypeScript.
- No application login. Google Drive is an optional, user-authorized backup/restore connection.
- IndexedDB as the primary/live financial database in the administrator's browser.
- Multiple independent workspaces, with strict `workspaceId` scoping.
- Workspace-scoped fiscal years, including Bronze/Silver/Gold tier rules.
- User-authorized Google Drive backup and restore; Drive is not the live database or automatic synchronization.
- Monthly CSV reporting exports, separate from complete workspace backups.
- No member login or hosted financial database in the target product.

## Local development

Copy `.env.example` to `.env.local` when preparing Google Drive integration. Set `NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` to a Google OAuth 2.0 **Web application** client ID. Enable the Google Drive API and add the local/deployed application origins to the OAuth client's Authorized JavaScript origins. The browser app must not contain a client secret. The variable is a configuration placeholder for the future Drive connection; the Connect/backup/restore flow is not implemented yet.


Financial records remain in the administrator's browser profile. The application is not intended to host or access customers' financial records on a central database.

IndexedDB is browser-local storage. It does not automatically synchronize between devices, and it is not encrypted by default. Anyone with sufficient access to the same browser profile or device may be able to inspect or alter local data. There is no application authentication or server-enforced authorization. Anyone with access to this browser profile can open the app and may inspect or alter its IndexedDB data. Do not claim absolute privacy or tamper-proof security.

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

A full backup is a portable, versioned snapshot of the selected workspace and all records required to restore it, including its members, fiscal years, settings, financial records, and audit history. The workspace is the backup boundary: one backup contains the complete workspace hierarchy and its related records, not just one screen or one fiscal year. If a separate organization entity is introduced beneath a workspace, its records should be included in that workspace snapshot. Backup and restore must:

- Be explicitly initiated by the administrator.
- Use normal, user-visible files/folders in the administrator's Google Drive.
- Validate format version, workspace identity, record relationships, and data integrity before applying a restore.
- Clearly explain whether restore replaces or merges data. The initial restore behavior should be explicit and predictable; never silently merge conflicting financial records.
- Preserve IDs and relationships where appropriate and prevent cross-workspace imports.

Manual device-based export/import should remain possible even when Google Drive is not connected.

### Monthly CSV exports

CSV exports are reporting outputs, not full backups. Provide separate, clearly named exports for relevant monthly information, such as contributions, loans, repayments, financial summaries, and audit activity. Include date range, workspace, fiscal year, and currency context in exported data where applicable.

## Migration approach

The repository is now a single root-level web application. Financial domain operations are being migrated to workspace-scoped IndexedDB repositories. Continue replacing any remaining legacy authentication or API integrations before removing their dependencies.

Continue incrementally:

1. **Document and baseline:** keep this README aligned with approved product decisions; inspect existing types, API contracts, calculations, and workflows.
2. **Domain and persistence foundation:** define workspace-scoped TypeScript domain models, IndexedDB schema/versioning, repositories, and tests.
3. **Business rules:** port contribution, loan, repayment, fiscal-year, tier, eligibility, and audit rules into tested TypeScript services.
4. **Administrator workspace shell:** provide direct access to workspace selection and management without an application login.
5. **Feature migration:** migrate dashboard, members, contributions, loans, repayments, reports, and audit screens from API calls to repositories.
6. **Backup and exports:** implement validated workspace backup/restore and monthly CSV exports.
7. **Google Drive backup and exports:** implement optional Drive connection, validated workspace backup/restore, and monthly CSV exports.

Keep the existing web UI where practical and migrate the data layer underneath it. Do not wholesale merge the diverged `main` branch into `dev`; selectively port and test relevant fiscal-year business rules.

## Development

The repository is a single root-level web application. Run all development commands from the repository root. The root package exposes direct Next.js and project-check commands:

```sh
npm ci
npm run dev
npm run typecheck
npm run lint
npm run test
npm run check
npm run build
npm run start
```

The Express backend has been removed. Supabase authentication and the legacy API client have been removed.

## Implementation rules

- Work on the existing `dev` branch for implementation unless explicitly agreed otherwise.
- Avoid creating extra branches or merging `main` wholesale.
- Keep changes focused and phased; prefer one coherent commit per phase.
- Before considering the web migration complete, run the available lint, typecheck, test, and production-build checks and resolve failures.
- Update this README whenever an approved architecture or product decision changes.

## Current implementation status

The README describes the target architecture and migration requirements. The Express backend has been removed. The application opens directly without login; optional Google Drive backup/restore is a separate integration. Treat individual features as complete only after their replacement is implemented and verified.

## Persistence modules

- `lib/db/indexed-db.ts` — IndexedDB schema and low-level access helpers.
- `lib/db/workspaces.ts` — workspace create, list, update, and archive operations.
- `lib/db/fiscal-years.ts` — workspace-scoped fiscal-year operations and default tier initialization.

- `lib/db/indexed-db.ts` defines the versioned IndexedDB schema and workspace-scoped stores.
- `lib/db/workspaces.ts` provides workspace create, list, update, and archive operations.
- `lib/db/fiscal-years.ts` provides workspace-scoped fiscal-year listing, active-year lookup, creation (active or draft), metadata/settings updates, tier configuration, member assignments, activation, and closure.
- Fiscal-year creation writes the default Bronze, Silver, and Gold settings in the same IndexedDB transaction. Custom tier and head/retention settings can be supplied at creation.
- Activation checks for another active year, chooses the first enabled tier for unassigned existing members, and creates those assignments in the same transaction as activation. Head caps and total-head limits are checked before assignments are written.
- Tier editing is restricted to draft fiscal years. Create a draft with `activate: false` when tier settings need to be customized before activation. Assignments validate workspace membership, tier availability, per-member limits, and the fiscal-year head pool.
- The first administrator screens are connected to these repositories. The optional Google Drive backup/restore integration is tracked separately.

### Fiscal-year repository API

- `listFiscalYears`, `getActiveFiscalYear`, `createFiscalYear`
- `getFiscalYearConfiguration`, `updateFiscalYear`, `updateTierSetting` (draft years only)
- `assignMemberToFiscalYear`, `assignExistingMembersOnActivation`
- `activateFiscalYear`, `closeFiscalYear`

All operations require a workspace ID. Use `createFiscalYear(..., { activate: false })` to configure a draft before activation; otherwise creation retains the legacy immediate-activation behavior. Tier configuration changes are allowed only while the fiscal year is in draft; fiscal-year assignments are stored with both workspace and fiscal-year identifiers.

## Financial domain services (Phase 3)

The IndexedDB financial service layer currently includes:

- `lib/db/contributions.ts`: weekly summaries, partial/full contribution recording, and bulk generation of remaining weekly dues.
- `lib/db/loans.ts`: loan quotes, fiscal-year tier eligibility, available-fund checks, loan creation, and repayment recording.
- Default weekly contribution rate: PHP 50 per allocated head per Sunday collection week. Override with `workspaceSettings.settings.weeklyContributionPerHeadMinor`.
- Default loan policy: minimum PHP 500, increments of PHP 500, terms of 1/2/3/4/5/6/9/12/18/24 months, and flat simple interest of 5% per month. Override with `workspaceSettings.settings.loanMonthlyInterestRatePercent`.
- Financial amounts are stored as integer minor currency units. Contribution, loan, repayment, and audit records are scoped to a workspace and fiscal year.

Phase 4 connects the repositories to the administrator UI. The first UI pass supports workspace selection/create/archive, fiscal-year create/activate/close, member register/status, weekly contributions and bulk due generation, loans/repayments, workspace financial settings, and recent audit history.

### Phase 3 additions

- `lib/db/workspace-settings.ts`: read/update workspace-specific weekly contribution and loan interest settings.
- `lib/db/audit.ts`: paginated audit history with workspace, fiscal year, action, entity, and date filters.
- Contribution and loan writes re-check critical balances inside serialized IndexedDB read/write transactions to reduce cross-tab overpayment and overspending races.
- Weekly contribution collection weeks are restricted to the selected fiscal year. Bulk generation requires every active member to have an FY assignment.
- Loan limits use the assigned tier's contribution basis: Bronze/Silver default to the member's paid FY contributions; Gold defaults to all paid FY contributions. Tier `loanLimitMode` can explicitly select `member_contribution` or `total_contribution`.
- Available fund balance includes contributions and repayments received, less principal reserved by unsettled loans.

Phase 3 domain services are integrated into the first administrator UI in Phase 4. Local automated verification is still pending.

- Additional read APIs: paginated contribution history, fiscal-year loan portfolio, and per-loan repayment history.

### Phase 4 — administrator UI integration

- `components/workspaces/AdminWorkspaceConsole.tsx` is the shared IndexedDB-backed administrator interface used by Dashboard, Members, Payments, Loans, and Audit.
- `lib/db/members.ts` adds workspace-scoped member listing, creation, status changes, and audit entries.
- Financial entry is disabled for non-active fiscal years. Amounts are converted to integer minor currency units before calling repositories.
- Root scripts: `dev`, `build`, `start`, `typecheck`, `lint`, `test`, and `check`. CI installs Chromium, runs `npm run check`, then runs the production build.
- Supabase authentication/profile integration and the Express backend have been removed.

Application checks are standardized as `npm run typecheck`, `npm run lint`, `npm run test` (Playwright), and `npm run check` (all three); CI runs checks before the production build. This phase was authored through the GitHub repository interface only. No local TypeScript, lint, browser test, or production build result is available yet. The app opens directly without login. Optional Google Drive backup/restore is tracked separately.
