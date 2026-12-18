# Verified Business Rules and Calculations

This reference is for application behavior checked against the current TypeScript implementation. Monetary amounts below are described in PHP; database values are integer centavos.

## Group configuration

- Currency is PHP only.
- Group name is required and limited to 80 characters.
- Default group configuration allows 25 members, 40 available heads, and a default allocation of 1 head per member.
- The wizard captures contribution frequency, collection day, partial-payment and multiple-head options; loan policies; eligibility settings; and Bronze/Silver/Gold tier policies.
- Configuration validation checks positive whole-number capacities and amounts, supported enum values, date format, head allocation bounds, interest/penalty percentage bounds, repayment terms, and at least one enabled tier.
- The existence of a valid configuration field does not prove the live workflow enforces it. See [Known limitations](./known-limitations.md).

## Fiscal-year ownership and lifecycle

- Each fiscal year belongs to one workspace.
- Status values are draft, active, and closed.
- Only one active fiscal year is allowed for a workspace.
- Fiscal years are listed newest start date first. On initial load and after refresh, the UI prefers the currently active year; if none is active, it selects the newest year by start date.
- The normal Settings creation flow creates and activates the fiscal year immediately. The repository also supports creating a draft when explicitly called with `activate: false`.
- A draft can be started from Settings. Starting it automatically assigns existing, not-yet-assigned workspace members to the first enabled tier, retaining each member's current head count.
- A second active year is not created implicitly. The current activation operation rejects starting a draft while another year is active; close the current active year first. The confirmation text currently says the active year will be closed, but that automatic closure does not occur (see [Known limitations](./known-limitations.md)).
- Closing an active year changes its status to closed and retains its financial history.
- The UI offers deletion for draft and closed years, but not active years. Deletion removes that year's tier settings, member assignments, contributions, loans, and repayments, then records a fiscal-year deletion audit event.
- Selecting a closed fiscal year is historical review, not reactivation through the current UI. Only draft years display the Start Year action.
- Year-specific transactions and assignments are linked to a fiscal-year ID.

## Contributions

- The live contribution ledger is weekly. Collection weeks must be valid calendar dates that fall on Sunday (UTC day-of-week check).
- The live weekly amount due for a member is allocated heads multiplied by the workspace's weekly contribution per head. The workspace setting defaults to PHP 50 per head per week (5,000 centavos) when no setting is present.
- Monetary inputs are parsed to centavos and must be positive whole minor currency units.
- The weekly summary includes active workspace members assigned to the selected fiscal year. It refuses to load if any active member in the workspace is not assigned to that fiscal year.
- Contributions are filtered by both workspace and fiscal-year IDs, then by member and collection week for the weekly summary. The selected fiscal-year ID owns the record even if the collection week is outside the fiscal year's configured start/end dates.
- The selected payment date is stored as `paidAt`. It must be a valid calendar date and cannot be in the future, but it is not required to fall within the selected collection week or fiscal-year date range.
- Weekly summary calculates due, paid, and remaining values per assigned active member. Paid is the sum of contribution records for that member and selected collection week. Remaining is `max(due - paid, 0)`; it never becomes negative.
- The ledger also shows each member's total paid in the selected fiscal year, calculated across all contribution records for that workspace and fiscal-year ID, independent of the selected collection week.
- The administrator can filter the visible member rows by All, Paid, Partial, Unpaid, and Overpaid. Status is derived from the weekly due/paid/remaining values. Because remaining is clamped at zero and supported writes reject payments above the remaining due, Overpaid is not normally reachable through the current supported recording flow.
- Manual recording requires an active fiscal year, an active member, a fiscal-year assignment, a positive amount, and an amount no greater than the remaining weekly due. The UI also respects the group's partial-payment setting: when partial payments are disabled, the administrator must pay the full remaining due.
- Payments are recorded with an audit event in the same IndexedDB transaction. A daily contribution reference ID is generated.
- Bulk generation requires an active fiscal year and all active members assigned to it. It creates only each assigned member's unpaid balance for the selected week, skips fully paid members, preserves existing payments, and writes audit events. Re-running it does not duplicate a fully covered week.
- The setup wizard accepts weekly, biweekly, and monthly frequencies, but the current live ledger and bulk generation remain weekly.

## Loans

