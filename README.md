<div align="center">

<img src="public/PondoTaLogo.svg" alt="PondoTa official logo" width="260" />

### Group savings and loans, made simpler.

A **local-first** financial administration application for Philippine sinking fund groups. Manage members, contributions, loans, fiscal years, and member payouts — all from a responsive workspace.

[![Release](https://img.shields.io/badge/release-v1.3.1-0A3D2F?style=flat-square)](CHANGELOG.md)
![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![IndexedDB](https://img.shields.io/badge/storage-IndexedDB-22C58B?style=flat-square)

**[Launch PondoTa](https://pondota.vercel.app)** · **[Release notes](CHANGELOG.md)** · **[Setup guide](#getting-started)**

</div>

---

## Meet PondoTa

PondoTa helps an administrator manage savings groups without asking members to create accounts or storing financial records in a hosted database. Explore **Demo Space** with sample records before setting up a real group.

| Area | What it helps you do |
| :--- | :--- |
| **Overview & Treasury** | Monitor group balances and recent activity. |
| **Contributions** | Record daily, weekly, Kinsenas or monthly dues, partial payments where permitted, and bulk collections. |
| **Loans & Repayments** | Review eligibility, manage loans, and follow repayment history. |
| **Members & Tiers** | Maintain member lists, share allocations, group tiers, and printable member statements. |
| **Fiscal Years & Distribution** | Manage annual cycles, calculate distributions, and record payouts. |
| **Rules & Audit** | Review financial settings and activity records. |
| **Backups & Exports** | Save JSON backups locally or optionally to Google Drive, and export reports. |

### Responsive on desktop, tablet, and mobile

PondoTa supports **desktop monitors, tablets (including iPad), and phones**. The interface adapts its navigation, forms, data tables, and member views to smaller screens. **Tablet support is included — a separate tablet screenshot is not required.**

**Desktop:** Full workspace views and searchable financial tables.  
**Tablet / iPad:** Responsive navigation and layouts for medium-width screens.  
**Mobile:** Compact controls and member-friendly cards for managing the group on the go.

### Local first. Administrator-controlled.

Financial records are saved in the current browser using **IndexedDB**. No member login or hosted financial database is required. Backup and restore are administrator actions, and **Google Drive is optional**.

> **Remember:** Data does not automatically sync across browsers, devices, or website origins. Export backups regularly. Browser storage is not encrypted by default.

> **Release scope:** v1.3.0 adds flexible collection schedules. Existing fiscal years without a schedule remain weekly on Sunday. The v1.3.1 documentation patch is prepared on `dev`; the PDF must be bundled and its download verified before deployment. Export a pre-upgrade backup and close older app tabs before activating flexible collections. Older versions do not safely support the new records.

---

## User guide

The versioned PDF user guide is served from `public/guides/PondoTa_User_Guide_v1.3.1.pdf`. Include the PDF in the release commit before deploying. The footer and Settings → App Updates & Changelog show the download when the exact guide file is present at build time. No login or external storage is required. To update the guide, commit the new PDF and update `lib/user-guide.ts` together; older guide files can be retained to preserve shared links.

## Latest release

**v1.3.1 · December 24, 2026 (release candidate on dev)** — Versioned user guide PDF download from the footer and Settings, with build-time availability protection. Bundle the guide before deployment. No financial or storage changes.

**v1.3.0 · December 24, 2026** — Daily, any-weekday weekly, Kinsenas and monthly collections; locked FY schedules, schedule-aware dates, head changes, statements, CSV and expanded Demo Space. Existing financial rules and stored records are retained. See the [changelog](CHANGELOG.md) and [release checklist](docs/v1.3.0-release-checklist.md).

**v1.2.1 · December 24, 2026** — Updated the browser-tab favicon to the official PondoTa peso emblem. No financial or storage changes. See the [full changelog](CHANGELOG.md).

**v1.2.0 · December 24, 2026** — Independent fiscal-year memberships, returning-member enrollment, historical review, and a unified Member Details modal with a full-FY summary, filterable contribution, loan and repayment histories, and local statement exports (Print, Save as PDF, or manual email attachment). Improved FY roster isolation, duplicate enrollment protection, and statement balance accuracy. Interest allocation uses PondoTa's existing fiscal-year distribution rules. See the [full changelog](CHANGELOG.md).

**v1.1.0 · December 24, 2026** — Added the in-app **App Updates & Changelog** in Settings, introduced official release notes, refreshed this GitHub README, and improved desktop table sizing and distribution totals. See the [full changelog](CHANGELOG.md).

**v1.0.0 · December 22, 2026** — First official PondoTa release.

## Contents

- [Application overview](#application-overview)
- [Getting started](#getting-started)
- [Navigation and application areas](#navigation-and-application-areas)
- [Administrator workflow](#administrator-workflow)
- [Fiscal-year lifecycle](#fiscal-year-lifecycle)
- [Settings, reports, and backups](#settings-reports-and-backups)
- [Demo Space](#demo-space)
- [Analytics and performance monitoring](#analytics-and-performance-monitoring)
- [Data storage and security](#data-storage-and-security)
- [Current behavior and limitations](#current-behavior-and-limitations)
- [AI knowledge documentation](#ai-knowledge-documentation)
- [Technology](#technology)
- [Development commands](#development-commands)
- [Development workflow](#development-workflow)
- [Repository guide](#repository-guide)

## Application overview

PondoTa helps an administrator manage group-based pooled savings and lending activity in Philippine pesos (PHP / ₱).

Each Sinking Fund Group is an independent workspace. Switching groups changes the context for its members, fiscal years, contributions, loans, repayments, distributions, and activity history. The app opens directly to the administrator console; there are no member accounts or sign-in screens.

The main workflows are:

1. Create a group and configure its membership, contribution, loan, and tier policies.
2. Create and manage fiscal years.
3. Register members and assign their tier and heads/shares for the selected fiscal year.
4. Review scheduled contribution dues and record individual or bulk payments.
5. Review loan eligibility, issue loans, and record repayments.
6. Close a fiscal year, review its distribution, and record member payouts.
7. Review group rules and recorded activity.
8. Export reports and create or restore full-group JSON backups.

## Getting started

### Requirements

- Node.js 24 (the repository workflow is configured for Node.js 24).
- npm.
- A modern browser with IndexedDB support.

### Install and run locally

Run these commands from the repository root:

~~~sh
git clone --branch dev --single-branch https://github.com/dsaldariega/sinkingfund-monitoring.git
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

The browser client ID is public by design. Do not put a Google client secret or other private credential in a NEXT_PUBLIC_* variable. Local JSON backup download, local JSON restore, and CSV reporting work without Google Drive configuration or an account. Google Drive backup and restore require a configured client and a connected Google account.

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
| Overview | Group and treasury snapshot | Review group funds, contribution collection status, head/share allocation, and recent activity; export the selected-week Contribution CSV report |
| Contributions | Schedule-aware contribution ledger | Review member dues and payment status, and record individual or bulk payments of remaining balances |
| Loans | Loan portfolio and repayments | Check member eligibility, review a loan quote, issue a loan, record repayments, and view repayment history |
| Distribution | Sinking fund distribution for a fiscal year | Review member payout calculations and record each payout |
| Members | Member roster and fiscal-year assignments | Register members, assign tiers and heads, update allocations, deactivate/reactivate members, and print individual member statements |
| Rules and Audit | Group rules and recorded activity | Review the configured group policy summary and supported administrative and financial events |
| Settings | Fiscal-year and group administration | Create, start, close, or delete eligible fiscal years; export reports and backups; restore a JSON backup; connect Google Drive; archive or delete the selected group |
| Demo Space | Isolated sample environment | Create and open sample groups, reset a sample group, or clear all sample groups |

Settings is opened from the header rather than being a separate main financial screen. Demo Space is also opened from the header and manages sample groups inside the same application shell.

## Administrator workflow

### 1. Create a Sinking Fund Group

Choose New Group and complete the five-step setup wizard:

1. **Group Details** — group name, member capacity, total available heads/shares, default or flexible member allocations, and whether existing shares may change during an active fiscal year.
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
- A collection frequency and applicable collection day.

The fiscal-year identifier is independent of the date range. The start-date picker retains the annual Sunday start convention; collection dates follow the saved schedule independently. The end date is suggested as one calendar year after the start date, minus one day, and can be adjusted. The distribution date defaults to the next Sunday after the end date and cannot precede the end date.

A newly created fiscal year is activated automatically. Its tier settings copy the saved group policies (older FY records retain their existing effective policy). Choose to carry over eligible active members from the preceding year or start with an empty roster. Activation fails without partial changes if the roster cannot fit the new limits; previous assignments remain unchanged. Only one fiscal year may be active for a group, so settle its loans and close the current active year before creating another.

The header fiscal-year selector and Settings control the same selected year. Closed years remain available for historical viewing, printing and export. They cannot be reactivated or accept new contributions, loans or repayments; pending year-end distribution payouts are the existing exception.

### 3. Register members and assign tiers/heads

Open Members while a fiscal year is active. Add a new member or select a returning profile not yet enrolled in that year, choose an enabled tier, and assign shares within the configured limits. Member identity is reusable, but status, tier, shares and financial records belong to the selected fiscal year. No separate global member directory is needed. Legacy membership status falls back to the saved profile status until captured; historical statuses that were never recorded independently cannot be reconstructed.

Registration saves the member, fiscal-year assignment, and audit entry atomically. Database checks enforce active member capacity and the strictest applicable group, fiscal-year, and tier head limits, including during reactivation.

**Allow share changes during an active fiscal year** is off by default in Group Details. When off, existing allocations cannot increase or decrease while the year is active. Initial allocations for newly registered members and normal new-year carry-forward still work. The choice is saved during group setup; Settings shows the policy but does not provide a switch to change it later. Existing groups and older backups without this setting also default to locked.

When enabled, a change starts on the next scheduled collection date strictly after both today and the FY start, preserving the baseline, earlier dues and saved financial records. Members shows the current count and the latest scheduled target/date. Further edits for the same effective date replace the pending target; returning to the current count cancels it. If no eligible collection date remains, changes are unavailable. A decrease is rejected if already-recorded future payments would exceed the new due. An increase can leave an additional balance for a prepaid collection.

Scheduled increases reserve head capacity; scheduled decreases do not release current capacity early. Registration, reactivation, and allocation changes check the current roster and all scheduled change dates. New years carry the previous valid year's allocation effective at that year's end, without copying its change history.

Deactivation frees the member’s heads in the active head pool without changing their assignments, contributions, loans, or distribution entitlement. Reactivation rechecks capacity and restores a valid current-year assignment when needed. Permanent deletion requires an inactive member with no contribution or loan history; otherwise retain the member as inactive.

### 4. Record contributions

Open Contributions to review dues and member payment status for the selected collection date. Amount due is the effective head allocation multiplied by the configured amount per head per collection. Individual and bulk payments use the same allocation. Frequency does not automatically convert or prorate this amount.

For new payments, both the scheduled collection date and actual payment date must fall inside the selected fiscal year, and the payment date cannot be in the future. Previously saved out-of-range records remain readable and are preserved in backups. Closed-year summaries use their saved assignments, including members who are now inactive, without requiring members added in a later year.

The database enforces the partial-payment policy: when disabled, a payment must cover the full remaining collection balance. Supported writes reject overpayments. The ledger distinguishes paid, partial, unpaid, and historical overpaid balances. The Overpaid filter compares recorded paid amounts with the selected collection date's due, and displays any excess separately. Remaining amounts are clamped at zero; excess never offsets another member's unpaid balance. Stored payment records remain unchanged.

**Add Remaining Contributions records payments**, one for each active member’s remaining balance for the selected collection date. Confirm that these funds were received before using it. It preserves prior payments, skips covered balances, and rechecks them inside the write transaction so reruns do not duplicate covered payments.

**Supported schedules:** Daily (every calendar day); Weekly (selected weekday); Kinsenas (15th and 30th, February uses its last day); Monthly (chosen day 1–31, clamped to shorter month-end). The 31st is not a Kinsenas collection. The setup preference applies to a new group's first FY; later FYs default to the most recent non-draft FY schedule. Confirm or change the schedule before activation, after which it is locked. Legacy years retain Sunday collections even if older setup preferences differed.

### 5. Issue loans and record repayments

Open Loans to select an active member and review their eligibility, contribution-based or tier-based loan limit, and available group funds. The app displays a quote with the estimated interest, monthly repayment, and total amount to repay before the loan is submitted.

The current live calculation uses flat/simple monthly interest. The quote labels interest as the **total interest for the selected term**, with the monthly rate stated separately from that amount. The live loan workflow and new group configuration support repayment terms of 1, 2, 3, 4, 5, 6, or 9 months, subject to the group's configured permitted terms. Older backups may retain previously accepted 7- or 8-month preferences and historical loan snapshots; restoring them does not enable those terms for new loans. The standard minimum loan amount is ₱500, and the configured group minimum/maximum loan amounts are validated.

A member with an outstanding loan cannot receive another loan. Loan issuance checks active membership, fiscal-year tier eligibility, the tier’s contribution-based or custom limit, any smaller configured loan caps, and available funds again inside the write transaction. New loans store their quoted principal, interest, total due, and term; repayments use these snapshots and never recalculate old loans at a new rate.

Each repayment must be at least the rounded monthly installment or the smaller final remaining balance, and cannot exceed the remaining total. The loan becomes paid only when repayments cover its total due. Repayment dates must be real dates no later than today; there is no automated installment schedule.

The selected-year treasury calculation is **contributions + repayments − principal of all disbursed loans (active and paid) − recorded distribution payouts**. Settling a loan does not remove its original principal from this calculation. Historical negative cash balances remain visible; lending availability cannot fall below zero. This is a balance derived from recorded transactions, not bank reconciliation.

### 6. Review and record sinking fund distribution

Open Distribution and select the fiscal year to review its distribution preview.

A fiscal year is eligible for payout recording only when:

- The fiscal year is closed.
- Its end date has arrived.
- Its configured Sinking Fund Distribution Date has arrived.
- All loans for that fiscal year are settled.
- There are contribution records to distribute.
- The member payouts have not all already been recorded.

The current calculation includes each member's recorded contributions and a contribution-weighted share of loan interest actually collected through repayments. Interest that is still outstanding is excluded. Inactive members retain their contribution-based entitlement. Integer-centavo allocation reconciles the earnings shares to the interest pool. The administrator records each member payout individually after the money has been handed over; the database checks eligibility and duplicate protection in the same transaction, and the payout reduces calculated treasury cash.

The current ledger does not include operating-expense entries, so operating expenses are not deducted from the distribution calculation.

### 7. Review Rules and Audit

Open Rules and Audit to review the group's policy summary and supported administrative and financial events, including recorded member, contribution, loan, repayment, fiscal-year, and distribution activity.

## Fiscal-year lifecycle

- The repository supports Draft → Active → Closed. Settings creates an active year immediately; a draft can be started explicitly.
- Only one year can be active per group. Starting another year never closes the current one automatically.
- Closure requires every non-cancelled/non-rejected loan to be marked paid and fully covered by recorded repayments. Settle loans while the year is still active.
- Closing preserves financial history and stops new contributions, loans, repayments, and assignment changes. A closed year cannot be reactivated through the database API or by selecting it in the UI.
- Fiscal-year dates, head/retention rules, and tier configuration are editable only while draft. Group financial settings also lock once any year has been activated.
- Active years cannot be deleted. Confirmed deletion of a draft or closed year removes that year’s tiers, assignments, contributions, loans, repayments, and distributions in one transaction; existing group-scoped audit history is retained and a deletion event is added.
- The fiscal-year identifier, date range, and distribution date are separate values. The distribution date cannot precede the end date.

The deletion confirmation summarizes affected records, including payouts, before the administrator confirms the destructive action. Selecting an old year is historical review, with no automatic migration or rewriting of its records.

## Settings, reports, and backups

The current Settings page contains fiscal-year management, group backup/report actions, and group archive/delete actions. It is not a general editor for every setting captured during initial group setup.

### Contribution CSV report

The Contribution CSV action is available from Overview and Settings. It includes the fiscal year, schedule, exact collection date, member, tier, allocated heads, due, paid, remaining and total FY contributions. The filename includes the collection date. It is a selected-period summary with FY totals, not a calendar-month aggregate.

The CSV is intended for reporting and spreadsheet review. It is not a complete backup and does not contain the relational data needed to restore a group.

### Member statements and printing

Go to **Members → View** for the member. The single Member Details dialog displays the member identity, fiscal-year summary and transaction histories. **Date range** filters the histories and exports within the FY already selected in the header:

- **Specific month:** a selected calendar month, clipped to the fiscal-year start/end dates.
- **Last 3 or 6 months:** a rolling range ending today or at the end of the selected FY, whichever is earlier, clipped to the FY start.
- **Entire fiscal year (default):** all ledger entries assigned to that FY, including recorded late settlements outside its calendar dates. No records from other FYs are included.

The statement provides contribution payment history, loan issuance and repayment details, a recorded full-FY balance or historical as-of balance for a narrower date range, and the member's fiscal-year interest/payout preview. The statement includes the FY collection schedule. Contribution rows display **Collection date → Paid on → Payment timing → Amount**. Timing is an informational display-only indicator relative to the recorded collection date: **Early / On time** (green), **1–3 days late** (warning), or **4+ days late** (red). Partial-payment rules and financial records are unaffected. **Fiscal-year interest is contribution-weighted**, using the same calculation as Distribution; it is not a separate monthly interest entitlement. Estimates can change before final distribution.

Choose **Export → Print statement** or **Save as PDF** to open a clean A4 print view with the browser print dialog (or press Ctrl+P in the print tab). Choose your printer for a hard copy or **Save as PDF** to create a PDF locally. Printing is read-only and does not create financial transactions. Pop-up permission may be required by the browser. **Export → Share via email** opens the print-ready statement with instructions to save the PDF and open an email draft; attach the saved file manually. No records are sent automatically.

### JSON backup download

The JSON Backup action downloads a full-group JSON backup for the selected group. It includes the group record and its associated members, fiscal years, tier settings and assignments, contributions, loans, repayments, group settings, distributions, and activity history.

Keep backup files in a safe location and export one before major changes or destructive actions.

### Restore a local JSON backup

Choose **Restore JSON Backup** in **Settings → Group Backups & Reports**, or on the initial **Create your first Sinking Fund Group** screen when the browser has no active group. Select a PondoTa JSON backup saved on the device. No Google Drive configuration, account, or placeholder group is needed.

The app reads and validates the file before showing a confirmation with the target group and record counts. A matching group ID prompts **Replace this group's data?**; a new group ID prompts **Restore this Sinking Fund Group?**. Replacement affects the group identified inside the file, even if another group is currently selected. Cancel leaves all records unchanged. Invalid files fail before replacement, and the same file can be selected again after cancellation or failure.

After a successful restore, the app opens the restored active group. An archived group stays archived; restoring its backup does not unarchive it. Local file restore uses the same validation and atomic replacement as Google Drive restore.

### Google Drive backup and restore

When configured and connected, the administrator can:

- Upload a complete backup of the selected group to their own Google Drive.
- View JSON backup files created by PondoTa.
- Select a listed backup and restore it after confirmation.

Google Drive is optional and does not replace IndexedDB as the live database. Backups are created on demand; the app does not automatically synchronize the local database to Drive.

### Restore integrity and historical compatibility

When restoring a backup whose group ID already exists, its records are replaced atomically; a different group ID adds a group. Restore validates required sections, workspace/FY/member/loan relationships, IDs and duplicate records, PHP integer-centavo amounts, loan snapshots and repayments, payout totals, and timestamps/statuses before writing. A primary-key collision with another group rejects the entire restore. Other groups remain unchanged; records are never merged. An existing group keeps its original sample/real classification.

Backup format version 1 and database schema version 3 are unchanged. Optional head-allocation histories are included and validated when present; older assignments without one retain their saved count. Legacy records may lack generated references or a distribution date, and valid historical records are not rewritten to satisfy new payment-date, head-limit, or installment policies. A legacy backup without the distributions section can be restored only when the target group has no existing payouts; otherwise it is rejected to protect payout history.

### Archive or permanently delete a group

- Archive Group keeps the group's records in the browser but removes it from the active group list.
- Permanently Delete Group removes the selected group and its associated records from the browser.
- The deletion flow asks the administrator to download a JSON backup first or explicitly continue without one, then type the exact group name to confirm.
- Sample groups are managed through Demo Space and cannot be archived or deleted through the normal group Settings actions.

## Demo Space

Open Demo Space from the header and choose a scenario before creating a sample group:

| Scenario | Starting state | What to test |
|---|---|---|
| **Active Treasury** | Active FY, paid/partial/unpaid weekly contributions, 19 settled and 56 active loans | Record payments, bulk-record received balances, borrow with an eligible member, inspect loan history, repay and settle loans |
| **Year-End Ready** | Historical closed FY, all 75 loans settled, distribution date reached, no payouts recorded | Review contribution-weighted distribution, record payouts, verify duplicate protection, export and restore a backup |
| **Multi-Year Membership** | One closed FY with 100 members and one active FY with 120 members; 90 shared identities, 10 historical-only, 30 current-only | Switch fiscal years, inspect historical status and allocations, enroll a returning member, review payment timing and print statements |

The four new scenarios (Daily Collections, Weekly Friday Collections, Kinsenas Collections and Monthly Collections) each have 120 members, varied loans and repayment histories. Sample amounts per head are ₱50 daily/weekly, ₱200 Kinsenas and ₱500 monthly. A cohort of 24 members has detailed contribution histories, including split payments; up to 75 borrowers receive eligible loans in ₱500 increments and varying terms. Reset an existing sample to regenerate current data.

The original two scenarios contain 120 active members (48 Bronze, 48 Silver, 24 Gold), 30 collection weeks, and 75 loans. They allocate 199 of 250 available heads, leaving 51 heads and 30 member slots available for testing. Bronze allows up to 2 heads; Silver and Gold allow up to 3. In Active Treasury, 45 members have never borrowed and settled borrowers can borrow again if their contribution/tier limit and treasury funds cover the request.

New sample groups use the same default lock on existing active-year shares. Active Treasury still permits registering new members within its remaining capacity; samples do not bypass the head-change policy.

Dates are generated relative to the device’s current calendar date: Active Treasury starts 29 weeks before the current Sunday, and Year-End Ready starts 54 weeks before it. Each year ends one calendar year after its start minus one day, with distribution on the following Sunday. The 30 collection weeks stay inside their FY. Loan issuance follows funded collection history, and repayments follow issuance using the normal minimum-installment rule.

The seed uses the same allocation validation, financial calculations, payment/loan references, audit record constructors, closure gate, and backup validation as ordinary records. It writes the generated group atomically. Once created, demo groups use the same repository reads and writes for every application workflow; there are no sample-only financial bypasses. `isSample` controls the demo badge and safe sample management.

Demo Space can create/open groups, open an existing sample, reset the current sample, and clear all samples. Reset generates a replacement and deletes the old sample in one transaction, checking the stored sample marker before deletion. Clear targets only groups whose stored `isSample` is exactly `true`, plus their group-owned rows; real groups are never selected. Existing sample groups are not silently reseeded—use Reset to get the current scenarios.

Demo Space is local to the same browser database and website origin as real groups.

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

### Configured preferences and live enforcement

The live ledger uses the FY's locked collection schedule and the quote uses flat monthly interest. The following fields are saved for policy reference but do not change automated transaction behavior:

- Contribution policy effective date and the multiple-head toggle; fixed/minimum head-allocation preferences are not independently enforced. Active member capacity and maximum head limits are enforced.
- Declining-balance calculation, repayment frequency/scheduling, disabling early repayment, late penalties, and loan increments.
- Approval requirements, configurable multiple outstanding loans, minimum membership days/paid periods, and requiring current contributions. Loans are issued active and the live rule allows one outstanding loan per member per FY.

Partial-payment policy, the active-year share-change setting, supported/group-permitted terms, configured loan amount caps, tier eligibility/custom limits, available funds, and lifecycle/date restrictions described above are enforced in the database workflow. New permitted share changes use dated allocation history, preserving earlier collection dues and historical payment/loan records. Allocations overwritten before this feature cannot be reconstructed: an older assignment without history uses its saved count until a prospective change is recorded.

### Group policy editing

The setup wizard saves group configuration during group creation. The current Settings page focuses on fiscal years, backups/reports, and group lifecycle actions; it is not a complete post-creation editor for every wizard option.

### Distribution and expenses

Distribution includes contributions and loan interest actually collected. There is no operating-expense ledger yet, so expenses are not deducted from the distribution calculation.

### Backup and restore

Full-group JSON backups can be downloaded and restored directly on the device, including recovery into an empty browser. Google Drive provides an optional second backup source. Restore replaces the matching group rather than merging records and cannot independently verify whether recorded cash movements occurred in real life. v1.3.0 reads legacy weekly backups, but older versions may reject or incorrectly handle flexible schedules. Keep an untouched pre-upgrade backup and avoid opening flexible-schedule data in older app versions.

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

## Appearance and theme

PondoTa uses the official Deep Forest Green, Vibrant Mint, and White brand palette. Light Mode is the default and uses a clean, airy mint-tinted background. Dark Mode uses deep forest surfaces and mint highlights. The header theme control switches between Light and Dark Mode, and the selected preference is saved in the current browser.

## Technology

- **Framework:** Next.js 16, React 19, TypeScript.
- **Styling:** Tailwind CSS.
- **Persistence:** Browser IndexedDB.
- **Testing:** Fast Node logic/IndexedDB tests using `tsx` and `fake-indexeddb`, plus Playwright tests for UI and responsive flows.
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
npm run test:logic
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
| **npm run test:logic** | Run fast Node logic tests against an in-memory IndexedDB implementation |
| **npm run test** | Run Playwright tests |
| **npm run check** | Run typecheck, lint, and Playwright tests |
| **npm run build** | Create the production build |
| **npm run start** | Serve the production build |

For financial and data-integrity changes, start with `npm run typecheck`, `npm run lint`, and `npm run test:logic`. The logic tests exercise real repository functions with an in-memory IndexedDB database, including rollback, concurrent writes, round-trip backups, sample isolation, and distribution rounding. Run a targeted Playwright test when a UI interaction needs browser verification; a full E2E run is not the primary logic check. `npm run check` retains its existing Playwright-inclusive behavior and does not run `test:logic` automatically.

The focused browser cases in `e2e/release-readiness.spec.ts` cover downloaded-file recovery into a clean browser, group replacement/isolation, malformed and cancelled imports, default and opted-in head changes, and a mobile recovery flow. Run them with `npx playwright test e2e/release-readiness.spec.ts --workers=1`; test availability does not imply a particular environment has executed them. The separate `e2e/demo-parity.spec.ts` covers the two demo scenarios.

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
| components/tabs/Contributions.tsx | Schedule-aware contribution ledger and payment actions |
| components/tabs/Loans.tsx | Loan eligibility, quotes, loan records, and repayment actions |
| components/tabs/Members.tsx | Member roster, head allocations, and tier assignments |
| components/tabs/GroupRulesAndAuditTrail.tsx | Group policy summary and Activity History |
| components/ui/ | Shared data table, dropdown, date picker, number input, and loading components |
| lib/db/indexed-db.ts | IndexedDB schema and database access |
| lib/db/workspaces.ts | Group creation, listing, archiving, and deletion |
| lib/db/group-configuration.ts | Group configuration types, defaults, and validation |
| lib/db/fiscal-years.ts | Fiscal-year lifecycle, tier settings, and member assignments |
| lib/db/contributions.ts | Schedule-aware contribution queries, payment recording, and bulk payment recording |
| lib/db/contribution-status.ts | Paid/partial/unpaid/overpaid classification and separate historical excess amounts |
| lib/db/financial-rules.ts | Shared financial validation, cash calculation, and record/audit preparation for real and sample data |
| lib/db/financial-transaction.ts | Scoped reads and atomic financial writes with lifecycle and policy checks |
| lib/db/member-allocation.ts | Shared member/head validation and historical tier/head carry-forward |
| lib/db/head-allocations.ts | Effective collection-date heads, prospective share changes, and current/reserved capacity |
| lib/db/loans.ts | Loan eligibility, creation, portfolio, and repayment operations |
| lib/db/loan-calculations.ts | Live loan quote calculation |
| lib/db/distributions.ts | Distribution calculation and payout recording |
| lib/db/workspace-backup.ts | Full-group JSON backup validation, export, and restore |
| lib/db/sample-workspace.ts | Isolated Demo Space seed and cleanup operations |
| lib/db/audit.ts | Group-scoped activity history |
| lib/db/workspace-settings.ts | Group financial settings persistence |
| lib/google-drive.ts | Optional Google Drive OAuth and backup operations |
| tests/ | Targeted financial, lifecycle, backup, demo, and isolation tests without a browser |
| e2e/ | Playwright end-to-end and responsive layout tests |

---

**Project repository:** https://github.com/dsaldariega/sinkingfund-monitoring

**Development branch:** dev
