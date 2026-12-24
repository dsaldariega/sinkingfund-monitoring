import {
  openDatabase,
  STORE_NAMES,
  type StoreName,
  type WorkspaceRecord,
  type FiscalYearRecord,
  type MemberRecord,
  type ContributionRecord,
  type LoanRecord,
  type LoanRepaymentRecord,
  type SinkingFundDistributionRecord,
  type AuditLogRecord,
} from "@/lib/db/indexed-db";
import { validateGroupConfiguration, type GroupConfiguration } from "@/lib/db/group-configuration";
import { assertCollectionScheduleOperational, isCollectionDate, LEGACY_COLLECTION_SCHEDULE, validateCollectionSchedule, type CollectionSchedule } from "@/lib/db/collection-schedule";
import { calculateSinkingFundDistribution } from "@/lib/db/distributions";

export interface WorkspaceBackup {
  format: "sinking-fund-monitoring-workspace";
  version: 1;
  exportedAt: string;
  workspace: WorkspaceRecord;
  /** Every section is required except distributions in pre-v3 legacy backups. */
  records: Partial<Record<Exclude<StoreName, "workspaces">, unknown[]>>;
}

type BackupStore = Exclude<StoreName, "workspaces">;
type ImportedRecord = Record<string, unknown>;
const BACKUP_STORES = STORE_NAMES.filter((name): name is BackupStore => name !== "workspaces");
const TIERS = ["bronze", "silver", "gold"];

function readRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Unable to read workspace backup data."));
  });
}

function transactionComplete(transaction: IDBTransaction, failure: () => Error | undefined = () => undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(failure() ?? transaction.error ?? new Error("The group backup transaction failed."));
    transaction.onabort = () => reject(failure() ?? transaction.error ?? new Error("The group backup transaction was cancelled."));
  });
}

/** Exports a consistent snapshot of every group-owned store, including empty sections. */
export async function exportWorkspaceBackup(workspaceId: string): Promise<WorkspaceBackup> {
  if (!workspaceId.trim()) throw new Error("Select a sinking fund group before creating a backup.");
  const database = await openDatabase();
  const transaction = database.transaction([...STORE_NAMES], "readonly");
  const completion = transactionComplete(transaction);
  const workspacePromise = readRequest<WorkspaceRecord | undefined>(transaction.objectStore("workspaces").get(workspaceId));
  const recordPromises = BACKUP_STORES.map(async (name) => {
    const records = await readRequest<Array<{ workspaceId: string }>>(
      transaction.objectStore(name).index("by-workspace").getAll(workspaceId),
    );
    return [name, records.filter((record) => record.workspaceId === workspaceId)] as const;
  });
  const [workspace, entries] = await Promise.all([workspacePromise, Promise.all(recordPromises)]);
  await completion;
  if (!workspace) throw new Error("The selected sinking fund group could not be found.");
  return {
    format: "sinking-fund-monitoring-workspace", version: 1,
    exportedAt: new Date().toISOString(), workspace,
    records: Object.fromEntries(entries) as WorkspaceBackup["records"],
  };
}

function invalid(message: string): never {
  throw new Error("Invalid backup: " + message);
}
function object(value: unknown, label: string): ImportedRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid(label + " must be an object.");
  return value as ImportedRecord;
}
function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) invalid(label + " must be a non-empty string.");
  return value;
}
function optionalText(value: unknown, label: string): void {
  if (value !== undefined && typeof value !== "string") invalid(label + " must be text.");
}
function boolean(value: unknown, label: string): void {
  if (typeof value !== "boolean") invalid(label + " must be true or false.");
}
function integer(value: unknown, label: string, minimum = 0): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) {
    invalid(label + " must be a safe whole number of at least " + minimum + ".");
  }
  return value;
}
function total(values: number[], label: string): number {
  return values.reduce((sum, value) => integer(sum + integer(value, label), label), 0);
}
function date(value: unknown, label: string): string {
  const result = text(value, label);
  const parsed = new Date(result + "T00:00:00.000Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== result) {
    invalid(label + " must be a valid YYYY-MM-DD date.");
  }
  return result;
}
function timestamp(value: unknown, label: string): void {
  const result = text(value, label);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(result) || !Number.isFinite(Date.parse(result))) invalid(label + " must be a valid timestamp.");
  date(result.slice(0, 10), label);
}
function choice(value: unknown, choices: string[], label: string): void {
  if (typeof value !== "string" || !choices.includes(value)) invalid(label + " is not supported.");
}
function base(record: ImportedRecord, label: string): void {
  text(record.id, label + " ID");
  timestamp(record.createdAt, label + " createdAt");
  timestamp(record.updatedAt, label + " updatedAt");
}
function unique(records: ImportedRecord[], key: (record: ImportedRecord) => string, label: string): void {
  const keys = new Set<string>();
  for (const record of records) {
    const value = key(record);
    if (keys.has(value)) invalid("Duplicate " + label + ".");
    keys.add(value);
  }
}

