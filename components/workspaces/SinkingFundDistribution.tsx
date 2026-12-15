"use client";
import { useEffect, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  CircleDollarSign,
  HandCoins,
  ShieldCheck,
} from "lucide-react";
import {
  getSinkingFundFund DistributionPreview,
  recordMemberSinkingFundFund Distribution,
  type Fund DistributionPreview,
} from "@/lib/db/distributions";
import type { WorkspaceRecord, FiscalYearRecord } from "@/lib/db/indexed-db";
const money = (minor: number, currency = "PHP") =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(minor / 100);
const dateLabel = (value: string) =>
  new Date(value + "T12:00:00").toLocaleDateString("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
export default function SinkingFundFund Distribution({
  workspace,
  fiscalYear,
  onMessage,
  onError,
}: {
  workspace: WorkspaceRecord;
  fiscalYear: FiscalYearRecord | undefined;
  onMessage: (value: string) => void;
  onError: (value: string) => void;
}) {
  const [preview, setPreview] = useState<Fund DistributionPreview | null>(null);
  const [loadFailedRequest, setLoadFailedRequest] = useState<string | null>(
    null,
  );
  const fiscalYearId = fiscalYear?.id;
  const requestKey = fiscalYearId ? `${workspace.id}:${fiscalYearId}` : "";
  const [saving, setSaving] = useState(false);
  const [confirmingMemberId, setConfirmingMemberId] = useState("");
  const [recordingMemberId, setRecordingMemberId] = useState("");
  useEffect(() => {
    let cancelled = false;
    if (!fiscalYearId) {
      Promise.resolve().then(() => {
        if (!cancelled) setPreview(null);
      });
      return () => {
        cancelled = true;
      };
    }
    getSinkingFundFund DistributionPreview(workspace.id, fiscalYearId)
      .then((result) => {
        if (!cancelled) setPreview(result);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setLoadFailedRequest(requestKey);
        onError(
          cause instanceof Error
            ? cause.message
            : "Unable to calculate the distribution.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [workspace.id, fiscalYearId, requestKey, onError]);
  const record = async (memberId: string) => {
    if (!fiscalYear || saving) return;
    setSaving(true);
    setRecordingMemberId(memberId);
    onError("");
    try {
      setPreview(
        await recordMemberSinkingFundFund Distribution(
          workspace.id,
          fiscalYear.id,
          memberId,
        ),
      );
      setConfirmingMemberId("");
      onMessage("Member payout recorded successfully.");
    } catch (cause) {
      onError(
        cause instanceof Error
          ? cause.message
          : "Unable to record the member payout.",
      );
    } finally {
      setSaving(false);
      setRecordingMemberId("");
    }
  };
  if (!fiscalYear)
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Select a fiscal year to review its sinking fund distribution.
      </section>
    );
  return (
    <div className="space-y-5 animate-content-enter">
      {!preview && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          {loadFailedRequest === requestKey
            ? "The distribution preview could not be loaded. Refresh the page to try again."
            : "Calculating distribution…"}
        </div>
      )}
      {preview && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              label="Member contributions"
              value={money(preview.totalContributionsMinor, workspace.currency)}
              note="Total contributions this fiscal year"
              icon={<CircleDollarSign size={16} />}
              tone="emerald"
            />
            <Metric
              label="Loan interest collected"
              value={money(
                preview.realizedLoanInterestMinor,
                workspace.currency,
              )}
              note="Interest received through repayments"
              icon={<HandCoins size={16} />}
              tone="blue"
            />
            <Metric
              label="Total member distribution"
              value={money(preview.totalFund DistributionMinor, workspace.currency)}
              note="Contributions plus collected interest"
              icon={<CheckCircle2 size={16} />}
              tone="amber"
            />
            <Metric
              label="Members to pay"
              value={String(preview.lines.length)}
              note="Members with contribution records"
              icon={<ShieldCheck size={16} />}
              tone="violet"
            />
          </section>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h3 className="font-bold text-slate-900">
                {fiscalYear.name} · Fund Distribution breakdown
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Scheduled date:{" "}
                {preview.distributionOn
                  ? dateLabel(preview.distributionOn)
                  : "Not set"}{" "}
                · Earnings are allocated in proportion to each member&apos;s
                total contributions.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-220 text-left text-sm">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Member</th>
                    <th className="px-5 py-3 text-right font-semibold">
                      Contributions
                    </th>
                    <th className="px-5 py-3 text-right font-semibold">
                      Earnings share
                    </th>
                    <th className="px-5 py-3 text-right font-semibold">
                      Total payout
                    </th>
                    <th className="px-5 py-3 text-right font-semibold">
                      Payout status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.lines.map((line) => (
                    <tr key={line.memberId}>
                      <td className="px-5 py-3.5 font-semibold text-slate-800">
                        {line.memberName}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums">
                        {money(line.contributionMinor, workspace.currency)}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums">
                        {money(line.earningsShareMinor, workspace.currency)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-bold tabular-nums text-slate-950">
                        {money(line.totalMinor, workspace.currency)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {line.paidAt ? (
                          <span className="inline-flex flex-col items-end">
                            <span className="text-xs font-semibold text-emerald-700">
                              Paid
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {dateLabel(line.paidAt)}
                            </span>
                          </span>
                        ) : confirmingMemberId === line.memberId ? (
                          <span className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setConfirmingMemberId("")}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void record(line.memberId)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                            >
                              {recordingMemberId === line.memberId
                                ? "Saving…"
                                : "Confirm paid"}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!preview.eligibleToDistribute || saving}
                            onClick={() => setConfirmingMemberId(line.memberId)}
                            className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Record payout
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {!preview.lines.length && (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-5 py-10 text-center text-sm text-slate-500"
                      >
                        No member contributions recorded for this fiscal year.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50 font-bold">
                  <tr>
                    <td className="px-5 py-3">Total</td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      {money(
                        preview.totalContributionsMinor,
                        workspace.currency,
                      )}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      {money(
                        preview.realizedLoanInterestMinor,
                        workspace.currency,
                      )}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      {money(
                        preview.totalFund DistributionMinor,
                        workspace.currency,
                      )}
                    </td>
                    <td className="px-5 py-3 text-right text-xs font-medium text-slate-500">
                      {preview.lines.filter((line) => line.paidAt).length} paid
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
          <section className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm font-bold text-slate-900">
              Fund Distribution readiness
            </p>
            <p className="text-sm text-slate-500">
              {preview.alreadyDistributed
                ? "All member payouts have been recorded."
                : preview.eligibleToDistribute
                  ? "The fiscal year is ready. Record each member's payment after the funds have been handed out."
                  : preview.unavailableReason}
            </p>
            {preview.outstandingLoans > 0 && (
              <p className="text-xs text-amber-700">
                {preview.outstandingLoans} unsettled loan(s) remain.
              </p>
            )}
            <p className="text-xs text-slate-500">
              {preview.lines.filter((line) => line.paidAt).length} of{" "}
              {preview.lines.length} member payouts recorded.
            </p>
          </section>
          <p className="text-xs leading-5 text-slate-400">
            Calculation note: only loan interest already collected through
            repayments is included. Interest still owed is excluded. The current
            ledger has no expense entries, so operating expenses are not
            deducted from this earnings figure. Payouts are recorded in the
            selected group&apos;s IndexedDB and appended to its audit trail.
          </p>
        </>
      )}
    </div>
  );
}
function Metric({
  label,
  value,
  note,
  icon,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  icon: ReactNode;
  tone: "emerald" | "blue" | "amber" | "violet";
}) {
  const tones = {
    emerald: "bg-emerald-50 text-emerald-700",
    blue: "bg-sky-50 text-sky-700",
    amber: "bg-amber-50 text-amber-700",
    violet: "bg-violet-50 text-violet-700",
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </span>
        <span
          className={
            "flex size-8 shrink-0 items-center justify-center rounded-lg " +
            tones[tone]
          }
        >
          {icon}
        </span>
      </div>
      <p className="mt-3 text-2xl font-bold tabular-nums text-slate-900">
        {value}
      </p>
      <p className="mt-1.5 text-xs text-slate-500">{note}</p>
    </section>
  );
}
