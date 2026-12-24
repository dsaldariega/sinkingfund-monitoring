# PondoTa v1.3.0 — Flexible contribution schedules

Status: v1.3.0 release candidate on dev. Calendar, fiscal-year persistence, financial engine, UI, reporting and schedule-specific demos are implemented. Seven isolated calendar tests passed; full project checks and physical-device acceptance are pending. See [production readiness](v1.3.0-release-checklist.md).

## Audit findings and rollout

| Area | Current constraint | Required change |
| --- | --- | --- |
| Group setup and FY lifecycle | Group configuration stores weekly, biweekly and monthly preferences, but the runtime validates Sundays. | Add explicit daily, weekly, kinsenas and monthly choices. Persist a schedule snapshot on each new fiscal year; lock it once active. |
| Contribution storage | Records use `weekStart` as the obligation key and an IndexedDB index uses it. | Keep the existing persisted key and index for compatibility; interpret it as the scheduled collection date. Do not rename or migrate existing records. |
| Financial validation | Payment writes and bulk collections enforce Sunday and FY boundaries. | Validate against the selected FY schedule inside the existing atomic write transaction. Keep partial-payment, centavo, amount and date safeguards. |
| Period summaries | Collection week numbering and labels assume weekly collection. | Derive period dates and ordinals from the schedule, not payment presence. Preserve historical record access. |
| Head allocation | Prospective changes take effect on the next Sunday. | Use the next eligible collection date; preserve earlier dues and already recorded payments. |
| UI | Console defaults, contribution date picker, dashboard, member totals, rules and reports use weekly wording. | Use a shared scheduled-date selector and frequency-aware labels. Handle years without a collection date. |
| Statements and distribution | Statements label collection week; payout allocation uses actual contributions. | Display collection date and schedule; retain paid-date filters and the existing contribution-weighted distribution formula. |
| Demo and backups | Sample records use Sundays, and backups contain legacy setup preferences. | Add isolated samples per schedule and validate optional snapshot fields without interpreting historical preferences as executed schedules. |
| Release verification | Existing regression suite is weekly-first. | Add integration, backup, boundary, head-change, report and responsive UI regression tests for all four schedules. |

## Calendar policy

- Daily: every calendar day, including weekends and holidays.
- Weekly: one selected weekday (0 = Sunday).
- Kinsenas: 15th and 30th. February uses its last day instead of the 30th. The 31st is not an extra collection day.
- Monthly: a selected day from 1 to 31, clamped to the last day in shorter months; the configured day remains unchanged for subsequent months.
- All collection dates are inclusive and bounded by the selected fiscal year. No holiday shifting or automatic money collection.
- Existing FYs lacking an explicit schedule retain Sunday-based dues, even if their older workspace configuration stores another preference. Legacy biweekly preferences must not be silently reinterpreted as Kinsenas.
- Each obligation continues to use the existing per-head amount in integer centavos. Frequency changes must not alter historical amounts or imply automatic prorating.
- Keep fiscal-year start/end and distribution policies separate from collection frequency; retain existing annual lifecycle defaults unless deliberately revised.
- A full-FY financial ledger remains assigned by fiscal-year ID, not inferred from the transaction calendar.

## Implementation sequence

1. Calendar foundation — shared pure calendar functions and regression tests (added).
2. FY policy and persistence — explicit validated snapshots, backup compatibility, locked active-year configuration (implemented; verification pending).
3. Financial engine — date validation, period summaries, payment generation, head-change effective dates (implemented; verification pending).
4. Product UI — setup, FY creation, contribution controls, dashboard and responsive date selection (implemented; verification pending).
5. Reports and demos — statements, exports, sample groups, historical review and distribution parity (implemented; verification pending).
6. Release verification — complete logic and browser checks, then update version, README, CHANGELOG.md and in-app release notes to v1.3.0.

### Phase 2 implementation notes

- New fiscal years persist a canonical `collectionSchedule` object. Draft creation and `updateFiscalYear` accept explicit schedules; existing records with no field resolve to Sunday-based weekly collection without a migration.
- Existing active and closed FYs remain locked. Legacy workspace frequency preferences are not interpreted as historical schedules.
- Backup format version 1 and IndexedDB store/index definitions are unchanged. Backup validation checks the optional schedule and scheduled dates for head-history entries and contributions.
- Temporary safety gate: only Sunday-weekly schedules can activate or be restored in a non-draft FY until the operational engine is integrated. Other schedules can be stored and restored in drafts. Remove the gate only when every financial write, read and head-allocation path uses the schedule.
- Workspace-level per-head amount rules remain unchanged in this phase. Group setup UI and operational date selection are deferred to subsequent phases.
- Added fiscal-year persistence, locking, legacy fallback and backup round-trip regression tests; execution is pending.

