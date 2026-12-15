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
  configuration.information.maxMembers = 150;
  configuration.information.totalAvailableHeads = 250;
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
    maxTotalHeads: 250,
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
  const people = shuffledNames.slice(0, 120).map((name, index) => ({
    name,
    heads: [1, 2, 1, 3, 2, 1, 2][index % 7],
    tier: (index % 10 < 2 ? "gold" : index % 10 < 6 ? "silver" : "bronze") as "bronze" | "silver" | "gold",
  }));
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
  const weekStarts = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(currentWeek);
    date.setUTCDate(date.getUTCDate() - (29 - index) * 7);
    return isoDate(date);
  });
  const contributions: ContributionRecord[] = [];
  members.forEach((member, memberIndex) => {
    weekStarts.forEach((weekStart, weekIndex) => {
      // Spread missed and partial payments across the sample history.
      const missedCurrentWeek = weekIndex === 29 && memberIndex % 9 === 0;
      const missedEarlierWeek = weekIndex === 14 && memberIndex % 13 === 0;
      if (missedCurrentWeek || missedEarlierWeek) return;
      const due = member.heads * 5000;
      const partial = (weekIndex + memberIndex) % 11 === 0 || (weekIndex === 21 && memberIndex % 6 === 0);
      const amountMinor = partial ? Math.max(1000, due - 5000) : due;
      contributions.push({
        id: makeId(),
        workspaceId,
        fiscalYearId,
        memberId: member.id,
        weekStart,
        amountMinor,
        currency: "PHP",
        paidAt: weekStart,
        reference: "DEMO-" + String(weekIndex + 1).padStart(2, "0") + "-" + String(memberIndex + 1).padStart(2, "0"),
        ...(partial ? { notes: "Sample partial payment; remaining balance is still due." } : {}),
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    });
  });

  const loanPlans = members.slice(0, 75).map((_, memberIndex) => {
    const principalMinor = [50000, 75000, 100000, 125000, 150000][memberIndex % 5];
    const status = (memberIndex % 4 === 0 ? "paid" : "active") as "active" | "paid";
    const interestMinor = Math.round(principalMinor * 0.05 * 3);
    const totalDueMinor = principalMinor + interestMinor;
    const repaymentMinor = status === "paid" ? totalDueMinor : [0, 25000, 50000][memberIndex % 3];
    return { memberIndex, principalMinor, status, repaymentMinor };
  });
  const loans: LoanRecord[] = loanPlans.map((plan) => {
    const interestMinor = Math.round(plan.principalMinor * 0.05 * 3);
    return {
      id: makeId(),
      workspaceId,
      fiscalYearId,
      memberId: members[plan.memberIndex].id,
      principalMinor: plan.principalMinor,
      interestMinor,
      totalDueMinor: plan.principalMinor + interestMinor,
      currency: "PHP",
      termMonths: 3,
      status: plan.status,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  });
  const repayments: LoanRepaymentRecord[] = loans.flatMap((loan, index) => {
    const amount = loanPlans[index].repaymentMinor;
    if (amount <= 0) return [];
    const firstAmount = Math.round(amount * 0.55);
    const secondAmount = amount - firstAmount;
    const common = {
      workspaceId,
      fiscalYearId,
      loanId: loan.id,
      memberId: loan.memberId,
      currency: "PHP",
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    return [
      {
        ...common,
        id: makeId(),
        amountMinor: firstAmount,
        paidAt: isoDate(new Date(Date.UTC(2026, 8, 13))),
        reference: "DEMO-REPAYMENT-" + String(index + 1).padStart(2, "0") + "-A",
      },
      ...(secondAmount > 0 ? [{
        ...common,
        id: makeId(),
        amountMinor: secondAmount,
        paidAt: isoDate(new Date(Date.UTC(2026, 10, 15))),
        reference: "DEMO-REPAYMENT-" + String(index + 1).padStart(2, "0") + "-B",
      }] : []),
    ];
  });
  const memberAudits: AuditLogRecord[] = members.map((member, index) => {
    const occurredAt = new Date(Date.UTC(2026, 0, 4 + index * 2, 9 + (index % 8), 15)).toISOString();
    return {
      id: makeId(),
      workspaceId,
      fiscalYearId,
      action: "member.added",
      entityType: "member",
      entityId: member.id,
      details: { memberName: member.name, heads: member.heads, tier: assignments[index].tier, isSample: true },
      occurredAt,
      createdAt: occurredAt,
      updatedAt: occurredAt,
    };
  });
  const contributionAudits: AuditLogRecord[] = contributions.map((contribution, index) => {
    const occurredAt = new Date(contribution.paidAt + "T" + String(8 + (index % 9)).padStart(2, "0") + ":" + String((index * 7) % 60).padStart(2, "0") + ":00.000Z").toISOString();
    return {
      id: makeId(),
      workspaceId,
      fiscalYearId,
      action: "contribution.payment_recorded",
      entityType: "contribution",
      entityId: contribution.id,
      details: {
        memberId: contribution.memberId,
        amountMinor: contribution.amountMinor,
        weekStart: contribution.weekStart,
        reference: contribution.reference,
        isSample: true,
      },
      occurredAt,
      createdAt: occurredAt,
      updatedAt: occurredAt,
    };
  });
  const loanAudits: AuditLogRecord[] = loans.map((loan, index) => {
    const occurredAt = new Date(Date.UTC(2026, 2 + (index % 9), 3 + (index % 24), 10 + (index % 7), (index * 11) % 60)).toISOString();
    return {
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
      occurredAt,
      createdAt: occurredAt,
      updatedAt: occurredAt,
    };
  });
  const repaymentAudits: AuditLogRecord[] = repayments.map((repayment) => {
    const occurredAt = new Date(repayment.paidAt + "T14:30:00.000Z").toISOString();
    return {
      id: makeId(),
      workspaceId,
      fiscalYearId,
      action: "loan.repayment_recorded",
      entityType: "loan",
      entityId: repayment.loanId,
      details: {
        memberId: repayment.memberId,
        amountMinor: repayment.amountMinor,
        paidAt: repayment.paidAt,
        reference: repayment.reference,
        isSample: true,
      },
      occurredAt,
      createdAt: occurredAt,
      updatedAt: occurredAt,
    };
  });
  const audit: AuditLogRecord = {
    id: makeId(),
    workspaceId,
    fiscalYearId,
    action: "workspace.demo_seeded",
    entityType: "workspace",
    entityId: workspaceId,
    details: {
      isSample: true,
      description: "Created an isolated demo dataset with 120 members, 30 weeks of contributions, 75 loans, and repayment activity.",
      members: members.length,
      contributions: contributions.length,
      loans: loans.length,
      repayments: repayments.length,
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
  for (const record of repayments) transaction.objectStore("loanRepayments").add(record);
  transaction.objectStore("auditLogs").add(audit);
  for (const record of memberAudits) transaction.objectStore("auditLogs").add(record);
  for (const record of contributionAudits) transaction.objectStore("auditLogs").add(record);
  for (const record of loanAudits) transaction.objectStore("auditLogs").add(record);
  for (const record of repaymentAudits) transaction.objectStore("auditLogs").add(record);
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
