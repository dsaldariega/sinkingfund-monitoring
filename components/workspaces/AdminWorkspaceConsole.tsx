"use client";
import { useDialogAccessibility } from "@/components/ui/useDialogAccessibility";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ArrowDownRight,
  CheckCircle2,
  CircleDollarSign,
  Cloud,
  Download,
  FileText,
  FileUp,
  RefreshCw,
  HandCoins,
  Landmark,
  Plus,
  Settings2,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
  FlaskConical,
} from "lucide-react";
import TailwindDatePicker from "@/components/ui/TailwindDatePicker";
import TailwindDropdown from "@/components/ui/TailwindDropdown";
import NumberInput from "@/components/ui/NumberInput";
import DataTable from "@/components/ui/DataTable";
import SplashScreen from "@/components/SplashScreen";
import {
  listWorkspaces,
  createConfiguredWorkspace,
  archiveWorkspace,
  deleteWorkspacePermanently,
} from "@/lib/db/workspaces";
import {
  exportWorkspaceBackup,
  restoreWorkspaceBackup,
  validateWorkspaceBackup,
} from "@/lib/db/workspace-backup";
import {
  connectGoogleDrive,
  uploadWorkspaceBackupToDrive,
  listWorkspaceBackupsFromDrive,
  downloadWorkspaceBackupFromDrive,
  type GoogleDriveBackupFile,
} from "@/lib/google-drive";
import GroupSetupWizard from "@/components/workspaces/GroupSetupWizard";
import BusyLabel from "@/components/ui/BusyLabel";
import OverviewAndTreasury from "@/components/tabs/Overview";
import ContributionsLedger from "@/components/tabs/Contributions";
import LoansAndRepayments from "@/components/tabs/Loans";
import GroupRulesAndAuditTrail from "@/components/tabs/GroupRulesAndAuditTrail";
import SinkingFundDistribution from "@/components/workspaces/SinkingFundDistribution";
import MembersAndTiers from "@/components/tabs/Members";
import type { GroupConfiguration } from "@/lib/db/group-configuration";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import AppChangelog from "@/components/workspaces/AppChangelog";

import {
  listFiscalYears,
  createFiscalYear as createFiscalYearInDb,
  activateFiscalYear,
  closeFiscalYear,
  deleteFiscalYear,
  assignMemberToFiscalYear,
  getFiscalYearConfiguration,
} from "@/lib/db/fiscal-years";
import {
  listMembers,
  createMember,
  updateMember,
  deleteInactiveMember,
} from "@/lib/db/members";
import {
  getWeeklyContributionSummary,
  getFiscalYearContributionTotals,
  recordWeeklyContribution,
  generateWeeklyContributions,
  getCollectionWeekNumber,
  getContributionHistory,
} from "@/lib/db/contributions";
import {
  createLoan,
  getLoanPortfolio,
  getLoanRepaymentHistory,
  checkLoanEligibility,
  calculateLoanQuote,
  SUPPORTED_LOAN_TERMS,
  recordLoanRepayment,
  getTreasuryAndLoanPortfolio,
} from "@/lib/db/loans";
import { effectiveTierLoanPolicy, localDateKey } from "@/lib/db/financial-rules";
import {
  getAllocatedHeadsAt,
  getHeadAllocationCapacity,
  getNextHeadChangeDate,
  getPendingHeadChange,
} from "@/lib/db/head-allocations";
import { monthlyLoanDueMinor } from "@/lib/db/loan-calculations";
import { getSinkingFundDistributionPreview } from "@/lib/db/distributions";
import { getAuditHistory } from "@/lib/db/audit";
import { getWorkspaceFinancialSettings, getWorkspaceDefaultCollectionSchedule } from "@/lib/db/workspace-settings";
import { collectionScheduleLabel, listCollectionDates, resolveCollectionSchedule, selectCollectionDate, validateCollectionSchedule, type CollectionSchedule } from "@/lib/db/collection-schedule";
import {
  createSampleWorkspace,
  listSampleWorkspaces,
  clearSampleWorkspaces,
  resetSampleWorkspace,
  SAMPLE_WORKSPACE_SCENARIOS,
  type SampleWorkspaceScenario,
} from "@/lib/db/sample-workspace";
import type {
  WorkspaceRecord,
  FiscalYearRecord,
  MemberRecord,
  AuditLogRecord,
} from "@/lib/db/indexed-db";
import { LoanRow, PendingAction, Section, TierOverviewItem } from "@/lib/types";

function collectionWeekInYear(value: string, year: FiscalYearRecord): string {
  return selectCollectionDate(year, resolveCollectionSchedule(year), value || today()) ?? "";
}

function paymentDateInYear(value: string, year: FiscalYearRecord): string {
  return value < year.startsOn ? year.startsOn : value > year.endsOn ? year.endsOn : value;
}

const tabs: {
  id: Section;
  label: string;
  icon: typeof Landmark;
  path: string;
}[] = [
  {
    id: "dashboard",
    label: "Overview",
    icon: Landmark,
    path: "/dashboard",
  },
  {
    id: "contributions",
    label: "Contributions",
    icon: Wallet,
    path: "/payments",
  },
  { id: "loans", label: "Loans", icon: HandCoins, path: "/loans" },
  {
    id: "distribution",
    label: "Distribution",
    icon: CircleDollarSign,
    path: "/distribution",
  },
  { id: "members", label: "Members", icon: Users, path: "/members" },
  {
    id: "audit",
    label: "Rules and Audit",
    icon: ShieldCheck,
    path: "/audit",
  },
  {
    id: "settings",
    label: "Settings",
    icon: Settings2,
    path: "/settings",
  },
];

const localCalendarDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
};
const today = () => localCalendarDate();
const preferredFiscalYear = (items: FiscalYearRecord[], preferredId?: string) =>
  items.find((item) => item.id === preferredId) ??
  items.find((item) => item.status === "active") ??
  [...items].sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0];
