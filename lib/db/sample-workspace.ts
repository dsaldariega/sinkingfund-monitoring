import {
  openDatabase,
  STORE_NAMES,
  type AuditLogRecord,
  type ContributionRecord,
  type FiscalYearRecord,
  type LoanRecord,
  type LoanRepaymentRecord,
  type MemberFiscalYearRecord,
  type MemberRecord,
  type TierSettingRecord,
  type WorkspaceRecord,
  type WorkspaceSettingsRecord,
} from "@/lib/db/indexed-db";
import { createDefaultGroupConfiguration } from "@/lib/db/group-configuration";

/**
 * Demo records are created as one IndexedDB transaction. Every record carries
 * the sample workspace ID so normal workspace-scoped queries remain isolated.
 */
function makeId(): string {
  return crypto.randomUUID();
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function sundayOnOrBefore(date: Date): Date {
  const result = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  result.setUTCDate(result.getUTCDate() - result.getUTCDay());
  return result;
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
  const base = "Demo Office Sinking Fund";
  if (!normalized.has(base.toLocaleLowerCase())) return base;
  let suffix = 2;
  while (normalized.has((base + " (" + suffix + ")").toLocaleLowerCase())) suffix += 1;
  return base + " (" + suffix + ")";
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

export async function createSampleWorkspace(): Promise<WorkspaceRecord> {
  const database = await openDatabase();
  const read = database.transaction("workspaces", "readonly");
  const existing = await new Promise<WorkspaceRecord[]>((resolve, reject) => {
    const request = read.objectStore("workspaces").getAll();
    request.onsuccess = () => resolve(request.result as WorkspaceRecord[]);
    request.onerror = () => reject(request.error ?? new Error("Unable to check existing group names."));
  });

  const timestamp = new Date().toISOString();
  const workspaceId = makeId();
  const fiscalYearId = makeId();
  const workspace: WorkspaceRecord = {
    id: workspaceId,
    name: uniqueDemoName(existing.map((item) => item.name)),
    description: "Sample records for exploring Sinking Fund Monitoring. Safe to clear at any time.",
    currency: "PHP",
    isArchived: false,
    isSample: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const configuration = createDefaultGroupConfiguration();
  configuration.information.maxMembers = 20;
  configuration.information.totalAvailableHeads = 24;
  configuration.information.defaultHeadsPerMember = 2;
  configuration.contributions.amountPerHeadMinor = 5000;
  configuration.contributions.frequency = "weekly";
  configuration.contributions.collectionDay = 0;
  configuration.contributions.allowPartialPayments = true;
  configuration.contributions.effectiveFrom = "2026-01-04";
  configuration.loans.monthlyInterestRatePercent = 5;
  configuration.loans.calculationMethod = "flat";
  configuration.loans.minimumLoanMinor = 50000;
  configuration.loans.allowMultipleOutstandingLoans = false;
  configuration.eligibility.maximumOutstandingLoansPerMember = 1;

  const start = new Date(Date.UTC(2026, 0, 4));
  const end = new Date(Date.UTC(2027, 0, 2));
  const distribution = new Date(Date.UTC(2027, 0, 3));
  const fiscalYear: FiscalYearRecord = {
    id: fiscalYearId,
    workspaceId,
    name: "FY 26",
    startsOn: isoDate(start),
    endsOn: isoDate(end),
    distributionOn: isoDate(distribution),
    status: "active",
    maxTotalHeads: 24,
    maxHeadsPerMember: 3,
    headRestrictionsEnabled: true,
    retentionMonths: 3,
    activatedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const settings: WorkspaceSettingsRecord = {
    id: "workspace-settings:" + workspaceId,
    workspaceId,
    settings: {
      weeklyContributionPerHeadMinor: 5000,
      loanMonthlyInterestRatePercent: 5,
      groupConfiguration: configuration,
    },
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const people = [
    { name: "Maria Santos", heads: 2, tier: "gold" as const },
    { name: "Jose Reyes", heads: 2, tier: "gold" as const },
    { name: "Ana Cruz", heads: 1, tier: "silver" as const },
    { name: "Mark Dela Cruz", heads: 3, tier: "silver" as const },
    { name: "Liza Garcia", heads: 1, tier: "bronze" as const },
    { name: "Carlo Mendoza", heads: 2, tier: "bronze" as const },
    { name: "Rosa Bautista", heads: 2, tier: "silver" as const },
    { name: "Miguel Ramos", heads: 1, tier: "bronze" as const },
  ];
  const members: MemberRecord[] = people.map((person) => ({
    id: makeId(),
    workspaceId,
    name: person.name,
    heads: person.heads,
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
  const assignments: MemberFiscalYearRecord[] = members.map((member, index) => ({
    id: makeId(),
    workspaceId,
    fiscalYearId,
    memberId: member.id,
    tier: people[index].tier,
    allocatedHeads: people[index].heads,
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
  const tiers: TierSettingRecord[] = (["bronze", "silver", "gold"] as const).map((tier) => ({
    id: makeId(),
    workspaceId,
    fiscalYearId,
    tier,
    settings: {
      displayName: tier[0].toUpperCase() + tier.slice(1),
      enabled: true,
      loanEligible: true,
      loanLimitMode: tier === "gold" ? "total_contribution" : "member_contribution",
      maxHeadsPerMember: 3,
    },
    createdAt: timestamp,
    updatedAt: timestamp,
  }));

  const currentWeek = sundayOnOrBefore(new Date());
  const weekStarts = [3, 2, 1, 0].map((weeksAgo) => {
    const date = new Date(currentWeek);
    date.setUTCDate(date.getUTCDate() - weeksAgo * 7);
    return isoDate(date);
  });
  const contributions: ContributionRecord[] = [];
  members.forEach((member, memberIndex) => {
    weekStarts.forEach((weekStart, weekIndex) => {
      // Keep one member unpaid in the current collection week for dues testing.
      if (weekIndex === 3 && memberIndex === 7) return;
      const due = member.heads * 5000;
      const partial = weekIndex === 1 && memberIndex === 3;
      const amountMinor = partial ? due - 5000 : due;
      contributions.push({
        id: makeId(),
        workspaceId,
        fiscalYearId,
        memberId: member.id,
        weekStart,
        amountMinor,
        currency: "PHP",
        paidAt: weekStart,
        reference: "DEMO-" + (weekIndex + 1) + "-" + String(memberIndex + 1).padStart(2, "0"),
        ...(partial ? { notes: "Sample partial payment; remaining balance is still due." } : {}),
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    });
  });

  const loanMembers = [members[0], members[1]];
  const loans: LoanRecord[] = loanMembers.map((member) => ({
    id: makeId(),
    workspaceId,
    fiscalYearId,
    memberId: member.id,
    principalMinor: 50000,
    interestMinor: 7500,
    totalDueMinor: 57500,
    currency: "PHP",
    termMonths: 3,
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
  const repayment: LoanRepaymentRecord = {
    id: makeId(),
    workspaceId,
    fiscalYearId,
    loanId: loans[0].id,
    memberId: loanMembers[0].id,
    amountMinor: 10000,
    currency: "PHP",
    paidAt: isoDate(new Date()),
    reference: "DEMO-REPAYMENT-01",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const loanAudits: AuditLogRecord[] = loans.map((loan) => ({
    id: makeId(),
    workspaceId,
    fiscalYearId,
    action: "loan.created",
    entityType: "loan",
    entityId: loan.id,
    details: {
      memberId: loan.memberId,
      principalMinor: loan.principalMinor,
      interestMinor: loan.interestMinor,
      totalDueMinor: loan.totalDueMinor,
      termMonths: loan.termMonths,
      interestRatePercent: 5,
      calculationMethod: "flat",
      currency: "PHP",
      isSample: true,
    },
    occurredAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
  const audit: AuditLogRecord = {
    id: makeId(),
    workspaceId,
    fiscalYearId,
    action: "workspace.demo_seeded",
    entityType: "workspace",
    entityId: workspaceId,
    details: {
      isSample: true,
      description: "Created the isolated Demo Office Sinking Fund sample dataset.",
      members: members.length,
      contributions: contributions.length,
      loans: loans.length,
    },
    occurredAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const transaction = database.transaction(
    ["workspaces", "workspaceSettings", "fiscalYears", "tierSettings", "members", "memberFiscalYears", "contributions", "loans", "loanRepayments", "auditLogs"],
    "readwrite",
  );
  const completed = transactionComplete(transaction);
  transaction.objectStore("workspaces").add(workspace);
  transaction.objectStore("workspaceSettings").add(settings);
  transaction.objectStore("fiscalYears").add(fiscalYear);
  for (const record of tiers) transaction.objectStore("tierSettings").add(record);
  for (const record of members) transaction.objectStore("members").add(record);
  for (const record of assignments) transaction.objectStore("memberFiscalYears").add(record);
  for (const record of contributions) transaction.objectStore("contributions").add(record);
  for (const record of loans) transaction.objectStore("loans").add(record);
  transaction.objectStore("loanRepayments").add(repayment);
  transaction.objectStore("auditLogs").add(audit);
  for (const record of loanAudits) transaction.objectStore("auditLogs").add(record);
  await completed;
  return workspace;
}

/**
 * Deletes only workspaces explicitly marked isSample=true. The sample marker is
 * rechecked inside the same transaction that removes all workspace-owned data.
 */
export async function clearSampleWorkspaces(): Promise<number> {
  const database = await openDatabase();
  const transaction = database.transaction([...STORE_NAMES], "readwrite");
  const completed = transactionComplete(transaction);
  const workspaces = transaction.objectStore("workspaces");
  const request = workspaces.getAll();
  request.onsuccess = () => {
    const sampleIds = (request.result as WorkspaceRecord[])
      .filter((item) => item.isSample === true)
      .map((item) => item.id);
    for (const id of sampleIds) {
      workspaces.delete(id);
      for (const storeName of STORE_NAMES) {
        if (storeName === "workspaces") continue;
        const cursorRequest = transaction.objectStore(storeName)
          .index("by-workspace")
          .openCursor(IDBKeyRange.only(id));
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor) return;
          cursor.delete();
          cursor.continue();
        };
      }
    }
  };
  request.onerror = () => transaction.abort();
  await completed;
  return (request.result as WorkspaceRecord[]).filter((item) => item.isSample === true).length;
}
