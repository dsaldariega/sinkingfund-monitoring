# Verified Business Rules and Calculations

The TypeScript implementation is the primary source of truth. This reference describes the database and UI behavior; amounts are PHP and persisted values are integer centavos. See [Known limitations](./known-limitations.md) for saved preferences that are not enforced.

## Group setup and policies

- The wizard has five steps: Group Details, Contribution Rules, Loan Rules, Member Tiers, and Review & Create. Currency is PHP only; group names are trimmed, required, and limited to 80 characters.
- Default configuration allows 25 members, 40 available heads, and 1 default head per member. Weekly contribution defaults to PHP 50 per head; monthly flat interest defaults to 5%. Reads prefer explicit scalar financial settings, then the saved group configuration, then these legacy defaults.
- `information.allowHeadChangesDuringActiveFiscalYear` defaults to `false`; an absent legacy value also means locked. Group Details saves this choice at creation. It is separate from the unenforced fixed/minimum allocation and multiple-head preferences. Settings has no post-creation editor for this choice.
- Creating a group saves its workspace, validated configuration, financial defaults, and `workspace.created` audit together. It does not copy another group's records, create a fiscal year, or register members.
- Configuration validation checks capacities, head bounds, amounts, dates, enum values, rates, terms, and enabled tiers. A valid saved option does not imply automated enforcement.
- Group financial settings can be updated through the repository only before any FY has been activated. Updates keep the scalar contribution/rate values and their group-configuration copies aligned. The current Settings screen is not a post-creation policy editor.

## Fiscal-year ownership and lifecycle

- Every FY belongs to one workspace. Only one FY may be active for a workspace. List order is newest start date first; the UI prefers the active year, otherwise the newest saved year.
- The repository supports draft, active, and closed states. Settings creates an active year immediately; `activate: false` creates a draft. Starting a draft does not close another active year automatically.
- Settings restricts the start picker to Sundays. Its end-date suggestion is one calendar year after the start minus one day; the distribution-date suggestion is the following Sunday. The repository validates real dates, start ≤ end, and distribution ≥ end when provided. The FY identifier is independent of the date range.
- New FY tier settings copy the group tier policies, including custom loan mode/amount and head caps. Draft configuration may be changed; fiscal-year dates, head/retention limits, and tier settings lock once activated. Closed years cannot be reactivated.
- Both immediate creation and draft activation assign the active roster atomically. For each unassigned member, use their most recent prior valid FY tier and heads effective at that prior FY's end. A member with no history uses the first enabled tier fitting their profile heads. If no historical assignment fits or aggregate capacity fails, the operation rolls back; it does not silently downgrade members or rewrite old assignments. New-year assignments do not copy prior allocation timelines.
- Only an active FY can close. Every loan except rejected/cancelled must be marked paid and have recorded repayments covering its stored total due. Close retains history and blocks further contributions, loans, repayments, and assignment writes in that year.
- Active years cannot be deleted. Confirmed draft/closed FY deletion removes that year's tier settings, member assignments, contributions, loans, repayments, and distributions in one transaction. Group audit history is retained and a `fiscal_year.deleted` event records the impact.
- Existing legacy years and financial rows are not automatically repaired or migrated. A legacy closed year with debt remains historical and cannot distribute until its recorded prerequisites are satisfied; there is no reopening workflow.

## Members and allocations

- Member profiles are workspace-wide. Names are trimmed and limited to 100 characters; duplicate comparison normalizes Unicode NFKC, collapses whitespace, and ignores case. Notes are trimmed and limited to 500 characters. Profile heads must be a whole number from 1 through 10,000.
- Registration requires a non-archived group and its active FY. The member profile, selected FY tier/head assignment, and `member.created` audit are saved together or not at all.
- Creation, reactivation, and assignment writes enforce group active-member capacity and the strictest applicable group, FY, and tier head caps. FY head caps apply when its head restrictions are enabled; group/tier caps still apply independently. Only active members consume capacity. Checks cover current allocations and every pending change date: increases reserve capacity, while decreases release it only when effective.
- Existing assignments cannot increase or decrease heads during an active FY unless the group's explicit permission is `true`. Initial registration, missing-year assignments, and normal activation carry-forward are allowed within the limits. Closed years remain read-only regardless of the permission.
- Enabled head changes take effect on the next Sunday strictly after both the device's local date and the FY start. A future Sunday-start FY therefore keeps its initial allocation for the opening week; its first change can begin the following Sunday. If the eligible Sunday is outside the FY, the change is rejected. The optional `headHistory` starts with the existing count at FY start and adds dated Sunday changes. Repeated edits replace pending targets from the new effective date onward; returning to the prior effective count cancels the pending change. The baseline, earlier effective entries, and financial rows stay unchanged.
- An assignment's `allocatedHeads` is the latest target, including any pending change, and is distinct from the member profile's `heads`. Date-sensitive reads resolve the history for the requested week. If a restored timeline or a backward device-clock change exposes multiple future entries, the pending label shows the latest target and its matching effective date; the FY-start baseline is not itself a pending edit. Profile-head edits cannot bypass this path when an FY assignment exists. The UI retains at least one head; the repository supports nonnegative assignment heads for compatibility.
- A proposed change is rejected if it would reduce a recorded future week's due below its payments. Increasing heads can create an additional balance for a prepaid future week; saved payments are never altered. Successful changes write a scoped audit with the before/after counts and effective date.
- The current Members screen changes allocated shares, not an existing member's tier. The repository supports tier-only reassignment in an active year, rejects disabled tiers, validates current/pending head caps, and preserves head history.
- Deactivation changes only profile status. Existing assignments, contribution payments, loans, repayments, and distribution entitlement remain. Reactivation validates member/head capacity and, if needed, creates a checked current-year assignment using historical allocation rules.
- An inactive member can be permanently deleted only without contribution or loan history. Deletion removes the profile and assignments, retains old audit entries, and writes `member.deleted`. A member with financial history must remain inactive.

