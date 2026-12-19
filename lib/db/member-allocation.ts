import type { GroupConfiguration } from "@/lib/db/group-configuration";
import type {
  FiscalYearRecord,
  MemberFiscalYearRecord,
  MemberRecord,
  TierSettingRecord,
} from "@/lib/db/indexed-db";

export interface MemberAllocationInput {
  workspaceId: string;
  fiscalYear: FiscalYearRecord;
  member: MemberRecord;
  members: MemberRecord[];
  assignments: MemberFiscalYearRecord[];
  tiers: TierSettingRecord[];
  groupConfiguration?: GroupConfiguration;
  tier: TierSettingRecord["tier"];
  allocatedHeads: number;
}

const TIER_ORDER: TierSettingRecord["tier"][] = ["bronze", "silver", "gold"];

/** Shared allocation invariants for ordinary writes, activation, and demo data. */
export function validateMemberAllocation(input: MemberAllocationInput): void {
  const { workspaceId, fiscalYear, member, tiers, assignments, groupConfiguration, tier, allocatedHeads } = input;
  if (fiscalYear.workspaceId !== workspaceId || member.workspaceId !== workspaceId) {
    throw new Error("Member and fiscal year must belong to the selected workspace.");
  }
  if (!Number.isSafeInteger(allocatedHeads) || allocatedHeads < 0) {
    throw new Error("Allocated heads must be a whole number of zero or greater.");
  }
  const tierSetting = tiers.find((item) => item.workspaceId === workspaceId && item.fiscalYearId === fiscalYear.id && item.tier === tier);
  const groupTier = groupConfiguration?.tiers[tier];
  if (!tierSetting || tierSetting.settings.enabled === false || groupTier?.enabled === false) {
    throw new Error("The selected tier is unavailable or disabled for this fiscal year.");
  }
  const information = groupConfiguration?.information;
  const restrictionsEnabled = fiscalYear.headRestrictionsEnabled !== false;
  const memberLimits = [
    restrictionsEnabled ? fiscalYear.maxHeadsPerMember : null,
    tierSetting.settings.maxHeadsPerMember,
    information?.maximumHeadsPerMember,
    groupTier?.maxHeadsPerMember,
  ].filter((value): value is number => typeof value === "number");
  if (memberLimits.some((limit) => allocatedHeads > limit)) {
    throw new Error("Allocated heads exceed the configured maximum of " + Math.min(...memberLimits) + " for this member and tier.");
  }

  // Replace the candidate in the roster so a reactivation is counted before it is saved.
  const roster = input.members.filter((item) => item.workspaceId === workspaceId && item.id !== member.id).concat(member);
  const activeMemberIds = new Set(roster.filter((item) => item.status === "active").map((item) => item.id));
  if (information && activeMemberIds.size > information.maxMembers) {
    throw new Error("The group has reached its maximum of " + information.maxMembers + " active members.");
  }
  const otherHeads = assignments
    .filter((item) => item.workspaceId === workspaceId && item.fiscalYearId === fiscalYear.id && item.memberId !== member.id && activeMemberIds.has(item.memberId))
    .reduce((sum, item) => sum + item.allocatedHeads, 0);
  const totalHeads = otherHeads + (member.status === "active" ? allocatedHeads : 0);
  if (!Number.isSafeInteger(totalHeads)) throw new Error("The total allocated heads exceed the supported whole-number range.");
  const totalLimits = [
    restrictionsEnabled ? fiscalYear.maxTotalHeads : null,
    information?.totalAvailableHeads,
  ].filter((value): value is number => typeof value === "number");
  if (totalLimits.some((limit) => totalHeads > limit)) {
    throw new Error("Total active allocated heads would exceed the configured group / fiscal-year limit of " + Math.min(...totalLimits) + ".");
  }
}

