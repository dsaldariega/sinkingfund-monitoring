# Sinking Fund Monitoring

A web-based sinking fund administration application for Philippine groups. The administrator manages multiple independent sinking fund groups from one browser profile.

> **Product principle:** The administrator owns the data; the application provides the tools to manage it.

## Public legal information

The application provides two public pages that can be opened without entering the administrator system:

- **Privacy Policy:** `/privacy-policy`
- **Terms of Service:** `/terms-of-service`

Both pages are linked from the bottom of the administrator system and include a **Back to system** link to return to the dashboard. The pages use plain language and list `dsaldariega@gmail.com` as the contact address. These are the application's current public-facing policy drafts; review them for legal and operational accuracy before treating them as final legal documents.

## Current product direction

- Philippine Peso (PHP / ₱) is the only supported currency. Currency is fixed throughout the application; group setup must not include a currency selector.
- No application login, member accounts, hosted financial database, Express backend, or Supabase.
- IndexedDB in the administrator's browser is the primary financial database.
- Google Drive is optional, administrator-authorized backup/restore only. It is not authentication, the live database, or automatic synchronization.
- Each group (currently represented internally as a workspace) is independent.
- One administrator/custodian manages the workspaces. No member logins, invitations, or additional admin accounts.
- Monthly CSV reports are separate from complete workspace backups.
- The existing `dev` branch is the active development branch. Do not work on `main` or create extra branches unless explicitly agreed.

## Settings structure and ownership

Settings are split into two separate scopes. This separation is a product requirement, not just a visual grouping. Each scope has its own purpose, persistence boundary, validation, and save behavior.

| Area                   | Scope                                                           | Depends on selected group? | Owns                                                       |
| ---------------------- | --------------------------------------------------------------- | -------------------------: | ---------------------------------------------------------- |
| **Workspace Settings** | The overall Sinking Fund Monitoring application in this browser |                         No | Application preferences and browser-level data management  |
| **Group Settings**     | One selected Sinking Fund Group                                 |                        Yes | That group's financial rules, configuration, and lifecycle |

### 1. App Settings — application-wide

App Settings belong to the administrator's application environment. They remain available even when no group exists or when the administrator switches between groups.

This area is intended for application-level concerns such as:

- General application preferences and interface behavior.
- Browser storage information and application data management.
- Future all-groups backup/restore and backup-related preferences.
- Other explicitly shared administrator preferences that should behave consistently across every group.

**App Settings must not contain** contribution amounts, loan interest, loan limits, member/head limits, tier eligibility, fiscal-year rules, or group archive/delete actions. Those are group-owned policies.

Current implementation: the Settings screen displays the App Settings section and explains its scope. Functional global preference controls, storage management, and all-groups backup/restore are not implemented yet. Do not present placeholders or inactive controls as working features.

### 2. Group Settings — selected group only

Group Settings belong to exactly one selected Sinking Fund Group. The page must identify the selected group by name, and the administrator must be able to understand which group's values are being edited.

This area owns the group's:

- Identity and descriptive information.
- Maximum member capacity, total available heads, default/minimum/maximum heads per member, and head-allocation policy.
- Contribution amount per head, frequency, collection schedule, partial-payment rules, multiple-head rules, and effective date.
- Loan interest rate and calculation method, minimum/maximum amounts, repayment terms/frequency, early repayment, late penalties, and the one-unpaid-loan-per-member rule.
- Bronze, Silver, and Gold tier configuration, loan eligibility, head limits, and loan-limit basis.
- Fiscal-year-specific settings, member tier assignments, and policy history.
- Group lifecycle actions, including archive and permanent deletion.

Current implementation:

