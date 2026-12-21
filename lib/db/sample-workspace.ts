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
  prepareLoan,
  prepareRepayment,
  type FinancialContext,
} from "@/lib/db/financial-rules";
import { validateMemberAllocation } from "@/lib/db/member-allocation";
import { assertFiscalYearCanClose } from "@/lib/db/fiscal-years";
import { monthlyLoanDueMinor } from "@/lib/db/loan-calculations";
import {
  validateWorkspaceBackup,
  type WorkspaceBackup,
} from "@/lib/db/workspace-backup";

export type SampleWorkspaceScenario = "active-treasury" | "year-end-ready";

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
  const start = shiftDays(currentWeek, -(scenario === "active-treasury" ? 29 : 54) * 7);
  const end = new Date(start);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  end.setUTCDate(end.getUTCDate() - 1);
  const distribution = shiftDays(sundayOnOrBefore(end), 7);
  const lastWeek = scenario === "active-treasury" ? currentWeek : sundayOnOrBefore(end);
  const weekStarts = Array.from({ length: 30 }, (_, index) =>
    isoDate(shiftDays(lastWeek, -(29 - index) * 7)),
  );
  const eventAt = (date: string, hour: number, seconds = 0): string => {
    const planned = new Date(date + "T00:00:00.000Z");
    planned.setUTCHours(hour, 0, seconds);
    return new Date(Math.min(planned.getTime(), asOf.getTime())).toISOString();
  };
  const createdAt = eventAt(isoDate(start), 0);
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
  configuration.contributions.effectiveFrom = isoDate(start);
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
    maxTotalHeads: configuration.information.totalAvailableHeads,
    maxHeadsPerMember: configuration.information.maximumHeadsPerMember,
    headRestrictionsEnabled: true,
    retentionMonths: 3,
    activatedAt: createdAt,
    createdAt,
    updatedAt: createdAt,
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
      distributionOn: fiscalYear.distributionOn, status: "active", assignedMembers: 0,
    },
    occurredAt: createdAt, createdAt, updatedAt: createdAt,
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
      allocatedHeads: heads, createdAt: registeredAt, updatedAt: registeredAt,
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
      const missedCurrentWeek = weekIndex === 29 && memberIndex % 9 === 0;
      const missedEarlierWeek = weekIndex === 14 && memberIndex % 13 === 0;
      if (missedCurrentWeek || missedEarlierWeek) return;
      const dueMinor = member.heads * configuration.contributions.amountPerHeadMinor;
      const partial = (weekIndex + memberIndex) % 11 === 0 || (weekIndex === 21 && memberIndex % 6 === 0);
      const amountMinor = partial ? Math.max(1000, dueMinor - 5000) : dueMinor;
      const result = prepareContribution(context, {
        memberId: member.id, weekStart, amountMinor, paidAt: weekStart,
        ...(partial ? { notes: "Partial payment; remaining balance is still due." } : {}),
      }, eventAt(weekStart, 8, memberIndex), creationDay);
      context.contributions.push(result.record);
      audits.push(result.audit);
    });
    if (weekIndex === 16) {
      // Seventeen funded weeks precede lending. Each borrower is checked
      // against the contributions and treasury that existed at issuance.
      members.slice(0, 75).forEach((member, index) => {
        const result = prepareLoan(context, member.id, member.heads * 50000, 3,
          eventAt(weekStart, 12, index));
        context.loans.push(result.loan);
        audits.push(result.audit);
      });
    }
    const installment = [20, 24, 28].indexOf(weekIndex);
    if (installment < 0) return;
    context.loans.forEach((loan, index) => {
      const installmentCount = scenario === "year-end-ready" || index % 4 === 0 ? 3 : index % 3;
      if (installment >= installmentCount || loan.status === "paid") return;
      const alreadyPaid = context.repayments.filter((item) => item.loanId === loan.id)
        .reduce((sum, item) => sum + item.amountMinor, 0);
      const remaining = loan.totalDueMinor - alreadyPaid;
      const amountMinor = installment === 2 ? remaining : Math.min(monthlyLoanDueMinor(loan.totalDueMinor, loan.termMonths), remaining);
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
      scenario, members: members.length, contributionWeeks: weekStarts.length,
      contributions: context.contributions.length, loans: context.loans.length,
      repayments: context.repayments.length,
    },
    occurredAt: timestamp, createdAt: timestamp, updatedAt: timestamp,
  });
  return validateWorkspaceBackup({
    format: "sinking-fund-monitoring-workspace", version: 1, exportedAt: timestamp,
    workspace,
    records: {
      fiscalYears: [fiscalYear], members, tierSettings: tiers,
      memberFiscalYears: assignments, contributions: context.contributions,
      loans: context.loans, loanRepayments: context.repayments, auditLogs: audits,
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
      const selectedScenario = scenario ?? (previous?.description?.startsWith("Year-End Ready:") ? "year-end-ready" : "active-treasury");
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
