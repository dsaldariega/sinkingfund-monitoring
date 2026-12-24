# Changelog

PondoTa records notable **released** changes here. The in-app history in **Settings → App Updates & Changelog** uses the same release summaries from `lib/app-releases.ts`.

This is a curated product history reconstructed from the repository and existing application documentation, not a line-by-line transcription of Git commits. Before this official versioned release, the npm package was labeled `0.1.0`. The package version now reflects the first public release.

## [1.0.0] - 2026-12-22

### First official release

**Group administration**
- Independent sinking fund group workspaces, fiscal years, member tiers and head/share assignments.
- Fiscal-year activation, closure, and historical review with safeguards on unsettled loans.
- Configurable active-year share-change policy; earlier weekly obligations stay unchanged when changes are enabled.

**Contributions, loans, and distribution**
- Weekly contribution tracking, partial-payment policy, individual entry and bulk collections.
- Loan eligibility, configured lending limits and terms, flat-interest quotes, loan issuance, and repayment history.
- Year-end earnings allocation, payout previews, and confirmation of member payouts.
- Transactional financial validation and controls against duplicate, invalid or cross-group records.

**Product experience**
- Responsive desktop, tablet and mobile tables, navigation, forms, and modal experiences.
- PondoTa visual identity, light/dark themes, Demo Space, improved dropdowns, and readable distribution totals.
- Searchable activity history, contribution exports and related reporting.
- Reduced unnecessary IndexedDB reads and improved repayment and contribution aggregation.

**Data control and recovery**
- Browser-local IndexedDB storage; no member sign-in or hosted financial database.
- Full-group local JSON export/restore and optional manual Google Drive backups.
- Isolated sample data and safer backup and restore validation.

### Known limitations
- The operational contribution calculations currently follow a weekly Sunday-based schedule. Although group setup stores additional frequency preferences, they are not fully implemented as payment schedules.
- Daily, Kinsenas (15th/30th, February month-end fallback), and fully supported monthly collections are **planned for a later version**, not included in v1.0.0.
- Browser-local records do not automatically sync between devices or domains.

## Planned — v1.1.0 (not released)

Flexible contribution scheduling: **Daily**, **Weekly**, **Kinsenas** (15th and 30th, with February automatically using its last day), and **Monthly**. Release only after contribution validation, reporting, distributions, sample records and backup compatibility are updated and verified. This section is a roadmap, not a shipped changelog entry.
