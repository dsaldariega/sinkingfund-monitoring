# Sinking Fund Monitoring — Web Application

The frontend is being migrated from the legacy DLMSF web client to the Sinking Fund Monitoring product.

The **repository root [README](../README.md)** is the source of truth for product scope, architecture, data ownership, workspace/fiscal-year rules, backup strategy, migration phases, and development workflow. Keep this file focused on frontend-specific implementation notes.

## Current status

The administrator Dashboard, Members, Payments, Loans, and Audit routes now use the workspace-scoped IndexedDB console. The Express backend has been removed. The legacy Supabase sign-in and shell profile lookup remain temporarily while administrator authentication is migrated.

The persistence foundation is in `lib/db/`: `indexed-db.ts` defines the versioned database and workspace-scoped stores, `workspaces.ts` provides workspace operations, and `fiscal-years.ts` provides fiscal-year settings, Bronze/Silver/Gold tier configuration, member assignments, activation, and closure. Activation assigns existing unassigned members to the first enabled tier and validates head caps and the fiscal-year head pool in the same transaction. The administrator routes now call the workspace-scoped repositories. Legacy Supabase authentication and unrelated legacy API dependencies remain until their replacement is completed and verified.

## Target frontend architecture

- Next.js, React, and TypeScript.
- Google Sign-In for one administrator/custodian.
- IndexedDB as the primary/live financial database in the administrator's browser.
- Multiple independent workspaces, with strict `workspaceId` scoping.
- Workspace-scoped fiscal years, including Bronze/Silver/Gold tier rules.
- User-authorized Google Drive backup and restore; Drive is not the live database or automatic synchronization.
- Monthly CSV reporting exports, separate from complete workspace backups.
- No member login or hosted financial database in the target product.

## Local development

From the repository root:

```sh
npm --prefix frontend install
npm --prefix frontend run dev
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run test
npm --prefix frontend run check
npm --prefix frontend run build
```

The app runs as a standalone Next.js frontend. Remaining Supabase authentication configuration is still required until the administrator sign-in migration is complete.

## Implementation rules

1. Keep all financial records scoped to a workspace.
2. Include fiscal-year attribution on records that belong to a fiscal year.
3. Store money as integer minor units (for example, centavos), not JavaScript floating-point currency values.
4. Keep persistence and domain rules out of React components.
5. Validate backup data and relationships before restore.
6. Never describe browser-only Google Sign-In as server-enforced authorization or IndexedDB as encrypted by default.
7. The legacy Express backend has been removed. Remove remaining Supabase authentication/API dependencies only after their replacement is implemented and verified.
8. Do not wholesale merge `main` into `dev`; port required fiscal-year behavior selectively and test it.


## Persistence modules

- `lib/db/indexed-db.ts` — IndexedDB schema and low-level access helpers.
- `lib/db/workspaces.ts` — workspace create, list, update, and archive operations.
- `lib/db/fiscal-years.ts` — workspace-scoped fiscal-year operations and default tier initialization.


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
- Frontend scripts: `typecheck` (TypeScript), `lint` (ESLint), `test` (Playwright), and `check` (all three). CI installs Chromium, runs `npm run check`, then runs the production build.
- The Express backend has been removed. Supabase authentication/profile integration remains temporarily; this phase does not claim that migration is complete.

**Verification:** changes were authored through the GitHub repository interface. A local install, typecheck, lint, Playwright run, and production build have not been executed in this environment. Run `npm ci`, `npm run check`, and `npm run build` in `frontend` before release.


## Root npm scripts

Run commands from the repository root. The root package scripts forward to `frontend`:

- `npm run dev` — start Next.js development server.
- `npm run build` — build the production frontend.
- `npm run start` — start the production frontend.
- `npm run typecheck` — run TypeScript checks.
- `npm run lint` — run ESLint.
- `npm run test` — run Playwright tests.
- `npm run check` — run typecheck, lint, and tests.

Install root and frontend dependencies with `npm ci` and `npm ci --prefix frontend` respectively.
