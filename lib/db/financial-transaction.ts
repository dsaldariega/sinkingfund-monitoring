import { openDatabase, type WorkspaceSettingsRecord, type StoreName } from "@/lib/db/indexed-db";
import type { FinancialContext } from "@/lib/db/financial-rules";

const stores: StoreName[] = ["workspaces", "fiscalYears", "members", "memberFiscalYears", "tierSettings",
  "workspaceSettings", "contributions", "loans", "loanRepayments", "distributions", "auditLogs"];

/** Read checks and writes share one transaction, including lifecycle and policy records. */
export async function financialTransaction<T>(workspaceId: string, fiscalYearId: string,
  mode: IDBTransactionMode, apply: (context: FinancialContext, tx: IDBTransaction) => T): Promise<T> {
  if (!workspaceId.trim() || !fiscalYearId.trim()) throw new Error("Select a group and fiscal year first.");
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let failure: unknown;
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => reject(failure ?? tx.error ?? new Error("Financial transaction was aborted."));
    // Read-only views need only this FY. Writes must still see the full workspace
    // for cross-year reference IDs and transactional financial safeguards.
    const readYearOnly = mode === "readonly";
    const scopedRecords = (name: StoreName) =>
      tx.objectStore(name).index(readYearOnly ? "by-fiscal-year" : "by-workspace")
        .getAll(readYearOnly ? fiscalYearId : workspaceId);
    const requests = {
      workspace: tx.objectStore("workspaces").get(workspaceId),
      fiscalYear: tx.objectStore("fiscalYears").get(fiscalYearId),
      members: tx.objectStore("members").index("by-workspace").getAll(workspaceId),
      assignments: scopedRecords("memberFiscalYears"),
      tiers: scopedRecords("tierSettings"),
      settings: tx.objectStore("workspaceSettings").index("by-workspace").getAll(workspaceId),
      contributions: scopedRecords("contributions"),
      loans: scopedRecords("loans"),
      repayments: scopedRecords("loanRepayments"),
      distributions: scopedRecords("distributions"),
    };
    let remaining = Object.keys(requests).length;
    const inYear = <R extends { workspaceId: string; fiscalYearId: string }>(rows: R[]) =>
      rows.filter(row => row.workspaceId === workspaceId && row.fiscalYearId === fiscalYearId);
    Object.values(requests).forEach(request => {
      request.onsuccess = () => {
        remaining -= 1;
        if (remaining !== 0) return;
        try {
          const workspace = requests.workspace.result;
          const fiscalYear = requests.fiscalYear.result;
          if (!workspace || workspace.isArchived) throw new Error("Workspace was not found or is archived.");
          if (!fiscalYear || fiscalYear.workspaceId !== workspaceId) throw new Error("Fiscal year was not found in this workspace.");
          const assignments = inYear(requests.assignments.result as import("@/lib/db/indexed-db").MemberFiscalYearRecord[]);
          const statusByMember = new Map(assignments.map(row => [row.memberId, row.memberStatus]));
          const members = (requests.members.result as import("@/lib/db/indexed-db").MemberRecord[]).filter(row => statusByMember.has(row.id)).map(row => ({ ...row, status: statusByMember.get(row.id) ?? row.status }));
          result = apply({ workspace, fiscalYear, members,
            assignments, tiers: inYear(requests.tiers.result),
            settings: (requests.settings.result as WorkspaceSettingsRecord[])[0]?.settings ?? {},
            contributions: inYear(requests.contributions.result), loans: inYear(requests.loans.result),
            repayments: inYear(requests.repayments.result), distributions: inYear(requests.distributions.result),
            allContributions: requests.contributions.result, allLoans: requests.loans.result }, tx);
        } catch (error) { failure = error; tx.abort(); }
      };
    });
  });
}