- Supported live repayment terms are 1, 2, 3, 4, 5, 6, and 9 months.
- Minimum principal in the shared quote calculator is PHP 500 (50,000 centavos).
- The monthly interest rate must be between 0 and 100 percent.
- The live quote is flat/simple interest: `interest = principal × monthly rate × term in months`; `total due = principal + interest`; monthly due is the rounded total divided by the term.
- The live quote calculator rejects unsupported terms and invalid/less-than-minimum principal.
- The loan repository calculates available funds per selected workspace and fiscal year as recorded contributions plus all recorded loan repayments (including interest) minus the principal of loans whose status is not `paid`, `rejected`, or `cancelled`. The displayed/usable balance is bounded at zero. The loan-creation transaction recalculates this balance while writing, so it does not rely only on a previously loaded eligibility preview.
- A borrower must be an active workspace member with an assignment in the selected fiscal year. The assigned tier must be enabled and loan-eligible in the saved tier settings and group tier policy. A borrower may have only one outstanding loan under the live workflow.
- Tier loan limits are based on the member's fiscal-year contributions, all group contributions for that fiscal year, or a configured custom amount, depending on the tier's selected loan-limit mode. The loan amount must also fit the available fund balance.
- The shared quote calculator enforces a minimum principal of PHP 500 and terms of 1, 2, 3, 4, 5, 6, or 9 months. When group loan configuration is present, loan creation also enforces its minimum amount, optional maximum amount, and allowed repayment terms. The monthly rate is read from the workspace loan-rate setting, then the saved group rate, then defaults to 5% if neither is present.
- Loan creation immediately stores the loan with `active` status and writes a `loan.created` audit event. The current workflow does not create a pending approval state.
- Repayments require an active fiscal year and active loan, a positive amount, and a valid payment date no later than today. The date is not checked against the loan term or fiscal-year date range. Each repayment must be at least the rounded monthly installment, except that the final remaining balance may be smaller, and cannot exceed the remaining total due. A loan becomes `paid` when cumulative repayments reach its total due.
- Loan and repayment history is scoped to the selected workspace and fiscal year. Repayment history is listed newest payment date first. Each repayment writes an audit event in the same transaction.

## Distribution

- Distribution is calculated for one selected workspace and fiscal year using all contribution records for that fiscal year, plus loan interest actually realized through repayments. The contribution basis includes all recorded member contributions for the year, not only contributions made by currently active members.
- For each loan other than rejected/cancelled, realized interest is `round(min(repayments received, total due) × recorded interest / total due)`, capped at the loan's recorded interest. Repayments therefore realize interest proportionally as money is received; unpaid interest is excluded. Paid status alone does not determine realized interest.
- The total realized interest is allocated to members in proportion to each member's total recorded contributions. Allocation uses integer centavos and a largest-remainder method; ties are resolved by member ID so allocated shares add up exactly to the realized-interest total.
- Each member's calculated payout is their recorded contributions plus their allocated earnings share. Total distribution equals total contributions plus realized loan interest.
- Distribution eligibility requires a closed fiscal year, the fiscal-year end date reached, a configured distribution date reached, no outstanding loans, at least one contribution-bearing member, and not all member payouts already recorded. A loan is outstanding unless it is rejected/cancelled, or it is marked paid and its recorded repayments cover its total due.
- Payouts are recorded one member at a time after the administrator confirms the money has actually been handed over. Each record stores a snapshot of member name, contribution amount, earnings share, total payout, scheduled distribution date, paid date, currency, and the `contribution_weighted` allocation method. A corresponding audit event is written in the same IndexedDB transaction. Duplicate payout records for the same member and fiscal year are rejected.
- The distribution calculation does not debit a separate cash/bank balance; the application has no separate cash ledger. Recording a payout records that the money was handed over and adds history, rather than updating an account balance.
- There is no operating-expense ledger and no expense deduction in the current calculation.

## Member records

- Member names are required, trimmed, and limited to 100 characters.
- Heads must be a whole number from 1 to 10,000.
- Duplicate member names are checked within a workspace using normalized, case-insensitive text.
- Members can be active or inactive.
- Permanent deletion requires an inactive member and is blocked when contribution or loan history exists. Historical audit entries are retained.

## Data scope

Every workspace-owned record includes a workspace ID. Financial queries must scope by the selected workspace and fiscal year. Never combine records across workspaces or fiscal years unless a clearly defined, explicit cross-workspace report is later implemented.

## Reports and exports

