# Application Architecture and Data Boundaries

## Product and operating model

PondoTa is a web-only, administrator-operated application for Philippine sinking fund groups. It uses Next.js, React, TypeScript, Tailwind CSS, and browser IndexedDB. It does not currently provide member sign-in, user accounts, role-based access control, multi-user collaboration, or a hosted financial database.

A Sinking Fund Group is represented internally as a workspace. Each workspace has its own members, fiscal years, assignments, contributions, loans, repayments, settings, distributions, and audit history.

## Persistence

The IndexedDB database is named `sinking-fund-monitoring` and currently uses schema version 3. Its object stores are:

- `workspaces`
- `fiscalYears`
- `members`
- `tierSettings`
- `memberFiscalYears`
- `contributions`
- `loans`
- `loanRepayments`
- `auditLogs`
- `workspaceSettings`
- `distributions`

Workspace-owned records carry a `workspaceId`. Repository helpers and business functions should scope reads and writes to that workspace. Many financial records also carry a `fiscalYearId`; code must validate that the fiscal year belongs to the selected workspace and filter records by both identifiers.

Currency is fixed to PHP. Monetary amounts are stored as integer minor units (centavos), not floating-point peso values. Convert to pesos only for display or explicitly formatted output.

## Shared validation and atomic writes

`financial-rules.ts` contains the shared centavo validation, treasury calculation, eligibility, and payment/loan/repayment record and audit preparation. `financial-transaction.ts` scopes the context and rechecks lifecycle, members, policies, and balances while holding the related IndexedDB stores in the same transaction. Loan issuance cannot rely only on an earlier UI preview.

Read-only financial views now use existing fiscal-year IndexedDB indexes for year-owned records instead of loading all years in a workspace. Financial write transactions still read the workspace-wide history needed for unique references and atomic validation. The shared console refresh calculates treasury and loan portfolio from one read-only snapshot; loan repayments and weekly contribution payments are grouped in a single pass. No data schema, amount semantics, or write guards were changed by these read optimizations.

`member-allocation.ts` is shared by ordinary member/assignment writes, FY activation, and demo generation. Fiscal-year creation/activation plans the active roster atomically while retaining all prior assignments. Closed financial records are never automatically migrated.

`head-allocations.ts` resolves effective heads by date, schedules permitted changes from the next Sunday strictly after both today and the FY start, and calculates current/reserved capacity across future change boundaries. An optional `headHistory` on `memberFiscalYears` preserves the opening baseline and previous effective counts; the scalar `allocatedHeads` remains the latest target. Pending metadata returns that latest target and its matching date, excluding the baseline. Contribution summaries and writes resolve heads for their collection week rather than reading that future target directly. The group setting `information.allowHeadChangesDuringActiveFiscalYear` defaults to false, including when absent in legacy records. These optional fields require no IndexedDB version bump or automatic data rewrite.

Demo seed generation calls the same pure validators and record builders and saves one complete group atomically. Once stored, samples use ordinary repositories; only their sample marker and safe management actions distinguish them. Sample reset/clear recheck stored classification in the write transaction.

Object-store primary keys are global `id` values, not `(workspaceId, id)` pairs. Restore therefore validates group ownership and checks primary-key collisions with other groups before atomically replacing one group's records. It preserves an existing group's real/sample classification and retains valid historical snapshots rather than applying new-entry policies to old records. Backup format remains version 1, with explicit compatibility for pre-distribution backups only when no existing payouts would be lost.

## Browser-local implications

- Records are stored in the browser profile and origin where the app is used.
- Localhost, preview deployments, and production domains have separate browser databases.
- Data is not automatically synchronized to a server or another device.
- Clearing browser site data or losing the browser profile can make records unavailable.
- IndexedDB is not encrypted by default.
- There is no application login or authorization boundary protecting the admin console.

Do not describe this architecture as encrypted, cloud-synchronized, multi-user, or centrally backed up.

## Backup and external services

The app supports full-group JSON backup download and optional Google Drive backup/restore. Google Drive is a backup destination, not the live database or an authentication provider. Backups are on-demand; automatic synchronization is not implemented.

Local JSON restore reads a selected device file in the browser, validates it, and reuses the confirmation and atomic restore repository used by Drive. Settings and the initial empty-group screen expose this path, so recovery does not require an existing group, Google account, or Google client configuration. The group ID inside the backup determines replacement versus addition; other groups remain isolated and archived status is retained.

Vercel Analytics and Speed Insights are included for aggregate page-view/visitor and performance reporting. The application is not intended to send financial records, group/member names, IDs, balances, or form contents to analytics.

## Fast verification

`npm run test:logic` runs Node tests through `tsx` with `fake-indexeddb`, covering real repository paths, rollback/concurrency, money math, fiscal/member invariants, backup round-trips, distribution, and demo isolation without launching a browser. Run typecheck and lint alongside these tests. Use targeted Playwright tests for interactions that need a browser; CI/CD remains on hold and is not an assumed verification gate.

`e2e/release-readiness.spec.ts` exercises the real setup, download, file-picker, confirmation, and restore paths, including a clean browser context and mobile cancellation/error recovery. Its assertions compare stored records without writing fixtures directly into IndexedDB. These tests complement logic coverage; report their execution separately and do not infer a browser pass from typecheck or unit results.

## Future AI boundary

An AI integration would add an external provider request path that does not exist today. The intended design is a Next.js server-side API route with provider credentials stored only in server environment variables. The browser should run narrow, read-only, workspace-scoped queries and send only the minimum verified context needed for a response.

The model must not receive unrestricted IndexedDB access, complete backups, arbitrary database tools, or mutation capabilities. Before launch, disclose the external provider data flow and implement minimization, rate limiting, cost controls, and failure handling.
