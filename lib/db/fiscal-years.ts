import {
  getWorkspaceRecords,
  openDatabase,
  type FiscalYearRecord,
  type LoanRecord,
  type LoanRepaymentRecord,
  type TierSettingRecord,
  type WorkspaceRecord,
  type WorkspaceSettingsRecord,
} from "@/lib/db/indexed-db";
import type { GroupConfiguration } from "@/lib/db/group-configuration";

export interface CreateFiscalYearInput {
  name: string;
  startsOn: string;
  endsOn: string;
  distributionOn?: string;
  /** Set false to create a draft and configure tiers before activation. Defaults to true for legacy workflow parity. */
  activate?: boolean;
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

/**
 * Creates a fiscal year and its default Bronze/Silver/Gold settings atomically.
 * The first fiscal year in a workspace becomes active, matching the legacy
 * workflow. A second active fiscal year is never created implicitly.
 */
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
  if (startsOn > endsOn) {
    throw new Error("Start date must be before or equal to end date.");
  }
  if (distributionOn && distributionOn < endsOn) {
    throw new Error("Distribution date cannot precede the fiscal-year end date.");
  }
  const settings = input.settings ?? {};
  const maxTotalHeads = validateOptionalLimit(settings.maxTotalHeads, "Maximum total heads");
  const maxHeadsPerMember = validateOptionalLimit(settings.maxHeadsPerMember, "Maximum heads per member");
  const retentionMonths = settings.retentionMonths ?? 3;
  if (!Number.isSafeInteger(retentionMonths) || retentionMonths < 3 || retentionMonths > 60) {
    throw new Error("Retention months must be a whole number between 3 and 60.");
  }
  const activateImmediately = input.activate !== false;
  const configuredTiers = DEFAULT_TIERS.map((defaultTier) => {
    const changes = input.tiers?.[defaultTier.tier] ?? {};
    if (changes.maxHeadsPerMember !== undefined) {
      validateOptionalLimit(changes.maxHeadsPerMember, "Tier maximum heads");
    }
    if (changes.loanLimitMode !== undefined &&
        !["member_contribution", "total_contribution"].includes(changes.loanLimitMode)) {
      throw new Error("Invalid loan limit mode for " + defaultTier.tier + ".");
    }
    return {
      tier: defaultTier.tier,
      settings: {
        ...defaultTier.settings,
        ...changes,
        displayName: changes.displayName?.trim() || defaultTier.settings.displayName,
      },
    };
  });

  const database = await openDatabase();
  const transaction = database.transaction(
    ["workspaces", "fiscalYears", "tierSettings"],
    "readwrite",
  );
  const workspaceStore = transaction.objectStore("workspaces");
  const fiscalYearStore = transaction.objectStore("fiscalYears");
  const tierStore = transaction.objectStore("tierSettings");

