"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, CircleDollarSign, HandCoins, ShieldCheck } from "lucide-react";
import { getSinkingFundDistributionPreview, recordSinkingFundDistribution, type DistributionPreview } from "@/lib/db/distributions";
import type { WorkspaceRecord, FiscalYearRecord } from "@/lib/db/indexed-db";
const money = (minor: number, currency = "PHP") => new Intl.NumberFormat("en-PH", { style: "currency", currency, minimumFractionDigits: 2 }).format(minor / 100);
const dateLabel = (value: string) => new Date(value + "T12:00:00").toLocaleDateString("en-PH", { month: "long", day: "numeric", year: "numeric" });
export default function SinkingFundDistribution({ workspace, fiscalYear, onMessage, onError }: { workspace: WorkspaceRecord; fiscalYear: FiscalYearRecord | undefined; onMessage: (value: string) => void; onError: (value: string) => void; }) {
  const [preview, setPreview] = useState<DistributionPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const refresh = useCallback(async () => {
    if (!fiscalYear) { setPreview(null); return; }
    setLoading(true);
    try { setPreview(await getSinkingFundDistributionPreview(workspace.id, fiscalYear.id)); }
    catch (cause) { onError(cause instanceof Error ? cause.message : "Unable to calculate the distribution."); }
    finally { setLoading(false); }
  }, [workspace.id, fiscalYear, onError]);
  useEffect(() => { void refresh(); }, [refresh]);
  const record = async () => {
    if (!fiscalYear || saving) return;
    setSaving(true); onError("");
    try { setPreview(await recordSinkingFundDistribution(workspace.id, fiscalYear.id)); setConfirming(false); onMessage("Sinking Fund Distribution recorded. Member payouts are now in the audit trail."); }
    catch (cause) { onError(cause instanceof Error ? cause.message : "Unable to record the distribution."); }
    finally { setSaving(false); }
  };
  if (!fiscalYear) return <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Select a fiscal year to review its sinking fund distribution.</section>;
  return <div className="space-y-5 animate-content-enter">
    <div><p className="text-[11px] font-bold uppercase tracking-[.16em] text-emerald-700">Year-end member payouts</p><h2 className="mt-1 text-xl font-bold tracking-tight text-slate-950">Sinking Fund Distribution</h2><p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">Review each member&apos;s accumulated contributions and their proportional share of loan interest actually collected by the group.</p></div>
    {loading && <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Calculating distribution…</div>}
    {!loading && preview && <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Member contributions" value={money(preview.totalContributionsMinor, workspace.currency)} icon={<CircleDollarSign size={18} />} />
        <Metric label="Loan interest collected" value={money(preview.realizedLoanInterestMinor, workspace.currency)} icon={<HandCoins size={18} />} />
        <Metric label="Total member distribution" value={money(preview.totalDistributionMinor, workspace.currency)} icon={<CheckCircle2 size={18} />} />
        <Metric label="Members to pay" value={String(preview.lines.length)} icon={<ShieldCheck size={18} />} />
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4"><h3 className="font-bold text-slate-900">{fiscalYear.name} · Distribution breakdown</h3><p className="mt-1 text-xs text-slate-500">Scheduled date: {preview.distributionOn ? dateLabel(preview.distributionOn) : "Not set"} · Earnings are allocated in proportion to each member&apos;s total contributions.</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-190 text-left text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">Member</th><th className="px-5 py-3 text-right font-semibold">Contributions</th><th className="px-5 py-3 text-right font-semibold">Earnings share</th><th className="px-5 py-3 text-right font-semibold">Total payout</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{preview.lines.map((line) => <tr key={line.memberId}><td className="px-5 py-3.5 font-semibold text-slate-800">{line.memberName}</td><td className="px-5 py-3.5 text-right tabular-nums">{money(line.contributionMinor, workspace.currency)}</td><td className="px-5 py-3.5 text-right tabular-nums">{money(line.earningsShareMinor, workspace.currency)}</td><td className="px-5 py-3.5 text-right font-bold tabular-nums text-slate-950">{money(line.totalMinor, workspace.currency)}</td></tr>)}
            {!preview.lines.length && <tr><td colSpan={4} className="px-5 py-10 text-center text-sm text-slate-500">No member contributions recorded for this fiscal year.</td></tr>}</tbody>
          <tfoot className="border-t border-slate-200 bg-slate-50 font-bold"><tr><td className="px-5 py-3">Total</td><td className="px-5 py-3 text-right tabular-nums">{money(preview.totalContributionsMinor, workspace.currency)}</td><td className="px-5 py-3 text-right tabular-nums">{money(preview.realizedLoanInterestMinor, workspace.currency)}</td><td className="px-5 py-3 text-right tabular-nums">{money(preview.totalDistributionMinor, workspace.currency)}</td></tr></tfoot>
        </table></div>
      </section>
      {preview.alreadyDistributed ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"><strong>Distribution recorded.</strong> This fiscal year&apos;s payouts have already been recorded and cannot be duplicated.</div> : <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
        <div><p className="text-sm font-bold text-slate-900">Distribution readiness</p><p className="mt-1 text-sm text-slate-500">{preview.eligibleToDistribute ? "All checks passed. Confirming this action will mark every listed member payout as paid today." : preview.unavailableReason}</p>{preview.outstandingLoans > 0 && <p className="mt-1 text-xs text-amber-700">{preview.outstandingLoans} unsettled loan(s) remain.</p>}</div>
        {!confirming ? <button type="button" disabled={!preview.eligibleToDistribute || saving} onClick={() => setConfirming(true)} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">Review & record payouts</button> : <div className="flex flex-wrap items-center gap-2"><button type="button" disabled={saving} onClick={() => setConfirming(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel</button><button type="button" disabled={saving} onClick={() => void record()} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Recording…" : "Confirm all payouts"}</button></div>}
      </section>}
      <p className="text-xs leading-5 text-slate-400">Calculation note: only loan interest already collected through repayments is included. Interest still owed is excluded. The current ledger has no expense entries, so operating expenses are not deducted from this earnings figure. Payouts are recorded in the selected group&apos;s IndexedDB and appended to its audit trail.</p>
    </>}
  </div>;
}
function Metric({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-slate-500">{icon}<span className="text-xs font-semibold">{label}</span></div><p className="mt-3 text-xl font-bold tabular-nums text-slate-950">{value}</p></div>;
}
