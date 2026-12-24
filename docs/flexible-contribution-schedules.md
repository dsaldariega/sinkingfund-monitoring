# PondoTa v1.3.0 — Flexible contribution schedules

Status: calendar foundation on dev; operational integration not yet enabled. Production and the advertised release version remain v1.2.1 until the full workflow is verified.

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
2. FY policy and persistence — explicit validated snapshots, backup compatibility, locked active-year configuration.
3. Financial engine — date validation, period summaries, payment generation, head-change effective dates.
4. Product UI — setup, FY creation, contribution controls, dashboard and responsive date selection.
5. Reports and demos — statements, exports, sample groups, historical review and distribution parity.
6. Release verification — complete logic and browser checks, then update version, README, CHANGELOG.md and in-app release notes to v1.3.0.

Do not expose nonweekly operational choices until policy, financial validation and UI integration are complete. No hosted database or member login is required.