### Phase 3 implementation notes

- Individual and bulk contribution writes use the saved FY schedule, preserving early-payment support, actual paid dates within the FY, centavo validation, partial-payment restrictions and transactional safeguards.
- Period summaries validate the schedule; period numbers use the calendar rather than counting dates with recorded payments. Legacy historical summaries remain readable for scheduled dates outside the FY; such dates have no scheduled ordinal.
- Frequency-neutral API names are available alongside legacy weekly aliases. The persisted `weekStart` field and indexes are unchanged.
- Head changes use the next scheduled date strictly after today and FY start, preserving the baseline and existing payment protections.
- Added transaction-level regression cases for daily, alternate-weekday weekly, Kinsenas and monthly schedules, including concurrent bulk top-ups, invalid dates, unpaid period numbering and head changes. Test fixtures bypass the temporary activation gate solely to exercise the financial engine.
- Activation and non-draft backup restore remain restricted to Sunday weekly until UI integration; test execution is pending.

### Phase 4 implementation notes

- New setup preferences are explicitly marked as operational. Legacy stored preferences remain informational and existing FYs are not reinterpreted.
- FY creation defaults to the last non-draft FY schedule, or the explicit group preference for the first FY, and permits an explicit choice before activation. Activation requires at least one scheduled collection date. FY start and distribution date policies remain unchanged.
- The Contributions calendar restricts collection dates to the FY schedule and offers a current-collection shortcut. Dashboard, Members, Rules & Audit and Settings labels reflect the schedule; an empty collection calendar does not block unrelated FY data loading.
- The temporary activation/restore gate has been removed. Regression fixtures now exercise actual activation, rather than bypassing it. New tests cover default inheritance and backup validation. Execution and browser verification remain pending.
- Reports, statement presentation, schedule-specific demo data and distribution parity are covered by Phase 5. No hosted database or member login is required. Keep these changes in dev until release verification.

### Phase 5 implementation notes

- Member Details and printed member statements show the selected FY's collection schedule and collection dates. Existing payment timing uses actual calendar days relative to the scheduled date; thresholds and financial status remain unchanged.
- Contribution CSV includes fiscal year, schedule, exact collection date, member, tier, heads, due, paid, remaining and actual FY contribution totals. The filename identifies the selected collection date. The report still covers one selected collection period rather than an entire calendar month; FY totals are aggregated by the existing financial read API. Text cells are protected against formula interpretation.
- Demo Space adds Daily Collections, Weekly Friday Collections, Kinsenas Collections and Monthly Collections (31st, clamped in shorter months). Existing scenarios remain available; reset preserves the scenario. Flexible demos use up to the latest 30 eligible collection dates and the existing validated financial constructors. Sample amounts are illustrative: PHP 50 daily/weekly, PHP 200 Kinsenas, PHP 500 monthly, per head per collection. Loans and repayments are illustrative, including early repayment; no loan repayment policy changes.
- Distribution still uses actual paid centavos and contribution-weighted realized loan interest. No frequency-dependent payout formula or proration was introduced. Added end-to-end logic regression cases for each frequency, comparing summary, actual FY totals, statement, distribution, payout and backup round-trip. Added demo seed regression cases for all four schedules and leap-year February.
- Flexible demo enrichment: all four new scenarios retain 120 members; a cohort of 24 has at least 20 contribution payment records, with valid split payments for monthly collections. Kinsenas/monthly seed roughly 46 weeks of elapsed FY history. Up to 75 borrowers receive varied principal amounts rounded down to PHP 500 increments and terms of 1, 2, 3, 4, 5, 6 or 9 months, subject to actual contribution eligibility and available treasury. Mixed early/on-time/late payments and unpaid/partly repaid/settled loans support ledger and statement testing. Existing classic demo scenarios retain their established loan patterns. Tests assert the history and loan diversity, including at least 20 borrowers with repayment records per new scenario.
- Tests were added but execution and physical/browser verification remain pending. Phase 6 must run full checks, review compatibility (including older app versions), and finalize v1.3.0 release notes before production deployment.
