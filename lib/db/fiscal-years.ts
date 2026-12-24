import {
  getWorkspaceRecords,
  openDatabase,
  type AuditLogRecord,
  type FiscalYearRecord,
  type MemberRecord,
  type MemberFiscalYearRecord,
  type ContributionRecord,
  type LoanRecord,
  type LoanRepaymentRecord,
  type TierSettingRecord,
  type WorkspaceRecord,
  type WorkspaceSettingsRecord,
} from "@/lib/db/indexed-db";
import { resolveGroupCollectionSchedule, type GroupConfiguration } from "@/lib/db/group-configuration";
import { assertCollectionScheduleOperational, resolveCollectionSchedule, validateCollectionSchedule, type CollectionSchedule } from "@/lib/db/collection-schedule";
import { planActivationAssignments, validateMemberAllocation } from "@/lib/db/member-allocation";
import { financialPolicy, localDateKey, safeMinor, sumMinor } from "@/lib/db/financial-rules";
import { getAllocatedHeadsAt, getNextHeadChangeDate, planHeadAllocationChange } from "@/lib/db/head-allocations";

export interface CreateFiscalYearInput {
  name: string;
  startsOn: string;
  endsOn: string;
  distributionOn?: string;
  /** Set false to create a draft and configure tiers before activation. Defaults to true for legacy workflow parity. */
  activate?: boolean;
  memberEnrollment?: "carry-over" | "empty";
  collectionSchedule?: CollectionSchedule;
  settings?: FiscalYearSettings;
  tiers?: Partial<Record<TierSettingRecord["tier"], TierConfiguration>>;
}

const DEFAULT_TIERS: Array<{
  tier: TierSettingRecord["tier"];
  settings: Record<string, unknown>;
}> = [
  {
    tier: "bronze",
    settings: {
      displayName: "Bronze",
      enabled: true,
      loanEligible: true,
      loanLimitMode: "member_contribution",
      maxHeadsPerMember: null,
    },
  },
  {
    tier: "silver",
    settings: {
      displayName: "Silver",
      enabled: true,
      loanEligible: true,
      loanLimitMode: "member_contribution",
      maxHeadsPerMember: null,
    },
  },
  {
    tier: "gold",
    settings: {
      displayName: "Gold",
      enabled: true,
      loanEligible: true,
      loanLimitMode: "total_contribution",
      maxHeadsPerMember: null,
    },
  },
];

function timestamp(): string {
  return new Date().toISOString();
}

function normalizeName(value: string): string {
  const name = value.trim();
  if (!name) throw new Error("Fiscal year name is required.");
  if (name.length > 40) {
    throw new Error("Fiscal year name must be 40 characters or fewer.");
  }
  return name;
}

function normalizeDate(value: string, label: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(label + " must use YYYY-MM-DD.");
  }

  const parsed = new Date(value + "T00:00:00.000Z");
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(label + " must be a valid calendar date.");
  }

  return value;
}

function makeId(): string {
  return crypto.randomUUID();
}

function transactionError(transaction: IDBTransaction): Error {
  return transaction.error ?? new Error("The local database transaction failed.");
}

/** Lists fiscal years for one workspace only, newest start date first. */
export async function listFiscalYears(workspaceId: string): Promise<FiscalYearRecord[]> {
  const records = await getWorkspaceRecords<FiscalYearRecord>("fiscalYears", workspaceId);
  return records.sort((left, right) => right.startsOn.localeCompare(left.startsOn));
}

/** Returns the active fiscal year for a workspace, if one exists. */
export async function getActiveFiscalYear(
  workspaceId: string,
): Promise<FiscalYearRecord | undefined> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");

  const database = await openDatabase();
  const transaction = database.transaction("fiscalYears", "readonly");
  const index = transaction.objectStore("fiscalYears").index("by-workspace-status");
  const request = index.getAll([workspaceId, "active"]);

  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result[0] as FiscalYearRecord | undefined);
    request.onerror = () => reject(request.error ?? transactionError(transaction));
    transaction.onabort = () => reject(transactionError(transaction));
  });
}