## Contributions

- The live ledger uses Sunday-start weeks. Weekly due is the member's allocation effective for that selected Sunday multiplied by the workspace's weekly contribution per head. Summary, manual payment, and bulk payment paths use the same dated history. Legacy assignments without history use their saved count; previously overwritten allocations cannot be reconstructed.
- For new manual and bulk writes, the Sunday collection week and payment date must both fall within the selected FY, and the payment date must not be later than the device's current calendar date. The payment date need not fall inside that collection week. Existing out-of-range payments remain readable and restorable.
- A payment requires an active FY, active member, matching assignment, and a positive safe integer amount no greater than remaining weekly due. If partial payments are disabled, the database requires the full remaining balance, regardless of the caller.
- Active-year summaries use the active roster and require its assignments. Closed-year summaries use that year's saved assignments, including now-inactive members; members added in later years do not block historical review.
- Paid is the sum of stored payments for member/week; remaining is `max(due − paid, 0)`. Per-member FY totals use all stored contributions for the selected workspace/FY. Paid, partial, and unpaid statuses derive from these values. Overpaid is not reachable through normal payment entry, though old inconsistent records can exist.
- Each payment stores a `CP-YYYYMMDD-00000` style daily reference and an audit event in the same transaction. The daily sequence is scoped to the group across its FYs; optional user references/notes are separate.
- **Add Remaining Weekly Contributions records received payments**, rather than creating an unpaid schedule. It requires all active members to be assigned and records each positive remaining balance with the selected payment date. Existing payments are preserved; covered balances are skipped. Repeated/concurrent runs recheck balances in the transaction and cannot duplicate a covered payment.
- Individual and bulk writes use the shared validation and record/audit preparation in `financial-rules.ts`. All related lifecycle, membership, policy, and money stores are read and locked in the write transaction, so a previously displayed preview is not authorization to write stale data.

## Loans, repayments, and treasury

- Live terms are 1, 2, 3, 4, 5, 6, and 9 months, further restricted by the group's permitted terms. The quote calculator requires at least PHP 500; group minimum and optional maximum amounts also apply. Monthly rate must be between 0 and 100 percent.
- Quote math is flat/simple: `interestMinor = round(principalMinor × monthlyRatePercent / 100 × termMonths)`, `totalDueMinor = principalMinor + interestMinor`, and `monthlyDueMinor = round(totalDueMinor / termMonths)`. Unsafe integer results are rejected.
- A borrower must be an active member assigned to the selected active FY. Both group and FY tier flags must permit the tier and loans. The live rule allows one outstanding loan per member per FY; statuses other than paid/rejected/cancelled count as outstanding.
- New FY tiers are marked `loanPolicyVersion: 1` and use their saved loan-limit mode. Older unmarked FY tiers keep the previous group-first mode precedence, with the old FY mode as a fallback; they are not silently rewritten. Editing a legacy draft promotes its effective mode into the explicit snapshot before applying changes. The base is the member's FY contributions, the group's FY contributions, or the custom amount. Any smaller FY tier, group tier, or global group maximum also caps the request. Available funds are checked separately.
- Treasury cash for the selected workspace/FY is `contributions + repayments − principal of disbursed loans − recorded payouts`. Disbursed loans are active and paid loans; their principal remains an outflow after settlement. Pending/approved loans have not been disbursed. The treasury snapshot preserves a negative historical balance; the amount available for a new loan is at least zero.
- This cash figure is calculated from stored records. The app has no bank/cash account reconciliation or operating-expense ledger and cannot confirm money physically held.
- Creation rechecks membership, policy, loan limits, outstanding loans, and current treasury in the write transaction. It stores an active loan, a `LN-YYYYMMDD-00000` style group-scoped daily reference, and `loan.created` audit. Principal, interest, total due, and term are the calculation snapshot.
- Repayments use the stored snapshot without recomputing interest. A repayment must be positive, not exceed remaining total, and be at least `min(round(totalDueMinor / termMonths), remainingMinor)`. This permits a smaller final balance and full early payoff. Recorded repayments reaching total due change the loan to paid atomically.
- A repayment requires an active FY and active loan; the borrower may have since become inactive. Dates must be real and no later than today. There is no enforced installment schedule or FY date-range restriction for repayments. Repayment history is scoped to workspace/FY/loan, newest paid date first.

