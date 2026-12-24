/**
 * Public-facing release notes. Finalize entries on the development branch before production deployment.
 * The app's display version must match package.json and CHANGELOG.md.
 */
export const APP_VERSION = "1.3.1";

export type ReleaseNoteGroup = {
  title: string;
  changes: readonly string[];
};

export type AppRelease = {
  version: string;
  date: string;
  title: string;
  summary: string;
  groups: readonly ReleaseNoteGroup[];
};

export const APP_RELEASES: readonly AppRelease[] = [
  {
    version: "1.3.1",
    date: "2026-12-24",
    title: "Downloadable User Guide",
    summary: "Access the versioned PondoTa PDF user guide directly from the application when bundled with the release.",
    groups: [
      {
        title: "Help and documentation",
        changes: [
          "Download the user guide from the footer or Settings → App Updates & Changelog, with no sign-in or Google Drive connection required.",
          "Keep the PDF version aligned with the application and hide download controls if the guide is missing at build time.",
          "Retain the existing collection schedules, financial rules and local database without changes.",
        ],
      },
    ],
  },
  {
    version: "1.3.0",
    date: "2026-12-24",
    title: "Flexible Contribution Schedules",
    summary: "Manage daily, weekly, Kinsenas and monthly collections with fiscal-year-specific schedules, updated reports and richer demo data.",
    groups: [
      {
        title: "Flexible collections",
        changes: [
          "Choose Daily, Weekly (any weekday), Kinsenas (15th and 30th), or Monthly (day 1–31) when creating a fiscal year.",
          "February and shorter months adjust to the last available day; the collection schedule locks upon activation.",
          "Collection calendars, individual and bulk payments, period numbers and head changes follow the saved schedule.",
          "The amount per head applies to each collection and is not automatically converted when the schedule changes.",
        ],
      },
      {
        title: "Reports and Demo Space",
        changes: [
          "Show clear loading feedback on asynchronous actions and prevent repeated console submissions while processing.",
          "Overview, Contributions, Members, Rules & Audit, Settings and member statements reflect the selected fiscal-year schedule.",
          "Contribution CSVs include the fiscal year, schedule, collection date, remaining balance and fiscal-year totals.",
          "Explore four new sample scenarios with varied loan amounts, terms, repayments and detailed member histories.",
        ],
      },
      {
        title: "Compatibility and safeguards",
        changes: [
          "Existing fiscal years without an explicit schedule retain Sunday-based weekly collections.",
          "Preserve existing financial calculations, contribution-weighted distributions, IndexedDB stores and backup format.",
          "Export a pre-upgrade backup and close old tabs before using flexible schedules. Older application versions do not safely support new non-Sunday records.",
        ],
      },
    ],
  },
  {
    version: "1.2.1",
    date: "2026-12-24",
    title: "Branding refinement",
    summary: "A refreshed browser-tab favicon using the official PondoTa peso emblem.",
    groups: [
      {
        title: "Fixed",
        changes: [
          "Use the official square PondoTa emblem as the browser-tab icon.",
          "Preserve existing branding, financial behavior and stored data.",
        ],
      },
    ],
  },
  {
    version: "1.2.0",
    date: "2026-12-24",
    title: "Member Management & Financial Statements",
    summary:
      "Manage independent fiscal-year memberships and review a member's complete financial history in one place, with local statement exports.",
    groups: [
      {
        title: "New: member statements",
        changes: [
          "Open one Member Details modal with the full-FY summary, transaction histories and Export menu.",
          "Switch fiscal years in the header or Settings; filter transactions by specific month, last three or six months, or the entire FY (default).",
          "Review the full-FY summary independently of filtered contribution, loan and repayment histories.",
          "Export a clean A4 statement using the browser's Print or Save as PDF destination, or open an email draft and manually attach the PDF.",
          "Show collection week before payment date, with subtle on-time, late, and very-late labels in statement previews and printouts.",
          "Show capitalized tier names and allocated heads with an effective date; use a read-only FY header and consistent dropdowns in a single responsive modal.",
        ],
      },
      {
        title: "Fiscal-year member management",
        changes: [
          "Carry over the preceding active roster or start with an empty roster; enroll new and returning members.",
          "Keep membership status, tier, shares and financial records independent for each fiscal year.",
          "Review closed years without modifying historical member or financial records; pending distribution payouts remain available.",
          "Explore the Multi-Year Membership sample scenario with independent year histories and mixed payment timing.",
          "Support existing membership records and backups through optional fields and legacy status fallback.",
          "Keep Overview and contribution rosters scoped to the selected FY; prevent duplicate returning-member enrollment without overwriting existing allocations.",
        ],
      },
      {
        title: "Interest and data integrity",
        changes: [
          "Use the existing contribution-weighted fiscal-year distribution calculation for each member's allocated realized-interest share.",
          "Keep full fiscal-year interest estimates separate from filtered transaction totals.",
          "Include all assigned FY transactions and late settlements in the full-year ledger while retaining historical balances for narrower date ranges.",
          "Preserve the original local loan issuance date and keep statement balances consistent between the screen and printout.",
          "Generate statements read-only without modifying contributions, loans, distributions, or backups.",
          "Contribution collection remains weekly; flexible contribution schedules are planned for a future release.",
        ],
      },
    ],
  },
  {
    version: "1.1.0",
    date: "2026-12-24",
    title: "Release history and product presentation",
    summary:
      "A clearer way to discover what is new in PondoTa, with a refreshed GitHub product overview and recent table refinements.",
    groups: [
      {
        title: "What's new",
        changes: [
          "Added App Updates & Changelog in Settings, with expandable notes for each released version.",
          "Display the current PondoTa app version alongside the release history.",
          "Introduced an official CHANGELOG.md so product changes are documented on GitHub.",
        ],
      },
      {
        title: "Improved",
        changes: [
          "Redesigned the GitHub README with the PondoTa logo, product features, and live app links.",
          "Highlighted responsive support for desktop, tablet/iPad, and mobile.",
          "Refined desktop table column sizing to prevent unnecessary horizontal overflow.",
          "Improved Distribution total-row alignment and compact-screen readability.",
        ],
      },
      {
        title: "Compatibility",
        changes: [
          "No changes to contribution schedules, financial calculations, or existing group data.",
          "Current contribution calculations remain weekly; flexible schedules are planned for a future release.",
        ],
      },
    ],
  },
  {
    version: "1.0.0",
    date: "2026-12-22",
    title: "First official release",
    summary: "PondoTa is ready for managing group savings, contributions, loans, and year-end distributions in one local-first workspace.",
    groups: [
      {
        title: "Group and fiscal-year management",
        changes: [
          "Create and manage separate savings groups, members, tiers, and share allocations.",
          "Set up fiscal years, review previous years, and protect active-year financial settings.",
          "Optionally allow share changes during an active year; earlier weekly dues remain unchanged.",
        ],
      },
      {
        title: "Contributions, loans, and payouts",
        changes: [
          "Track weekly contribution balances, individual payments, and bulk collections.",
          "Review loan eligibility, issue loans with flat interest, and record repayments and histories.",
          "Preview year-end distribution shares and record member payouts with confirmation.",
        ],
      },
      {
        title: "Usability and reporting",
        changes: [
          "Responsive desktop, tablet, and mobile experiences, including searchable tables and mobile cards.",
          "Updated PondoTa branding, light and dark themes, improved dropdowns, and refined table totals.",
          "Export financial reports and review searchable group activity.",
        ],
      },
      {
        title: "Data ownership and reliability",
        changes: [
          "Keep operational records in this browser using IndexedDB; no member login or hosted financial database.",
          "Export and restore local JSON backups, with optional Google Drive backup and restore.",
          "Explore sample groups in Demo Space without mixing them with real groups.",
          "Improved financial validation, backup isolation, and performance for contribution and loan reports.",
        ],
      },
    ],
  },
];
