# Known Limitations and Unsupported Behavior

This page deliberately distinguishes what the setup form can store from what the live workflows currently enforce. The future AI assistant must disclose these limitations rather than describe configuration fields as working features.

## Fiscal years

- The draft-year **Start Year** confirmation currently says that any active fiscal year will be closed. The activation operation does not close another active year; it rejects the action if one exists. The administrator must close the current active year first. Do not tell users that starting a draft automatically closes the current year.
- The current Settings UI only offers **Start Year** for draft years. Closed years can be viewed and deleted, but cannot be reactivated through the current UI.
- The underlying activation helper does not itself provide a separate user-facing reactivation workflow for closed years. Treat closed years as historical in chatbot answers.

## Contributions

- The live contribution ledger and bulk generation are weekly with Sunday-start weeks. Biweekly/monthly contribution frequency selections are not implemented end-to-end.
- The selected collection week must be a valid Sunday, but the backend does not enforce that it falls within the selected fiscal year's configured start/end dates. The collection week may be outside that date range and the record is still assigned to the selected fiscal-year ID.
- The payment date must be a valid date no later than today, but it is not required to fall within the collection week or fiscal-year date range. Do not equate payment date with collection week.
- The weekly summary requires every active workspace member to have an assignment in the selected fiscal year. Bulk generation has the same requirement; otherwise the operation is rejected.
- The partial-payment preference is enforced by the administrator console form. The lower-level recording function enforces a positive amount and prevents an amount above the remaining weekly due, but does not independently enforce the group's partial-payment preference.
- The weekly summary clamps remaining due to zero, and the supported recording function rejects amounts above the remaining due. Therefore, the UI's Overpaid status/filter is not normally reachable through supported payment entry.
- Bulk generation creates each eligible member's full remaining weekly balance. It does not split a balance into smaller payments based on the partial-payment preference.
- The Contributions screen is a weekly member summary, not a paginated transaction-history screen. It shows per-member weekly totals and fiscal-year totals; individual payment records can be reviewed through the relevant audit/history/report views.
- The setup wizard stores weekly, biweekly, or monthly frequency choices, but the live ledger and bulk generation remain weekly.

## Loans

- The live quote calculation is flat/simple monthly interest. Declining-balance interest is selectable in group setup but is not implemented by the quote calculator.
- Repayment frequency is not scheduled or enforced. Repayment entry instead requires at least one rounded monthly installment (or the smaller final balance); due dates, missed installments, and installment-by-installment schedules are not tracked.
- The `allowEarlyRepayment` setting is not enforced. The live repayment validation allows a payment larger than the monthly installment, including an early payoff, as long as it does not exceed the remaining balance.
- The configured `loanIncrementMinor` is not enforced when issuing a loan.
- Late-payment penalty settings are not applied. The application does not calculate overdue penalties or automatically assess late charges.
- The `approvalRequired` setting is not enforced: successful loan creation immediately creates an `active` loan rather than a pending approval request.
- The `allowMultipleOutstandingLoans` and `maximumOutstandingLoansPerMember` settings are not enforced as configurable counts. The live workflow always blocks a new loan while the member has any loan not marked `paid`, `rejected`, or `cancelled`.
- Advanced eligibility settings such as minimum membership days, minimum paid periods, and requiring current contributions are stored/validated as configuration but are not checked by the live loan eligibility or creation workflow.
- Tier enabled/loan-eligible flags, tier loan-limit mode, custom loan amount, and available fund checks are enforced. A loan-eligibility preview reports the tier limit and available fund; the requested amount is validated again during loan creation.
- Repayments must be positive, no greater than the remaining total due, and at least the rounded monthly installment unless the final balance is smaller. Repayment dates must be valid and not in the future, but are not constrained to a scheduled due date or fiscal-year date range.
- Supported quote terms are 1, 2, 3, 4, 5, 6, and 9 months. The shared quote calculator enforces PHP 500 minimum principal; group minimum/maximum and allowed term checks are applied during creation when group configuration is present.

## Members, tiers, and audit history