/** Finds a valid initial tier without changing any saved profile or historical assignment. */
export function chooseInitialTier(
  input: Omit<MemberAllocationInput, "tier">,
): TierSettingRecord["tier"] {
  let failure: unknown;
  for (const tier of TIER_ORDER) {
    if (!input.tiers.some((item) => item.workspaceId === input.workspaceId && item.fiscalYearId === input.fiscalYear.id && item.tier === tier && item.settings.enabled !== false) || input.groupConfiguration?.tiers[tier]?.enabled === false) continue;
    try {
      validateMemberAllocation({ ...input, tier });
      return tier;
    } catch (error) {
      failure = error;
    }
  }
  throw failure instanceof Error ? failure : new Error("Enable a tier that can accommodate this member's heads.");
}

export interface ActivationAssignmentsInput {
  workspaceId: string;
  fiscalYear: FiscalYearRecord;
  tiers: TierSettingRecord[];
  members: MemberRecord[];
  assignments: MemberFiscalYearRecord[];
  fiscalYears: FiscalYearRecord[];
  groupConfiguration?: GroupConfiguration;
  timestamp: string;
}

/** Plans new-year assignments while preserving every previous year's records. */
export function planActivationAssignments(input: ActivationAssignmentsInput): MemberFiscalYearRecord[] {
  const { workspaceId, fiscalYear, tiers, groupConfiguration } = input;
  const members = input.members.filter((member) => member.workspaceId === workspaceId && member.status === "active");
  const existing = input.assignments.filter((item) => item.workspaceId === workspaceId && item.fiscalYearId === fiscalYear.id);
  const priorYears = new Map(input.fiscalYears
    .filter((year) => year.workspaceId === workspaceId && year.id !== fiscalYear.id && year.startsOn < fiscalYear.startsOn && year.status !== "draft")
    .map((year) => [year.id, year]));
  if (!TIER_ORDER.some((code) => tiers.some((tier) => tier.workspaceId === workspaceId && tier.fiscalYearId === fiscalYear.id && tier.tier === code && tier.settings.enabled !== false && groupConfiguration?.tiers[code]?.enabled !== false))) {
    throw new Error("Enable at least one membership tier before activating this fiscal year.");
  }
  const created: MemberFiscalYearRecord[] = [];
  for (const member of members) {
    if (existing.some((item) => item.memberId === member.id)) continue;
    const history = input.assignments
      .filter((item) => item.workspaceId === workspaceId && item.memberId === member.id && priorYears.has(item.fiscalYearId))
      .sort((left, right) => priorYears.get(right.fiscalYearId)!.startsOn.localeCompare(priorYears.get(left.fiscalYearId)!.startsOn) || right.updatedAt.localeCompare(left.updatedAt));
    const base = { workspaceId, fiscalYear, member, members, assignments: [], tiers, groupConfiguration };
    const previous = history.find((assignment) => {
      try {
        validateMemberAllocation({ ...base, tier: assignment.tier, allocatedHeads: assignment.allocatedHeads });
        return true;
      } catch {
        return false;
      }
    });
    if (history.length && !previous) {
      throw new Error("No previous tier and head allocation for " + member.name + " fits this fiscal year's rules. Review the draft rules before activating.");
    }
    const allocatedHeads = previous?.allocatedHeads ?? member.heads;
    const tier = previous?.tier ?? chooseInitialTier({ ...base, allocatedHeads });
    created.push({
      id: fiscalYear.id + ":" + member.id,
      workspaceId,
      fiscalYearId: fiscalYear.id,
      memberId: member.id,
      tier,
      allocatedHeads,
      createdAt: input.timestamp,
      updatedAt: input.timestamp,
    });
  }
  const planned = [...existing, ...created];
  for (const member of members) {
    const assignment = planned.find((item) => item.memberId === member.id)!;
    validateMemberAllocation({ workspaceId, fiscalYear, member, members, assignments: planned, tiers, groupConfiguration, tier: assignment.tier, allocatedHeads: assignment.allocatedHeads });
  }
  return created;
}
