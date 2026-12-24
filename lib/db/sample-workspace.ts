import {
  openDatabase,
  STORE_NAMES,
  type AuditLogRecord,
  type FiscalYearRecord,
  type MemberFiscalYearRecord,
  type MemberRecord,
  type TierSettingRecord,
  type WorkspaceRecord,
  type WorkspaceSettingsRecord,
} from "@/lib/db/indexed-db";
import {
  createDefaultGroupConfiguration,
  validateGroupConfiguration,
} from "@/lib/db/group-configuration";
import {
  prepareContribution,
  getLoanEligibility,
  prepareLoan,
  prepareRepayment,
  type FinancialContext,
} from "@/lib/db/financial-rules";
import { validateMemberAllocation } from "@/lib/db/member-allocation";
import { assertFiscalYearCanClose } from "@/lib/db/fiscal-years";
import { monthlyLoanDueMinor } from "@/lib/db/loan-calculations";
import { LEGACY_COLLECTION_SCHEDULE, listCollectionDates, type CollectionSchedule } from "@/lib/db/collection-schedule";
import {
  validateWorkspaceBackup,
  type WorkspaceBackup,
} from "@/lib/db/workspace-backup";

export type SampleWorkspaceScenario = "active-treasury" | "year-end-ready" | "multi-year-membership" | "daily-collections" | "friday-collections" | "kinsenas-collections" | "monthly-collections";

export const SAMPLE_WORKSPACE_SCENARIOS = [
  {
    value: "active-treasury" as const,
    label: "Active Treasury",
    description: "Practice collections, borrowing, and repayments with 120 members and an active fiscal year.",
  },
  {
    value: "year-end-ready" as const,
    label: "Year-End Ready",
    description: "Practice distribution payouts for a closed fiscal year with all loans settled.",
  },
  {
    value: "multi-year-membership" as const,
    label: "Multi-Year Membership",
    description: "Switch between a closed FY and an active FY, compare returning members, enroll former members, and print statements with mixed payment timing.",
  },
  { value: "daily-collections" as const, label: "Daily Collections", description: "120 members with recent daily collections, split payments, varied loan terms, and repayment histories." },
  { value: "friday-collections" as const, label: "Weekly Friday Collections", description: "120 members with Friday collections, mixed payment statuses, and varied borrowing histories." },
  { value: "kinsenas-collections" as const, label: "Kinsenas Collections", description: "120 members with roughly ten months of 15th/30th collections, loan histories, and February adjustment." },
  { value: "monthly-collections" as const, label: "Monthly Collections", description: "120 members with month-end collections, split payments, and varied loans over roughly ten months." },
];

function makeId(): string {
  return crypto.randomUUID();
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shiftDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function sundayOnOrBefore(date: Date): Date {
  return shiftDays(date, -date.getUTCDay());
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("The demo data transaction failed."));
    transaction.onabort = () => reject(transaction.error ?? new Error("The demo data transaction was cancelled."));
  });
}

function uniqueDemoName(names: string[]): string {
  const normalized = new Set(names.map((name) => name.trim().toLocaleLowerCase()));
  const descriptors = ["Harbor", "Meadow", "Cedar", "Summit", "Riverside", "Sunrise", "Evergreen", "Horizon", "Golden", "Maple", "Bright", "Northstar"];
  const groupTypes = ["Community Fund", "Cooperative Fund", "Savings Circle", "Treasury Group", "Sinking Fund"];
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const descriptor = descriptors[Math.floor(Math.random() * descriptors.length)];
    const groupType = groupTypes[Math.floor(Math.random() * groupTypes.length)];
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const candidate = "Demo " + descriptor + " " + groupType + " " + code;
    if (!normalized.has(candidate.toLocaleLowerCase())) return candidate;
  }
  return "Demo Sinking Fund " + crypto.randomUUID().slice(0, 8);
}

/**
 * Builds a chronological seed through the same financial rules and audit
 * constructors used for user writes. Persistence remains one atomic operation;
 * no partially seeded group is ever visible to another tab.
 */
