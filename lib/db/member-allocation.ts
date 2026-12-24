import type { GroupConfiguration } from "@/lib/db/group-configuration";
import { localDateKey } from "@/lib/db/financial-rules";
import { getAllocatedHeadsAt, getHeadAllocationCapacity } from "@/lib/db/head-allocations";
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
  headHistory?: MemberFiscalYearRecord["headHistory"];
  asOf?: string;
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
  const asOf = input.asOf ?? localDateKey();
  const previous = assignments.find((item) => item.workspaceId === workspaceId &&
    item.fiscalYearId === fiscalYear.id && item.memberId === member.id);
  const candidate: MemberFiscalYearRecord = {
    id: previous?.id ?? fiscalYear.id + ":" + member.id,
    workspaceId, fiscalYearId: fiscalYear.id, memberId: member.id, tier, allocatedHeads,
    memberStatus: member.status,
    headHistory: input.headHistory ?? (previous?.allocatedHeads === allocatedHeads ? previous.headHistory : undefined),
    createdAt: previous?.createdAt ?? member.createdAt,
    updatedAt: previous?.updatedAt ?? member.updatedAt,
  };
  const memberLimits = [
    restrictionsEnabled ? fiscalYear.maxHeadsPerMember : null,
    tierSetting.settings.maxHeadsPerMember,
    information?.maximumHeadsPerMember,
    groupTier?.maxHeadsPerMember,
  ].filter((value): value is number => typeof value === "number");
  const currentAndFutureHeads = [allocatedHeads, getAllocatedHeadsAt(candidate, asOf),
    ...(candidate.headHistory ?? []).filter((entry) => entry.effectiveFrom > asOf)
      .map((entry) => entry.allocatedHeads)];
  if (memberLimits.some((limit) => currentAndFutureHeads.some((heads) => heads > limit))) {
    throw new Error("Allocated heads exceed the configured maximum of " + Math.min(...memberLimits) + " for this member and tier.");
  }

  // Replace the candidate in the roster so a reactivation is counted before it is saved.
  const roster = input.members.filter((item) => item.workspaceId === workspaceId && item.id !== member.id).concat(member);
  const activeMemberIds = new Set(roster.filter((item) => item.id === member.id ? member.status === "active" : assignments.some(row => row.workspaceId === workspaceId && row.fiscalYearId === fiscalYear.id && row.memberId === item.id && (row.memberStatus ?? item.status) === "active")).map((item) => item.id));
  if (information && activeMemberIds.size > information.maxMembers) {
    throw new Error("The group has reached its maximum of " + information.maxMembers + " active members.");
  }
  const planned = assignments.filter((item) => item.workspaceId !== workspaceId ||
    item.fiscalYearId !== fiscalYear.id || item.memberId !== member.id).concat(candidate);
  const totalHeads = getHeadAllocationCapacity(planned, roster, fiscalYear, asOf).allocated;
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
  const existing = input.assignments.filter((item) => item.workspaceId === workspaceId && item.fiscalYearId === fiscalYear.id);
  const priorYears = new Map(input.fiscalYears
    .filter((year) => year.workspaceId === workspaceId && year.id !== fiscalYear.id && year.startsOn < fiscalYear.startsOn && year.status !== "draft")
    .map((year) => [year.id, year]));
  const prior = [...priorYears.values()].sort((left, right) => right.startsOn.localeCompare(left.startsOn))[0];
  const members = input.members.filter((member) => {
    if (member.workspaceId !== workspaceId) return false;
    const current = existing.find(row => row.memberId === member.id);
    if (current) return (current.memberStatus ?? member.status) === "active";
    // Explicit carry-over starts from the immediately preceding year's active roster.
    // Legacy years without an enrollment preference retain the original profile fallback.
    if (fiscalYear.memberEnrollment === "carry-over" && prior) {
      const assignment = input.assignments.find(row => row.workspaceId === workspaceId && row.fiscalYearId === prior.id && row.memberId === member.id);
      return Boolean(assignment && (assignment.memberStatus ?? member.status) === "active");
    }
    return member.status === "active";
  }).map(member => ({ ...member, status: "active" as const }));
  if (!TIER_ORDER.some((code) => tiers.some((tier) => tier.workspaceId === workspaceId && tier.fiscalYearId === fiscalYear.id && tier.tier === code && tier.settings.enabled !== false && groupConfiguration?.tiers[code]?.enabled !== false))) {
    throw new Error("Enable at least one membership tier before activating this fiscal year.");
  }
  if (fiscalYear.memberEnrollment === "empty") return [];
  const created: MemberFiscalYearRecord[] = [];
  for (const member of members) {
    if (existing.some((item) => item.memberId === member.id)) continue;
    const history = input.assignments
      .filter((item) => item.workspaceId === workspaceId && item.memberId === member.id && priorYears.has(item.fiscalYearId))
      .sort((left, right) => priorYears.get(right.fiscalYearId)!.startsOn.localeCompare(priorYears.get(left.fiscalYearId)!.startsOn) || right.updatedAt.localeCompare(left.updatedAt));
    const base = { workspaceId, fiscalYear, member, members, assignments: [], tiers, groupConfiguration };
    const previous = history.find((assignment) => {
      try {
        const allocatedHeads = getAllocatedHeadsAt(assignment, priorYears.get(assignment.fiscalYearId)!.endsOn);
        validateMemberAllocation({ ...base, tier: assignment.tier, allocatedHeads });
        return true;
      } catch {
        return false;
      }
    });
    if (history.length && !previous) {
      throw new Error("No previous tier and head allocation for " + member.name + " fits this fiscal year's rules. Review the draft rules before activating.");
    }
    const allocatedHeads = previous
      ? getAllocatedHeadsAt(previous, priorYears.get(previous.fiscalYearId)!.endsOn)
      : member.heads;
    const tier = previous?.tier ?? chooseInitialTier({ ...base, allocatedHeads });
    created.push({
      id: fiscalYear.id + ":" + member.id,
      workspaceId,
      fiscalYearId: fiscalYear.id,
      memberId: member.id,
      tier,
      allocatedHeads,
      memberStatus: "active",
      createdAt: input.timestamp,
      updatedAt: input.timestamp,
    });
  }
  const planned = [...existing, ...created];
  for (const member of members) {
    const assignment = planned.find((item) => item.memberId === member.id)!;
    validateMemberAllocation({ workspaceId, fiscalYear, member, members, assignments: planned, tiers,
      groupConfiguration, tier: assignment.tier, allocatedHeads: assignment.allocatedHeads, headHistory: assignment.headHistory });
  }
  return created;
}
