# Known Limitations and Unsupported Behavior

This page deliberately distinguishes what the setup form can store from what the live workflows currently enforce. The future AI assistant must disclose these limitations rather than describe configuration fields as working features.

## Fiscal years

- The draft-year **Start Year** confirmation currently says that any active fiscal year will be closed. The activation operation does not close another active year; it rejects the action if one exists. The administrator must close the current active year first. Do not tell users that starting a draft automatically closes the current year.
- The current Settings UI only offers **Start Year** for draft years. Closed years can be viewed and deleted, but cannot be reactivated through the current UI.
- The underlying activation helper does not itself provide a separate user-facing reactivation workflow for closed years. Treat closed years as historical in chatbot answers.

## Contributions

- The live contribution ledger and bulk generation are weekly with Sunday-start weeks.
- The group setup wizard stores weekly, biweekly, or monthly frequency choices, but biweekly/monthly collection is not implemented end-to-end in the live ledger.
- The live weekly summary requires active members to be assigned to the selected fiscal year.
- The weekly contribution query filters by workspace and fiscal year; it does not itself enforce that a collection date falls within the fiscal year's configured start/end dates.

## Loans

- The live quote calculation is flat/simple monthly interest.
- Declining-balance interest is a selectable configuration value but is not implemented in the live quote calculator.
- Repayment frequency, late-payment charges, approval-required workflow settings, and some advanced membership/paid-period eligibility settings are not fully enforced by live loan workflows.
- Do not promise that an option changes an issued loan unless the live quote, validation, or transaction behavior proves it.
- Supported quote terms are 1, 2, 3, 4, 5, 6, and 9 months.

## Group policy editing

- Group setup saves the initial configuration.
- Settings is not a full editor for all group setup policy fields after group creation.

## Distribution and expenses

- Distribution includes member contributions and realized loan interest.
- There is no operating-expense ledger; expenses are not deducted from payouts.
- Distribution is blocked until the fiscal year is closed, its end and scheduled distribution dates have arrived, all loans are settled, and payout prerequisites are met.

## Backup and restore

- Full-group JSON backup download is available.
- Google Drive backup upload/list/restore is optional and requires configuration/connection.
- Local JSON file import is not currently available in the console.
- Google Drive is not live database synchronization.

## Authentication and storage

- There is no login, member account, or role-based access control.
- Operational records are browser-local in IndexedDB and are not encrypted by the app by default.
- There is no hosted financial database, automatic cross-device synchronization, or server-side database recovery.

## AI assistant status

- There is no AI chatbot, AI provider integration, AI API route, retrieval service, or AI dependency in the current application.
- The documents under `docs/ai/` define the planned knowledge and safety contract only.
- Any live financial answer must eventually use a tested, allowlisted, read-only query. Model-generated calculations and unrestricted database access are not acceptable.