  return new Promise((resolve, reject) => {
    let created: FiscalYearRecord | undefined;
    let failure: Error | undefined;

    const fail = (error: Error) => {
      failure = error;
      transaction.abort();
    };

    const workspaceRequest = workspaceStore.get(workspaceId);
    workspaceRequest.onsuccess = () => {
      const workspace = workspaceRequest.result as WorkspaceRecord | undefined;
      if (!workspace || workspace.isArchived) {
        fail(new Error("The selected workspace was not found or is archived."));
        return;
      }

      const activeRequest = fiscalYearStore
        .index("by-workspace-status")
        .getAll([workspaceId, "active"]);

      activeRequest.onsuccess = () => {
        if (activeRequest.result.length > 0) {
          fail(new Error("Close the current fiscal year before creating another one."));
          return;
        }

        const now = timestamp();
        created = {
          id: makeId(),
          workspaceId,
          name,
          startsOn,
          endsOn,
          ...(distributionOn ? { distributionOn } : {}),
          status: activateImmediately ? "active" : "draft",
          ...(maxTotalHeads !== undefined ? { maxTotalHeads } : {}),
          ...(maxHeadsPerMember !== undefined ? { maxHeadsPerMember } : {}),
          headRestrictionsEnabled: settings.headRestrictionsEnabled ?? true,
          retentionMonths,
          ...(activateImmediately ? { activatedAt: now } : {}),
          createdAt: now,
          updatedAt: now,
        };

        fiscalYearStore.add(created);
        for (const tier of configuredTiers) {
          const setting: TierSettingRecord = {
            id: makeId(),
            workspaceId,
            fiscalYearId: created.id,
            tier: tier.tier,
            settings: tier.settings,
            createdAt: now,
            updatedAt: now,
          };
          tierStore.add(setting);
        }
      };

      activeRequest.onerror = () =>
        fail(activeRequest.error ?? new Error("Unable to check active fiscal years."));
    };

    workspaceRequest.onerror = () =>
      fail(workspaceRequest.error ?? new Error("Unable to read the selected workspace."));
    transaction.oncomplete = () => {
      if (created) resolve(created);
      else reject(new Error("The fiscal year was not created."));
    };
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

/** Closes a fiscal year without deleting its financial history. */
export async function closeFiscalYear(
  workspaceId: string,
  fiscalYearId: string,
): Promise<FiscalYearRecord> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");

  const database = await openDatabase();
  const transaction = database.transaction(["fiscalYears", "loans", "loanRepayments"], "readwrite");
  const store = transaction.objectStore("fiscalYears");
  const request = store.get(fiscalYearId);

  return new Promise((resolve, reject) => {
    let closed: FiscalYearRecord | undefined;
    let failure: Error | undefined;

    request.onsuccess = () => {
      const existing = request.result as FiscalYearRecord | undefined;
      if (!existing || existing.workspaceId !== workspaceId) {
        failure = new Error("Fiscal year was not found in the selected workspace.");
        transaction.abort();
        return;
      }

      if (existing.status === "closed") {
        closed = existing;
        return;
      }

      const loans = transaction.objectStore("loans").index("by-fiscal-year").getAll(fiscalYearId);
      const repayments = transaction.objectStore("loanRepayments").index("by-fiscal-year").getAll(fiscalYearId);
      let ready = 0;
      const apply = () => {
        if (++ready !== 2) return;
        const payments = (repayments.result as LoanRepaymentRecord[]).filter((item) => item.workspaceId === workspaceId);
        const unsettled = (loans.result as LoanRecord[]).some((loan) =>
          loan.workspaceId === workspaceId &&
          !["rejected", "cancelled"].includes(loan.status) &&
          (loan.status !== "paid" || payments.filter((item) => item.loanId === loan.id).reduce((sum, item) => sum + item.amountMinor, 0) < loan.totalDueMinor)
        );
        if (unsettled) {
          failure = new Error("Settle all outstanding loans before closing this fiscal year.");
          transaction.abort();
          return;
        }
        const now = timestamp();
        closed = { ...existing, status: "closed", closedAt: now, updatedAt: now };
        store.put(closed);
      };
      loans.onsuccess = apply;
      repayments.onsuccess = apply;
    };

    request.onerror = () => {
      failure = request.error ?? new Error("Unable to read the fiscal year.");
      transaction.abort();
    };
    transaction.oncomplete = () => {
      if (closed) resolve(closed);
      else reject(new Error("The fiscal year could not be closed."));
    };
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
    settings?: FiscalYearSettings;
  }
  
  export interface TierConfiguration {
    displayName?: string;
    enabled?: boolean;
    maxHeadsPerMember?: number | null;
    loanEligible?: boolean;
    loanLimitMode?: "member_contribution" | "total_contribution";
  }
  
  export interface MemberFiscalYearAssignment {
    id: string;
    workspaceId: string;
    fiscalYearId: string;
    memberId: string;
    tier: TierSettingRecord["tier"];
    allocatedHeads: number;
    createdAt: string;
    updatedAt: string;
  }
  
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
            currentHeads: member?.heads ?? 0,
            memberStatus: member?.status,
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
  const transaction = database.transaction("fiscalYears", "readwrite");
  const store = transaction.objectStore("fiscalYears");
  const request = store.get(fiscalYearId);

  return new Promise((resolve, reject) => {
    let updated: FiscalYearRecord | undefined;
    let failure: Error | undefined;

    request.onsuccess = () => {
      try {
        const existing = request.result as FiscalYearRecord | undefined;
        if (!existing || existing.workspaceId !== workspaceId) {
          throw new Error("Fiscal year was not found in the selected workspace.");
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

        const settings = input.settings ?? {};
        const maxTotalHeads = validateOptionalLimit(settings.maxTotalHeads, "Maximum total heads");
        const maxHeadsPerMember = validateOptionalLimit(settings.maxHeadsPerMember, "Maximum heads per member");
        const retentionMonths = settings.retentionMonths;
        if (retentionMonths !== undefined &&
            (!Number.isSafeInteger(retentionMonths) || retentionMonths < 3 || retentionMonths > 60)) {
          throw new Error("Retention months must be a whole number between 3 and 60.");
        }

        updated = {
          ...existing,
          name,
          startsOn,
          endsOn,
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
      !["member_contribution", "total_contribution"].includes(changes.loanLimitMode)) {
    throw new Error("Invalid loan limit mode.");
  }
  if (changes.displayName !== undefined && !changes.displayName.trim()) {
    throw new Error("Tier display name is required.");
  }

  const database = await openDatabase();
  const transaction = database.transaction(["fiscalYears", "tierSettings"], "readwrite");
  const fiscalYearStore = transaction.objectStore("fiscalYears");
  const tierStore = transaction.objectStore("tierSettings");
  const fiscalYearRequest = fiscalYearStore.get(fiscalYearId);
  const tierRequest = tierStore.index("by-fiscal-year").getAll(fiscalYearId);

  return new Promise((resolve, reject) => {
    let updated: TierSettingRecord | undefined;
    let failure: Error | undefined;
    let fiscalYear: FiscalYearRecord | undefined;
    let tiers: TierSettingRecord[] | undefined;

    const maybeUpdate = () => {
      if (!fiscalYear || !tiers) return;
      if (fiscalYear.workspaceId !== workspaceId) {
        failure = new Error("Fiscal year was not found in the selected workspace.");
        transaction.abort();
        return;
      }
      if (fiscalYear.status !== "draft") {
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

      updated = {
        ...current,
        settings: {
          ...current.settings,
          ...changes,
          ...(changes.displayName !== undefined ? { displayName: changes.displayName.trim() } : {}),
        },
        updatedAt: timestamp(),
      };
      tierStore.put(updated);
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

/** Assigns or updates a member's tier and allocated heads for a fiscal year. */
export async function assignMemberToFiscalYear(
  workspaceId: string,
  fiscalYearId: string,
  memberId: string,
  tierCode: TierSettingRecord["tier"],
  allocatedHeads: number,
): Promise<MemberFiscalYearAssignment> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");
  validateTier(tierCode);
  if (!Number.isSafeInteger(allocatedHeads) || allocatedHeads < 0) {
    throw new Error("Allocated heads must be a whole number of zero or greater.");
  }

  const database = await openDatabase();
  const transaction = database.transaction(
    ["fiscalYears", "tierSettings", "memberFiscalYears", "members", "workspaceSettings"],
    "readwrite",
  );
  const fiscalYearStore = transaction.objectStore("fiscalYears");
  const tierStore = transaction.objectStore("tierSettings");
  const assignmentStore = transaction.objectStore("memberFiscalYears");
  const memberStore = transaction.objectStore("members");
  const workspaceSettingsRequest = transaction.objectStore("workspaceSettings").index("by-workspace").getAll(workspaceId);

  const fiscalYearRequest = fiscalYearStore.get(fiscalYearId);
  const tierRequest = tierStore.index("by-fiscal-year").getAll(fiscalYearId);
  const assignmentsRequest = assignmentStore.index("by-fiscal-year").getAll(fiscalYearId);
  const memberRequest = memberStore.get(memberId);
  const membersRequest = memberStore.index("by-workspace").getAll(workspaceId);

  return new Promise((resolve, reject) => {
    let completed = 0;
    let fiscalYear: FiscalYearRecord | undefined;
    let tiers: TierSettingRecord[] | undefined;
    let assignments: MemberFiscalYearAssignment[] | undefined;
    let member: { id: string; workspaceId: string; name: string; heads: number; status?: string } | undefined;
    let members: Array<{ id: string; workspaceId: string; heads: number; status?: string }> | undefined;
    let workspaceSettings: WorkspaceSettingsRecord[] | undefined;
    let saved: MemberFiscalYearAssignment | undefined;
    let failure: Error | undefined;

    const fail = (error: Error) => {
      failure = error;
      transaction.abort();
    };

    const validateAndSave = () => {
      completed += 1;
      if (completed !== 6) return;

      if (!fiscalYear || fiscalYear.workspaceId !== workspaceId) {
        fail(new Error("Fiscal year was not found in the selected workspace."));
        return;
      }
      if (fiscalYear.status !== "active") {
        fail(new Error("Members can only be assigned while a fiscal year is active."));
        return;
      }
      if (!member || member.workspaceId !== workspaceId) {
        fail(new Error("Member was not found in the selected workspace."));
        return;
      }

      const tier = tiers?.find((item) => item.tier === tierCode && item.workspaceId === workspaceId);
      if (!tier) {
        fail(new Error("Tier setting was not found for this fiscal year."));
        return;
      }
      if (tier.settings.enabled === false) {
        fail(new Error("The selected tier is disabled for this fiscal year."));
        return;
      }

      const current = assignments?.find((item) => item.memberId === memberId && item.workspaceId === workspaceId);
      const tierMax = tier.settings.maxHeadsPerMember;
      const fiscalYearMax = (fiscalYear as FiscalYearRecord & { maxHeadsPerMember?: number | null }).maxHeadsPerMember;
      const restrictionsEnabled = (fiscalYear as FiscalYearRecord & { headRestrictionsEnabled?: boolean }).headRestrictionsEnabled !== false;

      if (restrictionsEnabled && typeof fiscalYearMax === "number" && allocatedHeads > fiscalYearMax) {
        fail(new Error("Allocated heads exceed the fiscal-year maximum per member of " + fiscalYearMax + "."));
        return;
      }
      const groupConfiguration = workspaceSettings?.find((item) => item.workspaceId === workspaceId)
        ?.settings.groupConfiguration as GroupConfiguration | undefined;
      const groupInformation = groupConfiguration?.information;
      const groupTier = groupConfiguration?.tiers[tierCode];
      if (groupInformation && (members ?? []).filter((item) => item.status === "active").length > groupInformation.maxMembers) {
        fail(new Error("The group has reached its maximum of " + groupInformation.maxMembers + " active members."));
        return;
      }
      const memberLimits = [
        restrictionsEnabled ? fiscalYearMax : null,
        tierMax,
        groupInformation?.maximumHeadsPerMember,
        groupTier?.maxHeadsPerMember,
      ].filter((value): value is number => typeof value === "number");
      const effectiveMemberLimit = memberLimits.length ? Math.min(...memberLimits) : null;
      if (effectiveMemberLimit !== null && allocatedHeads > effectiveMemberLimit) {
        fail(new Error("Allocated heads exceed the configured maximum of " + effectiveMemberLimit + " for this member and tier."));
        return;
      }

      const fiscalYearTotalLimit = restrictionsEnabled
        ? (fiscalYear as FiscalYearRecord & { maxTotalHeads?: number | null }).maxTotalHeads
        : null;
      const totalLimits = [fiscalYearTotalLimit, groupInformation?.totalAvailableHeads]
        .filter((value): value is number => typeof value === "number");
      const effectiveTotalLimit = totalLimits.length ? Math.min(...totalLimits) : null;
      if (effectiveTotalLimit !== null) {
        const otherHeads = (assignments ?? [])
          .filter((item) => item.memberId !== memberId && item.workspaceId === workspaceId)
          .reduce((sum, item) => sum + item.allocatedHeads, 0);
        if (otherHeads + allocatedHeads > effectiveTotalLimit) {
          fail(new Error("Total allocated heads would exceed the configured group / fiscal-year limit of " + effectiveTotalLimit + "."));
          return;
        }
      }

      const now = timestamp();
      saved = {
        id: current?.id ?? fiscalYearId + ":" + memberId,
        workspaceId,
        fiscalYearId,
        memberId,
        tier: tierCode,
        allocatedHeads,
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      };
      assignmentStore.put(saved);
    };

    fiscalYearRequest.onsuccess = () => {
      fiscalYear = fiscalYearRequest.result as FiscalYearRecord | undefined;
      validateAndSave();
    };
    tierRequest.onsuccess = () => {
      tiers = tierRequest.result as TierSettingRecord[];
      validateAndSave();
    };
    assignmentsRequest.onsuccess = () => {
      assignments = assignmentsRequest.result as MemberFiscalYearAssignment[];
      validateAndSave();
    };
    memberRequest.onsuccess = () => {
      member = memberRequest.result as typeof member;
      validateAndSave();
    };
    membersRequest.onsuccess = () => {
      members = membersRequest.result as typeof members;
      validateAndSave();
    };
    workspaceSettingsRequest.onsuccess = () => {
      workspaceSettings = workspaceSettingsRequest.result as WorkspaceSettingsRecord[];
      validateAndSave();
    };

    for (const request of [fiscalYearRequest, tierRequest, assignmentsRequest, memberRequest, membersRequest, workspaceSettingsRequest]) {
      request.onerror = () => fail(request.error ?? new Error("Unable to read fiscal-year assignment data."));
    }

    transaction.oncomplete = () => saved ? resolve(saved) : reject(new Error("The member assignment was not saved."));
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}

/** Assigns existing workspace members to the first enabled tier when activating a year. */
export async function assignExistingMembersOnActivation(
  workspaceId: string,
  fiscalYearId: string,
): Promise<MemberFiscalYearAssignment[]> {
  if (!workspaceId.trim()) throw new Error("A workspace must be selected.");

  const database = await openDatabase();
  const transaction = database.transaction(
    ["fiscalYears", "tierSettings", "memberFiscalYears", "members", "workspaceSettings"],
    "readwrite",
  );
  const fiscalYearStore = transaction.objectStore("fiscalYears");
  const tierStore = transaction.objectStore("tierSettings");
  const assignmentStore = transaction.objectStore("memberFiscalYears");
  const memberStore = transaction.objectStore("members");
  const workspaceSettingsStore = transaction.objectStore("workspaceSettings");

  const fiscalYearRequest = fiscalYearStore.get(fiscalYearId);
  const tierRequest = tierStore.index("by-fiscal-year").getAll(fiscalYearId);
  const assignmentsRequest = assignmentStore.index("by-fiscal-year").getAll(fiscalYearId);
  const membersRequest = memberStore.index("by-workspace").getAll(workspaceId);
  const workspaceYearsRequest = fiscalYearStore.index("by-workspace").getAll(workspaceId);
  const workspaceSettingsRequest = workspaceSettingsStore.index("by-workspace").getAll(workspaceId);

  return new Promise((resolve, reject) => {
    let complete = 0;
    let fiscalYear: FiscalYearRecord | undefined;
    let tiers: TierSettingRecord[] | undefined;
    let assignments: MemberFiscalYearAssignment[] | undefined;
    let members: Array<{ id: string; workspaceId: string; heads: number }> | undefined;
    let workspaceYears: FiscalYearRecord[] | undefined;
    let workspaceSettings: WorkspaceSettingsRecord[] | undefined;
    let created: MemberFiscalYearAssignment[] = [];
    let failure: Error | undefined;

    const fail = (error: Error) => {
      failure = error;
      transaction.abort();
    };

    const apply = () => {
      complete += 1;
      if (complete !== 6) return;

      if (!fiscalYear || fiscalYear.workspaceId !== workspaceId) {
        fail(new Error("Fiscal year was not found in the selected workspace."));
        return;
      }
      if (fiscalYear.status === "closed") {
        fail(new Error("A closed fiscal year cannot be reactivated."));
        return;
      }
      const otherActive = (workspaceYears ?? []).find(
        (year) => year.status === "active" && year.id !== fiscalYearId,
      );
      if (otherActive) {
        fail(new Error("Another fiscal year is already active. Close it before activating this fiscal year."));
        return;
      }
      const firstEnabledTier = TIER_ORDER.find((code) =>
        tiers?.some((tier) => tier.workspaceId === workspaceId && tier.tier === code && tier.settings.enabled !== false),
      );
      if (!firstEnabledTier) {
        fail(new Error("Enable at least one membership tier before activating this fiscal year."));
        return;
      }

      const existingIds = new Set((assignments ?? [])
        .filter((item) => item.workspaceId === workspaceId)
        .map((item) => item.memberId));
      const membersToAssign = (members ?? []).filter(
        (member) => member.workspaceId === workspaceId && !existingIds.has(member.id),
      );
      const firstTier = tiers?.find((tier) => tier.tier === firstEnabledTier);
      const groupConfiguration = workspaceSettings?.find((item) => item.workspaceId === workspaceId)
        ?.settings.groupConfiguration as GroupConfiguration | undefined;
      const groupInformation = groupConfiguration?.information;
      const groupTier = groupConfiguration?.tiers[firstEnabledTier];
      const tierMax = firstTier?.settings.maxHeadsPerMember;
      const fyMax = (fiscalYear as FiscalYearRecord & { maxHeadsPerMember?: number | null }).maxHeadsPerMember;
      const restrictionsEnabled = (fiscalYear as FiscalYearRecord & { headRestrictionsEnabled?: boolean }).headRestrictionsEnabled !== false;
      const memberLimits = [
        restrictionsEnabled ? fyMax : null,
        tierMax,
        groupInformation?.maximumHeadsPerMember,
        groupTier?.maxHeadsPerMember,
      ].filter((value): value is number => typeof value === "number");
      const effectiveMemberLimit = memberLimits.length ? Math.min(...memberLimits) : null;
      if (effectiveMemberLimit !== null && membersToAssign.some((member) => member.heads > effectiveMemberLimit)) {
        fail(new Error("One or more existing members exceed the configured maximum of " + effectiveMemberLimit + " heads per member. Review assignments before activating."));
        return;
      }
      const activeMemberCount = (members ?? []).filter((member) => member.workspaceId === workspaceId && (member as { status?: string }).status === "active").length;
      if (groupInformation && activeMemberCount > groupInformation.maxMembers) {
        fail(new Error("The group exceeds its configured maximum of " + groupInformation.maxMembers + " active members. Review the roster before activating."));
        return;
      }
      const totalLimit = restrictionsEnabled
        ? (fiscalYear as FiscalYearRecord & { maxTotalHeads?: number | null }).maxTotalHeads
        : null;
      const totalLimits = [totalLimit, groupInformation?.totalAvailableHeads]
        .filter((value): value is number => typeof value === "number");
      const effectiveTotalLimit = totalLimits.length ? Math.min(...totalLimits) : null;
      const existingTotal = (assignments ?? []).reduce((sum, item) => sum + item.allocatedHeads, 0);
      const newTotal = membersToAssign.reduce((sum, member) => sum + member.heads, 0);
      if (effectiveTotalLimit !== null && existingTotal + newTotal > effectiveTotalLimit) {
        fail(new Error("Existing member allocations exceed the configured group / fiscal-year total head limit of " + effectiveTotalLimit + ". Review assignments before activating."));
        return;
      }

      const now = timestamp();
      created = membersToAssign.map((member) => ({
        id: fiscalYearId + ":" + member.id,
        workspaceId,
        fiscalYearId,
        memberId: member.id,
        tier: firstEnabledTier,
        allocatedHeads: member.heads,
        createdAt: now,
        updatedAt: now,
      }));

      for (const assignment of created) assignmentStore.add(assignment);
      if (fiscalYear.status !== "active") {
        fiscalYearStore.put({ ...fiscalYear, status: "active", activatedAt: now, updatedAt: now });
      }
    };

    fiscalYearRequest.onsuccess = () => {
      fiscalYear = fiscalYearRequest.result as FiscalYearRecord | undefined;
      apply();
    };
    tierRequest.onsuccess = () => {
      tiers = tierRequest.result as TierSettingRecord[];
      apply();
    };
    assignmentsRequest.onsuccess = () => {
      assignments = assignmentsRequest.result as MemberFiscalYearAssignment[];
      apply();
    };
    membersRequest.onsuccess = () => {
      members = membersRequest.result as typeof members;
      apply();
    };
    workspaceYearsRequest.onsuccess = () => {
      workspaceYears = workspaceYearsRequest.result as FiscalYearRecord[];
      apply();
    };
    workspaceSettingsRequest.onsuccess = () => {
      workspaceSettings = workspaceSettingsRequest.result as WorkspaceSettingsRecord[];
      apply();
    };

    for (const request of [fiscalYearRequest, tierRequest, assignmentsRequest, membersRequest, workspaceYearsRequest, workspaceSettingsRequest]) {
      request.onerror = () => fail(request.error ?? new Error("Unable to load activation data."));
    }

    transaction.oncomplete = () => resolve(created);
    transaction.onerror = () => reject(failure ?? transactionError(transaction));
    transaction.onabort = () => reject(failure ?? transactionError(transaction));
  });
}