/**
 * Validate structure, exact financial snapshots, and ownership links, not today's
 * contribution dates, repayment minimums, or head limits. Historical records are
 * preserved verbatim. Audit links to deleted fiscal years/entities are allowed.
 */
export function validateWorkspaceBackup(value: unknown): WorkspaceBackup {
  let copy: unknown;
  try { copy = structuredClone(value); }
  catch { invalid("The file contains data that cannot be restored."); }
  const candidate = object(copy, "Backup");
  if (candidate.format !== "sinking-fund-monitoring-workspace" || candidate.version !== 1) {
    invalid("The backup format is not supported.");
  }
  timestamp(candidate.exportedAt, "Export timestamp");
  const workspace = object(candidate.workspace, "Group");
  base(workspace, "Group");
  text(workspace.name, "Group name");
  optionalText(workspace.description, "Group description");
  choice(workspace.currency, ["PHP"], "Group currency");
  boolean(workspace.isArchived, "Group archive flag");
  if (workspace.isSample !== undefined) boolean(workspace.isSample, "Group sample flag");
  const sections = object(candidate.records, "Data sections");
  for (const key of Object.keys(sections)) {
    if (!BACKUP_STORES.includes(key as BackupStore)) invalid("Unsupported data section: " + key + ".");
  }
  const records = {} as Record<BackupStore, ImportedRecord[]>;
  for (const name of BACKUP_STORES) {
    const section = sections[name];
    if (section === undefined && name === "distributions") {
      // Schema v1/v2 exports predate this store. The restore transaction also
      // refuses this legacy shape if it would erase an existing payout history.
      records[name] = [];
      continue;
    }
    if (!Array.isArray(section)) invalid("Missing or invalid " + name + " section.");
    records[name] = section.map((value) => {
      const record = object(value, name + " record");
      base(record, name);
      if (record.workspaceId !== workspace.id) invalid(name + " contains a record from another group.");
      return record;
    });
    unique(records[name], (record) => record.id as string, name + " ID");
  }

  const schedules = new Map<unknown, CollectionSchedule>();
  for (const year of records.fiscalYears) {
    text(year.name, "Fiscal year name");
    const startsOn = date(year.startsOn, "Fiscal year start");
    const endsOn = date(year.endsOn, "Fiscal year end");
    if (endsOn < startsOn) invalid("A fiscal year ends before it starts.");
    if (year.distributionOn !== undefined) date(year.distributionOn, "Distribution date");
    choice(year.status, ["draft", "active", "closed"], "Fiscal year status");
    try {
      const schedule = validateCollectionSchedule(year.collectionSchedule === undefined ? LEGACY_COLLECTION_SCHEDULE : year.collectionSchedule);
      if (year.status !== "draft") assertCollectionScheduleOperational(schedule);
      schedules.set(year.id, schedule);
    } catch (error) {
      invalid(error instanceof Error ? error.message : "Invalid fiscal-year collection schedule.");
    }
    if (year.memberEnrollment !== undefined) choice(year.memberEnrollment, ["carry-over", "empty"], "Member enrollment");
    for (const key of ["maxTotalHeads", "maxHeadsPerMember", "retentionMonths"]) {
      if (year[key] !== undefined && year[key] !== null) integer(year[key], "Fiscal year " + key);
    }
    if (year.headRestrictionsEnabled !== undefined) boolean(year.headRestrictionsEnabled, "Fiscal year head restriction flag");
    if (year.activatedAt !== undefined) timestamp(year.activatedAt, "Fiscal year activation");
    if (year.closedAt !== undefined) timestamp(year.closedAt, "Fiscal year closure");
  }
  if (records.fiscalYears.filter((year) => year.status === "active").length > 1) invalid("A group cannot have more than one active fiscal year.");
  for (const member of records.members) {
    text(member.name, "Member name");
    integer(member.heads, "Member heads", 1);
    choice(member.status, ["active", "inactive"], "Member status");
    optionalText(member.notes, "Member notes");
  }

  const years = new Map(records.fiscalYears.map((record) => [record.id, record]));
  const members = new Map(records.members.map((record) => [record.id, record]));
  const requireYear = (record: ImportedRecord, label: string) => {
    const year = years.get(text(record.fiscalYearId, label + " fiscal year ID"));
    if (!year) invalid(label + " references a missing fiscal year.");
    return year;
  };
  const requireMember = (record: ImportedRecord, label: string) => {
    const member = members.get(text(record.memberId, label + " member ID"));
    if (!member) invalid(label + " references a missing member.");
    return member;
  };
  for (const tier of records.tierSettings) {
    requireYear(tier, "Tier");
    choice(tier.tier, TIERS, "Membership tier");
    const settings = object(tier.settings, "Tier settings");
    for (const key of ["enabled", "loanEligible"]) if (settings[key] !== undefined) boolean(settings[key], "Tier " + key);
    for (const key of ["maxHeadsPerMember", "maximumLoanMinor"]) {
      if (settings[key] !== undefined && settings[key] !== null) integer(settings[key], "Tier " + key);
    }
    if (settings.loanLimitMode !== undefined) choice(settings.loanLimitMode, ["member_contribution", "total_contribution", "custom_amount"], "Tier loan limit mode");
  }
  unique(records.tierSettings, (item) => JSON.stringify([item.fiscalYearId, item.tier]), "fiscal-year tier");
  const tierKeys = new Set(records.tierSettings.map((item) => JSON.stringify([item.fiscalYearId, item.tier])));
  for (const assignment of records.memberFiscalYears) {
    const year = requireYear(assignment, "Assignment");
    requireMember(assignment, "Assignment");
    choice(assignment.tier, TIERS, "Assigned tier");
    if (assignment.memberStatus !== undefined) choice(assignment.memberStatus, ["active", "inactive"], "Fiscal-year member status");
    integer(assignment.allocatedHeads, "Allocated heads");
    if (assignment.headHistory !== undefined) {
      if (!Array.isArray(assignment.headHistory) || assignment.headHistory.length === 0) {
        invalid("Head allocation history must contain its fiscal-year baseline.");
      }
      let previousDate = "";
      let lastHeads = 0;
      for (const [index, value] of assignment.headHistory.entries()) {
        const entry = object(value, "Head allocation history entry");
        const effectiveFrom = date(entry.effectiveFrom, "Head allocation effective date");
        lastHeads = integer(entry.allocatedHeads, "Historical allocated heads");
        if (index === 0 && effectiveFrom !== year.startsOn) {
          invalid("Head allocation history must begin on the fiscal-year start date.");
        }
        if (effectiveFrom < (year.startsOn as string) || effectiveFrom > (year.endsOn as string)) {
          invalid("Head allocation effective dates must be within their fiscal year.");
        }
        if (index > 0 && (effectiveFrom <= previousDate || !isCollectionDate(schedules.get(year.id)!, effectiveFrom))) {
          const schedule = schedules.get(year.id)!;
          invalid(schedule.frequency === "weekly" && schedule.collectionDay === 0
            ? "Head allocation changes must use strictly increasing Sunday dates."
            : "Head allocation changes must use strictly increasing scheduled collection dates.");
        }
        previousDate = effectiveFrom;
      }
      if (lastHeads !== assignment.allocatedHeads) {
        invalid("Allocated heads must match the last head allocation history entry.");
      }
    }
    if (!tierKeys.has(JSON.stringify([assignment.fiscalYearId, assignment.tier]))) invalid("An assignment references a missing fiscal-year tier.");
  }
  unique(records.memberFiscalYears, (item) => JSON.stringify([item.fiscalYearId, item.memberId]), "fiscal-year member assignment");
  const assignmentKeys = new Set(records.memberFiscalYears.map((item) => JSON.stringify([item.fiscalYearId, item.memberId])));
  const requireFinancialOwner = (record: ImportedRecord, label: string) => {
    requireYear(record, label);
    requireMember(record, label);
    if (!assignmentKeys.has(JSON.stringify([record.fiscalYearId, record.memberId]))) invalid(label + " references a missing fiscal-year member assignment.");
    choice(record.currency, ["PHP"], label + " currency");
  };

  for (const contribution of records.contributions) {
    requireFinancialOwner(contribution, "Contribution");
    const weekStart = date(contribution.weekStart, "Contribution collection date");
    const schedule = schedules.get(contribution.fiscalYearId)!;
    if (!isCollectionDate(schedule, weekStart)) {
      invalid(schedule.frequency === "weekly" && schedule.collectionDay === 0
        ? "Contribution weeks must start on Sunday."
        : "Contribution date must match its fiscal-year collection schedule.");
    }
    date(contribution.paidAt, "Contribution paid date");
    integer(contribution.amountMinor, "Contribution amount", 1);
    if (contribution.referenceId !== undefined) text(contribution.referenceId, "Contribution reference ID");
    optionalText(contribution.reference, "Contribution reference");
    optionalText(contribution.notes, "Contribution notes");
  }
  unique(records.contributions.filter((item) => item.referenceId !== undefined), (item) => item.referenceId as string, "contribution reference ID");

  for (const loan of records.loans) {
    requireFinancialOwner(loan, "Loan");
    const principal = integer(loan.principalMinor, "Loan principal", 1);
    const interest = integer(loan.interestMinor, "Loan interest");
    if (integer(loan.totalDueMinor, "Loan total due", 1) !== total([principal, interest], "Loan total due")) invalid("A loan total does not match its saved principal and interest.");
    integer(loan.termMonths, "Loan term", 1);
    choice(loan.status, ["pending", "approved", "rejected", "active", "paid", "cancelled"], "Loan status");
    if (loan.referenceId !== undefined) text(loan.referenceId, "Loan reference ID");
  }
  unique(records.loans.filter((item) => item.referenceId !== undefined), (item) => item.referenceId as string, "loan reference ID");
  const loans = new Map(records.loans.map((loan) => [loan.id, loan]));
  const repaymentTotals = new Map<unknown, number>();
  for (const repayment of records.loanRepayments) {
    requireFinancialOwner(repayment, "Repayment");
    const loan = loans.get(text(repayment.loanId, "Repayment loan ID"));
    if (!loan || repayment.memberId !== loan.memberId || repayment.fiscalYearId !== loan.fiscalYearId) invalid("A repayment does not match its loan, member, and fiscal year.");
    date(repayment.paidAt, "Repayment paid date");
    optionalText(repayment.reference, "Repayment reference");
    const amount = integer(repayment.amountMinor, "Repayment amount", 1);
    repaymentTotals.set(loan.id, total([repaymentTotals.get(loan.id) ?? 0, amount], "Loan repayments"));
  }
  for (const loan of records.loans) {
    const repaid = repaymentTotals.get(loan.id) ?? 0;
    const totalDue = loan.totalDueMinor as number;
    if (repaid > totalDue) invalid("Repayments exceed a loan's saved total due.");
    if (loan.status === "paid" && repaid !== totalDue) invalid("A paid loan is not fully repaid.");
    if (loan.status === "active" && repaid === totalDue) invalid("A fully repaid loan must be marked paid.");
    if (["pending", "approved", "rejected", "cancelled"].includes(loan.status as string) && repaid !== 0) invalid("An unissued or cancelled loan has repayments.");
  }

  for (const settingsRecord of records.workspaceSettings) {
    const settings = object(settingsRecord.settings, "Group settings");
    if (settings.weeklyContributionPerHeadMinor !== undefined) integer(settings.weeklyContributionPerHeadMinor, "Weekly contribution per head", 1);
    if (settings.loanMonthlyInterestRatePercent !== undefined) {
      const rate = settings.loanMonthlyInterestRatePercent;
      if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0 || rate > 100) invalid("The group monthly interest rate must be between zero and 100.");
    }
    if (settings.groupConfiguration !== undefined) {
      try {
        // Earlier versions accepted 7/8-month preferences. Keep them and all saved loan
        // snapshots intact; new setup and issuance still use the calculator's supported terms.
        const configuration = validateGroupConfiguration(settings.groupConfiguration as GroupConfiguration, {
          allowLegacyLoanTerms: true,
        });
        boolean(configuration.contributions.allowPartialPayments, "Partial-payment policy");
        boolean(configuration.contributions.allowMultipleHeads, "Multiple-head policy");
        for (const key of ["allowEarlyRepayment", "allowMultipleOutstandingLoans", "approvalRequired"] as const) {
          boolean(configuration.loans[key], "Loan " + key + " policy");
        }
        boolean(configuration.eligibility.requireCurrentContributions, "Current-contribution eligibility policy");
        for (const [name, tier] of Object.entries(configuration.tiers)) {
          boolean(tier.enabled, name + " tier enabled flag");
          boolean(tier.loanEligible, name + " tier loan eligibility flag");
        }
      }
      catch (cause) { invalid("Group policies are invalid. " + (cause instanceof Error ? cause.message : "")); }
    }
  }
  if (records.workspaceSettings.length > 1) invalid("The backup has multiple group settings records.");

  for (const audit of records.auditLogs) {
    text(audit.action, "Audit action");
    text(audit.entityType, "Audit entity type");
    timestamp(audit.occurredAt, "Audit event date");
    object(audit.details, "Audit details");
    if (audit.fiscalYearId !== undefined) text(audit.fiscalYearId, "Audit fiscal year ID");
    if (audit.entityId !== undefined) text(audit.entityId, "Audit entity ID");
  }
  for (const payout of records.distributions) {
    const year = requireYear(payout, "Distribution");
    requireFinancialOwner(payout, "Distribution");
    if (year.status !== "closed") invalid("A distribution belongs to a fiscal year that is not closed.");
    text(payout.memberName, "Distribution member name");
    date(payout.distributionOn, "Scheduled distribution date");
    date(payout.paidAt, "Distribution paid date");
    const contribution = integer(payout.contributionMinor, "Distribution contributions", 1);
    const earnings = integer(payout.earningsShareMinor, "Distribution earnings");
    if (integer(payout.totalMinor, "Distribution total", 1) !== total([contribution, earnings], "Distribution total")) invalid("A distribution total does not match its saved contributions and earnings.");
    choice(payout.allocationMethod, ["contribution_weighted"], "Distribution allocation method");
  }
  unique(records.distributions, (item) => JSON.stringify([item.fiscalYearId, item.memberId]), "member distribution");
  for (const year of records.fiscalYears) {
    const inYear = <T>(items: ImportedRecord[]): T[] => items.filter((item) => item.fiscalYearId === year.id) as T[];
    const yearLoans = inYear<LoanRecord>(records.loans);
    total(yearLoans.map((loan) => loan.principalMinor), "Fiscal-year loan principal");
    total(inYear<LoanRepaymentRecord>(records.loanRepayments).map((item) => item.amountMinor), "Fiscal-year repayments");
    const preview = calculateSinkingFundDistribution({
      group: workspace as unknown as WorkspaceRecord,
      year: year as unknown as FiscalYearRecord,
      members: records.members as unknown as MemberRecord[],
      contributions: inYear<ContributionRecord>(records.contributions),
      loans: yearLoans,
      repayments: inYear<LoanRepaymentRecord>(records.loanRepayments),
      distributions: inYear<SinkingFundDistributionRecord>(records.distributions),
    });
    for (const payout of inYear<SinkingFundDistributionRecord>(records.distributions)) {
      const line = preview.lines.find((item) => item.memberId === payout.memberId);
      if (preview.outstandingLoans || !line || line.contributionMinor !== payout.contributionMinor || line.earningsShareMinor !== payout.earningsShareMinor || line.totalMinor !== payout.totalMinor) {
        invalid("A distribution snapshot does not match the fiscal year's settled financial records.");
      }
    }
  }
  return candidate as unknown as WorkspaceBackup;
}

