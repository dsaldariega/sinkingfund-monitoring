# Sinking Fund Monitoring

A web-based sinking fund administration application for Philippine groups. The administrator manages multiple independent sinking fund groups from one browser profile.

> **Product principle:** The administrator owns the data; the application provides the tools to manage it.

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

The application must expose two clearly separate settings areas. They must not share a form, save action, or persistence scope.

### 1. Workspace Settings (application-wide)

Workspace Settings apply to the administrator's overall Sinking Fund Monitoring environment in this browser profile. They are not tied to whichever Sinking Fund Group is currently selected, and changing them must not alter any group's financial rules or historical records.

This area is reserved for application-wide concerns, such as:

- Application preferences and interface behavior.
- Browser-local data management and storage information.
- Global backup/restore tools that operate across groups, when implemented.
- General administrator-side defaults that are intentionally shared by all groups.

Do not place group contribution amounts, loan rates, tier rules, member/head limits, fiscal-year policies, or group deletion controls here. Do not invent global defaults that silently override a group's own configuration.

### 2. Group Settings (selected Sinking Fund Group)

Group Settings apply only to the currently selected Sinking Fund Group. Every group has its own independent values and saving changes in one group must not affect another group.

This area owns:

- Group identity and descriptive information (group name and description).
- Member capacity, total available heads, and head-allocation rules.
- Contribution amount, frequency, collection schedule, partial-payment rules, and effective date.
- Loan interest, calculation method, loan limits/increments, repayment terms/frequency, early repayment, late penalties, and outstanding-loan rules.
- Membership eligibility requirements and Bronze/Silver/Gold tier policies.
- Group/fiscal-year-specific financial settings and policy history.
- Group lifecycle actions, including archive and permanent deletion with the required backup offer and exact-name confirmation.

Group configuration must remain isolated by its stable internal `workspaceId`. Policy changes apply prospectively and must not rewrite historical contributions, loan snapshots, repayment schedules, or prior fiscal-year assignments.

### Settings separation rules

- The navigation and page headings must clearly distinguish **Workspace Settings** from **Group Settings**.
- Workspace Settings remain available independently of the selected group. Group Settings require a selected group and must identify which group is being edited.
- Each settings area must have its own save behavior and validation.
- Do not store application-wide preferences in a group-owned `workspaceSettings` record.
- Keep group financial settings and policies scoped to the selected group's `workspaceId`; a future global settings store should not use a fake group ID.
- The current `workspaceSettings` IndexedDB store is group-scoped despite its legacy name. It currently stores per-group financial defaults and the saved `groupConfiguration`. Do not reinterpret it as the new application-wide Workspace Settings store without a versioned migration.
- Workspace Settings now has a clearly separate application-wide section in the administrator console. It currently explains the intended scope and does not expose inactive controls; actual global preferences, storage management, and all-groups backup/restore remain planned. Group Settings is a separate section for the selected group's existing financial defaults and group lifecycle actions. The full group policy editor is not yet implemented after initial group creation.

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
- Minimum loan amount, maximum loan amount, and permitted increments.
- Available repayment terms and repayment frequency.
- Early repayment policy.
- Optional late-payment penalty and how it is calculated.
- Whether more than one outstanding loan per member is allowed.
- Whether approval is required before release.

The current implementation defaults are a **5% monthly flat/simple interest rate**, **₱500 minimum**, **₱500 increments**, and terms of 1, 2, 3, 4, 5, 6, 9, 12, 18, or 24 months. Treat these as migration-compatible defaults, not universal rules for every group.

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

| Tier | Loan eligibility | Default loan-limit basis |
|---|---|---|
| Bronze | Eligible | Member's own paid fiscal-year contributions |
| Silver | Eligible | Member's own paid fiscal-year contributions |
| Gold | Eligible | Total paid fiscal-year contributions |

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
7. Create/activate its fiscal year and register or assign members.

The setup should validate member capacity, total head pool, default heads, tier limits, and loan settings before saving. Group creation and its initial rules should be saved atomically where practical.

## Financial and historical data rules

- PHP only; use the peso symbol consistently. Do not mix currencies.
- Store money using integer minor units (centavos), not floating-point arithmetic.
- Contributions, loans, repayments, fiscal years, settings, and audit records must be scoped to the selected group/workspace.
- A policy update applies prospectively. Preserve historical contribution amounts and existing loan terms.
- Record important configuration changes in the audit history, including who/what changed, when, and the affected group/policy.
- Preserve financial records when a fiscal year is closed. Permanent group deletion requires a warning, an optional downloadable full-group JSON backup, and exact-name confirmation. The admin may explicitly continue without a backup.
- Do not silently merge conflicting financial records during restore.

## UI implementation and design reference

The uploaded `sinking_fund_monitoring_dashboard.tsx` is the primary visual and interaction reference. Follow its emerald-and-slate treasury-console design, sticky header, group selector, compact horizontal navigation, card hierarchy, responsive tables, status badges, and centered modal patterns. Do not copy its seeded demo financial data or its simulated Google Drive connection; use actual IndexedDB records and only implemented actions. Use Tailwind CSS utilities and lightweight CSS transitions. MUI is not used.\n\n## Architecture and data ownership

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

