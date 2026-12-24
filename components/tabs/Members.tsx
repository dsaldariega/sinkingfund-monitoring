"use client";

import { useState } from "react";
import type {
  MemberRecord,
  WorkspaceRecord,
  FiscalYearRecord,
} from "@/lib/db/indexed-db";
import DataTable from "@/components/ui/DataTable";
import MemberStatementDialog from "@/components/workspaces/MemberStatementDialog";

type TierKey = "bronze" | "silver" | "gold";
type TierPolicy = {
  tier: TierKey;
  displayName: string;
  enabled: boolean;
  loanEligible: boolean;
  maxHeadsPerMember: number | null;
  loanLimitMode: string;
  maximumLoanMinor: number | null;
  memberCount: number;
};
type Assignment = {
  memberId: string;
  tier: TierKey;
  allocatedHeads: number;
  currentHeads: number;
  pendingEffectiveFrom?: string;
};
type Props = {
  workspace: WorkspaceRecord;
  fiscalYear: FiscalYearRecord | undefined;
  members: MemberRecord[];
  assignments: Assignment[];
  tiers: TierPolicy[];
  weeklyContributionPerHeadMinor: number;
  contributionTotals: Record<string, number>;
  headPool: {
    allocated: number;
    current: number;
    reserved: number;
    totalAvailable: number | null;
    memberCapacity: number | null;
  };
  allowHeadChangesDuringActiveFiscalYear: boolean;
  nextHeadChangeDate?: string;
  busy: boolean;
  onOpenNewMember: () => void;
  onUpdateHeads: (
    memberId: string,
    tier: TierKey,
    heads: number,
  ) => Promise<void>;
  onToggleStatus: (member: MemberRecord) => void;
  onDeleteMember: (member: MemberRecord) => void;
};

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format((Number.isFinite(minor) ? minor : 0) / 100);
const dateLabel = (value: string) => {
  const date = new Date(value.length === 10 ? value + "T00:00:00" : value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-PH", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
};
const tierTone: Record<TierKey, string> = {
  bronze: "border-warning/30 bg-warning-soft/40",
  silver: "border-border bg-background/70",
  gold: "border-warning/30 bg-warning-soft/40",
};
const tierBadge: Record<TierKey, string> = {
  bronze: "border-warning/30 bg-warning-soft text-warning-text",
  silver: "border-border bg-background text-text-primary",
  gold: "border-warning/30 bg-warning-soft text-warning-text",
};
const loanBasisLabel = (mode: string) =>
  mode === "total_contribution"
    ? "Total Group FY Contributions"
    : mode === "custom_amount"
      ? "Configured Fixed Loan Limit"
      : "Member's Own FY Contributions";

export default function MembersAndTiers({
  workspace,
  fiscalYear,
  members,
  assignments,
  tiers,
  weeklyContributionPerHeadMinor,
  contributionTotals,
  headPool,
  allowHeadChangesDuringActiveFiscalYear,
  nextHeadChangeDate,
  busy,
  onOpenNewMember,
  onUpdateHeads,
  onToggleStatus,
  onDeleteMember,
}: Props) {
  const [savingMemberId, setSavingMemberId] = useState("");
  const [statementMember, setStatementMember] = useState<{ member: MemberRecord; fiscalYearId: string; workspaceId: string } | null>(null);
  const assignmentByMember = new Map(
    assignments.map((item) => [item.memberId, item]),
  );
  const tierName = (key: TierKey) =>
    tiers.find((item) => item.tier === key)?.displayName ??
    key[0].toUpperCase() + key.slice(1);
  const weeklyDueLabel = (member: MemberRecord) =>
    money(
      (assignmentByMember.get(member.id)?.currentHeads ?? 0) *
        weeklyContributionPerHeadMinor,
      workspace.currency,
    );
  const activeMemberCount = members.filter(
    (item) => item.status === "active",
  ).length;
  const isActiveYear = fiscalYear?.status === "active";
  const orderedTiers: TierKey[] = ["bronze", "silver", "gold"];

  return (
    <div className="space-y-6 animate-content-enter">
      <section>
        <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-base font-bold text-text-primary">
              {fiscalYear?.name ?? "No fiscal year selected"} Member Tier Rules
            </h3>
            <p className="text-xs text-text-muted">
              Tier rules are fixed when the fiscal year starts so the same rules
              apply throughout the year.
            </p>
          </div>
          {isActiveYear && (
            <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-border bg-background px-2.5 py-1 text-xs font-semibold text-text-primary">
              🔒 Rules Set for This Year
            </span>
          )}
          {fiscalYear?.status === "draft" && (
            <span className="inline-flex items-center self-start rounded-full border border-warning/30 bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning-text">
              Not Yet Finalized
            </span>
          )}
          {fiscalYear?.status === "closed" && (
            <span className="inline-flex items-center self-start rounded-full border border-border bg-background px-2.5 py-1 text-xs font-semibold text-text-muted">
              Closed · Read-only
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {orderedTiers.map((tierKey) => {
            const tier = tiers.find((item) => item.tier === tierKey);
            const displayName =
              tier?.displayName ?? tierKey[0].toUpperCase() + tierKey.slice(1);
            return (
              <article
                key={tierKey}
                className={
                  "space-y-3 rounded-2xl border p-4 " + tierTone[tierKey]
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={
                      "inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold " +
                      tierBadge[tierKey]
                    }
                  >
                    {displayName}
                  </span>
                  <span
                    className={
                      "text-xs font-semibold " +
                      (tier?.enabled === false
                        ? "text-text-muted"
                        : "text-primary")
                    }
                  >
                    {tier?.enabled === false ? "Disabled" : "Enabled"}
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="text-text-muted">Loan Eligibility:</span>
                    <span className="text-right font-semibold text-text-primary">
                      {tier?.loanEligible === false
                        ? "Not Eligible"
                        : "Eligible"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-text-muted">Max Heads / Member:</span>
                    <span className="text-right font-semibold text-text-primary">
                      {tier?.maxHeadsPerMember
                        ? tier.maxHeadsPerMember + " heads"
                        : "Group Pool Cap"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-text-muted">
                      How Loan Limit Is Set:
                    </span>
                    <span className="min-w-0 max-w-[60%] text-right font-semibold text-text-primary wrap-anywhere">
                      {loanBasisLabel(
                        tier?.loanLimitMode ?? "member_contribution",
                      )}
                    </span>
                  </div>
                  {tier?.maximumLoanMinor !== null && tier?.maximumLoanMinor !== undefined && (
                    <div className="flex justify-between gap-3">
                      <span className="text-text-muted">Configured Loan Cap:</span>
                      <span className="min-w-0 text-right font-semibold text-text-primary wrap-anywhere">
                        {money(tier.maximumLoanMinor, workspace.currency)}
                      </span>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
        <div className="flex flex-col justify-between gap-4 border-b border-border p-4 sm:flex-row sm:items-center sm:p-5">
          <div>
            <h3 className="text-base font-bold text-text-primary">
              Members & Shares Assigned
            </h3>
            <p className="mt-1 text-xs text-text-muted">
              Members: <strong>{activeMemberCount}</strong> /{" "}
              {headPool.memberCapacity ?? "—"} Members · Pool:{" "}
              <strong>{headPool.current}</strong> /{" "}
              {headPool.totalAvailable ?? "—"} Shares Assigned
              {headPool.reserved > 0 && (
                <>
                  {" "}· <strong>{headPool.reserved}</strong> reserved for scheduled increases
                </>
              )}
              {headPool.totalAvailable !== null && (
                <>
                  {" "}·{" "}
                  <strong>
                    {Math.max(0, headPool.totalAvailable - headPool.allocated)}
                  </strong>{" "}
                  available
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewMember}
            disabled={busy || fiscalYear?.status !== "active"}
            title={
              fiscalYear?.status === "active"
                ? "Add a member to the current fiscal year"
                : "Start a fiscal year before adding members"
            }
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 self-start rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <span className="text-base leading-none">+</span> Add Member
          </button>
        </div>
        <p className="border-b border-border bg-background/50 px-4 py-3 text-xs leading-5 text-text-muted sm:px-5">
          {!fiscalYear
            ? "Start a fiscal year to apply and view the share-change policy chosen during group setup."
            : allowHeadChangesDuringActiveFiscalYear
              ? nextHeadChangeDate
                ? "Share changes start on " +
                  dateLabel(nextHeadChangeDate) +
                  ". The current and earlier collection dues stay unchanged. Scheduled increases reserve capacity until they take effect."
                : "Share changes require an active fiscal year with a remaining scheduled collection date. Earlier dues stay unchanged."
              : "This group's setup locks increases and decreases to existing shares during an active fiscal year. Initial shares can still be assigned when adding a member."}
        </p>
        <DataTable
          data={members}
          getSearchValues={(member) => {
            const assignment = assignmentByMember.get(member.id);
            return [
              member.name,
              member.notes ?? "",
              dateLabel(member.createdAt),
              tierName(assignment?.tier ?? "bronze"),
              String(assignment?.allocatedHeads ?? 0),
              String(assignment?.currentHeads ?? 0),
              assignment?.pendingEffectiveFrom ?? "",
              weeklyDueLabel(member),
              money(contributionTotals[member.id] ?? 0, workspace.currency),
              member.status === "active" ? "Active" : "Inactive",
            ];
          }}
          getRowKey={(member) => member.id}
          emptyMessage="No members added yet. Add your first member to get started."
          emptyContent={
            <div className="mx-auto flex max-w-sm flex-col items-center gap-2 px-4 py-8 text-center">
              <p className="text-sm font-semibold text-text-primary">
                No members registered yet
              </p>
              <p className="text-xs leading-5 text-text-muted">
                Activate a fiscal year first, then choose Add Member to register
                someone and assign their tier and shares. Their contribution and
                loan eligibility details will appear here.
              </p>
            </div>
          }
          tableClassName="w-full min-w-[980px] table-fixed border-collapse text-left"
          mobileColumns={[
            "name",
            "tier",
            "heads",
            "due",
            "contributions",
            "status",
            "actions",
          ]}
          thClassName="border-b border-border bg-background px-4 py-3.5 text-[11px] font-bold uppercase tracking-wider text-text-muted"
          tdClassName="border-b border-border px-4 py-3.5 text-sm align-middle"
          tbodyClassName="divide-y divide-border text-sm"
          columns={[
            {
              key: "name",
              header: "Member Name",
              minWidth: 165,
              weight: 1.6,
              render: (member) => (
                <>
                  <p className="font-semibold text-text-primary wrap-anywhere">
                    {member.name}
                  </p>
                  {member.notes && (
                    <p className="mt-0.5 truncate text-[11px] text-text-muted">
                      {member.notes}
                    </p>
                  )}
                </>
              ),
            },
            {
              key: "joined",
              header: "Joined",
              minWidth: 112,
              weight: 0.75,
              cellClassName: "whitespace-nowrap text-xs text-text-muted",
              render: (member) => dateLabel(member.createdAt),
            },
            {
              key: "tier",
              header: "Tier",
              minWidth: 104,
              weight: 0.7,
              headerClassName: "text-center",
              cellClassName: "text-center",
              render: (member) => {
                const tierKey =
                  assignmentByMember.get(member.id)?.tier ?? "bronze";
                return (
                  <span
                    className={
                      "inline-flex max-w-full items-center wrap-anywhere rounded-full border px-2.5 py-1 text-xs font-semibold " +
                      tierBadge[tierKey]
                    }
                  >
                    {tierName(tierKey)}
                  </span>
                );
              },
            },
            {
              key: "heads",
              header: "Shares Assigned",
              minWidth: 148,
              weight: 1.0,
              headerClassName: "text-center",
              cellClassName: "text-center",
              render: (member) => {
                const assignment = assignmentByMember.get(member.id);
                const tierKey = assignment?.tier ?? "bronze";
                const allocatedHeads = assignment?.allocatedHeads ?? 0;
                const currentHeads = assignment?.currentHeads ?? 0;
                const maximumHeads = tiers.find(
                  (item) => item.tier === tierKey,
                )?.maxHeadsPerMember;
                const rowSaving = savingMemberId === member.id;
                const unavailableReason = !isActiveYear
                  ? fiscalYear?.status === "closed"
                    ? "Closed fiscal years are read-only."
                    : "Start a fiscal year before changing member shares."
                  : !assignment
                    ? "Assign this member to the fiscal year before changing shares."
                    : !allowHeadChangesDuringActiveFiscalYear
                      ? "This group's setup locks existing member shares during an active fiscal year."
                      : !nextHeadChangeDate
                        ? "No scheduled collection date remains within this fiscal year for a share change."
                        : busy || rowSaving
                          ? "A group action is in progress."
                          : null;
                const atMaximum =
                  maximumHeads !== null &&
                  maximumHeads !== undefined &&
                  allocatedHeads >= maximumHeads;
                const updateHeads = async (nextHeads: number) => {
                  if (unavailableReason) return;
                  setSavingMemberId(member.id);
                  try {
                    await onUpdateHeads(member.id, tierKey, nextHeads);
                  } finally {
                    setSavingMemberId("");
                  }
                };
                return (
                  <div className="flex flex-col items-center gap-1">
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        aria-label={"Reduce " + member.name + " heads"}
                        title={
                          unavailableReason ??
                          (allocatedHeads <= 1
                            ? "A member must retain at least one share."
                            : "Reduce shares from the next scheduled collection date")
                        }
                        disabled={
                          Boolean(unavailableReason) || allocatedHeads <= 1
                        }
                        onClick={() =>
                          void updateHeads(Math.max(1, allocatedHeads - 1))
                        }
                        className="flex size-11 min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border text-sm font-bold text-text-muted transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-40 sm:size-7 sm:min-h-0 sm:min-w-0"
                      >
                        −
                      </button>
                      <span className="min-w-7 text-center font-bold tabular-nums text-text-primary">
                        {allocatedHeads}
                      </span>
                      <button
                        type="button"
                        aria-label={"Increase " + member.name + " heads"}
                        title={
                          unavailableReason ??
                          (atMaximum
                            ? "This member's applicable share limit is " +
                              maximumHeads +
                              "."
                            : "Increase shares from the next scheduled collection date")
                        }
                        disabled={Boolean(unavailableReason) || atMaximum}
                        onClick={() => void updateHeads(allocatedHeads + 1)}
                        className="flex size-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border text-sm font-bold text-text-muted transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-40 sm:size-7 sm:min-h-0 sm:min-w-0"
                      >
                        +
                      </button>
                    </div>
                    {assignment?.pendingEffectiveFrom && (
                      <span className="text-[10px] leading-4 text-text-muted">
                        Scheduled from {dateLabel(assignment.pendingEffectiveFrom)}
                        <br />
                        Current: {currentHeads}
                      </span>
                    )}
                    {rowSaving && (
                      <span
                        className="text-[10px] font-medium text-primary"
                        role="status"
                      >
                        Saving shares…
                      </span>
                    )}
                  </div>
                );
              },
            },
            {
              key: "due",
              header: "Amount Due per Collection",
              minWidth: 136,
              weight: 0.95,
              headerClassName: "text-right",
              cellClassName:
                "break-words text-right font-medium tabular-nums text-text-primary",
              render: weeklyDueLabel,
            },
            {
              key: "contributions",
              header: "Total Contributions This Year",
              minWidth: 185,
              weight: 1.25,
              headerClassName: "text-right whitespace-nowrap",
              cellClassName:
                "break-words text-right font-semibold tabular-nums text-primary",
              render: (member) =>
                money(contributionTotals[member.id] ?? 0, workspace.currency),
            },
            {
              key: "status",
              header: "Status",
              minWidth: 106,
              weight: 0.7,
              headerClassName: "text-center",
              cellClassName: "text-center",
              render: (member) => (
                <span
                  className={
                    "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold " +
                    (member.status === "active"
                      ? "border-primary/25 bg-primary/10 text-primary"
                      : "border-border bg-background text-text-muted")
                  }
                >
                  {member.status === "active" ? "Active" : "Inactive"}
                </span>
              ),
            },
            {
              key: "actions",
              header: "Actions",
              minWidth: 214,
              weight: 1.15,
              headerClassName: "text-right",
              cellClassName: "text-right",
              render: (member) => (
                <div className="flex min-w-0 flex-wrap items-center justify-start gap-2 sm:justify-end">
                  <button
                    type="button"
                    disabled={busy || !fiscalYear}
                    onClick={() => fiscalYear && setStatementMember({ member, fiscalYearId: fiscalYear.id, workspaceId: workspace.id })}
                    title="View member details and financial statement"
                    className="min-h-11 shrink-0 rounded-lg border border-primary/25 bg-primary-soft px-3 py-2 text-xs font-semibold text-primary hover:bg-primary-hover-soft disabled:opacity-40 sm:min-h-0 sm:px-2.5 sm:py-1.5 sm:text-[11px]"
                  >
                    View
                  </button>
                  {isActiveYear && <button
                    type="button"
                    disabled={busy || !isActiveYear}
                    title={
                      !isActiveYear
                        ? fiscalYear?.status === "closed"
                          ? "Member status cannot change while viewing a closed fiscal year. Select the active fiscal year."
                          : "Start or activate a fiscal year before changing member status."
                        : busy
                          ? "Another group action is in progress."
                          : member.status === "active"
                            ? "Deactivate this member."
                            : "Reactivate this member."
                    }
                    onClick={() => onToggleStatus(member)}
                    className="min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-border px-3 py-2 text-xs font-semibold text-text-muted transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:px-2.5 sm:py-1.5 sm:text-[11px]"
                  >
                    {member.status === "active" ? "Deactivate" : "Reactivate"}
                  </button>}
                  {isActiveYear && member.status === "inactive" && (
                    <button
                      type="button"
                      disabled={busy}
                      title={
                        busy
                          ? "Another group action is in progress."
                          : "Permanently delete this inactive member."
                      }
                      onClick={() => onDeleteMember(member)}
                      className="min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-danger/25 px-3 py-2 text-xs font-semibold text-danger-text transition hover:bg-danger-soft disabled:opacity-40 sm:min-h-0 sm:px-2.5 sm:py-1.5 sm:text-[11px]"
                    >
                      Delete
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </section>
      {statementMember && fiscalYear && statementMember.fiscalYearId === fiscalYear.id && statementMember.workspaceId === workspace.id && (
        <MemberStatementDialog
          key={statementMember.member.id + ":" + workspace.id + ":" + fiscalYear.id}
          workspaceId={workspace.id}
          memberId={statementMember.member.id}
          memberName={statementMember.member.name}
          fiscalYear={fiscalYear}
          onClose={() => setStatementMember(null)}
        />
      )}
    </div>
  );
}