- The action labeled **Monthly CSV** exports the currently selected weekly contribution summary for the selected workspace and fiscal year. Its period due and period paid columns are for the selected collection week, not a calendar-month aggregate.
- The CSV also includes each listed member's total recorded contributions across the selected fiscal year. The export includes member name, tier label, allocated heads, selected-week due, selected-week paid, and fiscal-year contribution total, all monetary figures formatted in PHP pesos.
- CSV rows come from the weekly summary, so they represent active members assigned to the selected fiscal year. Fiscal-year contribution totals are accumulated from the selected workspace/year contribution history, retrieved in pages until complete.
- The CSV has no separate loan, repayment, distribution, or audit-detail sections and is not a complete financial transaction export. It contains no member/workspace database IDs or payment reference fields.
- A JSON group backup includes the workspace record and every other IndexedDB store's records whose `workspaceId` matches that group: fiscal years, members, tier settings, fiscal-year assignments, contributions, loans, repayments, audit logs, workspace settings, and distributions. It spans all fiscal years for that group, not just the currently selected year.
- Backup files therefore contain sensitive operational and financial data, including member names/notes where present, record IDs, amounts, references, and audit details. Treat downloaded and Google Drive backup files as confidential.
- Restoring a backup with an existing workspace ID replaces that group's records in every store with the backup contents; it does not merge records. A backup with a different workspace ID adds that group without replacing other groups. Restore writes a new audit entry recording the restore.

## Members and fiscal-year tier assignments

- A member profile belongs to one workspace and stores the member name, current profile head count, optional notes, active/inactive status, and timestamps. Names are trimmed, normalized with Unicode NFKC and whitespace collapsing for duplicate checks, and compared case-insensitively within the workspace. Names are limited to 100 characters; notes are trimmed and limited to 500 characters.
- A member can only be created or updated while the workspace has an active fiscal year. Creation also requires a non-archived workspace and a unique normalized name. Member profile head count must be a whole number from 1 through 10,000.
- The member profile's `heads` value and a fiscal-year assignment's `allocatedHeads` are separate fields. Changing allocated shares for a fiscal year does not change the profile head count. When a later fiscal year is activated, an unassigned existing member is initially assigned using the member profile head count.
- Tier and allocated-head assignment is fiscal-year-specific. Each fiscal year has Bronze, Silver, and Gold tier settings. The administrator can assign a member only to an enabled tier in the selected active fiscal year. Tier settings can be edited only while the fiscal year is draft; after activation, tier settings are locked.
- A new member's selected tier and allocated shares are checked against the fiscal-year per-member and total-head restrictions, group-wide maximum heads, tier-specific maximum heads, and configured member capacity. The effective per-member and total-head caps use the strictest applicable configured limit. The live member UI requires at least one assigned head.
- Existing member share assignments can be adjusted in the Members screen while the selected fiscal year is active. The assignment operation rechecks workspace/year ownership, enabled tier, per-member limits, total allocated heads, and group capacity. The current UI changes shares but does not provide a member tier-change control for existing assignments.
- Deactivating a member changes their workspace-wide status. Inactive members are excluded from active contribution and loan workflows and from active member counts, but their profile, fiscal-year assignments, and financial history remain. Reactivation restores active status; it does not create a new member or reset history.
- Permanent deletion is allowed only for an inactive member and only if that member has no contribution or loan records in the workspace. Deletion removes the member profile and all fiscal-year assignments, and writes a member-deleted audit entry. Existing audit history is intentionally retained. A member with contribution or loan history must remain inactive rather than be deleted.

## Group and administrative records

- Group names are trimmed, required, and limited to 80 characters. Currency is fixed to PHP. Creating a group saves the workspace, its initial validated group configuration, default financial settings, and a `workspace.created` audit entry atomically. It does not create a fiscal year or members.
- Group metadata (name and description) can be updated without changing the workspace ID or financial records. Archiving marks the group archived and hides it from the active group list while preserving its records. Permanent deletion removes all records for that workspace from every IndexedDB store in one transaction; the confirmation/backup requirement is enforced by the console workflow.
- Workspace metadata updates and archive operations do not currently write audit events. Permanent group deletion removes the group's audit history along with all other group-owned records.
- Group financial settings default to PHP 50 per head per week and 5% monthly loan interest when not configured. They can be changed only while all fiscal years for the group are drafts; once any fiscal year is active or closed, the current settings helper rejects changes.