- Existing member tier assignments cannot currently be changed from the Members screen; only allocated shares can be adjusted for an existing assignment. Tier rules are editable only while the fiscal year is draft and are locked after activation.
- The member profile head count and fiscal-year allocated heads are separate values. Updating an allocation does not update the member profile head count; activation of a later year uses the profile head count for new assignments.
- Member creation and profile updates require an active fiscal year even though the member profile is group-wide. The current console does not expose editing of a member's name or notes after creation; its available profile actions are activation status and share allocation.
- The Members screen uses a workspace-wide member list. Financial workflows use the selected fiscal-year assignment and active status; do not assume every member in the group is assigned to every fiscal year.
- The Rules and Audit screen loads only the 50 newest audit entries matching the selected fiscal year. It does not expose the audit helper's date/action/entity filters, pagination, or a full audit export.
- Member create/update/delete audit events and group creation events do not all carry a fiscal-year ID. The selected-fiscal-year audit screen therefore omits some group-wide and member-profile events. Fiscal-year assignment changes currently do not create their own audit entries.
- Workspace metadata updates and archive actions do not write audit events. Permanent group deletion removes the group's audit history as part of deleting all group-owned records.

## Group policy and metadata editing

- Group setup saves the initial configuration. Settings does not expose a post-creation editor for group name/description, contribution policy, loan policy, eligibility rules, or tier policy.
- Although repository helpers exist for updating workspace metadata and financial settings, the current console does not call them to provide an editing workflow.
- The financial-settings helper rejects updates if the group has any fiscal year that is not draft. Once a fiscal year has been activated or closed, the current helper does not allow changing the weekly contribution-per-head or monthly interest-rate settings.
- Tier settings are fiscal-year-specific and can be changed only while the fiscal year is draft. Existing member tier assignments cannot be changed through the current Members UI after activation.

## Overview and treasury figures

- Overview's **Available Group Funds** is a calculated lending-availability figure, not a verified cash/bank balance. It is selected-fiscal-year contributions plus repayments received (including interest) minus principal of loans not paid, rejected, or cancelled, with the result floored at zero.
- The application has no cash/bank account ledger or reconciliation feature. Do not describe the Overview figure as money physically held or independently verified.
- Overview figures are scoped to the selected workspace and fiscal year. The weekly contribution summary and year-to-date totals are separate measures; state the selected collection week when explaining weekly values.

## Distribution and expenses

- Distribution includes all recorded member contributions in the selected fiscal year plus loan interest realized proportionally through repayments. Unpaid interest is excluded.
- Realized interest is allocated contribution-weighted using integer-centavo largest-remainder rounding.
- Payouts are recorded individually after the administrator confirms the money was handed over. Recording a payout does not debit a cash/bank balance; the application has no separate cash ledger.
- The distribution preview uses the current fiscal-year records and does not provide a separate reconciliation against physical cash, bank accounts, or external expenses.
- There is no operating-expense ledger; expenses are not deducted from payouts.
- Distribution is blocked until the fiscal year is closed, its end and scheduled distribution dates have arrived, all loans are settled, and payout prerequisites are met.

## Backup and restore

- Full-group JSON backup download is available.
- Google Drive backup upload/list/restore is optional and requires configuration/connection.
- Local JSON file import is not currently available in the console.
- Google Drive is not live database synchronization.

## Reports and exports

- The **Monthly CSV** label is misleading: period due and paid values are calculated for the currently selected weekly collection period, not a month. Fiscal-year contribution totals are included separately.
- The CSV is a member-level summary, not a complete transaction export. It omits loan, repayment, distribution, and audit-detail records.
- CSV text fields are quoted and embedded double quotes are escaped, but the export does not neutralize spreadsheet formula prefixes in user-controlled text such as member names. Treat CSV files as data, not trusted executable spreadsheet content.
- The CSV includes member names and financial totals. JSON backups are more sensitive because they contain all group records, IDs, notes/references where present, and audit history across fiscal years. Store and share exports securely.
- Backup validation checks the supported format/version, store allowlist, record IDs, and workspace ownership, but does not deeply validate every field or all cross-record relationships before restore.
- Google Drive backup listing requests at most 100 matching files and does not paginate beyond that response.

## Authentication and storage

- There is no login, member account, or role-based access control.
- Operational records are browser-local in IndexedDB and are not encrypted by the app by default.
- There is no hosted financial database, automatic cross-device synchronization, or server-side database recovery.

## AI assistant status

- There is no AI chatbot, AI provider integration, AI API route, retrieval service, or AI dependency in the current application.
- The documents under `docs/ai/` define the planned knowledge and safety contract only.
- Any live financial answer must eventually use a tested, allowlisted, read-only query. Model-generated calculations and unrestricted database access are not acceptable.