- Select a group from the header, then open **Settings** to manage that group's settings and data.
- The Group Settings section is shown only when a group is selected and identifies that group.
- The currently editable financial defaults are **weekly contribution per head** and **monthly loan interest rate**. Saving them updates only the selected group's settings.
- Group creation captures the broader group configuration through the five-step setup wizard, including capacity/head rules, contribution rules, loan rules, and tier/eligibility policies.
- A complete post-creation editor for the group name, capacity/head limits, contribution schedule, loan calculation/repayment policies, and tier eligibility is **not yet implemented**. These broader policies can be reviewed in the current settings summary but should not be described as fully editable after creation.
- Group Settings includes group-level archive and permanent-delete actions. Permanent deletion offers a downloadable full-group JSON backup or an explicit continue-without-backup choice, then requires the exact group name.

### Scope and data-isolation rules

- App Settings and Group Settings must remain separate in navigation, headings, state, validation, save actions, and persistence.
- App Settings are available independently of group selection. Group Settings require a selected group.
- Switching the selected group must load that group's own settings; it must never carry another group's unsaved or saved financial values across.
- Every group-owned setting must be scoped by its stable internal `workspaceId`. Do not use a fake group ID for application-wide preferences.
- The existing IndexedDB `workspaceSettings` store is **group-scoped**, despite its legacy name. It currently holds per-group financial defaults and saved group configuration. It is not the application-wide App Settings store.
- If application-wide preferences need persistence, introduce a separate application-level store (with a versioned IndexedDB migration where required). Do not repurpose the existing group-scoped store.
- Group policy changes apply prospectively. Historical contributions, loan calculation snapshots, repayment schedules, and prior fiscal-year assignments must retain the values that applied when they were created.
- Record important group policy changes in that group's audit history.

## Group creation and configuration guide

The group creation process is being expanded into a guided setup. The interface should call a workspace a **Sinking Fund Group**; internal repository/model naming may continue to use `workspace` until a deliberate migration is implemented.

### 1. Group information

The administrator should define:

- **Sinking Fund Group Name** — required, unique enough for the administrator to identify the group.
- **Total Members** — maximum member capacity for the group.
- **Total Available Heads** — the group's overall head pool/capacity.
- **Default Heads per Member** — initial allocation for a newly registered member.
- **Head allocation policy** — support individual allocations while enforcing the group's total head pool and any configured per-member minimum/maximum. A group's configured defaults must not silently override an existing member's saved allocation.
- Currency is always PHP (₱). Do not show a currency field, dropdown, or multi-currency option.

Keep member capacity and head capacity distinct: one member may hold more than one head, and total allocated heads must not exceed the group's available head pool.

### 2. Contribution rules

Each group defines its own contribution policy. Configuration should include:

- Contribution amount per head (legacy default: **₱50.00**).
- Collection frequency (weekly, biweekly, or monthly).
- Collection day / collection schedule.
- Whether partial contributions are allowed.
- Whether members may hold multiple heads.
- Effective/start date for the policy.

Preserve the existing Sunday-start collection-week behavior as the default for weekly groups. A change to contribution settings applies to future collections only; previously recorded contributions retain their original amounts and dates. Prevent duplicate collections for the same member and collection period.

### 3. Loan rules and calculation

Loan settings belong to the group and should be configurable, including:

- Interest rate.
- Interest calculation method: flat/simple interest or declining balance.
- Minimum and maximum loan amounts. Loan amounts are entered freely above the minimum; there is no fixed amount-step setting.
- Available repayment terms and repayment frequency.
- Early repayment policy.
- Optional late-payment penalty and how it is calculated.
- Whether more than one outstanding loan per member is allowed.
- Whether approval is required before release.

The current implementation defaults include a **5% monthly flat/simple interest rate**, a **₱500 minimum loan**, and selectable terms of **1, 2, 3, 4, 5, 6, or 9 months**. Loan amounts are not restricted to fixed increments. Each member may have only one unpaid loan at a time. A membership level can also use a custom maximum loan amount. Treat these as current application defaults, not universal rules for every group.

Every loan must retain a snapshot of the interest rate, calculation method, term, fees/penalties, and relevant eligibility policy used when it was created. Later group policy changes must never silently recalculate an existing loan or its repayment schedule.

