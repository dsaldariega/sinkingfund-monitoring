# Sinking Fund Monitoring

A browser-based administration tool for managing Philippine sinking fund groups, member contributions, loans, repayments, year-end distributions, backups, and audit history.

The application is designed for one administrator/custodian managing multiple independent groups. It is a web application only.

## Contents

- [What the application does](#what-the-application-does)
- [Getting started](#getting-started)
- [Administrator workflow](#administrator-workflow)
- [Main application areas](#main-application-areas)
- [Fiscal-year lifecycle](#fiscal-year-lifecycle)
- [Backups and data safety](#backups-and-data-safety)
- [Demo Space](#demo-space)
- [Current limitations](#current-limitations)
- [Technology and architecture](#technology-and-architecture)
- [Development commands](#development-commands)
- [Repository guide](#repository-guide)

## What the application does

Sinking Fund Monitoring helps an administrator manage group-based pooled savings and lending activity.

Current application areas:

1. **Overview** — group treasury summary and key financial indicators.
2. **Contributions** — member contribution ledger, collection status, payment recording, and bulk generation of remaining weekly dues.
3. **Loans** — loan quote and eligibility review, loan issuance, outstanding balances, and repayment recording.
4. **Sinking Fund Distribution** — year-end member distribution preview and individual payout recording.
5. **Members & Tiers** — member roster, member status, head allocations, and Bronze/Silver/Gold tier assignments.
6. **Audit** — group-scoped history of supported financial and administrative actions.
7. **Demo Space** — isolated sample data for exploring the application.
8. **Settings** — fiscal-year management and selected-group lifecycle/data-management actions, opened from the top bar.

The main navigation includes Overview, Contributions, Loans, Distribution, Members, and Audit. Settings is opened from the top bar rather than taking space in the main navigation. Monthly CSV export is available from the Overview quick actions and Settings; local and Google Drive backup/restore controls remain in Settings. Demo Space is a highlighted workspace-management destination inside the same administrator console shell; it does not duplicate the financial screens.

## Getting started

### Requirements

- Node.js 24 or a compatible supported Node.js release.
- npm.
- A modern browser with IndexedDB support.

### Install and run locally

Clone the repository and install dependencies:

```sh
git clone https://github.com/dsaldariega/sinkingfund-monitoring.git
cd sinkingfund-monitoring
npm ci
npm run dev
```

Open the local URL printed by Next.js (normally `http://localhost:3000`).

There is no application login. The administrator console opens directly. The app stores its operational records in the current browser profile, so use the same browser and profile to continue working with the same local data.

### Google Drive backup configuration (optional)

Google Drive is used only for administrator-authorized backup and restore. It is not the live database, user authentication, or automatic synchronization.

To enable it:

1. Create a Google Cloud project and configure the OAuth consent screen.
2. Enable the Google Drive API.
3. Create an OAuth 2.0 **Web application** client ID.
4. Add the local development origin and deployed application origin to the authorized JavaScript origins.
5. Set the client ID in the environment:

```env
NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID=your-google-oauth-web-client-id
```

The repository includes an `.env.example` file. Restart the development server after changing environment variables.

The browser client ID is public by design. Do not put a Google client secret or other private credential in a `NEXT_PUBLIC_*` variable. Google Drive access is optional; device-based JSON backup and restore remain available without it.


## Production deployment

The application can be deployed to a Next.js-compatible hosting provider. The repository is configured as a standard Next.js application; Vercel is a suitable deployment option.

### Before deploying

Run the release checks from the repository root:

```sh
npm ci
npm run check
npm run build
```

Do not deploy if typechecking, linting, automated tests, or the production build fail. Resolve the failure and rerun the complete checks.

### Deploying with Vercel

1. Push the reviewed, production-ready commit to the repository's production branch (normally `main`).
2. Import `dsaldariega/sinkingfund-monitoring` into Vercel, or open the existing Vercel project connected to this repository.
3. Confirm the project uses the Next.js framework preset and the repository root as its Root Directory.
4. Use `npm ci` for dependency installation and `npm run build` for the build command. Keep the default Next.js output settings.
5. Add production environment variables only when the corresponding integration is enabled. For optional Google Drive backup, set `NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` to the Google OAuth **Web application client ID** and add the production site origin to the OAuth client's authorized JavaScript origins.
6. Deploy and wait for the hosting provider to report a successful build.
7. Open the production URL and complete the post-deployment smoke checks below.

Never add a Google client secret or other private credential to a `NEXT_PUBLIC_*` variable. Google Drive is optional; the application should remain usable with device-based JSON backup and restore when Google Drive is not configured.

### Important: browser data does not move with deployment

The application's operational database is stored in IndexedDB in the browser. Deploying the website does not upload, migrate, or synchronize data from a development browser to the production website.

Browser storage is scoped to the website origin. A production domain therefore has a separate IndexedDB database from localhost, preview deployments, and any previous production domain. Before changing domains or moving an existing group to a new production origin:

1. Open the source application in the browser profile that contains the group data.
2. Export a full-group JSON backup for every group that must be retained.
3. Open the new production URL and confirm the application loads.
4. Restore each backup into the intended production group and verify the restored records.
5. Keep the original backups in a safe location. Do not clear the source browser data until the restored production data has been checked.

A deployment by itself is not a backup. Keep regular off-device backups of important financial records.

### Post-deployment smoke checks

After every production deployment, verify at least:

- The home/console page loads without a blank screen or uncaught browser-console errors.
- A group can be created, selected, and reopened after a page refresh.
- Fiscal-year selection and lifecycle actions behave as documented.
- Member, contribution, loan, repayment, and distribution screens load for the selected group.
- A full-group JSON backup can be exported and validated by restoring it in a safe test context.
- Monthly CSV exports download and contain the expected records.
- Demo Space sample data remains isolated from real groups.
- Google Drive backup/restore works if it has been configured; otherwise, device JSON backup/restore remains available.

Because the application has no login or server-side access control, only deploy it to an origin and device environment that the administrator can protect. Anyone who can access the deployed application in a browser may be able to use its administrative features and browser data.


## Administrator workflow

Use this sequence when setting up a real group.

### 1. Create a Sinking Fund Group

Choose **New Group** and complete the guided setup. The setup covers:

1. Group information and capacity.
2. Contribution policy.
3. Loan rules and calculation settings.
4. Bronze, Silver, and Gold tiers plus eligibility settings.
5. Review the configured group and create it.

The group setup uses Philippine pesos (PHP / ₱). Currency is fixed; there is no currency selector.

The setup configuration includes group member capacity, available heads, contribution amount/frequency/effective date, loan parameters, and tier policies. Some advanced settings are saved as configuration but are not yet enforced by every live financial workflow; see [Current limitations](#current-limitations).

### 2. Create a fiscal year

Open **Settings** from the top bar and create the fiscal year for the selected group. Provide the fiscal-year identifier, date range, and sinking fund distribution date.

**Current behavior:** a newly created fiscal year is activated automatically. Only one fiscal year can be active for a group at a time, so close the current active year before creating the next one. Once a year is closed, it can be permanently deleted if needed; deletion removes its year-specific financial and assignment records.

The FY identifier, fiscal-year date range, and sinking fund distribution date are separate settings. The identifier does not calculate or constrain the date range, and the distribution date is entered independently. Choose the actual period and planned distribution date for the group; the creation form does not prefill these dates from today's date. The FY identifier is saved as the full selected year (for example, FY 2027), even when its date range begins in the previous calendar year. The creation dropdown offers the current calendar year and future years; historical FYs remain available for review from the Settings lifecycle list. The date range does not automatically change dates on existing financial records. The selected fiscal year determines which year owns member assignments and financial activity. Any saved fiscal year—including a closed historical year—can be selected for review. Closed years are view-only; selecting one does not reactivate it or permit new financial transactions.

### 3. Register members and assign tiers/heads

Open **Members & Tiers** and register members while a fiscal year is active. Assign each member a tier and head allocation within the group's configured limits.

Members can be deactivated or reactivated. An inactive member can be permanently deleted only when the member has no contribution or loan records. Members with financial history must remain in the records and can be deactivated instead.

### 4. Record contributions

Open **Contributions** to review member dues and payment status. Record full or partial payments when partial payments are allowed by the active workflow. Bulk generation creates remaining weekly dues and prevents duplicate entries for the same member and collection week.

The current live collection workflow is weekly. Weekly collection weeks use a Sunday start.

### Transaction reference IDs

New loan and contribution payment records receive a permanent, human-readable reference ID:

- Loans use `LN-YYYYMMDD-00001` (for example, `LN-20261216-00001`).
- Contribution payments use `CP-YYYYMMDD-00001` (for example, `CP-20261216-00001`).
- The date is the transaction date: local loan creation date for loans and the recorded payment date for contribution payments.
- Each record type has its own daily sequence, starting at `00001` and incrementing for each additional record of that type on the same date.
- The sequence resets for each new date. Generated references are stored with their records and are preserved by JSON backup and restore.
- Generated IDs are separate from optional external receipt/OR references entered by the administrator.

Reference IDs are shown in the Loans list and transaction activity details. Older records created before this feature may not have a generated reference ID.

### 5. Issue loans and record repayments

Open **Loans** to review the quote and eligibility information, check available treasury funds, issue an eligible loan, and record repayments. Repayments are attached to the corresponding loan and cannot exceed the remaining balance.

The current loan workflow uses the existing supported flat/simple interest calculation and configured term options. See [Current limitations](#current-limitations) before relying on advanced wizard policies.

### 6. Review and record sinking fund distribution

Open **Sinking Fund Distribution** for a closed fiscal year. The distribution workflow requires the configured distribution date to have arrived and all loans for that fiscal year to be settled. Review the member distribution preview, then record each payout individually after funds have been handed over.

The current distribution calculation uses each member's contributions and a contribution-weighted share of loan interest actually collected. Interest that is still outstanding is excluded. There is not yet an operating-expense ledger, so operating expenses are not deducted from the displayed earnings.

### 7. Review audit history

Open **Audit** to review supported group-level administrative and financial events. Audit records help explain changes and actions taken within the selected group.

## Main application areas

| Area | Purpose | Common actions |
|---|---|---|
| Overview | Treasury snapshot and group summary | Review available funds, contribution activity, loans, and head-pool indicators |
| Contributions | Contribution ledger | Search/filter members, record payments, generate remaining weekly dues |
| Loans | Loan portfolio and repayments | Review quote/eligibility, issue loans, record repayments |
| Sinking Fund Distribution | Year-end distribution | Review distribution amounts and record member payouts |
| Members & Tiers | Member roster and tier assignments | Register, deactivate/reactivate, delete eligible inactive members, update heads |
| Audit | Administrative and financial history | Review recorded group events |
| Settings (top bar) | Fiscal-year and group management | Create active fiscal years, close/delete eligible years; manage backups and reports; archive or permanently delete a group |
| Demo Space | Safe sample environment | Create/open sample groups and clear sample data |

### Group management

Each group is an independent data boundary. Group switching changes the active context for members, contributions, loans, repayments, fiscal years, reports, settings, and audit history.

The administrator can archive a group or permanently delete it. Permanent deletion removes the selected group's records and cannot be undone. The deletion flow offers a full-group JSON backup first, and requires confirmation of the exact group name. Other groups are not included.

### Fiscal-year management

- Only one fiscal year can be active within a group.
- New fiscal years are created as Active automatically. Close the current active year before creating the next fiscal year.
- An active fiscal year cannot be deleted. Close it first.
- Draft and closed fiscal years can be permanently deleted. Deletion removes the year-specific financial and assignment records associated with that year.
- Closing a fiscal year preserves its records for historical review and distribution.
- Any saved fiscal year, including closed years, remains selectable for review. Closed years are view-only and cannot be reactivated by selecting them.
- Fiscal-year-specific tier settings are locked after activation.

## Backups and data safety

### Browser storage

The primary database is IndexedDB in the administrator's browser. Data is not automatically uploaded to a central application server.

This means:

- The same browser profile is required to access the same local database.
- Clearing browser site data, losing the browser profile, or changing devices can make the local data unavailable.
- IndexedDB is not encrypted by default. Anyone with access to the browser profile and application may be able to inspect or change local data.
- The application does not provide multi-user access, member accounts, or server-side database recovery.

**Back up important group data regularly.** Do not rely on the browser as the only copy of financial records.

### Device backup and restore

A full-group JSON backup contains the selected group's records needed for restoration, including its members, fiscal years, tier settings and assignments, contributions, loans, repayments, group settings, and audit history.

- Export/download a backup before major changes or destructive actions.
- Restore a backup from a previously exported JSON file.
- Restore validates the backup format and replaces only the matching group ID after explicit confirmation.
- Restore does not merge financial records and does not modify other groups.

### Google Drive backup and restore

When configured and connected, the administrator can upload visible JSON backup files to their own Google Drive, list backups created by the app, and restore a selected backup. Google Drive is an optional backup destination and does not replace the local IndexedDB database.

### Monthly CSV reports

CSV reports are intended for periodic reporting and spreadsheet review. They are not a substitute for a full-group JSON backup because CSV exports do not contain the complete relational data needed to restore the application.

## Demo Space

Open **Demo Space** from the highlighted main navigation item or the empty-state prompt. It is rendered inside the existing administrator console shell and manages sample workspaces; it is not a separate financial dashboard or remote sandbox.

Choose **Create & open sample group** to create a sample workspace and switch directly into it. You can also open an existing sample workspace or reset the currently selected sample workspace with fresh seed data. The current seed includes:

- A randomly named demo group marked with `isSample: true`.
- 35 sample members.
- An active FY 26 with Bronze/Silver/Gold tier assignments.
- 12 weeks of varied contribution activity, including partial and missed payments.
- Eight sample loans with repayment activity.

The sample data is written under its own workspace ID, marked `isSample: true`, and uses integer minor-unit PHP amounts. The group switcher labels sample workspaces clearly, and the console displays a persistent sample-data warning while one is selected. Open a sample group to explore the normal Overview, Contributions, Loans, Distribution, Members & Tiers, and Audit screens using the same workspace-scoped business flows as a real group.

Use **Clear Sample Data** to remove sample groups and their associated records after explicit confirmation. Cleanup checks the `isSample` marker and deletes only records belonging to those sample workspace IDs. If the active sample is cleared, the console switches to a non-sample, non-archived group or the empty state. Real groups and their financial records are not selected by the cleanup operation.

Demo Space is a local demonstration environment, not a separate hosted sandbox or a live sample server.

## Current limitations

The following distinctions are important when using the application for real financial administration.

### Configuration versus live enforcement

The group setup wizard stores a broad set of group policies. Not every setting has been fully connected to the existing contribution and loan transactions yet.

- The current contribution ledger and bulk due generation are weekly. Saved alternative contribution frequencies are not yet fully supported by the live workflow.
- The current loan workflow uses the existing flat/simple calculation and supported repayment terms. Alternative calculation methods and advanced repayment policies configured in the wizard are not all wired into loan creation and repayment.
- Tier and eligibility configuration is available, but not every advanced tier limit or eligibility rule is enforced end-to-end by all financial operations.
- Do not assume a saved configuration option is enforced unless it is reflected in the relevant live workflow and transaction validation.

### Fiscal-year activation

New fiscal years are activated automatically at creation. If a group already has an active year, close it before creating the next one. Active years cannot be deleted; close a year first, then delete it if needed.

### Group settings

The current Settings area focuses on fiscal-year management, selected-group financial settings, backups, and group lifecycle actions. It is not a complete post-creation editor for every option captured during group setup.

### Distribution and expenses

Distribution is based on contributions and loan interest actually collected. There is no operating-expense ledger yet, so expenses are not deducted from the distribution calculation.

### Security and access

There is no login or role-based access control. The administrator must protect access to the device and browser profile. IndexedDB should not be described as encrypted, tamper-proof, or protected from other users of the same browser profile.

### Legal pages

The application includes:

- Privacy Policy: `/privacy-policy`
- Terms of Service: `/terms-of-service`

These are current public-facing policy drafts. Review them for legal and operational accuracy before treating them as final legal documents.

## Technology and architecture

- **Framework:** Next.js 16, React 19, TypeScript.
- **Styling:** Tailwind CSS.
- **Persistence:** Browser IndexedDB.
- **Testing:** Playwright.
- **Currency:** Philippine Peso (PHP), stored as integer minor units (centavos) for financial calculations.
- **Backup:** Device JSON export/import and optional Google Drive backup/restore.
- **Hosting:** Can be deployed as a Next.js web application; the financial database remains in each administrator's browser.

There is no Express backend, Supabase database, hosted financial database, member login, or mobile application in this repository.

## Development commands

Run all commands from the repository root:

```sh
npm install
npm run dev
npm run typecheck
npm run lint
npm run test
npm run check
npm run build
npm run start
```

| Command | Description |
|---|---|
| `npm run dev` | Start the local Next.js development server |
| `npm run typecheck` | Run TypeScript checks |
| `npm run lint` | Run ESLint |
| `npm run test` | Run Playwright tests |
| `npm run check` | Run typecheck, lint, and Playwright tests |
| `npm run build` | Create the production build |
| `npm run start` | Serve the production build |

### CI/CD status

A GitHub Actions workflow file exists at `.github/workflows/ci.yml` and defines checks/builds for pushes and pull requests to `dev` and `main`. CI/CD is currently disabled/on hold by project decision. Do not assume pushes or pull requests are being checked automatically. Run the local commands above before merging.

## Development workflow

- Use `dev` as the active development branch.
- Do not make changes directly on `main` unless explicitly requested.
- Do not create additional branches unless agreed.
- Keep changes focused and implement one page or workflow at a time.
- Preserve existing IndexedDB records and business logic when changing UI.
- Update this README when an approved behavior or product decision changes.
- Before merging to `main`, run `npm run check` and `npm run build`. Clearly report any checks that were not run; never describe unexecuted checks as passing.

## Repository guide

| Path | Responsibility |
|---|---|
| `app/` | Next.js routes, layouts, and global styles |
| `components/workspaces/AdminWorkspaceConsole.tsx` | Administrator console, group context, navigation, workflow orchestration |
| `components/workspaces/GroupSetupWizard.tsx` | Guided group setup and policy configuration |
| `components/workspaces/SinkingFundDistribution.tsx` | Distribution workflow UI |
| `components/tabs/OverviewAndTreasury.tsx` | Overview and treasury summary |
| `components/tabs/ContributionsLedger.tsx` | Contributions ledger UI |
| `components/tabs/LoansAndRepayments.tsx` | Loan and repayment UI |
| `components/tabs/MembersAndTiers.tsx` | Member roster and tier UI |
| `components/tabs/GroupRulesAndAuditTrail.tsx` | Group policy summary and audit UI |
| `lib/db/indexed-db.ts` | IndexedDB schema and database access |
| `lib/db/workspaces.ts` | Group creation, listing, archive, and deletion |
| `lib/db/group-configuration.ts` | Group configuration types, defaults, and validation |
| `lib/db/fiscal-years.ts` | Fiscal-year, tier-setting, and member-assignment operations |
| `lib/db/contributions.ts` | Contribution recording and bulk due generation |
| `lib/db/loans.ts` | Loan quote, eligibility, creation, and repayment operations |
| `lib/db/distributions.ts` | Distribution calculation and payout recording |
| `lib/db/workspace-backup.ts` | Full-group JSON backup and restore |
| `lib/db/sample-workspace.ts` | Isolated demo seed and cleanup operations |
| `lib/db/audit.ts` | Group-scoped audit history |
| `e2e/` | Playwright end-to-end tests |

---

**Project repository:** https://github.com/dsaldariega/sinkingfund-monitoring

**Development branch:** `dev`