export function buildSampleWorkspaceRecords(
  scenario: SampleWorkspaceScenario,
  existingNames: string[] = [],
  asOf = new Date(),
): WorkspaceBackup {
  const option = SAMPLE_WORKSPACE_SCENARIOS.find((item) => item.value === scenario);
  if (!option) throw new Error("Choose a supported demo scenario.");
  if (Number.isNaN(asOf.getTime())) throw new Error("The demo creation date is invalid.");
  const timestamp = asOf.toISOString();
  // Use the device's calendar date, matching contribution payment forms. UTC
  // arithmetic below keeps Sunday boundaries independent of daylight saving.
  const today = new Date(Date.UTC(asOf.getFullYear(), asOf.getMonth(), asOf.getDate()));
  const currentWeek = sundayOnOrBefore(today);
  // Longer semi-monthly/monthly histories exercise year-to-date reporting without inventing collection dates.
  const historyWeeks = scenario === "year-end-ready" ? 54 : scenario === "kinsenas-collections" || scenario === "monthly-collections" ? 46 : 29;
  const start = shiftDays(currentWeek, -historyWeeks * 7);
  const priorStart = shiftDays(start, -364);
  const end = new Date(start);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  end.setUTCDate(end.getUTCDate() - 1);
  const distribution = shiftDays(sundayOnOrBefore(end), 7);
  const schedule: CollectionSchedule = scenario === "daily-collections" ? { frequency: "daily" }
    : scenario === "friday-collections" ? { frequency: "weekly", collectionDay: 5 }
    : scenario === "kinsenas-collections" ? { frequency: "kinsenas" }
    : scenario === "monthly-collections" ? { frequency: "monthly", collectionDay: 31 }
    : LEGACY_COLLECTION_SCHEDULE;
  const flexibleDemo = ["daily-collections", "friday-collections", "kinsenas-collections", "monthly-collections"].includes(scenario);
  const lastWeek = scenario === "year-end-ready" ? sundayOnOrBefore(end) : currentWeek;
  const weekStarts = flexibleDemo
    ? listCollectionDates({ startsOn: isoDate(start), endsOn: isoDate(today) }, schedule).slice(-30)
    : Array.from({ length: 30 }, (_, index) => isoDate(shiftDays(lastWeek, -(29 - index) * 7)));
  const lastPeriodIndex = weekStarts.length - 1;
  const loanPeriodIndex = flexibleDemo ? Math.floor(lastPeriodIndex * 0.5) : 16;
  const repaymentPeriods = flexibleDemo
    ? Array.from({ length: 3 }, (_, index) => loanPeriodIndex + Math.ceil((lastPeriodIndex - loanPeriodIndex) * (index + 1) / 3))
    : [20, 24, 28];
  const eventAt = (date: string, hour: number, seconds = 0): string => {
    const planned = new Date(date + "T00:00:00.000Z");
    planned.setUTCHours(hour, 0, seconds);
    return new Date(Math.min(planned.getTime(), asOf.getTime())).toISOString();
  };
  const createdAt = eventAt(isoDate(scenario === "multi-year-membership" ? priorStart : start), 0);
  const activeYearCreatedAt = eventAt(isoDate(start), 0);
  const workspaceId = makeId();
  const fiscalYearId = makeId();
  const workspace: WorkspaceRecord = {
    id: workspaceId,
    name: uniqueDemoName(existingNames),
    description: option.label + ": sample records for exploring PondoTa. Safe to clear at any time.",
    currency: "PHP",
    isArchived: false,
    isSample: true,
    createdAt,
    updatedAt: createdAt,
  };
  const configuration = createDefaultGroupConfiguration();
  configuration.information.maxMembers = 150;
  configuration.information.totalAvailableHeads = 250;
  configuration.information.defaultHeadsPerMember = 2;
  configuration.information.maximumHeadsPerMember = 3;
  configuration.contributions.effectiveFrom = isoDate(scenario === "multi-year-membership" ? priorStart : start);
  configuration.contributions.frequency = schedule.frequency;
  configuration.contributions.collectionDay = "collectionDay" in schedule ? schedule.collectionDay : 0;
  configuration.contributions.scheduleVersion = 1;
  if (scenario === "monthly-collections") configuration.contributions.amountPerHeadMinor = 50000;
  if (scenario === "kinsenas-collections") configuration.contributions.amountPerHeadMinor = 20000;
  configuration.tiers.silver.maxHeadsPerMember = 3;
  configuration.tiers.gold.maxHeadsPerMember = 3;
  validateGroupConfiguration(configuration);
  const fiscalYear: FiscalYearRecord = {
    id: fiscalYearId,
    workspaceId,
    name: "FY " + start.getUTCFullYear(),
    startsOn: isoDate(start),
    endsOn: isoDate(end),
    distributionOn: isoDate(distribution),
    status: "active",
    collectionSchedule: schedule,
    memberEnrollment: scenario === "multi-year-membership" ? "carry-over" : "empty",
    maxTotalHeads: configuration.information.totalAvailableHeads,
    maxHeadsPerMember: configuration.information.maximumHeadsPerMember,
    headRestrictionsEnabled: true,
    retentionMonths: 3,
    activatedAt: activeYearCreatedAt,
    createdAt: activeYearCreatedAt,
    updatedAt: activeYearCreatedAt,
  };
  const settings: WorkspaceSettingsRecord = {
    id: "workspace-settings:" + workspaceId,
    workspaceId,
    settings: {
      weeklyContributionPerHeadMinor: configuration.contributions.amountPerHeadMinor,
      loanMonthlyInterestRatePercent: configuration.loans.monthlyInterestRatePercent,
      groupConfiguration: configuration,
    },
    createdAt,
    updatedAt: createdAt,
  };
  const tiers: TierSettingRecord[] = (["bronze", "silver", "gold"] as const).map((tier) => ({
    id: fiscalYearId + ":" + tier,
    workspaceId,
    fiscalYearId,
    tier,
    settings: { ...configuration.tiers[tier], loanPolicyVersion: 1 },
    createdAt,
    updatedAt: createdAt,
  }));
  const members: MemberRecord[] = [];
  const assignments: MemberFiscalYearRecord[] = [];
  const audits: AuditLogRecord[] = [{
    id: makeId(),
    workspaceId,
    action: "workspace.created",
    entityType: "workspace",
    entityId: workspaceId,
    details: { name: workspace.name, configuration },
    occurredAt: createdAt,
    createdAt,
    updatedAt: createdAt,
  }, {
    id: makeId(), workspaceId, fiscalYearId,
    action: "fiscal_year.created", entityType: "fiscal_year", entityId: fiscalYearId,
    details: {
      name: fiscalYear.name, startsOn: fiscalYear.startsOn, endsOn: fiscalYear.endsOn,
      distributionOn: fiscalYear.distributionOn, collectionSchedule: schedule, status: "active", assignedMembers: 0,
    },
    occurredAt: activeYearCreatedAt, createdAt: activeYearCreatedAt, updatedAt: activeYearCreatedAt,
  }];
  const firstNames = [
    "Maria", "Jose", "Ana", "Mark", "Liza", "Carlo", "Rosa", "Miguel", "Angela", "Rafael",
    "Camille", "Daniel", "Patricia", "Gabriel", "Beatriz", "Nathaniel", "Sofia", "Enrique",
    "Isabella", "Paolo", "Therese", "Adrian", "Nicole", "Joshua", "Andrea", "Francis",
    "Mikaela", "Christian", "Jasmine", "Vincent", "Clarisse", "Lorenzo", "Abigail", "Matthew",
    "Catherine", "Patrick", "Bianca", "Julius", "Denise", "Alvin", "Trisha", "Noel",
    "Marielle", "Stephen", "Erika", "Rodrigo", "Leah", "Kevin", "Shaina", "Emmanuel",
    "Janelle", "Roberto", "Melissa", "Antonio", "Grace", "Edwin", "Monica", "Andres",
    "Janine", "Ramon", "Elaine", "Oscar", "Joy", "Benjamin", "Teresa", "Nicolas",
    "Cheryl", "Renato", "Irene", "Marvin", "Kristine", "Dante", "Aileen", "Arnel",
  ];
  const lastNames = [
    "Santos", "Reyes", "Cruz", "Dela Cruz", "Garcia", "Mendoza", "Bautista", "Ramos",
    "Flores", "Aquino", "Navarro", "Villanueva", "Lim", "Torres", "Castillo", "Perez",
    "Mercado", "Salazar", "Valdez", "Fernandez", "Domingo", "Gutierrez", "Manalo",
    "Santiago", "Rivera", "Gonzales", "Tan", "Herrera", "Aguilar", "Castro", "Padilla",
    "Dizon", "Soriano", "Ocampo", "Evangelista", "Robles", "Velasco", "Cabrera", "David",
    "Co", "Pineda", "Marquez", "Manansala", "Alonzo", "Francisco", "Chua", "Abad",
  ];
  const namePool = firstNames.flatMap((firstName) =>
    lastNames.map((lastName) => firstName + " " + lastName),
  );
  const shuffledNames = [...namePool];
  for (let index = shuffledNames.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffledNames[index], shuffledNames[swapIndex]] = [shuffledNames[swapIndex], shuffledNames[index]];
  }
  shuffledNames.slice(0, 120).forEach((name, index) => {
    const tier = index % 10 < 2 ? "gold" : index % 10 < 6 ? "silver" : "bronze";
    const heads = Math.min([1, 2, 1, 3, 2, 1, 2][index % 7], configuration.tiers[tier].maxHeadsPerMember!);
    const registeredAt = eventAt(isoDate(start), 1, index);
    const member: MemberRecord = {
      id: makeId(), workspaceId, name, heads, status: "active",
      createdAt: registeredAt, updatedAt: registeredAt,
    };
    validateMemberAllocation({
      workspaceId, fiscalYear, member, members: [...members, member],
      assignments, tiers, groupConfiguration: configuration,
      tier, allocatedHeads: heads,
    });
    members.push(member);
    assignments.push({
      id: fiscalYearId + ":" + member.id,
      workspaceId, fiscalYearId, memberId: member.id, tier,
      allocatedHeads: heads, memberStatus: "active", createdAt: registeredAt, updatedAt: registeredAt,
    });
    audits.push({
      id: makeId(), workspaceId, fiscalYearId,
      action: "member.created", entityType: "member", entityId: member.id,
      details: { name, heads, tier }, occurredAt: registeredAt,
      createdAt: registeredAt, updatedAt: registeredAt,
    });
  });
  const context: FinancialContext = {
    workspace, fiscalYear, members, assignments, tiers, settings: settings.settings,
    contributions: [], loans: [], repayments: [], distributions: [],
  };
  context.allContributions = context.contributions;
  context.allLoans = context.loans;
  const creationDay = isoDate(today);

  weekStarts.forEach((weekStart, weekIndex) => {
    members.forEach((member, memberIndex) => {
      const missedCurrentWeek = weekIndex === lastPeriodIndex && memberIndex % 9 === 0;
      const missedEarlierWeek = weekIndex === Math.floor(lastPeriodIndex / 2) && memberIndex % 13 === 0;
      // A reliable cohort provides long member statements; other members exercise unpaid filters.
      const detailedMember = flexibleDemo && memberIndex < 24;
      if (!detailedMember && (missedCurrentWeek || missedEarlierWeek)) return;
      const dueMinor = member.heads * configuration.contributions.amountPerHeadMinor;
      const partial = !detailedMember && ((weekIndex + memberIndex) % 11 === 0 || (weekIndex === 21 && memberIndex % 6 === 0));
      const split = detailedMember && (scenario === "monthly-collections" || (weekIndex + memberIndex) % 3 === 0);
      const amountMinor = partial ? (flexibleDemo ? Math.floor(dueMinor * [25, 50, 75][memberIndex % 3] / 100) : Math.max(1000, dueMinor - 5000)) : dueMinor;
      // Do not count future receipts when funding loans. Mix early and late
      // payments after issuance, bounded by the FY and the sample creation day.
      const offset = flexibleDemo
        ? (weekIndex <= loanPeriodIndex ? [0, -1, 0, -2] : [0, -1, 2, 5])[(weekIndex + memberIndex) % 4]
        : scenario === "multi-year-membership" && weekIndex > 0 && weekIndex < 29 ? [0, -1, 2, 5][(weekIndex + memberIndex) % 4] : 0;
      const candidate = isoDate(shiftDays(new Date(weekStart + "T00:00:00.000Z"), offset));
      const paidAt = candidate < fiscalYear.startsOn ? fiscalYear.startsOn : candidate > creationDay ? creationDay : candidate;
      const recordPayment = (amount: number, hour: number, notes?: string) => {
        const result = prepareContribution(context, {
          memberId: member.id, weekStart, amountMinor: amount, paidAt,
          ...(notes ? { notes } : {}),
        }, eventAt(paidAt, hour, memberIndex), creationDay);
        context.contributions.push(result.record);
        audits.push(result.audit);
      };
      if (split) {
        const first = Math.floor(dueMinor / 2);
        recordPayment(first, 8, "Initial partial payment.");
        recordPayment(dueMinor - first, 10, "Remaining contribution balance settled.");
      } else {
        recordPayment(amountMinor, 8, partial ? "Partial payment; remaining balance is still due." : undefined);
      }
    });
    if (weekIndex === loanPeriodIndex) {
      // Each borrower is checked against actual contributions and treasury at issuance.
      members.slice(0, 75).forEach((member, index) => {
        const eligibility = flexibleDemo ? getLoanEligibility(context, member.id) : undefined;
        const targetMinor = (index % 10 < 2 ? [200000, 350000, 500000, 750000, 1000000][index % 5] : [50000, 100000, 150000, 200000, 300000][index % 5]) * (member.heads > 1 ? 2 : 1);
        const principalMinor = eligibility ? Math.floor(Math.min(targetMinor, eligibility.loanLimitMinor, eligibility.availableFundMinor) / 50000) * 50000 : member.heads * 50000;
        if (eligibility && (!eligibility.eligible || principalMinor < configuration.loans.minimumLoanMinor)) return;
        const term = flexibleDemo ? [1, 2, 3, 4, 5, 6, 9][index % 7] : 3;
        const result = prepareLoan(context, member.id, principalMinor, term,
          eventAt(weekStart, 12, index));
        context.loans.push(result.loan);
        audits.push(result.audit);
      });
    }
    const installment = repaymentPeriods.indexOf(weekIndex);
    if (installment < 0) return;
    context.loans.forEach((loan, index) => {
      const installmentCount = flexibleDemo ? [3, 0, 1, 2][index % 4] : scenario === "year-end-ready" || index % 4 === 0 ? 3 : index % 3;
      if (installment >= installmentCount || loan.status === "paid") return;
      const alreadyPaid = context.repayments.filter((item) => item.loanId === loan.id)
        .reduce((sum, item) => sum + item.amountMinor, 0);
      const remaining = loan.totalDueMinor - alreadyPaid;
      const monthlyDue = monthlyLoanDueMinor(loan.totalDueMinor, loan.termMonths);
      // Some borrowers settle early; others pay one or two installments or have no repayment yet.
      const amountMinor = installment === 2 ? remaining : Math.min(flexibleDemo && index % 5 === 0 ? monthlyDue * 2 : monthlyDue, remaining);
      const result = prepareRepayment(context, loan.id, amountMinor, weekStart,
        undefined, eventAt(weekStart, 14, index), creationDay);
      context.repayments.push(result.repayment);
      context.loans[index] = result.loan;
      audits.push(result.audit);
    });
  });

  if (scenario === "year-end-ready") {
    assertFiscalYearCanClose(fiscalYear, context.loans, context.repayments);
    const closedAt = eventAt(fiscalYear.endsOn, 23);
    fiscalYear.status = "closed";
    fiscalYear.closedAt = closedAt;
    fiscalYear.updatedAt = closedAt;
    audits.push({
      id: makeId(), workspaceId, fiscalYearId,
      action: "fiscal_year.closed", entityType: "fiscal_year", entityId: fiscalYearId,
      details: { name: fiscalYear.name },
      occurredAt: closedAt, createdAt: closedAt, updatedAt: closedAt,
    });
  }
  audits.push({
    id: makeId(), workspaceId, fiscalYearId,
    action: "workspace.demo_seeded", entityType: "workspace", entityId: workspaceId,
    details: {
      scenario, members: members.length, contributionWeeks: weekStarts.length, collectionPeriods: weekStarts.length, collectionSchedule: schedule,
      contributions: context.contributions.length, loans: context.loans.length,
      repayments: context.repayments.length,
      ...(flexibleDemo ? { detailedMembers: 24 } : {}),
    },
    occurredAt: timestamp, createdAt: timestamp, updatedAt: timestamp,
  });
  const fiscalYears = [fiscalYear];
  const historicalContributions: FinancialContext["contributions"] = [];
  const historicalLoans: FinancialContext["loans"] = [];
  const historicalRepayments: FinancialContext["repayments"] = [];
  if (scenario === "multi-year-membership") {
    const priorId = makeId();
    const priorEnd = isoDate(shiftDays(start, -1));
    const previousYear: FiscalYearRecord = {
      ...fiscalYear, id: priorId, name: "FY " + priorStart.getUTCFullYear(),
      startsOn: isoDate(priorStart), endsOn: priorEnd, distributionOn: isoDate(start),
      status: "active", memberEnrollment: "empty", activatedAt: createdAt,
      createdAt, updatedAt: createdAt,
    };
    const priorTiers = tiers.map(tier => ({ ...tier, id: priorId + ":" + tier.tier, fiscalYearId: priorId, createdAt, updatedAt: createdAt }));
    const returning = members.slice(0, 90);
    for (const member of returning) { member.createdAt = createdAt; }
    const alumni: MemberRecord[] = shuffledNames.slice(120, 130).map((name, index) => ({
      id: makeId(), workspaceId, name, heads: 1, status: index < 5 ? "active" : "inactive",
      createdAt, updatedAt: eventAt(priorEnd, 20),
    }));
    members.push(...alumni);
    const priorMembers = [...returning, ...alumni].map(member => ({ ...member, status: "active" as const }));
    const priorAssignments: MemberFiscalYearRecord[] = priorMembers.map((member, index) => ({
      id: priorId + ":" + member.id, workspaceId, fiscalYearId: priorId, memberId: member.id,
      tier: index % 3 === 0 ? "silver" : "bronze", allocatedHeads: index % 3 === 0 ? 2 : 1,
      memberStatus: "active", createdAt, updatedAt: createdAt,
    }));
    const historical: FinancialContext = {
      workspace, fiscalYear: previousYear, members: priorMembers, assignments: priorAssignments,
      tiers: priorTiers, settings: settings.settings, contributions: historicalContributions,
      loans: historicalLoans, repayments: historicalRepayments, distributions: [],
    };
    // Use the same checked financial constructors, not fabricated balances.
    for (let week = 0; week < 12; week += 1) {
      const weekStart = isoDate(shiftDays(priorStart, week * 7));
      for (const [index, assignment] of priorAssignments.entries()) {
        const paidAt = isoDate(shiftDays(new Date(weekStart + "T00:00:00.000Z"), [0, 2, 5][(week + index) % 3]));
        const result = prepareContribution(historical, {
          memberId: assignment.memberId, weekStart, paidAt,
          amountMinor: assignment.allocatedHeads * configuration.contributions.amountPerHeadMinor,
        }, eventAt(paidAt, 8, index), creationDay);
        historicalContributions.push(result.record);
        audits.push(result.audit);
      }
    }
    const issuedOn = isoDate(shiftDays(priorStart, 84));
    const repaidOn = isoDate(shiftDays(priorStart, 112));
    for (const member of priorMembers.slice(0, 3)) {
      const result = prepareLoan(historical, member.id, 50000, 3, eventAt(issuedOn, 12));
      historicalLoans.push(result.loan);
      audits.push(result.audit);
      const repayment = prepareRepayment(historical, result.loan.id, result.loan.totalDueMinor, repaidOn, undefined, eventAt(repaidOn, 14), creationDay);
      historicalLoans[historicalLoans.length - 1] = repayment.loan;
      historicalRepayments.push(repayment.repayment);
      audits.push(repayment.audit);
    }
    assertFiscalYearCanClose(previousYear, historicalLoans, historicalRepayments);
    // Demonstrate that a member inactive last year may be active this year.
    for (const assignment of priorAssignments.filter((_, index) => index < 5 || index >= 95)) {
      assignment.memberStatus = "inactive";
      assignment.updatedAt = eventAt(priorEnd, 20);
    }
    previousYear.status = "closed";
    previousYear.closedAt = eventAt(priorEnd, 23);
    previousYear.updatedAt = previousYear.closedAt;
    audits.push({ id: makeId(), workspaceId, fiscalYearId: priorId, action: "fiscal_year.created", entityType: "fiscal_year", entityId: priorId, details: { name: previousYear.name, assignedMembers: priorAssignments.length }, occurredAt: createdAt, createdAt, updatedAt: createdAt });
    audits.push({ id: makeId(), workspaceId, fiscalYearId: priorId, action: "fiscal_year.closed", entityType: "fiscal_year", entityId: priorId, details: { name: previousYear.name }, occurredAt: previousYear.closedAt, createdAt: previousYear.closedAt, updatedAt: previousYear.closedAt });
    fiscalYears.unshift(previousYear);
    tiers.push(...priorTiers);
    assignments.push(...priorAssignments);
  }
  return validateWorkspaceBackup({
    format: "sinking-fund-monitoring-workspace", version: 1, exportedAt: timestamp,
    workspace,
    records: {
      fiscalYears, members, tierSettings: tiers,
      memberFiscalYears: assignments, contributions: [...historicalContributions, ...context.contributions],
      loans: [...historicalLoans, ...context.loans], loanRepayments: [...historicalRepayments, ...context.repayments], auditLogs: audits,
      workspaceSettings: [settings], distributions: [],
    },
  });
}