### 4. Bronze, Silver, and Gold membership tiers

Every group should have its own Bronze, Silver, and Gold tier configuration. Tiers are actual policy settings, not decorative member labels.

Each tier should support configuration for:

- Enabled/disabled status.
- Display name (Bronze, Silver, Gold by default).
- Whether members in the tier are eligible to apply for loans.
- Maximum heads per member (optional).
- Loan-limit basis:
  - **Member contributions:** calculate the limit from that member's own paid contributions in the selected fiscal year.
  - **Group contributions:** calculate the limit from total paid contributions in the selected fiscal year.
- Any tier-specific loan cap or multiplier, if introduced and explicitly configured.

**Compatibility defaults to preserve:**

| Tier   | Loan eligibility | Default loan-limit basis                    |
| ------ | ---------------- | ------------------------------------------- |
| Bronze | Eligible         | Member's own paid fiscal-year contributions |
| Silver | Eligible         | Member's own paid fiscal-year contributions |
| Gold   | Eligible         | Total paid fiscal-year contributions        |

These are the current repository defaults. Do not invent different Bronze/Silver/Gold monetary caps or multipliers. If the group needs tier-specific caps, expose them as explicit settings and validate them before activation.

Tier settings are configured for the group/fiscal year. A member's assigned tier and allocated heads must be stored as a fiscal-year assignment so historical reports and eligibility remain explainable. Changing a tier policy must not rewrite historical contributions, loans, or past assignments.

### 5. Loan eligibility and member policies

Allow each group to define additional eligibility conditions, such as:

- Minimum membership duration.
- Minimum number of contribution periods paid.
- Whether current contributions must be up to date.
- Loan-limit basis: member contributions, group contributions, or a supported combination.
- Maximum outstanding loans per member.
- Whether approval is required.

Eligibility must be checked again at loan creation, inside the same IndexedDB read/write transaction used to reserve funds. Display the reason when a member is not eligible.

### 6. Review and create

Recommended flow:

1. Enter group information.
2. Configure contribution rules.
3. Configure loan calculation and repayment rules.
4. Configure Bronze, Silver, and Gold.
5. Review a summary of all rules.
6. Create the group.
7. Create and activate a fiscal year for the group.
8. Register members and assign their tier and heads in that active fiscal year.

The setup should validate member capacity, total head pool, default heads, tier limits, and loan settings before saving. Group creation and its initial rules should be saved atomically where practical. Creating the group does not create a fiscal year automatically; the administrator must create and activate the fiscal year before registering members or starting group activity.

## Fiscal year required before group activity

Every Sinking Fund Group must have an **active fiscal year** before the administrator can register members or carry out member and financial activities.

Required order:

1. Create the Sinking Fund Group and set its rules.
2. Create the group's first fiscal year. It is saved as a draft.
3. Activate that fiscal year before continuing. If the group already has fiscal years but none is active, activate an existing draft year or create a new year and activate it.
4. Register members. Each new member is assigned to the active fiscal year with the selected tier and head allocation.
5. Record contributions, issue loans, and record loan repayments.

Rules enforced by the application and its IndexedDB operations:

- A member cannot be registered unless the group has an active fiscal year.
- Member details, head allocations, and member status cannot be changed unless the group has an active fiscal year.
- A member's tier and head allocation can only be assigned or changed in an active fiscal year.
- Contributions, bulk contribution generation, new loans, and loan repayments require the selected fiscal year to be active.
- A draft or closed fiscal year is not available for new member or financial activity. Select the active year before continuing.
- If no fiscal year is active, the application keeps group settings, backups, and fiscal-year management available and guides the administrator to create or activate a year.
- Group financial defaults (weekly contribution per head and monthly loan interest) can only be changed while every fiscal year is still a draft. Once any fiscal year is activated, these rules become read-only for that group; closing or deleting a fiscal year does not unlock them. Future rate changes should use a separately approved, fiscal-year-specific policy rather than editing the group's established defaults.
- Existing records remain available for viewing. Closing a fiscal year preserves its history; it does not make that year available for new activity.

