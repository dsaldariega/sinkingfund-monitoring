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
  FlaskConical,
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
} from "lucide-react";
import TailwindDatePicker from "@/components/ui/TailwindDatePicker";
import TailwindDropdown from "@/components/ui/TailwindDropdown";
import NumberInput from "@/components/ui/NumberInput";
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
import SinkingFundDistribution from "@/components/workspaces/SinkingFundDistribution";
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
} from "@/lib/db/loans";
import { getAuditHistory } from "@/lib/db/audit";
import { getWorkspaceFinancialSettings } from "@/lib/db/workspace-settings";
import type {
  WorkspaceRecord,
  FiscalYearRecord,
  MemberRecord,
  AuditLogRecord,
} from "@/lib/db/indexed-db";

type Section =
  | "dashboard"
  | "members"
  | "contributions"
  | "loans"
  | "distribution"
  | "audit"
  | "settings";
type LoanRow = {
  loan: {
    id: string;
    memberId: string;
    status: string;
    principalMinor: number;
    interestMinor: number;
    totalDueMinor: number;
    termMonths: number;
    createdAt: string;
  };
  memberName: string;
  paidMinor: number;
  remainingMinor: number;
};
type PendingAction = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  execute: () => Promise<void>;
  onCancel?: () => void;
};
type TierOverviewItem = {
  tier: string;
  displayName: string;
  enabled: boolean;
  loanEligible: boolean;
  maxHeadsPerMember: number | null;
  memberCount: number;
};

const tabs: {
  id: Section;
  label: string;
  icon: typeof Landmark;
  path: string;
}[] = [
  {
    id: "dashboard",
    label: "Overview & Treasury",
    icon: Landmark,
    path: "/dashboard",
  },
  {
    id: "contributions",
    label: "Contributions Ledger",
    icon: Wallet,
    path: "/payments",
  },
  { id: "loans", label: "Loans & Repayments", icon: HandCoins, path: "/loans" },
  { id: "members", label: "Members & Tiers", icon: Users, path: "/members" },
  {
    id: "distribution",
    label: "Sinking Fund Distribution",
    icon: CircleDollarSign,
    path: "/distribution",
  },
  {
    id: "audit",
    label: "Group Rules & Audit Trail",
    icon: ShieldCheck,
    path: "/audit",
  },
];
const today = () => new Date().toISOString().slice(0, 10);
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
  const namedYear = storedName.match(/^(?:FY\\s*)?(\\d{2}|\\d{4})$/i)?.[1];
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
  "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 hover:shadow disabled:cursor-not-allowed disabled:opacity-50";
const secondary =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const card =
  "rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_12px_rgba(15,23,42,.035)]";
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
              : "dashboard";