export async function listSampleWorkspaces(): Promise<WorkspaceRecord[]> {
  const database = await openDatabase();
  const transaction = database.transaction("workspaces", "readonly");
  const request = transaction.objectStore("workspaces").getAll();
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve((request.result as WorkspaceRecord[]).filter((item) => item.isSample === true));
    request.onerror = () => reject(request.error ?? new Error("Unable to load demo groups."));
  });
}

function removeWorkspaceRecords(transaction: IDBTransaction, workspaceId: string): void {
  transaction.objectStore("workspaces").delete(workspaceId);
  for (const storeName of STORE_NAMES) {
    if (storeName === "workspaces") continue;
    const request = transaction.objectStore(storeName).index("by-workspace").openCursor(IDBKeyRange.only(workspaceId));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      cursor.delete();
      cursor.continue();
    };
  }
}

async function writeSampleWorkspace(
  scenario?: SampleWorkspaceScenario,
  replaceWorkspaceId?: string,
): Promise<WorkspaceRecord> {
  const database = await openDatabase();
  const transaction = database.transaction([...STORE_NAMES], "readwrite");
  const completed = transactionComplete(transaction);
  const request = transaction.objectStore("workspaces").getAll();
  let result: WorkspaceRecord | undefined;
  let failure: Error | undefined;
  request.onsuccess = () => {
    try {
      const existing = request.result as WorkspaceRecord[];
      const previous = replaceWorkspaceId ? existing.find((item) => item.id === replaceWorkspaceId) : undefined;
      if (replaceWorkspaceId && previous?.isSample !== true) {
        throw new Error("Only an existing sample group can be reset.");
      }
      const selectedScenario = scenario ?? SAMPLE_WORKSPACE_SCENARIOS.find(item => previous?.description?.startsWith(item.label + ":"))?.value ?? "active-treasury";
      const backup = buildSampleWorkspaceRecords(selectedScenario, existing.map((item) => item.name));
      result = backup.workspace;
      if (replaceWorkspaceId) removeWorkspaceRecords(transaction, replaceWorkspaceId);
      transaction.objectStore("workspaces").add(backup.workspace);
      for (const storeName of STORE_NAMES) {
        if (storeName === "workspaces") continue;
        for (const record of backup.records[storeName] ?? []) {
          transaction.objectStore(storeName).add(record);
        }
      }
    } catch (error) {
      failure = error instanceof Error ? error : new Error("Unable to prepare the demo group.");
      transaction.abort();
    }
  };
  try {
    await completed;
  } catch (error) {
    throw failure ?? error;
  }
  if (!result) throw new Error("The demo group could not be created.");
  return result;
}

export function createSampleWorkspace(
  scenario: SampleWorkspaceScenario = "active-treasury",
): Promise<WorkspaceRecord> {
  return writeSampleWorkspace(scenario);
}

/** Rechecks the sample marker and replaces the group in one transaction. */
export function resetSampleWorkspace(
  workspaceId: string,
  scenario?: SampleWorkspaceScenario,
): Promise<WorkspaceRecord> {
  if (!workspaceId.trim()) return Promise.reject(new Error("Select a sample group first."));
  return writeSampleWorkspace(scenario, workspaceId);
}

/** Only strict isSample=true groups are removed; real groups are never selected. */
export async function clearSampleWorkspaces(): Promise<number> {
  const database = await openDatabase();
  const transaction = database.transaction([...STORE_NAMES], "readwrite");
  const completed = transactionComplete(transaction);
  const request = transaction.objectStore("workspaces").getAll();
  let count = 0;
  request.onsuccess = () => {
    const samples = (request.result as WorkspaceRecord[]).filter((item) => item.isSample === true);
    count = samples.length;
    for (const sample of samples) removeWorkspaceRecords(transaction, sample.id);
  };
  await completed;
  return count;
}