Fiscal years created through the application are saved as drafts and must be activated deliberately. Close the current active year before creating another fiscal year. Only one fiscal year can be active for a group at a time.

### Fiscal-year date range

Each fiscal year has its own administrator-defined start and end dates; it is not restricted to January through December. The date range is independent of the dates entered for contributions, loans, and repayments: selecting an FY classifies the record under that FY, even when the transaction or collection date falls before its start date or after its end date. The FY date range is descriptive/administrative and must not silently reject an otherwise valid activity date. When creating an FY, choose the **From** date first; only Sundays are selectable so the period aligns with the weekly collection cycle. The **To** date automatically fills to one calendar year after the start date, minus one day, and can be manually adjusted before saving. Each FY has an explicitly selected **Fiscal Year** identifier (for example, **FY 26**) that is independent of its start and end dates. The administrator selects this identifier in the FY creation form, then chooses the date range separately. Each FY also has one required **Sinking Fund Distribution Date** for the planned single-day disbursement to members. It defaults to the first Sunday after the FY end date, updates to the next Sunday when the end date changes while the default is still in use, and can be set independently (including after the FY ends). The distribution date is shown with the FY summary and included in device and Google Drive backups. The administrator uses the selected FY identifier to select the FY and attribute members and financial records. The full administrator-defined date range remains visible as supporting information.

## Financial and historical data rules

- PHP only; use the peso symbol consistently. Do not mix currencies.
- Store money using integer minor units (centavos), not floating-point arithmetic.
- Contributions, loans, repayments, fiscal years, settings, and audit records must be scoped to the selected group/workspace.
- A policy update applies prospectively. Preserve historical contribution amounts and existing loan terms.
- Record important configuration changes in the audit history, including who/what changed, when, and the affected group/policy.
- Preserve financial records when a fiscal year is closed. Permanent group deletion requires a warning, an optional downloadable full-group JSON backup, and exact-name confirmation. The admin may explicitly continue without a backup.
- Do not silently merge conflicting financial records during restore.

## UI implementation and design reference

The uploaded `sinking_fund_monitoring_dashboard.tsx` is the primary visual and interaction reference. Follow its emerald-and-slate treasury-console design, sticky header, group and fiscal-year selectors, and adaptive navigation. Show all navigation destinations directly when the navigation container has enough measured width; move lower-priority destinations into **More** only when the actual available width requires it, and restore them as space becomes available. Determine fit from rendered item widths and the navigation container size rather than fixed viewport breakpoints. The More menu should not occupy space when every destination fits, and the navigation should not introduce horizontal scrolling or overlap adjacent content. Preserve a clear active state for whichever destination is currently inside More. Keep Settings directly accessible when no group exists. Follow the card hierarchy, responsive tables, status badges, and centered modal patterns. Do not copy its seeded demo financial data or its simulated Google Drive connection; use actual IndexedDB records and only implemented actions. Use Tailwind CSS utilities and lightweight CSS transitions. MUI is not used.

## Architecture and data ownership

- Next.js, React, TypeScript.
- IndexedDB is the primary/live database in the administrator's browser.
- No central financial database. Do not add Supabase or an Express backend.
- No application authentication. Anyone with access to the browser profile may be able to open the app and inspect or alter IndexedDB. IndexedDB is not encrypted by default; do not claim absolute privacy or tamper-proof security.
- Google Drive backup/restore is optional and user-authorized. Backups should be normal, visible files/folders in the administrator's Drive. Never commit OAuth secrets.
- Manual device-based export/import should remain possible even without Google Drive.
- Keep all group-owned records linked to a stable `workspaceId` until/if a deliberate schema migration renames the concept.

### Workspace/group data boundary

Every group is an independent data boundary. It has its own:

