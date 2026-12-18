# Administrator Workflows

This document describes the current user-facing workflows. Screen labels can change; verify the current UI before using these instructions as chatbot answers.

## Main navigation

The administrator console is opened directly; there is no sign-in page. The header provides the Sinking Fund Group selector, New Group action, current active fiscal-year indicator, Demo Space, and Settings. Main sections are Overview, Contributions, Loans, Distribution, Members, and Rules and Audit. On smaller screens, navigation adapts to a bottom bar and a More area. The footer links to Privacy Policy and Terms of Service.

## Create a group

Choose **New Group** and complete the five-step wizard:

1. **Group Details** — group name, member capacity, available heads/shares, and member head allocation policy.
2. **Contribution Rules** — amount per head, collection frequency/day, effective date, and partial/multiple-head options.
3. **Loan Rules** — monthly interest rate, calculation method, amount limits, repayment options, and other policy fields.
4. **Member Tiers** — Bronze, Silver, Gold tier names/settings, loan eligibility and loan-limit configuration.
5. **Review & Create** — review the configuration and create the group.

The currency is PHP. Group creation saves the group and its initial configuration, but does not automatically create a fiscal year or members. Create a fiscal year next.

## Fiscal years

Use **Settings → Fiscal Year Management** to create and manage fiscal years. A fiscal-year record has a year name/number, start date, end date, optional Sinking Fund Distribution Date, and status (draft, active, or closed).

The normal Settings creation flow creates the fiscal year as **active**. Only one active fiscal year may exist per group, so the Create Fiscal Year action is disabled while one is active. Close the active year before creating the next one.

A draft fiscal year can be started with **Start Year**. Starting a draft assigns existing, unassigned members to the first enabled tier and carries over each member's current head count. The current activation operation rejects the start if another fiscal year is active; close that year first. Note: the confirmation copy currently says the active year will be closed automatically, but the operation does not do that. See [Known limitations](./known-limitations.md).

Closing an active year retains its financial records. Closed years remain available for historical review but the current UI does not offer a way to reactivate them. The UI offers deletion for draft and closed years after an impact summary and confirmation. Deletion permanently removes the selected year's tier settings, member assignments, contributions, loans, and repayments; a deletion audit event is recorded. Active fiscal years cannot be deleted.

On initial load and after refresh, the selected fiscal year defaults to the active year when one exists; otherwise the newest year by start date is selected. Selecting a closed year is for historical review only.

## Members and tiers

Open **Members** with an active fiscal year. Choose **Add Member**, enter a unique member name, choose an enabled tier, and assign at least one share/head. The app checks the member capacity, group and fiscal-year head pool, and the strictest configured per-member/tier limit before saving. Member names are unique within the group after Unicode normalization, trimming, whitespace collapsing, and case-insensitive comparison. Optional notes are stored with the member profile.

A member profile belongs to the group. Their tier and allocated shares belong to the selected fiscal year. The profile's head count is separate from the fiscal-year allocated share count: adjusting shares in the Members table does not change the profile head count. When a new fiscal year is activated, existing unassigned members are assigned to the first enabled tier using their profile head count, subject to the new year's and group's head limits.

Tier rules are configured for Bronze, Silver, and Gold in the fiscal-year setup. Tier rules can be edited only while the year is draft and become locked after activation. In the active year, the Members table allows increasing or decreasing an existing member's allocated shares within the applicable limits; the current UI does not provide a tier-change action for an existing member.

Use **Deactivate** to remove a member from active contribution and loan workflows while retaining their profile, assignments, and financial history. **Reactivate** restores the member to active workflows without resetting history. Permanent deletion is available only for inactive members with no contribution or loan records. If financial history exists, retain the member as inactive instead of deleting them.

## Contributions

Open **Contributions** with the intended group and fiscal year selected. Choose a Sunday-start **Collection Week** and a **Payment Date** (defaults to the current date). The payment date cannot be in the future. The selected collection week and payment date serve different purposes: the collection week identifies which weekly due is being paid, while the payment date records when the money was received.

The ledger lists active members assigned to the selected fiscal year and shows their tier, allocated heads, amount due, paid this week, balance due, total paid this fiscal year, and payment status. Weekly due is allocated heads multiplied by the workspace's weekly contribution per head. The summary shows totals due, paid, and remaining for the selected week. Use the status filters to narrow the member list.

Choose **Record Payment** beside a member to enter a positive PHP amount. The amount cannot exceed that member's remaining due for the selected week. If partial payments are enabled, the administrator can record a smaller amount and return later to pay the balance. If partial payments are disabled, the full remaining due must be paid in one entry. The app asks for an additional confirmation for unusually large manual contributions (PHP 100,000 or more). A successful payment refreshes the weekly summary and fiscal-year total and creates an audit record.

Choose **Add Remaining Weekly Contributions** to generate the unpaid balance for every eligible assigned member for the selected week. Review and confirm the bulk action. Existing payments are preserved; fully covered members are skipped. This operation requires an active fiscal year and every active group member assigned to that year. It generates the full remaining amount for each member rather than splitting it into partial payments. Re-running it after balances are covered does not create duplicate dues.

Contributions can only be recorded or bulk-generated in an active fiscal year. A draft or closed fiscal year can be selected for historical review, but the contribution ledger is read-only in that state. If an active fiscal year exists but a different year is selected, the UI explains that the selected view is read-only.

