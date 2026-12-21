# Administrator Workflows

These instructions describe the current UI and the repository validations it calls. For the exact calculations and historical compatibility rules, see [Business rules](./business-rules.md).

## Navigation and group setup

The application opens the administrator console directly, without sign-in. The header provides the group selector, New Group, the fiscal-year indicator, Demo Space, and Settings. Main sections are Overview, Contributions, Loans, Distribution, Members, and Rules and Audit. Small-screen navigation uses a bottom bar and More area. Privacy Policy and Terms of Service remain in the footer.

Choose **New Group** and complete five steps:

1. **Group Details** — name, member capacity, total available heads/shares, allocation preferences, and the active-year share-change permission (off by default).
2. **Contribution Rules** — amount per head, collection preferences, effective date, and payment options.
3. **Loan Rules** — rate, amount limits, calculation preference, terms, and repayment options.
4. **Member Tiers** — Bronze/Silver/Gold names, head limits, eligibility, and loan limits.
5. **Review & Create** — review the policies and confirm creation.

Currency is PHP. Group creation stores its own workspace, settings, and audit entry; it does not copy the selected group's members, fiscal years, or transactions. Create a fiscal year next. To recover an existing group into an empty browser, choose **Restore JSON Backup** on the initial screen instead; no placeholder group is needed. Check the wizard's enforcement notes: several saved preferences do not change the live weekly/flat-interest workflows.

## Fiscal years

Open **Settings → Fiscal Year Management**. The normal creation form makes an active year and is unavailable while another year is active. Choose the FY identifier separately from its dates. The start picker uses Sundays; the suggested end is one calendar year later minus one day, and distribution is the following Sunday. The distribution date cannot precede the end date.

Creation copies the group's tier policies and assigns existing active members atomically. It carries each member's most recent valid tier and allocated heads from prior years; it does not reset everybody to Bronze or modify historical assignments. A member without prior assignments uses the first enabled tier fitting their profile heads. If the roster cannot fit the rules, nothing is partially created. The repository supports drafts for configuring limits before activation; **Start Year** starts an existing draft after validation.

Close the current year only after settling every loan. The close operation checks both paid status and actual repayment coverage, preserves financial history, and makes the year read-only for contributions, loans, repayments, and allocation changes. Starting another year never closes the old one automatically. A closed year cannot be reactivated through the UI or repository.

Members identifies closed fiscal years as **Closed · Read-only**. **Not Yet Finalized** is reserved for drafts; choosing a closed year for review does not reopen it.

Select saved years for review. The UI initially prefers the active year, otherwise the newest by start date. Draft and closed years can be deleted after reviewing the impact and confirming. Deletion removes the selected FY's tiers, assignments, contributions, loans, repayments, and payouts together, retaining historical audit entries and adding a deletion event. Active years cannot be deleted.

## Members and tiers

Open **Members** with an active FY. Choose **Add Member**, enter a unique name, select an enabled tier, and assign at least one share/head. Registration checks active member capacity and the strictest applicable group, FY, and tier caps, then saves the profile, assignment, and audit in one transaction. A failed assignment leaves no partially registered member.

The profile belongs to the group; the tier and allocation belong to a fiscal year. **Allow share changes during an active fiscal year**, chosen in Group Details, is off by default. Both increase and decrease controls stay locked when it is off, including for an older group without this setting. Initial shares for a new member and normal new-year carry-forward remain allowed. Settings displays the saved choice but cannot enable it later.

When enabled, changing shares schedules the new count for the next Sunday after both today and the FY start; the current week's dues remain unchanged. A future FY starting on Sunday keeps its opening allocation for that week, with changes beginning no earlier than the following Sunday. Members shows the current count and latest pending target/date. Further edits replace pending targets from the new effective date onward, and returning to the prior effective count cancels that pending change. The action is unavailable if no eligible Sunday remains in the FY. A decrease cannot make a future week's recorded payments exceed its new due; an increase can leave an additional balance for a prepaid future week.

The head pool distinguishes current use from reserved capacity. Pending increases reserve heads; pending decreases release heads only when their Sunday arrives. Registration, reactivation, and share edits must fit both current and scheduled allocations. Earlier allocation history, saved payments, the member profile, and older FY assignments are retained. The current UI does not edit an existing member's tier, name, or notes, although repository helpers support some additional operations.