/**
 * Atomically replaces this one group after preflighting every globally keyed ID.
 * A rejected import cannot delete, merge, or overwrite any group's records.
 */
export async function restoreWorkspaceBackup(
  value: unknown,
  options: { expectedWorkspaceExists?: boolean } = {},
): Promise<WorkspaceRecord> {
  const backup = validateWorkspaceBackup(value);
  const database = await openDatabase();
  const transaction = database.transaction([...STORE_NAMES], "readwrite");
  let failure: Error | undefined;
  const completion = transactionComplete(transaction, () => failure);
  let restored: WorkspaceRecord | undefined;
  try {
    const [existingWorkspace, entries] = await Promise.all([
      readRequest<WorkspaceRecord | undefined>(transaction.objectStore("workspaces").get(backup.workspace.id)),
      Promise.all(BACKUP_STORES.map(async (name) => [
        name,
        await readRequest<Array<{ id: string; workspaceId: string }>>(transaction.objectStore(name).getAll()),
      ] as const)),
    ]);
    // Keep a new-group confirmation from becoming an overwrite (or the reverse)
    // if another tab changed group presence while the backup was under review.
    if (options.expectedWorkspaceExists !== undefined &&
        options.expectedWorkspaceExists !== Boolean(existingWorkspace)) {
      throw new Error("The group's presence changed while this restore was being reviewed. Review the backup again. No data was restored.");
    }
    const existing = Object.fromEntries(entries) as Record<BackupStore, Array<{ id: string; workspaceId: string }>>;
    if (backup.records.distributions === undefined && existing.distributions.some((item) => item.workspaceId === backup.workspace.id)) {
      throw new Error("This legacy backup has no distribution section and cannot replace a group with recorded payouts. Use a complete current backup.");
    }
    for (const name of BACKUP_STORES) {
      const incomingIds = new Set((backup.records[name] ?? []).map((item) => (item as { id: string }).id));
      if (existing[name].some((item) => incomingIds.has(item.id) && item.workspaceId !== backup.workspace.id)) {
        throw new Error("The backup contains a " + name + " ID already owned by another group. No data was restored.");
      }
    }
    restored = { ...backup.workspace };
    if (existingWorkspace) {
      if (existingWorkspace.isSample === undefined) delete restored.isSample;
      else restored.isSample = existingWorkspace.isSample;
    }
    transaction.objectStore("workspaces").put(restored);
    for (const name of BACKUP_STORES) {
      const store = transaction.objectStore(name);
      for (const record of existing[name]) if (record.workspaceId === backup.workspace.id) store.delete(record.id);
      for (const record of backup.records[name] ?? []) store.add(record);
    }
    const restoredAt = new Date().toISOString();
    const audit: AuditLogRecord = {
      id: crypto.randomUUID(), workspaceId: backup.workspace.id,
      action: "workspace.restored", entityType: "workspace", entityId: backup.workspace.id,
      details: { backupExportedAt: backup.exportedAt, restoredAt },
      occurredAt: restoredAt, createdAt: restoredAt, updatedAt: restoredAt,
    };
    transaction.objectStore("auditLogs").add(audit);
  } catch (cause) {
    failure = cause instanceof Error ? cause : new Error("Unable to restore the group backup.");
    try { transaction.abort(); } catch { /* A failed request may already have aborted it. */ }
  }
  await completion;
  if (!restored) throw failure ?? new Error("The group backup was not restored.");
  return restored;
}
