"use client";

import { useState } from "react";
import type {
  MemberRecord,
  WorkspaceRecord,
  FiscalYearRecord,
} from "@/lib/db/indexed-db";
import DataTable from "@/components/ui/DataTable";

type TierKey = "bronze" | "silver" | "gold";
type TierPolicy = {
  tier: TierKey;
  displayName: string;
  enabled: boolean;
  loanEligible: boolean;
  maxHeadsPerMember: number | null;
  loanLimitMode: string;
  memberCount: number;
};
type Assignment = { memberId: string; tier: TierKey; allocatedHeads: number };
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
    totalAvailable: number | null;
    memberCapacity: number | null;
  };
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
  bronze: "border-orange-200 bg-orange-50/40",
  silver: "border-slate-300 bg-slate-50/70",
  gold: "border-amber-300 bg-amber-50/40",
};
const tierBadge: Record<TierKey, string> = {
  bronze: "border-orange-200 bg-orange-100 text-orange-800",
  silver: "border-slate-300 bg-slate-100 text-slate-700",
  gold: "border-amber-300 bg-amber-100 text-amber-800",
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
  busy,
  onOpenNewMember,
  onUpdateHeads,
  onToggleStatus,
  onDeleteMember,
}: Props) {
  const [savingMemberId, setSavingMemberId] = useState("");
  const assignmentByMember = new Map(
    assignments.map((item) => [item.memberId, item]),
  );
  const activeMemberCount = members.filter(
    (item) => item.status === "active",
  ).length;
  const locked = fiscalYear?.status === "active";
  const orderedTiers: TierKey[] = ["bronze", "silver", "gold"];

  return (
    <div className="space-y-6 animate-content-enter">
      <section>
        <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {fiscalYear?.name ?? "No fiscal year selected"} Member Tier Rules
            </h3>
            <p className="text-xs text-slate-500">
              Tier rules are fixed when the fiscal year starts so the same rules
              apply throughout the year.
            </p>
          </div>
          {locked && (
            <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
              🔒 Rules Set for This Year
            </span>
          )}
          {!locked && fiscalYear && (
            <span className="inline-flex items-center self-start rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
              Not Yet Finalized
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
                        ? "text-slate-500"
                        : "text-emerald-700")
                    }
                  >
                    {tier?.enabled === false ? "Disabled" : "Enabled"}
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Loan Eligibility:</span>
                    <span className="text-right font-semibold text-slate-900">
                      {tier?.loanEligible === false
                        ? "Not Eligible"
                        : "Eligible"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Max Heads / Member:</span>
                    <span className="text-right font-semibold text-slate-900">
                      {tier?.maxHeadsPerMember
                        ? tier.maxHeadsPerMember + " heads"
                        : "Group Pool Cap"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">
                      How Loan Limit Is Set:
                    </span>
                    <span className="min-w-0 max-w-[60%] text-right font-semibold text-slate-900 wrap-anywhere">
                      {loanBasisLabel(
                        tier?.loanLimitMode ?? "member_contribution",
                      )}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:p-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Members & Shares Assigned
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Members: <strong>{activeMemberCount}</strong> /{" "}
              {headPool.memberCapacity ?? "—"} Members · Pool:{" "}
              <strong>{headPool.allocated}</strong> /{" "}
              {headPool.totalAvailable ?? "—"} Shares Assigned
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
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 self-start rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <span className="text-base leading-none">+</span> Add Member
          </button>
        </div>
        <DataTable
          data={members}
          getRowKey={(member) => member.id}
          emptyMessage="No members added yet. Add your first member to get started."
          emptyContent={
            <div className="mx-auto flex max-w-sm flex-col items-center gap-2 px-4 py-8 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No members registered yet
              </p>
              <p className="text-xs leading-5 text-slate-500">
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
          thClassName="border-b border-slate-200 bg-slate-50 px-4 py-3.5 text-[11px] font-bold uppercase tracking-wider text-slate-500"
          tdClassName="border-b border-slate-100 px-4 py-3.5 text-sm align-middle"
          tbodyClassName="divide-y divide-slate-100 text-sm"
          columns={[
            {
              key: "name",
              header: "Member Name",
              minWidth: 165,
              weight: 1.6,
              render: (member) => (
                <>
                  <p className="font-semibold text-slate-900 wrap-anywhere">
                    {member.name}
                  </p>
                  {member.notes && (
                    <p className="mt-0.5 truncate text-[11px] text-slate-400">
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
              cellClassName: "whitespace-nowrap text-xs text-slate-500",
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
                const tier = tiers.find((item) => item.tier === tierKey);
                return (
                  <span
                    className={
                      "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold " +
                      tierBadge[tierKey]
                    }
                  >
                    {tier?.displayName ??
                      tierKey[0].toUpperCase() + tierKey.slice(1)}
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
                const rowSaving = savingMemberId === member.id;
                const updateHeads = async (nextHeads: number) => {
                  if (rowSaving || busy || !locked) return;
                  setSavingMemberId(member.id);
                  try {
                    await onUpdateHeads(member.id, tierKey, nextHeads);
                  } finally {
                    setSavingMemberId("");
                  }
                };
                const unavailableReason = !locked
                  ? "Start or activate a fiscal year before changing member shares."
                  : busy || rowSaving
                    ? "Saving this member's share update…"
                    : null;
                return (
                  <div className="flex flex-col items-center gap-1">
                    <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        aria-label={"Reduce " + member.name + " heads"}
                        title={
                          allocatedHeads <= 1
                            ? "A member must retain at least one share."
                            : (unavailableReason ?? "Reduce assigned shares")
                        }
                        disabled={
                          busy || rowSaving || !locked || allocatedHeads <= 1
                        }
                        onClick={() =>
                          void updateHeads(Math.max(1, allocatedHeads - 1))
                        }
                        className="flex size-11 min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-sm font-bold text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 sm:size-7 sm:min-h-0 sm:min-w-0"
                      >
                        −
                      </button>
                      <span className="min-w-7 text-center font-bold tabular-nums text-slate-900">
                        {allocatedHeads}
                      </span>
                      <button
                        type="button"
                        aria-label={"Increase " + member.name + " heads"}
                        title={
                          !assignment
                            ? "Assign this member to the fiscal year before increasing shares."
                            : (unavailableReason ?? "Increase assigned shares")
                        }
                        disabled={busy || rowSaving || !locked || !assignment}
                        onClick={() => void updateHeads(allocatedHeads + 1)}
                        className="flex size-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-sm font-bold text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 sm:size-7 sm:min-h-0 sm:min-w-0"
                      >
                        +
                      </button>
                    </div>
                    {rowSaving && (
                      <span
                        className="text-[10px] font-medium text-emerald-700"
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
              header: "Weekly Amount Due",
              minWidth: 136,
              weight: 0.95,
              headerClassName: "text-right",
              cellClassName:
                "break-words text-right font-medium tabular-nums text-slate-700 sm:whitespace-nowrap",
              render: (member) =>
                money(
                  (assignmentByMember.get(member.id)?.allocatedHeads ?? 0) *
                    weeklyContributionPerHeadMinor,
                  workspace.currency,
                ),
            },
            {
              key: "contributions",
              header: "Total Contributions This Year",
              minWidth: 185,
              weight: 1.25,
              headerClassName: "text-right whitespace-nowrap",
              cellClassName:
                "break-words text-right font-semibold tabular-nums text-emerald-700 sm:whitespace-nowrap",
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
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-slate-100 text-slate-600")
                  }
                >
                  {member.status === "active" ? "Active" : "Inactive"}
                </span>
              ),
            },
            {
              key: "actions",
              header: "Actions",
              minWidth: 175,
              weight: 1.15,
              headerClassName: "text-right",
              cellClassName: "text-right",
              render: (member) => (
                <div className="flex min-w-0 flex-wrap items-center justify-start gap-2 sm:justify-end">
                  <button
                    type="button"
                    disabled={busy || !locked}
                    title={
                      !locked
                        ? "Start or activate a fiscal year before changing member status."
                        : busy
                          ? "Another group action is in progress."
                          : member.status === "active"
                            ? "Deactivate this member."
                            : "Reactivate this member."
                    }
                    onClick={() => onToggleStatus(member)}
                    className="min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:px-2.5 sm:py-1.5 sm:text-[11px]"
                  >
                    {member.status === "active" ? "Deactivate" : "Reactivate"}
                  </button>
                  {member.status === "inactive" && (
                    <button
                      type="button"
                      disabled={busy}
                      title={
                        busy
                          ? "Another group action is in progress."
                          : "Permanently delete this inactive member."
                      }
                      onClick={() => onDeleteMember(member)}
                      className="min-h-11 shrink-0 cursor-pointer whitespace-nowrap rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-40 sm:min-h-0 sm:px-2.5 sm:py-1.5 sm:text-[11px]"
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
    </div>
  );
}