**Deactivate** removes the member from active collection/borrowing and frees their heads in the active pool. It retains assignments, payment and loan history, and contribution-based distribution entitlement. **Reactivate** rechecks the available member slots and heads; it can fail if replacements have used that capacity. If the member has no row in the current FY, a valid assignment is created without altering earlier years.

Permanent deletion requires an inactive member without contribution or loan history. If such history exists, keep the profile inactive.

## Contributions

Select the group/FY, a Sunday **Collection Week**, and a **Payment Date**. The week identifies the due being paid; the date records when money was received. For new payments both must be within that FY, and the payment date cannot be in the future. They need not fall in the same week. Historical out-of-range payments remain readable rather than being rewritten.

The ledger shows member tiers/allocations, selected-week due/paid/remaining, FY contributions, and status. Weekly due is the heads effective for the selected Sunday × weekly contribution per head. Permitted new share changes use dated history, so earlier weeks keep their previous due. An older assignment without history uses its saved count; the app cannot reconstruct changes overwritten before history was introduced.

Use **Overpaid** to find historical records where paid exceeds due. The excess appears separately from the balance due and does not cancel another member's unpaid amount. Normal payment entry continues to reject overpayment; viewing this status does not modify the saved payment.

Choose **Record Payment** for an individual amount. It must be positive and no greater than the remaining due. If partial payments are disabled, the database requires the full remaining balance; otherwise smaller payments are accepted. The UI adds confirmation for unusually large manual payments (PHP 100,000 or more). A successful payment stores a normal `CP` reference and audit and refreshes totals.

**Add Remaining Weekly Contributions records received payments for every positive remaining balance**. Confirm that the funds were received, review the impact, and confirm the bulk action. It preserves existing payments and skips covered members. It requires an active FY and assignments for the active roster. Re-running or concurrently submitting the action rechecks balances atomically and does not duplicate a covered payment. It does not generate a future schedule or unpaid invoices.

Draft/closed FYs are read-only for payment entry. Closed-year summaries use saved assignments, including now-inactive members; members registered in later years do not block that historical view. Changing the selected FY does not change which year is active. Other collection-frequency/day/effective-date preferences are saved but the live ledger remains weekly on Sundays.

## Loans and repayments

Open **Loans** and select an active member. Review their contribution basis, assigned tier eligibility, loan cap, and available funds. An eligible preview is not a guarantee that any amount will be accepted: issuance rechecks the live roster, FY state, outstanding loans, limits, and cash inside the transaction.

The quote uses flat monthly interest on original principal. Its interest amount is the **total interest for the term**, and the percentage alongside it is the monthly rate. Supported terms are 1, 2, 3, 4, 5, 6, and 9 months, restricted further by the group. New setup rejects unsupported terms; old 7/8-month preferences can remain in a restored backup but are unavailable for new loans. The calculator requires PHP 500 or more; group minimum/maximum and tier caps also apply. A new FY's saved tier policy supports own contributions, total group FY contributions, or a custom amount, with any smaller configured caps still enforced. Legacy FYs retain their formerly effective group-policy precedence.

Confirm issuance to create an active loan with its `LN` reference, stored principal/interest/total/term, and audit entry. The live workflow permits one outstanding loan per member per FY and does not run a pending approval process.

Treasury cash is selected-FY contributions + repayments − principal of all disbursed active/paid loans − recorded payouts. Paid principal remains part of the original outflow. A historical negative cash calculation is visible; new lending availability is at least zero. These are recorded totals, not verified physical cash or bank balances.

Choose **Record Payment** on an active loan. Enter a real payment date no later than today and an amount at least the rounded monthly installment or the smaller final balance. Overpayment is rejected; a larger payment or full early payoff is allowed. When recorded repayments cover the stored total due, the loan becomes **paid**. Old quote values are never recalculated using current rates. **History** shows repayments newest first. Repayment entry requires an active FY even if the borrower was subsequently deactivated.

## Distribution

Open **Distribution** to review contributions plus contribution-weighted realized loan interest. The preview includes inactive contributors. It uses centavo allocation so all earnings shares reconcile to the interest pool; there is no operating-expense deduction.

Payout recording requires a closed year, its end date reached, a configured distribution date at/after the end and reached, every loan settled, contributions to distribute, and that member not already paid. New closures already enforce settlement, but imported historical closed data is checked again for payout eligibility.

After handing over the money, record each member's payout. The transaction recalculates and checks prerequisites/duplicate protection, then writes the payout snapshot and audit together. Recorded payouts reduce the calculated treasury cash. The application does not initiate a bank transfer.

## Rules and Audit

