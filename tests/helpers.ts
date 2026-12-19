import "fake-indexeddb/auto";
import { DEFAULT_GROUP_CONFIGURATION, type GroupConfiguration } from "@/lib/db/group-configuration";
import { createConfiguredWorkspace } from "@/lib/db/workspaces";
import { createFiscalYear } from "@/lib/db/fiscal-years";
import { createMember } from "@/lib/db/members";
import { openDatabase, type StoreName, type WorkspaceOwnedRecord, type TierSettingRecord } from "@/lib/db/indexed-db";

Object.defineProperty(globalThis, "window", {
  value: { indexedDB: globalThis.indexedDB }, configurable: true,
});

export async function fixture(configure?: (configuration: GroupConfiguration) => void) {
  const configuration = structuredClone(DEFAULT_GROUP_CONFIGURATION);
  configure?.(configuration);
  const workspace = await createConfiguredWorkspace({ name: "Logic test " + crypto.randomUUID(), configuration });
  const year = await createFiscalYear(workspace.id, {
    name: "FY 2020", startsOn: "2020-01-05", endsOn: "2020-12-31", distributionOn: "2021-01-03",
  });
  return { workspace, year, configuration };
}

export type Fixture = Awaited<ReturnType<typeof fixture>>;

export async function addMember(context: Fixture, name: string,
  tier: TierSettingRecord["tier"] = "bronze", heads = 1) {
  const member = await createMember(context.workspace.id, {
    name, heads, fiscalYearId: context.year.id, tier,
  });
  return member;
}

export async function getRows<T extends WorkspaceOwnedRecord>(storeName: Exclude<StoreName, "workspaces">,
  workspaceId: string): Promise<T[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName).objectStore(storeName).index("by-workspace").getAll(workspaceId);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