export default function AdminWorkspaceConsole({
  section = "dashboard",
}: {
  section?: Section;
}) {
  const [activeSection, setActiveSection] = useState<Section>(section);
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([]);
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const [workspaceId, setWorkspaceId] = useState("");
  const [years, setYears] = useState<FiscalYearRecord[]>([]);
  const [yearId, setYearId] = useState("");
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [summary, setSummary] = useState<{
    totalDueMinor: number;
    totalPaidMinor: number;
    totalRemainingMinor: number;
    members: Array<{
      memberId: string;
      memberName: string;
      dueMinor: number;
      paidMinor: number;
      remainingMinor: number;
    }>;
  } | null>(null);
  const [loans, setLoans] = useState<LoanRow[]>([]);
  const [tierOverview, setTierOverview] = useState<TierOverviewItem[]>([]);
  const [audit, setAudit] = useState<AuditLogRecord[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
  const [memberName, setMemberName] = useState("");
  const [heads, setHeads] = useState("1");
  const [memberTier, setMemberTier] = useState<"bronze" | "silver" | "gold">(
    "bronze",
  );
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
  const [fiscalYearStartsOn, setFiscalYearStartsOn] = useState(sunday());
  const [fiscalYearEndsOn, setFiscalYearEndsOn] = useState(() => {
    const [year, month, day] = sunday().split("-").map(Number);
    const start = new Date(Date.UTC(year, month - 1, day));
    start.setUTCFullYear(start.getUTCFullYear() + 1);
    start.setUTCDate(start.getUTCDate() - 1);
    return start.toISOString().slice(0, 10);
  });
  const [fiscalYearDistributionOn, setFiscalYearDistributionOn] = useState(
    () => {
      const [year, month, day] = sunday().split("-").map(Number);
      const end = new Date(Date.UTC(year, month - 1, day));
      end.setUTCFullYear(end.getUTCFullYear() + 1);
      end.setUTCDate(end.getUTCDate() - 1);
      return nextSundayAfter(end.toISOString().slice(0, 10));
    },
  );
  const [rate, setRate] = useState("50");
  const [interest, setInterest] = useState("5");

  const workspace = workspaces.find((item) => item.id === workspaceId);
  const navigationRef = useRef<HTMLElement>(null);
  const navigationMeasureRef = useRef<HTMLDivElement>(null);
  const [visibleNavigationCount, setVisibleNavigationCount] = useState(
    tabs.length + 1,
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
  const selectedContributionMember = activeMembers.find(
    (member) => member.id === memberId,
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
    if (busy || !pendingAction) return;
    pendingAction.onCancel?.();
    setPendingAction(null);
  };
  const executePendingAction = async () => {
    if (!pendingAction || busy) return;
    const action = pendingAction;
    const succeeded = await run(action.execute);
    if (!succeeded) action.onCancel?.();
    setPendingAction(null);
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
  const navigate = (next: Section) => {
    setActiveSection(next);
    const target =
      next === "settings"
        ? "/settings"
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
    const handleWorkspaceChange = () => {
      const nextId = localStorage.getItem("sfm-workspace-id") ?? "";
      if (nextId === workspaceId) return;
      setWorkspaceId(nextId);
      setYears([]);
      setMembers([]);
      setSummary(null);
      setLoans([]);
      setTierOverview([]);
      setAudit([]);
      void listWorkspaces().then(setWorkspaces);
      if (nextId) void run(() => refresh(nextId));
    };
    window.addEventListener("sfm-workspace-change", handleWorkspaceChange);
    return () =>
      window.removeEventListener("sfm-workspace-change", handleWorkspaceChange);
  }, [workspaceId, refresh, run]);

  useEffect(() => {
    if (!workspaceId || !yearId) {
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
  }, [workspaceId, yearId, week]);

  useEffect(() => {
    if (!workspaceId || !yearId) return;
    let cancelled = false;
    void Promise.all([
      getWeeklyContributionSummary(workspaceId, yearId, week),
      getLoanPortfolio(workspaceId, yearId),
      getAuditHistory(workspaceId, { fiscalYearId: yearId, limit: 50 }),
      getWorkspaceFinancialSettings(workspaceId),
      getFiscalYearConfiguration(workspaceId, yearId),
    ])
      .then(
        ([
          collectionSummary,
          portfolio,
          history,
          settings,
          fyConfiguration,
        ]) => {
          if (cancelled) return;
          setSummary(collectionSummary);
          setLoans(portfolio);
          setAudit(history.items);
          setRate(String(settings.weeklyContributionPerHeadMinor / 100));
          setInterest(String(settings.loanMonthlyInterestRatePercent));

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
                  configTier?.settings.displayName ??
                  displayName,
                enabled:
                  configTier?.settings.enabled ?? groupTier?.enabled ?? true,
                loanEligible:
                  configTier?.settings.loanEligible ??
                  groupTier?.loanEligible ??
                  true,
                maxHeadsPerMember:
                  configTier?.settings.maxHeadsPerMember ??
                  groupTier?.maxHeadsPerMember ??
                  null,
                memberCount: assignedCount,
              };
            },
          );
          setTierOverview(computedTiers);
        },
      )
      .catch((cause) => {
        if (!cancelled)
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load group records.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, yearId, week, members]);

  useEffect(() => {
    if (!showLoanModal || !workspaceId || !yearId || !loanMember) {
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
  }, [showLoanModal, workspaceId, yearId, loanMember]);

  const openLoanHistory = async (item: LoanRow) => {
    if (!workspace || !year) return;
    try {
      const history = await getLoanRepaymentHistory(
        workspace.id,
        year.id,
        item.loan.id,
      );
      setLoanHistory(history);
      setHistoryLoan(item);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to load repayment history.",
      );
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
    const currentPeriod = await getWeeklyContributionSummary(
      workspace.id,
      year.id,
      week,
    );
    const history: Awaited<ReturnType<typeof getContributionHistory>>["items"] =
      [];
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
      "Member ID",
      "Member Name",
      "Tier",
      "Allocated Heads",
      "Period Due (PHP)",
      "Period Paid (PHP)",
      "Total FY Contributions (PHP)",
    ];
    const rows = currentPeriod.members.map((line) => {
      const member = members.find((item) => item.id === line.memberId);
      return [
        escapeCsv(line.memberId),
        escapeCsv(line.memberName),
        escapeCsv(member?.tier ?? "—"),
        String(line.allocatedHeads),
        (line.dueMinor / 100).toFixed(2),
        (line.paidMinor / 100).toFixed(2),
        ((fiscalYearTotals.get(line.memberId) ?? 0) / 100).toFixed(2),
      ].join(",");
    });
    const csv = [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download =
      workspace.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-") +
      "-monthly-report-" +
      new Date().toISOString().slice(0, 7) +
      ".csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("Monthly CSV ledger report downloaded.");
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
    const snapshot = await exportWorkspaceBackup(workspace.id);
    await uploadWorkspaceBackupToDrive(
      driveAccessToken,
      snapshot,
      workspace.name,
    );
    setMessage(
      "A complete backup of " + workspace.name + " was saved to Google Drive.",
    );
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
      confirmLabel: "Register member",
      execute: async () => {
        const requestedHeads = Number(heads);
        if (
          !Number.isSafeInteger(requestedHeads) ||
          requestedHeads < 1 ||
          requestedHeads > 10000
        ) {
          throw new Error(
            "Allocated heads must be a whole number from 1 to 10,000.",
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
            "Allocated heads exceed the selected " +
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
            "Member saved, but the fiscal-year tier/head assignment failed: " +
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
      setError("Enter a valid contribution amount.");
      return;
    }
    requestConfirmation({
      title: "Record this contribution?",
      description:
        "Record ₱" +
        (amountMinor / 100).toFixed(2) +
        " from " +
        selectedContributionMember.name +
        " for the week of " +
        week +
        "?",
      confirmLabel: "Record contribution",
      execute: async () => {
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
        setMessage("Contribution recorded successfully.");
      },
    });
  };
  const createLoanRecord = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspace || !year) return;
    if (!Number.isSafeInteger(requestedLoanMinor) || requestedLoanMinor <= 0) {
      setError("Enter a valid principal amount.");
      return;
    }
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
      execute: async () => {
        const created = await createLoan(
          workspace.id,
          year.id,
          loanMember,
          requestedLoanMinor,
          Number(term),
        );
        setShowLoanModal(false);
        setMessage(
          "Loan created. Total payable: " +
            money(created.totalDueMinor, workspace.currency),
        );
        await reload();
      },
    });
  };
  const recordRepayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!workspace || !year || !selectedRepaymentLoan) return;
    const repayMinor = parseMinorAmount(repayAmount);
    if (!Number.isSafeInteger(repayMinor) || repayMinor <= 0) {
      setError("Enter a valid repayment amount.");
      return;
    }
    requestConfirmation({
      title: "Record this loan repayment?",
      description:
        "Record a repayment of ₱" +
        (repayMinor / 100).toFixed(2) +
        " from " +
        selectedRepaymentLoan.memberName +
        "?",
      confirmLabel: "Record repayment",
      execute: async () => {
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
        setMessage("Loan repayment recorded.");
      },
    });
  };

  const deleteGroup = async () => {
    if (!workspace || deleteConfirmation !== workspace.name) return;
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
    const fiscalYearName = "FY " + fiscalYearYear.slice(-2);
    requestConfirmation({
      title: "Create fiscal year " + fiscalYearName + "?",
      description:
        "Create a fiscal year from " +
        fiscalYearStartsOn +
        " to " +
        fiscalYearEndsOn +
        " with sinking fund distribution on " +
        fiscalYearDistributionOn +
        " for " +
        workspace.name +
        ". It will be saved as a draft. Activate it before registering members or starting group activity.",
      confirmLabel: "Create fiscal year",
      onCancel: () => setShowFiscalYearModal(true),
      execute: async () => {
        const created = await createFiscalYearRecord();
        await refresh(workspace.id, created.id);
        setShowFiscalYearModal(false);
        setMessage(
          created.status === "active"
            ? "Fiscal year created and activated."
            : "Draft fiscal year created. Activate it before starting group activity.",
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
    const fiscalYearName = "FY " + fiscalYearYear.slice(-2);
    if (
      years.some((item) => item.startsOn === startsOn && item.endsOn === endsOn)
    )
      throw new Error(
        "A fiscal year with these dates already exists in this group.",
      );
    if (years.some((item) => fiscalYearLabel(item) === fiscalYearName))
      throw new Error(
        fiscalYearName +
          " already exists in this group. Choose a start date in a different calendar year.",
      );
    const created = await createFiscalYearInDb(workspace.id, {
      name: fiscalYearName,
      startsOn,
      endsOn,
      distributionOn,
      activate: false,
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
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 shadow-[0_1px_5px_rgba(15,23,42,.035)] backdrop-blur-xl">
        <div className="mx-auto w-full max-w-[90rem] px-4 sm:px-6 xl:px-8">
          <div className="flex flex-col gap-3 py-3.5 xl:flex-row xl:items-center xl:justify-between xl:gap-6">
            <div className="flex shrink-0 items-center gap-3">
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
                  <h1 className="whitespace-nowrap text-lg font-bold tracking-tight text-slate-900">
                    Sinking Fund Monitoring
                  </h1>
                  <span className="hidden shrink-0 whitespace-nowrap rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500 sm:inline-flex">
                    TREASURY CONSOLE
                  </span>
                </div>
                <p className="whitespace-nowrap text-xs text-slate-500">
                  Custodian Treasury Console · Philippine Peso (₱ PHP) Only
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-start gap-2 xl:flex-nowrap xl:justify-end">
              <div className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
                {workspaces.some((item) => !item.isArchived) && (
                  <>
                    <span className="hidden px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 sm:inline">
                      Group
                    </span>
                    <TailwindDropdown
                      ariaLabel="Sinking Fund Group"
                      value={workspaceId}
                      onChange={setWorkspaceId}
                      options={workspaces
                        .filter((item) => !item.isArchived)
                        .map((item) => ({ value: item.id, label: item.name }))}
                      className="min-w-44 max-w-56"
                    />
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    setMessage("");
                    setShowGroupSetup(true);
                  }}
                  className="inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  <Plus size={14} />
                  <span className="hidden sm:inline">New Group</span>
                  <span className="sm:hidden">New</span>
                </button>
              </div>

              {workspace && years.length > 0 && (
                <div className="flex shrink-0 items-center gap-2">
                  <TailwindDropdown
                    ariaLabel="Fiscal year"
                    value={yearId}
                    onChange={setYearId}
                    options={years.map((item) => ({
                      value: item.id,
                      label: fiscalYearLabel(item) + " · " + item.status,
                    }))}
                    placeholder="Select fiscal year"
                    className="min-w-36"
                  />
                  {years.find((item) => item.status === "active") && (
                    <div className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                      <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
                      {fiscalYearLabel(years.find((item) => item.status === "active")!)}{" "}
                      · Active
                    </div>
                  )}
                </div>
              )}

              {workspace && year && (
                <button
                  type="button"
                  className={secondary + " min-h-10 shrink-0 whitespace-nowrap"}
                  disabled={busy}
                  onClick={() => void run(exportMonthlyReport)}
                >
                  <FileText size={15} /> Export Monthly Report
                </button>
              )}

              {workspace && (
                <details className="relative shrink-0">
                  <summary
                    className={`${secondary} min-h-10 w-auto whitespace-nowrap cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
                  >
                    <Download size={15} /> Local &amp; Cloud Backup{" "}
                    <ChevronDown size={14} />
                  </summary>
                  <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/10">
                    <button
                      type="button"
                      className={secondary + " w-full justify-start"}
                      disabled={busy}
                      onClick={() => void run(downloadBackup)}
                    >
                      <Download size={15} /> Download backup
                    </button>
                    <label
                      className={
                        secondary +
                        " mt-2 flex w-full cursor-pointer justify-start"
                      }
                    >
                      <FileUp size={15} /> Restore backup
                      <input
                        type="file"
                        accept=".json,application/json"
                        className="sr-only"
                        disabled={busy}
                        onChange={(event) => {
                          const selectedFile = event.currentTarget.files?.[0];
                          if (selectedFile)
                            void restoreFromDevice(selectedFile);
                          event.currentTarget.value = "";
                        }}
                      />
                    </label>
                    <div className="my-2 border-t border-slate-100" />
                    {driveAccessToken ? (
                      <>
                        <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                          <Cloud size={15} /> Google Drive connected
                        </div>
                        <button
                          type="button"
                          className={secondary + " mt-2 w-full justify-start"}
                          disabled={busy}
                          onClick={() => void run(backupToDrive)}
                        >
                          <Cloud size={15} /> Back up to Google Drive
                        </button>
                        <button
                          type="button"
                          className={secondary + " mt-2 w-full justify-start"}
                          disabled={busy || driveBackupsLoading}
                          onClick={() => void refreshDriveBackups()}
                        >
                          <RefreshCw
                            size={15}
                            className={
                              driveBackupsLoading ? "animate-spin" : ""
                            }
                          />{" "}
                          Find Drive backups
                        </button>
                        {driveBackups.map((backupFile) => (
                          <button
                            key={backupFile.id}
                            type="button"
                            className={
                              secondary + " mt-2 w-full justify-start truncate"
                            }
                            disabled={busy}
                            onClick={() => void restoreFromDrive(backupFile)}
                          >
                            <FileUp size={14} />{" "}
                            <span className="truncate">{backupFile.name}</span>
                          </button>
                        ))}
                        <p className="mt-2 px-1 text-[11px] text-slate-400">
                          Connected as {driveEmail || "Google account"}
                        </p>
                      </>
                    ) : (
                      <button
                        type="button"
                        className={secondary + " w-full justify-start"}
                        disabled={busy || driveConnecting}
                        onClick={() => void connectDrive()}
                      >
                        <span className="flex size-5 items-center justify-center rounded-full bg-white text-sm font-bold shadow-sm">
                          <span className="bg-gradient-to-br from-blue-600 via-green-600 to-yellow-500 bg-clip-text text-transparent">
                            G
                          </span>
                        </span>
                        {driveConnecting
                          ? "Connecting…"
                          : "Connect Google Drive"}
                      </button>
                    )}
                  </div>
                </details>
              )}
            </div>
          </div>
          <nav
            ref={navigationRef}
            aria-label="Main navigation"
            className="-mb-px relative flex min-w-0 items-center gap-1 overflow-visible"
          >
            {workspace
              ? (() => {
                  const navigationOrder: Section[] = [
                    "dashboard",
                    "members",
                    "contributions",
                    "loans",
                    "distribution",
                    "audit",
                  ];
                  const navigationTabs = navigationOrder
                    .map((id) => tabs.find((tab) => tab.id === id))
                    .filter((tab): tab is (typeof tabs)[number] =>
                      Boolean(tab),
                    );
                  const items = [
                    ...navigationTabs.map((tab) => ({ id: tab.id, tab })),
                    { id: "demo-space", tab: null },
                  ];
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
                          <a
                            key="demo-space"
                            href="/demo-space"
                            aria-label="Open Demo Space"
                            className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 border-transparent px-3 py-3.5 text-sm font-medium text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-800 sm:px-4"
                          >
                            <FlaskConical
                              size={16}
                              className="text-slate-400"
                            />
                            Demo Space
                          </a>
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
                                  <a
                                    key="demo-space"
                                    href="/demo-space"
                                    className="flex min-h-10 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                                  >
                                    <FlaskConical
                                      size={16}
                                      className="text-slate-400"
                                    />
                                    Demo Space
                                  </a>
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
                          data-nav-measure
                          className="inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 py-3.5 text-sm font-medium sm:px-4"
                        >
                          <FlaskConical size={16} />
                          Demo Space
                        </span>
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
              : tabs
                  .filter((tab) => tab.id === "settings")
                  .map((tab) => navButton(tab))}
          </nav>
        </div>
      </header>

      <main
        className={
          "sfm-app-main mx-auto w-full max-w-[90rem] px-4 py-6 sm:px-6 xl:px-8 " +
          (!workspace && activeSection !== "settings"
            ? "flex items-center justify-center"
            : "space-y-6")
        }
      >
        {!initialLoadComplete && activeSection !== "settings" && (
          <section
            className={
              card +
              " mx-auto flex max-w-3xl items-center justify-center gap-3 px-6 py-14 text-sm text-slate-500"
            }
            role="status"
          >
            <span className="size-5 animate-spin rounded-full border-2 border-slate-200 border-t-emerald-600" />
            Loading your Sinking Fund Groups…
          </section>
        )}

        {initialLoadComplete && !workspace && activeSection !== "settings" && (
          <section
            className={
              card + " mx-auto max-w-3xl px-6 py-14 text-center sm:px-10"
            }
          >
            <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
              <Landmark size={30} />
            </div>
            <p className="mt-5 text-xs font-bold uppercase tracking-[.18em] text-emerald-700">
              Your treasury starts here
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">
              Create your first Sinking Fund Group
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-500">
              Set the group&apos;s capacity, contribution rules, loan policies,
              and membership tiers. Your group&apos;s financial records will
              remain in this browser.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                className={primary}
                onClick={() => setShowGroupSetup(true)}
              >
                <Plus size={16} /> New Sinking Fund Group
              </button>
              <a href="/demo-space" className={secondary}>
                <FlaskConical size={16} /> Explore Demo Space
              </a>
            </div>
          </section>
        )}

        {!workspace && activeSection === "settings" && (
          <div className="space-y-6 animate-content-enter">
            <PageHeading
              eyebrow="Control center"
              title="Settings"
              subtitle="Application-wide preferences are separate from the rules of each Sinking Fund Group."
            />
            <section className={card + " overflow-hidden"}>
              <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50 px-5 py-5 sm:px-6">
                <span className="flex size-11 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                  <Settings2 size={20} />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-sky-700">
                    Application-wide
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-slate-950">
                    App Settings
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    Preferences for this installation in the current browser.
                  </p>
                </div>
              </div>
              <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6">
                <div className="rounded-xl border border-slate-100 p-4">
                  <div className="flex items-center gap-2 text-slate-700">
                    <Landmark size={16} />
                    <p className="text-sm font-bold">Application preferences</p>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    General display preferences and shared application behavior
                    belong here. Group contribution and loan policies remain
                    separate.
                  </p>
                  <span className="mt-3 inline-flex rounded-lg bg-slate-100 px-2.5 py-1.5 text-[10px] font-semibold text-slate-600">
                    Preference controls planned
                  </span>
                </div>
                <div className="rounded-xl border border-slate-100 p-4">
                  <div className="flex items-center gap-2 text-slate-700">
                    <Download size={16} />
                    <p className="text-sm font-bold">
                      Browser data & global backup
                    </p>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    Group records are stored in this browser. All-groups backup
                    and restore are planned; create a group to access its
                    individual backup.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="inline-flex rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10px] font-semibold text-amber-800">
                      All-groups backup/restore planned
                    </span>
                    <a
                      href="/demo-space"
                      className="inline-flex rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      Manage Demo Space
                    </a>
                  </div>
                </div>
              </div>
              <div className="mx-5 mb-5 rounded-xl border border-sky-100 bg-sky-50/70 px-4 py-3 sm:mx-6 sm:mb-6">
                <p className="text-xs leading-5 text-sky-950">
                  <strong>Data ownership:</strong> Financial records stay in
                  this browser&apos;s IndexedDB. There is no hosted financial
                  database or application login. Anyone with access to this
                  browser profile may be able to access its data.
                </p>
              </div>
            </section>
            <section className={card + " p-5 sm:p-6"}>
              <EmptyState
                title="No Sinking Fund Group selected"
                description="Create a group to access its contribution, loan, membership tier, backup, archive, and deletion settings."
              />
            </section>
          </div>
        )}
        {workspace && (
          <>
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_2px_12px_rgba(15,23,42,.035)]">
              <div className="flex flex-col gap-4 p-5 sm:p-6">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[.14em] text-emerald-700">
                  <span>Custodian Treasury Overview</span>
                  <span className="text-slate-300">•</span>
                  <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold tracking-normal text-emerald-800">
                    {collectionWeekHeading(week, collectionWeekNumber)}
                  </span>
                  {workspace.isSample === true && (
                    <span className="ml-1 inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[9px] font-bold tracking-wide text-emerald-800">
                      <FlaskConical size={11} /> Demo environment
                    </span>
                  )}
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-[1.7rem]">
                    {workspace.name}
                  </h2>
                  <p className="mt-2 text-sm text-slate-500">
                    {money(
                      Math.round((Number(rate) || 0) * 100),
                      workspace.currency,
                    )}{" "}
                    / head
                    <span className="mx-2 text-slate-300">•</span>
                    Weekly (Sunday-start)
                    <span className="mx-2 text-slate-300">•</span>
                    {interest}% Monthly Flat/Simple
                    <span className="mx-2 text-slate-300">•</span>
                    {year
                      ? fiscalYearLabel(year) + " · " + year.status
                      : "No fiscal year selected"}
                  </p>
                </div>
                {activeSection === "dashboard" && (
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      className={
                        primary + " min-h-11 rounded-lg px-3.5 shadow-none"
                      }
                      disabled={busy || year?.status !== "active"}
                      onClick={() =>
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
                              result.membersUpdated +
                                " member balances generated.",
                            );
                          },
                        })
                      }
                    >
                      <RefreshCw size={15} /> Bulk Generate Weekly Dues
                    </button>
                    <button
                      type="button"
                      className={
                        secondary + " min-h-11 rounded-lg px-3.5 shadow-none"
                      }
                      disabled={
                        busy ||
                        year?.status !== "active" ||
                        !activeMembers.length
                      }
                      onClick={() => {
                        setMemberId(activeMembers[0]?.id ?? "");
                        setAmount("");
                        setShowContributionModal(true);
                      }}
                    >
                      <Plus size={15} /> Record Contribution
                    </button>
                    <button
                      type="button"
                      className={
                        secondary + " min-h-11 rounded-lg px-3.5 shadow-none"
                      }
                      disabled={
                        busy ||
                        year?.status !== "active" ||
                        !activeMembers.length
                      }
                      onClick={() => {
                        setLoanMember("");
                        setLoanAmount("500");
                        setTerm("1");
                        setShowLoanModal(true);
                      }}
                    >
                      <HandCoins size={15} /> New Loan Application
                    </button>
                  </div>
                )}
              </div>
            </section>
            {activeSection !== "settings" && !hasActiveFiscalYear && (
              <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
                <p>
                  <strong>Fiscal year required.</strong>{" "}
                  {years.length
                    ? "Activate a fiscal year before registering members or managing contributions, loans, and repayments."
                    : "Create and activate your first fiscal year before registering members or managing contributions, loans, and repayments."}
                </p>
                <button
                  type="button"
                  className={secondary + " shrink-0"}
                  onClick={() =>
                    years.length
                      ? navigate("dashboard")
                      : setShowFiscalYearModal(true)
                  }
                >
                  {years.length ? "Manage fiscal years" : "Create fiscal year"}
                </button>
              </div>
            )}
            {activeSection !== "settings" &&
              hasActiveFiscalYear &&
              year?.status !== "active" && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
                  The selected fiscal year is not active. Choose the active
                  fiscal year from the selector above to manage contributions,
                  loans, and repayments.
                </div>
              )}
            {activeSection === "dashboard" && (
              <div className="space-y-5 animate-content-enter">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <MetricCard
                    label="Active members"
                    value={String(activeMembers.length)}
                    note={members.length + " registered in this group"}
                    icon={<Users size={19} />}
                    tone="emerald"
                  />
                  <MetricCard
                    label="Collected this period"
                    value={
                      summary
                        ? money(summary.totalPaidMinor, workspace.currency)
                        : "—"
                    }
                    note={
                      summary
                        ? money(summary.totalDueMinor, workspace.currency) +
                          " due this period"
                        : "Select an active fiscal year"
                    }
                    icon={<Wallet size={19} />}
                    tone="blue"
                  />
                  <MetricCard
                    label="Remaining collection"
                    value={
                      summary
                        ? money(summary.totalRemainingMinor, workspace.currency)
                        : "—"
                    }
                    note={
                      summary
                        ? collectionProgress + "% collected so far"
                        : "No collection summary"
                    }
                    icon={<ArrowDownRight size={19} />}
                    tone="amber"
                  />
                  <MetricCard
                    label="Outstanding loans"
                    value={money(outstandingLoanMinor, workspace.currency)}
                    note={activeLoans.length + " active loan(s)"}
                    icon={<HandCoins size={19} />}
                    tone="violet"
                  />
                </div>
                <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
                  <section className={card + " overflow-hidden"}>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                      <div>
                        <h3 className="font-bold text-slate-900">
                          Weekly collection progress
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          Payments recorded against the selected collection
                          period.
                        </p>
                      </div>
                      <span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
                        {collectionProgress}% collected
                      </span>
                    </div>
                    <div className="p-5">
                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <p className="text-xs text-slate-500">Collected</p>
                          <p className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
                            {summary
                              ? money(
                                  summary.totalPaidMinor,
                                  workspace.currency,
                                )
                              : "—"}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-slate-500">Total due</p>
                          <p className="mt-1 text-lg font-semibold text-slate-700">
                            {summary
                              ? money(summary.totalDueMinor, workspace.currency)
                              : "—"}
                          </p>
                        </div>
                      </div>
                      <div className="mt-5 h-3 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-[width] duration-500"
                          style={{ width: collectionProgress + "%" }}
                        />
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-slate-50 p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Paid members
                          </p>
                          <p className="mt-1 text-lg font-bold text-slate-900">
                            {summary?.members.filter(
                              (item) => item.remainingMinor === 0,
                            ).length ?? 0}
                          </p>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-3">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            With balance
                          </p>
                          <p className="mt-1 text-lg font-bold text-slate-900">
                            {summary?.members.filter(
                              (item) => item.remainingMinor > 0,
                            ).length ?? 0}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={primary + " mt-5"}
                        onClick={() => navigate("contributions")}
                      >
                        Open contributions ledger <ArrowUpRight size={15} />
                      </button>
                    </div>
                  </section>
                  <section className={card + " overflow-hidden"}>
                    <div className="border-b border-slate-100 px-5 py-4">
                      <h3 className="font-bold text-slate-900">
                        Treasury snapshot
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        Live figures from this group&apos;s records.
                      </p>
                    </div>
                    <div className="divide-y divide-slate-100">
                      <SnapshotRow
                        label="Active loans"
                        value={String(activeLoans.length)}
                      />
                      <SnapshotRow
                        label="Outstanding loan balance"
                        value={money(outstandingLoanMinor, workspace.currency)}
                      />
                      <SnapshotRow
                        label="Members with collection balance"
                        value={String(
                          summary?.members.filter(
                            (item) => item.remainingMinor > 0,
                          ).length ?? 0,
                        )}
                      />
                      <SnapshotRow
                        label="Total registered members"
                        value={String(members.length)}
                      />
                    </div>
                    <div className="m-4 rounded-xl border border-emerald-100 bg-emerald-50/70 p-3.5">
                      <p className="text-xs font-semibold text-emerald-900">
                        Financial data stays group-specific
                      </p>
                      <p className="mt-1 text-xs leading-5 text-emerald-800">
                        Switching groups changes the records shown here; it does
                        not combine their balances.
                      </p>
                    </div>
                  </section>
                </div>
                <section className={card + " overflow-hidden"}>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                    <div>
                      <h3 className="font-bold text-slate-900">
                        Collection follow-up
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        Members with the largest remaining balance for the
                        selected collection week.
                      </p>
                    </div>
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => navigate("contributions")}
                    >
                      Open full ledger <ArrowUpRight size={14} />
                    </button>
                  </div>
                  {summary?.members.filter((item) => item.remainingMinor > 0)
                    .length ? (
                    <div className="divide-y divide-slate-100">
                      {[...summary.members]
                        .filter((item) => item.remainingMinor > 0)
                        .sort((a, b) => b.remainingMinor - a.remainingMinor)
                        .slice(0, 5)
                        .map((item) => (
                          <div
                            key={item.memberId}
                            className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-slate-800">
                                {item.memberName}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                Paid {money(item.paidMinor, workspace.currency)}{" "}
                                of {money(item.dueMinor, workspace.currency)}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <div className="text-right">
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                  Remaining
                                </p>
                                <p className="mt-0.5 text-sm font-bold tabular-nums text-amber-700">
                                  {money(
                                    item.remainingMinor,
                                    workspace.currency,
                                  )}
                                </p>
                              </div>
                              <button
                                type="button"
                                className={secondary + " !px-3 !py-2 text-xs"}
                                disabled={busy || year?.status !== "active"}
                                onClick={() => {
                                  setMemberId(item.memberId);
                                  setAmount("");
                                  setShowContributionModal(true);
                                }}
                              >
                                Record
                              </button>
                            </div>
                          </div>
                        ))}
                    </div>
                  ) : (
                    <EmptyState
                      title={
                        summary
                          ? "All caught up"
                          : "Collection data unavailable"
                      }
                      description={
                        summary
                          ? "There are no outstanding member balances for this collection week."
                          : "Select a fiscal year to view collection follow-ups."
                      }
                    />
                  )}
                </section>
                <section className={card + " overflow-hidden"}>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                    <div>
                      <h3 className="font-bold text-slate-900">
                        Fiscal year management
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        Create, activate, or close this group&apos;s fiscal
                        years.
                      </p>
                    </div>
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => setShowFiscalYearModal(true)}
                    >
                      <Plus size={15} /> Create fiscal year
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {years.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {fiscalYearLabel(item)}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {formalDate(item.startsOn)} –{" "}
                            {formalDate(item.endsOn)}
                            <span className="mt-1 block text-xs font-medium text-emerald-700">
                              Distribution:{" "}
                              {item.distributionOn
                                ? formalDate(item.distributionOn)
                                : "Not set"}
                            </span>
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusPill value={item.status} />
                          {item.status === "draft" ? (
                            <>
                              <button
                                type="button"
                                className={secondary}
                                disabled={busy}
                                onClick={() =>
                                  requestConfirmation({
                                    title:
                                      "Activate " + fiscalYearLabel(item) + "?",
                                    description:
                                      "Make " +
                                      fiscalYearLabel(item) +
                                      " the active fiscal year for " +
                                      workspace.name +
                                      "? Contributions and loans can then be recorded under it.",
                                    confirmLabel: "Activate year",
                                    execute: async () => {
                                      await activateFiscalYear(
                                        workspace.id,
                                        item.id,
                                      );
                                      await refresh(workspace.id, item.id);
                                      setMessage("Fiscal year activated.");
                                    },
                                  })
                                }
                              >
                                Activate
                              </button>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                                disabled={busy}
                                onClick={() =>
                                  requestConfirmation({
                                    title:
                                      "Delete draft " +
                                      fiscalYearLabel(item) +
                                      "?",
                                    description:
                                      "Permanently delete this fiscal year and its contributions, loans, repayments, tier settings, and member assignments? This cannot be undone.",
                                    confirmLabel: "Delete fiscal year",
                                    destructive: true,
                                    execute: async () => {
                                      await deleteFiscalYear(
                                        workspace.id,
                                        item.id,
                                      );
                                      await refresh(workspace.id);
                                      setMessage("Draft fiscal year deleted.");
                                    },
                                  })
                                }
                              >
                                <Trash2 size={14} /> Delete
                              </button>
                            </>
                          ) : item.status === "active" ? (
                            <button
                              type="button"
                              className={secondary}
                              disabled={busy}
                              onClick={() =>
                                requestConfirmation({
                                  title: "Close " + fiscalYearLabel(item) + "?",
                                  description:
                                    "Close this fiscal year? New contributions and loans will be blocked, while its financial history will be retained.",
                                  confirmLabel: "Close fiscal year",
                                  execute: async () => {
                                    await closeFiscalYear(
                                      workspace.id,
                                      item.id,
                                    );
                                    await reload();
                                    setMessage("Fiscal year closed.");
                                  },
                                })
                              }
                            >
                              Close year
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                              disabled={busy}
                              onClick={() =>
                                requestConfirmation({
                                  title:
                                    "Delete closed " +
                                    fiscalYearLabel(item) +
                                    "?",
                                  description:
                                    "Permanently delete this closed fiscal year and its contributions, loans, repayments, tier settings, and member assignments? This cannot be undone.",
                                  confirmLabel: "Delete fiscal year",
                                  destructive: true,
                                  execute: async () => {
                                    await deleteFiscalYear(
                                      workspace.id,
                                      item.id,
                                    );
                                    await refresh(workspace.id);
                                    setMessage("Closed fiscal year deleted.");
                                  },
                                })
                              }
                            >
                              <Trash2 size={14} /> Delete
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {!years.length && (
                      <EmptyState
                        title="No fiscal years yet"
                        description="Create the first fiscal year to begin recording contributions and loans."
                      />
                    )}
                  </div>
                </section>
              </div>
            )}

            {activeSection === "contributions" && (
              <div className="space-y-5 animate-content-enter">
                <PageHeading
                  eyebrow="Collection management"
                  title="Contributions Ledger"
                  subtitle="Track weekly dues, partial payments, and remaining balances for the selected group."
                  actions={
                    <>
                      <button
                        type="button"
                        className={secondary}
                        disabled={busy || year?.status !== "active"}
                        onClick={() =>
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
                              setMessage(
                                result.membersUpdated +
                                  " member balances generated.",
                              );
                            },
                          })
                        }
                      >
                        Generate remaining dues
                      </button>
                      <button
                        type="button"
                        className={primary}
                        disabled={
                          !activeMembers.length || year?.status !== "active"
                        }
                        onClick={() => {
                          setMemberId(activeMembers[0]?.id ?? "");
                          setAmount("");
                          setShowContributionModal(true);
                        }}
                      >
                        <Plus size={15} /> Record contribution
                      </button>
                    </>
                  }
                />
                <div className="grid gap-4 sm:grid-cols-3">
                  <MetricCard
                    label="Total due"
                    value={
                      summary
                        ? money(summary.totalDueMinor, workspace.currency)
                        : "—"
                    }
                    icon={<FileText size={18} />}
                    tone="blue"
                  />
                  <MetricCard
                    label="Collected"
                    value={
                      summary
                        ? money(summary.totalPaidMinor, workspace.currency)
                        : "—"
                    }
                    icon={<ArrowUpRight size={18} />}
                    tone="emerald"
                  />
                  <MetricCard
                    label="Remaining"
                    value={
                      summary
                        ? money(summary.totalRemainingMinor, workspace.currency)
                        : "—"
                    }
                    icon={<ArrowDownRight size={18} />}
                    tone="amber"
                  />
                </div>
                <section className={card}>
                  <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 px-5 py-4">
                    <div>
                      <h3 className="font-bold text-slate-900">
                        Collection period
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        Choose the Sunday collection week and payment date.
                      </p>
                    </div>
                    <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-2">
                      <label className="text-xs font-semibold text-slate-600">
                        Collection week
                        <TailwindDatePicker
                          value={week}
                          onChange={setSelectedWeek}
                          className={field}
                          sundayOnly
                        />
                      </label>
                      <label className="text-xs font-semibold text-slate-600">
                        Payment date
                        <TailwindDatePicker
                          value={paidAt}
                          onChange={setPaidAt}
                          className={field}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-170 text-left text-sm">
                      <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Member</th>
                          <th className="px-5 py-3 font-semibold">
                            Amount due
                          </th>
                          <th className="px-5 py-3 font-semibold">Paid</th>
                          <th className="px-5 py-3 font-semibold">Remaining</th>
                          <th className="px-5 py-3 font-semibold">Status</th>
                          <th className="px-5 py-3 text-right font-semibold">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {summary?.members.map((item) => (
                          <tr
                            key={item.memberId}
                            className="transition hover:bg-slate-50/80"
                          >
                            <td className="px-5 py-3.5 font-semibold text-slate-800">
                              {item.memberName}
                            </td>
                            <td className="px-5 py-3.5 tabular-nums">
                              {money(item.dueMinor, workspace.currency)}
                            </td>
                            <td className="px-5 py-3.5 font-medium tabular-nums text-emerald-700">
                              {money(item.paidMinor, workspace.currency)}
                            </td>
                            <td className="px-5 py-3.5 font-medium tabular-nums">
                              {money(item.remainingMinor, workspace.currency)}
                            </td>
                            <td className="px-5 py-3.5">
                              <StatusPill
                                value={
                                  item.remainingMinor === 0
                                    ? "paid"
                                    : item.paidMinor > 0
                                      ? "partial"
                                      : "unpaid"
                                }
                              />
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <button
                                type="button"
                                className="rounded-lg px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
                                disabled={
                                  item.remainingMinor === 0 ||
                                  year?.status !== "active"
                                }
                                onClick={() => {
                                  setMemberId(item.memberId);
                                  setAmount(
                                    (item.remainingMinor / 100).toFixed(2),
                                  );
                                  setShowContributionModal(true);
                                }}
                              >
                                Record payment
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!summary?.members.length && (
                    <EmptyState
                      title="No collection records for this period"
                      description="Select an active fiscal year and generate dues or record a member payment."
                    />
                  )}
                </section>
              </div>
            )}

            {activeSection === "loans" && (
              <div className="space-y-5 animate-content-enter">
                <PageHeading
                  eyebrow="Credit and repayment management"
                  title="Loans & Repayments"
                  subtitle="Release eligible member loans, record repayments, and monitor outstanding balances for the selected fiscal year."
                  actions={
                    <button
                      type="button"
                      className={primary}
                      disabled={
                        busy ||
                        year?.status !== "active" ||
                        !activeMembers.length
                      }
                      onClick={() => {
                        setLoanMember("");
                        setLoanAmount("500");
                        setTerm("1");
                        setShowLoanModal(true);
                      }}
                    >
                      <Plus size={15} /> Issue a loan
                    </button>
                  }
                />
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <MetricCard
                    label="Loans issued"
                    value={String(loans.length)}
                    note="Selected fiscal year"
                    icon={<HandCoins size={18} />}
                    tone="blue"
                  />
                  <MetricCard
                    label="Principal released"
                    value={money(
                      loans.reduce(
                        (sum, item) => sum + item.loan.principalMinor,
                        0,
                      ),
                      workspace.currency,
                    )}
                    icon={<ArrowUpRight size={18} />}
                    tone="violet"
                  />
                  <MetricCard
                    label="Total repayments"
                    value={money(
                      loans.reduce((sum, item) => sum + item.paidMinor, 0),
                      workspace.currency,
                    )}
                    icon={<ArrowDownRight size={18} />}
                    tone="emerald"
                  />
                  <MetricCard
                    label="Outstanding balance"
                    value={money(
                      loans.reduce((sum, item) => sum + item.remainingMinor, 0),
                      workspace.currency,
                    )}
                    note={activeLoans.length + " active loan(s)"}
                    icon={<Wallet size={18} />}
                    tone="amber"
                  />
                </div>
                <section className={card + " overflow-hidden"}>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                    <div>
                      <h3 className="font-bold text-slate-900">
                        Loan register
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        Only loans belonging to{" "}
                        {year
                          ? fiscalYearLabel(year)
                          : "the selected fiscal year"}{" "}
                        are shown.
                      </p>
                    </div>
                    <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                      {loans.length} record(s)
                    </span>
                  </div>
                  {loans.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[920px] text-left text-sm">
                        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                          <tr>
                            <th className="px-5 py-3 font-semibold">
                              Borrower
                            </th>
                            <th className="px-4 py-3 font-semibold">
                              Released
                            </th>
                            <th className="px-4 py-3 font-semibold">
                              Total due
                            </th>
                            <th className="px-4 py-3 font-semibold">Repaid</th>
                            <th className="px-4 py-3 font-semibold">Balance</th>
                            <th className="px-4 py-3 font-semibold">Status</th>
                            <th className="px-5 py-3 text-right font-semibold">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {loans.map((item) => (
                            <tr
                              key={item.loan.id}
                              className="hover:bg-slate-50/70"
                            >
                              <td className="px-5 py-4">
                                <p className="font-semibold text-slate-900">
                                  {item.memberName}
                                </p>
                                <p className="mt-1 text-[11px] text-slate-400">
                                  {item.loan.termMonths}-month term ·{" "}
                                  {formalDate(item.loan.createdAt.slice(0, 10))}
                                </p>
                              </td>
                              <td className="px-4 py-4 tabular-nums">
                                {money(
                                  item.loan.principalMinor,
                                  workspace.currency,
                                )}
                              </td>
                              <td className="px-4 py-4 tabular-nums">
                                {money(
                                  item.loan.totalDueMinor,
                                  workspace.currency,
                                )}
                              </td>
                              <td className="px-4 py-4 tabular-nums">
                                {money(item.paidMinor, workspace.currency)}
                              </td>
                              <td className="px-4 py-4 font-semibold tabular-nums">
                                {money(item.remainingMinor, workspace.currency)}
                              </td>
                              <td className="px-4 py-4">
                                <StatusPill value={item.loan.status} />
                              </td>
                              <td className="px-5 py-4">
                                <div className="flex justify-end gap-2">
                                  {item.loan.status === "active" && (
                                    <button
                                      type="button"
                                      className={
                                        secondary + " !px-3 !py-2 !text-xs"
                                      }
                                      disabled={
                                        busy || year?.status !== "active"
                                      }
                                      onClick={() => {
                                        setRepaymentLoanId(item.loan.id);
                                        setRepayAmount(
                                          (
                                            Math.min(
                                              item.remainingMinor,
                                              Math.round(
                                                item.loan.totalDueMinor /
                                                  item.loan.termMonths,
                                              ),
                                            ) / 100
                                          ).toFixed(2),
                                        );
                                        setPaidAt(today());
                                      }}
                                    >
                                      Record repayment
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className={
                                      secondary + " !px-3 !py-2 !text-xs"
                                    }
                                    onClick={() => void openLoanHistory(item)}
                                  >
                                    History
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-5">
                      <EmptyState
                        title="No loans recorded for this fiscal year"
                        description={
                          year?.status === "active"
                            ? "Issue a loan to an eligible member. Eligibility, tier limits, available funds, and repayment terms are checked before saving."
                            : "Activate this fiscal year before issuing loans or recording repayments."
                        }
                      />
                    </div>
                  )}
                </section>
                <section className={card + " p-5"}>
                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                      <ShieldCheck size={17} />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Loan controls
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        Loan issuance is limited by the member’s fiscal-year
                        tier eligibility and loan limit, the configured
                        minimum/maximum and permitted terms, and the available
                        sinking fund balance. Repayments cannot exceed the
                        remaining balance or fall below the required monthly
                        due. All financial actions are written to the audit
                        trail.
                      </p>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {activeSection === "members" && (
              <div className="space-y-5 animate-content-enter">
                <PageHeading
                  eyebrow="Member administration"
                  title="Members & Tiers"
                  subtitle="Manage the group roster, member status, and allocated heads."
                  actions={
                    <button
                      type="button"
                      className={primary}
                      disabled={year?.status !== "active" || busy}
                      title={
                        year?.status === "active"
                          ? "Register a member in " + fiscalYearLabel(year)
                          : "Select the active fiscal year first"
                      }
                      onClick={() => setShowMemberModal(true)}
                    >
                      <Plus size={15} /> Register member
                    </button>
                  }
                />
                <div className="grid gap-4 sm:grid-cols-3">
                  <MetricCard
                    label="Registered members"
                    value={String(members.length)}
                    icon={<Users size={18} />}
                    tone="blue"
                  />
                  <MetricCard
                    label="Active members"
                    value={String(activeMembers.length)}
                    icon={<CheckCircle2 size={18} />}
                    tone="emerald"
                  />
                  <MetricCard
                    label="Allocated heads"
                    value={String(
                      members.reduce((sum, item) => sum + item.heads, 0),
                    )}
                    note="Across all registered members"
                    icon={<Landmark size={18} />}
                    tone="violet"
                  />
                </div>
                <section className={card + " overflow-hidden"}>
                  <div className="border-b border-slate-100 px-5 py-4">
                    <h3 className="font-bold text-slate-900">
                      Member register
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Members are scoped to {workspace.name}.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-155 text-left text-sm">
                      <thead className="bg-slate-50/80 text-[11px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Member</th>
                          <th className="px-5 py-3">Allocated heads</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {members.map((item) => (
                          <tr
                            key={item.id}
                            className="transition hover:bg-slate-50/80"
                          >
                            <td className="px-5 py-3.5">
                              <p className="font-semibold text-slate-800">
                                {item.name}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-400">
                                {item.id}
                              </p>
                            </td>
                            <td className="px-5 py-3.5 font-semibold tabular-nums">
                              {item.heads}
                            </td>
                            <td className="px-5 py-3.5">
                              <StatusPill value={item.status} />
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <div className="flex flex-wrap justify-end gap-2">
                                <button
                                  type="button"
                                  className={secondary}
                                  disabled={busy || year?.status !== "active"}
                                  onClick={() =>
                                    requestConfirmation({
                                      title:
                                        (item.status === "active"
                                          ? "Deactivate "
                                          : "Reactivate ") +
                                        item.name +
                                        "?",
                                      description:
                                        item.status === "active"
                                          ? "This member will no longer be included in active contribution and loan workflows."
                                          : "Restore this member to active group workflows.",
                                      confirmLabel:
                                        item.status === "active"
                                          ? "Deactivate member"
                                          : "Reactivate member",
                                      execute: async () => {
                                        await updateMember(
                                          workspace.id,
                                          item.id,
                                          {
                                            status:
                                              item.status === "active"
                                                ? "inactive"
                                                : "active",
                                          },
                                        );
                                        await reload();
                                        setMessage("Member status updated.");
                                      },
                                    })
                                  }
                                >
                                  {item.status === "active"
                                    ? "Deactivate"
                                    : "Reactivate"}
                                </button>
                                {item.status === "inactive" && (
                                  <button
                                    type="button"
                                    className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                                    disabled={busy}
                                    onClick={() =>
                                      requestConfirmation({
                                        title:
                                          "Permanently delete " +
                                          item.name +
                                          "?",
                                        description:
                                          "This is allowed only when the member has no contribution or loan records. Financial history is never deleted; members with financial history must remain inactive.",
                                        confirmLabel: "Delete member",
                                        destructive: true,
                                        execute: async () => {
                                          await deleteInactiveMember(
                                            workspace.id,
                                            item.id,
                                          );
                                          await reload();
                                          setMessage(
                                            "Inactive member deleted.",
                                          );
                                        },
                                      })
                                    }
                                  >
                                    <Trash2 size={14} /> Delete
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!members.length && (
                    <EmptyState
                      title="No members registered"
                      description="Register your first member to begin building the group roster."
                    />
                  )}
                </section>
                <div className="grid gap-4 md:grid-cols-3">
                  {tierOverview.map((tier, index) => (
                    <div key={tier.tier} className={card + " p-5"}>
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-bold text-slate-900">
                          {tier.displayName} tier
                        </p>
                        <span
                          className={
                            "size-2.5 rounded-full " +
                            (index === 0
                              ? "bg-amber-700"
                              : index === 1
                                ? "bg-slate-400"
                                : "bg-amber-400")
                          }
                        />
                      </div>
                      <p className="mt-2 text-2xl font-bold text-slate-950">
                        {tier.memberCount}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {tier.enabled ? "Enabled" : "Disabled"} ·{" "}
                        {tier.loanEligible
                          ? "Loan eligible"
                          : "Not loan eligible"}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {tier.maxHeadsPerMember === null
                          ? "No separate head cap"
                          : "Up to " +
                            tier.maxHeadsPerMember +
                            " heads per member"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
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
                <PageHeading
                  eyebrow="Traceability and governance"
                  title="Group Rules & Audit Trail"
                  subtitle="Review the activity recorded for the selected Sinking Fund Group."
                  actions={
                    <button
                      type="button"
                      className={secondary}
                      onClick={() => void run(downloadBackup)}
                    >
                      <Download size={15} /> Download
                    </button>
                  }
                />
                <section className={card + " overflow-hidden"}>
                  <div className="border-b border-slate-100 px-5 py-4">
                    <h3 className="font-bold text-slate-900">
                      Current group rule snapshot
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Current financial defaults and tier configuration for{" "}
                      {workspace.name}. Historical transactions retain their
                      original values.
                    </p>
                  </div>
                  <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3">
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Weekly contribution / head
                      </p>
                      <p className="mt-2 text-xl font-bold text-slate-950">
                        {money(
                          Math.round((Number(rate) || 0) * 100),
                          workspace.currency,
                        )}
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Monthly loan interest
                      </p>
                      <p className="mt-2 text-xl font-bold text-slate-950">
                        {interest}%
                      </p>
                    </div>
                    {tierOverview.map((tier) => (
                      <div
                        key={tier.tier}
                        className="rounded-xl border border-slate-100 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-bold text-slate-800">
                            {tier.displayName}
                          </p>
                          <StatusPill
                            value={tier.enabled ? "enabled" : "disabled"}
                          />
                        </div>
                        <p className="mt-2 text-xs text-slate-500">
                          {tier.memberCount} assigned member(s) ·{" "}
                          {tier.loanEligible
                            ? "Loan eligible"
                            : "Not loan eligible"}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          {tier.maxHeadsPerMember === null
                            ? "No separate head cap"
                            : "Maximum " +
                              tier.maxHeadsPerMember +
                              " heads per member"}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
                <section className={card + " overflow-hidden"}>
                  <div className="border-b border-slate-100 px-5 py-4">
                    <h3 className="font-bold text-slate-900">
                      Recent activity
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Append-only audit events for {workspace.name}.
                    </p>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {audit.map((item) => (
                      <div key={item.id} className="flex gap-3 px-5 py-4">
                        <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                          <ShieldCheck size={16} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-800">
                              {item.action}
                            </p>
                            <time className="text-xs text-slate-400">
                              {new Date(item.occurredAt).toLocaleString(
                                "en-PH",
                              )}
                            </time>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {item.entityType} ·{" "}
                            {item.entityId ?? "Group-level event"}
                          </p>
                          <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap wrap-break-word rounded-lg bg-slate-50 p-3 text-[11px] leading-5 text-slate-600">
                            {JSON.stringify(item.details, null, 2)}
                          </pre>
                        </div>
                      </div>
                    ))}
                    {!audit.length && (
                      <EmptyState
                        title="No audit activity yet"
                        description="Important group actions and financial operations will appear here."
                      />
                    )}
                  </div>
                </section>

                <section className={card + " overflow-hidden"}>
                  <div className="flex flex-col gap-4 border-b border-slate-100 bg-linear-to-r from-emerald-50/70 to-white px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <div className="flex items-start gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                        <Wallet size={20} />
                      </span>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-[.16em] text-emerald-700">
                          Selected group only
                        </p>
                        <h3 className="mt-1 text-lg font-bold tracking-tight text-slate-950">
                          Group Settings
                        </h3>
                        <p className="mt-1 text-sm text-slate-500">
                          Financial rules and data management for this Sinking
                          Fund Group.
                        </p>
                      </div>
                    </div>
                    <div className="rounded-xl border border-emerald-100 bg-white px-3.5 py-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Currently editing
                      </p>
                      <p className="mt-0.5 max-w-65 truncate text-sm font-bold text-slate-900">
                        {workspace.name}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3 border-b border-slate-100 p-5 sm:grid-cols-3 sm:p-6">
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        Currency
                      </p>
                      <p className="mt-2 text-lg font-bold text-slate-900">
                        PHP · ₱
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Fixed for every group
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        Weekly contribution / head
                      </p>
                      <p className="mt-2 text-lg font-bold tabular-nums text-slate-900">
                        {money(
                          Math.round((Number(rate) || 0) * 100),
                          workspace.currency,
                        )}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Current saved financial default
                      </p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        Monthly loan interest
                      </p>
                      <p className="mt-2 text-lg font-bold tabular-nums text-slate-900">
                        {interest}%
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Current saved financial default
                      </p>
                    </div>
                  </div>

                  <div className="p-5 sm:p-6">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          Financial rules
                        </h4>
                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          These approved defaults belong to {workspace.name}
                          and are displayed for reference.
                        </p>
                      </div>
                      <span
                        className={
                          financialPolicyLocked
                            ? "inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1.5 text-[11px] font-bold text-amber-800"
                            : "inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800"
                        }
                      >
                        {financialPolicyLocked ? (
                          <ShieldCheck size={13} />
                        ) : (
                          <CheckCircle2 size={13} />
                        )}
                        {financialPolicyLocked
                          ? "Locked after FY activation"
                          : "Editable until first FY activation"}
                      </span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                        <p className="text-xs font-semibold text-slate-500">
                          Weekly contribution per head
                        </p>
                        <p className="mt-2 text-xl font-bold tabular-nums text-slate-900">
                          {money(
                            Math.round((Number(rate) || 0) * 100),
                            workspace.currency,
                          )}
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                        <p className="text-xs font-semibold text-slate-500">
                          Monthly loan interest
                        </p>
                        <p className="mt-2 text-xl font-bold tabular-nums text-slate-900">
                          {interest}%
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-xs leading-5 text-slate-600">
                        {financialPolicyLocked
                          ? "These financial rules are read-only because a fiscal year has already been activated. Closing or deleting a fiscal year does not unlock them. This protects contribution and loan consistency."
                          : "These rules can be finalized while all fiscal years are still drafts. Once any fiscal year is activated, the values become permanently read-only for this group."}
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 p-5 sm:p-6">
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          Membership tier policies
                        </h4>
                        <p className="mt-1 text-xs text-slate-500">
                          Current tier configuration and assignments for the
                          selected fiscal year.
                        </p>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-400">
                        {year?.name ?? "No fiscal year selected"}
                      </span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      {tierOverview.map((tier) => (
                        <div
                          key={tier.tier}
                          className="rounded-xl border border-slate-200 p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-bold text-slate-900">
                              {tier.displayName}
                            </p>
                            <StatusPill
                              value={tier.enabled ? "enabled" : "disabled"}
                            />
                          </div>
                          <p className="mt-3 text-2xl font-bold tabular-nums text-slate-950">
                            {tier.memberCount}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Assigned members
                          </p>
                          <div className="mt-3 border-t border-slate-100 pt-3">
                            <p className="text-xs font-semibold text-slate-700">
                              {tier.loanEligible
                                ? "Loan eligible"
                                : "Not loan eligible"}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500">
                              {tier.maxHeadsPerMember === null
                                ? "No separate head cap"
                                : "Maximum " +
                                  tier.maxHeadsPerMember +
                                  " heads per member"}
                            </p>
                          </div>
                        </div>
                      ))}
                      {!tierOverview.length && (
                        <div className="sm:col-span-3">
                          <EmptyState
                            title="Tier details are not available"
                            description="Select an active fiscal year to load this group's tier configuration."
                          />
                        </div>
                      )}
                    </div>
                    <p className="mt-4 rounded-lg bg-amber-50 px-3.5 py-3 text-xs leading-5 text-amber-900">
                      The full editor for contribution frequency,
                      head-allocation limits, loan calculation options,
                      repayment policies, and tier eligibility is not yet
                      available after group creation. These rules are captured
                      during group setup; editing and enforcing every saved
                      policy is a follow-up implementation phase.
                    </p>
                  </div>

                  <div className="border-t border-slate-100 bg-slate-50/70 p-5 sm:p-6">
                    <div className="mb-4">
                      <h4 className="text-sm font-bold text-slate-900">
                        Group data management
                      </h4>
                      <p className="mt-1 text-xs text-slate-500">
                        Export, archive, or permanently remove only this group.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                            <Download size={16} />
                          </span>
                          <div>
                            <p className="text-sm font-bold text-slate-800">
                              Device backup
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              Download a complete group backup or restore from a
                              JSON backup file on this device.
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className={secondary}
                            disabled={busy}
                            onClick={() => void run(downloadBackup)}
                          >
                            <Download size={15} /> Download
                          </button>
                          <label className={secondary + " cursor-pointer"}>
                            <FileUp size={15} /> Restore
                            <input
                              type="file"
                              accept=".json,application/json"
                              className="sr-only"
                              disabled={busy}
                              onChange={(event) => {
                                const selectedFile =
                                  event.currentTarget.files?.[0];
                                if (selectedFile)
                                  void restoreFromDevice(selectedFile);
                                event.currentTarget.value = "";
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                            <Download size={16} />
                          </span>
                          <div>
                            <p className="text-sm font-bold text-slate-800">
                              Google Drive backup
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              {driveEmail
                                ? "Connected as " +
                                  driveEmail +
                                  ". Backups are visible JSON files in your Google Drive."
                                : "Connect Google Drive to upload or restore this group's backups. Device backup remains available independently."}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {driveAccessToken ? (
                            <>
                              <button
                                type="button"
                                className={primary}
                                disabled={busy}
                                onClick={() => void run(backupToDrive)}
                              >
                                <Download size={15} /> Back up to Drive
                              </button>
                              <button
                                type="button"
                                className={secondary}
                                disabled={busy || driveBackupsLoading}
                                onClick={() => void refreshDriveBackups()}
                              >
                                <RefreshCw
                                  size={15}
                                  className={
                                    driveBackupsLoading ? "animate-spin" : ""
                                  }
                                />{" "}
                                Find backups
                              </button>
                              <button
                                type="button"
                                className={secondary}
                                disabled={busy || driveConnecting}
                                onClick={() => {
                                  setDriveAccessToken("");
                                  setDriveEmail("");
                                  setDriveBackups([]);
                                  setMessage(
                                    "Google Drive disconnected from this browser session.",
                                  );
                                }}
                              >
                                Disconnect
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className={secondary}
                              disabled={busy || driveConnecting}
                              onClick={() => void connectDrive()}
                            >
                              {driveConnecting ? (
                                <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
                              ) : null}
                              Connect Google Drive
                            </button>
                          )}
                        </div>
                      </div>
                      {driveAccessToken && (
                        <div className="mt-4 border-t border-slate-100 pt-3">
                          <p className="text-xs font-semibold text-slate-700">
                            Available Drive backups
                          </p>
                          {driveBackups.length ? (
                            <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-100">
                              {driveBackups.map((backupFile) => (
                                <div
                                  key={backupFile.id}
                                  className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="min-w-0">
                                    <p className="break-all text-xs font-semibold text-slate-800">
                                      {backupFile.name}
                                    </p>
                                    <p className="mt-1 text-[11px] text-slate-400">
                                      {backupFile.modifiedTime
                                        ? "Modified " +
                                          new Date(
                                            backupFile.modifiedTime,
                                          ).toLocaleString("en-PH")
                                        : "Google Drive backup"}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    className={secondary}
                                    disabled={busy}
                                    onClick={() =>
                                      void restoreFromDrive(backupFile)
                                    }
                                  >
                                    <FileUp size={14} /> Restore
                                  </button>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="mt-2 rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-500">
                              {driveBackupsLoading
                                ? "Loading backups…"
                                : "Choose Find backups to list files saved by Sinking Fund Monitoring."}
                            </p>
                          )}
                          <p className="mt-2 text-[11px] leading-5 text-slate-400">
                            Restore replaces the matching group in this browser
                            after confirmation. It never merges financial
                            records.
                          </p>
                        </div>
                      )}
                    </div>
                    <div className="mt-3 flex flex-col gap-3 rounded-xl border border-rose-100 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3">
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-700">
                          <Trash2 size={16} />
                        </span>
                        <div>
                          <p className="text-sm font-bold text-slate-800">
                            Danger zone
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            Permanent deletion requires a backup decision and
                            exact group-name confirmation.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={secondary}
                          onClick={() =>
                            requestConfirmation({
                              title: "Archive " + workspace.name + "?",
                              description:
                                "Archive this group? Its data will remain stored in this browser, but it will no longer appear as an active group.",
                              confirmLabel: "Archive group",
                              execute: async () => {
                                await archiveWorkspace(workspace.id);
                                const groups = await listWorkspaces();
                                const next = groups.find(
                                  (item) => !item.isArchived,
                                );
                                setWorkspaces(groups);
                                setWorkspaceId(next?.id ?? "");
                                setYears([]);
                                setMembers([]);
                                setSummary(null);
                                setLoans([]);
                                setTierOverview([]);
                                setAudit([]);
                                navigate("dashboard");
                                if (next) await refresh(next.id);
                                else
                                  localStorage.removeItem("sfm-workspace-id");
                                setMessage("Group archived successfully.");
                              },
                            })
                          }
                        >
                          Archive group
                        </button>
                        <button
                          type="button"
                          className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-50"
                          onClick={() => {
                            setDeleteConfirmation("");
                            setBackupPrepared(false);
                            setBackupDownloaded(false);
                            setDeleteDialogOpen(true);
                          }}
                        >
                          <Trash2 size={15} /> Delete group
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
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
            "animate-toast-pop fixed bottom-5 right-5 z-110 flex w-[min(92vw,26rem)] items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm font-medium shadow-2xl backdrop-blur " +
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
              <p className="mt-2 text-xs font-semibold text-emerald-700">
                Distribution date:{" "}
                {fiscalYearDistributionOn
                  ? formalDate(fiscalYearDistributionOn)
                  : "Select a date"}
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
          className="animate-modal-backdrop fixed inset-0 z-70 flex items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/60 p-2 backdrop-blur-sm sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy)
              setShowGroupSetup(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Create Sinking Fund Group"
            className="animate-modal-panel flex sfm-modal-viewport w-full max-w-5xl flex-col overflow-hidden rounded-2xl shadow-2xl"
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
          title="Register a member"
          subtitle={"Add a member to " + workspace.name}
          onClose={() => setShowMemberModal(false)}
        >
          <form className="space-y-4 p-5" onSubmit={createMemberRecord}>
            <label className="block text-sm font-semibold text-slate-700">
              Member full name
              <input
                className={field}
                autoFocus
                required
                maxLength={120}
                value={memberName}
                onChange={(event) => setMemberName(event.target.value)}
                placeholder="Enter member name"
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-700">
                Allocated heads
                <NumberInput
                  className={field}
                  min="1"
                  max="10000"
                  required
                  value={heads}
                  onChange={setHeads}
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Membership tier
                <TailwindDropdown
                  ariaLabel="Membership tier"
                  value={memberTier}
                  onChange={(value) =>
                    setMemberTier(value as "bronze" | "silver" | "gold")
                  }
                  options={[
                    { value: "bronze", label: "Bronze" },
                    { value: "silver", label: "Silver" },
                    { value: "gold", label: "Gold" },
                  ]}
                  className="mt-1.5 w-full"
                />
              </label>
            </div>
            {!year && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                No fiscal year is selected. The member can be registered, but a
                tier assignment will need an open fiscal year.
              </p>
            )}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                className={secondary}
                onClick={() => setShowMemberModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={primary} disabled={busy}>
                Register member
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showContributionModal && workspace && selectedContributionMember && (
        <Modal
          title="Record contribution"
          subtitle={selectedContributionMember.name + " · " + workspace.name}
          onClose={() => setShowContributionModal(false)}
        >
          <form className="space-y-4 p-5" onSubmit={recordContribution}>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">
                Outstanding for selected period
              </p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {summary
                  ? money(
                      summary.members.find((item) => item.memberId === memberId)
                        ?.remainingMinor ?? 0,
                      workspace.currency,
                    )
                  : "—"}
              </p>
            </div>
            <label className="block text-sm font-semibold text-slate-700">
              Payment amount (₱)
              <NumberInput
                className={field}
                min=".01"
                step=".01"
                required
                autoFocus
                value={amount}
                onChange={setAmount}
                placeholder="0.00"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Payment date
              <TailwindDatePicker
                value={paidAt}
                onChange={setPaidAt}
                className={field}
                required
              />
            </label>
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
                disabled={busy || year?.status !== "active"}
              >
                Save contribution
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showLoanModal && workspace && (
        <Modal
          title="Create a loan"
          subtitle={"Issue a loan from " + workspace.name}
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
                Principal amount (₱)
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
                Repayment term
                <TailwindDropdown
                  ariaLabel="Repayment term"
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
                  <span>Total payable</span>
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
          title="Record loan repayment"
          subtitle={
            selectedRepaymentLoan.memberName +
            " · " +
            selectedRepaymentLoan.loan.id
          }
          onClose={() => setRepaymentLoanId("")}
        >
          <form className="space-y-4 p-5" onSubmit={recordRepayment}>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Remaining balance</p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {money(
                  selectedRepaymentLoan.remainingMinor,
                  workspace.currency,
                )}
              </p>
            </div>
            <label className="block text-sm font-semibold text-slate-700">
              Repayment amount (₱)
              <NumberInput
                className={field}
                min=".01"
                step=".01"
                required
                autoFocus
                value={repayAmount}
                onChange={setRepayAmount}
                placeholder="0.00"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Payment date
              <TailwindDatePicker
                value={paidAt}
                onChange={setPaidAt}
                className={field}
              />
            </label>
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                className={secondary}
                onClick={() => setRepaymentLoanId("")}
              >
                Cancel
              </button>
              <button type="submit" className={primary} disabled={busy}>
                Save repayment
              </button>
            </div>
          </form>
        </Modal>
      )}

      {historyLoan && workspace && (
        <Modal
          title="Repayment history"
          subtitle={
            historyLoan.memberName +
            " · " +
            historyLoan.loan.termMonths +
            "-month loan"
          }
          onClose={() => setHistoryLoan(null)}
        >
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Original principal</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.loan.principalMinor, workspace.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total payable</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.loan.totalDueMinor, workspace.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total repaid</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.paidMinor, workspace.currency)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Remaining</p>
                <p className="mt-1 font-bold">
                  {money(historyLoan.remainingMinor, workspace.currency)}
                </p>
              </div>
            </div>
            {loanHistory.length ? (
              <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Payment date</th>
                      <th className="px-4 py-3">Reference</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loanHistory.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-3">{formalDate(item.paidAt)}</td>
                        <td className="px-4 py-3 text-slate-500">
                          {item.reference || "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {money(item.amountMinor, workspace.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
          title="Create fiscal year"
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
                options={Array.from({ length: 41 }, (_, index) => {
                  const fyYear = new Date().getFullYear() - 20 + index;
                  return { value: String(fyYear), label: String(fyYear) };
                })}
                placeholder="Select fiscal year"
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
                Defaults to the first Sunday after the FY end date. You can
                still choose a different distribution date.
              </span>
            </label>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-semibold text-slate-800">
                Fiscal year: FY {fiscalYearYear.slice(-2)}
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
                Create fiscal year
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deleteDialogOpen && workspace && (
        <Modal
          title={"Delete “" + workspace.name + "”?"}
          subtitle="This permanently removes the group and all of its records from this browser."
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
                    placeholder="Enter group name exactly"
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
        " flex items-center justify-center overflow-y-auto bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6"
      }
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="animate-modal-panel my-auto flex max-h-[calc(100dvh-1.5rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl [&>form]:min-h-0 [&>form]:overflow-y-auto [&>div]:min-h-0 [&>div]:overflow-y-auto"
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-950">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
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