const fiscalYearLabel = (fiscalYear: FiscalYearRecord) => {
  const storedName = fiscalYear.name.trim();
  const namedYear = storedName.match(/^(?:FY\s*)?(\d{2}|\d{4})$/i)?.[1];
  if (namedYear) {
    const year = Number(namedYear);
    return "FY " + String(year < 100 ? 2000 + year : year);
  }
  return "FY " + fiscalYear.startsOn.slice(0, 4);
};
const nextSundayAfter = (value: string) => {
  const date = new Date(value + "T00:00:00.000Z");
  if (!value || Number.isNaN(date.getTime())) return value;
  date.setUTCDate(date.getUTCDate() + (7 - date.getUTCDay()));
  return date.toISOString().slice(0, 10);
};
const parseMinorAmount = (raw: string) => {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return Number.NaN;
  return Math.round(parsed * 100);
};
const money = (minor: number, currency = "PHP") =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format((Number.isFinite(minor) ? minor : 0) / 100);
const collectionWeekHeading = (value: string, weekNumber: number, schedule: CollectionSchedule) => {
  const start = new Date(value + "T12:00:00");
  if (!value || Number.isNaN(start.getTime())) return "No collection date";
  if (schedule.frequency !== "weekly") return "Collection " + weekNumber + " · " + start.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const startLabel = start.toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
  });
  const endLabel = end.toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return "Week " + weekNumber + " (" + startLabel + " – " + endLabel + ")";
};
const formalDate = (value: string) =>
  new Date(value + "T12:00:00").toLocaleDateString("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
const field =
  "mt-1.5 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-text-primary shadow-sm outline-none transition placeholder:text-text-muted focus:border-primary focus:ring-4 focus:ring-primary/10";
const primary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:border-border hover:bg-background disabled:cursor-not-allowed disabled:opacity-50";
const card = "rounded-2xl border border-border bg-surface shadow-sm";
const pathToSection = (path: string): Section =>
  path.startsWith("/payments")
    ? "contributions"
    : path.startsWith("/loans")
      ? "loans"
      : path.startsWith("/members")
        ? "members"
        : path.startsWith("/distribution")
          ? "distribution"
          : path.startsWith("/audit")
            ? "audit"
            : path.startsWith("/settings")
              ? "settings"
              : path.startsWith("/demo-space")
                ? "demo-space"
                : "dashboard";

export default function AdminWorkspaceConsole({
  section = "dashboard",
}: {
  section?: Section;
}) {
  const shellRef = useDialogAccessibility();
  const [activeSection, setActiveSection] = useState<Section>(section);
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([]);
  const [sampleWorkspaces, setSampleWorkspaces] = useState<WorkspaceRecord[]>(
    [],
  );
  const [sampleLoading, setSampleLoading] = useState(false);
  const [sampleCreating, setSampleCreating] = useState(false);
  const [sampleSwitching, setSampleSwitching] = useState(false);
  const [groupSwitching, setGroupSwitching] = useState(false);
  const [confirmClearSamples, setConfirmClearSamples] = useState(false);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const [workspaceId, setWorkspaceId] = useState("");
  const [years, setYears] = useState<FiscalYearRecord[]>([]);
  const [yearId, setYearId] = useState("");
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [loadedSummary, setSummary] = useState<Awaited<
    ReturnType<typeof getWeeklyContributionSummary>
  > | null>(null);
  const [loans, setLoans] = useState<LoanRow[]>([]);
  const [tierOverview, setTierOverview] = useState<TierOverviewItem[]>([]);
  const [fiscalYearAssignments, setFiscalYearAssignments] = useState<
    Array<{
      memberId: string;
      tier: "bronze" | "silver" | "gold";
      allocatedHeads: number;
      currentHeads: number;
      pendingEffectiveFrom?: string;
      memberStatus?: "active" | "inactive";
    }>
  >([]);
  const [fiscalYearContributionTotals, setFiscalYearContributionTotals] =
    useState<Record<string, number>>({});
  const [audit, setAudit] = useState<AuditLogRecord[]>([]);
  const [treasurySnapshot, setTreasurySnapshot] = useState<{
    availableFundMinor: number;
    totalContributionsMinor: number;
  } | null>(null);
  const [headPool, setHeadPool] = useState<{
    allocated: number;
    current: number;
    reserved: number;
    totalAvailable: number | null;
    memberCapacity: number | null;
  }>({
    allocated: 0,
    current: 0,
    reserved: 0,
    totalAvailable: null,
    memberCapacity: null,
  });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const actionLockRef = useRef(false);
  const pendingActionLockRef = useRef(false);
  const financialSubmissionLocksRef = useRef({
    contribution: false,
    loan: false,
    repayment: false,
  });
  const shareUpdateLockRef = useRef(false);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(
    null,
  );
  const [showGroupSetup, setShowGroupSetup] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [backupPrepared, setBackupPrepared] = useState(false);
  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [driveAccessToken, setDriveAccessToken] = useState("");
  const [driveEmail, setDriveEmail] = useState("");
  const [driveConnecting, setDriveConnecting] = useState(false);
  const [driveBackups, setDriveBackups] = useState<GoogleDriveBackupFile[]>([]);
  const [driveBackupsLoading, setDriveBackupsLoading] = useState(false);
  const [driveBackupUploading, setDriveBackupUploading] = useState(false);
  const [driveRestoreLoadingId, setDriveRestoreLoadingId] = useState("");
  const [localBackupReading, setLocalBackupReading] = useState(false);
  const localBackupInputRef = useRef<HTMLInputElement>(null);
  const backupPreparationLockRef = useRef(false);
  const [reportExporting, setReportExporting] = useState(false);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [showContributionModal, setShowContributionModal] = useState(false);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [showFiscalYearModal, setShowFiscalYearModal] = useState(false);
  const [fyCollectionSchedule, setFyCollectionSchedule] = useState<CollectionSchedule>({ frequency: "weekly", collectionDay: 0 });
  const [fyContributionMinor, setFyContributionMinor] = useState(0);
  const [memberEnrollment, setMemberEnrollment] = useState<"carry-over" | "empty">("carry-over");
  const [repaymentLoanId, setRepaymentLoanId] = useState("");
  const [loanEligibility, setLoanEligibility] = useState<Awaited<
    ReturnType<typeof checkLoanEligibility>
  > | null>(null);
  const [loanEligibilityLoading, setLoanEligibilityLoading] = useState(false);
  const [loanHistory, setLoanHistory] = useState<
    Awaited<ReturnType<typeof getLoanRepaymentHistory>>
  >([]);
  const [historyLoan, setHistoryLoan] = useState<LoanRow | null>(null);
  const [loanHistoryLoading, setLoanHistoryLoading] = useState(false);
  const loanHistoryRequestRef = useRef(0);
  const [memberName, setMemberName] = useState("");
  const [returningMemberId, setReturningMemberId] = useState("");
  const [heads, setHeads] = useState("1");
  const [memberTier, setMemberTier] = useState<"bronze" | "silver" | "gold">(
    "bronze",
  );
  const [allowPartialPayments, setAllowPartialPayments] = useState(true);
  const [
    allowHeadChangesDuringActiveFiscalYear,
    setAllowHeadChangesDuringActiveFiscalYear,
  ] = useState(false);
  const [groupLoanPolicy, setGroupLoanPolicy] = useState<GroupConfiguration["loans"] | null>(null);
  const [sampleScenario, setSampleScenario] = useState<SampleWorkspaceScenario>("active-treasury");
  const [contributionPerHeadMinor, setContributionPerHeadMinor] = useState(0);
  const [defaultHeadsPerMember, setDefaultHeadsPerMember] = useState(1);
  const [selectedWeek, setSelectedWeek] = useState(today());
  const [collectionWeekNumber, setCollectionWeekNumber] = useState(1);
  const [paidAt, setPaidAt] = useState(today());
  const [memberId, setMemberId] = useState("");
  const [amount, setAmount] = useState("");
  const [loanMember, setLoanMember] = useState("");
  const [loanAmount, setLoanAmount] = useState("500");
  const [term, setTerm] = useState("1");
  const [repayAmount, setRepayAmount] = useState("");
  const [fiscalYearYear, setFiscalYearYear] = useState(() =>
    String(new Date().getFullYear()),
  );
  const [fiscalYearStartsOn, setFiscalYearStartsOn] = useState("");
  const [fiscalYearEndsOn, setFiscalYearEndsOn] = useState("");
  const [fiscalYearDistributionOn, setFiscalYearDistributionOn] = useState("");
  const [rate, setRate] = useState("50");
  const [interest, setInterest] = useState("5");

  const workspace = workspaces.find((item) => item.id === workspaceId);
  const isSampleWorkspace = workspace?.isSample === true;
  const navigationRef = useRef<HTMLElement>(null);
  const desktopMoreRef = useRef<HTMLDetailsElement>(null);
  const desktopMoreCloseTimeoutRef = useRef<number | null>(null);
  const workspaceSwitchRequestRef = useRef(0);
  const pendingSampleDashboardNavigationRef = useRef(false);
  const sampleSwitchStartedAtRef = useRef(0);
  const navigationMeasureRef = useRef<HTMLDivElement>(null);
  const [, setVisibleNavigationCount] = useState(tabs.length);

  const dismissDesktopMore = useCallback((immediate = false) => {
    const details = desktopMoreRef.current;
    if (!details || !details.open) return;

    if (desktopMoreCloseTimeoutRef.current !== null) {
      window.clearTimeout(desktopMoreCloseTimeoutRef.current);
      desktopMoreCloseTimeoutRef.current = null;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (immediate || prefersReducedMotion) {
      details.open = false;
      return;
    }

    desktopMoreCloseTimeoutRef.current = window.setTimeout(() => {
      desktopMoreCloseTimeoutRef.current = null;
      if (desktopMoreRef.current) {
        desktopMoreRef.current.open = false;
      }
    }, 160);
  }, []);

  useEffect(() => {
    return () => {
      if (desktopMoreCloseTimeoutRef.current !== null) {
        window.clearTimeout(desktopMoreCloseTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const details = desktopMoreRef.current;
      if (!details || !details.open) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!details.contains(target)) {
        dismissDesktopMore();
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && desktopMoreRef.current?.open) {
        dismissDesktopMore();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [dismissDesktopMore]);

  useLayoutEffect(() => {
    const container = navigationRef.current;
    const measurement = navigationMeasureRef.current;
    if (!container || !measurement || !workspace) return;

    const updateVisibleItems = () => {
      const availableWidth = container.clientWidth;
      const measuredItems = Array.from(
        measurement.querySelectorAll<HTMLElement>("[data-nav-measure]"),
      );
      const moreElement = measurement.querySelector<HTMLElement>(
        "[data-nav-more-measure]",
      );
      if (!measuredItems.length || !moreElement || availableWidth <= 0) return;

      const gap = 4;
      const widths = measuredItems.map(
        (item) => item.getBoundingClientRect().width,
      );
      const allItemsWidth =
        widths.reduce((total, width) => total + width, 0) +
        gap * (widths.length - 1);

      if (allItemsWidth <= availableWidth) {
        setVisibleNavigationCount(widths.length);
        return;
      }

      const moreWidth = moreElement.getBoundingClientRect().width;
      let usedWidth = moreWidth + gap;
      let count = 0;
      for (const width of widths) {
        const nextWidth = width + (count > 0 ? gap : 0);
        if (usedWidth + nextWidth > availableWidth) break;
        usedWidth += nextWidth;
        count += 1;
      }
      setVisibleNavigationCount(count);
    };

    updateVisibleItems();
    const observer = new ResizeObserver(updateVisibleItems);
    observer.observe(container);
    observer.observe(measurement);
    return () => observer.disconnect();
  }, [workspace, activeSection]);

  const year = years.find((item) => item.id === yearId && item.workspaceId === workspaceId);
  const collectionSchedule = resolveCollectionSchedule(year ?? {});
  const nextHeadChangeDate =
    year?.status === "active"
      ? getNextHeadChangeDate(year, localDateKey())
      : undefined;
  const week = year ? collectionWeekInYear(selectedWeek, year) : "";
  // Selection changes render before the next IndexedDB effect runs.
  const matchingYear =
    loadedSummary?.workspaceId === workspaceId &&
    loadedSummary.fiscalYearId === yearId;
  const summary = matchingYear && loadedSummary.weekStart === week
    ? loadedSummary
    : null;
  const waitingForYear = Boolean(yearId || loadedSummary) && !matchingYear;
  const waitingForWeek = waitingForYear || Boolean(yearId && !summary);
  const [failedPeriod, setFailedPeriod] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const period = JSON.stringify([workspaceId, yearId, week]);
  const periodFailed = failedPeriod === period;
  const showPeriodStatus =
    (activeSection === "dashboard" && waitingForWeek) ||
    (waitingForYear && ["loans", "members", "audit"].includes(activeSection));
  const weekLabel = year && !week ? "No scheduled collection in this fiscal year" : waitingForWeek
    ? !week
      ? "Select a collection date"
      : periodFailed
        ? "Collection date unavailable"
        : "Loading collection date…"
    : collectionWeekHeading(week, collectionWeekNumber, collectionSchedule);
  const reportScope = year && week
    ? "The contribution CSV shows dues and payments for the collection date " +
      formalDate(week) +
      " and total contributions for " +
      fiscalYearLabel(year) +
      "."
    : "Select a fiscal year to export a contribution CSV.";
  const hasActiveFiscalYear = years.some((item) => item.status === "active");
  const yearMembers = useMemo(() => {
    if (!matchingYear) return [];
    const byMember = new Map(fiscalYearAssignments.map(assignment => [assignment.memberId, assignment]));
    return members.filter(member => member.workspaceId === workspaceId && byMember.has(member.id))
      .map(member => ({ ...member, status: byMember.get(member.id)?.memberStatus ?? member.status }));
  }, [matchingYear, members, fiscalYearAssignments, workspaceId]);
  const activeMembers = useMemo(() => yearMembers.filter(member => member.status === "active"), [yearMembers]);
  const contributionLedgerMembers = useMemo(
    () =>
      (summary?.members ?? []).map((line) => {
        const assignment = fiscalYearAssignments.find(
          (item) => item.memberId === line.memberId,
        );
        const tier = assignment?.tier ?? "bronze";
        const tierLabel =
          tierOverview.find((item) => item.tier === tier)?.displayName ??
          tier.charAt(0).toUpperCase() + tier.slice(1);
        return {
          id: line.memberId,
          name: line.memberName,
          tier,
          tierLabel,
          allocatedHeads: line.allocatedHeads,
          dueMinor: line.dueMinor,
          paidMinor: line.paidMinor,
          remainingMinor: line.remainingMinor,
          fiscalYearPaidMinor: fiscalYearContributionTotals[line.memberId] ?? 0,
        };
      }),
    [
      summary,
      fiscalYearAssignments,
      tierOverview,
      fiscalYearContributionTotals,
    ],
  );
  const selectedContributionMember = activeMembers.find(
    (member) => member.id === memberId,
  );
  const selectedContributionLine = summary?.members.find(
    (item) => item.memberId === memberId,
  );
  const remainingContributionMinor = Math.max(
    0,
    selectedContributionLine?.remainingMinor ?? 0,
  );
  const selectedRepaymentLoan = loans.find(
    (item) => item.loan.id === repaymentLoanId,
  );
  const minimumLoanMinor = Math.max(50000, groupLoanPolicy?.minimumLoanMinor ?? 50000);
  const allowedLoanTerms = SUPPORTED_LOAN_TERMS.filter(value => !groupLoanPolicy || groupLoanPolicy.repaymentTermsMonths.includes(value));
  const requestedLoanMinor = parseMinorAmount(loanAmount);
  const loanQuote = useMemo(() => {
    if (!Number.isSafeInteger(requestedLoanMinor) || requestedLoanMinor <= 0) {
      return null;
    }
    try {
      return calculateLoanQuote(
        requestedLoanMinor,
        Number(term),
        Number(interest),
      );
    } catch {
      return null;
    }
  }, [requestedLoanMinor, term, interest]);
  const loanAmountAllowed = Boolean(
    loanEligibility?.eligible &&
    loanQuote &&
    requestedLoanMinor >= minimumLoanMinor &&
    allowedLoanTerms.includes(Number(term) as (typeof SUPPORTED_LOAN_TERMS)[number]) &&
    requestedLoanMinor <= loanEligibility.loanLimitMinor &&
    requestedLoanMinor <= loanEligibility.availableFundMinor,
  );

  const run = useCallback(async (operation: () => Promise<void>, action = "working") => {
    if (actionLockRef.current) return false;
    actionLockRef.current = true;
    setBusyAction(action);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await operation();
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The operation could not be completed.",
      );
      return false;
    } finally {
      actionLockRef.current = false;
      setBusyAction("");
      setBusy(false);
    }
  }, []);

  const requestConfirmation = (action: PendingAction) =>
    setPendingAction(action);
  const cancelPendingAction = () => {
    if (busy || pendingActionLockRef.current || !pendingAction) return;
    pendingAction.onCancel?.();
    setPendingAction(null);
  };
  const executePendingAction = async () => {
    if (!pendingAction || busy || actionLockRef.current || pendingActionLockRef.current) return;
    pendingActionLockRef.current = true;
    const action = pendingAction;
    try {
      const succeeded = await run(action.execute, "confirmation");
      if (!succeeded) action.onCancel?.();
      setPendingAction(null);
    } finally {
      pendingActionLockRef.current = false;
    }
  };

  const requestFiscalYearImpactConfirmation = async (
    item: FiscalYearRecord,
    action: "delete" | "close",
  ) => {
    if (!workspace || busy || pendingAction) return;
    const requestId = workspaceSwitchRequestRef.current;
    await run(async () => {
      const [contributionHistory, portfolio, configuration, distribution] = await Promise.all(
        [
          getContributionHistory(workspace.id, {
            fiscalYearId: item.id,
            limit: 1,
          }),
          getLoanPortfolio(workspace.id, item.id),
          getFiscalYearConfiguration(workspace.id, item.id),
          getSinkingFundDistributionPreview(workspace.id, item.id),
        ],
      );
      if (action === "close" && portfolio.some(row =>
        !["rejected", "cancelled"].includes(row.loan.status) && (row.loan.status !== "paid" || row.remainingMinor > 0))) {
        throw new Error("Settle every outstanding loan before closing this fiscal year. Record repayments in Loans first.");
      }
      const repaymentHistories = await Promise.all(
        portfolio.map((loan) =>
          getLoanRepaymentHistory(workspace.id, item.id, loan.loan.id),
        ),
      );
      const repaymentCount = repaymentHistories.reduce(
        (total, history) => total + history.length,
        0,
      );
      const impact =
        "Date range: " +
        formalDate(item.startsOn) +
        " to " +
        formalDate(item.endsOn) +
        ". Affected records: " +
        contributionHistory.total +
        " contribution(s), " +
        portfolio.length +
        " loan(s), " +
        repaymentCount +
        " repayment(s), and " +
        configuration.assignments.length +
        " member share assignment(s), and " +
        distribution.lines.filter(line => Boolean(line.paidAt)).length +
        " distribution payout(s).";
      if (requestId !== workspaceSwitchRequestRef.current) return;
      if (action === "delete") {
        requestConfirmation({
          title: "Delete " + fiscalYearLabel(item) + "?",
          description:
            "Permanently delete this " +
            (item.status === "draft" ? "draft" : "closed") +
            " fiscal year and its associated financial records and assignments? " +
            impact +
            " This cannot be undone.",
          confirmLabel: "Delete fiscal year",
          destructive: true,
          execute: async () => {
            await deleteFiscalYear(workspace.id, item.id);
            await refresh(workspace.id);
            setMessage(
              item.status === "draft"
                ? "Fiscal year deleted."
                : "Closed fiscal year deleted.",
            );
          },
        });
      } else {
        requestConfirmation({
          title: "Close " + fiscalYearLabel(item) + "?",
          description:
            "Close this fiscal year? Contributions, loans, and repayments will become read-only. The year cannot be reopened; its financial records will be kept. " +
            impact,
          confirmLabel: "Close Fiscal Year",
          execute: async () => {
            await closeFiscalYear(workspace.id, item.id);
            await refresh(workspace.id);
            setMessage("Fiscal year closed. All financial records were kept.");
          },
        });
      }
    }, "fy-impact-" + item.id + "-" + action);
  };

  const refresh = useCallback(async (id: string, preferred?: string) => {
    const [fiscalYears, groupMembers] = await Promise.all([
      listFiscalYears(id),
      listMembers(id),
    ]);
    setYears(fiscalYears);
    setMembers(groupMembers);
    const selected = preferredFiscalYear(fiscalYears, preferred);
    setYearId(selected?.id ?? "");
    if (selected) {
      setSelectedWeek(current => collectionWeekInYear(current, selected));
      setPaidAt(current => paymentDateInYear(current, selected));
    }
  }, []);

  useEffect(() => {
    if (!message && !error) return;
    const timeout = window.setTimeout(() => {
      setMessage("");
      setError("");
    }, 4500);
    return () => window.clearTimeout(timeout);
  }, [message, error]);

  useEffect(() => {
    if (!showGroupSetup || pendingAction) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) setShowGroupSetup(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showGroupSetup, busy, pendingAction]);

  useEffect(() => {
    const syncPath = () =>
      setActiveSection(pathToSection(window.location.pathname));
    window.addEventListener("popstate", syncPath);
    return () => window.removeEventListener("popstate", syncPath);
  }, []);

  useEffect(() => {
    if (!initialLoadComplete || activeSection !== "settings" || workspace)
      return;

    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      setActiveSection("dashboard");
      window.history.replaceState({}, "", "/dashboard");
      setShowGroupSetup(true);
    });
    return () => {
      cancelled = true;
    };
  }, [initialLoadComplete, activeSection, workspace]);

  const navigate = useCallback(
    (next: Section) => {
      if (next === "demo-space" && activeSection !== "demo-space") {
      }
      setActiveSection(next);
      const target =
        next === "settings"
          ? "/settings"
          : next === "demo-space"
            ? "/demo-space"
            : (tabs.find((item) => item.id === next)?.path ?? "/dashboard");
      if (window.location.pathname !== target)
        window.history.pushState({}, "", target);
    },
    [activeSection],
  );

  useEffect(() => {
    let cancelled = false;
    const loadInitialWorkspace = async () => {
      try {
        const groups = await listWorkspaces();
        if (cancelled) return;
        setWorkspaces(groups);
        const saved = localStorage.getItem("sfm-workspace-id");
        const selected =
          groups.find((item) => item.id === saved && !item.isArchived) ??
          groups.find((item) => !item.isArchived);
        if (!selected) return;

        setWorkspaceId(selected.id);
        const [fiscalYears, groupMembers] = await Promise.all([
          listFiscalYears(selected.id),
          listMembers(selected.id),
        ]);
        if (cancelled) return;
        setYears(fiscalYears);
        setMembers(groupMembers);
        const selectedYear = preferredFiscalYear(fiscalYears);
        setYearId(selectedYear?.id ?? "");
        if (selectedYear) {
          setSelectedWeek(collectionWeekInYear(today(), selectedYear));
          setPaidAt(paymentDateInYear(today(), selectedYear));
        }
      } catch (cause) {
        if (!cancelled) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load saved groups.",
          );
        }
      } finally {
        if (!cancelled) setInitialLoadComplete(true);
      }
    };
    void loadInitialWorkspace();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!workspaceId) return;
    localStorage.setItem("sfm-workspace-id", workspaceId);
    window.dispatchEvent(new Event("sfm-workspace-change"));
  }, [workspaceId]);

  useEffect(() => {
    const handleWorkspaceChange = async () => {
      const nextId = localStorage.getItem("sfm-workspace-id") ?? "";
      if (nextId === workspaceId) return;

      const requestId = ++workspaceSwitchRequestRef.current;
      if (!nextId) return;

      if (workspaceId) setGroupSwitching(true);
      setError("");
      setMessage("");
      // Clear the previous group's derived data immediately so sample records
      // cannot remain visible while the newly selected group is loading.
      setSummary(null);
      setLoans([]);
      setTierOverview([]);
      setFiscalYearAssignments([]);
      setFiscalYearContributionTotals({});
      setAudit([]);
      setTreasurySnapshot(null);
      setHeadPool({
        allocated: 0,
        current: 0,
        reserved: 0,
        totalAvailable: null,
        memberCapacity: null,
      });
      setAllowHeadChangesDuringActiveFiscalYear(false);
      setYears([]);
      setMembers([]);
      setYearId("");
      try {
        const [groups, fiscalYears, groupMembers] = await Promise.all([
          listWorkspaces(),
          listFiscalYears(nextId),
          listMembers(nextId),
        ]);

        if (
          requestId !== workspaceSwitchRequestRef.current ||
          (localStorage.getItem("sfm-workspace-id") ?? "") !== nextId
        ) {
          return;
        }

        setWorkspaces(groups);
        setYears(fiscalYears);
        setMembers(groupMembers);
        const selectedYear = preferredFiscalYear(fiscalYears);
        setYearId(selectedYear?.id ?? "");
        if (selectedYear) {
          setSelectedWeek(collectionWeekInYear(today(), selectedYear));
          setPaidAt(paymentDateInYear(today(), selectedYear));
        }
        setWorkspaceId(nextId);
      } catch (cause) {
        if (requestId !== workspaceSwitchRequestRef.current) return;
        pendingSampleDashboardNavigationRef.current = false;
        setSampleSwitching(false);
        setGroupSwitching(false);
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to load the selected group.",
        );
      }
    };

    window.addEventListener("sfm-workspace-change", handleWorkspaceChange);
    return () =>
      window.removeEventListener("sfm-workspace-change", handleWorkspaceChange);
  }, [workspaceId]);

  useEffect(() => {
    if (activeSection !== "demo-space") return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) setSampleLoading(true);
    });
    void listSampleWorkspaces()
      .then((items) => {
        if (!cancelled) setSampleWorkspaces(items);
      })
      .catch((cause) => {
        if (!cancelled)
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load sample groups.",
          );
      })
      .finally(() => {
        if (!cancelled) setSampleLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeSection]);

  useEffect(() => {
    const selectedFiscalYear = years.find(
      (item) => item.id === yearId && item.workspaceId === workspaceId,
    );
    let cancelled = false;
    if (!workspaceId || !yearId || !selectedFiscalYear) {
      Promise.resolve().then(() => {
        if (cancelled) return;
        setGroupSwitching(false);
        setSummary(null);
        setLoans([]);
        setTierOverview([]);
        setAudit([]);
        setTreasurySnapshot(null);
        setFiscalYearAssignments([]);
        setFiscalYearContributionTotals({});
        setHeadPool({
          allocated: 0,
          current: 0,
          reserved: 0,
          totalAvailable: null,
          memberCapacity: null,
        });
        setAllowHeadChangesDuringActiveFiscalYear(false);
      });
      return () => {
        cancelled = true;
      };
    }
    void Promise.all([
      week ? getWeeklyContributionSummary(workspaceId, yearId, week) : Promise.resolve({ workspaceId, fiscalYearId: yearId, weekStart: "", currency: "PHP", perHeadMinor: 0, totalDueMinor: 0, totalPaidMinor: 0, totalRemainingMinor: 0, members: [] }),
      week ? getCollectionWeekNumber(workspaceId, yearId, week).catch(() => 1) : Promise.resolve(0),
      getFiscalYearContributionTotals(workspaceId, yearId),
      getTreasuryAndLoanPortfolio(workspaceId, yearId),
      getAuditHistory(workspaceId, { fiscalYearId: yearId, limit: 50 }),
      getWorkspaceFinancialSettings(workspaceId),
      getFiscalYearConfiguration(workspaceId, yearId),
    ])
      .then(
        ([
          collectionSummary,
          weekNumber,
          memberContributionTotals,
          financialOverview,
          history,
          settings,
          fyConfiguration,
        ]) => {
          if (cancelled) return;
          const { treasury, portfolio } = financialOverview;
          setFailedPeriod(null);
          setCollectionWeekNumber(weekNumber);
          setSummary(collectionSummary);
          setFiscalYearContributionTotals(memberContributionTotals);
          const allocationDate = localDateKey();
          setFiscalYearAssignments(
            fyConfiguration.assignments.map((assignment) => ({
              memberId: assignment.memberId,
              memberStatus: assignment.memberStatus,
              tier: assignment.tier,
              allocatedHeads: assignment.allocatedHeads,
              currentHeads: getAllocatedHeadsAt(assignment, allocationDate),
              pendingEffectiveFrom: getPendingHeadChange(
                assignment,
                allocationDate,
              )?.effectiveFrom,
            })),
          );
          setTreasurySnapshot(treasury);
          setLoans(portfolio);
          const groupInformation =
            fyConfiguration.groupConfiguration?.information;
          const configuredHeadLimits = [
            groupInformation?.totalAvailableHeads,
            fyConfiguration.fiscalYear.headRestrictionsEnabled !== false
              ? (fyConfiguration.fiscalYear.maxTotalHeads ?? null)
              : null,
          ].filter((value): value is number => typeof value === "number");
          setHeadPool({
            ...getHeadAllocationCapacity(
              fyConfiguration.assignments,
              members,
              fyConfiguration.fiscalYear,
              allocationDate,
            ),
            totalAvailable: configuredHeadLimits.length
              ? Math.min(...configuredHeadLimits)
              : null,
            memberCapacity: groupInformation?.maxMembers ?? null,
          });
          setAllowHeadChangesDuringActiveFiscalYear(
            groupInformation?.allowHeadChangesDuringActiveFiscalYear === true,
          );
          setAudit(history.items);
          if (pendingSampleDashboardNavigationRef.current) {
            const minimumLoadingMs = 1100;
            const elapsed = Date.now() - sampleSwitchStartedAtRef.current;
            window.setTimeout(
              () => {
                pendingSampleDashboardNavigationRef.current = false;
                setSampleSwitching(false);
                setActiveSection("dashboard");
                if (window.location.pathname !== "/dashboard")
                  window.history.pushState({}, "", "/dashboard");
              },
              Math.max(0, minimumLoadingMs - elapsed),
            );
          }
          setRate(String(settings.weeklyContributionPerHeadMinor / 100));
          setInterest(String(settings.loanMonthlyInterestRatePercent));
          setGroupLoanPolicy(fyConfiguration.groupConfiguration?.loans ?? null);
          setAllowPartialPayments(
            fyConfiguration.groupConfiguration?.contributions
              .allowPartialPayments ?? true,
          );
          setContributionPerHeadMinor(settings.weeklyContributionPerHeadMinor);
          setDefaultHeadsPerMember(
            fyConfiguration.groupConfiguration?.information
              .defaultHeadsPerMember ?? 1,
          );

          const defaultTiers: Array<{
            tier: "bronze" | "silver" | "gold";
            displayName: string;
          }> = [
            { tier: "bronze", displayName: "Bronze" },
            { tier: "silver", displayName: "Silver" },
            { tier: "gold", displayName: "Gold" },
          ];
          const computedTiers: TierOverviewItem[] = defaultTiers.map(
            ({ tier, displayName }) => {
              const configTier = fyConfiguration.tiers.find(
                (item) => item.tier === tier,
              );
              const groupTier = fyConfiguration.groupConfiguration?.tiers[tier];
              const assignedCount = fyConfiguration.assignments.filter(
                (assignment) =>
                  assignment.tier === tier &&
                  assignment.memberStatus !== "inactive",
              ).length;
              const perMemberCaps = [
                fyConfiguration.fiscalYear.headRestrictionsEnabled !== false ? fyConfiguration.fiscalYear.maxHeadsPerMember : null,
                groupInformation?.maximumHeadsPerMember, configTier?.settings.maxHeadsPerMember, groupTier?.maxHeadsPerMember,
              ].filter((value): value is number => typeof value === "number");
              const loanCaps = [configTier?.settings.maximumLoanMinor, groupTier?.maximumLoanMinor,
                fyConfiguration.groupConfiguration?.loans.maximumLoanMinor].filter((value): value is number => typeof value === "number");
              const loanPolicy = effectiveTierLoanPolicy(configTier?.settings, groupTier, tier);
              return {
                tier,
                displayName: typeof configTier?.settings.displayName === "string" ? configTier.settings.displayName : groupTier?.displayName ?? displayName,
                enabled: configTier?.settings.enabled !== false && groupTier?.enabled !== false,
                loanEligible: configTier?.settings.enabled !== false && groupTier?.enabled !== false &&
                  configTier?.settings.loanEligible !== false && groupTier?.loanEligible !== false,
                maxHeadsPerMember: perMemberCaps.length ? Math.min(...perMemberCaps) : null,
                maximumLoanMinor: loanCaps.length ? Math.min(...loanCaps) : null,
                memberCount: assignedCount,
                loanLimitMode: String(loanPolicy.loanLimitMode),
              };
            },
          );
          setTierOverview(computedTiers);
          setMemberTier((current) =>
            computedTiers.some((item) => item.tier === current && item.enabled)
              ? current
              : (computedTiers.find((item) => item.enabled)?.tier ?? "bronze"),
          );
          if (!pendingSampleDashboardNavigationRef.current)
            setSampleSwitching(false);
          setGroupSwitching(false);
        },
      )
      .catch((cause) => {
        if (!cancelled) {
          setFailedPeriod(period);
          pendingSampleDashboardNavigationRef.current = false;
          setSampleSwitching(false);
          setGroupSwitching(false);
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load group records.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, yearId, week, members, years, period, retry]);

  useEffect(() => {
    if (activeSection !== "loans" || loanMember || !activeMembers[0]) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) setLoanMember(activeMembers[0].id);
    });
    return () => {
      cancelled = true;
    };
  }, [activeSection, loanMember, activeMembers]);

  useEffect(() => {
    if (
      (activeSection !== "loans" && !showLoanModal) ||
      !workspaceId ||
      !yearId ||
      !loanMember
    ) {
      let cancelled = false;
      Promise.resolve().then(() => {
        if (cancelled) return;
        setLoanEligibility(null);
        setLoanEligibilityLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) setLoanEligibilityLoading(true);
    });
    void checkLoanEligibility(workspaceId, yearId, loanMember)
      .then((result) => {
        if (!cancelled) {
          setLoanEligibility(result);
          setLoanEligibilityLoading(false);
        }
      })
      .catch((cause) => {
        if (!cancelled) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to check loan eligibility.",
          );
          setLoanEligibilityLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeSection, showLoanModal, workspaceId, yearId, loanMember, members, years]);

  // Discard the selection before rendering a different section, group or year.
  if (historyLoan && (
    activeSection !== "loans" ||
    historyLoan.loan.workspaceId !== workspaceId ||
    historyLoan.loan.fiscalYearId !== yearId
  )) {
    setHistoryLoan(null);
    setLoanHistory([]);
    setLoanHistoryLoading(false);
  }

  // Invalidate pending reads on every dismissal, including the footer button.
  useLayoutEffect(() => {
    if (!historyLoan) return;
    return () => {
      loanHistoryRequestRef.current += 1;
    };
  }, [historyLoan]);

  const openLoanHistory = async (item: LoanRow) => {
    if (
      !workspace || !year || activeSection !== "loans" ||
      item.loan.workspaceId !== workspace.id ||
      item.loan.fiscalYearId !== year.id
    ) return;
    const requestId = ++loanHistoryRequestRef.current;
    setHistoryLoan(item);
    setLoanHistory([]);
    setLoanHistoryLoading(true);
    try {
      const history = await getLoanRepaymentHistory(
        workspace.id,
        year.id,
        item.loan.id,
      );
      if (loanHistoryRequestRef.current === requestId) {
        setLoanHistory(history);
      }
    } catch (cause) {
      if (loanHistoryRequestRef.current === requestId) {
        // A failed read must never be presented as an empty repayment list.
        setHistoryLoan(null);
        setError(
          cause instanceof Error
            ? cause.message
            : "Unable to load repayment history.",
        );
      }
    } finally {
      if (loanHistoryRequestRef.current === requestId) {
        setLoanHistoryLoading(false);
      }
    }
  };

  const reload = async () => {
    if (workspaceId) await refresh(workspaceId, yearId);
  };

  const createGroup = async (
    name: string,
    description: string,
    configuration: GroupConfiguration,
  ) => {
    requestConfirmation({
      title: "Create this Sinking Fund Group?",
      description:
        "Create “" +
        name +
        "” with the contribution, loan, capacity, and membership rules shown in the setup review?",
      confirmLabel: "Create group",
      execute: async () => {
        const created = await createConfiguredWorkspace({
          name,
          description,
          configuration,
        });
        const groups = await listWorkspaces();
        setWorkspaces(groups);
        setWorkspaceId(created.id);
        setShowGroupSetup(false);
        localStorage.setItem("sfm-workspace-id", created.id);
        await refresh(created.id);
        navigate("dashboard");
        setMessage("Your Sinking Fund Group has been created successfully.");
      },
    });
  };

  const downloadBackup = async () => {
    if (!workspace) return;
    const snapshot = await exportWorkspaceBackup(workspace.id);
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download =
      "sinking-fund-" +
      workspace.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-") +
      "-backup-" +
      today() +
      ".json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("A complete group backup was downloaded.");
  };

  const exportMonthlyReport = async () => {
    if (!workspace || !year || !week) return;
    setReportExporting(true);
    try {
      const [currentPeriod, fiscalYearTotals] = await Promise.all([
        getWeeklyContributionSummary(workspace.id, year.id, week),
        getFiscalYearContributionTotals(workspace.id, year.id),
      ]);
      const scheduleLabel = collectionScheduleLabel(resolveCollectionSchedule(year));
      const escapeCsv = (value: string | number) => {
        const text = String(value);
        // Quoting alone does not prevent spreadsheet formula interpretation.
        const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
        return '"' + safe.replace(/"/g, '""') + '"';
      };
      const headers = [
        "Fiscal Year",
        "Collection Schedule",
        "Collection Date",
        "Member Name",
        "Tier",
        "Allocated Heads",
        "Period Due (PHP)",
        "Period Paid (PHP)",
        "Period Remaining (PHP)",
        "Total FY Contributions (PHP)",
      ];
      const rows = currentPeriod.members.map((line) => {
        const assignment = fiscalYearAssignments.find(
          (item) => item.memberId === line.memberId,
        );
        const tier = assignment?.tier;
        const tierLabel = tier
          ? (tierOverview.find((item) => item.tier === tier)?.displayName ??
            tier.charAt(0).toUpperCase() + tier.slice(1))
          : "—";
        return [
          escapeCsv(year.name),
          escapeCsv(scheduleLabel),
          escapeCsv(week),
          escapeCsv(line.memberName),
          escapeCsv(tierLabel),
          String(line.allocatedHeads),
          (line.dueMinor / 100).toFixed(2),
          (line.paidMinor / 100).toFixed(2),
          (line.remainingMinor / 100).toFixed(2),
          ((fiscalYearTotals[line.memberId] ?? 0) / 100).toFixed(2),
        ].join(",");
      });
      const csv = [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
      const blob = new Blob(["\uFEFF", csv], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download =
        workspace.name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-") +
        "-collection-report-" +
        week +
        ".csv";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Contribution CSV downloaded.");
    } finally {
      setReportExporting(false);
    }
  };

  const connectDrive = async () => {
    setDriveConnecting(true);
    setError("");
    try {
      const connection = await connectGoogleDrive();
      setDriveAccessToken(connection.accessToken);
      setDriveEmail(connection.email);
      setMessage("Google Drive connected successfully.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to connect to Google Drive.",
      );
    } finally {
      setDriveConnecting(false);
    }
  };

  const backupToDrive = async () => {
    if (!workspace) return;
    if (!driveAccessToken) {
      setError("Connect Google Drive before uploading a backup.");
      return;
    }
    setDriveBackupUploading(true);
    try {
      const snapshot = await exportWorkspaceBackup(workspace.id);
      await uploadWorkspaceBackupToDrive(
        driveAccessToken,
        snapshot,
        workspace.name,
      );
      setMessage(
        "A complete backup of " +
          workspace.name +
          " was saved to Google Drive.",
      );
    } finally {
      setDriveBackupUploading(false);
    }
  };

  const confirmBackupRestore = async (value: unknown, source: string) => {
    const snapshot = validateWorkspaceBackup(value);
    const currentGroups = await listWorkspaces();
    const existingGroup = currentGroups.find(
      (item) => item.id === snapshot.workspace.id,
    );
    const recordSummary =
      " Backup contents: " +
      (snapshot.records.fiscalYears?.length ?? 0) + " fiscal year(s), " +
      (snapshot.records.members?.length ?? 0) + " member(s), " +
      (snapshot.records.contributions?.length ?? 0) + " contribution(s), " +
      (snapshot.records.loans?.length ?? 0) + " loan(s), " +
      (snapshot.records.loanRepayments?.length ?? 0) + " repayment(s), and " +
      (snapshot.records.distributions?.length ?? 0) + " payout(s).";
    requestConfirmation({
      title: existingGroup
        ? "Replace this group's data?"
        : "Restore this Sinking Fund Group?",
      description: (existingGroup
        ? "The backup from " +
          source +
          " will replace all current records for “" +
          existingGroup.name +
          "” and restore the group as “" + snapshot.workspace.name +
          "”. This includes members, fiscal years, contributions, loans, repayments, payouts, settings, and audit history. Other groups will not be changed. Download a current backup first if you need to keep the data being replaced."
        : "Restore “" +
          snapshot.workspace.name +
          "” from " +
          source +
          "? The group and all records in this backup will be added to this browser. No existing group records will be merged or overwritten.") +
          recordSummary +
          (snapshot.workspace.isArchived ? " This backup's group is archived and will remain archived." : ""),
      confirmLabel: existingGroup ? "Replace group data" : "Restore group",
      destructive: Boolean(existingGroup),
      execute: async () => {
        const restored = await restoreWorkspaceBackup(snapshot, {
          expectedWorkspaceExists: Boolean(existingGroup),
        });
        // A replacement can keep the same group and FY IDs. Discard the old
        // display values before reloading so they cannot survive a failed read.
        setYears([]);
        setMembers([]);
        setYearId("");
        setSummary(null);
        setLoans([]);
        setTierOverview([]);
        setFiscalYearAssignments([]);
        setFiscalYearContributionTotals({});
        setAudit([]);
        setTreasurySnapshot(null);
        setHeadPool({
          allocated: 0,
          current: 0,
          reserved: 0,
          totalAvailable: null,
          memberCapacity: null,
        });
        setAllowHeadChangesDuringActiveFiscalYear(false);
        setGroupLoanPolicy(null);
        setContributionPerHeadMinor(0);
        const groups = await listWorkspaces();
        const nextGroup = restored.isArchived
          ? groups.find((item) => item.id === workspaceId && !item.isArchived) ??
            groups.find((item) => !item.isArchived)
          : restored;
        setWorkspaces(groups);
        setWorkspaceId(nextGroup?.id ?? "");
        setShowGroupSetup(false);
        if (nextGroup) {
          localStorage.setItem("sfm-workspace-id", nextGroup.id);
          await refresh(nextGroup.id);
        } else {
          localStorage.removeItem("sfm-workspace-id");
        }
        navigate("dashboard");
        setMessage(
          "“" +
            restored.name +
            "” was restored successfully from " +
            source +
            "." + (restored.isArchived ? " The group remains archived." : ""),
        );
      },
    });
  };

  const restoreFromLocalFile = async (file: File) => {
    if (busy || pendingAction || backupPreparationLockRef.current) return;
    backupPreparationLockRef.current = true;
    setLocalBackupReading(true);
    try {
      await run(async () => {
        const contents = await file.text();
        let value: unknown;
        try {
          value = JSON.parse(contents.replace(/^\uFEFF/, ""));
        } catch {
          throw new Error("This file is not valid JSON. Choose a PondoTa JSON backup. No group records were changed.");
        }
        await confirmBackupRestore(value, "local file “" + file.name + "”");
      });
    } finally {
      backupPreparationLockRef.current = false;
      setLocalBackupReading(false);
    }
  };

  const restoreFromDrive = async (file: GoogleDriveBackupFile) => {
    if (busy || pendingAction || backupPreparationLockRef.current) return;
    if (!driveAccessToken) {
      setError("Connect Google Drive before restoring a backup.");
      return;
    }
    backupPreparationLockRef.current = true;
    setDriveRestoreLoadingId(file.id);
    try {
      await run(async () => {
        const snapshot = await downloadWorkspaceBackupFromDrive(
          driveAccessToken,
          file.id,
        );
        await confirmBackupRestore(snapshot, "Google Drive file “" + file.name + "”");
      });
    } finally {
      backupPreparationLockRef.current = false;
      setDriveRestoreLoadingId("");
    }
  };

  const refreshDriveBackups = async () => {
    if (!driveAccessToken) {
      setError("Connect Google Drive before viewing its backups.");
      return;
    }
    setDriveBackupsLoading(true);
    setError("");
    try {
      const files = await listWorkspaceBackupsFromDrive(driveAccessToken);
      setDriveBackups(files);
      setMessage(
        files.length
          ? files.length + " Google Drive backup file(s) found."
          : "No PondoTa backups were found in this Google Drive account.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Google Drive backups could not be loaded.",
      );
    } finally {
      setDriveBackupsLoading(false);
    }
  };

  const createMemberRecord = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (actionLockRef.current || pendingAction) return;
    if (!workspace || !year || year.status !== "active") {
      setError("Select the active fiscal year before registering members.");
      return;
    }
    const returning = returningMemberId ? members.find((item) => item.id === returningMemberId && !fiscalYearAssignments.some((assignment) => assignment.memberId === item.id)) : undefined;
    if (returningMemberId && !returning) { setError("Choose an eligible returning member."); return; }
    const normalizedName = memberName
      .normalize("NFKC")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase();
    if (
      !returning && members.some(
        (item) =>
          item.name
            .normalize("NFKC")
            .trim()
            .replace(/\s+/g, " ")
            .toLocaleLowerCase() === normalizedName,
      )
    ) {
      setError("A member with this name already exists in the group.");
      return;
    }
    requestConfirmation({
      title: "Register this member?",
      description:
        "Add " +
        (returning?.name ?? memberName.trim()) +
        " with " +
        heads +
        " allocated head(s) to " +
        workspace.name +
        " for " +
        fiscalYearLabel(year) +
        "?",
      confirmLabel: "Add a Member",
      execute: async () => {
        const requestedHeads = Number(heads);
        if (
          !Number.isSafeInteger(requestedHeads) ||
          requestedHeads < 1 ||
          requestedHeads > 10000
        ) {
          throw new Error(
            "Assigned Shares must be a whole number from 1 to 10,000.",
          );
        }
        const configuration = await getFiscalYearConfiguration(
          workspace.id,
          year.id,
        );
        const selectedTier = configuration.tiers.find(
          (item) => item.tier === memberTier,
        );
        if (!selectedTier || selectedTier.settings.enabled === false) {
          throw new Error(
            "The selected membership tier is unavailable for this fiscal year.",
          );
        }
        const fiscalYearLimits = year as FiscalYearRecord & {
          maxHeadsPerMember?: number | null;
          maxTotalHeads?: number | null;
          headRestrictionsEnabled?: boolean;
        };
        const restrictionsEnabled =
          fiscalYearLimits.headRestrictionsEnabled !== false;
        const groupInformation = configuration.groupConfiguration?.information;
        const groupTier = configuration.groupConfiguration?.tiers[memberTier];
        const headLimits = [
          restrictionsEnabled ? fiscalYearLimits.maxHeadsPerMember : null,
          selectedTier.settings.maxHeadsPerMember,
          groupInformation?.maximumHeadsPerMember,
          groupTier?.maxHeadsPerMember,
        ].filter((value): value is number => typeof value === "number");
        const effectiveMemberLimit = headLimits.length
          ? Math.min(...headLimits)
          : null;
        if (
          effectiveMemberLimit !== null &&
          requestedHeads > effectiveMemberLimit
        ) {
          throw new Error(
            "Assigned Shares exceed the selected " +
              fiscalYearLabel(year) +
              " / " +
              String(
                groupTier?.displayName ??
                  selectedTier.settings.displayName ??
                  memberTier,
              ) +
              " limit of " +
              effectiveMemberLimit +
              " per member.",
          );
        }
        const totalHeadLimits = [
          restrictionsEnabled ? fiscalYearLimits.maxTotalHeads : null,
          groupInformation?.totalAvailableHeads,
        ].filter((value): value is number => typeof value === "number");
        const effectiveTotalLimit = totalHeadLimits.length
          ? Math.min(...totalHeadLimits)
          : null;
        const alreadyAllocated = getHeadAllocationCapacity(
          configuration.assignments,
          members,
          configuration.fiscalYear,
          localDateKey(),
        ).allocated;
        if (
          effectiveTotalLimit !== null &&
          alreadyAllocated + requestedHeads > effectiveTotalLimit
        ) {
          throw new Error(
            "Total allocated heads would exceed the group / " +
              fiscalYearLabel(year) +
              " limit of " +
              effectiveTotalLimit +
              ".",
          );
        }
        const activeAssignedMembers = configuration.assignments.filter(
          (item) => item.memberStatus !== "inactive",
        ).length;
        if (
          groupInformation &&
          activeAssignedMembers + 1 > groupInformation.maxMembers
        ) {
          throw new Error(
            "The group has reached its maximum of " +
              groupInformation.maxMembers +
              " members.",
          );
        }
        if (returning) {
          await assignMemberToFiscalYear(workspace.id, year.id, returning.id, memberTier, requestedHeads, { enrollOnly: true });
        } else {
          await createMember(workspace.id, {
            name: memberName,
            heads: requestedHeads,
            fiscalYearId: year.id,
            tier: memberTier,
          });
        }
        setReturningMemberId("");
        setMemberName("");
        setHeads("1");
        setShowMemberModal(false);
        await reload();
        setMessage("Member added to the group.");
      },
    });
  };

  const recordContribution = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (actionLockRef.current || pendingAction || !workspace || !year || !week || !selectedContributionMember) return;
    const amountMinor = parseMinorAmount(amount);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      setError("Please enter a valid PHP amount greater than ₱0.00.");
      return;
    }
    if (!allowPartialPayments && amountMinor < remainingContributionMinor) {
      setError(
        "Partial contributions are disabled for this Sinking Fund Group.",
      );
      return;
    }
    if (amountMinor > remainingContributionMinor) {
      setError(
        "Amount exceeds remaining period due of " +
          money(remainingContributionMinor, workspace.currency) +
          ".",
      );
      return;
    }
    if (financialSubmissionLocksRef.current.contribution) return;
    financialSubmissionLocksRef.current.contribution = true;
    const executeContribution = async () => {
      try {
        await recordWeeklyContribution(workspace.id, year.id, {
          memberId,
          weekStart: week,
          amountMinor,
          paidAt,
        });
        setAmount("");
        setShowContributionModal(false);
        await reload();
        setSummary(
          await getWeeklyContributionSummary(workspace.id, year.id, week),
        );
        setFiscalYearContributionTotals(
          await getFiscalYearContributionTotals(workspace.id, year.id),
        );
        setMessage(
          "Contribution of " +
            money(amountMinor, workspace.currency) +
            " recorded for " +
            selectedContributionMember.name +
            ".",
        );
      } finally {
        financialSubmissionLocksRef.current.contribution = false;
      }
    };
    if (amountMinor >= 10_000_000) {
      requestConfirmation({
        title: "Confirm unusually large contribution",
        description:
          "Record " +
          money(amountMinor, workspace.currency) +
          " from " +
          selectedContributionMember.name +
          " for the collection date " +
          week +
          "?",
        confirmLabel: "Record contribution",
        onCancel: () => {
          financialSubmissionLocksRef.current.contribution = false;
        },
        execute: executeContribution,
      });
    } else {
      void run(executeContribution, "contribution");
    }
  };

  const createLoanRecord = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (actionLockRef.current || pendingAction) return;
    if (!workspace || !year) return;
    if (!Number.isSafeInteger(requestedLoanMinor) || requestedLoanMinor <= 0) {
      setError("Enter a valid principal amount.");
      return;
    }
    if (financialSubmissionLocksRef.current.loan) return;
    financialSubmissionLocksRef.current.loan = true;
    requestConfirmation({
      title: "Create this loan?",
      description:
        "Issue a loan of ₱" +
        (requestedLoanMinor / 100).toFixed(2) +
        " for " +
        (activeMembers.find((item) => item.id === loanMember)?.name ??
          "the selected member") +
        " with a " +
        term +
        "-month term?",
      confirmLabel: "Create loan",
      onCancel: () => {
        financialSubmissionLocksRef.current.loan = false;
      },
      execute: async () => {
        try {
          const created = await createLoan(
            workspace.id,
            year.id,
            loanMember,
            requestedLoanMinor,
            Number(term),
          );
          setShowLoanModal(false);
          setMessage(
            "Loan created. Total Amount to Repay: " +
              money(created.totalDueMinor, workspace.currency),
          );
          await reload();
        } finally {
          financialSubmissionLocksRef.current.loan = false;
        }
      },
    });
  };

  const recordRepayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (actionLockRef.current || pendingAction || !workspace || !year || !selectedRepaymentLoan) return;
    const repayMinor = parseMinorAmount(repayAmount);
    if (!Number.isSafeInteger(repayMinor) || repayMinor <= 0) {
      setError("Repayment must be greater than ₱0.00.");
      return;
    }
    if (repayMinor > selectedRepaymentLoan.remainingMinor) {
      setError(
        "Payment is more than the remaining balance. Amount remaining: " +
          money(selectedRepaymentLoan.remainingMinor, workspace.currency) +
          ".",
      );
      return;
    }
    if (financialSubmissionLocksRef.current.repayment) return;
    financialSubmissionLocksRef.current.repayment = true;
    const executeRepayment = async () => {
      try {
        await recordLoanRepayment(
          workspace.id,
          year.id,
          selectedRepaymentLoan.loan.id,
          repayMinor,
          paidAt,
        );
        setRepayAmount("");
        setRepaymentLoanId("");
        await reload();
        setMessage(
          "Repayment of " +
            money(repayMinor, workspace.currency) +
            " recorded for " +
            selectedRepaymentLoan.memberName +
            ".",
        );
      } finally {
        financialSubmissionLocksRef.current.repayment = false;
      }
    };
    if (repayMinor >= 10_000_000) {
      requestConfirmation({
        title: "Confirm unusually large repayment",
        description:
          "Record " +
          money(repayMinor, workspace.currency) +
          " from " +
          selectedRepaymentLoan.memberName +
          "?",
        confirmLabel: "Record repayment",
        onCancel: () => {
          financialSubmissionLocksRef.current.repayment = false;
        },
        execute: executeRepayment,
      });
    } else {
      void run(executeRepayment, "repayment");
    }
  };

  const openSampleWorkspace = (sample: WorkspaceRecord, startedAt: number) => {
    if (actionLockRef.current || pendingAction || sampleSwitching || groupSwitching) return;
    if (sample.isSample !== true || sample.isArchived) return;
    if (sample.id === workspaceId) {
      navigate("dashboard");
      return;
    }
    pendingSampleDashboardNavigationRef.current = true;
    sampleSwitchStartedAtRef.current = startedAt;
    setSampleSwitching(true);
    localStorage.setItem("sfm-workspace-id", sample.id);
    window.dispatchEvent(
      new CustomEvent("sfm-workspace-change", {
        detail: { workspaceId: sample.id },
      }),
    );
  };

  const createAndOpenSample = async () => {
    if (actionLockRef.current || pendingAction) return;
    setSampleCreating(true);
    try {
      await run(async () => {
        const [sample] = await Promise.all([
          createSampleWorkspace(sampleScenario),
          new Promise<void>((resolve) => window.setTimeout(resolve, 900)),
        ]);
        const groups = await listWorkspaces();
        setWorkspaces(groups);
        setSampleWorkspaces(groups.filter((item) => item.isSample === true));
        localStorage.setItem("sfm-workspace-id", sample.id);
        window.dispatchEvent(
          new CustomEvent("sfm-workspace-change", {
            detail: { workspaceId: sample.id },
          }),
        );
        navigate("dashboard");
        setMessage(
          "A fresh sample group is ready. Your actual groups were not changed.",
        );
      }, "sample-create");
    } finally {
      setSampleCreating(false);
    }
  };

  const resetCurrentSample = async () => {
    if (!workspace || workspace.isSample !== true) return;
    const oldId = workspace.id;
    const replacement = await resetSampleWorkspace(oldId);
    const groups = await listWorkspaces();
    setWorkspaces(groups);
    setSampleWorkspaces(groups.filter((item) => item.isSample === true));
    localStorage.setItem("sfm-workspace-id", replacement.id);
    window.dispatchEvent(
      new CustomEvent("sfm-workspace-change", {
        detail: { workspaceId: replacement.id },
      }),
    );
    navigate("dashboard");
    setMessage(
      "The sample group was reset with fresh example records. Your actual groups were not changed.",
    );
  };

  const clearAllSampleData = async () => {
    await run(async () => {
      const activeWasSample = workspace?.isSample === true;
      const count = await clearSampleWorkspaces();
      const groups = await listWorkspaces();
      const next = activeWasSample
        ? groups.find((item) => !item.isArchived && item.isSample !== true)
        : (groups.find((item) => item.id === workspaceId && !item.isArchived) ??
          groups.find((item) => !item.isArchived && item.isSample !== true));
      setWorkspaces(groups);
      setSampleWorkspaces([]);
      setConfirmClearSamples(false);
      if (activeWasSample || !next) {
        setWorkspaceId(next?.id ?? "");
        setYears([]);
        setMembers([]);
        setSummary(null);
        setLoans([]);
        setTierOverview([]);
        setFiscalYearAssignments([]);
        setFiscalYearContributionTotals({});
        setAudit([]);
        setTreasurySnapshot(null);
        setYearId("");
        if (next) {
          localStorage.setItem("sfm-workspace-id", next.id);
          window.dispatchEvent(
            new CustomEvent("sfm-workspace-change", {
              detail: { workspaceId: next.id },
            }),
          );
          await refresh(next.id);
        } else {
          localStorage.removeItem("sfm-workspace-id");
          window.dispatchEvent(
            new CustomEvent("sfm-workspace-change", {
              detail: { workspaceId: "" },
            }),
          );
        }
        navigate("dashboard");
      }
      setMessage(
        count +
          " sample group(s) cleared. Your actual groups and their records remain untouched.",
      );
    });
  };

  const deleteGroup = async () => {
    if (!workspace || deleteConfirmation !== workspace.name) return;
    if (workspace.isSample === true) {
      setError(
        "Sample groups are managed in Demo Space. Use the Clear Sample Groups option there.",
      );
      setDeleteDialogOpen(false);
      return;
    }
    await run(async () => {
      const deletedName = workspace.name;
      await deleteWorkspacePermanently(workspace.id);
      const groups = await listWorkspaces();
      const next = groups.find((item) => !item.isArchived);
      setWorkspaces(groups);
      setWorkspaceId(next?.id ?? "");
      setYears([]);
      setMembers([]);
      setSummary(null);
      setLoans([]);
      setTierOverview([]);
      setAudit([]);
      setDeleteDialogOpen(false);
      setDeleteConfirmation("");
      setBackupPrepared(false);
      setBackupDownloaded(false);
      navigate("dashboard");
      if (next) {
        localStorage.setItem("sfm-workspace-id", next.id);
        await refresh(next.id);
      } else {
        localStorage.removeItem("sfm-workspace-id");
        setYearId("");
      }
      setMessage(
        "“" + deletedName + "” and its group records were permanently deleted.",
      );
    });
  };

  const openFiscalYearModal = async () => {
    if (!workspace || busy || pendingAction) return;
    const requestId = workspaceSwitchRequestRef.current;
    await run(async () => {
      const previous = [...years].filter(item => item.workspaceId === workspace.id && item.status !== "draft").sort((a,b) => b.startsOn.localeCompare(a.startsOn))[0];
      const [schedule, financialSettings] = await Promise.all([
        previous ? Promise.resolve(resolveCollectionSchedule(previous)) : getWorkspaceDefaultCollectionSchedule(workspace.id),
        getWorkspaceFinancialSettings(workspace.id),
      ]);
      if (requestId !== workspaceSwitchRequestRef.current) return;
      setFyCollectionSchedule(schedule);
      setFyContributionMinor(financialSettings.weeklyContributionPerHeadMinor);
      setShowFiscalYearModal(true);
    }, "fy-prepare");
  };

  const submitFiscalYear = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (actionLockRef.current || pendingAction) return;
    if (!workspace) return;
    try {
      if (listCollectionDates({ startsOn: fiscalYearStartsOn, endsOn: fiscalYearEndsOn }, fyCollectionSchedule).length === 0) throw new Error("Choose a fiscal-year range containing at least one scheduled collection.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Invalid collection schedule."); return; }
    setShowFiscalYearModal(false);
    const fiscalYearName = "FY " + fiscalYearYear;
    requestConfirmation({
      title: "Create Fiscal Year " + fiscalYearName + "?",
      description:
        "Create a fiscal year from " +
        fiscalYearStartsOn +
        " to " +
        fiscalYearEndsOn +
        " with sinking fund distribution on " +
        fiscalYearDistributionOn +
        " for " +
        workspace.name +
        ". Collection schedule: " + collectionScheduleLabel(fyCollectionSchedule) + " at " + money(fyContributionMinor, workspace.currency) + " per head per collection. It will be created as the active fiscal year. " + (memberEnrollment === "empty" ? "The member roster will start empty." : "Eligible existing members will be carried over without financial balances." ) + " Close the current active year first if this group already has one.",
      confirmLabel: "Create Fiscal Year",
      onCancel: () => setShowFiscalYearModal(true),
      execute: async () => {
        const created = await createFiscalYearRecord();
        await refresh(workspace.id, created.id);
        setShowFiscalYearModal(false);
        setMessage(
          "Fiscal year created and activated. You can close it later or delete it when allowed.",
        );
      },
    });
  };

  const createFiscalYearRecord = async () => {
    if (!workspace) throw new Error("Select a group first.");
    const startsOn = fiscalYearStartsOn;
    const endsOn = fiscalYearEndsOn;
    const distributionOn = fiscalYearDistributionOn;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(startsOn) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endsOn) ||
      startsOn > endsOn
    ) {
      throw new Error("Choose a valid fiscal-year date range.");
    }
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(distributionOn) ||
      Number.isNaN(new Date(distributionOn + "T00:00:00.000Z").getTime())
    ) {
      throw new Error("Choose a valid sinking fund distribution date.");
    }
    if (distributionOn < endsOn) {
      throw new Error("The distribution date must be on or after the fiscal-year end date.");
    }
    const fiscalYearName = "FY " + fiscalYearYear;
    if (
      years.some((item) => item.startsOn === startsOn && item.endsOn === endsOn)
    )
      throw new Error(
        "A fiscal year with these dates already exists for this group.",
      );
    if (years.some((item) => fiscalYearLabel(item) === fiscalYearName))
      throw new Error(
        fiscalYearName +
          " already exists in this group. Choose a different FY identifier.",
      );
    const created = await createFiscalYearInDb(workspace.id, {
      name: fiscalYearName,
      startsOn,
      endsOn,
      distributionOn,
      memberEnrollment,
      collectionSchedule: fyCollectionSchedule,
    });
    return created;
  };

  const selectFiscalYear = (id: string) => {
    if (busy || pendingAction || id === yearId) return;
    const selected = years.find(item => item.id === id && item.workspaceId === workspaceId);
    if (!selected) return;
    setShowMemberModal(false);
    setShowContributionModal(false);
    setShowLoanModal(false);
    setRepaymentLoanId("");
    setMemberId("");
    setLoanMember("");
    setReturningMemberId("");
    setLoanEligibility(null);
    loanHistoryRequestRef.current += 1;
    setHistoryLoan(null);
    setLoanHistory([]);
    setLoanHistoryLoading(false);
    setError("");
    setMessage("");
    setYearId(selected.id);
    setSelectedWeek(collectionWeekInYear(today(), selected));
    setPaidAt(paymentDateInYear(today(), selected));
  };

  return (
    <div ref={shellRef} className="sfm-app-shell bg-background/90 text-text-primary antialiased">
      <SplashScreen visible={!initialLoadComplete} />
      <Header
        isSampleWorkspace={isSampleWorkspace}
        workspaces={workspaces}
        workspaceId={workspaceId}
        workspace={workspace}
        selectedYear={year}
        fiscalYears={years.filter(item => item.workspaceId === workspaceId)}
        onSelectFiscalYear={selectFiscalYear}
        fiscalYearSwitchDisabled={busy || Boolean(pendingAction) || groupSwitching}
        workspaceSwitchDisabled={busy || Boolean(pendingAction) || groupSwitching || sampleSwitching}
        activeSection={activeSection}
        tabs={tabs}
        fiscalYearLabel={fiscalYearLabel}
        onNavigate={navigate}
        onOpenNewGroup={() => {
          if (actionLockRef.current || pendingAction) return;
          setError("");
          setMessage("");
          setShowGroupSetup(true);
        }}
        onSelectWorkspace={(nextId) => {
          if (actionLockRef.current || pendingAction || !nextId || nextId === workspaceId) return;
          localStorage.setItem("sfm-workspace-id", nextId);
          window.dispatchEvent(new Event("sfm-workspace-change"));
        }}
      />

      <input
        ref={localBackupInputRef}
        type="file"
        accept=".json,application/json"
        aria-label="Select a PondoTa JSON backup"
        className="hidden"
        disabled={busy || localBackupReading || Boolean(pendingAction)}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void restoreFromLocalFile(file);
        }}
      />

      <main
        className={
          "sfm-app-main mx-auto w-full max-w-360 px-4 py-6 sm:px-6 xl:px-8 " +
          (workspace ? "pb-6 " : "") +
          (activeSection === "dashboard" && isSampleWorkspace
            ? "sfm-dashboard-enter "
            : "") +
          (!workspace &&
          activeSection !== "settings" &&
          activeSection !== "demo-space"
            ? "flex items-center justify-center"
            : "space-y-6")
        }
      >
        {isSampleWorkspace && activeSection !== "demo-space" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning-text">
            <div className="flex items-center gap-2">
              <FlaskConical size={17} className="shrink-0 text-warning-text" />
              <span>
                <strong>SAMPLE GROUP</strong> · Practice data only. Your actual
                group records are not affected.
              </span>
            </div>
            <button
              type="button"
              className="text-xs font-semibold text-warning-text underline underline-offset-2"
              onClick={() => navigate("demo-space")}
            >
              Manage Demo Space
            </button>
          </div>
        )}

        {!initialLoadComplete &&
          activeSection !== "settings" &&
          activeSection !== "demo-space" && (
            <section
              className={
                card +
                " mx-auto flex max-w-3xl items-center justify-center gap-3 px-6 py-14 text-sm text-text-muted"
              }
              role="status"
            >
              <span className="size-5 animate-spin rounded-full border-2 border-border border-t-emerald-600" />
              Loading your groups…
            </section>
          )}

        {initialLoadComplete &&
          !workspace &&
          activeSection !== "settings" &&
          activeSection !== "demo-space" && (
            <section
              className={
                card + " mx-auto max-w-3xl px-6 py-14 text-center sm:px-10"
              }
            >
              <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-primary-soft text-primary">
                <Landmark size={30} />
              </div>
              <p className="mt-5 text-xs font-bold uppercase tracking-[.18em] text-primary">
                Start Managing Your Group Fund
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-text-primary">
                Create your first Sinking Fund Group
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-text-muted">
                Set your group size, contribution rules, loan terms, and member
                tiers. Your group&apos;s financial records are saved in this
                browser.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  className={primary}
                  onClick={() => setShowGroupSetup(true)}
                >
                  <Plus size={16} /> New Sinking Fund Group
                </button>
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm font-semibold text-warning-text transition-colors hover:bg-warning-soft"
                  onClick={() => navigate("demo-space")}
                >
                  <FlaskConical size={16} className="shrink-0 text-warning-text" />
                  Explore Demo Space
                </button>
                <button
                  type="button"
                  className={secondary}
                  disabled={busy || localBackupReading || Boolean(pendingAction)}
                  onClick={() => localBackupInputRef.current?.click()}
                >
                  {localBackupReading
                    ? <RefreshCw size={16} className="animate-spin" />
                    : <FileUp size={16} />}
                  {localBackupReading ? "Reading backup…" : "Restore JSON Backup"}
                </button>
              </div>
              <p className="mx-auto mt-4 max-w-xl text-xs leading-5 text-text-muted">
                Already have a backup? Restore it from this device without
                creating a group or connecting Google Drive. You can review
                the group before confirming.
              </p>
            </section>
          )}

        {activeSection === "demo-space" && (
          <div className="space-y-6 animate-content-enter">
            <PageHeading
              eyebrow="Safe product walkthrough"
              title="Demo Space"
              subtitle="Explore the app using a separate sample group."
            />
            <section className="rounded-2xl border border-warning/25 bg-warning-soft p-5 shadow-sm sm:p-6">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-warning/25 bg-surface text-warning-text">
                  <FlaskConical size={21} />
                </span>
                <div>
                  <p className="text-sm font-bold text-warning-text">
                    Sample data only — not real funds
                  </p>
                  <p className="mt-1 text-sm leading-6 text-text-primary">
                    Demo Space creates a separate sample group in this browser.
                    It stays separate from your actual groups and uses sample
                    records only.
                  </p>
                </div>
              </div>
              <div className="mt-4 max-w-xl space-y-2">
                <label className="block text-sm font-semibold text-text-primary">Sample scenario</label>
                <TailwindDropdown
                  ariaLabel="Sample scenario"
                  value={sampleScenario}
                  disabled={busy}
                  onChange={value => setSampleScenario(value as SampleWorkspaceScenario)}
                  options={SAMPLE_WORKSPACE_SCENARIOS.map(scenario => ({ value: scenario.value, label: scenario.label }))}
                  className="w-full"
                />
                <p className="text-xs leading-5 text-text-muted">
                  {SAMPLE_WORKSPACE_SCENARIOS.find(scenario => scenario.value === sampleScenario)?.description}
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={primary}
                  disabled={busy}
                  onClick={() => void createAndOpenSample()}
                >
                  <BusyLabel busy={busyAction === "sample-create"} label="Creating sample…"><Plus size={16} /> Create &amp; open sample group</BusyLabel>
                </button>
                {isSampleWorkspace && (
                  <button
                    type="button"
                    className={secondary}
                    disabled={busy}
                    onClick={() =>
                      requestConfirmation({
                        title: "Reset this sample group?",
                        description:
                          "The current sample group's records will be replaced with fresh sample records. This affects only this sample group; all real groups and their financial records remain untouched.",
                        confirmLabel: "Reset sample group",
                        execute: resetCurrentSample,
                      })
                    }
                  >
                    <RefreshCw size={15} /> Reset current sample
                  </button>
                )}
              </div>
            </section>
            <section className={card + " overflow-hidden"}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                <div>
                  <h2 className="font-bold text-text-primary">Sample Groups</h2>
                  <p className="mt-1 wrap-break-word text-xs text-text-muted">
                    Open any sample group to use Overview, Contributions, Loans,
                    Distribution, Members, and Audit inside this console.
                  </p>
                </div>
                <span className="rounded-lg border border-warning/30 bg-warning-soft px-2.5 py-1 text-[10px] font-bold tracking-wide text-warning-text">
                  SAMPLE ONLY
                </span>
              </div>
              {sampleLoading ? (
                <p className="px-5 py-10 text-center text-sm text-text-muted">
                  Loading sample groups…
                </p>
              ) : sampleWorkspaces.length ? (
                <div className="divide-y divide-border">
                  {sampleWorkspaces.map((sample) => (
                    <div
                      key={sample.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-text-primary">
                          {sample.name}
                        </p>
                        {sample.description && (
                          <p className="mt-1 text-xs text-text-muted">{sample.description}</p>
                        )}
                        <p className="mt-1 text-xs text-text-muted">
                          PHP · Sample Group · Created{" "}
                          {new Date(sample.createdAt).toLocaleDateString(
                            "en-PH",
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {workspaceId === sample.id ? (
                          <span className="rounded-lg bg-warning-soft px-3 py-2 text-xs font-bold text-warning-text">
                            Currently selected
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={secondary}
                            disabled={busy || sampleSwitching || groupSwitching}
                            onClick={() =>
                              openSampleWorkspace(sample, Date.now())
                            }
                          >
                            Select Group <ArrowDownRight size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-10 text-center">
                  <p className="font-semibold text-text-primary">
                    No sample group yet
                  </p>
                  <p className="mt-1 text-sm text-text-muted">
                    Create a sample group to explore the app with example
                    Philippine sinking fund records.
                  </p>
                </div>
              )}
            </section>
            {sampleWorkspaces.length > 0 && (
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/25 bg-surface p-5">
                <div>
                  <h3 className="font-bold text-text-primary">
                    Clear All Sample Groups
                  </h3>
                  <p className="mt-1 text-sm text-text-muted">
                    Removes only sample groups and their records. Your actual
                    groups and financial records will not be affected.
                  </p>
                </div>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-xl border border-danger/25 bg-surface px-4 py-2.5 text-sm font-semibold text-danger-text hover:bg-danger-soft"
                  disabled={busy}
                  onClick={() => setConfirmClearSamples(true)}
                >
                  <Trash2 size={15} /> Clear Sample Groups
                </button>
              </section>
            )}
          </div>
        )}

        {workspace && (
          <>
            {activeSection !== "settings" &&
              activeSection !== "demo-space" &&
              !hasActiveFiscalYear && (
                <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning-text sm:flex-row sm:items-center sm:justify-between">
                  <p>
                    <strong>Fiscal year required.</strong>{" "}
                    {years.length
                      ? "No fiscal year is active. You can review past records or manage fiscal years in Settings."
                      : "Create your first fiscal year. It will start automatically so you can begin recording group activity."}
                  </p>
                  <button
                    type="button"
                    className={(years.length ? secondary : primary) + " shrink-0"}
                    disabled={busy}
                    aria-busy={busyAction === "fy-prepare"}
                    onClick={() =>
                      years.length
                        ? navigate("settings")
                        : void openFiscalYearModal()
                    }
                  >
                    <BusyLabel busy={busyAction === "fy-prepare"} label="Preparing fiscal year…">{years.length ? "Manage fiscal years" : "Create Fiscal Year"}</BusyLabel>
                  </button>
                </div>
              )}
            {activeSection !== "settings" &&
              activeSection !== "demo-space" &&
              year?.status === "closed" && (
                <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning-text">
                  <strong>Closed fiscal year.</strong> Historical records are read-only. Select the active fiscal year to record contributions, loans or repayments. Outstanding year-end distributions may still be recorded.
                </div>
              )}
            {(showPeriodStatus ||
              (activeSection === "contributions" && waitingForWeek && periodFailed)) && (
              <div role="status" className="rounded-xl border border-border bg-surface p-4 text-text-muted">
                {!week ? (
                  <button
                    type="button"
                    className={secondary}
                    onClick={() => navigate("contributions")}
                  >
                    Select a collection date
                  </button>
                ) : periodFailed ? (
                  <>
                    Could not load the selected records.{" "}
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => {
                        setFailedPeriod(null);
                        setRetry((value) => value + 1);
                      }}
                    >
                      Retry
                    </button>
                  </>
                ) : "Loading selected records…"}
              </div>
            )}
            {activeSection === "dashboard" && !waitingForWeek && (
              <OverviewAndTreasury
                workspace={workspace}
                fiscalYear={year}
                fiscalYearLabel={year ? fiscalYearLabel(year) : ""}
                currentWeekLabel={weekLabel}
                hasCollectionDate={Boolean(week)}
                contributionPerHeadMinor={Math.round((Number(rate) || 0) * 100)}
                contributionFrequencyLabel={collectionScheduleLabel(collectionSchedule)}
                loanInterestRatePercent={Number(interest) || 0}
                loanCalculationLabel="Flat/Simple"
                summary={summary}
                members={yearMembers}
                loans={loans}
                audit={audit}
                availableFundsMinor={
                  treasurySnapshot?.availableFundMinor ?? null
                }
                totalFiscalYearContributionsMinor={
                  treasurySnapshot?.totalContributionsMinor ?? null
                }
                allocatedHeads={headPool.current}
                totalAvailableHeads={headPool.totalAvailable}
                totalMemberCapacity={headPool.memberCapacity}
                busy={busy}
                reportExporting={reportExporting}
                onExportMonthlyReport={() => void run(exportMonthlyReport, "report-csv")}
                onBulkGenerate={() =>
                  requestConfirmation({
                    title: "Generate remaining dues?",
                    description:
                      "Record payments for every eligible member’s remaining balance for the collection date " +
                      week +
                      ". Confirm that these funds were received. Existing payments will be preserved.",
                    confirmLabel: "Generate dues",
                    execute: async () => {
                      const result = await generateWeeklyContributions(
                        workspace.id,
                        yearId,
                        week,
                        paidAt,
                      );
                      await reload();
                      setSummary(
                        await getWeeklyContributionSummary(
                          workspace.id,
                          yearId,
                          week,
                        ),
                      );
                      setMessage(
                        result.membersUpdated + " member payments recorded.",
                      );
                    },
                  })
                }
                onRecordContribution={(selectedMemberId) => {
                  setMemberId(selectedMemberId ?? activeMembers[0]?.id ?? "");
                  setAmount("");
                  setError("");
                  setShowContributionModal(true);
                }}
                onNewLoan={() => {
                  setLoanMember("");
                  setLoanAmount((minimumLoanMinor / 100).toFixed(2));
                  setTerm(String(allowedLoanTerms[0] ?? 1));
                  setShowLoanModal(true);
                }}
                onNavigate={(next) => navigate(next)}
              />
            )}
            {activeSection === "contributions" && (
              <ContributionsLedger
                workspace={workspace}
                fiscalYear={year}
                currentWeekLabel={weekLabel}
                weekStart={week}
                paymentDate={paidAt}
                allowPartialPayments={allowPartialPayments}
                perHeadMinor={
                  summary?.perHeadMinor ?? Math.round((Number(rate) || 0) * 100)
                }
                members={contributionLedgerMembers}
                loading={waitingForWeek}
                loadFailed={periodFailed && waitingForWeek}
                busy={busy}
                onWeekChange={value => setSelectedWeek(value || (year ? collectionWeekInYear(today(), year) : ""))}
                onPaymentDateChange={setPaidAt}
                onBulkGenerate={() =>
                  requestConfirmation({
                    title: "Generate remaining dues?",
                    description:
                      "Record payments for every eligible member’s remaining balance for the collection date " +
                      week +
                      ". Confirm that these funds were received. Existing payments will be preserved.",
                    confirmLabel: "Generate dues",
                    execute: async () => {
                      const result = await generateWeeklyContributions(
                        workspace.id,
                        yearId,
                        week,
                        paidAt,
                      );
                      await reload();
                      setSummary(
                        await getWeeklyContributionSummary(
                          workspace.id,
                          yearId,
                          week,
                        ),
                      );
                      setFiscalYearContributionTotals(
                        await getFiscalYearContributionTotals(
                          workspace.id,
                          yearId,
                        ),
                      );
                      setMessage(
                        result.membersUpdated + " member payments recorded.",
                      );
                    },
                  })
                }
                onOpenPaymentModal={(selectedMemberId, remainingMinor) => {
                  setMemberId(selectedMemberId);
                  setAmount((remainingMinor / 100).toFixed(2));
                  setError("");
                  setShowContributionModal(true);
                }}
              />
            )}

            {activeSection === "loans" && !waitingForYear && (
              <LoansAndRepayments
                currency={workspace.currency}
                members={activeMembers}
                assignments={fiscalYearAssignments.map((assignment) => ({
                  ...assignment,
                  allocatedHeads: assignment.currentHeads,
                }))}
                loans={loans}
                eligibility={loanEligibility}
                eligibilityLoading={loanEligibilityLoading}
                selectedMemberId={loanMember || activeMembers[0]?.id || ""}
                onSelectMember={setLoanMember}
                interestRatePercent={Number(interest) || 0}
                minimumLoanMinor={minimumLoanMinor}
                allowedTerms={allowedLoanTerms}
                fiscalYearActive={year?.status === "active"}
                busy={busy}
                onIssueLoan={(selectedId, principalMinor, selectedTerm) => {
                  setLoanMember(selectedId);
                  setLoanAmount((principalMinor / 100).toFixed(2));
                  setTerm(String(selectedTerm));
                  setShowLoanModal(true);
                }}
                onRecordRepayment={(item) => {
                  setRepaymentLoanId(item.loan.id);
                  setRepayAmount(
                    (
                      Math.min(
                        item.remainingMinor,
                        monthlyLoanDueMinor(item.loan.totalDueMinor, item.loan.termMonths),
                      ) / 100
                    ).toFixed(2),
                  );
                  setPaidAt(today());
                  setError("");
                }}
                onViewHistory={(item) => void openLoanHistory(item)}
              />
            )}

            {activeSection === "members" && !waitingForYear && workspace && (
              <MembersAndTiers
                workspace={workspace}
                fiscalYear={year}
                members={yearMembers}
                assignments={fiscalYearAssignments}
                tiers={tierOverview}
                weeklyContributionPerHeadMinor={Math.round(
                  (Number(rate) || 0) * 100,
                )}
                contributionTotals={fiscalYearContributionTotals}
                headPool={headPool}
                allowHeadChangesDuringActiveFiscalYear={
                  allowHeadChangesDuringActiveFiscalYear
                }
                nextHeadChangeDate={nextHeadChangeDate}
                busy={busy}
                onOpenNewMember={() => {
                  setMemberName("");
                  setReturningMemberId("");
                  setHeads(String(defaultHeadsPerMember));
                  setError("");
                  setShowMemberModal(true);
                }}
                onUpdateHeads={async (
                  selectedMemberId,
                  selectedTier,
                  nextHeads,
                ) => {
                  if (
                    !year ||
                    year.status !== "active" ||
                    !allowHeadChangesDuringActiveFiscalYear ||
                    !nextHeadChangeDate ||
                    shareUpdateLockRef.current
                  )
                    return;
                  shareUpdateLockRef.current = true;
                  const selectedMemberName =
                    members.find((member) => member.id === selectedMemberId)
                      ?.name ?? "Member";
                  try {
                    await run(async () => {
                      const updatedAssignment = await assignMemberToFiscalYear(
                        workspace.id,
                        year.id,
                        selectedMemberId,
                        selectedTier,
                        nextHeads,
                      );
                      const pendingChange = getPendingHeadChange(
                        updatedAssignment,
                        localDateKey(),
                      );
                      await reload();
                      setMessage(
                        pendingChange
                          ? selectedMemberName +
                            "'s shares are scheduled to change to " +
                            nextHeads +
                            " from " +
                            formalDate(pendingChange.effectiveFrom) +
                            "."
                          : selectedMemberName +
                            "'s shares remain at " +
                            nextHeads +
                            "; no share change is pending.",
                      );
                    });
                  } finally {
                    shareUpdateLockRef.current = false;
                  }
                }}
                onToggleStatus={(item) =>
                  requestConfirmation({
                    title:
                      (item.status === "active"
                        ? "Deactivate "
                        : "Reactivate ") +
                      item.name +
                      "?",
                    description:
                      item.status === "active"
                        ? (() => {
                            const memberLoans = loans.filter(
                              (loan) =>
                                loan.loan.memberId === item.id &&
                                loan.remainingMinor > 0,
                            );
                            const outstandingLoanMinor = memberLoans.reduce(
                              (total, loan) => total + loan.remainingMinor,
                              0,
                            );
                            const unpaidContributionMinor = Math.max(
                              0,
                              summary?.members.find(
                                (line) => line.memberId === item.id,
                              )?.remainingMinor ?? 0,
                            );
                            const assignedHeads =
                              fiscalYearAssignments.find(
                                (assignment) => assignment.memberId === item.id,
                              )?.currentHeads ?? 0;
                            return (
                              "This member will no longer be included in active contribution and loan workflows. Current fiscal year: " +
                              memberLoans.length +
                              " outstanding loan(s) totaling " +
                              money(outstandingLoanMinor, workspace.currency) +
                              ", unpaid contributions of " +
                              money(
                                unpaidContributionMinor,
                                workspace.currency,
                              ) +
                              " for the selected collection date, and " +
                              assignedHeads +
                              " assigned active share(s)."
                            );
                          })()
                        : "Restore this member to active group workflows.",
                    confirmLabel:
                      item.status === "active"
                        ? "Deactivate member"
                        : "Reactivate member",
                    execute: async () => {
                      if (!year || year.status !== "active") throw new Error("Select the active fiscal year first.");
                      await updateMember(workspace.id, item.id, {
                        fiscalYearId: year.id,
                        status:
                          item.status === "active" ? "inactive" : "active",
                      });
                      await reload();
                      setMessage(
                        item.name +
                          (item.status === "active"
                            ? " was deactivated."
                            : " was reactivated."),
                      );
                    },
                  })
                }
                onDeleteMember={(item) =>
                  requestConfirmation({
                    title: "Permanently delete " + item.name + "?",
                    description:
                      "Only an inactive member exclusive to the active fiscal year and without contributions or loans can be deleted. Historical memberships and financial records are preserved.",
                    confirmLabel: "Delete member",
                    destructive: true,
                    execute: async () => {
                      if (!year || year.status !== "active") throw new Error("Select the active fiscal year first.");
                      await deleteInactiveMember(workspace.id, item.id, year.id);
                      await reload();
                      setMessage("Inactive member deleted.");
                    },
                  })
                }
              />
            )}

            {activeSection === "distribution" && (
              <SinkingFundDistribution
                key={workspace.id + ":" + (year?.id ?? "none")}
                workspace={workspace}
                fiscalYear={year}
                onMessage={setMessage}
                onRecorded={reload}
                onError={setError}
              />
            )}

            {activeSection === "audit" && !waitingForYear && (
              <div className="space-y-6 animate-content-enter">
                <GroupRulesAndAuditTrail
                  workspace={workspace}
                  audit={audit}
                  reportScope={reportScope}
                  fiscalYears={years}
                  fiscalYear={year}
                  weeklyContributionPerHeadMinor={Math.round(
                    (Number(rate) || 0) * 100,
                  )}
                  monthlyLoanInterestRatePercent={Number(interest) || 0}
                  allowPartialPayments={allowPartialPayments}
                  allowHeadChangesDuringActiveFiscalYear={
                    allowHeadChangesDuringActiveFiscalYear
                  }
                  headPool={headPool}
                  tiers={tierOverview}
                  driveConnected={Boolean(driveAccessToken)}
                  busy={busy || driveConnecting}
                  backupExporting={busyAction === "backup-json"}
                  reportExporting={reportExporting}
                  driveConnecting={driveConnecting}
                  onExportJSON={() => void run(downloadBackup, "backup-json")}
                  onToggleDrive={() => void run(connectDrive, "drive-connect")}
                  onExportCSV={() => void run(exportMonthlyReport, "report-csv")}
                />
              </div>
            )}

            {activeSection === "settings" && (
              <div className="space-y-6 animate-content-enter">
                <PageHeading
                  eyebrow="Group administration"
                  title="Settings"
                  subtitle={
                    "Manage fiscal years and backup copies for " +
                    workspace.name +
                    "."
                  }
                />

                {year && !waitingForYear && (
                  <p className="rounded-xl border border-border bg-surface p-4 text-xs leading-5 text-text-muted">
                    <strong className="text-text-primary">
                      Active-year share changes:{" "}
                    </strong>
                    {allowHeadChangesDuringActiveFiscalYear
                      ? "Allowed from the next scheduled collection date. Earlier dues stay unchanged."
                      : "Locked. Existing allocations cannot increase or decrease during an active fiscal year."}{" "}
                    Initial shares can still be assigned when adding a member.
                    This rule is chosen during group setup.
                  </p>
                )}

                <section className={card + " space-y-4 p-5 sm:p-6"}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-text-primary">
                        Fiscal Year Management
                      </h3>
                      <p className="mt-1 text-xs text-text-muted">
                        Only one fiscal year can be active at a time. Close an
                        active year before deleting it. Closed years can be
                        deleted when they are no longer needed.
                      </p>
                      {hasActiveFiscalYear && (
                        <p className="mt-1.5 text-xs font-medium text-warning-text">
                          Close the active fiscal year before creating the next
                          one.
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      className="inline-flex min-h-10 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                      disabled={busy || hasActiveFiscalYear}
                      onClick={() => void openFiscalYearModal()}
                    >
                      <BusyLabel busy={busyAction === "fy-prepare"} label="Preparing fiscal year…"><Plus size={15} aria-hidden="true" /> Create Fiscal Year</BusyLabel>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {years.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col gap-3 rounded-xl border border-border p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-text-primary">
                              {fiscalYearLabel(item)}
                            </span>
                            <StatusPill value={item.status} />
                            {yearId === item.id && (
                              <span className="text-xs font-semibold text-primary">
                                Viewing
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-text-muted">
                            {formalDate(item.startsOn)} to{" "}
                            {formalDate(item.endsOn)} · Distribution Date:{" "}
                            {item.distributionOn
                              ? formalDate(item.distributionOn)
                              : "Not set"} · {collectionScheduleLabel(resolveCollectionSchedule(item))}
                          </p>
                        </div>
                        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                          {yearId !== item.id && (
                            <button
                              type="button"
                              className={
                                secondary +
                                " w-full min-h-10! px-3! py-1.5! text-xs sm:w-auto"
                              }
                              disabled={busy}
                              onClick={() => selectFiscalYear(item.id)}
                            >
                              View Fiscal Year
                            </button>
                          )}
                          {item.status === "draft" && (
                            <>
                              <button
                                type="button"
                                className="min-h-10 w-full rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:opacity-100 sm:w-auto"
                                disabled={busy}
                                onClick={() =>
                                  requestConfirmation({
                                    title:
                                      "Start Year " +
                                      fiscalYearLabel(item) +
                                      "?",
                                    description:
                                      "Make this the single active fiscal year for " +
                                      workspace.name +
                                      "? Close any active fiscal year before starting this one.",
                                    confirmLabel: "Start Fiscal Year",
                                    execute: async () => {
                                      await activateFiscalYear(
                                        workspace.id,
                                        item.id,
                                      );
                                      await refresh(workspace.id, item.id);
                                      setMessage("Fiscal year started.");
                                    },
                                  })
                                }
                              >
                                Start Year
                              </button>
                              <button
                                type="button"
                                className="min-h-10 w-full rounded-xl border border-danger/25 bg-surface px-3.5 py-1.5 text-xs font-semibold text-danger-text transition hover:bg-danger-soft disabled:opacity-50 sm:w-auto"
                                disabled={busy}
                                onClick={() =>
                                  void requestFiscalYearImpactConfirmation(
                                    item,
                                    "delete",
                                  )
                                }
                              >
                                <BusyLabel busy={busyAction === "fy-impact-" + item.id + "-delete"} label="Checking records…"><Trash2 size={13} className="mr-1 inline" /> Delete</BusyLabel>
                              </button>
                            </>
                          )}
                          {item.status === "active" && (
                            <button
                              type="button"
                              className="min-h-10 w-full rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-1.5 text-xs font-semibold text-danger-text transition hover:bg-danger-soft disabled:opacity-50 sm:w-auto"
                              disabled={busy}
                              onClick={() =>
                                void requestFiscalYearImpactConfirmation(
                                  item,
                                  "close",
                                )
                              }
                            >
                              <BusyLabel busy={busyAction === "fy-impact-" + item.id + "-close"} label="Checking records…">Close Year</BusyLabel>
                            </button>
                          )}
                          {item.status === "closed" && (
                            <button
                              type="button"
                              className="min-h-10 w-full rounded-xl border border-danger/25 bg-surface px-3.5 py-1.5 text-xs font-semibold text-danger-text transition hover:bg-danger-soft disabled:opacity-50 sm:w-auto"
                              disabled={busy}
                              onClick={() =>
                                void requestFiscalYearImpactConfirmation(
                                  item,
                                  "delete",
                                )
                              }
                            >
                              <BusyLabel busy={busyAction === "fy-impact-" + item.id + "-delete"} label="Checking records…"><Trash2 size={13} className="mr-1 inline" /> Delete</BusyLabel>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {!years.length && (
                      <EmptyState
                        title="No Fiscal Years Yet"
                        description="Create a fiscal year to start recording member contributions and loans."
                      />
                    )}
                  </div>
                </section>

                <section className={card + " p-5 sm:p-6"}>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-text-primary">
                        Group Backups &amp; Reports
                      </h3>
                      <p className="mt-1 max-w-2xl text-xs leading-5 text-text-muted">
                        Full-group JSON backups preserve the group&apos;s
                        records for restore. Restore a downloaded backup from
                        this device or use Google Drive. {reportScope}
                      </p>
                    </div>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
                      <button
                        type="button"
                        className={
                          primary +
                          " w-full min-h-11! px-3.5! py-2! text-xs sm:w-auto"
                        }
                        disabled={busy}
                        onClick={() => void run(downloadBackup, "backup-json")}
                      >
                        <BusyLabel busy={busyAction === "backup-json"} label="Preparing backup…"><Download size={15} /> JSON Backup</BusyLabel>
                      </button>
                      <button
                        type="button"
                        className={
                          secondary +
                          " w-full min-h-11! px-3.5! py-2! text-xs sm:w-auto"
                        }
                        disabled={busy || localBackupReading || Boolean(pendingAction)}
                        onClick={() => localBackupInputRef.current?.click()}
                      >
                        {localBackupReading
                          ? <RefreshCw size={15} className="animate-spin" />
                          : <FileUp size={15} />}
                        {localBackupReading ? "Reading backup…" : "Restore JSON Backup"}
                      </button>
                      <button
                        type="button"
                        className={
                          secondary +
                          " w-full min-h-11! px-3.5! py-2! text-xs sm:w-auto"
                        }
                        disabled={busy || reportExporting || !week}
                        onClick={() => void run(exportMonthlyReport, "report-csv")}
                      >
                        {reportExporting ? (
                          <RefreshCw size={15} className="animate-spin" />
                        ) : (
                          <FileText size={15} />
                        )}
                        {reportExporting ? "Generating CSV…" : "Contribution CSV"}
                      </button>
                      <button
                        type="button"
                        className={
                          driveAccessToken
                            ? "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/25 bg-primary-soft px-3.5 py-2 text-xs font-semibold text-primary transition hover:bg-primary-hover-soft sm:w-auto"
                            : secondary + " min-h-10.5! px-3.5! py-2! text-xs"
                        }
                        disabled={
                          busy || driveConnecting || Boolean(driveAccessToken)
                        }
                        onClick={() => void run(connectDrive, "drive-connect")}
                      >
                        <BusyLabel busy={driveConnecting} label="Connecting…"><Cloud size={15} /> {driveAccessToken ? "Drive Connected" : "Google Drive"}</BusyLabel>
                      </button>
                    </div>
                  </div>
                  {driveAccessToken && (
                    <div className="mt-4 rounded-xl border border-primary/25 bg-primary-soft p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-semibold text-primary">
                            Google Drive connected
                          </p>
                          <p className="mt-0.5 text-xs text-primary">
                            Connected as {driveEmail || "Google account"}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={
                              secondary +
                              " w-full min-h-10! px-3! py-1.5! text-xs sm:w-auto"
                            }
                            disabled={busy || driveBackupUploading}
                            onClick={() => void run(backupToDrive, "drive-upload")}
                          >
                            {driveBackupUploading ? (
                              <RefreshCw size={14} className="animate-spin" />
                            ) : (
                              <Cloud size={14} />
                            )}{" "}
                            {driveBackupUploading
                              ? "Uploading backup…"
                              : "Back up now"}
                          </button>
                          <button
                            type="button"
                            className={
                              secondary +
                              " w-full min-h-10! px-3! py-1.5! text-xs sm:w-auto"
                            }
                            disabled={busy || driveBackupsLoading}
                            onClick={() => void refreshDriveBackups()}
                          >
                            <RefreshCw
                              size={14}
                              className={
                                driveBackupsLoading ? "animate-spin" : ""
                              }
                            />{" "}
                            {driveBackupsLoading ? "Loading backups…" : "View Backups"}
                          </button>
                        </div>
                      </div>
                      {driveBackups.length > 0 && (
                        <div className="mt-3 space-y-2 border-t border-primary/25 pt-3">
                          {driveBackups.map((backupFile) => (
                            <button
                              key={backupFile.id}
                              type="button"
                              className={
                                secondary + " w-full justify-start truncate"
                              }
                              disabled={busy || Boolean(driveRestoreLoadingId)}
                              onClick={() => void restoreFromDrive(backupFile)}
                            >
                              {driveRestoreLoadingId === backupFile.id ? (
                                <RefreshCw
                                  size={14}
                                  className="shrink-0 animate-spin"
                                />
                              ) : (
                                <FileUp size={14} />
                              )}{" "}
                              <span className="truncate">
                                {driveRestoreLoadingId === backupFile.id
                                  ? "Downloading backup…"
                                  : "Restore " + backupFile.name}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                <section className="space-y-4 rounded-2xl border border-danger/25 bg-surface p-5 sm:p-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-base font-bold text-danger-text">
                        Archive or Delete Group
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-text-muted">
                        Archiving keeps this group&apos;s financial records in
                        this browser but removes it from your active group list.
                        Permanent deletion requires a backup decision and
                        confirmation of the group name.
                      </p>
                    </div>
                    {!workspace.isSample && (
                      <button
                        type="button"
                        className={
                          secondary +
                          " self-start min-h-10.5! px-4! py-2! text-xs"
                        }
                        disabled={busy}
                        onClick={() =>
                          requestConfirmation({
                            title: "Archive " + workspace.name + "?",
                            description:
                              "Archive this group? Its financial records will be kept, but the group will no longer appear in your active group list.",
                            confirmLabel: "Archive Group",
                            execute: async () => {
                              await archiveWorkspace(workspace.id);
                              const groups = await listWorkspaces();
                              const next =
                                groups.find(
                                  (item) =>
                                    !item.isArchived && item.isSample !== true,
                                ) ?? groups.find((item) => !item.isArchived);
                              setWorkspaces(groups);
                              setWorkspaceId(next?.id ?? "");
                              setYears([]);
                              setMembers([]);
                              setSummary(null);
                              setLoans([]);
                              setTierOverview([]);
                              setFiscalYearAssignments([]);
                              setFiscalYearContributionTotals({});
                              setAudit([]);
                              setTreasurySnapshot(null);
                              setYearId("");
                              if (next) {
                                localStorage.setItem(
                                  "sfm-workspace-id",
                                  next.id,
                                );
                                window.dispatchEvent(
                                  new CustomEvent("sfm-workspace-change", {
                                    detail: { workspaceId: next.id },
                                  }),
                                );
                                await refresh(next.id);
                              } else {
                                localStorage.removeItem("sfm-workspace-id");
                                window.dispatchEvent(
                                  new CustomEvent("sfm-workspace-change", {
                                    detail: { workspaceId: "" },
                                  }),
                                );
                              }
                              navigate("dashboard");
                              setMessage(
                                "“" +
                                  workspace.name +
                                  "” was archived. Its records were preserved.",
                              );
                            },
                          })
                        }
                      >
                        <Landmark size={15} /> Archive Group
                      </button>
                    )}
                  </div>
                  {workspace.isSample ? (
                    <div className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs leading-5 text-warning-text">
                      This is a sample group. Manage archiving and deletion
                      through Demo Space to protect your actual group data.
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-danger/25 bg-danger-soft/60 p-4">
                      <p className="text-xs leading-5 text-danger-text">
                        <strong>Delete Group:</strong> This permanently removes
                        the group and its members, fiscal years, contributions,
                        loans, repayments, and audit history from this browser.
                        You can download a JSON backup in the section above or
                        in the confirmation dialog before proceeding.
                      </p>
                      <button
                        type="button"
                        className="inline-flex min-h-10.5 items-center gap-2 rounded-xl border border-danger/25 bg-surface px-4 py-2 text-xs font-bold text-danger-text transition hover:bg-danger-soft"
                        onClick={() => {
                          setDeleteConfirmation("");
                          setBackupPrepared(false);
                          setBackupDownloaded(false);
                          setDeleteDialogOpen(true);
                        }}
                      >
                        <Trash2 size={15} /> Permanently Delete Group
                      </button>
                    </div>
                  )}
                </section>

                <AppChangelog />
              </div>
            )}
          </>
        )}
      </main>

      {(error || message) && (
        <div
          data-toast="true"
          role={error ? "alert" : "status"}
          className={
            "animate-toast-pop fixed bottom-[max(1rem,env(safe-area-inset-bottom))] [body:has([aria-modal=true])_&]:bottom-[calc(7rem+env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-110 flex max-h-[40dvh] w-[min(26rem,calc(100vw-2rem-env(safe-area-inset-left)-env(safe-area-inset-right)))] items-start gap-3 overflow-y-auto rounded-2xl border py-3 pl-4 pr-2 text-sm font-medium shadow-2xl backdrop-blur " +
            (error
              ? "border-danger/25 bg-surface text-danger-text"
              : "border-primary/25 bg-surface text-primary")
          }
        >
          <span
            className={
              "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg " +
              (error ? "bg-danger-soft" : "bg-primary-soft")
            }
          >
            {error ? (
              <AlertCircle size={18} className="text-danger" />
            ) : (
              <CheckCircle2 size={18} className="text-primary" />
            )}
          </span>
          <p className="min-w-0 flex-1 self-center wrap-anywhere leading-5">
            {error || message}
          </p>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => {
              setError("");
              setMessage("");
            }}
            className="sticky top-0 inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-text-muted transition hover:bg-background hover:text-text-primary"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {pendingAction && (
        <Modal
          title={pendingAction.title}
          subtitle="Please review this action before continuing."
          onClose={cancelPendingAction}
          busy={busy}
          layer="confirmation"
        >
          <div className="space-y-5 p-5">
            <div
              className={
                "rounded-xl border p-4 " +
                (pendingAction.destructive
                  ? "border-danger/25 bg-danger-soft"
                  : "border-border bg-background")
              }
            >
              <p
                className={
                  "text-sm leading-6 " +
                  (pendingAction.destructive
                    ? "text-danger"
                    : "text-text-primary")
                }
              >
                {pendingAction.description}
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={cancelPendingAction}
              >
                Cancel
              </button>
              <button
                type="button"
                className={
                  pendingAction.destructive
                    ? "inline-flex items-center gap-2 rounded-xl bg-danger px-4 py-2.5 text-sm font-semibold text-danger-foreground transition hover:bg-danger disabled:cursor-not-allowed disabled:opacity-100"
                    : primary
                }
                disabled={busy}
                aria-busy={busyAction === "confirmation"}
                onClick={() => void executePendingAction()}
              >
                <BusyLabel busy={busyAction === "confirmation"} label="Processing…">{pendingAction.confirmLabel}</BusyLabel>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showGroupSetup && (
        <div
          className="animate-modal-backdrop fixed inset-0 z-70 flex items-stretch justify-center overflow-hidden overscroll-contain bg-text-muted/60 p-0 backdrop-blur-sm sm:items-center sm:overflow-y-auto sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy)
              setShowGroupSetup(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            aria-label="Create Sinking Fund Group"
            className="animate-modal-panel flex h-dvh max-h-dvh min-h-0 w-full max-w-5xl flex-col overflow-hidden rounded-none sfm-modal-viewport sm:h-auto sm:max-h-[calc(100dvh-3rem)] sm:rounded-2xl"
          >
            <GroupSetupWizard
              busy={busy}
              onClose={() => setShowGroupSetup(false)}
              onCreate={createGroup}
            />
          </div>
        </div>
      )}

      {showMemberModal && workspace && (
        <Modal
          title="Add a Member"
          subtitle={
            (year
              ? fiscalYearLabel(year) + " Assignment"
              : "No current fiscal year") +
            " · " +
            (headPool.totalAvailable === null
              ? "Uncapped"
              : Math.max(0, headPool.totalAvailable - headPool.allocated) +
                " head(s) available")
          }
          onClose={() => { if (!busy) setShowMemberModal(false); }}
          busy={busy}
        >
          <form className="space-y-4 p-5" onSubmit={createMemberRecord}>
            <label className="block text-sm font-semibold text-text-primary">
              Member enrollment
              <TailwindDropdown ariaLabel="Member enrollment" value={returningMemberId || "new"} onChange={(value) => { setReturningMemberId(value === "new" ? "" : value); setMemberName(""); }} options={[{ value: "new", label: "Register a new member" }, ...members.filter((item) => !fiscalYearAssignments.some((assignment) => assignment.memberId === item.id)).map((item) => ({ value: item.id, label: "Returning: " + item.name }))]} className="mt-1.5 w-full" />
              <span className="mt-1 block text-xs font-normal text-text-muted">Returning members keep their identity; this year starts with fresh financial records.</span>
            </label>
            {!returningMemberId && <label className="block text-sm font-semibold text-text-primary">
              Full name
              <input
                className={field}
                autoFocus
                required
                maxLength={120}
                value={memberName}
                onChange={(event) => setMemberName(event.target.value)}
                placeholder="Enter member full name"
              />
            </label>}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-text-primary">
                Member Tier
                <TailwindDropdown
                  ariaLabel="Member Tier"
                  value={memberTier}
                  onChange={(value) =>
                    setMemberTier(value as "bronze" | "silver" | "gold")
                  }
                  options={tierOverview
                    .filter((item) => item.enabled)
                    .map((item) => ({
                      value: item.tier,
                      label: item.displayName,
                    }))}
                  className="mt-1.5 w-full"
                />
              </label>
              <label className="block text-sm font-semibold text-text-primary">
                Initial heads
                <NumberInput
                  className={field}
                  min="1"
                  max={String(
                    Math.max(
                      1,
                      Math.min(
                        tierOverview.find((item) => item.tier === memberTier)
                          ?.maxHeadsPerMember ?? 10000,
                        (headPool.totalAvailable ?? 10000) - headPool.allocated,
                      ),
                    ),
                  )}
                  required
                  value={heads}
                  onChange={setHeads}
                />
              </label>
            </div>
            <div className="rounded-xl border border-border bg-background p-3 text-xs text-text-muted">
              <div className="flex justify-between">
                <span>Default Shares</span>
                <strong>{defaultHeadsPerMember} head(s)</strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Shares Assigned</span>
                <strong>
                  {headPool.current} / {headPool.totalAvailable ?? "Uncapped"}
                </strong>
              </div>
              {headPool.reserved > 0 && (
                <div className="mt-1 flex justify-between">
                  <span>Reserved for scheduled increases</span>
                  <strong>{headPool.reserved} head(s)</strong>
                </div>
              )}
              <p className="mt-2 leading-5">
                Initial shares are allowed even when changes to existing
                allocations are locked.
              </p>
            </div>
            {(!year || year.status !== "active") && (
              <p className="rounded-xl bg-warning-soft p-3 text-xs text-warning">
                Start Year a fiscal year before registering a member and
                assigning a tier.
              </p>
            )}
            {error && (
              <p className="text-xs font-medium text-danger">{error}</p>
            )}
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => setShowMemberModal(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={primary}
                disabled={
                  busy ||
                  year?.status !== "active" ||
                  !tierOverview.some((item) => item.enabled) ||
                  (headPool.totalAvailable !== null &&
                    headPool.totalAvailable - headPool.allocated <= 0)
                }
              >
                Add member
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showContributionModal && workspace && selectedContributionMember && (
        <Modal
          title="Record a Contribution"
          subtitle={
            (year ? fiscalYearLabel(year) : "No fiscal year") +
            " · Collection date " +
            week
          }
          onClose={() => { if (!busy) setShowContributionModal(false); }}
          busy={busy}
        >
          <form className="space-y-4 p-5" onSubmit={recordContribution}>
            <div className="space-y-2 rounded-xl border border-border bg-background p-3.5 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-text-muted">Member</span>
                <strong>{selectedContributionMember.name}</strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-text-muted">Assigned Shares</span>
                <strong>
                  {(selectedContributionLine?.allocatedHeads ?? 0) +
                    " × " +
                    money(contributionPerHeadMinor, workspace.currency)}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-text-muted">Amount Due</span>
                <strong>
                  {money(
                    selectedContributionLine?.dueMinor ?? 0,
                    workspace.currency,
                  )}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-text-muted">Paid This Period</span>
                <strong>
                  {money(
                    selectedContributionLine?.paidMinor ?? 0,
                    workspace.currency,
                  )}
                </strong>
              </div>
              <div className="flex justify-between gap-3 border-t border-border pt-2">
                <span className="text-text-muted">Balance Due</span>
                <strong className="text-danger">
                  {money(remainingContributionMinor, workspace.currency)}
                </strong>
              </div>
            </div>
            <label className="block text-sm font-semibold text-text-primary">
              Payment amount (₱ PHP)
              <NumberInput
                className={field}
                min=".01"
                max={(remainingContributionMinor / 100).toFixed(2)}
                step=".01"
                required
                autoFocus
                value={amount}
                onChange={(value) => {
                  setAmount(value);
                  setError("");
                }}
                placeholder="0.00"
              />
            </label>
            {allowPartialPayments && remainingContributionMinor > 0 && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAmount((remainingContributionMinor / 100).toFixed(2));
                    setError("");
                  }}
                  className="rounded-lg bg-primary-soft px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary-hover-soft"
                >
                  Full remaining (
                  {money(remainingContributionMinor, workspace.currency)})
                </button>
                {remainingContributionMinor >= 10000 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAmount(
                        (
                          Math.round(remainingContributionMinor / 2) / 100
                        ).toFixed(2),
                      );
                      setError("");
                    }}
                    className="rounded-lg bg-background px-2.5 py-1.5 text-xs font-semibold text-text-primary hover:bg-border"
                  >
                    50% partial (
                    {money(
                      Math.round(remainingContributionMinor / 2),
                      workspace.currency,
                    )}
                    )
                  </button>
                )}
              </div>
            )}
            {!allowPartialPayments && (
              <p className="text-xs text-text-muted">
                Partial contributions are disabled. Pay the full remaining
                period due.
              </p>
            )}
            <label className="block text-sm font-semibold text-text-primary">
              Payment Date
              <TailwindDatePicker
                value={paidAt}
                onChange={setPaidAt}
                min={year?.startsOn}
                max={year && year.endsOn < today() ? year.endsOn : today()}
                className={field}
                required
              />
            </label>
            {error && (
              <p className="text-xs font-medium text-danger">{error}</p>
            )}
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => setShowContributionModal(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={primary}
                disabled={
                  busy ||
                  year?.status !== "active" ||
                  remainingContributionMinor <= 0
                }
                aria-busy={busyAction === "contribution"}
              >
                <BusyLabel busy={busyAction === "contribution"} label="Saving payment…">Save payment</BusyLabel>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showLoanModal && workspace && (
        <Modal
          title="Give a Loan"
          subtitle={"Give a Loan for " + workspace.name}
          onClose={() => { if (!busy) setShowLoanModal(false); }}
          busy={busy}
        >
          <form className="space-y-4 p-5" onSubmit={createLoanRecord}>
            <label className="block text-sm font-semibold text-text-primary">
              Borrower
              <TailwindDropdown
                ariaLabel="Borrower"
                value={loanMember}
                onChange={setLoanMember}
                options={activeMembers.map((item) => ({
                  value: item.id,
                  label: item.name,
                }))}
                placeholder="Select borrower"
                className="mt-1.5 w-full"
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-text-primary">
                Loan Amount (₱)
                <NumberInput
                  className={field}
                  min={String(minimumLoanMinor / 100)}
                  step="0.01"
                  required
                  value={loanAmount}
                  onChange={setLoanAmount}
                />
              </label>
              <label className="block text-sm font-semibold text-text-primary">
                Repayment Term
                <TailwindDropdown
                  ariaLabel="Repayment Term"
                  value={term}
                  onChange={setTerm}
                  options={allowedLoanTerms.map((value) => ({
                    value: String(value),
                    label: value + " months",
                  }))}
                  className="mt-1.5 w-full"
                />
              </label>
            </div>
            <div className="rounded-xl border border-border bg-background p-3 text-xs leading-5 text-text-primary">
              {loanEligibilityLoading ? (
                "Checking borrower eligibility…"
              ) : loanEligibility ? (
                <>
                  <p
                    className={
                      loanEligibility.eligible
                        ? "font-semibold text-primary"
                        : "font-semibold text-danger"
                    }
                  >
                    {loanEligibility.eligible
                      ? "Eligible to apply"
                      : loanEligibility.reason}
                  </p>
                  {loanEligibility.eligible &&
                    requestedLoanMinor > loanEligibility.loanLimitMinor && (
                      <p className="mt-1 font-semibold text-danger">
                        The requested amount exceeds this member’s loan limit.
                      </p>
                    )}
                  {loanEligibility.eligible &&
                    requestedLoanMinor > loanEligibility.availableFundMinor && (
                      <p className="mt-1 font-semibold text-danger">
                        The requested amount exceeds the available group fund.
                      </p>
                    )}
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <span>
                      Member contributions:{" "}
                      <strong>
                        {money(
                          loanEligibility.memberContributionMinor,
                          workspace.currency,
                        )}
                      </strong>
                    </span>
                    <span>
                      Loan limit:{" "}
                      <strong>
                        {money(
                          loanEligibility.loanLimitMinor,
                          workspace.currency,
                        )}
                      </strong>
                    </span>
                    <span>
                      Available group fund:{" "}
                      <strong>
                        {money(
                          loanEligibility.availableFundMinor,
                          workspace.currency,
                        )}
                      </strong>
                    </span>
                  </div>
                </>
              ) : (
                "Select a borrower to check their tier eligibility, contribution-based limit, and available group funds."
              )}
            </div>
            {loanQuote && (
              <div className="rounded-xl border border-primary/25 bg-primary-soft p-3 text-xs">
                <p className="font-semibold text-primary">
                  Estimated repayment summary
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-primary">
                  <span>Total interest for term ({interest}% per month)</span>
                  <strong className="text-right">
                    {money(loanQuote.interestMinor, workspace.currency)}
                  </strong>
                  <span>Total Amount to Repay</span>
                  <strong className="text-right">
                    {money(loanQuote.totalDueMinor, workspace.currency)}
                  </strong>
                  <span>Monthly due</span>
                  <strong className="text-right">
                    {money(loanQuote.monthlyDueMinor, workspace.currency)}
                  </strong>
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => setShowLoanModal(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={primary}
                disabled={
                  busy ||
                  year?.status !== "active" ||
                  loanEligibilityLoading ||
                  !loanAmountAllowed
                }
              >
                Create loan
              </button>
            </div>
          </form>
        </Modal>
      )}

      {repaymentLoanId && selectedRepaymentLoan && workspace && (
        <Modal
          title="Record a Loan Payment"
          subtitle={
            selectedRepaymentLoan.memberName +
            " · " +
            selectedRepaymentLoan.loan.id
          }
          onClose={() => { if (!busy) setRepaymentLoanId(""); }}
          busy={busy}
        >
          <form className="space-y-4 p-5" onSubmit={recordRepayment}>
            <div className="space-y-2 rounded-xl border border-border bg-background p-3.5 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-text-muted">Total Amount to Repay</span>
                <strong>
                  {money(
                    selectedRepaymentLoan.loan.totalDueMinor,
                    workspace.currency,
                  )}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-text-muted">Amount Paid</span>
                <strong>
                  {money(selectedRepaymentLoan.paidMinor, workspace.currency)}
                </strong>
              </div>
              <div className="flex justify-between gap-3 border-t border-border pt-2">
                <span className="text-text-muted">Balance Due</span>
                <strong className="text-warning">
                  {money(
                    selectedRepaymentLoan.remainingMinor,
                    workspace.currency,
                  )}
                </strong>
              </div>
            </div>
            <label className="block text-sm font-semibold text-text-primary">
              Repayment amount (₱ PHP)
              <NumberInput
                className={field}
                min=".01"
                max={(selectedRepaymentLoan.remainingMinor / 100).toFixed(2)}
                step=".01"
                required
                autoFocus
                value={repayAmount}
                onChange={(value) => {
                  setRepayAmount(value);
                  setError("");
                }}
                placeholder="0.00"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const installment = Math.min(
                    selectedRepaymentLoan.remainingMinor,
                    monthlyLoanDueMinor(selectedRepaymentLoan.loan.totalDueMinor, selectedRepaymentLoan.loan.termMonths),
                  );
                  setRepayAmount((installment / 100).toFixed(2));
                  setError("");
                }}
                className="rounded-lg bg-background px-2.5 py-1.5 text-xs font-semibold text-text-primary hover:bg-border"
              >
                1 installment (
                {money(
                  Math.min(
                    selectedRepaymentLoan.remainingMinor,
                    monthlyLoanDueMinor(selectedRepaymentLoan.loan.totalDueMinor, selectedRepaymentLoan.loan.termMonths),
                  ),
                  workspace.currency,
                )}
                )
              </button>
              <button
                type="button"
                onClick={() => {
                  setRepayAmount(
                    (selectedRepaymentLoan.remainingMinor / 100).toFixed(2),
                  );
                  setError("");
                }}
                className="rounded-lg bg-primary-soft px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary-hover-soft"
              >
                Full settlement (
                {money(
                  selectedRepaymentLoan.remainingMinor,
                  workspace.currency,
                )}
                )
              </button>
            </div>
            <label className="block text-sm font-semibold text-text-primary">
              Payment Date
              <TailwindDatePicker
                value={paidAt}
                onChange={setPaidAt}
                className={field}
              />
            </label>
            {error && (
              <p className="text-xs font-medium text-danger">{error}</p>
            )}
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => setRepaymentLoanId("")}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={primary}
                disabled={busy || selectedRepaymentLoan.remainingMinor <= 0}
                aria-busy={busyAction === "repayment"}
              >
                <BusyLabel busy={busyAction === "repayment"} label="Recording repayment…">Confirm repayment</BusyLabel>
              </button>
            </div>
          </form>
        </Modal>
      )}

      {historyLoan && workspace && (
        <Modal
          title="Repayment History"
          subtitle={
            historyLoan.memberName +
            " · " +
            historyLoan.loan.termMonths +
            "-month loan"
          }
          onClose={() => {
            loanHistoryRequestRef.current += 1;
            setLoanHistoryLoading(false);
            setHistoryLoan(null);
          }}
        >
          <div className="space-y-4 p-5 [&_.sfm-table_.overscroll-contain]:overscroll-y-auto">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-background p-4 text-sm">
              <div>
                <p className="text-xs text-text-muted">Original Loan Amount</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.loan.principalMinor, workspace.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-muted">Total Amount to Repay</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.loan.totalDueMinor, workspace.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-muted">Total Repaid</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.paidMinor, workspace.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-text-muted">Balance Due</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.remainingMinor, workspace.currency)}
                </p>
              </div>
            </div>
            {loanHistory.length || loanHistoryLoading ? (
              <DataTable
                data={loanHistory}
                loading={loanHistoryLoading}
                loadingMessage="Loading repayment history..."
                emptyMessage="No repayments yet"
                getRowKey={(item) => item.id}
                tableClassName="w-full text-left text-sm"
                thClassName="border-b border-border bg-background px-4 py-3 text-xs font-semibold text-text-muted"
                tdClassName="border-b border-border px-4 py-3"
                columns={[
                  {
                    key: "date",
                    header: "Payment Date",
                    render: (item) => formalDate(item.paidAt),
                  },
                  {
                    key: "reference",
                    header: "Payment Reference",
                    cellClassName: "text-text-muted",
                    render: (item) => item.reference || "—",
                  },
                  {
                    key: "amount",
                    header: "Amount",
                    headerClassName: "text-right",
                    cellClassName: "text-right font-semibold tabular-nums",
                    render: (item) =>
                      money(item.amountMinor, workspace.currency),
                  },
                ]}
              />
            ) : (
              <EmptyState
                title="No repayments yet"
                description="Repayments recorded against this loan will appear here."
              />
            )}
            <div className="flex justify-end border-t border-border pt-3">
              <button
                type="button"
                className={secondary}
                onClick={() => setHistoryLoan(null)}
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showFiscalYearModal && workspace && (
        <Modal
          title="Create Fiscal Year"
          subtitle={"Choose the date range for " + workspace.name}
          onClose={() => { if (!busy) setShowFiscalYearModal(false); }}
          busy={busy}
        >
          <form className="space-y-4 p-5" onSubmit={submitFiscalYear}>
            <label className="block text-sm font-semibold text-text-primary">
              Fiscal Year
              <TailwindDropdown
                ariaLabel="Fiscal year number"
                value={fiscalYearYear}
                onChange={setFiscalYearYear}
                options={Array.from({ length: 21 }, (_, index) => {
                  const fyYear = new Date().getFullYear() + index;
                  return { value: String(fyYear), label: String(fyYear) };
                })}
                placeholder="Select a Fiscal Year"
                className="mt-1.5 w-full"
              />
              <span className="mt-1 block text-[11px] font-normal text-text-muted">
                Choose the FY identifier independently of the date range below.
              </span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-text-primary">
                From
                <TailwindDatePicker
                  value={fiscalYearStartsOn}
                  onChange={(value) => {
                    setFiscalYearStartsOn(value);
                    if (!value) return;
                    const previousEnd = fiscalYearEndsOn;
                    const nextEnd = new Date(value + "T00:00:00.000Z");
                    if (Number.isNaN(nextEnd.getTime())) return;
                    nextEnd.setUTCFullYear(nextEnd.getUTCFullYear() + 1);
                    nextEnd.setUTCDate(nextEnd.getUTCDate() - 1);
                    const nextEndValue = nextEnd.toISOString().slice(0, 10);
                    setFiscalYearEndsOn(nextEndValue);
                    setFiscalYearDistributionOn((current) =>
                      current === nextSundayAfter(previousEnd)
                        ? nextSundayAfter(nextEndValue)
                        : current,
                    );
                  }}
                  className={field}
                  required
                  sundayOnly
                />
                <span className="mt-1 block text-[11px] font-normal text-text-muted">
                  Choose the Sunday that starts the annual fiscal-year cycle. Collection dates follow the schedule below.
                </span>
              </label>
              <label className="block text-sm font-semibold text-text-primary">
                To
                <TailwindDatePicker
                  value={fiscalYearEndsOn}
                  onChange={(value) => {
                    const previousEnd = fiscalYearEndsOn;
                    setFiscalYearEndsOn(value);
                    if (!value) return;
                    setFiscalYearDistributionOn((current) =>
                      current === nextSundayAfter(previousEnd)
                        ? nextSundayAfter(value)
                        : current,
                    );
                  }}
                  min={fiscalYearStartsOn || undefined}
                  className={field}
                  required
                />
              </label>
            </div>
            <label className="block text-sm font-semibold text-text-primary">
              Sinking Fund Distribution Date
              <TailwindDatePicker
                value={fiscalYearDistributionOn}
                onChange={setFiscalYearDistributionOn}
                min={fiscalYearEndsOn || undefined}
                className={field}
                required
              />
              <span className="mt-1 block text-[11px] font-normal text-text-muted">
                Choose the planned distribution date on or after the fiscal-year end date.
                Distribution also requires a closed year and fully settled loans.
              </span>
            </label>
            <fieldset className="space-y-3 rounded-xl border border-border p-4">
              <legend className="px-1 text-sm font-semibold text-text-primary">Collection schedule</legend>
              <TailwindDropdown ariaLabel="Collection frequency" value={fyCollectionSchedule.frequency}
                options={[{value:"daily",label:"Daily"},{value:"weekly",label:"Weekly"},{value:"kinsenas",label:"Kinsenas (15th and 30th)"},{value:"monthly",label:"Monthly"}]}
                onChange={value => setFyCollectionSchedule(validateCollectionSchedule(value === "weekly" ? {frequency:value,collectionDay:0} : value === "monthly" ? {frequency:value,collectionDay:30} : {frequency:value}))}
                className="w-full" />
              {(fyCollectionSchedule.frequency === "weekly" || fyCollectionSchedule.frequency === "monthly") && (
                <TailwindDropdown ariaLabel="Collection day" value={String(fyCollectionSchedule.collectionDay)}
                  options={fyCollectionSchedule.frequency === "weekly" ? ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((label,i)=>({label,value:String(i)})) : Array.from({length:31},(_,i)=>({label:String(i+1),value:String(i+1)}))}
                  onChange={value => setFyCollectionSchedule(validateCollectionSchedule({frequency:fyCollectionSchedule.frequency,collectionDay:Number(value)}))}
                  className="w-full" />
              )}
              <p className="text-xs text-text-muted"><strong className="text-text-primary">{money(fyContributionMinor, workspace.currency)} per head per collection.</strong> The amount is not automatically converted when the frequency changes. Schedule locked after activation. {fyCollectionSchedule.frequency === "kinsenas" ? "February uses its last day instead of the 30th." : fyCollectionSchedule.frequency === "monthly" ? "Shorter months use their last day." : ""}</p>
            </fieldset>
            <fieldset className="space-y-3 rounded-xl border border-border p-4">
              <legend className="px-1 text-sm font-semibold text-text-primary">Member enrollment</legend>
              {([
                ["carry-over", "Carry over existing members", "Create new year assignments without copying contributions, loans or payouts."],
                ["empty", "Start with an empty member list", "No previous members will be automatically enrolled."],
              ] as const).map(([value, label, description]) => (
                <label key={value} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-3">
                  <input type="radio" name="memberEnrollment" value={value} checked={memberEnrollment === value}
                    onChange={() => setMemberEnrollment(value)} className="mt-1 accent-primary" />
                  <span className="min-w-0"><span className="block text-sm font-semibold text-text-primary">{label}</span>
                    <span className="mt-1 block text-xs leading-5 text-text-muted">{description}</span></span>
                </label>
              ))}
            </fieldset>
            <div className="rounded-xl border border-border bg-background p-4">
              <p className="text-sm font-semibold text-text-primary">
                Fiscal year: FY {fiscalYearYear}
              </p>
              <p className="mt-1 text-xs text-text-muted">
                Choose a Sunday start date. The end date is suggested as one
                calendar year later, minus one day, and can still be adjusted if
                needed.
              </p>
              <p className="mt-2 text-xs font-medium text-text-muted">
                {fiscalYearStartsOn
                  ? new Date(
                      fiscalYearStartsOn + "T12:00:00",
                    ).toLocaleDateString("en-PH", {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "Start date"}{" "}
                – {fiscalYearEndsOn ? formalDate(fiscalYearEndsOn) : "End date"}
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => setShowFiscalYearModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={primary} disabled={busy}>
                Create Fiscal Year
              </button>
            </div>
          </form>
        </Modal>
      )}

      {confirmClearSamples && (
        <Modal
          title={"Clear " + sampleWorkspaces.length + " sample group(s)?"}
          subtitle="This action cannot be undone."
          onClose={() => !busy && setConfirmClearSamples(false)}
        >
          <div className="space-y-4 p-5">
            <p className="text-sm leading-6 text-text-muted">
              Only sample groups and their records will be deleted. Your actual
              groups, contributions, loans, repayments, and audit history will
              remain untouched.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={secondary}
                disabled={busy}
                onClick={() => setConfirmClearSamples(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl bg-danger px-4 py-2.5 text-sm font-semibold text-danger-foreground hover:bg-danger disabled:opacity-50"
                disabled={busy}
                onClick={() => void clearAllSampleData()}
              >
                <BusyLabel busy={busy} label="Clearing samples…"><Trash2 size={15} /> Clear Sample Groups</BusyLabel>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {deleteDialogOpen && workspace && (
        <Modal
          title={"Delete “" + workspace.name + "”?"}
          subtitle="This permanently deletes the group and all its records from this browser."
          onClose={() => !busy && setDeleteDialogOpen(false)}
        >
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:p-5">
              <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft p-3.5 sm:p-4">
                <AlertCircle
                  size={18}
                  aria-hidden="true"
                  className="mt-0.5 shrink-0 text-warning"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-warning">
                    Download a backup before deleting
                  </p>
                  <p className="mt-1 text-xs leading-5 text-warning">
                    The JSON backup contains this group&apos;s members, fiscal
                    years, contributions, loans, repayments, settings, and audit
                    history.
                  </p>
                </div>
              </div>

              {backupPrepared && (
                <>
                  <label className="block text-sm font-semibold text-text-primary">
                    Type{" "}
                    <span className="rounded bg-background px-1.5 py-0.5 font-mono text-xs text-text-primary">
                      {workspace.name}
                    </span>{" "}
                    to confirm
                    <input
                      className={field}
                      autoFocus
                      value={deleteConfirmation}
                      onChange={(event) =>
                        setDeleteConfirmation(event.target.value)
                      }
                      placeholder="Enter the group name exactly"
                    />
                  </label>
                  <p className="text-xs leading-5 text-text-muted">
                    {backupDownloaded
                      ? "Backup downloaded. "
                      : "You chose to continue without a backup. "}
                    This action cannot be undone.
                  </p>
                </>
              )}
            </div>

            {!backupPrepared ? (
              <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-surface px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <button
                  type="button"
                  className={
                    secondary + " w-full whitespace-nowrap sm:w-auto sm:px-3.5"
                  }
                  onClick={() => setDeleteDialogOpen(false)}
                >
                  Cancel
                </button>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    className={
                      secondary +
                      " w-full whitespace-nowrap sm:w-auto sm:px-3.5"
                    }
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await downloadBackup();
                        setBackupDownloaded(true);
                        setBackupPrepared(true);
                      })
                    }
                  >
                    <BusyLabel busy={busy} label="Preparing backup…"><Download size={15} className="shrink-0" /><span>Download backup</span></BusyLabel>
                  </button>
                  <button
                    type="button"
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-danger px-4 py-2.5 text-sm font-semibold text-danger-foreground shadow-sm transition hover:bg-danger disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-3.5"
                    disabled={busy}
                    onClick={() => {
                      setBackupDownloaded(false);
                      setBackupPrepared(true);
                    }}
                  >
                    Continue without backup
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border bg-surface px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <button
                  type="button"
                  className={
                    secondary + " w-full whitespace-nowrap sm:w-auto sm:px-3.5"
                  }
                  onClick={() => {
                    setDeleteDialogOpen(false);
                    setDeleteConfirmation("");
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-danger px-4 py-2.5 text-sm font-semibold text-danger-foreground shadow-sm transition hover:bg-danger disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto sm:px-4"
                  disabled={busy || deleteConfirmation !== workspace.name}
                  onClick={() => void deleteGroup()}
                >
                  <BusyLabel busy={busy} label="Deleting group…"><Trash2 size={15} className="shrink-0" /><span>Permanently delete</span></BusyLabel>
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}

      {sampleCreating && (
        <div
          className="fixed inset-0 z-110 flex items-center justify-center bg-text-muted/45 p-4 backdrop-blur-sm"
          role="status"
          aria-live="polite"
        >
          <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-7 text-center shadow-2xl">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-warning-soft">
              <span className="size-6 animate-spin rounded-full border-[3px] border-warning border-r-transparent" />
            </div>
            <h2 className="mt-4 text-base font-bold text-text-primary">
              Setting up your demo group
            </h2>
            <p className="mt-2 text-sm leading-6 text-text-muted">
              Preparing the sample fiscal year, members, contributions, and loan
              records. This will only take a moment.
            </p>
          </div>
        </div>
      )}

      {groupSwitching && (
        <div
          className="fixed inset-0 z-109 flex items-center justify-center bg-text-muted/20 p-4 backdrop-blur-[2px]"
          role="status"
          aria-live="polite"
          aria-label="Switching groups"
        >
          <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-7 text-center shadow-2xl shadow-black/20">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary-soft">
              <span className="size-6 animate-spin rounded-full border-[3px] border-primary border-r-transparent" />
            </div>
            <h2 className="mt-4 text-base font-bold text-text-primary">
              Switching groups
            </h2>
            <p className="mt-2 text-sm leading-6 text-text-muted">
              Loading the selected group&apos;s fiscal year, members,
              contributions, loans, and reports.
            </p>
          </div>
        </div>
      )}

      {sampleSwitching && (
        <div
          className="fixed inset-0 z-110 flex items-center justify-center bg-text-muted/15 p-4 backdrop-blur-[2px]"
          role="status"
          aria-live="polite"
        >
          <div className="w-full max-w-sm rounded-2xl border border-warning/30 bg-surface p-7 text-center shadow-2xl shadow-black/20">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-warning-soft">
              <span className="size-6 animate-spin rounded-full border-[3px] border-warning border-r-transparent" />
            </div>
            <h2 className="mt-4 text-base font-bold text-text-primary">
              Opening your demo group
            </h2>
            <p className="mt-2 text-sm leading-6 text-text-muted">
              Loading the group&apos;s fiscal year, members, and financial
              records. This will only take a moment.
            </p>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
  layer = "normal",
  busy = false,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  layer?: "normal" | "confirmation";
  busy?: boolean;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented ||
          busy || !panel.current || panel.current.closest("[inert]")) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  return (
    <div
      className={
        "animate-modal-backdrop fixed inset-0 " +
        (layer === "confirmation" ? "z-100" : "z-80") +
        " flex items-center justify-center overflow-y-auto overscroll-contain bg-text-muted/55 p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-6"
      }
      onMouseDown={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-busy={busy}
        ref={panel}
        tabIndex={-1}
        data-confirmation={layer === "confirmation" || undefined}
        aria-label={title}
        className="sfm-modal-panel animate-modal-panel my-auto flex max-h-[calc(100dvh-1rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full max-w-xl min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl sm:max-h-[calc(100dvh-3rem)] [&>form]:flex [&>form]:min-h-0 [&>form]:flex-1 [&>form]:flex-col [&>form]:overflow-y-auto [&>form]:overscroll-contain [&>div]:min-h-0 [&>div]:flex-1 [&>div]:overflow-y-auto [&>div]:overscroll-contain [&>form>div:last-child]:flex-wrap [&>form>div:last-child>button]:min-h-11 [&>div>div:last-child]:flex-wrap [&>div>div:last-child>button]:min-h-11"
      >
        <header className="flex min-w-0 shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-4 sm:gap-4 sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 className="min-w-0 wrap-break-word text-lg font-bold tracking-tight text-text-primary">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1 wrap-break-word text-xs text-text-muted">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            disabled={busy}
            onClick={onClose}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg p-2 text-text-muted transition hover:bg-background hover:text-text-primary"
          >
            <X size={18} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function PageHeading({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[.16em] text-primary">
          {eyebrow}
        </p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-text-primary">
          {title}
        </h2>
        <p className="mt-1 text-sm text-text-muted">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

function StatusPill({ value }: { value: string }) {
  const normalized = value.toLowerCase();
  const style =
    normalized === "active" || normalized === "paid"
      ? "bg-primary-soft text-primary ring-primary/15"
      : normalized === "partial" || normalized === "draft"
        ? "bg-warning-soft text-warning-text ring-warning/15"
        : normalized === "closed" ||
            normalized === "inactive" ||
            normalized === "unpaid"
          ? "bg-background text-text-muted ring-text-primary/10"
          : "bg-primary-soft text-primary ring-primary/15";
  return (
    <span
      className={
        "inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ring-1 ring-inset " +
        style
      }
    >
      {normalized.replaceAll("_", " ")}
    </span>
  );
}

function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="px-5 py-12 text-center">
      <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-background text-text-muted">
        <FileText size={19} />
      </div>
      <p className="mt-3 text-sm font-semibold text-text-primary">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-text-muted">
        {description}
      </p>
    </div>
  );
}
