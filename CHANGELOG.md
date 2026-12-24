# Changelog

PondoTa records notable product changes here, including release candidates awaiting production deployment. The in-app history in **Settings → App Updates & Changelog** uses the same release summaries from `lib/app-releases.ts`.

This is a curated product history reconstructed from the repository and existing application documentation, not a line-by-line transcription of Git commits. Before the first official release, the npm package was labeled `0.1.0`. Version numbers now track shipped product releases.

## [1.3.1] - 2026-12-24 (release candidate on dev)

### Downloadable User Guide

**Added**
- Versioned PDF download in the app footer and Settings → App Updates & Changelog, without sign-in or Google Drive.
- Build-time availability check hides the download controls when the versioned PDF has not been bundled.
- Synchronize the user guide edition with v1.3.1. Bundle the PDF at `public/guides/PondoTa_User_Guide_v1.3.1.pdf` before deploying.

**Compatibility**
- Documentation and help UI only; no financial logic, dependencies, IndexedDB or backup format changes.

## [1.3.0] - 2026-12-24

### Flexible Contribution Schedules

**Added**
- Choose Daily, Weekly (any weekday), Kinsenas (15th and 30th), or Monthly (day 1–31) during group setup and fiscal-year creation. Short months and leap years use the appropriate month-end adjustment; Kinsenas does not add a 31st collection.
- Save the collection schedule on the fiscal year and lock it when activated. New years default to the last non-draft FY schedule or the explicitly configured first-year preference.
- Use a shared schedule-aware collection calendar, period numbering, individual payments, bulk collection and effective dates for head changes. The date picker offers only scheduled dates within the FY.
- Show the actual per-head amount per collection before activation; changing frequency does not prorate or convert amounts.
- Add Daily, Weekly Friday, Kinsenas and Monthly Demo Space scenarios, with 120 members, varied loan principals and terms, repayment states, split payments and a detailed-history cohort of 24 members.

**Improved**
- Show action-specific loading indicators for fiscal-year preparation, payment recording, confirmation dialogs, sample creation, distribution payouts, backups and reports; disable conflicting controls during processing.
- Update Overview, Contributions, Members, Rules & Audit, Settings, Member Details, A4 statements and CSV exports for the selected schedule.
- CSV includes fiscal year, schedule, exact collection date, due, paid, remaining and total FY contributions, with the collection date in the filename.
- Preserve the existing partial-payment, available-treasury, centavo and transactional duplicate-payment safeguards; distribution remains weighted by actual contributions and realized interest.

**Compatibility and release safety**
- Existing years without an explicit schedule continue to use Sunday collections. Historical setup preferences are not silently activated. IndexedDB stores, indexes, record keys and backup format version 1 remain unchanged.
- Upgrade supports legacy backups; pre-v1.3.0 applications do not safely support new non-Sunday data or backups. Export a pre-upgrade backup, close old tabs and avoid downgrading a browser with flexible-schedule records.
- Calendar regression suite passed in isolation (7/7). The administrator subsequently reported passing local lint, typecheck, logic tests and production build. Browser and physical-device acceptance were not independently verified. See [release checklist](docs/v1.3.0-release-checklist.md).

## [1.2.1] - 2026-12-24

### Branding refinement

**Fixed**
- Replace the browser-tab favicon with the official square PondoTa peso emblem, using an optimized 64×64 PNG with transparent corners.
- Preserve the full application logo, splash screen, themes, financial calculations and existing data.

## [1.2.0] - 2026-12-24

### Member Management & Financial Statements

**Added**
- **Members → View** opens a single member-details modal with full-FY summary, contributions, loan and repayment histories, and an Export menu.
- Switch fiscal years in the header or Settings. Statements follow the selected year and offer specific-month, last three/six months, and entire FY (default) date ranges.
- Review contributions, loans and repayments together; the full-FY summary remains visible independently of the selected transaction date range.
- Show collection week before payment date, with lightweight early/on-time (green), 1–3 days late (warning), and 4+ days late (red) payment indicators in both the on-screen preview and printout.
- Simplify printed wording by removing the browser-local-records footer line.
- Export a print-ready A4 statement via browser Print or Save as PDF, or open an email draft and attach the saved PDF manually.
- Include capitalized tier names (Bronze, Silver, Gold), allocated heads and their effective date, a generated timestamp, and a signature line; internal payment reference IDs are omitted for members.
- Use consistent custom dropdowns, a read-only FY header, and a conditional month selector; remove redundant statement navigation.

**Fiscal-year membership and historical review**
- Reuse member identities across fiscal years with independent membership status, tier, shares, and financial records.
- Start with the previous active roster or an empty roster; enroll new and returning members through Add Member.
- Closed years support viewing, printing, and reporting, with pending distribution payouts as the existing exception to financial write restrictions. Historical memberships cannot be removed by deleting a member in a later year.
- Legacy assignments without a saved membership status use their profile status as a fallback; status is captured at closure or before later profile-status changes. The backup format remains version 1.
- Multi-Year Membership demo scenario includes two fiscal years, returning and former members, independent financial histories, and mixed payment timing.
- Member details and transaction histories share a single animated, responsive dialog with reduced-motion support.

**Fixed**
- Scope Overview, Members and contribution roster data to the selected fiscal year's effective membership status, including returning members.
- Reject duplicate returning-member enrollment atomically without overwriting an existing tier or head allocation.
- Include all assigned FY ledger entries in the default full-year statement, including recorded late settlements outside the calendar boundaries; narrower date filters retain historical as-of balances.
- Preserve the original local loan issuance date from the transaction reference, with a timestamp fallback for legacy records.
- Align the on-screen statement and printout with the same recorded balances and date-filtered histories.

**Financial consistency**
- Fiscal-year realized-interest shares and payout previews use the existing contribution-weighted distribution formula, not a new interest calculation.
- Annual interest and payout estimates are labeled separately from the chosen period's transactions.
- Statement generation is read-only; membership records add optional fields compatible with the existing backup format.
- Regression coverage includes workspace isolation, financial-preview parity, rolling date ranges and month-end clipping, membership isolation, duplicate enrollment, legacy status fallback, multi-year demo data, late settlements and historical loan balances.

**Release scope**
- Contribution collection remains weekly. Daily, Kinsenas and monthly contribution workflows are still planned, not shipped.

## [1.1.0] - 2026-12-24

### Release history and product presentation

**Added**
- **App Updates & Changelog** section in Settings, displaying the current app version and expandable notes for every shipped release.
- Official repository `CHANGELOG.md`, with a product-facing release history starting at v1.0.0.

**Improved**
- Redesigned the GitHub README with the PondoTa logo, technology badges, live app and release links, and a clearer feature overview.
- Documented responsive support for desktop, tablet/iPad, and mobile, without claiming an unavailable tablet screenshot.
- Fixed small, rounding-induced desktop DataTable horizontal overflow.
- Aligned the Distribution total footer across desktop and compact layouts.

**Compatibility**
- No contribution frequency, financial calculation, or IndexedDB schema changes in this version. Existing group data and backup formats are preserved.
- The operational contribution workflow remains weekly. Daily, Kinsenas, and monthly collection workflows are not shipped yet.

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

## Planned — flexible contribution scheduling (future release, not shipped)

Flexible contribution scheduling: **Daily**, **Weekly**, **Kinsenas** (15th and 30th, with February automatically using its last day), and **Monthly**. Release only after contribution validation, reporting, distributions, sample records and backup compatibility are updated and verified. This section is a roadmap, not a shipped changelog entry.