- Members and head allocations.
- Contribution rules and contribution records.
- Bronze/Silver/Gold tier settings and member assignments.
- Fiscal years.
- Loans, loan repayments, and loan calculation snapshots.
- Reports, exports, settings, and audit history.

One full backup represents one complete group/workspace and all records needed to restore it, including members, fiscal years, tier settings/assignments, contributions, loans, repayments, group settings, policy snapshots, and audit history. If a separate Organization entity is introduced beneath a group later, include it in that group's backup.

Full-group JSON backup and restore are available for the selected group. Device backup downloads a JSON file, and device restore accepts a previously downloaded backup file. Google Drive is an optional second destination: the administrator can connect their Google account, upload a visible JSON backup file, list backups created by Sinking Fund Monitoring, and restore a selected Drive backup. Device backup/restore remains available whether or not Google Drive is connected. Restore validates the backup format and restores one group atomically; when the same group ID already exists in this browser, the administrator must confirm replacing that group's records. A restore event is appended to the restored group's audit history. Other groups are not modified, and financial records are never merged. `NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` must contain the Google OAuth 2.0 Web application client ID, with the Drive API enabled and the deployed app origin plus local development origin configured as authorized JavaScript origins. The client ID is public by design; never put a client secret in the browser.

### Suggested IndexedDB stores

- `workspaces` (group records)
- `fiscalYears`
- `members`
- `tierSettings`
- `memberFiscalYears`
- `contributions` / `payments`
- `loans`
- `loanRepayments`
- `auditLogs`
- `workspaceSettings` (currently group-scoped financial settings; do not confuse with future application-wide App Settings)
- `backupMetadata` (if local backup history is needed)

Use versioned schema migrations and stable IDs. Do not create a second competing persistence layer.

## Existing business rules to preserve

### Contributions

- Legacy default is ₱50.00 per head per week, now configurable per group.
- Weekly collection weeks start on Sunday by default.
- Support full and partial contributions when enabled.
- Bulk weekly due generation records only the remaining amount due and prevents duplicates for the same member/week.
- Preserve group and fiscal-year attribution on contributions and audit events.

### Loans and repayments

- Preserve the existing quote/repayment behavior unless a group explicitly configures another calculation method.
- Current supported term defaults: 1/2/3/4/5/6/9 months. Loan amounts can be entered freely from the group's minimum amount, and each member may have only one unpaid loan at a time.
- Re-check tier eligibility, member limits, and available group funds when creating a loan.
- Repayments must be attached to the correct loan and must not exceed its remaining balance.
- Available funds must account for contributions received, repayments received, and principal reserved by unsettled loans.

### Fiscal years and tiers

- Fiscal years are group-scoped administrative periods. The administrator explicitly selects the FY identifier (for example, **FY 26**) independently of the date range, then selects a start date; the end date defaults to one calendar year later minus one day and remains editable. The distribution date defaults to the first Sunday after the end date and remains editable. The FY is selected explicitly and is independent of the dates of the activities attributed to it.
- The fiscal-year selector shows a non-selectable **Select fiscal year** placeholder and a create action when the selected group has no fiscal years.
- When fiscal years exist, the initial selection prefers the active year; if none is active, it prefers the latest available year. A newly created year is selected immediately after creation.
- Only one fiscal year may be active per group. Preserve draft configuration, activation, closure, and member assignment safeguards.
- Draft and closed fiscal years may be permanently deleted; an active fiscal year must be closed before it can be deleted. Fiscal-year deletion removes its year-specific financial/assignment records while preserving the audit trail.
- Fiscal-year create/close/delete actions use confirmation dialogs rather than browser-native alerts, with a success notification after the action completes.
- Bronze/Silver/Gold settings are initialized for each fiscal year and may be configured before activation.
- Tier editing is restricted after activation under the current implementation. Any future policy-change workflow must preserve historical assignments and snapshots.
- Validate per-member head limits and total allocated heads against the group's configured pool.

### Audit history

