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

- Live collection is weekly and collection weeks start on Sunday.
- The live weekly amount due for a member is allocated heads multiplied by the workspace's weekly contribution per head.
- Amounts must be positive whole minor currency units.
- Weekly summary queries require a Sunday week-start date and active members assigned to the selected fiscal year.
- Contributions are filtered by both workspace and fiscal-year IDs. The repository explicitly notes that collection dates may fall outside the fiscal year's configured date range; do not claim that the query itself enforces a date-range boundary.
- Weekly summary calculates due, paid, and remaining values per assigned member. Remaining is never below zero; overpayment can therefore be reflected in paid exceeding due while remaining is zero.
- The setup wizard accepts weekly, biweekly, and monthly frequencies, but the current live ledger and bulk generation remain weekly.

## Loans

- Supported live repayment terms are 1, 2, 3, 4, 5, 6, and 9 months.
- Minimum principal in the shared quote calculator is PHP 500 (50,000 centavos).
- The monthly interest rate must be between 0 and 100 percent.
- The live quote is flat/simple interest: `interest = principal × monthly rate × term in months`; `total due = principal + interest`; monthly due is the rounded total divided by the term.
- The live quote calculator rejects unsupported terms and invalid/less-than-minimum principal.
- The loan repository calculates available funds from contributions plus repayments minus active principal, bounded at zero.
- Loan creation checks selected workspace/fiscal-year ownership, available funds, member/year assignment, tier eligibility and limits, and existing outstanding loan conditions. Confirm any more specific eligibility detail against `checkLoanEligibility` before giving an individual eligibility explanation.
- Repayments are associated with a loan and fiscal year; the live workflow prevents a repayment above the remaining loan balance.
- Several options in the setup wizard (including declining-balance interest, repayment frequency, late fees, approval requirements, and advanced eligibility settings) are not fully enforced by the live workflow.

## Distribution

- Distribution is based on recorded member contributions plus realized loan interest.
- Realized interest is calculated proportionally from repayments received against each loan's total due, capped at the loan's recorded interest amount.
- Realized interest is allocated among contributing members in proportion to their recorded contribution totals.
- Distribution requires a closed fiscal year, an elapsed fiscal-year end date, a configured and elapsed distribution date, no outstanding loans, at least one contribution-bearing member, and payouts not already all recorded.
- Member payouts are recorded individually and stored with contribution amount, earnings share, total, distribution date, and paid date.
- There is no operating-expense ledger and no expense deduction in the current calculation.

## Member records

- Member names are required, trimmed, and limited to 100 characters.
- Heads must be a whole number from 1 to 10,000.
- Duplicate member names are checked within a workspace using normalized, case-insensitive text.
- Members can be active or inactive.
- Permanent deletion requires an inactive member and is blocked when contribution or loan history exists. Historical audit entries are retained.

## Data scope

Every workspace-owned record includes a workspace ID. Financial queries must scope by the selected workspace and fiscal year. Never combine records across workspaces or fiscal years unless a clearly defined, explicit cross-workspace report is later implemented.
