"use client";
import Image from "next/image";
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
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  Cloud,
  Download,
  FileText,
  FileUp,
  RefreshCw,
  HandCoins,
  Landmark,
  MoreHorizontal,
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
import OverviewAndTreasury from "@/components/tabs/OverviewAndTreasury";
import ContributionsLedger from "@/components/tabs/ContributionsLedger";
import LoansAndRepayments from "@/components/tabs/LoansAndRepayments";
import GroupRulesAndAuditTrail from "@/components/tabs/GroupRulesAndAuditTrail";
import SinkingFundDistribution from "@/components/workspaces/SinkingFundDistribution";
import MembersAndTiers from "@/components/tabs/MembersAndTiers";
import type { GroupConfiguration } from "@/lib/db/group-configuration";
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
  getTreasurySnapshot,
  type LoanPortfolioItem,
} from "@/lib/db/loans";
import { getAuditHistory } from "@/lib/db/audit";
import { getWorkspaceFinancialSettings } from "@/lib/db/workspace-settings";
import {
  createSampleWorkspace,
  listSampleWorkspaces,
  clearSampleWorkspaces,
} from "@/lib/db/sample-workspace";
import type {
  WorkspaceRecord,
  FiscalYearRecord,
  MemberRecord,
  AuditLogRecord,
} from "@/lib/db/indexed-db";
import { LoanRow, PendingAction, Section, TierOverviewItem } from "@/lib/types";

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
    label: "Activity History",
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
const SAMPLE_GROUP_LIST_EFFECT_KEY = "sample-group-list";
const localCalendarDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
};
const today = () => localCalendarDate();
const sunday = () => {
  const date = new Date();
  date.setDate(date.getDate() - date.getDay());
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
};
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
const collectionWeekHeading = (value: string, weekNumber: number) => {
  const start = new Date(value + "T12:00:00");
  if (!value || Number.isNaN(start.getTime())) return "Collection week";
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
  "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10";
const primary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const card = "rounded-2xl border border-slate-200 bg-white shadow-sm";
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
  const [summary, setSummary] = useState<Awaited<
    ReturnType<typeof getWeeklyContributionSummary>
  > | null>(null);
  const [loans, setLoans] = useState<LoanRow[]>([]);
  const [tierOverview, setTierOverview] = useState<TierOverviewItem[]>([]);
  const [fiscalYearAssignments, setFiscalYearAssignments] = useState<
    Array<{
      memberId: string;
      tier: "bronze" | "silver" | "gold";
      allocatedHeads: number;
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
    totalAvailable: number | null;
    memberCapacity: number | null;
  }>({ allocated: 0, totalAvailable: null, memberCapacity: null });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(() => setMessage(""), 4200);
    return () => window.clearTimeout(timeout);
  }, [message]);
  const [busy, setBusy] = useState(false);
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
  const [showMobileMore, setShowMobileMore] = useState(false);
  useEffect(() => {
    if (!showMobileMore) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (mobileMoreMenuRef.current?.contains(target)) return;
      if (mobileMoreTriggerRef.current?.contains(target)) return;
      setShowMobileMore(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [showMobileMore]);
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
  const [reportExporting, setReportExporting] = useState(false);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [showContributionModal, setShowContributionModal] = useState(false);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [showFiscalYearModal, setShowFiscalYearModal] = useState(false);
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
  const [heads, setHeads] = useState("1");
  const [memberTier, setMemberTier] = useState<"bronze" | "silver" | "gold">(
    "bronze",
  );
  const [allowPartialPayments, setAllowPartialPayments] = useState(true);
  const [contributionPerHeadMinor, setContributionPerHeadMinor] = useState(0);
  const [defaultHeadsPerMember, setDefaultHeadsPerMember] = useState(1);
  const [selectedWeek, setSelectedWeek] = useState(sunday());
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
  const mobileMoreMenuRef = useRef<HTMLDivElement>(null);
  const mobileMoreTriggerRef = useRef<HTMLButtonElement>(null);
  const workspaceSwitchRequestRef = useRef(0);
  const pendingSampleDashboardNavigationRef = useRef(false);
  const sampleSwitchStartedAtRef = useRef(0);
  const navigationMeasureRef = useRef<HTMLDivElement>(null);
  const [visibleNavigationCount, setVisibleNavigationCount] = useState(
    tabs.length,
  );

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

  const year = years.find((item) => item.id === yearId);
  const week = selectedWeek;
  const hasActiveFiscalYear = years.some((item) => item.status === "active");
  const financialPolicyLocked = years.some((item) => item.status !== "draft");
  const activeMembers = useMemo(
    () => members.filter((member) => member.status === "active"),
    [members],
  );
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
    requestedLoanMinor <= loanEligibility.loanLimitMinor &&
    requestedLoanMinor <= loanEligibility.availableFundMinor,
  );
  const activeLoans = loans.filter((item) => item.loan.status === "active");
  const outstandingLoanMinor = activeLoans.reduce(
    (total, item) => total + item.remainingMinor,
    0,
  );
  const collectionProgress =
    summary && summary.totalDueMinor > 0
      ? Math.min(
          100,
          Math.round((summary.totalPaidMinor / summary.totalDueMinor) * 100),
        )
      : 0;

  const run = useCallback(async (operation: () => Promise<void>) => {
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
    if (!pendingAction || busy || pendingActionLockRef.current) return;
    pendingActionLockRef.current = true;
    const action = pendingAction;
    try {
      const succeeded = await run(action.execute);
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
    if (!workspace) return;
    try {
      const [contributionHistory, portfolio, configuration] = await Promise.all(
        [
          getContributionHistory(workspace.id, {
            fiscalYearId: item.id,
            limit: 1,
          }),
          getLoanPortfolio(workspace.id, item.id),
          getFiscalYearConfiguration(workspace.id, item.id),
        ],
      );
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
        " member share assignment(s).";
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
            "Close this fiscal year? New contributions and loans will stop, but all past financial records will be kept. " +
            impact,
          confirmLabel: "Close Fiscal Year",
          execute: async () => {
            await closeFiscalYear(workspace.id, item.id);
            await refresh(workspace.id);
            setMessage("Fiscal year closed. All financial records were kept.");
          },
        });
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load the fiscal-year impact summary.",
      );
    }
  };

  const refresh = useCallback(async (id: string, preferred?: string) => {
    const [fiscalYears, groupMembers] = await Promise.all([
      listFiscalYears(id),
      listMembers(id),
    ]);
    setYears(fiscalYears);
    setMembers(groupMembers);
    setYearId(preferredFiscalYear(fiscalYears, preferred)?.id ?? "");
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
    if (!showGroupSetup) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) setShowGroupSetup(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showGroupSetup, busy]);
  useEffect(() => {
    const syncPath = () =>
      setActiveSection(pathToSection(window.location.pathname));
    window.addEventListener("popstate", syncPath);
    return () => window.removeEventListener("popstate", syncPath);
  }, []);

  useEffect(() => {
    if (!initialLoadComplete || activeSection !== "settings" || workspace)
      return;

    setActiveSection("dashboard");
    window.history.replaceState({}, "", "/dashboard");
    setShowGroupSetup(true);
  }, [initialLoadComplete, activeSection, workspace]);
  const navigate = (next: Section) => {
    setShowMobileMore(false);
    setActiveSection(next);
    const target =
      next === "settings"
        ? "/settings"
        : next === "demo-space"
          ? "/demo-space"
          : (tabs.find((item) => item.id === next)?.path ?? "/dashboard");
    if (window.location.pathname !== target)
      window.history.pushState({}, "", target);
  };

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
        setYearId(preferredFiscalYear(fiscalYears)?.id ?? "");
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

      // Creating/selecting the first group is initial setup, not a group switch.
      if (workspaceId) setGroupSwitching(true);
      setError("");
      setMessage("");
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
        setYearId(preferredFiscalYear(fiscalYears)?.id ?? "");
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
    setSampleLoading(true);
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
  }, [activeSection, SAMPLE_GROUP_LIST_EFFECT_KEY]);

  useEffect(() => {
    const selectedFiscalYear = years.find(
      (item) => item.id === yearId && item.workspaceId === workspaceId,
    );
    if (!workspaceId || !yearId || !selectedFiscalYear) {
      setCollectionWeekNumber(1);
      return;
    }
    let cancelled = false;
    void getCollectionWeekNumber(workspaceId, yearId, week)
      .then((number) => {
        if (!cancelled) setCollectionWeekNumber(number);
      })
      .catch(() => {
        if (!cancelled) setCollectionWeekNumber(1);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, yearId, week, years]);

  useEffect(() => {
    const selectedFiscalYear = years.find(
      (item) => item.id === yearId && item.workspaceId === workspaceId,
    );
    if (!workspaceId || !yearId || !selectedFiscalYear) {
      setGroupSwitching(false);
      setTreasurySnapshot(null);
      setFiscalYearAssignments([]);
      setFiscalYearContributionTotals({});
      setHeadPool({ allocated: 0, totalAvailable: null, memberCapacity: null });
      return;
    }
    let cancelled = false;
    void Promise.all([
      getWeeklyContributionSummary(workspaceId, yearId, week),
      getFiscalYearContributionTotals(workspaceId, yearId),
      getTreasurySnapshot(workspaceId, yearId),
      getLoanPortfolio(workspaceId, yearId),
      getAuditHistory(workspaceId, { fiscalYearId: yearId, limit: 50 }),
      getWorkspaceFinancialSettings(workspaceId),
      getFiscalYearConfiguration(workspaceId, yearId),
    ])
      .then(
        ([
          collectionSummary,
          memberContributionTotals,
          treasury,
          portfolio,
          history,
          settings,
          fyConfiguration,
        ]) => {
          if (cancelled) return;
          setSummary(collectionSummary);
          setFiscalYearContributionTotals(memberContributionTotals);
          setFiscalYearAssignments(
            fyConfiguration.assignments.map((assignment) => ({
              memberId: assignment.memberId,
              tier: assignment.tier,
              allocatedHeads: assignment.allocatedHeads,
            })),
          );
          setTreasurySnapshot(treasury);
          setLoans(portfolio);
          const groupInformation =
            fyConfiguration.groupConfiguration?.information;
          const configuredHeadLimits = [
            groupInformation?.totalAvailableHeads,
            fyConfiguration.fiscalYear.headRestrictionsEnabled
              ? (fyConfiguration.fiscalYear.maxTotalHeads ?? null)
              : null,
          ].filter((value): value is number => typeof value === "number");
          setHeadPool({
            allocated: fyConfiguration.assignments
              .filter((item) => item.memberStatus !== "inactive")
              .reduce((total, item) => total + item.allocatedHeads, 0),
            totalAvailable: configuredHeadLimits.length
              ? Math.min(...configuredHeadLimits)
              : null,
            memberCapacity: groupInformation?.maxMembers ?? null,
          });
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
          setAllowPartialPayments(
            fyConfiguration.groupConfiguration?.contributions
              .allowPartialPayments ?? true,
          );
          setContributionPerHeadMinor(
            fyConfiguration.groupConfiguration?.contributions
              .amountPerHeadMinor ?? settings.weeklyContributionPerHeadMinor,
          );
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
              return {
                tier,
                displayName:
                  groupTier?.displayName ??
                  (typeof configTier?.settings.displayName === "string"
                    ? configTier.settings.displayName
                    : displayName),
                enabled:
                  typeof configTier?.settings.enabled === "boolean"
                    ? configTier.settings.enabled
                    : (groupTier?.enabled ?? true),
                loanEligible:
                  typeof configTier?.settings.loanEligible === "boolean"
                    ? configTier.settings.loanEligible
                    : (groupTier?.loanEligible ?? true),
                maxHeadsPerMember:
                  typeof configTier?.settings.maxHeadsPerMember === "number"
                    ? configTier.settings.maxHeadsPerMember
                    : (groupTier?.maxHeadsPerMember ?? null),
                memberCount: assignedCount,
                loanLimitMode: String(
                  configTier?.settings.loanLimitMode ??
                    groupTier?.loanLimitMode ??
                    "member_contribution",
                ),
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
  }, [workspaceId, yearId, week, members, years]);

  useEffect(() => {
    if (activeSection === "loans" && !loanMember && activeMembers[0]) {
      setLoanMember(activeMembers[0].id);
    }
  }, [activeSection, loanMember, activeMembers]);

  useEffect(() => {
    if (
      (activeSection !== "loans" && !showLoanModal) ||
      !workspaceId ||
      !yearId ||
      !loanMember
    ) {
      setLoanEligibility(null);
      setLoanEligibilityLoading(false);
      return;
    }
    let cancelled = false;
    setLoanEligibilityLoading(true);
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
  }, [activeSection, showLoanModal, workspaceId, yearId, loanMember]);

  const openLoanHistory = async (item: LoanRow) => {
    if (!workspace || !year) return;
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
    if (!workspace || !year) return;
    setReportExporting(true);
    try {
      const currentPeriod = await getWeeklyContributionSummary(
        workspace.id,
        year.id,
        week,
      );
      const history: Awaited<
        ReturnType<typeof getContributionHistory>
      >["items"] = [];
      let offset = 0;
      let hasMore = true;
      while (hasMore) {
        const page = await getContributionHistory(workspace.id, {
          fiscalYearId: year.id,
          limit: 200,
          offset,
        });
        history.push(...page.items);
        offset += page.items.length;
        hasMore = page.hasMore;
      }
      const fiscalYearTotals = new Map<string, number>();
      for (const record of history) {
        fiscalYearTotals.set(
          record.memberId,
          (fiscalYearTotals.get(record.memberId) ?? 0) + record.amountMinor,
        );
      }
      const escapeCsv = (value: string | number) =>
        '"' + String(value).replace(/"/g, '""') + '"';
      const headers = [
        "Member Name",
        "Tier",
        "Allocated Heads",
        "Period Due (PHP)",
        "Period Paid (PHP)",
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
          escapeCsv(line.memberName),
          escapeCsv(tierLabel),
          String(line.allocatedHeads),
          (line.dueMinor / 100).toFixed(2),
          (line.paidMinor / 100).toFixed(2),
          ((fiscalYearTotals.get(line.memberId) ?? 0) / 100).toFixed(2),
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
        "-monthly-report-" +
        localCalendarDate().slice(0, 7) +
        ".csv";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Monthly report downloaded.");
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
  const confirmBackupRestore = (value: unknown, source: string) => {
    const snapshot = validateWorkspaceBackup(value);
    const existingGroup = workspaces.find(
      (item) => item.id === snapshot.workspace.id,
    );
    requestConfirmation({
      title: existingGroup
        ? "Replace this group's data?"
        : "Restore this Sinking Fund Group?",
      description: existingGroup
        ? "The backup from " +
          source +
          " will replace all current records for “" +
          snapshot.workspace.name +
          "” in this browser. This includes members, fiscal years, contributions, loans, repayments, settings, and audit history. Other groups will not be changed. This cannot be undone."
        : "Restore “" +
          snapshot.workspace.name +
          "” from " +
          source +
          "? The group and all records in this backup will be added to this browser. No existing group records will be merged or overwritten.",
      confirmLabel: existingGroup ? "Replace group data" : "Restore group",
      destructive: Boolean(existingGroup),
      execute: async () => {
        const restored = await restoreWorkspaceBackup(snapshot);
        const groups = await listWorkspaces();
        setWorkspaces(groups);
        setWorkspaceId(restored.id);
        await refresh(restored.id);
        navigate("dashboard");
        setMessage(
          "“" +
            restored.name +
            "” was restored successfully from " +
            source +
            ".",
        );
      },
    });
  };
  const restoreFromDevice = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      confirmBackupRestore(parsed, "the selected device file");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The selected backup file could not be read.",
      );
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
          : "No Sinking Fund Monitoring backups were found in this Google Drive account.",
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
  const restoreFromDrive = async (file: GoogleDriveBackupFile) => {
    if (!driveAccessToken) {
      setError("Connect Google Drive before restoring a backup.");
      return;
    }
    setDriveRestoreLoadingId(file.id);
    setError("");
    try {
      const snapshot = await downloadWorkspaceBackupFromDrive(
        driveAccessToken,
        file.id,
      );
      confirmBackupRestore(snapshot, "Google Drive file “" + file.name + "”");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The Google Drive backup could not be restored.",
      );
    } finally {
      setDriveRestoreLoadingId("");
    }
  };
  const createMemberRecord = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspace || !year || year.status !== "active") {
      setError("Select the active fiscal year before registering members.");
      return;
    }
    const normalizedName = memberName
      .normalize("NFKC")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase();
    if (
      members.some(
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
        memberName.trim() +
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
        const alreadyAllocated = configuration.assignments.reduce(
          (sum, item) => sum + item.allocatedHeads,
          0,
        );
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
        const created = await createMember(workspace.id, {
          name: memberName,
          heads: requestedHeads,
        });
        try {
          await assignMemberToFiscalYear(
            workspace.id,
            year.id,
            created.id,
            memberTier,
            created.heads,
          );
        } catch (cause) {
          await reload();
          throw new Error(
            "Member saved, but the member's tier and share could not be updated: " +
              (cause instanceof Error
                ? cause.message
                : "review the group rules."),
          );
        }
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
    if (!workspace || !year || !selectedContributionMember) return;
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
          " for the week of " +
          week +
          "?",
        confirmLabel: "Record contribution",
        onCancel: () => {
          financialSubmissionLocksRef.current.contribution = false;
        },
        execute: executeContribution,
      });
    } else {
      void run(executeContribution);
    }
  };
  const createLoanRecord = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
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
    if (!workspace || !year || !selectedRepaymentLoan) return;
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
      void run(executeRepayment);
    }
  };

  const openSampleWorkspace = (sample: WorkspaceRecord) => {
    if (sample.isSample !== true || sample.isArchived) return;
    if (sample.id === workspaceId) {
      navigate("dashboard");
      return;
    }
    pendingSampleDashboardNavigationRef.current = true;
    sampleSwitchStartedAtRef.current = Date.now();
    setSampleSwitching(true);
    localStorage.setItem("sfm-workspace-id", sample.id);
    window.dispatchEvent(
      new CustomEvent("sfm-workspace-change", {
        detail: { workspaceId: sample.id },
      }),
    );
  };

  const createAndOpenSample = async () => {
    setSampleCreating(true);
    try {
      await run(async () => {
        const [sample] = await Promise.all([
          createSampleWorkspace(),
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
      });
    } finally {
      setSampleCreating(false);
    }
  };

  const resetCurrentSample = async () => {
    if (!workspace || workspace.isSample !== true) return;
    const oldId = workspace.id;
    const replacement = await createSampleWorkspace();
    await deleteWorkspacePermanently(oldId);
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

  const submitFiscalYear = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspace) return;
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
        ". It will be created as the active fiscal year. Close the current active year first if this group already has one.",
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
    });
    return created;
  };

  const navButton = (tab: (typeof tabs)[number], responsiveClass = "") => {
    const Icon = tab.icon;
    const active = activeSection === tab.id;
    return (
      <button
        key={tab.id}
        type="button"
        onClick={() => navigate(tab.id)}
        aria-current={active ? "page" : undefined}
        className={
          "group inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3.5 text-sm font-medium transition-colors sm:px-4 " +
          responsiveClass +
          (active
            ? "border-emerald-600 text-emerald-700"
            : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800")
        }
      >
        <Icon
          size={16}
          className={
            active
              ? "text-emerald-600"
              : "text-slate-400 group-hover:text-slate-600"
          }
        />
        {tab.label}
      </button>
    );
  };

  return (
    <div className="sfm-app-shell bg-slate-50/90 text-slate-900 antialiased">
      {message && (
        <div className="fixed bottom-20 right-5 md:bottom-5 z-90 w-[min(24rem,calc(100vw-2.5rem))] animate-content-enter">
          <div
            role="status"
            aria-live="polite"
            className="flex items-start gap-3 rounded-xl border border-emerald-800 bg-emerald-950 px-4 py-3 text-sm font-medium text-emerald-50 shadow-xl shadow-slate-900/15"
          >
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-300" />
            <p className="min-w-0 flex-1 leading-5">{message}</p>
            <button
              type="button"
              onClick={() => setMessage("")}
              aria-label="Dismiss notification"
              className="shrink-0 text-emerald-200/70 transition hover:text-white"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 shadow-[0_1px_5px_rgba(15,23,42,.035)] backdrop-blur-xl">
        <div className="mx-auto w-full max-w-360 px-4 sm:px-6 xl:px-8">
          <div className="flex flex-col gap-2 py-2.5 sm:gap-3 sm:py-3.5 xl:flex-row xl:items-center xl:justify-between xl:gap-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="size-10 shrink-0 overflow-hidden rounded-xl shadow-sm">
                <Image
                  src="/sf-logo.svg"
                  alt="Sinking Fund Monitoring"
                  width={40}
                  height={40}
                  priority
                  className="size-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="min-w-0 wrap-break-word text-base font-bold leading-5 tracking-tight text-slate-900 sm:text-lg md:whitespace-nowrap">
                    Sinking Fund Monitoring
                  </h1>
                  <span className="hidden shrink-0 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500 sm:inline-flex">
                    GROUP FUND MANAGER
                  </span>
                  {isSampleWorkspace && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      <FlaskConical size={11} /> SAMPLE
                    </span>
                  )}
                </div>
                <p className="hidden whitespace-nowrap text-xs text-slate-500 sm:block">
                  Group Fund Management · Philippine Peso (₱ PHP) Only
                </p>
              </div>
            </div>

            <div className="flex flex-col items-stretch gap-2 md:flex-row md:flex-wrap md:items-center md:justify-start xl:flex-nowrap xl:justify-end">
              {workspaces.some((item) => !item.isArchived) && (
                <div className="flex w-full min-w-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 md:w-auto">
                  <TailwindDropdown
                    ariaLabel="Sinking Fund Group"
                    value={workspaceId}
                    onChange={(nextId) => {
                      if (!nextId || nextId === workspaceId) return;
                      localStorage.setItem("sfm-workspace-id", nextId);
                      window.dispatchEvent(new Event("sfm-workspace-change"));
                    }}
                    options={workspaces
                      .filter((item) => !item.isArchived)
                      .map((item) => ({
                        value: item.id,
                        label: item.isSample
                          ? "SAMPLE · " + item.name
                          : item.name,
                      }))}
                    className="min-w-0 max-w-56 flex-1 sm:min-w-44"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setMessage("");
                      setShowGroupSetup(true);
                    }}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 md:min-h-9"
                  >
                    <Plus size={14} />
                    <span className="hidden sm:inline">New Group</span>
                    <span className="sm:hidden">New</span>
                  </button>
                </div>
              )}

              {workspace && years.length > 0 && (
                <div className="flex shrink-0 items-center">
                  {years.find((item) => item.status === "active") ? (
                    <div className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                      <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
                      {fiscalYearLabel(
                        years.find((item) => item.status === "active")!,
                      )}{" "}
                      · Active
                    </div>
                  ) : (
                    <div className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
                      No current fiscal year
                    </div>
                  )}
                </div>
              )}

              {workspace && (
                <>
                  <button
                    type="button"
                    onClick={() => navigate("demo-space")}
                    aria-label="Open Demo Space"
                    className="hidden min-h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 transition-colors hover:bg-amber-100 md:inline-flex"
                  >
                    <FlaskConical size={15} className="text-amber-600" />
                    Demo Space
                  </button>
                  <button
                    type="button"
                    className={
                      secondary +
                      " hidden min-h-10 shrink-0 whitespace-nowrap md:inline-flex"
                    }
                    onClick={() => navigate("settings")}
                    aria-label="Open Settings"
                  >
                    <Settings2 size={15} /> Settings
                  </button>
                </>
              )}
            </div>
          </div>
          <nav
            ref={navigationRef}
            aria-label="Main navigation"
            className="-mb-px relative hidden min-w-0 items-center gap-1 overflow-visible md:flex"
          >
            {workspace
              ? (() => {
                  const navigationOrder: Section[] = [
                    "dashboard",
                    "contributions",
                    "loans",
                    "distribution",
                    "members",
                    "audit",
                  ];
                  const navigationTabs = navigationOrder
                    .map((id) => tabs.find((tab) => tab.id === id))
                    .filter((tab): tab is (typeof tabs)[number] =>
                      Boolean(tab),
                    );
                  const items = navigationTabs.map((tab) => ({
                    id: tab.id,
                    tab,
                  }));
                  const visibleItems = items.slice(0, visibleNavigationCount);
                  const overflowItems = items.slice(visibleNavigationCount);
                  const moreActive = overflowItems.some(
                    (item) => item.id === activeSection,
                  );
                  return (
                    <>
                      {visibleItems.map((item) =>
                        item.tab ? (
                          navButton(item.tab)
                        ) : (
                          <button
                            key="demo-space"
                            type="button"
                            onClick={() => navigate("demo-space")}
                            aria-label="Open Demo Space"
                            className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm font-semibold text-amber-800 transition-colors hover:bg-amber-100 sm:px-4"
                          >
                            <FlaskConical
                              size={16}
                              className="text-amber-600"
                            />
                            Demo Space
                          </button>
                        ),
                      )}
                      {overflowItems.length > 0 && (
                        <details className="group relative shrink-0">
                          <summary
                            className={
                              "inline-flex min-h-11 list-none cursor-pointer items-center gap-2 border-b-2 px-3 py-3.5 text-sm font-medium transition-colors [&::-webkit-details-marker]:hidden " +
                              (moreActive
                                ? "border-emerald-600 text-emerald-700"
                                : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800")
                            }
                          >
                            <MoreHorizontal
                              size={16}
                              className="text-slate-400"
                            />
                            More
                            <ChevronDown
                              size={14}
                              className="text-slate-400 transition-transform group-open:rotate-180"
                            />
                          </summary>
                          <div className="absolute right-0 top-full z-50 mt-2 min-w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10">
                            {overflowItems.map((item) => {
                              if (!item.tab) {
                                return (
                                  <button
                                    key="demo-space"
                                    type="button"
                                    onClick={() => {
                                      navigate("demo-space");
                                      const menu =
                                        document.querySelector("details[open]");
                                      if (menu instanceof HTMLDetailsElement)
                                        menu.open = false;
                                    }}
                                    className="flex min-h-10 w-full items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-left text-sm font-semibold text-amber-800 transition hover:bg-amber-100"
                                  >
                                    <FlaskConical
                                      size={16}
                                      className="text-amber-600"
                                    />
                                    Demo Space
                                  </button>
                                );
                              }
                              const Icon = item.tab.icon;
                              const active = activeSection === item.tab.id;
                              return (
                                <button
                                  key={item.tab.id}
                                  type="button"
                                  onClick={(event) => {
                                    navigate(item.tab!.id);
                                    const menu =
                                      event.currentTarget.closest("details");
                                    if (menu) menu.open = false;
                                  }}
                                  aria-current={active ? "page" : undefined}
                                  className={
                                    "flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition " +
                                    (active
                                      ? "bg-emerald-50 text-emerald-800"
                                      : "text-slate-600 hover:bg-slate-50 hover:text-slate-900")
                                  }
                                >
                                  <Icon
                                    size={16}
                                    className={
                                      active
                                        ? "text-emerald-600"
                                        : "text-slate-400"
                                    }
                                  />
                                  {item.tab.label}
                                </button>
                              );
                            })}
                          </div>
                        </details>
                      )}
                      <div
                        ref={navigationMeasureRef}
                        aria-hidden="true"
                        className="pointer-events-none invisible absolute left-0 top-0 -z-10 flex items-center gap-1 whitespace-nowrap"
                      >
                        {navigationTabs.map((tab) => (
                          <span
                            key={tab.id}
                            data-nav-measure
                            className="inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 py-3.5 text-sm font-medium sm:px-4"
                          >
                            <tab.icon size={16} />
                            {tab.label}
                          </span>
                        ))}
                        <span
                          data-nav-more-measure
                          className="inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 py-3.5 text-sm font-medium"
                        >
                          <MoreHorizontal size={16} />
                          More
                          <ChevronDown size={14} />
                        </span>
                      </div>
                    </>
                  );
                })()
              : null}
          </nav>
        </div>
      </header>

      <main
        className={
          "sfm-app-main mx-auto w-full max-w-360 px-4 py-6 sm:px-6 xl:px-8 " +
          (workspace ? "pb-24 md:pb-6 " : "") +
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <div className="flex items-center gap-2">
              <FlaskConical size={17} className="shrink-0 text-amber-700" />
              <span>
                <strong>SAMPLE GROUP</strong> · Practice data only. Your actual
                group records are not affected.
              </span>
            </div>
            <button
              type="button"
              className="text-xs font-semibold text-amber-800 underline underline-offset-2"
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
                " mx-auto flex max-w-3xl items-center justify-center gap-3 px-6 py-14 text-sm text-slate-500"
              }
              role="status"
            >
              <span className="size-5 animate-spin rounded-full border-2 border-slate-200 border-t-emerald-600" />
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
              <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
                <Landmark size={30} />
              </div>
              <p className="mt-5 text-xs font-bold uppercase tracking-[.18em] text-emerald-700">
                Start Managing Your Group Fund
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">
                Create your first Sinking Fund Group
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-500">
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
                  className={secondary}
                  onClick={() => navigate("demo-space")}
                >
                  <FlaskConical size={16} /> Explore Demo Space
                </button>
              </div>
            </section>
          )}

        {activeSection === "demo-space" && (
          <div className="space-y-6 animate-content-enter">
            <PageHeading
              eyebrow="Safe product walkthrough"
              title="Demo Space"
              subtitle="Explore the app using a separate sample group."
            />
            <section className="rounded-2xl border border-amber-200 bg-linear-to-br from-amber-50 via-white to-white p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                  <FlaskConical size={21} />
                </span>
                <div>
                  <p className="text-sm font-bold text-amber-950">
                    Sample data only — not real funds
                  </p>
                  <p className="mt-1 text-sm leading-6 text-amber-900">
                    Demo Space creates a separate sample group in this browser.
                    It stays separate from your actual groups and uses sample
                    records only.
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={primary}
                  disabled={busy}
                  onClick={() => void createAndOpenSample()}
                >
                  <Plus size={16} /> Create &amp; open sample group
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
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div>
                  <h2 className="font-bold text-slate-900">Sample Groups</h2>
                  <p className="mt-1 break-words text-xs text-slate-500 [overflow-wrap:anywhere]">
                    Open any sample group to use Overview, Contributions, Loans,
                    Distribution, Members, and Audit inside this console.
                  </p>
                </div>
                <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold tracking-wide text-amber-800">
                  SAMPLE ONLY
                </span>
              </div>
              {sampleLoading ? (
                <p className="px-5 py-10 text-center text-sm text-slate-500">
                  Loading sample groups…
                </p>
              ) : sampleWorkspaces.length ? (
                <div className="divide-y divide-slate-100">
                  {sampleWorkspaces.map((sample) => (
                    <div
                      key={sample.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {sample.name}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          PHP · Sample Group · Created{" "}
                          {new Date(sample.createdAt).toLocaleDateString(
                            "en-PH",
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {workspaceId === sample.id ? (
                          <span className="rounded-lg bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900">
                            Currently selected
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={secondary}
                            onClick={() => openSampleWorkspace(sample)}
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
                  <p className="font-semibold text-slate-800">
                    No sample group yet
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Create a sample group to explore the app with example
                    Philippine sinking fund records.
                  </p>
                </div>
              )}
            </section>
            {sampleWorkspaces.length > 0 && (
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-white p-5">
                <div>
                  <h3 className="font-bold text-slate-900">
                    Clear All Sample Groups
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Removes only sample groups and their records. Your actual
                    groups and financial records will not be affected.
                  </p>
                </div>
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50"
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
                <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
                  <p>
                    <strong>Fiscal year required.</strong>{" "}
                    {years.length
                      ? "There is no current fiscal year. You can still review past records. Close the current year before starting another one."
                      : "Create your first fiscal year. It will start automatically so you can begin recording group activity."}
                  </p>
                  <button
                    type="button"
                    className={secondary + " shrink-0"}
                    onClick={() =>
                      years.length
                        ? navigate("settings")
                        : setShowFiscalYearModal(true)
                    }
                  >
                    {years.length
                      ? "Manage fiscal years"
                      : "Create Fiscal Year"}
                  </button>
                </div>
              )}
            {activeSection !== "settings" &&
              activeSection !== "demo-space" &&
              hasActiveFiscalYear &&
              year?.status !== "active" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                  The selected fiscal year is not active. This view is
                  read-only. Select the active fiscal year in the group settings
                  before recording contributions, loans, or repayments.
                </div>
              )}
            {activeSection === "dashboard" && (
              <OverviewAndTreasury
                workspace={workspace}
                fiscalYear={year}
                fiscalYearLabel={year ? fiscalYearLabel(year) : ""}
                currentWeekLabel={collectionWeekHeading(
                  week,
                  collectionWeekNumber,
                )}
                contributionPerHeadMinor={Math.round((Number(rate) || 0) * 100)}
                contributionFrequencyLabel="Weekly (Sunday-start)"
                loanInterestRatePercent={Number(interest) || 0}
                loanCalculationLabel="Flat/Simple"
                summary={summary}
                members={members}
                loans={loans}
                audit={audit}
                availableFundsMinor={
                  treasurySnapshot?.availableFundMinor ?? null
                }
                totalFiscalYearContributionsMinor={
                  treasurySnapshot?.totalContributionsMinor ?? null
                }
                allocatedHeads={headPool.allocated}
                totalAvailableHeads={headPool.totalAvailable}
                totalMemberCapacity={headPool.memberCapacity}
                busy={busy}
                onExportMonthlyReport={() => void run(exportMonthlyReport)}
                onBulkGenerate={() =>
                  requestConfirmation({
                    title: "Generate remaining weekly dues?",
                    description:
                      "Generate the outstanding weekly contribution balances for all eligible members for the week of " +
                      week +
                      "? Existing payments will be preserved.",
                    confirmLabel: "Generate weekly dues",
                    execute: async () => {
                      const result = await generateWeeklyContributions(
                        workspace.id,
                        yearId,
                        week,
                        paidAt,
                      );
                      setSummary(
                        await getWeeklyContributionSummary(
                          workspace.id,
                          yearId,
                          week,
                        ),
                      );
                      setMessage(
                        result.membersUpdated + " member balances generated.",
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
                  setLoanAmount("500");
                  setTerm("1");
                  setShowLoanModal(true);
                }}
                onNavigate={(next) => navigate(next)}
              />
            )}
            {activeSection === "contributions" && (
              <ContributionsLedger
                workspace={workspace}
                fiscalYear={year}
                currentWeekLabel={collectionWeekHeading(
                  week,
                  collectionWeekNumber,
                )}
                weekStart={week}
                paymentDate={paidAt}
                perHeadMinor={
                  summary?.perHeadMinor ?? Math.round((Number(rate) || 0) * 100)
                }
                members={contributionLedgerMembers}
                loading={!summary && Boolean(workspaceId && yearId) && !error}
                busy={busy}
                onWeekChange={setSelectedWeek}
                onPaymentDateChange={setPaidAt}
                onBulkGenerate={() =>
                  requestConfirmation({
                    title: "Generate remaining dues?",
                    description:
                      "Generate the outstanding weekly contribution balances for all eligible members for the week of " +
                      week +
                      "? Existing payments will be preserved.",
                    confirmLabel: "Generate dues",
                    execute: async () => {
                      const result = await generateWeeklyContributions(
                        workspace.id,
                        yearId,
                        week,
                        paidAt,
                      );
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
                        result.membersUpdated + " member balances generated.",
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

            {activeSection === "loans" && (
              <LoansAndRepayments
                currency={workspace.currency}
                members={activeMembers}
                assignments={fiscalYearAssignments}
                loans={loans}
                eligibility={loanEligibility}
                eligibilityLoading={loanEligibilityLoading}
                selectedMemberId={loanMember || activeMembers[0]?.id || ""}
                onSelectMember={setLoanMember}
                interestRatePercent={Number(interest) || 0}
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
                        Math.round(
                          item.loan.totalDueMinor / item.loan.termMonths,
                        ),
                      ) / 100
                    ).toFixed(2),
                  );
                  setPaidAt(today());
                  setError("");
                }}
                onViewHistory={(item) => void openLoanHistory(item)}
              />
            )}

            {activeSection === "members" && workspace && (
              <MembersAndTiers
                workspace={workspace}
                fiscalYear={year}
                members={members}
                assignments={fiscalYearAssignments}
                tiers={tierOverview}
                weeklyContributionPerHeadMinor={Math.round(
                  (Number(rate) || 0) * 100,
                )}
                contributionTotals={fiscalYearContributionTotals}
                headPool={headPool}
                busy={busy}
                onOpenNewMember={() => {
                  setMemberName("");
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
                    shareUpdateLockRef.current
                  )
                    return;
                  shareUpdateLockRef.current = true;
                  const selectedMemberName =
                    members.find((member) => member.id === selectedMemberId)
                      ?.name ?? "Member";
                  try {
                    await run(async () => {
                      await assignMemberToFiscalYear(
                        workspace.id,
                        year.id,
                        selectedMemberId,
                        selectedTier,
                        nextHeads,
                      );
                      await reload();
                      setMessage(
                        selectedMemberName +
                          "'s shares updated to " +
                          nextHeads +
                          ".",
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
                              )?.allocatedHeads ?? 0;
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
                              " for the selected collection week, and " +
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
                      await updateMember(workspace.id, item.id, {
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
                      "This is allowed only when the member has no contribution or loan records. Financial history is never deleted; members with financial history must remain inactive.",
                    confirmLabel: "Delete member",
                    destructive: true,
                    execute: async () => {
                      await deleteInactiveMember(workspace.id, item.id);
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
                onError={setError}
              />
            )}

            {activeSection === "audit" && (
              <div className="space-y-6 animate-content-enter">
                <GroupRulesAndAuditTrail
                  workspace={workspace}
                  audit={audit}
                  fiscalYears={years}
                  weeklyContributionPerHeadMinor={Math.round(
                    (Number(rate) || 0) * 100,
                  )}
                  monthlyLoanInterestRatePercent={Number(interest) || 0}
                  headPool={headPool}
                  tiers={tierOverview}
                  driveConnected={Boolean(driveAccessToken)}
                  busy={busy || driveConnecting}
                  onExportJSON={() => void run(downloadBackup)}
                  onToggleDrive={() => void run(connectDrive)}
                  onExportCSV={() => void run(exportMonthlyReport)}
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

                <section className={card + " space-y-4 p-5 sm:p-6"}>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Fiscal Year Management
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Only one fiscal year can be active at a time. Close an
                      active year before deleting it. Closed years can be
                      deleted when they are no longer needed.
                    </p>
                  </div>
                  <div className="space-y-2.5">
                    {years.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900">
                              {fiscalYearLabel(item)}
                            </span>
                            <StatusPill value={item.status} />
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {formalDate(item.startsOn)} to{" "}
                            {formalDate(item.endsOn)} · Distribution Date:{" "}
                            {item.distributionOn
                              ? formalDate(item.distributionOn)
                              : "Not set"}
                          </p>
                        </div>
                        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                          {yearId !== item.id && (
                            <button
                              type="button"
                              className={
                                secondary +
                                " w-full !min-h-10 !px-3 !py-1.5 text-xs sm:w-auto"
                              }
                              disabled={busy}
                              onClick={() => setYearId(item.id)}
                            >
                              View Fiscal Year
                            </button>
                          )}
                          {item.status === "draft" && (
                            <>
                              <button
                                type="button"
                                className="min-h-10 w-full rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 sm:w-auto"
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
                                      "? Any currently active year will be closed.",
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
                                className="min-h-10 w-full rounded-xl border border-rose-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50 sm:w-auto"
                                disabled={busy}
                                onClick={() =>
                                  void requestFiscalYearImpactConfirmation(
                                    item,
                                    "delete",
                                  )
                                }
                              >
                                <Trash2 size={13} className="mr-1 inline" />{" "}
                                Delete
                              </button>
                            </>
                          )}
                          {item.status === "active" && (
                            <button
                              type="button"
                              className="min-h-10 w-full rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 sm:w-auto"
                              disabled={busy}
                              onClick={() =>
                                void requestFiscalYearImpactConfirmation(
                                  item,
                                  "close",
                                )
                              }
                            >
                              Close Year
                            </button>
                          )}
                          {item.status === "closed" && (
                            <button
                              type="button"
                              className="min-h-9 rounded-xl border border-rose-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                              disabled={busy}
                              onClick={() =>
                                void requestFiscalYearImpactConfirmation(
                                  item,
                                  "delete",
                                )
                              }
                            >
                              <Trash2 size={13} className="mr-1 inline" />{" "}
                              Delete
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
                  <div className="flex justify-start border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      className={secondary + " w-full sm:w-auto"}
                      disabled={busy || hasActiveFiscalYear}
                      onClick={() => setShowFiscalYearModal(true)}
                    >
                      <Plus size={15} /> Create Fiscal Year
                    </button>
                  </div>
                  {hasActiveFiscalYear && (
                    <p className="text-xs text-slate-500">
                      Close the active fiscal year before creating the next one.
                    </p>
                  )}
                </section>

                <section className={card + " p-5 sm:p-6"}>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900">
                        Group Backups &amp; Reports
                      </h3>
                      <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">
                        Full-group JSON backups preserve the group&apos;s
                        records for restore. Monthly CSV exports are intended
                        for reporting.
                      </p>
                    </div>
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
                      <button
                        type="button"
                        className={
                          primary +
                          " w-full !min-h-[44px] !px-3.5 !py-2 text-xs sm:w-auto"
                        }
                        disabled={busy}
                        onClick={() => void run(downloadBackup)}
                      >
                        <Download size={15} /> JSON Backup
                      </button>
                      <button
                        type="button"
                        className={
                          secondary +
                          " w-full !min-h-[44px] !px-3.5 !py-2 text-xs sm:w-auto"
                        }
                        disabled={busy || reportExporting}
                        onClick={() => void run(exportMonthlyReport)}
                      >
                        {reportExporting ? (
                          <RefreshCw size={15} className="animate-spin" />
                        ) : (
                          <FileText size={15} />
                        )}
                        {reportExporting ? "Generating CSV…" : "Monthly CSV"}
                      </button>
                      <button
                        type="button"
                        className={
                          driveAccessToken
                            ? "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-sky-300 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-800 transition hover:bg-sky-100 sm:w-auto"
                            : secondary + " !min-h-[42px] !px-3.5 !py-2 text-xs"
                        }
                        disabled={
                          busy || driveConnecting || Boolean(driveAccessToken)
                        }
                        onClick={() => void run(connectDrive)}
                      >
                        <Cloud size={15} />{" "}
                        {driveAccessToken
                          ? "Drive Connected"
                          : driveConnecting
                            ? "Connecting…"
                            : "Google Drive"}
                      </button>
                    </div>
                  </div>
                  {driveAccessToken && (
                    <div className="mt-4 rounded-xl border border-sky-100 bg-sky-50/60 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-semibold text-sky-950">
                            Google Drive connected
                          </p>
                          <p className="mt-0.5 text-xs text-sky-800">
                            Connected as {driveEmail || "Google account"}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={
                              secondary +
                              " w-full !min-h-10 !px-3 !py-1.5 text-xs sm:w-auto"
                            }
                            disabled={busy || driveBackupUploading}
                            onClick={() => void run(backupToDrive)}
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
                              " w-full !min-h-10 !px-3 !py-1.5 text-xs sm:w-auto"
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
                            View Backups
                          </button>
                        </div>
                      </div>
                      {driveBackups.length > 0 && (
                        <div className="mt-3 space-y-2 border-t border-sky-100 pt-3">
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

                <section className="space-y-4 rounded-2xl border border-rose-200 bg-white p-5 sm:p-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="text-base font-bold text-rose-900">
                        Archive or Delete Group
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-slate-500">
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
                          " self-start !min-h-[42px] !px-4 !py-2 text-xs"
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
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
                      This is a sample group. Manage archiving and deletion
                      through Demo Space to protect your actual group data.
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/60 p-4">
                      <p className="text-xs leading-5 text-rose-950">
                        <strong>Delete Group:</strong> This permanently removes
                        the group and its members, fiscal years, contributions,
                        loans, repayments, and audit history from this browser.
                        You can download a JSON backup in the section above or
                        in the confirmation dialog before proceeding.
                      </p>
                      <button
                        type="button"
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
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
              </div>
            )}
          </>
        )}
      </main>

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white/95 px-2 pt-2 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_rgba(15,23,42,.08)] backdrop-blur-xl md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
          {tabs
            .filter((tab) =>
              ["dashboard", "contributions", "loans", "members"].includes(
                tab.id,
              ),
            )
            .map((tab) => {
              const Icon = tab.icon;
              const active = activeSection === tab.id;
              const label = tab.id === "dashboard" ? "Overview" : tab.label;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigate(tab.id)}
                  aria-current={active ? "page" : undefined}
                  className={
                    "flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] font-semibold transition " +
                    (active
                      ? "bg-emerald-50 text-emerald-800"
                      : "text-slate-500 hover:bg-slate-50")
                  }
                >
                  <Icon size={18} aria-hidden="true" />
                  <span className="max-w-full truncate">{label}</span>
                </button>
              );
            })}
          <button
            type="button"
            ref={mobileMoreTriggerRef}
            aria-label="More sections"
            aria-expanded={showMobileMore}
            aria-controls="sfm-mobile-more-menu"
            onClick={() => setShowMobileMore((current) => !current)}
            className={
              "flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 text-[10px] font-semibold transition " +
              (showMobileMore ||
              ["distribution", "audit", "settings", "demo-space"].includes(
                activeSection,
              )
                ? "bg-emerald-50 text-emerald-800"
                : "text-slate-500 hover:bg-slate-50")
            }
          >
            <MoreHorizontal size={18} aria-hidden="true" />
            <span>More</span>
          </button>
        </div>
        {showMobileMore && (
          <div
            ref={mobileMoreMenuRef}
            id="sfm-mobile-more-menu"
            aria-label="More sections"
            className="absolute inset-x-3 bottom-full mb-2 max-h-[min(60dvh,calc(100dvh-8rem))] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/15"
          >
            {tabs
              .filter((tab) =>
                ["distribution", "audit", "settings"].includes(tab.id),
              )
              .map((tab) => {
                const Icon = tab.icon;
                const active = activeSection === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => navigate(tab.id)}
                    aria-current={active ? "page" : undefined}
                    className={
                      "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium " +
                      (active
                        ? "bg-emerald-50 text-emerald-800"
                        : "text-slate-700 hover:bg-slate-50")
                    }
                  >
                    <Icon size={17} />
                    {tab.label}
                  </button>
                );
              })}
            <button
              type="button"
              onClick={() => navigate("demo-space")}
              className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium text-amber-800 hover:bg-amber-50"
            >
              <FlaskConical size={17} />
              Demo Space
            </button>
          </div>
        )}
      </nav>
      {(error || message) && (
        <div
          data-toast="true"
          role={error ? "alert" : "status"}
          className={
            "animate-toast-pop fixed bottom-20 right-5 md:bottom-5 z-110 flex w-[min(92vw,26rem)] items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm font-medium shadow-2xl backdrop-blur " +
            (error
              ? "border-rose-200 bg-white text-rose-950"
              : "border-emerald-200 bg-white text-emerald-950")
          }
        >
          <span
            className={
              "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg " +
              (error ? "bg-rose-50" : "bg-emerald-50")
            }
          >
            {error ? (
              <AlertCircle size={18} className="text-rose-600" />
            ) : (
              <CheckCircle2 size={18} className="text-emerald-600" />
            )}
          </span>
          <p className="flex-1 self-center leading-5">{error || message}</p>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => {
              setError("");
              setMessage("");
            }}
            className="shrink-0 rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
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
          layer="confirmation"
        >
          <div className="space-y-5 p-5">
            <div
              className={
                "rounded-xl border p-4 " +
                (pendingAction.destructive
                  ? "border-rose-200 bg-rose-50"
                  : "border-slate-200 bg-slate-50")
              }
            >
              <p
                className={
                  "text-sm leading-6 " +
                  (pendingAction.destructive
                    ? "text-rose-900"
                    : "text-slate-700")
                }
              >
                {pendingAction.description}
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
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
                    ? "inline-flex items-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
                    : primary
                }
                disabled={busy}
                onClick={() => void executePendingAction()}
              >
                {busy && (
                  <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
                )}
                {pendingAction.confirmLabel}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {showGroupSetup && (
        <div
          className="animate-modal-backdrop fixed inset-0 z-70 flex items-stretch justify-center overflow-hidden overscroll-contain bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:overflow-y-auto sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy)
              setShowGroupSetup(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Create Sinking Fund Group"
            className="animate-modal-panel flex h-[100dvh] max-h-[100dvh] min-h-0 w-full max-w-5xl flex-col overflow-hidden rounded-none sfm-modal-viewport sm:h-auto sm:max-h-[calc(100dvh-3rem)] sm:rounded-2xl"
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
          onClose={() => setShowMemberModal(false)}
        >
          <form className="space-y-4 p-5" onSubmit={createMemberRecord}>
            <label className="block text-sm font-semibold text-slate-700">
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
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-700">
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
              <label className="block text-sm font-semibold text-slate-700">
                Initial heads
                <NumberInput
                  className={field}
                  min="1"
                  max={String(
                    Math.max(
                      1,
                      (headPool.totalAvailable ?? 10000) - headPool.allocated,
                    ),
                  )}
                  required
                  value={heads}
                  onChange={setHeads}
                />
              </label>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Default Shares</span>
                <strong>{defaultHeadsPerMember} head(s)</strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span>Shares Assigned</span>
                <strong>
                  {headPool.allocated} / {headPool.totalAvailable ?? "Uncapped"}
                </strong>
              </div>
            </div>
            {(!year || year.status !== "active") && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                Start Year a fiscal year before registering a member and
                assigning a tier.
              </p>
            )}
            {error && (
              <p className="text-xs font-medium text-rose-600">{error}</p>
            )}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                className={secondary}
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
            " · Week of " +
            week
          }
          onClose={() => setShowContributionModal(false)}
        >
          <form className="space-y-4 p-5" onSubmit={recordContribution}>
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Member</span>
                <strong>{selectedContributionMember.name}</strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Assigned Shares</span>
                <strong>
                  {(selectedContributionLine?.allocatedHeads ?? 0) +
                    " × " +
                    money(contributionPerHeadMinor, workspace.currency)}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Amount Due</span>
                <strong>
                  {money(
                    selectedContributionLine?.dueMinor ?? 0,
                    workspace.currency,
                  )}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Paid This Period</span>
                <strong>
                  {money(
                    selectedContributionLine?.paidMinor ?? 0,
                    workspace.currency,
                  )}
                </strong>
              </div>
              <div className="flex justify-between gap-3 border-t border-slate-200 pt-2">
                <span className="text-slate-500">Balance Due</span>
                <strong className="text-rose-700">
                  {money(remainingContributionMinor, workspace.currency)}
                </strong>
              </div>
            </div>
            <label className="block text-sm font-semibold text-slate-700">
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
                  className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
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
                    className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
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
              <p className="text-xs text-slate-500">
                Partial contributions are disabled. Pay the full remaining
                period due.
              </p>
            )}
            <label className="block text-sm font-semibold text-slate-700">
              Payment Date
              <TailwindDatePicker
                value={paidAt}
                onChange={setPaidAt}
                className={field}
                required
              />
            </label>
            {error && (
              <p className="text-xs font-medium text-rose-600">{error}</p>
            )}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                className={secondary}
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
              >
                Save payment
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showLoanModal && workspace && (
        <Modal
          title="Give a Loan"
          subtitle={"Give a Loan for " + workspace.name}
          onClose={() => setShowLoanModal(false)}
        >
          <form className="space-y-4 p-5" onSubmit={createLoanRecord}>
            <label className="block text-sm font-semibold text-slate-700">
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
              <label className="block text-sm font-semibold text-slate-700">
                Loan Amount (₱)
                <NumberInput
                  className={field}
                  min="500"
                  step="500"
                  required
                  value={loanAmount}
                  onChange={setLoanAmount}
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Repayment Term
                <TailwindDropdown
                  ariaLabel="Repayment Term"
                  value={term}
                  onChange={setTerm}
                  options={SUPPORTED_LOAN_TERMS.map((value) => ({
                    value: String(value),
                    label: value + " months",
                  }))}
                  className="mt-1.5 w-full"
                />
              </label>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-700">
              {loanEligibilityLoading ? (
                "Checking borrower eligibility…"
              ) : loanEligibility ? (
                <>
                  <p
                    className={
                      loanEligibility.eligible
                        ? "font-semibold text-emerald-700"
                        : "font-semibold text-rose-700"
                    }
                  >
                    {loanEligibility.eligible
                      ? "Eligible to apply"
                      : loanEligibility.reason}
                  </p>
                  {loanEligibility.eligible &&
                    requestedLoanMinor > loanEligibility.loanLimitMinor && (
                      <p className="mt-1 font-semibold text-rose-700">
                        The requested amount exceeds this member’s loan limit.
                      </p>
                    )}
                  {loanEligibility.eligible &&
                    requestedLoanMinor > loanEligibility.availableFundMinor && (
                      <p className="mt-1 font-semibold text-rose-700">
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
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-3 text-xs">
                <p className="font-semibold text-emerald-900">
                  Estimated repayment summary
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-emerald-950">
                  <span>Interest ({interest}% monthly)</span>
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
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                className={secondary}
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
          onClose={() => setRepaymentLoanId("")}
        >
          <form className="space-y-4 p-5" onSubmit={recordRepayment}>
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Total Amount to Repay</span>
                <strong>
                  {money(
                    selectedRepaymentLoan.loan.totalDueMinor,
                    workspace.currency,
                  )}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Amount Paid</span>
                <strong>
                  {money(selectedRepaymentLoan.paidMinor, workspace.currency)}
                </strong>
              </div>
              <div className="flex justify-between gap-3 border-t border-slate-200 pt-2">
                <span className="text-slate-500">Balance Due</span>
                <strong className="text-amber-700">
                  {money(
                    selectedRepaymentLoan.remainingMinor,
                    workspace.currency,
                  )}
                </strong>
              </div>
            </div>
            <label className="block text-sm font-semibold text-slate-700">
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
                    Math.round(
                      selectedRepaymentLoan.loan.totalDueMinor /
                        selectedRepaymentLoan.loan.termMonths,
                    ),
                  );
                  setRepayAmount((installment / 100).toFixed(2));
                  setError("");
                }}
                className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              >
                1 installment (
                {money(
                  Math.min(
                    selectedRepaymentLoan.remainingMinor,
                    Math.round(
                      selectedRepaymentLoan.loan.totalDueMinor /
                        selectedRepaymentLoan.loan.termMonths,
                    ),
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
                className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                Full settlement (
                {money(
                  selectedRepaymentLoan.remainingMinor,
                  workspace.currency,
                )}
                )
              </button>
            </div>
            <label className="block text-sm font-semibold text-slate-700">
              Payment Date
              <TailwindDatePicker
                value={paidAt}
                onChange={setPaidAt}
                className={field}
              />
            </label>
            {error && (
              <p className="text-xs font-medium text-rose-600">{error}</p>
            )}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                className={secondary}
                onClick={() => setRepaymentLoanId("")}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={primary}
                disabled={busy || selectedRepaymentLoan.remainingMinor <= 0}
              >
                Confirm repayment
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
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Original Loan Amount</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.loan.principalMinor, workspace.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total Amount to Repay</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.loan.totalDueMinor, workspace.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total Repaid</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.paidMinor, workspace.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Balance Due</p>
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
                thClassName="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-500"
                tdClassName="border-b border-slate-100 px-4 py-3"
                columns={[
                  {
                    key: "date",
                    header: "Payment Date",
                    render: (item) => formalDate(item.paidAt),
                  },
                  {
                    key: "reference",
                    header: "Payment Reference",
                    cellClassName: "text-slate-500",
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
            <div className="flex justify-end border-t border-slate-100 pt-3">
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
          onClose={() => setShowFiscalYearModal(false)}
        >
          <form className="space-y-4 p-5" onSubmit={submitFiscalYear}>
            <label className="block text-sm font-semibold text-slate-700">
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
              <span className="mt-1 block text-[11px] font-normal text-slate-400">
                Choose the FY identifier independently of the date range below.
              </span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-700">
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
                <span className="mt-1 block text-[11px] font-normal text-slate-400">
                  Choose a Sunday to align the fiscal year with weekly
                  collections.
                </span>
              </label>
              <label className="block text-sm font-semibold text-slate-700">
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
            <label className="block text-sm font-semibold text-slate-700">
              Sinking Fund Distribution Date
              <TailwindDatePicker
                value={fiscalYearDistributionOn}
                onChange={setFiscalYearDistributionOn}
                className={field}
                required
              />
              <span className="mt-1 block text-[11px] font-normal text-slate-400">
                This date is independent of the FY identifier and date range.
                Choose the actual planned distribution date for this group.
              </span>
            </label>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-semibold text-slate-800">
                Fiscal year: FY {fiscalYearYear}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Choose a Sunday start date. The end date is suggested as one
                calendar year later, minus one day, and can still be adjusted if
                needed.
              </p>
              <p className="mt-2 text-xs font-medium text-slate-600">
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
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                className={secondary}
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
            <p className="text-sm leading-6 text-slate-600">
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
                className="inline-flex items-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                disabled={busy}
                onClick={() => void clearAllSampleData()}
              >
                <Trash2 size={15} /> Clear Sample Groups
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
          <div className="space-y-4 p-5">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-bold text-amber-950">
                Download a backup before deleting
              </p>
              <p className="mt-1 text-xs leading-5 text-amber-900">
                The JSON backup contains this group&apos;s members, fiscal
                years, contributions, loans, repayments, settings, and audit
                history.
              </p>
            </div>
            {!backupPrepared ? (
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className={secondary}
                  onClick={() => setDeleteDialogOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className={secondary}
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await downloadBackup();
                      setBackupDownloaded(true);
                      setBackupPrepared(true);
                    })
                  }
                >
                  <Download size={15} /> Download backup & continue
                </button>
                <button
                  type="button"
                  className="rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-800"
                  onClick={() => {
                    setBackupDownloaded(false);
                    setBackupPrepared(true);
                  }}
                >
                  Continue without backup
                </button>
              </div>
            ) : (
              <>
                <label className="block text-sm font-semibold text-slate-700">
                  Type the exact group name to confirm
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
                <p className="text-xs text-slate-500">
                  {backupDownloaded
                    ? "Backup downloaded. "
                    : "You chose to continue without a backup. "}
                  This action cannot be undone.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    className={secondary}
                    onClick={() => {
                      setDeleteDialogOpen(false);
                      setDeleteConfirmation("");
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-40"
                    disabled={busy || deleteConfirmation !== workspace.name}
                    onClick={() => void deleteGroup()}
                  >
                    <Trash2 size={15} /> Permanently delete
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
      {sampleCreating && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
          role="status"
          aria-live="polite"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-2xl">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber-50">
              <span className="size-6 animate-spin rounded-full border-[3px] border-amber-600 border-r-transparent" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">
              Setting up your demo group
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Preparing the sample fiscal year, members, contributions, and loan
              records. This will only take a moment.
            </p>
          </div>
        </div>
      )}
      {groupSwitching && (
        <div
          className="fixed inset-0 z-[109] flex items-center justify-center bg-slate-950/20 p-4 backdrop-blur-[2px]"
          role="status"
          aria-live="polite"
          aria-label="Switching groups"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-2xl shadow-slate-900/10">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-50">
              <span className="size-6 animate-spin rounded-full border-[3px] border-emerald-600 border-r-transparent" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">
              Switching groups
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Loading the selected group&apos;s fiscal year, members,
              contributions, loans, and reports.
            </p>
          </div>
        </div>
      )}
      {sampleSwitching && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/15 p-4 backdrop-blur-[2px]"
          role="status"
          aria-live="polite"
        >
          <div className="w-full max-w-sm rounded-2xl border border-amber-200 bg-white p-7 text-center shadow-2xl shadow-slate-900/10">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber-50">
              <span className="size-6 animate-spin rounded-full border-[3px] border-amber-600 border-r-transparent" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">
              Opening your demo group
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Loading the group's fiscal year, members, and financial records.
              This will only take a moment.
            </p>
          </div>
        </div>
      )}
      <footer className="mt-auto border-t border-slate-200 bg-white py-4 sm:py-5">
        <div className="mx-auto flex w-full max-w-[90rem] flex-col items-center justify-between gap-2 px-4 text-center text-xs text-slate-500 sm:flex-row sm:px-6 sm:text-left xl:px-8">
          <p>© {new Date().getFullYear()} Sinking Fund Monitoring</p>
          <nav
            aria-label="Legal information"
            className="flex items-center gap-4"
          >
            <a
              href="/privacy-policy"
              className="font-medium text-slate-600 underline-offset-4 hover:text-emerald-700 hover:underline"
            >
              Privacy Policy
            </a>
            <a
              href="/terms-of-service"
              className="font-medium text-slate-600 underline-offset-4 hover:text-emerald-700 hover:underline"
            >
              Terms of Service
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
  layer = "normal",
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  layer?: "normal" | "confirmation";
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className={
        "animate-modal-backdrop fixed inset-0 " +
        (layer === "confirmation" ? "z-[100]" : "z-[80]") +
        " flex items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/55 p-2 [padding-top:max(0.5rem,env(safe-area-inset-top))] [padding-bottom:max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-6"
      }
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="sfm-modal-panel animate-modal-panel my-auto flex max-h-[calc(100dvh_-_1rem_-_env(safe-area-inset-top)_-_env(safe-area-inset-bottom))] w-full max-w-xl min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:max-h-[calc(100dvh-3rem)] [&>form]:flex [&>form]:min-h-0 [&>form]:flex-1 [&>form]:flex-col [&>form]:overflow-y-auto [&>form]:overscroll-contain [&>div]:min-h-0 [&>div]:flex-1 [&>div]:overflow-y-auto [&>div]:overscroll-contain [&>form>div:last-child]:flex-wrap [&>form>div:last-child>button]:min-h-11 [&>div>div:last-child]:flex-wrap [&>div>div:last-child>button]:min-h-11"
      >
        <header className="flex min-w-0 shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:gap-4 sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 className="min-w-0 break-words text-lg font-bold tracking-tight text-slate-950 [overflow-wrap:anywhere]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1 break-words text-xs text-slate-500 [overflow-wrap:anywhere]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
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
        <p className="text-[11px] font-bold uppercase tracking-[.16em] text-emerald-700">
          {eyebrow}
        </p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
          {title}
        </h2>
        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
function MetricCard({
  label,
  value,
  note,
  icon,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  icon: ReactNode;
  tone: "emerald" | "blue" | "amber" | "violet";
}) {
  const tones = {
    emerald: "bg-emerald-50 text-emerald-700",
    blue: "bg-sky-50 text-sky-700",
    amber: "bg-amber-50 text-amber-700",
    violet: "bg-violet-50 text-violet-700",
  };
  return (
    <div className={card + " p-4 sm:p-5"}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold text-slate-500">{label}</p>
        <span
          className={
            "flex size-9 items-center justify-center rounded-xl " + tones[tone]
          }
        >
          {icon}
        </span>
      </div>
      <p className="mt-3 text-2xl font-bold tracking-tight text-slate-950 tabular-nums">
        {value}
      </p>
      {note && <p className="mt-1 text-xs text-slate-400">{note}</p>}
    </div>
  );
}
function SnapshotRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 px-5 py-3.5">
      <span className="text-xs text-slate-500">{label}</span>
      <strong className="text-sm font-semibold tabular-nums text-slate-800">
        {value}
      </strong>
    </div>
  );
}
function StatusPill({ value }: { value: string }) {
  const normalized = value.toLowerCase();
  const style =
    normalized === "active" || normalized === "paid"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15"
      : normalized === "partial" || normalized === "draft"
        ? "bg-amber-50 text-amber-700 ring-amber-600/15"
        : normalized === "closed" ||
            normalized === "inactive" ||
            normalized === "unpaid"
          ? "bg-slate-100 text-slate-600 ring-slate-500/10"
          : "bg-sky-50 text-sky-700 ring-sky-600/15";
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
      <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
        <FileText size={19} />
      </div>
      <p className="mt-3 text-sm font-semibold text-slate-800">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-slate-500">
        {description}
      </p>
    </div>
  );
}