/** Creates the year, configured tier snapshots, and active roster atomically. */
export async function createFiscalYear(
  workspaceId: string,
  input: CreateFiscalYearInput,
): Promise<FiscalYearRecord> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");
  const name = normalizeName(input.name);
  const startsOn = normalizeDate(input.startsOn, "Start date");
  const endsOn = normalizeDate(input.endsOn, "End date");
  const distributionOn = input.distributionOn
    ? normalizeDate(input.distributionOn, "Sinking fund distribution date")
    : undefined;
  if (startsOn > endsOn) throw new Error("Start date must be before or equal to end date.");
  if (distributionOn && distributionOn < endsOn) {
    throw new Error("Distribution date cannot precede the fiscal-year end date.");
  }
  const settings = input.settings ?? {};
  const retentionMonths = settings.retentionMonths ?? 3;
  if (!Number.isSafeInteger(retentionMonths) || retentionMonths < 3 || retentionMonths > 60) {
    throw new Error("Retention months must be a whole number between 3 and 60.");
  }
  if (input.memberEnrollment !== undefined && input.memberEnrollment !== "carry-over" && input.memberEnrollment !== "empty") throw new Error("Choose a valid fiscal-year enrollment option.");
  const activateImmediately = input.activate !== false;
  const requestedSchedule = input.collectionSchedule === undefined ? undefined : validateCollectionSchedule(input.collectionSchedule);
  const database = await openDatabase();
  const transaction = database.transaction(
    ["workspaces", "fiscalYears", "tierSettings", "members", "memberFiscalYears", "workspaceSettings", "auditLogs"],
    "readwrite",
  );
  const fiscalYearStore = transaction.objectStore("fiscalYears");
  const workspaceRequest = transaction.objectStore("workspaces").get(workspaceId);
  const yearsRequest = fiscalYearStore.index("by-workspace").getAll(workspaceId);
  const settingsRequest = transaction.objectStore("workspaceSettings").index("by-workspace").getAll(workspaceId);
  const membersRequest = transaction.objectStore("members").index("by-workspace").getAll(workspaceId);
  const assignmentsRequest = transaction.objectStore("memberFiscalYears").index("by-workspace").getAll(workspaceId);
  return new Promise((resolve, reject) => {
    let created: FiscalYearRecord | undefined;
    let failure: Error | undefined;
    let ready = 0;
    const fail = (error: unknown) => {
      failure = error instanceof Error ? error : new Error("Unable to create the fiscal year.");
      transaction.abort();
    };
    const apply = () => {
      if (++ready !== 5) return;
      try {
        const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
        if (!workspace || workspace.isArchived) throw new Error("The selected workspace was not found or is archived.");
        const years = yearsRequest.result as FiscalYearRecord[];
        if (years.some((year) => year.workspaceId === workspaceId && year.status === "active")) {
          throw new Error("Close the current fiscal year before creating another one.");
        }
        const configuration = (settingsRequest.result as WorkspaceSettingsRecord[])
          .find((record) => record.workspaceId === workspaceId)?.settings.groupConfiguration as GroupConfiguration | undefined;
        const previous = years.filter(year => year.workspaceId === workspaceId && year.status !== "draft").sort((a,b) => b.startsOn.localeCompare(a.startsOn))[0];
        const collectionSchedule = requestedSchedule ?? (previous ? resolveCollectionSchedule(previous) : resolveGroupCollectionSchedule(configuration));
        if (activateImmediately) assertCollectionScheduleOperational(collectionSchedule, { startsOn, endsOn });
        const maxTotalHeads = validateOptionalLimit(
          settings.maxTotalHeads === undefined ? configuration?.information.totalAvailableHeads : settings.maxTotalHeads,
          "Maximum total heads",
        );
        const maxHeadsPerMember = validateOptionalLimit(
          settings.maxHeadsPerMember === undefined ? configuration?.information.maximumHeadsPerMember : settings.maxHeadsPerMember,
          "Maximum heads per member",
        );
        const now = timestamp();
        created = {
          id: makeId(), workspaceId, name, startsOn, endsOn,
          ...(distributionOn ? { distributionOn } : {}),
          status: activateImmediately ? "active" : "draft",
          collectionSchedule,
          memberEnrollment: input.memberEnrollment ?? "carry-over",
          ...(maxTotalHeads !== undefined ? { maxTotalHeads } : {}),
          ...(maxHeadsPerMember !== undefined ? { maxHeadsPerMember } : {}),
          headRestrictionsEnabled: settings.headRestrictionsEnabled ?? true,
          retentionMonths,
          ...(activateImmediately ? { activatedAt: now } : {}),
          createdAt: now, updatedAt: now,
        };
        const tiers: TierSettingRecord[] = DEFAULT_TIERS.map((defaultTier) => {
          const tierSettings = {
            ...defaultTier.settings,
            ...configuration?.tiers[defaultTier.tier],
            ...input.tiers?.[defaultTier.tier],
            loanPolicyVersion: 1,
          };
          validateTierConfiguration(tierSettings);
          return {
            id: makeId(), workspaceId, fiscalYearId: created!.id, tier: defaultTier.tier,
            settings: { ...tierSettings, displayName: String(tierSettings.displayName).trim() },
            createdAt: now, updatedAt: now,
          };
        });
        const assignments = activateImmediately ? planActivationAssignments({
          workspaceId, fiscalYear: created, tiers,
          members: membersRequest.result as MemberRecord[],
          assignments: assignmentsRequest.result as MemberFiscalYearRecord[],
          fiscalYears: years, groupConfiguration: configuration, timestamp: now,
        }) : [];
        fiscalYearStore.add(created);
        for (const tier of tiers) transaction.objectStore("tierSettings").add(tier);
        for (const assignment of assignments) transaction.objectStore("memberFiscalYears").add(assignment);
        transaction.objectStore("auditLogs").add({
          id: makeId(), workspaceId, fiscalYearId: created.id,
          action: "fiscal_year.created", entityType: "fiscal_year", entityId: created.id,
          details: { name, startsOn, endsOn, distributionOn, collectionSchedule, status: created.status, assignedMembers: assignments.length },
          occurredAt: now, createdAt: now, updatedAt: now,
        } satisfies AuditLogRecord);
      } catch (error) { fail(error); }
    };
    for (const request of [workspaceRequest, yearsRequest, settingsRequest, membersRequest, assignmentsRequest]) {
      request.onsuccess = apply;
      request.onerror = () => fail(request.error ?? new Error("Unable to read fiscal-year creation data."));
    }
    transaction.oncomplete = () => created ? resolve(created) : reject(new Error("The fiscal year was not created."));
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}

/** Activates a fiscal year only when no other fiscal year is active in the workspace. */
export async function activateFiscalYear(
  workspaceId: string,
  fiscalYearId: string,
): Promise<FiscalYearRecord> {
  await assignExistingMembersOnActivation(workspaceId, fiscalYearId);
  const database = await openDatabase();
  const transaction = database.transaction("fiscalYears", "readonly");
  const request = transaction.objectStore("fiscalYears").get(fiscalYearId);
  const result = await requestPromise(request);
  const fiscalYear = result as FiscalYearRecord | undefined;
  if (!fiscalYear || fiscalYear.workspaceId !== workspaceId) {
    throw new Error("Fiscal year was not found in the selected workspace.");
  }
  return fiscalYear;
}

/** Shared closure gate for ordinary fiscal years and generated demo history. */
export function assertFiscalYearCanClose(
  fiscalYear: FiscalYearRecord,
  loans: LoanRecord[],
  repayments: LoanRepaymentRecord[],
): void {
  if (fiscalYear.status !== "active") throw new Error("Only an active fiscal year can be closed.");
  const payments = repayments.filter((item) => item.workspaceId === fiscalYear.workspaceId && item.fiscalYearId === fiscalYear.id);
  const unsettled = loans.some((loan) => loan.workspaceId === fiscalYear.workspaceId && loan.fiscalYearId === fiscalYear.id &&
    !["rejected", "cancelled"].includes(loan.status) &&
    (loan.status !== "paid" || sumMinor(payments.filter((item) => item.loanId === loan.id && item.memberId === loan.memberId).map((item) => item.amountMinor)) < loan.totalDueMinor));
  if (unsettled) throw new Error("Settle all outstanding loans before closing this fiscal year.");
}

/** Closes only an active, settled fiscal year without changing its financial history. */
export async function closeFiscalYear(workspaceId: string, fiscalYearId: string): Promise<FiscalYearRecord> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");
  const database = await openDatabase();
  const transaction = database.transaction(["workspaces", "fiscalYears", "members", "memberFiscalYears", "loans", "loanRepayments", "auditLogs"], "readwrite");
  const store = transaction.objectStore("fiscalYears");
  const yearRequest = store.get(fiscalYearId);
  const memberRequest = transaction.objectStore("members").index("by-workspace").getAll(workspaceId);
  const assignmentRequest = transaction.objectStore("memberFiscalYears").index("by-fiscal-year").getAll(fiscalYearId);
  const workspaceRequest = transaction.objectStore("workspaces").get(workspaceId);
  const loansRequest = transaction.objectStore("loans").index("by-fiscal-year").getAll(fiscalYearId);
  const repaymentsRequest = transaction.objectStore("loanRepayments").index("by-fiscal-year").getAll(fiscalYearId);
  return new Promise((resolve, reject) => {
    let closed: FiscalYearRecord | undefined;
    let failure: Error | undefined;
    let ready = 0;
    const apply = () => {
      if (++ready !== 6) return;
      try {
        const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
        if (!workspace || workspace.isArchived) throw new Error("Workspace was not found or is archived.");
        const existing = yearRequest.result as FiscalYearRecord | undefined;
        if (!existing || existing.workspaceId !== workspaceId) throw new Error("Fiscal year was not found in the selected workspace.");
        if (existing.status === "closed") { closed = existing; return; }
        assertFiscalYearCanClose(existing, loansRequest.result as LoanRecord[], repaymentsRequest.result as LoanRepaymentRecord[]);
        const now = timestamp();
        const memberStatuses = new Map((memberRequest.result as MemberRecord[]).filter(member => member.workspaceId === workspaceId).map(member => [member.id, member.status]));
        for (const assignment of assignmentRequest.result as MemberFiscalYearRecord[]) {
          if (assignment.workspaceId !== workspaceId || assignment.fiscalYearId !== fiscalYearId || assignment.memberStatus !== undefined) continue;
          const memberStatus = memberStatuses.get(assignment.memberId);
          if (memberStatus) transaction.objectStore("memberFiscalYears").put({ ...assignment, memberStatus });
        }
        closed = { ...existing, status: "closed", closedAt: now, updatedAt: now };
        store.put(closed);
        transaction.objectStore("auditLogs").add({
          id: makeId(), workspaceId, fiscalYearId,
          action: "fiscal_year.closed", entityType: "fiscal_year", entityId: fiscalYearId,
          details: { name: existing.name }, occurredAt: now, createdAt: now, updatedAt: now,
        } satisfies AuditLogRecord);
      } catch (error) {
        failure = error instanceof Error ? error : new Error("The fiscal year could not be closed.");
        transaction.abort();
      }
    };
    for (const request of [yearRequest, workspaceRequest, loansRequest, repaymentsRequest, memberRequest, assignmentRequest]) request.onsuccess = apply;
    transaction.oncomplete = () => closed ? resolve(closed) : reject(new Error("The fiscal year could not be closed."));
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}

/** Permanently deletes a non-active fiscal year and all records owned by that year. */
export async function deleteFiscalYear(workspaceId: string, fiscalYearId: string): Promise<void> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");

  const database = await openDatabase();
  const transaction = database.transaction(
    ["fiscalYears", "tierSettings", "memberFiscalYears", "contributions", "loans", "loanRepayments", "distributions", "auditLogs"],
    "readwrite",
  );
  const fiscalYearStore = transaction.objectStore("fiscalYears");
  const tierStore = transaction.objectStore("tierSettings");
  const assignmentStore = transaction.objectStore("memberFiscalYears");
  const contributionStore = transaction.objectStore("contributions");
  const loanStore = transaction.objectStore("loans");
  const repaymentStore = transaction.objectStore("loanRepayments");
  const distributionStore = transaction.objectStore("distributions");
  const auditStore = transaction.objectStore("auditLogs");

  return new Promise((resolve, reject) => {
    let failure: Error | undefined;
    let deleted = false;
    const fail = (error: Error) => {
      if (failure) return;
      failure = error;
      try { transaction.abort(); } catch { /* transaction may already be inactive */ }
    };

    const request = fiscalYearStore.get(fiscalYearId);
    request.onsuccess = () => {
      const fiscalYear = request.result as FiscalYearRecord | undefined;
      if (!fiscalYear || fiscalYear.workspaceId !== workspaceId) {
        fail(new Error("Fiscal year was not found in the selected workspace."));
        return;
      }
      if (fiscalYear.status === "active") {
        fail(new Error("An active fiscal year cannot be deleted. Close it first."));
        return;
      }

      const queries = [
        tierStore.index("by-fiscal-year").getAll(fiscalYearId),
        assignmentStore.index("by-fiscal-year").getAll(fiscalYearId),
        contributionStore.index("by-fiscal-year").getAll(fiscalYearId),
        loanStore.index("by-fiscal-year").getAll(fiscalYearId),
        repaymentStore.index("by-fiscal-year").getAll(fiscalYearId),
        distributionStore.index("by-fiscal-year").getAll(fiscalYearId),
      ];
      const results: Array<Array<{ id: string; workspaceId: string }>> = new Array(queries.length);
      let completed = 0;

      queries.forEach((query, index) => {
        query.onsuccess = () => {
          results[index] = query.result as Array<{ id: string; workspaceId: string }>;
          completed += 1;
          if (completed !== queries.length) return;

          // Keep the delete scoped to the selected group even if the local DB contains stale/malformed rows.
          for (const [store, records] of [
            [tierStore, results[0]],
            [assignmentStore, results[1]],
            [contributionStore, results[2]],
            [loanStore, results[3]],
            [repaymentStore, results[4]],
            [distributionStore, results[5]],
          ] as const) {
            for (const record of records) {
              if (record.workspaceId === workspaceId) store.delete(record.id);
            }
          }

          fiscalYearStore.delete(fiscalYearId);
          const now = timestamp();
          auditStore.add({
            id: makeId(),
            workspaceId,
            action: "fiscal_year.deleted",
            entityType: "fiscal_year",
            entityId: fiscalYearId,
            details: {
              name: fiscalYear.name,
              startsOn: fiscalYear.startsOn,
              endsOn: fiscalYear.endsOn,
              status: fiscalYear.status,
              deletedRecords: {
                tierSettings: results[0].length,
                memberAssignments: results[1].length,
                contributions: results[2].length,
                loans: results[3].length,
                repayments: results[4].length,
                distributions: results[5].filter((item) => item.workspaceId === workspaceId).length,
              },
            },
            occurredAt: now,
            createdAt: now,
            updatedAt: now,
          });
          deleted = true;
        };
        query.onerror = () => fail(query.error ?? new Error("Unable to load fiscal-year records for deletion."));
      });
    };

    request.onerror = () => fail(request.error ?? new Error("Unable to read the fiscal year."));
    transaction.oncomplete = () => deleted ? resolve() : reject(failure ?? new Error("The fiscal year was not deleted."));
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}

export interface FiscalYearSettings {
    maxTotalHeads?: number | null;
    maxHeadsPerMember?: number | null;
    headRestrictionsEnabled?: boolean;
    retentionMonths?: number;
  }
  
  export interface UpdateFiscalYearInput {
    name?: string;
    startsOn?: string;
    endsOn?: string;
    distributionOn?: string;
    collectionSchedule?: CollectionSchedule;
    settings?: FiscalYearSettings;
  }
  
  export interface TierConfiguration {
    displayName?: string;
    enabled?: boolean;
    maxHeadsPerMember?: number | null;
    loanEligible?: boolean;
    loanLimitMode?: "member_contribution" | "total_contribution" | "custom_amount";
    maximumLoanMinor?: number | null;
  }
  
  export type MemberFiscalYearAssignment = MemberFiscalYearRecord;
  
  export interface FiscalYearConfiguration {
    fiscalYear: FiscalYearRecord;
    tiers: TierSettingRecord[];
    groupConfiguration?: GroupConfiguration;
    assignments: Array<MemberFiscalYearAssignment & { memberName: string; currentHeads: number; memberStatus?: "active" | "inactive" }>;
  }
  
  const TIER_ORDER: TierSettingRecord["tier"][] = ["bronze", "silver", "gold"];
  
  function validateOptionalLimit(value: number | null | undefined, label: string): number | null | undefined {
    if (value === undefined || value === null) return value;
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(label + " must be a whole number of zero or greater.");
    }
    return value;
  }
  
  function validateTierConfiguration(settings: Record<string, unknown>): void {
    if (settings.maxHeadsPerMember !== undefined) {
      validateOptionalLimit(settings.maxHeadsPerMember as number | null, "Tier maximum heads");
    }
    if (settings.loanLimitMode !== undefined &&
        !["member_contribution", "total_contribution", "custom_amount"].includes(String(settings.loanLimitMode))) {
      throw new Error("Invalid loan limit mode.");
    }
    if (settings.maximumLoanMinor !== undefined && settings.maximumLoanMinor !== null &&
        (!Number.isSafeInteger(settings.maximumLoanMinor) || Number(settings.maximumLoanMinor) <= 0)) {
      throw new Error("Tier maximum loan must be a positive whole number of centavos.");
    }
    if (settings.loanLimitMode === "custom_amount" &&
        (!Number.isSafeInteger(settings.maximumLoanMinor) || Number(settings.maximumLoanMinor) <= 0)) {
      throw new Error("A custom loan limit requires a positive whole number of centavos.");
    }
    if (settings.displayName !== undefined && (typeof settings.displayName !== "string" || !settings.displayName.trim())) {
      throw new Error("Tier display name is required.");
    }
    for (const key of ["enabled", "loanEligible"]) {
      if (settings[key] !== undefined && typeof settings[key] !== "boolean") throw new Error("Tier " + key + " must be true or false.");
    }
  }

  function validateTier(tier: string): asserts tier is TierSettingRecord["tier"] {
    if (!TIER_ORDER.includes(tier as TierSettingRecord["tier"])) {
      throw new Error("Choose Bronze, Silver, or Gold.");
    }
  }
  
  function requestPromise<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("The database request failed."));
    });
  }
  
  /** Reads fiscal-year metadata, tier settings, and member assignments for one workspace. */
  export async function getFiscalYearConfiguration(
    workspaceId: string,
    fiscalYearId: string,
  ): Promise<FiscalYearConfiguration> {
    if (!workspaceId.trim()) throw new Error("A workspace must be selected.");
  
    const database = await openDatabase();
    const transaction = database.transaction(
      ["fiscalYears", "tierSettings", "memberFiscalYears", "members", "workspaceSettings"],
      "readonly",
    );
    const fiscalYearRequest = transaction.objectStore("fiscalYears").get(fiscalYearId);
    const tiersRequest = transaction.objectStore("tierSettings").index("by-fiscal-year").getAll(fiscalYearId);
    const assignmentsRequest = transaction.objectStore("memberFiscalYears").index("by-fiscal-year").getAll(fiscalYearId);
    const membersRequest = transaction.objectStore("members").index("by-workspace").getAll(workspaceId);
    const settingsRequest = transaction.objectStore("workspaceSettings").index("by-workspace").getAll(workspaceId);
  
    const [fiscalYear, tiers, assignments, members, settings] = await Promise.all([
      requestPromise(fiscalYearRequest),
      requestPromise(tiersRequest),
      requestPromise(assignmentsRequest),
      requestPromise(membersRequest),
      requestPromise(settingsRequest),
    ]);
  
    const year = fiscalYear as FiscalYearRecord | undefined;
    if (!year || year.workspaceId !== workspaceId) {
      throw new Error("Fiscal year was not found in the selected workspace.");
    }
  
    const memberMap = new Map(
      (members as Array<{ id: string; name: string; heads: number; status?: "active" | "inactive" }>).map((member) => [member.id, member]),
    );
  
    return {
      fiscalYear: year,
      groupConfiguration: (settings as WorkspaceSettingsRecord[])
        .find((item) => item.workspaceId === workspaceId)?.settings.groupConfiguration as GroupConfiguration | undefined,
      tiers: (tiers as TierSettingRecord[])
        .filter((tier) => tier.workspaceId === workspaceId)
        .sort(
        (left, right) => TIER_ORDER.indexOf(left.tier) - TIER_ORDER.indexOf(right.tier),
      ),
      assignments: (assignments as MemberFiscalYearAssignment[])
        .filter((assignment) => assignment.workspaceId === workspaceId)
        .map((assignment) => {
          const member = memberMap.get(assignment.memberId);
          return {
            ...assignment,
            memberName: member?.name ?? "Unknown member",
            currentHeads: getAllocatedHeadsAt(assignment, localDateKey()),
            memberStatus: assignment.memberStatus ?? member?.status,
          };
        }),
    };
  }
  
  /** Updates fiscal-year dates and head/retention limits without changing its identity. */
  export async function updateFiscalYear(
  workspaceId: string,
  fiscalYearId: string,
  input: UpdateFiscalYearInput,
): Promise<FiscalYearRecord> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");

  const database = await openDatabase();
  const transaction = database.transaction(["workspaces", "fiscalYears"], "readwrite");
  const store = transaction.objectStore("fiscalYears");
  const request = store.get(fiscalYearId);
  const workspaceRequest = transaction.objectStore("workspaces").get(workspaceId);

  return new Promise((resolve, reject) => {
    let updated: FiscalYearRecord | undefined;
    let failure: Error | undefined;

    let ready = 0;
    const apply = () => {
      if (++ready !== 2) return;
      try {
        const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
        if (!workspace || workspace.isArchived) throw new Error("Workspace was not found or is archived.");
        const existing = request.result as FiscalYearRecord | undefined;
        if (!existing || existing.workspaceId !== workspaceId) {
          throw new Error("Fiscal year was not found in the selected workspace.");
        }

        if (existing.status !== "draft" || existing.activatedAt || existing.closedAt) {
          throw new Error("Fiscal-year settings are locked after the fiscal year is activated.");
        }

        const name = input.name === undefined ? existing.name : normalizeName(input.name);
        const startsOn = input.startsOn === undefined
          ? existing.startsOn
          : normalizeDate(input.startsOn, "Start date");
        const endsOn = input.endsOn === undefined
          ? existing.endsOn
          : normalizeDate(input.endsOn, "End date");
        if (startsOn > endsOn) {
          throw new Error("Start date must be before or equal to end date.");
        }

        const distributionOn = input.distributionOn === undefined
          ? existing.distributionOn
          : normalizeDate(input.distributionOn, "Sinking fund distribution date");
        if (distributionOn && distributionOn < endsOn) {
          throw new Error("Distribution date cannot precede the fiscal-year end date.");
        }
        const settings = input.settings ?? {};
        const maxTotalHeads = validateOptionalLimit(settings.maxTotalHeads, "Maximum total heads");
        const maxHeadsPerMember = validateOptionalLimit(settings.maxHeadsPerMember, "Maximum heads per member");
        const retentionMonths = settings.retentionMonths;
        if (retentionMonths !== undefined &&
            (!Number.isSafeInteger(retentionMonths) || retentionMonths < 3 || retentionMonths > 60)) {
          throw new Error("Retention months must be a whole number between 3 and 60.");
        }

        const collectionSchedule = input.collectionSchedule === undefined
          ? resolveCollectionSchedule(existing)
          : validateCollectionSchedule(input.collectionSchedule);
        updated = {
          ...existing,
          name,
          startsOn,
          endsOn,
          collectionSchedule,
          ...(distributionOn ? { distributionOn } : {}),
          ...(maxTotalHeads !== undefined ? { maxTotalHeads } : {}),
          ...(maxHeadsPerMember !== undefined ? { maxHeadsPerMember } : {}),
          ...(settings.headRestrictionsEnabled !== undefined
            ? { headRestrictionsEnabled: settings.headRestrictionsEnabled }
            : {}),
          ...(retentionMonths !== undefined ? { retentionMonths } : {}),
          updatedAt: timestamp(),
        };
        store.put(updated);
      } catch (error) {
        failure = error instanceof Error
          ? error
          : new Error("The fiscal year could not be updated.");
        transaction.abort();
      }
    };

    request.onsuccess = apply;
    workspaceRequest.onsuccess = apply;
    request.onerror = () => {
      failure = request.error ?? new Error("Unable to read the fiscal year.");
      transaction.abort();
    };
    transaction.oncomplete = () => {
      if (updated) resolve(updated);
      else reject(new Error("The fiscal year was not updated."));
    };
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}

/** Changes one tier while a fiscal year is still a draft. */
export async function updateTierSetting(
  workspaceId: string,
  fiscalYearId: string,
  tierCode: TierSettingRecord["tier"],
  changes: TierConfiguration,
): Promise<TierSettingRecord> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");
  validateTier(tierCode);
  if (!Object.keys(changes).length) throw new Error("No tier changes were provided.");

  if (changes.maxHeadsPerMember !== undefined) {
    validateOptionalLimit(changes.maxHeadsPerMember, "Tier maximum heads");
  }
  if (changes.loanLimitMode !== undefined &&
      !["member_contribution", "total_contribution", "custom_amount"].includes(changes.loanLimitMode)) {
    throw new Error("Invalid loan limit mode.");
  }
  if (changes.displayName !== undefined && !changes.displayName.trim()) {
    throw new Error("Tier display name is required.");
  }

  const database = await openDatabase();
  const transaction = database.transaction(["workspaces", "fiscalYears", "tierSettings", "workspaceSettings"], "readwrite");
  const workspaceRequest = transaction.objectStore("workspaces").get(workspaceId);
  const fiscalYearStore = transaction.objectStore("fiscalYears");
  const tierStore = transaction.objectStore("tierSettings");
  const fiscalYearRequest = fiscalYearStore.get(fiscalYearId);
  const tierRequest = tierStore.index("by-fiscal-year").getAll(fiscalYearId);
  const settingsRequest = transaction.objectStore("workspaceSettings").index("by-workspace").getAll(workspaceId);

  return new Promise((resolve, reject) => {
    let updated: TierSettingRecord | undefined;
    let failure: Error | undefined;
    let fiscalYear: FiscalYearRecord | undefined;
    let workspaceLoaded = false;
    let tiers: TierSettingRecord[] | undefined;
    let workspaceSettings: WorkspaceSettingsRecord[] | undefined;

    const maybeUpdate = () => {
      if (!fiscalYear || !tiers || !workspaceSettings || !workspaceLoaded) return;
      const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
      if (!workspace || workspace.isArchived) {
        failure = new Error("Workspace was not found or is archived.");
        transaction.abort();
        return;
      }
      if (fiscalYear.workspaceId !== workspaceId) {
        failure = new Error("Fiscal year was not found in the selected workspace.");
        transaction.abort();
        return;
      }
      if (fiscalYear.status !== "draft" || fiscalYear.activatedAt || fiscalYear.closedAt) {
        failure = new Error("Tier settings are locked after the fiscal year is activated.");
        transaction.abort();
        return;
      }

      const current = tiers.find((item) => item.tier === tierCode && item.workspaceId === workspaceId);
      if (!current) {
        failure = new Error("Tier setting was not found for this fiscal year.");
        transaction.abort();
        return;
      }

      const groupTier = (workspaceSettings.find((item) => item.workspaceId === workspaceId)
        ?.settings.groupConfiguration as GroupConfiguration | undefined)?.tiers[tierCode];
      // Old FY rows were initialized with generic modes. Preserve the formerly
      // effective group policy when promoting a draft to an explicit snapshot.
      const inheritedSettings = current.settings.loanPolicyVersion === 1 || !groupTier
        ? current.settings
        : { ...current.settings, loanLimitMode: groupTier.loanLimitMode,
          maximumLoanMinor: groupTier.maximumLoanMinor ?? current.settings.maximumLoanMinor };
      try {
        validateTierConfiguration({ ...inheritedSettings, ...changes });
      } catch (error) {
        failure = error instanceof Error ? error : new Error("Invalid tier settings.");
        transaction.abort();
        return;
      }

      updated = {
        ...current,
        settings: {
          ...inheritedSettings,
          ...changes,
          loanPolicyVersion: 1,
          ...(changes.displayName !== undefined ? { displayName: changes.displayName.trim() } : {}),
        },
        updatedAt: timestamp(),
      };
      tierStore.put(updated);
    };

    workspaceRequest.onsuccess = () => {
      workspaceLoaded = true;
      maybeUpdate();
    };
    fiscalYearRequest.onsuccess = () => {
      fiscalYear = fiscalYearRequest.result as FiscalYearRecord | undefined;
      if (!fiscalYear) {
        failure = new Error("Fiscal year was not found.");
        transaction.abort();
        return;
      }
      maybeUpdate();
    };
    tierRequest.onsuccess = () => {
      tiers = tierRequest.result as TierSettingRecord[];
      maybeUpdate();
    };
    settingsRequest.onsuccess = () => {
      workspaceSettings = settingsRequest.result as WorkspaceSettingsRecord[];
      maybeUpdate();
    };
    fiscalYearRequest.onerror = () => {
      failure = fiscalYearRequest.error ?? new Error("Unable to read the fiscal year.");
      transaction.abort();
    };
    tierRequest.onerror = () => {
      failure = tierRequest.error ?? new Error("Unable to read tier settings.");
      transaction.abort();
    };
    transaction.oncomplete = () => updated ? resolve(updated) : reject(new Error("The tier setting was not updated."));
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}

/** Assigns a member, or schedules permitted head changes without rewriting earlier collection weeks. */
export async function assignMemberToFiscalYear(
  workspaceId: string,
  fiscalYearId: string,
  memberId: string,
  tierCode: TierSettingRecord["tier"],
  allocatedHeads: number,
  options: { enrollOnly?: boolean } = {},
): Promise<MemberFiscalYearAssignment> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");
  validateTier(tierCode);
  const database = await openDatabase();
  const transaction = database.transaction(
    ["workspaces", "fiscalYears", "tierSettings", "memberFiscalYears", "members", "workspaceSettings", "contributions", "auditLogs"],
    "readwrite",
  );
  const assignmentStore = transaction.objectStore("memberFiscalYears");
  const workspaceRequest = transaction.objectStore("workspaces").get(workspaceId);
  const fiscalYearRequest = transaction.objectStore("fiscalYears").get(fiscalYearId);
  const tiersRequest = transaction.objectStore("tierSettings").index("by-fiscal-year").getAll(fiscalYearId);
  const assignmentsRequest = assignmentStore.index("by-fiscal-year").getAll(fiscalYearId);
  const membersRequest = transaction.objectStore("members").index("by-workspace").getAll(workspaceId);
  const settingsRequest = transaction.objectStore("workspaceSettings").index("by-workspace").getAll(workspaceId);
  const contributionsRequest = transaction.objectStore("contributions").index("by-fiscal-year").getAll(fiscalYearId);
  return new Promise((resolve, reject) => {
    let ready = 0;
    let saved: MemberFiscalYearAssignment | undefined;
    let failure: Error | undefined;
    const apply = () => {
      if (++ready !== 7) return;
      try {
        const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
        if (!workspace || workspace.isArchived) throw new Error("Workspace was not found or is archived.");
        const fiscalYear = fiscalYearRequest.result as FiscalYearRecord | undefined;
        if (!fiscalYear || fiscalYear.workspaceId !== workspaceId) throw new Error("Fiscal year was not found in the selected workspace.");
        if (fiscalYear.status !== "active") throw new Error("Members can only be assigned while a fiscal year is active.");
        const members = membersRequest.result as MemberRecord[];
        const member = members.find((item) => item.id === memberId && item.workspaceId === workspaceId);
        if (!member) throw new Error("Member was not found in the selected workspace.");
        const assignments = assignmentsRequest.result as MemberFiscalYearRecord[];
        const settings = (settingsRequest.result as WorkspaceSettingsRecord[])
          .find((item) => item.workspaceId === workspaceId)?.settings ?? {};
        const groupConfiguration = settings.groupConfiguration as GroupConfiguration | undefined;
        const current = assignments.find((item) => item.memberId === memberId && item.workspaceId === workspaceId && item.fiscalYearId === fiscalYearId);
        if (current && options.enrollOnly) throw new Error("This member is already enrolled in the selected fiscal year.");
        const headChange = Boolean(current && current.allocatedHeads !== allocatedHeads);
        if (headChange && groupConfiguration?.information.allowHeadChangesDuringActiveFiscalYear !== true) {
          throw new Error("Head changes during an active fiscal year are disabled by this group's setup policy.");
        }
        const now = timestamp();
        const today = localDateKey();
        const planned = current
          ? planHeadAllocationChange({ assignment: current, fiscalYear, requestedHeads: allocatedHeads, today })
          : undefined;
        saved = {
          ...planned,
          id: current?.id ?? fiscalYearId + ":" + memberId,
          workspaceId, fiscalYearId, memberId, tier: tierCode, allocatedHeads,
          memberStatus: current ? (current.memberStatus ?? member.status) : "active",
          createdAt: current?.createdAt ?? now, updatedAt: now,
        };
        validateMemberAllocation({ workspaceId, fiscalYear, member: { ...member, status: saved.memberStatus ?? "active" }, members, assignments,
          tiers: tiersRequest.result as TierSettingRecord[], groupConfiguration, tier: tierCode,
          allocatedHeads, headHistory: saved.headHistory, asOf: today });
        if (current && headChange) {
          const perHeadMinor = financialPolicy({ settings }).perHeadMinor;
          const paidByWeek = new Map<string, number[]>();
          for (const contribution of contributionsRequest.result as ContributionRecord[]) {
            if (contribution.workspaceId !== workspaceId || contribution.fiscalYearId !== fiscalYearId ||
                contribution.memberId !== memberId) continue;
            const oldHeads = getAllocatedHeadsAt(current, contribution.weekStart);
            const newHeads = getAllocatedHeadsAt(saved, contribution.weekStart);
            if (newHeads >= oldHeads) continue;
            const payments = paidByWeek.get(contribution.weekStart) ?? [];
            payments.push(contribution.amountMinor);
            paidByWeek.set(contribution.weekStart, payments);
          }
          for (const [weekStart, payments] of paidByWeek) {
            const dueMinor = safeMinor(getAllocatedHeadsAt(saved, weekStart) * perHeadMinor, "Contribution due");
            if (sumMinor(payments) > dueMinor) {
              throw new Error("The head decrease would reduce the contribution due below payments already recorded for " + weekStart + ". Existing payments must be preserved.");
            }
          }
        }
        if (current) assignmentStore.put(saved);
        else assignmentStore.add(saved);
        transaction.objectStore("auditLogs").add({
          id: makeId(), workspaceId, fiscalYearId,
          action: "member.assignment_updated", entityType: "member", entityId: memberId,
          details: { name: member.name, tier: tierCode, allocatedHeads,
            ...(current && headChange ? { previousHeads: current.allocatedHeads,
              currentHeads: getAllocatedHeadsAt(current, today), effectiveFrom: getNextHeadChangeDate(fiscalYear, today) } : {}),
          },
          occurredAt: now, createdAt: now, updatedAt: now,
        } satisfies AuditLogRecord);
      } catch (error) {
        failure = error instanceof Error ? error : new Error("The member assignment could not be saved.");
        transaction.abort();
      }
    };
    for (const request of [workspaceRequest, fiscalYearRequest, tiersRequest, assignmentsRequest, membersRequest, settingsRequest, contributionsRequest]) request.onsuccess = apply;
    transaction.oncomplete = () => saved ? resolve(saved) : reject(new Error("The member assignment was not saved."));
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}

/** Activates a draft and carries the active roster's most recent valid allocations. */
export async function assignExistingMembersOnActivation(
  workspaceId: string,
  fiscalYearId: string,
): Promise<MemberFiscalYearAssignment[]> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");
  const database = await openDatabase();
  const transaction = database.transaction(
    ["workspaces", "fiscalYears", "tierSettings", "memberFiscalYears", "members", "workspaceSettings", "auditLogs"],
    "readwrite",
  );
  const fiscalYearStore = transaction.objectStore("fiscalYears");
  const assignmentStore = transaction.objectStore("memberFiscalYears");
  const workspaceRequest = transaction.objectStore("workspaces").get(workspaceId);
  const yearsRequest = fiscalYearStore.index("by-workspace").getAll(workspaceId);
  const tiersRequest = transaction.objectStore("tierSettings").index("by-fiscal-year").getAll(fiscalYearId);
  const assignmentsRequest = assignmentStore.index("by-workspace").getAll(workspaceId);
  const membersRequest = transaction.objectStore("members").index("by-workspace").getAll(workspaceId);
  const settingsRequest = transaction.objectStore("workspaceSettings").index("by-workspace").getAll(workspaceId);
  return new Promise((resolve, reject) => {
    let ready = 0;
    let created: MemberFiscalYearAssignment[] = [];
    let failure: Error | undefined;
    const apply = () => {
      if (++ready !== 6) return;
      try {
        const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
        if (!workspace || workspace.isArchived) throw new Error("Workspace was not found or is archived.");
        const years = yearsRequest.result as FiscalYearRecord[];
        const fiscalYear = years.find((year) => year.id === fiscalYearId && year.workspaceId === workspaceId);
        if (!fiscalYear) throw new Error("Fiscal year was not found in the selected workspace.");
        if (fiscalYear.status === "closed" || fiscalYear.closedAt) throw new Error("A closed fiscal year cannot be reactivated.");
        if (years.some((year) => year.workspaceId === workspaceId && year.status === "active" && year.id !== fiscalYearId)) {
          throw new Error("Another fiscal year is already active. Close it before activating this fiscal year.");
        }
        if (fiscalYear.status === "active") return;
        const collectionSchedule = resolveCollectionSchedule(fiscalYear);
        assertCollectionScheduleOperational(collectionSchedule, fiscalYear);
        const now = timestamp();
        created = planActivationAssignments({
          workspaceId, fiscalYear, tiers: tiersRequest.result as TierSettingRecord[],
          members: membersRequest.result as MemberRecord[],
          assignments: assignmentsRequest.result as MemberFiscalYearRecord[], fiscalYears: years,
          groupConfiguration: (settingsRequest.result as WorkspaceSettingsRecord[])
            .find((item) => item.workspaceId === workspaceId)?.settings.groupConfiguration as GroupConfiguration | undefined,
          timestamp: now,
        });
        for (const assignment of created) assignmentStore.add(assignment);
        {
          fiscalYearStore.put({ ...fiscalYear, collectionSchedule, status: "active", activatedAt: now, updatedAt: now });
          transaction.objectStore("auditLogs").add({
            id: makeId(), workspaceId, fiscalYearId,
            action: "fiscal_year.activated", entityType: "fiscal_year", entityId: fiscalYearId,
            details: { name: fiscalYear.name, collectionSchedule, assignedMembers: created.length },
            occurredAt: now, createdAt: now, updatedAt: now,
          } satisfies AuditLogRecord);
        }
      } catch (error) {
        failure = error instanceof Error ? error : new Error("Unable to activate the fiscal year.");
        transaction.abort();
      }
    };
    for (const request of [workspaceRequest, yearsRequest, tiersRequest, assignmentsRequest, membersRequest, settingsRequest]) request.onsuccess = apply;
    transaction.oncomplete = () => resolve(created);
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}