## Distribution

- The calculation includes all FY contributions, including inactive members, and loan interest actually realized through repayments. For each loan except rejected/cancelled, realized interest is `round(min(repaid, totalDue) × recordedInterest / totalDue)`, capped at recorded interest.
- Interest is allocated by each member's fraction of total contributions. Exact integer arithmetic and largest-remainder centavo allocation make the shares sum to the interest pool; member ID breaks equal remainders deterministically.
- Each calculated payout equals recorded contributions plus the earnings share. Stored payout records snapshot the member name, contribution, earnings, total, distribution date, paid date, PHP currency, and `contribution_weighted` method.
- Payout recording requires a closed FY, its end date reached, a configured distribution date at/after the FY end and reached, all loans settled, contributions to distribute, and that member not already paid. Legacy missing/invalid dates do not bypass these gates.
- Eligibility, calculations, duplicate detection, payout, and audit are handled inside the same write transaction. A payout reduces derived treasury cash. It does not initiate a bank transfer; record it after handing over the money.
- Fiscal-year deletion removes its payouts as well as other year-owned records. There is no operating-expense deduction.

## Backup and restore

- A version-1 JSON backup includes the selected workspace and all ten workspace-owned stores across every FY. It is a full group backup, not just the visible year or page.
- Validation checks allowed/required sections, row IDs and scoped relationships, PHP amounts and safe integer totals, status/scalar/timestamp fields, duplicate IDs/references/assignments/tiers/payouts, stored loan totals and repayment coverage, and payout snapshots against settled distribution math.
- Optional allocation histories must contain valid ordered dates and safe whole-number heads, begin at the owning FY start, keep later changes on Sundays inside that FY, and agree with the latest scalar allocation. Backups without this optional history remain valid; restore never invents past changes.
- All sections are required except the distributions section in a legacy pre-v3 backup. Such a legacy backup is accepted only if the target has no existing payout rows; otherwise restore fails before replacement.
- Historical compatibility is deliberate: optional old reference IDs/distribution dates, previous audit action names and deleted-entity links, out-of-FY contribution dates, previous head caps, and older small repayments are preserved. Restore does not re-run new-entry policies to alter historical amounts or quote snapshots.
- Restore is one transaction across all stores. Matching workspace ID means complete replacement without merging; a new ID adds a group. It checks primary-key collisions with other workspaces before writing and rejects the whole restore if any would overwrite another group. Failed validation/write rolls back.
- Replacing an existing workspace preserves its stored sample/real classification, including an absent sample flag. Imported data cannot convert a real group into one eligible for sample cleanup. New groups use their validated backup marker.
- Restore adds a `workspace.restored` audit entry. Downloaded JSON and optional Google Drive backups use the same format and validation. The console exposes Drive restore but no local JSON-file import control.

## Demo Space and isolation

- Active Treasury and Year-End Ready use the same schema, scoped repositories, allocation/financial/closure rules, reference IDs, audit constructors, and backup validator as real data. The seed is prepared chronologically and inserted atomically; `isSample` provides labels and sample management, not financial exceptions.
- Both scenarios have 120 members, 199 of 250 heads allocated, 30 collection weeks, and 75 loans. Active Treasury has 19 settled and 56 active loans, plus members able to borrow within available funds/limits. Year-End Ready has all loans settled, a reached distribution date, and no initial payouts.
- Dates are relative to the device's calendar date; all seeded contributions fit their FY. Existing sample records are not changed automatically.
- New demos use the default disabled active-year head-change permission. Active sample registration remains available within capacity; the sample marker is not an exception to locked existing allocations.
- Reset checks the stored old group's `isSample === true` before replacing it in the same transaction. Clear selects only that exact marker and deletes only those groups and their workspace-owned rows. Real groups are unaffected.

## Audit, reports, and administrative scope

- Audit entries are scoped by workspace; new financial, member creation/update/assignment, and FY lifecycle writes include the FY ID where applicable. Old group-wide events and deleted-entity history remain valid.
- The Rules and Audit screen shows up to 50 entries for the selected FY. It does not expose full repository pagination/date/action filters. Group-wide or older events without an FY ID may be absent from that selected-year view.
- Workspace metadata updates and archive operations do not currently write audit events. Archiving retains data but hides the group from normal selection. Permanent group deletion removes every workspace-owned store, including audit history, after the UI's backup/name confirmation.
- Contribution CSV exports listed members' names, tiers, allocations, selected-week due/paid, and selected-FY contribution totals. It is not a monthly aggregate, full transaction history, or restorable backup. CSV has no loan/repayment/distribution/audit-detail sections.
- Exports contain member and financial information. JSON additionally includes IDs, optional notes/references, settings, and audit details; keep exported files confidential.