The current ledger is weekly even though the setup wizard stores weekly, biweekly, or monthly contribution-frequency choices. The selected collection week is not validated against the fiscal year's configured start/end dates. The payment date is validated as a real date and cannot be later than today, but it is not required to be inside the collection week or fiscal-year date range.

## Loans and repayments

Open **Loans** with the intended group and fiscal year selected. Select an active member to view their eligibility result, fiscal-year contribution basis, tier loan limit, and available group fund. An eligible result does not mean every requested amount will be accepted: the issue transaction rechecks the requested amount against the tier limit and current available fund.

Review the quote before issuing a loan. The live quote uses flat/simple monthly interest: principal × monthly interest rate × term in months. Total due is principal plus interest, and the monthly installment is the rounded total due divided by the term. Supported terms are 1, 2, 3, 4, 5, 6, or 9 months. The shared calculator requires at least PHP 500; saved group minimum/maximum amounts and allowed terms are also checked when group configuration is present. Loan issuance is immediate and creates an active loan record plus an audit event.

The available fund is calculated from contributions plus repayments received, minus the principal of loans that are not paid, rejected, or cancelled. It is scoped to the selected workspace and fiscal year and cannot display below zero. The transaction checks the latest balance again before issuing.

To record a repayment, choose **Record Payment** on an active loan. Enter a valid payment date (not in the future) and a positive amount. The amount must be at least the rounded monthly installment, unless it is the smaller final balance, and cannot exceed the remaining total due. When cumulative repayments reach the total due, the loan status changes to **paid**. Use **History** to review repayments, newest first. Repayments can only be recorded while the selected fiscal year is active.

## Distribution

Open **Distribution** and select a fiscal year to view the payout preview. Payout recording is available only when the year is closed, the year end date has arrived, a configured distribution date has arrived, loans are settled, contribution records exist, and the payouts are not already all recorded.

The preview totals every contribution record in the selected fiscal year and adds loan interest actually realized through repayments. For each loan, interest is realized proportionally as repayments are received, capped at the loan's recorded interest; unpaid interest is excluded. The realized-interest pool is allocated among members in proportion to their total recorded contributions, using centavo-safe rounding so the member shares sum to the pool. Each member's payout is their own contributions plus their allocated earnings share.

The fiscal year must be closed, its end date and scheduled distribution date must have arrived, all loans must be settled, and at least one member must have contributions. Record payouts one member at a time, only after the money has actually been handed over. The app stores the member payout and an audit event; it does not debit a separate cash/bank balance because there is no separate cash ledger. There is no operating-expense ledger, so expenses are not deducted.

## Rules and Audit

Open **Rules and Audit** to review the current group policy summary and recent activity. The screen shows up to the 50 newest audit records for the selected fiscal year. It is not a complete searchable or exportable audit archive. Some group-wide and member-profile audit events are not associated with a fiscal-year ID and therefore do not appear in this selected-year view.

## Settings, reports, and backups

Settings contains fiscal-year management, group report/backup actions, Google Drive connection and restore, and group archive/delete actions. It does not currently expose group name/description editing or a post-creation editor for financial or tier policy settings. The underlying financial-settings helper also rejects changes once any fiscal year is active or closed.

- **Monthly CSV** is available from Overview and Settings. Despite its label and filename, its period due/paid columns describe the currently selected weekly collection period; a separate column gives each listed member's fiscal-year-to-date contributions. It includes member name, tier, allocated heads, period due, period paid, and FY contributions. It is not a restorable backup or a complete loan/repayment/distribution history export.
- **JSON Backup** downloads the selected group's complete data across all fiscal years, including member records, assignments, contribution and loan records, repayments, settings, distributions, and audit history. The file contains confidential member and financial information.
- **Google Drive** can upload and list Sinking Fund Monitoring JSON backups and restore a selected backup after confirmation. Google Drive stores a backup copy; it is not live synchronization.
- Local JSON-file import is not currently exposed in the console.
- **Archive Group** hides a group from the active group list but retains its records. Archived groups are excluded from normal group selection and financial repository reads.
- **Permanently Delete Group** removes the group and all associated records from every IndexedDB store. The confirmation flow offers a JSON backup first, allows the administrator to continue without one, and requires typing the exact group name. Group deletion also removes its audit history.
- Sample groups are managed in Demo Space, not through normal group archive/delete actions.

### Restore behavior

Selecting a Google Drive backup first downloads and validates its JSON structure, then asks for explicit confirmation. If the backup's group ID already exists in this browser, restoring replaces that group's records across all stores; it does not merge the backup with current data. If the group ID does not exist, the group and its records are added without changing other groups. A restore audit event is written. The restore validation checks the backup format/version, allowed store names, record IDs, and matching workspace IDs; it is not a full deep validation of every record field.

## Demo Space

Demo Space creates and manages sample groups in the same browser database. A sample group is marked `isSample` and uses the normal application screens. The current sample seed creates 120 active members, an active FY 26, Bronze/Silver/Gold assignments, 30 weeks of contribution history with missed and partial examples, 75 loans, and repayment activity. Sample groups use their own workspace IDs and are isolated from manually created groups.

Use **Reset Sample** to create a fresh sample group and then delete the old sample group. Use **Clear Sample Groups** to delete every workspace explicitly marked as sample, including its associated records across all stores. Clearing samples does not target manually created groups. Sample groups are managed through Demo Space, not normal archive/delete actions.

Available actions include creating/opening a sample group, opening an existing sample group, resetting the current sample, and clearing all sample groups. Cleanup targets records belonging to groups marked as sample; it must not affect manually created groups.