Maintain an append-only, traceable history for member changes, group/rule changes, contributions, loans, repayments, fiscal-year operations, imports, exports, backup/restore, and destructive actions. Include group and fiscal-year attribution where applicable.

## Current implementation status

The current application is a root-level Next.js web app with direct administrator access and an IndexedDB-backed administrator console. It supports creating, switching between, archiving, and permanently deleting multiple independent Sinking Fund Groups. The interface follows the supplied treasury dashboard reference, with a sticky header, custom Tailwind group and fiscal-year dropdowns, and adaptive navigation. All destinations appear directly when their measured widths fit inside the navigation container. When they do not, lower-priority destinations progressively move into **More**; they return automatically as the container grows. This is based on actual available container width rather than fixed viewport breakpoints, so the menu adapts to the space left by the header controls and does not overlap adjacent content or introduce horizontal scrolling. More is hidden whenever every destination fits, and its active state reflects the current destination when that page is tucked into the menu. When no group is selected, Settings remains directly accessible. The console also includes treasury overview cards, responsive ledger tables, status pills, and centered modal workflows.

Implemented administrator workflows include:

- **Group setup:** a five-step modal wizard for group information, contribution rules, loan rules, membership tiers/eligibility, and final review. Group creation saves the group, its validated configuration, and an initial audit event atomically in IndexedDB.
- **Group settings and lifecycle:** selected-group financial rules shown as read-only after a fiscal year is activated, group backup and restore, archive, and permanent deletion. Before the first activation, the group's financial defaults are configured during group setup; a separate post-creation editor is not exposed.
- **Fiscal years:** explicit FY identifier selection, custom date-range creation with a one-year-minus-one-day suggested end date, next-Sunday distribution-date default, draft/active/closed lifecycle, selector empty state with a create action, sensible default selection, and deletion of draft or closed years. An active year must be closed before deletion.
- **Members:** member registration, status management, and fiscal-year tier/head assignments. These actions require an active fiscal year; new members are assigned to that active year.
- **Contributions:** weekly contribution summaries, partial/full contribution recording, and bulk generation of remaining weekly dues, with group and fiscal-year attribution. Recording payments or generating dues requires the selected fiscal year to be active.
- **Loans and repayments:** loan quote/eligibility checks, available-fund checks, loan creation, repayment recording, and repayment history. Creating loans and recording repayments requires the selected fiscal year to be active.
- **Sinking Fund Distribution:** for a closed fiscal year, the administrator can review each member's total contributions plus a contribution-weighted share of loan interest actually collected. Distribution is available only on/after the configured distribution date and after all loans in that fiscal year are settled. The administrator records each member payout individually after handing over the funds; each record is saved with its payment date and a dedicated audit event. Duplicate payouts are blocked. Interest still owed is excluded; because there is not yet an expense ledger, operating expenses are not deducted from the earnings figure.
- **Audit:** group-scoped audit history for supported administrative and financial actions.
- **Confirmation and feedback:** supported fiscal-year and group lifecycle actions use in-app confirmation dialogs instead of browser-native alerts; completed actions show an in-app success notification.

App Settings and Group Settings remain separate. App Settings currently explains the application-wide scope; functional global preferences, browser-storage management, and all-groups backup/restore are not implemented. Group Settings displays the selected group's weekly contribution-per-head and monthly loan-interest defaults. The database update operation rejects changes once any fiscal year has moved beyond draft, even if the year is later closed or deleted. These defaults are not edited after activation; future policy changes should be versioned by fiscal year. The complete editor for all wizard policies is not implemented.

Important implementation boundary: the setup wizard captures and persists the group's configurable policies, but the existing contribution and loan workflows still use their current weekly/legacy behavior. Saved contribution frequency, advanced head/member limits, alternate loan calculation methods, repayment options, and all tier/eligibility policies have not yet been fully wired into the live financial workflows. Do not treat every wizard setting as an enforced runtime rule until that integration is complete. Existing financial records and loan terms must remain unchanged during that future integration.

