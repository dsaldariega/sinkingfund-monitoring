/**
 * Public-facing release notes. Add a release only after its features are shipped.
 * The app's display version must match package.json and CHANGELOG.md.
 */
export const APP_VERSION = "1.1.0";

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
