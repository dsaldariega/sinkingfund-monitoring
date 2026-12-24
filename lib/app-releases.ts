/**
 * Public-facing release notes. Add a release only after its features are shipped.
 * The app's display version must match package.json and CHANGELOG.md.
 */
export const APP_VERSION = "1.0.0";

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
