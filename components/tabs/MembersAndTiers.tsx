"use client";

import type { MemberRecord, WorkspaceRecord, FiscalYearRecord } from "@/lib/db/indexed-db";

type TierKey = "bronze" | "silver" | "gold";
type TierPolicy = {
  tier: TierKey; displayName: string; enabled: boolean; loanEligible: boolean;
  maxHeadsPerMember: number | null; loanLimitMode: string; memberCount: number;
};
type Assignment = { memberId: string; tier: TierKey; allocatedHeads: number };
type Props = {
  workspace: WorkspaceRecord; fiscalYear: FiscalYearRecord | undefined;
  members: MemberRecord[]; assignments: Assignment[]; tiers: TierPolicy[];
  weeklyContributionPerHeadMinor: number; contributionTotals: Record<string, number>;
  headPool: { allocated: number; totalAvailable: number | null; memberCapacity: number | null };
  busy: boolean; onOpenNewMember: () => void;
  onUpdateHeads: (memberId: string, tier: TierKey, heads: number) => void;
  onToggleStatus: (member: MemberRecord) => void; onDeleteMember: (member: MemberRecord) => void;
};

const money = (minor: number, currency: string) => new Intl.NumberFormat("en-PH", {
  style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
}).format(minor / 100);
const dateLabel = (value: string) => {
  const date = new Date(value.length === 10 ? value + "T00:00:00" : value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("en-PH", {
    year: "numeric", month: "short", day: "numeric",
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
const loanBasisLabel = (mode: string) => mode === "total_contribution"
  ? "Total Group FY Contributions"
  : mode === "custom_amount" ? "Configured Fixed Loan Limit" : "Member's Own FY Contributions";

export default function MembersAndTiers({
  workspace, fiscalYear, members, assignments, tiers, weeklyContributionPerHeadMinor,
  contributionTotals, headPool, busy, onOpenNewMember, onUpdateHeads, onToggleStatus, onDeleteMember,
}: Props) {
  const assignmentByMember = new Map(assignments.map((item) => [item.memberId, item]));
  const activeMemberCount = members.filter((item) => item.status === "active").length;
  const locked = fiscalYear?.status === "active";
  const orderedTiers: TierKey[] = ["bronze", "silver", "gold"];

  return (
    <div className="space-y-6 animate-content-enter">
      <section>
        <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-base font-bold text-slate-900">{fiscalYear?.name ?? "No fiscal year selected"} Membership Tier Policies</h3>
            <p className="text-xs text-slate-500">Tier rules lock upon fiscal year activation so historical eligibility remains auditable.</p>
          </div>
          {locked && <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">🔒 Locked for Active FY</span>}
          {!locked && fiscalYear && <span className="inline-flex self-start rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">Draft rules</span>}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {orderedTiers.map((tierKey) => {
            const tier = tiers.find((item) => item.tier === tierKey);
            const displayName = tier?.displayName ?? tierKey[0].toUpperCase() + tierKey.slice(1);
            return (
              <article key={tierKey} className={"space-y-3 rounded-2xl border p-4 " + tierTone[tierKey]}>
                <div className="flex items-center justify-between gap-2">
                  <span className={"inline-flex rounded-full border px-3 py-1 text-xs font-bold " + tierBadge[tierKey]}>{displayName}</span>
                  <span className={"text-xs font-semibold " + (tier?.enabled === false ? "text-slate-500" : "text-emerald-700")}>{tier?.enabled === false ? "Disabled" : "Enabled"}</span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-3"><span className="text-slate-500">Loan Eligibility:</span><span className="text-right font-semibold text-slate-900">{tier?.loanEligible === false ? "Not Eligible" : "Eligible"}</span></div>
                  <div className="flex justify-between gap-3"><span className="text-slate-500">Max Heads / Member:</span><span className="text-right font-semibold text-slate-900">{tier?.maxHeadsPerMember ? tier.maxHeadsPerMember + " heads" : "Group Pool Cap"}</span></div>
                  <div className="flex justify-between gap-3"><span className="text-slate-500">Loan-Limit Basis:</span><span className="max-w-[60%] text-right font-semibold text-slate-900">{loanBasisLabel(tier?.loanLimitMode ?? "member_contribution")}</span></div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-base font-bold text-slate-900">Member Roster & Fiscal-Year Head Allocations</h3>
            <p className="mt-1 text-xs text-slate-500">Capacity: <strong>{activeMemberCount}</strong> / {headPool.memberCapacity ?? "—"} Members · Pool: <strong>{headPool.allocated}</strong> / {headPool.totalAvailable ?? "—"} Heads Allocated</p>
          </div>
          <button type="button" onClick={onOpenNewMember} disabled={busy || fiscalYear?.status !== "active"} title={fiscalYear?.status === "active" ? "Register a member in the active fiscal year" : "Activate a fiscal year before registering members"} className="inline-flex cursor-pointer items-center gap-2 self-start rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
            <span className="text-base leading-none">+</span> Register Member
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-left">
            <thead><tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th className="px-4 py-3.5">Member Name</th><th className="px-4 py-3.5">Joined</th><th className="px-4 py-3.5">FY Tier</th><th className="px-4 py-3.5 text-center">Allocated Heads</th><th className="px-4 py-3.5 text-right">Weekly / Period Due</th><th className="px-4 py-3.5 text-right">Total FY Contributions</th><th className="px-4 py-3.5 text-right">Status / Actions</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {members.map((member) => {
                const assignment = assignmentByMember.get(member.id);
                const tierKey = assignment?.tier ?? "bronze";
                const tier = tiers.find((item) => item.tier === tierKey);
                const allocatedHeads = assignment?.allocatedHeads ?? 0;
                const periodDue = allocatedHeads * weeklyContributionPerHeadMinor;
                return (
                  <tr key={member.id} className="transition hover:bg-slate-50/80">
                    <td className="px-4 py-3.5"><p className="font-semibold text-slate-900">{member.name}</p>{member.notes && <p className="mt-0.5 max-w-48 truncate text-[11px] text-slate-400">{member.notes}</p>}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-500">{dateLabel(member.createdAt)}</td>
                    <td className="px-4 py-3.5"><span className={"inline-flex rounded-full border px-2.5 py-1 text-[11px] font-bold " + tierBadge[tierKey]}>{tier?.displayName ?? tierKey[0].toUpperCase() + tierKey.slice(1)}</span></td>
                    <td className="px-4 py-3.5"><div className="flex items-center justify-center gap-2">
                      <button type="button" aria-label={"Reduce " + member.name + " heads"} disabled={busy || !locked || allocatedHeads <= 1} onClick={() => onUpdateHeads(member.id, tierKey, Math.max(1, allocatedHeads - 1))} className="flex size-7 cursor-pointer items-center justify-center rounded-md border border-slate-300 text-sm font-bold text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40">−</button>
                      <span className="w-7 text-center font-bold tabular-nums text-slate-900">{allocatedHeads}</span>
                      <button type="button" aria-label={"Increase " + member.name + " heads"} disabled={busy || !locked || !assignment} onClick={() => onUpdateHeads(member.id, tierKey, allocatedHeads + 1)} className="flex size-7 cursor-pointer items-center justify-center rounded-md border border-slate-300 text-sm font-bold text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40">+</button>
                    </div></td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-medium tabular-nums text-slate-700">{money(periodDue, workspace.currency)}</td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold tabular-nums text-emerald-700">{money(contributionTotals[member.id] ?? 0, workspace.currency)}</td>
                    <td className="px-4 py-3.5 text-right"><div className="flex items-center justify-end gap-2">
                      <span className={"rounded-full px-2.5 py-1 text-[10px] font-bold " + (member.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>{member.status === "active" ? "Active" : "Inactive"}</span>
                      <button type="button" disabled={busy || !locked} onClick={() => onToggleStatus(member)} className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">{member.status === "active" ? "Deactivate" : "Reactivate"}</button>
                      {member.status === "inactive" && <button type="button" disabled={busy} onClick={() => onDeleteMember(member)} className="cursor-pointer rounded-lg border border-rose-200 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-40">Delete</button>}
                    </div></td>
                  </tr>
                );
              })}
              {!members.length && <tr><td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-500">No members registered yet. Register your first member to begin building the roster.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