A full-group JSON backup can be downloaded to the device or uploaded to the administrator's Google Drive from Group Settings. Device restore and Google Drive restore are available from the same area. Google Drive connection uses the browser-based Google Identity Services token flow with the `drive.file` and email scopes; the access token is held in memory for the current browser session and is not stored in IndexedDB or local storage. Drive backups are normal, visible JSON files in the administrator's Drive. The restore flow validates versioned backup data and replaces only the matching group ID in one IndexedDB transaction after explicit confirmation; it never merges financial records or changes other groups. Configure `NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` with a Google OAuth 2.0 Web application client, enable the Drive API, and add the deployed app origin and local development origin as authorized JavaScript origins. Never put a client secret in the browser.

## Development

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

- `npm run dev` starts the local development server.
- `npm run check` runs typecheck, lint, and Playwright tests.
- `npm run build` creates the production build; `npm run start` serves that build.
- Use `npm install` to install and reconcile dependencies with the current package manifest and lockfile before relying on `npm ci` in a clean environment.
- The repository currently contains a GitHub Actions workflow that runs checks and a production build on pushes and pull requests targeting `dev` and `main`. It does not deploy the application.
- The Express backend, Supabase authentication, and legacy API client have been removed.

## Development workflow

- Work on the existing `dev` branch.
- Leave `main` untouched unless explicitly asked.
- Do not create extra branches.
- Keep changes focused and phased; prefer one coherent commit per phase.
- Before merging `dev` into `main`, run `npm run check` and `npm run build` from the repository root. Report any checks that could not be run; do not describe unexecuted checks as passing.
- Update this README whenever an approved product, architecture, or business-rule decision changes.

## Key repository modules

- `lib/db/indexed-db.ts` — versioned IndexedDB schema and low-level access.
- `lib/db/workspaces.ts` — workspace/group create, list, update, archive, and atomic permanent deletion operations; `createConfiguredWorkspace` saves the group and its validated initial policies atomically.
- `lib/db/workspace-backup.ts` — exports one complete group and its workspace-owned records as a versioned JSON backup.
- `lib/db/group-configuration.ts` — versioned group setup types, PHP defaults, Bronze/Silver/Gold defaults, and validation.
- `lib/db/fiscal-years.ts` — fiscal-year operations, tier defaults/configuration, and member assignments.
- `lib/db/contributions.ts` — weekly contribution summaries, partial/full recording, and bulk due generation.
- `lib/db/loans.ts` — loan quotes, tier eligibility, available-fund checks, loan creation, and repayments.
- `lib/db/distributions.ts` — contribution-weighted member distribution previews and atomic year-end payout recording.
- `lib/db/workspace-settings.ts` — legacy-named, group-scoped financial settings; this is not the application-wide App Settings area.
- `lib/db/audit.ts` — paginated, group-scoped audit history.
- `components/workspaces/GroupSetupWizard.tsx` — five-step sinking fund group setup and policy review.
- `components/workspaces/AdminWorkspaceConsole.tsx` — shared IndexedDB-backed administrator console, group selector, and new-group flow.


## Demo Space

The `/demo-space` route provides an isolated sample workspace for product walkthroughs. Use **Create Sample Group** to seed a Philippine sinking fund example with 35 uniquely named members, a randomly generated demo group name, an active FY 26, Bronze/Silver/Gold assignments, 12 weeks of varied contribution activity (including partial and missed payments), eight sample loans, and repayment history.

Demo workspaces are marked with `isSample: true` on the workspace record. All seeded records use that workspace's own ID and are written in a single IndexedDB transaction. The Demo Space page's **Clear Sample Data** action rechecks the sample marker and deletes only records indexed to sample workspace IDs in one transaction. Real workspaces and their records are not selected by this cleanup operation.

All monetary amounts in the seed data are integer minor units (centavos); PHP is the only supported currency. Sample loan audit entries retain the 5% flat monthly rate and calculation-method snapshot used to generate the example.