Open **Rules and Audit** for the policy summary and up to 50 recent records matching the selected FY. Saved preferences are distinguished from enforced rules. Financial, new member/FY/assignment actions include the relevant FY ID; group-wide and older entries may lack one and therefore not appear in this selected-year view. Full helper filtering/pagination and a detailed audit export are not exposed.

## Settings, exports, and restore

Settings contains fiscal-year management, report/backup actions, Google Drive connection/restore, and group archive/delete. It is not a full editor for the original wizard policies. Group financial settings lock once any FY is activated; FY dates/rules and tier settings lock on that year's activation.

- **Contribution CSV**, available from Overview and Settings, exports a member summary for the selected week with separate FY contribution totals. It includes names, tiers, heads, due, and paid amounts. It is not a monthly aggregate, complete transaction export, or backup.
- **JSON Backup** downloads the complete selected group across every FY and store, including distributions and audit history. Treat this file as confidential.
- **Restore JSON Backup** opens a file picker for a downloaded PondoTa JSON backup. It also appears on the initial empty-group screen, so a clean browser can recover directly without creating a group or connecting an account.
- **Google Drive**, when configured and connected, can upload and list backups and restore a selected one after confirmation. It is optional on-demand backup storage, not live synchronization.
- **Archive Group** hides the group from normal selection but retains its records.
- **Permanently Delete Group** removes all group-owned stores and audits. The flow offers a JSON backup first, permits continuing without one, and requires the exact group name.
- Use Demo Space to manage sample groups; the normal group Settings archive/delete actions are disabled for samples.

### Restore behavior

Select a local backup file or a backup from the connected Drive list. The app validates its contents, then shows **Restore this Sinking Fund Group?** for a new group ID or **Replace this group's data?** for an existing ID. Check the target name and record counts. Replacement targets the group named in the backup even when another group is currently selected. Download a current backup before confirming if you need the records that will be replaced. **Cancel** writes nothing, and you can select the same file again.

If another tab adds or removes the target group while its backup is being reviewed, restore stops without changes. Select and review the backup again so the confirmation reflects the current addition or replacement action.

The backup is validated for required sections, ownership/relationships, safe PHP amounts, snapshots, duplicates, timestamps, and statuses. A matching workspace ID causes atomic full replacement; a new ID adds a group. Records are never merged. A per-store record-ID collision with another workspace rejects the whole restore. Existing real/sample classification is preserved, so importing a sample flag cannot put a real group into sample cleanup.

Valid historical dates, old repayment sizes/head limits, optional old references, previously accepted 7/8-month settings, and stored loan calculations are retained rather than migrated to new policies. Optional head-allocation timelines are validated and restored intact; older assignments need not have one, and a missing active-year edit permission defaults to locked. A legacy backup missing distributions is allowed only when no current payout records would be erased. A failed validation/write leaves the old data intact; success adds a restore audit event.

Successful recovery opens the restored active group. A backup marked archived stays archived, with another active group retained in view when available. Local recovery uses the same repository as Drive recovery and requires no Google configuration or account.

## Demo Space

Choose a scenario, then create and open a sample group:

- **Active Treasury**: active FY, 120 members, 30 weeks with paid/partial/unpaid contributions, 75 loans (19 settled, 56 active), and members still eligible to borrow within their limits and available funds.
- **Year-End Ready**: historical closed FY, the same roster/contribution basis, all 75 loans settled, distribution date reached, and no payouts yet. Use it to test ordinary payout recording and duplicate protection.

Both scenarios allocate 199 of 250 heads, leaving 51 heads and 30 member slots. Bronze caps at 2 heads, Silver/Gold at 3. Dates are generated relative to the device's current calendar date; the years start 29 or 54 weeks before the current Sunday, end a calendar year later minus one day, and distribute the following Sunday. Contributions stay inside the year, loans follow sufficient funding, and repayments follow issuance using the normal installment check.

The generator shares the real allocation, financial, closure, audit, and backup-validation rules and saves atomically. After creation all application actions use the normal repositories; samples have no special financial permissions. They have separate workspace IDs and a sample label.

New samples lock changes to existing active-year shares by default, matching real groups. Active Treasury still accepts new member registrations within its spare capacity.

**Reset current sample** atomically replaces the selected sample after rechecking its stored sample flag. **Clear Sample Groups** removes only groups marked `isSample === true` and their owned rows. Both preserve real groups. Existing demo groups are not automatically changed; reset one to obtain a fresh current scenario.