Manual full-group JSON backup download is now available from the permanent-deletion confirmation flow. It includes the selected group and its workspace-owned records, including financial activity, policy settings, and audit history. A restore/import flow is not implemented yet. Google Drive remains planned as optional workspace-level backup/restore. `NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` is a configuration placeholder; use a Google OAuth 2.0 Web application client, enable the Drive API, and configure authorized JavaScript origins. Never put a client secret in the browser.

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
- `workspaceSettings` (currently group-scoped financial settings; do not confuse with future application-wide Workspace Settings)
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
- Current supported term defaults: 1/2/3/4/5/6/9/12/18/24 months.
- Re-check tier eligibility, member limits, and available group funds when creating a loan.
- Repayments must be attached to the correct loan and must not exceed its remaining balance.
- Available funds must account for contributions received, repayments received, and principal reserved by unsettled loans.

### Fiscal years and tiers

- Fiscal years are group-scoped; only one fiscal year may be active per group.
- Preserve draft configuration, activation, closure, and member assignment safeguards.
- Bronze/Silver/Gold settings are initialized for each fiscal year and may be configured before activation.
- Tier editing is restricted after activation under the current implementation. Any future policy-change workflow must preserve historical assignments and snapshots.
- Validate per-member head limits and total allocated heads against the group's configured pool.

### Audit history

Maintain an append-only, traceable history for member changes, group/rule changes, contributions, loans, repayments, fiscal-year operations, imports, exports, backup/restore, and destructive actions. Include group and fiscal-year attribution where applicable.

## Current implementation status

The current application has a root-level Next.js web app, direct administrator access, workspace selection/create/archive/permanent deletion, workspace-scoped IndexedDB repositories, fiscal-year operations, member registration/status, weekly contribution entry and bulk due generation, loans/repayments, separate Workspace Settings and Group Settings sections, and recent audit history. The administrator console now follows the supplied treasury dashboard reference: sticky compact header, group switcher, fiscal-year selector, compact horizontal tabs, treasury overview cards, progress indicators, responsive ledger tables, status pills, and centered modal workflows for group setup, member registration, contribution recording, loan creation, repayments, and fiscal-year creation. Tab changes are handled within one persistent client-side console with browser back/forward support and no route-level component remount. Workspace Settings is application-wide and currently documents its planned scope; Group Settings contains the selected group's financial defaults and group lifecycle actions. Permanent group deletion offers a complete JSON backup download, an explicit continue-without-backup choice, and exact group-name confirmation before removing all group-owned records in one IndexedDB transaction.

The guided group setup now opens in a centered modal with backdrop blur, entrance motion, close/cancel actions, and a five-step interactive wizard for group information, contribution rules, loan rules, membership tiers/eligibility, and final review. The wizard saves the group, its versioned configuration, and an initial audit event atomically in IndexedDB. It supports creating additional groups and switching between active groups in the administrator console. PHP is fixed and no currency selector is shown. The configuration model validates capacities, schedules, loan settings, and tier rules before creation.

Important implementation boundary: the wizard now captures and persists the group's configurable policies, but the existing contribution and loan workflows still use their current weekly/legacy behavior. The next phase must wire the saved contribution frequency, head/member limits, loan calculation method, repayment options, and tier/eligibility policies into the financial repositories before presenting all of those settings as enforced live rules. Existing financial records and loan terms must remain unchanged during that integration. JSON backup download is available for group deletion; JSON restore/import, Google Drive backup/restore, and monthly CSV exports are not yet complete.

## Development

Run all commands from the repository root:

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

- `npm run check` runs typecheck, lint, and Playwright tests.
- CI is intended to run checks before the production build.
- The Express backend, Supabase authentication, and legacy API client have been removed.

## Development workflow

- Work on the existing `dev` branch.
- Leave `main` untouched unless explicitly asked.
- Do not create extra branches.
- Keep changes focused and phased; prefer one coherent commit per phase.
- Before calling a phase complete, run typecheck, lint, tests, and production build, and report any checks that could not be run.
- Update this README whenever an approved product, architecture, or business-rule decision changes.

## Key repository modules

- `lib/db/indexed-db.ts` — versioned IndexedDB schema and low-level access.
- `lib/db/workspaces.ts` — workspace/group create, list, update, archive, and atomic permanent deletion operations; `createConfiguredWorkspace` saves the group and its validated initial policies atomically.
- `lib/db/workspace-backup.ts` — exports one complete group and its workspace-owned records as a versioned JSON backup.
- `lib/db/group-configuration.ts` — versioned group setup types, PHP defaults, Bronze/Silver/Gold defaults, and validation.
- `lib/db/fiscal-years.ts` — fiscal-year operations, tier defaults/configuration, and member assignments.
- `lib/db/contributions.ts` — weekly contribution summaries, partial/full recording, and bulk due generation.
- `lib/db/loans.ts` — loan quotes, tier eligibility, available-fund checks, loan creation, and repayments.
- `lib/db/workspace-settings.ts` — legacy-named, group-scoped financial settings; this is not the application-wide Workspace Settings area.
- `lib/db/audit.ts` — paginated, group-scoped audit history.
- `components/workspaces/GroupSetupWizard.tsx` — five-step sinking fund group setup and policy review.
- `components/workspaces/AdminWorkspaceConsole.tsx` — shared IndexedDB-backed administrator console, group selector, and new-group flow.
