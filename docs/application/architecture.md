# Application Architecture and Data Boundaries

## Product and operating model

Sinking Fund Monitoring is a web-only, administrator-operated application for Philippine sinking fund groups. It uses Next.js, React, TypeScript, Tailwind CSS, and browser IndexedDB. It does not currently provide member sign-in, user accounts, role-based access control, multi-user collaboration, or a hosted financial database.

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

Vercel Analytics and Speed Insights are included for aggregate page-view/visitor and performance reporting. The application is not intended to send financial records, group/member names, IDs, balances, or form contents to analytics.

## Future AI boundary

An AI integration would add an external provider request path that does not exist today. The intended design is a Next.js server-side API route with provider credentials stored only in server environment variables. The browser should run narrow, read-only, workspace-scoped queries and send only the minimum verified context needed for a response.

The model must not receive unrestricted IndexedDB access, complete backups, arbitrary database tools, or mutation capabilities. Before launch, disclose the external provider data flow and implement minimization, rate limiting, cost controls, and failure handling.
