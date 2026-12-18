# Sinking Fund Monitoring

A browser-based administration tool for managing Philippine sinking fund groups, member contributions, loans, repayments, fiscal years, member distributions, and activity history.

The application is designed for an administrator/custodian managing multiple independent groups. It is a web application only. Operational records are stored in the browser using IndexedDB; there is no member login or hosted financial database.

## Contents

- [Application overview](#application-overview)
- [Getting started](#getting-started)
- [Navigation and application areas](#navigation-and-application-areas)
- [Administrator workflow](#administrator-workflow)
- [Fiscal-year lifecycle](#fiscal-year-lifecycle)
- [Settings, reports, and backups](#settings-reports-and-backups)
- [Demo Space](#demo-space)
- [Analytics and usage tracking](#analytics-and-usage-tracking)
- [Data storage and security](#data-storage-and-security)
- [Current behavior and limitations](#current-behavior-and-limitations)
- [AI knowledge documentation](#ai-knowledge-documentation)
- [Technology](#technology)
- [Development commands](#development-commands)
- [Development workflow](#development-workflow)
- [Repository guide](#repository-guide)

## Application overview

Sinking Fund Monitoring helps an administrator manage group-based pooled savings and lending activity in Philippine pesos (PHP / ₱).

Each Sinking Fund Group is an independent workspace. Switching groups changes the context for its members, fiscal years, contributions, loans, repayments, distributions, and activity history. The app opens directly to the administrator console; there are no member accounts or sign-in screens.

The main workflows are:

1. Create a group and configure its membership, contribution, loan, and tier policies.
2. Create and manage fiscal years.
3. Register members and assign their tier and heads/shares for the selected fiscal year.
4. Generate weekly contribution dues and record payments.
5. Review loan eligibility, issue loans, and record repayments.
6. Close a fiscal year, review its distribution, and record member payouts.
7. Review group rules and recorded activity.
8. Export reports and create backups.

## Getting started

### Requirements

- Node.js 24 (the repository workflow is configured for Node.js 24).
- npm.
- A modern browser with IndexedDB support.

### Install and run locally

Run these commands from the repository root:

~~~sh
git clone https://github.com/dsaldariega/sinkingfund-monitoring.git
cd sinkingfund-monitoring
npm ci
npm run dev
~~~

Open the local URL printed by Next.js, normally http://localhost:3000.

There is no application login. The administrator console opens directly. The app stores its operational records in the current browser profile and website origin. Use the same browser profile and origin to continue working with the same local database.

### Optional Google Drive configuration

Google Drive is an optional destination for administrator-created JSON backups. It is not the live database, an authentication system for the application, or an automatic synchronization service.

To configure Google Drive:

1. Create a Google Cloud project and configure its OAuth consent screen.
2. Enable the Google Drive API.
3. Create an OAuth 2.0 Web application client ID.
4. Add the local development origin and deployed application origin to the authorized JavaScript origins.
5. Set the client ID in the frontend environment:

~~~env
NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID=your-google-oauth-web-client-id
~~~

The repository includes an .env.example file. Restart the development server after changing environment variables.

The browser client ID is public by design. Do not put a Google client secret or other private credential in a NEXT_PUBLIC_* variable. Without this configuration, the app remains usable for local JSON backup downloads and CSV reporting. Google Drive restore requires a configured client and a connected Google account.

## Navigation and application areas

### Navigation

The desktop header provides the group selector, New Group action, current fiscal-year indicator, Demo Space, and Settings. The main navigation contains:

- Overview
- Contributions
- Loans
- Distribution
- Members
- Rules and Audit

Navigation items that do not fit in the available desktop header width move into its overflow menu. On small screens, section navigation is presented in a fixed bottom navigation bar with additional destinations under More sections.

The footer retains links to the Privacy Policy and Terms of Service.

### Main application areas

| Area | Purpose | Common actions |
|---|---|---|
| Overview | Group and treasury snapshot | Review group funds, contribution collection status, head/share allocation, and recent activity; export the monthly CSV report |
| Contributions | Weekly contribution ledger | Review member dues and payment status, record full or partial payments, and generate remaining weekly dues |
| Loans | Loan portfolio and repayments | Check member eligibility, review a loan quote, issue a loan, record repayments, and view repayment history |
| Distribution | Sinking fund distribution for a fiscal year | Review member payout calculations and record each payout |
| Members | Member roster and fiscal-year assignments | Register members, assign tiers and heads, update allocations, and deactivate/reactivate members |
| Rules and Audit | Group rules and recorded activity | Review the configured group policy summary and supported administrative and financial events |
| Settings | Fiscal-year and group administration | Create, start, close, or delete eligible fiscal years; export reports and backups; connect Google Drive; archive or delete the selected group |
| Demo Space | Isolated sample environment | Create and open sample groups, reset a sample group, or clear all sample groups |

Settings is opened from the header rather than being a separate main financial screen. Demo Space is also opened from the header and manages sample groups inside the same application shell.

## Administrator workflow

### 1. Create a Sinking Fund Group

Choose New Group and complete the five-step setup wizard:

1. **Group Details** — group name, member capacity, total available heads/shares, and default or flexible member allocations.
2. **Contribution Rules** — contribution amount per head, configured collection frequency/day, effective date, and payment options.
3. **Loan Rules** — monthly interest rate, loan amount limits, calculation setting, permitted repayment terms, and related loan policy options.
4. **Member Tiers** — Bronze, Silver, and Gold tier settings and loan eligibility options.
5. **Review & Create** — review the configuration before submitting the group.

The wizard uses Philippine pesos (PHP / ₱); there is no currency selector. Creating the group requires a confirmation step. Group configuration and records are saved in the browser's IndexedDB database.

The wizard captures a number of policy options. Some are enforced by the live financial workflows and others are configuration-only or not fully implemented yet. See Current behavior and limitations before relying on advanced policy fields.

### 2. Create a fiscal year

Open Settings and choose Create Fiscal Year when the group does not already have an active fiscal year.

The form asks for:

- A fiscal-year number/identifier.
- A start date.
- An end date.
- A Sinking Fund Distribution Date.

The fiscal-year identifier is independent of the date range. The start date must be a Sunday to align the year with weekly collections. The end date is suggested as one calendar year after the start date, minus one day, and can be adjusted. The distribution date is a separate planned date.

A newly created fiscal year is activated automatically. Only one fiscal year may be active for a group, so the current active year must be closed before another can be created. The selected fiscal year determines which year owns member assignments and financial activity.

The header shows the active fiscal year. Saved fiscal years can be selected from Settings for review. Closed fiscal years remain available for historical review but cannot accept new financial transactions or be reactivated simply by selecting them.

### 3. Register members and assign tiers/heads

Open Members while a fiscal year is active. Register each member, select an enabled tier, and assign their heads/shares within the configured group and fiscal-year limits.

Member status can be changed between active and inactive. An inactive member can be permanently deleted only if the member has no contribution or loan records. Members with financial history must remain in the records and should be deactivated instead of deleted.

### 4. Record contributions

Open Contributions to review weekly dues and member payment status. The live ledger uses Sunday-start collection weeks. The amount due is based on the member's allocated heads and the configured contribution amount per head.

The administrator can record full or partial payments when partial payments are enabled. The ledger distinguishes paid, partial, unpaid, and overpaid states. Add Remaining Weekly Contributions generates the remaining weekly dues for the selected collection week and avoids duplicate entries for the same member and week.

Although the setup wizard can store other contribution-frequency choices, the current live collection ledger and bulk generation workflow are weekly.

### 5. Issue loans and record repayments

Open Loans to select an active member and review their eligibility, contribution-based or tier-based loan limit, and available group funds. The app displays a quote with the estimated interest, monthly repayment, and total amount to repay before the loan is submitted.

The current live calculation uses flat/simple monthly interest. The live loan workflow supports repayment terms of 1, 2, 3, 4, 5, 6, or 9 months, subject to the group's configured permitted terms. The standard minimum loan amount is ₱500, and the configured group minimum/maximum loan amounts are validated.

A member with an outstanding loan cannot receive another loan. Loan issuance also checks the member's active fiscal-year tier eligibility, loan limit, and available group funds. Repayments are recorded against the selected loan and cannot exceed its remaining balance. Repayment history is available from the loan record.

### 6. Review and record sinking fund distribution

Open Distribution and select the fiscal year to review its distribution preview.

A fiscal year is eligible for payout recording only when:

- The fiscal year is closed.
- Its end date has arrived.
- Its configured Sinking Fund Distribution Date has arrived.
- All loans for that fiscal year are settled.
- There are contribution records to distribute.
- The member payouts have not all already been recorded.

The current calculation includes each member's recorded contributions and a contribution-weighted share of loan interest actually collected through repayments. Interest that is still outstanding is excluded. The administrator records each member payout individually after the money has been handed over.

The current ledger does not include operating-expense entries, so operating expenses are not deducted from the distribution calculation.

### 7. Review Rules and Audit

Open Rules and Audit to review the group's policy summary and supported administrative and financial events, including recorded member, contribution, loan, repayment, fiscal-year, and distribution activity.

## Fiscal-year lifecycle

- A group can have only one active fiscal year at a time.
- Creating a fiscal year through the current Settings workflow creates it as Active.
- Close the active fiscal year before creating the next one.
- Closing a fiscal year stops new contributions and loans for that year while preserving its historical financial records.
- An active fiscal year cannot be deleted.
- Draft and closed fiscal years can be deleted. Deletion removes the fiscal-year-specific financial and member-assignment records associated with that year.
- Fiscal years can be selected for historical review. Selecting a closed year does not reopen it.
- Fiscal-year tier settings are locked after the year is activated.
- The fiscal-year number, date range, and distribution date are separate values; the identifier does not automatically define the date range.

The fiscal-year deletion confirmation summarizes the associated contribution, loan, repayment, and member-assignment records before the administrator confirms the destructive action.

## Settings, reports, and backups

The current Settings page contains fiscal-year management, group backup/report actions, and group archive/delete actions. It is not a general editor for every setting captured during initial group setup.

### Monthly CSV report

The Monthly CSV action is available from Overview and Settings. The current export includes each member's name, tier, allocated heads, selected collection period due and paid amounts, and total contributions recorded for the fiscal year.

The CSV is intended for reporting and spreadsheet review. It is not a complete backup and does not contain the relational data needed to restore a group.

### JSON backup download

The JSON Backup action downloads a full-group JSON backup for the selected group. It includes the group record and its associated members, fiscal years, tier settings and assignments, contributions, loans, repayments, group settings, distributions, and activity history.

Keep backup files in a safe location and export one before major changes or destructive actions.

### Google Drive backup and restore

When configured and connected, the administrator can:

- Upload a complete backup of the selected group to their own Google Drive.
- View JSON backup files created by Sinking Fund Monitoring.
- Select a listed backup and restore it after confirmation.

Google Drive is optional and does not replace IndexedDB as the live database. Backups are created on demand; the app does not automatically synchronize the local database to Drive.

When restoring a backup whose group ID already exists in the browser, the current records for that group are replaced by the backup. When the group ID does not exist, the group and its records are added. Other groups are not changed, and financial records are not merged.

**Current interface limitation:** the console provides JSON backup download and Google Drive restore. It does not currently provide a local JSON-file import control for restoring a downloaded backup directly from the device.

### Archive or permanently delete a group

- Archive Group keeps the group's records in the browser but removes it from the active group list.
- Permanently Delete Group removes the selected group and its associated records from the browser.
- The deletion flow asks the administrator to download a JSON backup first or explicitly continue without one, then type the exact group name to confirm.
- Sample groups are managed through Demo Space and cannot be archived or deleted through the normal group Settings actions.

## Demo Space

Open Demo Space from the header to explore the application using isolated sample groups stored in the same browser database.

Available actions:

- Create & open sample group creates a new sample group and switches to it.
- Open an existing sample group from the Sample Groups list.
- Reset current sample replaces the selected sample group with a fresh sample dataset.
- Clear Sample Groups removes all sample groups and their associated records after confirmation.

The current sample seed includes:

- A randomly named group marked as sample data.
- 120 sample members.
- An active FY 26.
- Bronze, Silver, and Gold tier assignments.
- 30 weeks of varied contribution activity, including partial and missed payments.
- 75 sample loans with repayment activity.

Sample groups are clearly labeled in the group selector and display a persistent sample-data notice while selected. The regular Overview, Contributions, Loans, Distribution, Members, and Rules and Audit screens operate against the selected sample group.

Clearing sample data targets only groups marked as sample data and their associated records. Actual groups and their financial records are not selected by the cleanup operation.

Demo Space is a local demonstration environment, not a separate hosted sandbox or remote sample server.

## Analytics and performance monitoring

The deployed application can use Vercel Web Analytics and Vercel Speed Insights. These services provide aggregate visitor/page-view reporting and real-world performance metrics without adding a financial-data backend or changing the IndexedDB data model.

### Configure Vercel

1. In the Vercel project dashboard, open **Analytics** and enable **Web Analytics**.
2. Open **Speed Insights** and enable it.
3. The root layout includes Vercel's official Next.js `<Analytics />` and `<SpeedInsights />` components from the installed npm packages. Both packages automatically avoid collecting data in local development mode.
4. Deploy the application to production and allow time for the dashboards to populate.

Both integrations are installed as application dependencies (`@vercel/analytics` and `@vercel/speed-insights`). No external analytics account, project token, or analytics environment variables are required.

### What is collected

- Web Analytics: aggregate page views, visitor counts, top pages, referrers, and general browser/device/geographic reporting supplied by Vercel.
- Speed Insights: real-world page performance and Web Vitals measurements, associated with the visited route.

The application does not send custom product-usage events. It does not deliberately send group names, member names, account details, workspace/member/loan IDs, contribution or loan amounts, balances, dates, form values, or financial records to analytics. No session recordings or automatic form/click capture are configured.

Vercel processes analytics and performance data under its own privacy and data-processing terms. Review Vercel's current documentation and privacy terms before enabling these services. To stop collection, disable the corresponding feature in the Vercel project dashboard and/or remove its script integration from the application.

## Data storage and security

### Browser database

The primary operational database is IndexedDB in the administrator's browser. Data is not automatically uploaded to a central application server.

This means:

- The same browser profile and website origin are required to access the same local database.
- Clearing browser site data, losing the browser profile, or changing devices can make local data unavailable.
- Browser storage is origin-specific. Localhost, preview URLs, and a production domain have separate IndexedDB databases.
- IndexedDB is not encrypted by default. Anyone with access to the browser profile and application may be able to inspect or change local data.
- The app does not provide member accounts, multi-user collaboration, server-side database recovery, or hosted database synchronization.

Back up important group data regularly. A deployment is not a backup, and moving to another browser, device, or website origin requires a separate backup and migration process.

### Access model

There is no login or role-based access control. Anyone who can access the application in a browser may be able to use its administrative features and browser data. Protect the device, browser profile, and deployed application origin accordingly.

## Current behavior and limitations

The group setup wizard captures broad policy settings, but not every option is enforced by the live financial workflows.

### Contributions

- The live contribution ledger and bulk due generation are weekly and use Sunday-start collection weeks.
- Alternative contribution frequencies stored by the setup wizard are not yet supported end-to-end by the live ledger.

### Loans

- The live loan quote uses flat/simple monthly interest.
- The current live repayment terms are 1, 2, 3, 4, 5, 6, and 9 months.
- The live workflow enforces the configured loan amount limits and permitted terms, tier loan eligibility/limits, one outstanding loan per member, and available group funds.
- Alternative interest calculation methods, repayment frequency options, late-payment charges, approval workflow settings, and some advanced membership/paid-period eligibility settings are not fully enforced by the live loan workflow. Do not assume these options affect a transaction unless the behavior is reflected in the live quote and validation.

### Group policy editing

The setup wizard saves group configuration during group creation. The current Settings page focuses on fiscal years, backups/reports, and group lifecycle actions; it is not a complete post-creation editor for every wizard option.

### Distribution and expenses

Distribution includes contributions and loan interest actually collected. There is no operating-expense ledger yet, so expenses are not deducted from the distribution calculation.

### Backup and restore

JSON backup download is available locally. In-app restore is currently available through the connected Google Drive backup list; local JSON-file import is not exposed in the current console.

### Legal pages

The application includes:

- Privacy Policy: /privacy-policy
- Terms of Service: /terms-of-service

These are public-facing policy documents. Review them for legal and operational accuracy before treating them as final legal advice or compliance certification.

## AI knowledge documentation

The `docs/` directory contains the maintained application reference intended to support future administrator-facing AI assistance. These documents describe verified application behavior, workflows, business rules, data boundaries, and known limitations. They are not an independent implementation of business logic: when documentation and code disagree, verify the relevant TypeScript implementation and correct the documentation before using it as AI knowledge.

AI-specific guidance is maintained under `docs/ai/`:

- `README.md` — knowledge-base purpose, source-of-truth rules, and maintenance process.
- `knowledge-index.md` — topic-to-document and implementation-source index.
- `response-policy.md` — response boundaries, verification requirements, and safe handling of workspace data.

Application references are maintained under `docs/application/`. Update these documents whenever a feature, calculation, validation, workflow, or data-handling behavior changes. The chatbot must not treat README text alone as authority for live financial results; those must come from approved, workspace-scoped application queries.

## Appearance and theme\n\nPondoTa uses the official Deep Forest Green, Vibrant Mint, and White brand palette. Light Mode is the default and uses a clean, airy mint-tinted background. Dark Mode uses deep forest surfaces and mint highlights. The header theme control switches between Light and Dark Mode, and the selected preference is saved in the current browser.\n\n## Technology

- **Framework:** Next.js 16, React 19, TypeScript.
- **Styling:** Tailwind CSS.
- **Persistence:** Browser IndexedDB.
- **Testing:** Playwright end-to-end tests, including responsive layout coverage.
- **Currency:** Philippine Peso (PHP), stored as integer minor units (centavos) for financial calculations.
- **Backup:** Full-group JSON download and optional Google Drive backup/restore.
- **Analytics:** Official `@vercel/analytics` and `@vercel/speed-insights` Next.js integrations for visitor/page-view reporting and performance metrics; no custom product events or financial/member data are sent.
- **Hosting:** Can be deployed as a Next.js web application; the financial database remains in each administrator's browser.

There is no Express backend, Supabase database, hosted financial database, member login, or mobile application in this repository.

## Development commands

Run all commands from the repository root:

~~~sh
npm ci
npm run dev
npm run typecheck
npm run lint
npm run test
npm run check
npm run build
npm run start
~~~

| Command | Description |
|---|---|
| **npm run dev** | Start the local Next.js development server |
| **npm run typecheck** | Run TypeScript checks |
| **npm run lint** | Run ESLint |
| **npm run test** | Run Playwright tests |
| **npm run check** | Run typecheck, lint, and Playwright tests |
| **npm run build** | Create the production build |
| **npm run start** | Serve the production build |

### CI/CD status

A GitHub Actions workflow definition is present at .github/workflows/ci.yml. CI/CD is currently on hold by project decision; do not assume pushes or pull requests are being checked automatically. Run the local checks above before merging.

## Development workflow

- Use dev as the active development branch.
- Do not make changes directly on main unless explicitly requested.
- Do not create additional branches unless agreed.
- Keep changes focused and implement one page or workflow at a time.
- Preserve existing IndexedDB records, schemas, and business logic when changing the UI.
- Update this README when approved application behavior or product decisions change.
- Before merging to main, run npm run check and npm run build.
- Clearly report any checks that were not run; never describe unexecuted checks as passing.

## Repository guide

| Path | Responsibility |
|---|---|
| app/ | Next.js routes, layouts, and global styles |
| components/layout/Header.tsx | Group selector, responsive navigation, Demo Space, and Settings entry points |
| components/layout/Footer.tsx | Footer and legal-page links |
| components/workspaces/AdminWorkspaceConsole.tsx | Administrator console, group context, navigation, fiscal-year and group workflows |
| components/workspaces/GroupSetupWizard.tsx | Five-step group setup and policy configuration |
| components/workspaces/SinkingFundDistribution.tsx | Distribution preview and member payout workflow |
| components/tabs/Overview.tsx | Overview, treasury snapshot, collection summary, and recent activity |
| components/tabs/Contributions.tsx | Weekly contribution ledger and payment actions |
| components/tabs/Loans.tsx | Loan eligibility, quotes, loan records, and repayment actions |
| components/tabs/Members.tsx | Member roster, head allocations, and tier assignments |
| components/tabs/GroupRulesAndAuditTrail.tsx | Group policy summary and Activity History |
| components/ui/ | Shared data table, dropdown, date picker, number input, and loading components |
| lib/db/indexed-db.ts | IndexedDB schema and database access |
| lib/db/workspaces.ts | Group creation, listing, archiving, and deletion |
| lib/db/group-configuration.ts | Group configuration types, defaults, and validation |
| lib/db/fiscal-years.ts | Fiscal-year lifecycle, tier settings, and member assignments |
| lib/db/contributions.ts | Weekly contribution queries, payment recording, and due generation |
| lib/db/loans.ts | Loan eligibility, creation, portfolio, and repayment operations |
| lib/db/loan-calculations.ts | Live loan quote calculation |
| lib/db/distributions.ts | Distribution calculation and payout recording |
| lib/db/workspace-backup.ts | Full-group JSON backup validation, export, and restore |
| lib/db/sample-workspace.ts | Isolated Demo Space seed and cleanup operations |
| lib/db/audit.ts | Group-scoped activity history |
| lib/db/workspace-settings.ts | Group financial settings persistence |
| lib/google-drive.ts | Optional Google Drive OAuth and backup operations |
| e2e/ | Playwright end-to-end and responsive layout tests |

---

**Project repository:** https://github.com/dsaldariega/sinkingfund-monitoring

**Development branch:** dev
