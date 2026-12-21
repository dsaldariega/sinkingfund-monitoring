# Known Limitations and Unsupported Behavior

This page separates saved policy preferences from enforced workflows. Database validation and tests are the source of truth; a field in the wizard does not establish that it changes transactions.

## Configured preferences

The following are saved for reference but do not change the live calculation or automate a schedule:

| Preference | Actual behavior |
|---|---|
| Contribution frequency, collection day, effective date | Weekly Sunday-start ledger; other frequencies/days and effective-date transitions are not scheduled |
| Multiple-head toggle; fixed/minimum head allocation preference | Maximum group/member/tier caps and active capacity apply; these preference flags are not separately enforced in the database |
| Declining-balance calculation | Quotes use flat monthly interest on original principal |
| Repayment frequency | No installment calendar; entry checks the rounded monthly minimum or final smaller balance |
| Disallow early repayment | Larger payments and early payoff remain allowed up to the remaining total |
| Loan increment | Configured increment is not a database issuance restriction |
| Late penalty | No automatic overdue charges |
| Approval required | Successful issuance stores an active loan immediately |
| Configurable multiple outstanding loans/count | The live rule permits one outstanding loan per member per FY |
| Minimum membership days, paid periods, current contributions | Stored eligibility preferences are not checked automatically |

Enforced policies include database partial-payment restrictions, the default-off active-year share-change permission, safe integer-centavo math, new contribution dates inside the FY, maximum head/member caps, permitted terms and loan amounts, enabled/eligible tiers, tier custom/contribution limits and smaller configured caps, available cash, FY locks, and payout gates. See [Business rules](./business-rules.md).

## Historical records and fiscal years

- Closed FYs cannot reopen. Existing closed years with unpaid loans are not silently migrated; their history can be reviewed/restored, but distribution remains blocked. New closures reject unsettled loans.
- Legacy years may have no distribution date or an invalid one; payout remains blocked. Activated FY policy is locked, and the UI has no historical-date correction workflow.
- New permitted head changes start next Sunday and preserve earlier weekly dues through dated allocation history. The app cannot reconstruct older allocations overwritten before this feature; assignments without history use their saved count. No automatic migration rewrites historical financial records.
- New contribution writes restrict both collection week and payment date to the FY; imported/historical out-of-range records remain preserved and readable. This compatibility is not permission to create new out-of-range payments.
- The current Settings screen creates active years and offers Start Year for existing drafts. The repository also supports draft creation/configuration; the screen does not expose every repository capability.

## Contributions and repayments

- Add Remaining Weekly Contributions records payments for outstanding balances. It is not a generator of unpaid invoices or a collection schedule; confirm the money was received before using it.
- Bulk recording requires every active group member to be assigned to the active FY. It pays the full remaining balance for each member, irrespective of whether partial entry is enabled.
- Supported contribution entry rejects overpayment. Historical excess payments are identified by the Overpaid filter and shown separately from the clamped balance due; the app does not automatically refund, reassign, or rewrite them.
- The Contributions screen is a member/week summary, not a paginated individual-payment ledger. Repository history and JSON exports retain the underlying rows.
- Repayment dates cannot be future dates, but are not constrained to a loan installment schedule, the loan term, or the FY range. The active FY and stored remaining loan balance still gate entry.
- Quote terms and new setup are restricted to 1, 2, 3, 4, 5, 6, and 9 months. Restoring historical 7/8-month settings preserves those saved preferences and old loan snapshots but does not make those terms available for new issuance. The calculator enforces a PHP 500 floor; group rules may be stricter.

## Members, policies, and audit

- Profile heads and FY allocated heads are separate. Share changes do not update the profile. Later FYs carry the latest valid prior allocation instead of resetting the member to their profile heads/tier.
- Active-year head editing must be enabled during group setup; missing legacy permission defaults to locked. Existing Settings has no editor to opt an established group into this policy. Initial registration and normal new-year assignments still work.
- Enabled changes wait until the next Sunday strictly after both today and the FY start, inside the FY. A future Sunday-start year retains its opening allocation for that first week. Pending decreases do not release capacity early; recorded future payments can block a decrease, and an increase can add a balance to a prepaid future week. There is no arbitrary effective-date or past-week correction control.
- The current Members UI changes shares and activation status. It does not edit existing member names, notes, or tier assignments; repository capabilities are broader.
- Member create/update operations require an active FY even though the profile belongs to the group. Inactive members do not consume live head capacity and keep their financial history and payout entitlement.
- Settings does not provide a complete post-creation editor for group metadata, financial/eligibility rules, or tiers. Financial settings lock after any FY activation; FY dates/rules/tiers lock on activation.
- Rules and Audit shows at most 50 recent selected-FY entries. Group-wide or old records without an FY ID may not appear; full helper pagination/filtering and audit-detail export are not exposed.
- New member/FY/assignment operations have scoped audit events, but workspace metadata updates and archiving still do not. Permanent group deletion removes the group's audit history along with its data.

## Treasury and distribution

- Treasury is a calculation from selected-FY contributions, repayments, disbursed principal (including paid loans), and recorded payouts. Negative historical cash can be shown; new loan availability is bounded at zero.
- There is no physical-cash/bank reconciliation or operating-expense ledger. Do not describe calculated funds as independently verified money held.
- A payout reduces calculated treasury cash and records that money was handed over. It does not send a bank transfer or update an external account.
- Interest is contribution-weighted with exact centavo allocation; no expense deduction is applied. Payout remains gated by closure, reached valid dates, actual loan settlement, and duplicate protection.

## Backup, reporting, and external services

- Full-group JSON download and local file restore are available without Google Drive. Restore JSON Backup is offered in Settings and on the empty-group screen. Google Drive is an optional additional source, not a prerequisite for recovery.
- Restore validates structure, financial snapshots, and cross-record relationships, checks collisions and sample classification, and replaces one group atomically. It cannot independently verify whether entered cash movements occurred in real life.
- Valid historical records are preserved instead of reinterpreted under current policy. A legacy backup lacking distributions is rejected when replacing a group with existing payouts.
- Restore replaces the group identified in the file; it does not merge selected records, keep an automatic undo copy, or unarchive an archived backup. Cancel and validation errors leave current records unchanged.
- Google Drive stores on-demand backups, not live synchronization. Listing is limited to 100 matching files without further pagination.
- Contribution CSV is a selected-week member summary with FY totals, not a monthly aggregate or complete transaction export. It omits loan, repayment, distribution, and audit detail and cannot restore a group.
- CSV quotes text and escapes embedded quotes, but does not neutralize spreadsheet formula prefixes in member names or other user text. Treat exported files as data. JSON backups contain even more confidential operational and financial detail.

## Demo Space

- New demos use normal financial validation and relative dates. Existing samples are not migrated automatically; Reset replaces the selected sample using the current scenario generator.
- Active Treasury intentionally has outstanding loans, so its distribution is unavailable until loans are settled, the year closes, and dates arrive. Year-End Ready provides an immediately usable distribution scenario without bypassing these gates.
- Sample grouping is a browser-local label and cleanup boundary, not a separate hosted sandbox. Backup restore preserves an existing group's sample/real classification.

## Authentication, storage, and AI

- There is no login, member account, role-based access control, hosted financial database, automatic cross-device synchronization, or server-side financial recovery. Operational data stays in browser IndexedDB and is not encrypted by the app by default.
- The application currently has no chatbot, AI provider integration, AI API route, retrieval service, or AI runtime dependency. `docs/ai/` is a planned contract, not an implemented control.
- A future live financial answer must use a tested, allowlisted, scoped read function. The model must not invent calculations or receive unrestricted database access.
