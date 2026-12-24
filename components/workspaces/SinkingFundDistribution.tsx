"use client";
import BusyLabel from "@/components/ui/BusyLabel";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  CircleDollarSign,
  HandCoins,
  ShieldCheck,
} from "lucide-react";
import {
  getSinkingFundDistributionPreview,
  recordMemberSinkingFundDistribution,
  type DistributionPreview,
} from "@/lib/db/distributions";
import type { WorkspaceRecord, FiscalYearRecord } from "@/lib/db/indexed-db";
import DataTable from "@/components/ui/DataTable";
const money = (minor: number, currency = "PHP") =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format((Number.isFinite(minor) ? minor : 0) / 100);
const dateLabel = (value: string) =>
  new Date(value + "T12:00:00").toLocaleDateString("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
export default function SinkingFundDistribution({
  workspace,
  fiscalYear,
  onMessage,
  onRecorded,
  onError,
}: {
  workspace: WorkspaceRecord;
  fiscalYear: FiscalYearRecord | undefined;
  onMessage: (value: string) => void;
  onRecorded: () => Promise<void>;
  onError: (value: string) => void;
}) {
  const [preview, setPreview] = useState<DistributionPreview | null>(null);
  const [loadFailedRequest, setLoadFailedRequest] = useState<string | null>(
    null,
  );
  const [previewLoadingVisible, setPreviewLoadingVisible] = useState(false);
  const [previewRetry, setPreviewRetry] = useState(0);
  const fiscalYearId = fiscalYear?.id;
  const requestKey = fiscalYearId ? `${workspace.id}:${fiscalYearId}` : "";
  const [saving, setSaving] = useState(false);
  const payoutLockRef = useRef(false);
  const [confirmingMemberId, setConfirmingMemberId] = useState("");
  const [recordingMemberId, setRecordingMemberId] = useState("");
  useEffect(() => {
    let cancelled = false;
    if (!fiscalYearId) {
      Promise.resolve().then(() => {
        if (!cancelled) {
          setPreview(null);
          setPreviewLoadingVisible(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    Promise.resolve().then(() => {
      if (!cancelled) setLoadFailedRequest(null);
    });
    Promise.resolve().then(() => {
      if (!cancelled) setPreviewLoadingVisible(false);
    });
    onError("");
    const loadingTimer = window.setTimeout(() => {
      if (!cancelled) setPreviewLoadingVisible(true);
    }, 180);
    getSinkingFundDistributionPreview(workspace.id, fiscalYearId)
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
      })
      .finally(() => {
        if (!cancelled) {
          window.clearTimeout(loadingTimer);
          setPreviewLoadingVisible(false);
        }
      });
    return () => {
      cancelled = true;
      window.clearTimeout(loadingTimer);
    };
  }, [workspace.id, fiscalYearId, requestKey, previewRetry, onError]);
  const record = async (memberId: string) => {
    if (!fiscalYear || saving || payoutLockRef.current) return;
    payoutLockRef.current = true;
    setSaving(true);
    setRecordingMemberId(memberId);
    onError("");
    try {
      setPreview(
        await recordMemberSinkingFundDistribution(
          workspace.id,
          fiscalYear.id,
          memberId,
        ),
      );
      setConfirmingMemberId("");
      await onRecorded();
      onMessage("Member payout recorded successfully.");
    } catch (cause) {
      onError(
        cause instanceof Error
          ? cause.message
          : "Unable to record the member payout.",
      );
    } finally {
      payoutLockRef.current = false;
      setSaving(false);
      setRecordingMemberId("");
    }
  };
  if (!fiscalYear)
    return (
      <section className="rounded-2xl border border-border bg-surface p-8 text-center text-sm text-text-muted">
        Select a fiscal year to review its sinking fund distribution.
      </section>
    );
  return (
    <div className="space-y-5 animate-content-enter">
      {!preview && previewLoadingVisible && (
        <div
          className="space-y-4 rounded-xl border border-border bg-surface p-5"
          role="status"
          aria-label="Calculating distribution"
        >
          <span className="block h-4 w-48 animate-pulse rounded-full bg-background" />
          <span className="block h-3 w-full animate-pulse rounded-full bg-background" />
          <span className="block h-3 w-4/5 animate-pulse rounded-full bg-background" />
          <span className="block h-24 w-full animate-pulse rounded-xl bg-background" />
          <span className="sr-only">
            {loadFailedRequest === requestKey
              ? "The distribution preview could not be loaded."
              : "Calculating distribution…"}
          </span>
        </div>
      )}
      {!preview &&
        loadFailedRequest === requestKey &&
        !previewLoadingVisible && (
          <div
            className="rounded-xl border border-danger/25 bg-danger-soft p-4 text-sm text-danger-text"
            role="alert"
          >
            <p>
              The distribution preview could not be loaded. You can retry
              without leaving this page.
            </p>
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                setPreviewRetry((attempt) => attempt + 1);
              }}
              className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-danger/25 bg-surface px-3 py-2 text-xs font-semibold text-danger-text transition hover:bg-danger-soft"
            >
              Try again
            </button>
          </div>
        )}
      {preview && (
        <>
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              label="Total Member Contributions"
              value={money(preview.totalContributionsMinor, workspace.currency)}
              note="Total contributions this fiscal year"
              icon={<CircleDollarSign size={16} />}
              tone="emerald"
            />
            <Metric
              label="Loan Interest Received"
              value={money(
                preview.realizedLoanInterestMinor,
                workspace.currency,
              )}
              note="Interest received through repayments"
              icon={<HandCoins size={16} />}
              tone="emerald"
            />
            <Metric
              label="Total Amount to Distribute"
              value={money(preview.totalDistributionMinor, workspace.currency)}
              note="Contributions plus collected interest"
              icon={<CheckCircle2 size={16} />}
              tone="amber"
            />
            <Metric
              label="Members Receiving a Payout"
              value={String(preview.lines.length)}
              note="Members with contribution records"
              icon={<ShieldCheck size={16} />}
              tone="violet"
            />
          </section>
          <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
            <div className="border-b border-border px-4 py-4 sm:px-5">
              <h3 className="font-bold text-text-primary">
                {fiscalYear.name} · Member Payout Breakdown
              </h3>
              <p className="mt-1 text-xs leading-5 text-text-muted">
                Payout Date:{" "}
                {preview.distributionOn
                  ? dateLabel(preview.distributionOn)
                  : "Not set"}{" "}
                · Earnings are allocated in proportion to each member&apos;s
                total contributions.
              </p>
            </div>
            <DataTable
              data={preview.lines}
              getSearchValues={(line) => [
                line.memberName,
                money(line.contributionMinor, workspace.currency),
                money(line.earningsShareMinor, workspace.currency),
                money(line.totalMinor, workspace.currency),
                line.paidAt ? "Paid" : "Record Payout",
                line.paidAt ? dateLabel(line.paidAt) : "",
              ]}
              getRowKey={(line) => line.memberId}
              emptyMessage="No member contributions recorded for this fiscal year."
              emptyContent={
                <div className="mx-auto flex max-w-md flex-col items-center gap-2 px-4 py-8 text-center">
                  <p className="text-sm font-semibold text-text-primary">
                    No members are eligible for a distribution yet
                  </p>
                  <p className="text-xs leading-5 text-text-muted">
                    Add members, assign their shares, and record contributions
                    during this fiscal year. The preview will list each member
                    once eligible contribution records exist.
                  </p>
                </div>
              }
              tableClassName="w-full min-w-220 text-left text-sm"
              mobileColumns={[
                "member",
                "contributions",
                "earnings",
                "payout",
                "status",
              ]}
              thClassName="border-b border-border bg-background px-5 py-3 text-[11px] font-semibold uppercase tracking-wide text-text-muted"
              tdClassName="border-b border-border px-5 py-3.5"
              columns={[
                {
                  key: "member",
                  header: "Member",
                  render: (line) => (
                    <span className="min-w-0 break-words font-semibold text-text-primary [overflow-wrap:anywhere]">
                      {line.memberName}
                    </span>
                  ),
                },
                {
                  key: "contributions",
                  header: "Contributions",
                  headerClassName: "text-right",
                  cellClassName:
                    "break-words text-right tabular-nums [overflow-wrap:anywhere]",
                  render: (line) =>
                    money(line.contributionMinor, workspace.currency),
                },
                {
                  key: "earnings",
                  header: "Share of Earnings",
                  headerClassName: "text-right",
                  cellClassName: "text-right tabular-nums",
                  render: (line) =>
                    money(line.earningsShareMinor, workspace.currency),
                },
                {
                  key: "payout",
                  header: "Total Payout",
                  headerClassName: "text-right",
                  cellClassName:
                    "break-words text-right font-bold tabular-nums text-text-primary [overflow-wrap:anywhere]",
                  render: (line) => money(line.totalMinor, workspace.currency),
                },
                {
                  key: "status",
                  header: "Payment Status",
                  headerClassName: "text-right",
                  cellClassName: "text-right",
                  render: (line) =>
                    line.paidAt ? (
                      <span className="inline-flex flex-col items-end">
                        <span className="text-xs font-semibold text-primary">
                          Paid
                        </span>
                        <span className="text-xs leading-5 text-text-muted">
                          {dateLabel(line.paidAt)}
                        </span>
                      </span>
                    ) : confirmingMemberId === line.memberId ? (
                      <span className="inline-flex w-full min-w-0 flex-col items-end gap-2 sm:w-auto">
                        <span className="max-w-full min-w-0 break-words text-right text-xs font-medium leading-5 text-text-primary [overflow-wrap:anywhere]">
                          Record {money(line.totalMinor, workspace.currency)} as
                          paid to {line.memberName}?
                        </span>
                        <span className="inline-flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setConfirmingMemberId("")}
                            className="min-h-11 rounded-lg border border-border px-3 py-2 text-xs sm:min-h-0 sm:px-2.5 sm:py-1.5 font-semibold text-text-muted"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void record(line.memberId)}
                            aria-busy={recordingMemberId === line.memberId}
                            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs sm:min-h-0 sm:px-2.5 sm:py-1.5 font-semibold text-primary-foreground disabled:opacity-100"
                          >
                            <BusyLabel busy={recordingMemberId === line.memberId} label="Saving payout…">Confirm Payment</BusyLabel>
                          </button>
                        </span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!preview.eligibleToDistribute || saving}
                        onClick={() => setConfirmingMemberId(line.memberId)}
                        className="min-h-11 rounded-lg border border-primary/25 bg-surface px-3 py-2 text-xs sm:min-h-0 sm:px-2.5 sm:py-1.5 font-semibold text-primary transition hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-100"
                      >
                        Record Payout
                      </button>
                    ),
                },
              ]}
              footerContent={
                <>
                  {/* Desktop columns follow DataTable's five equally weighted columns. */}
                  <div className="hidden w-full grid-cols-5 items-center gap-0 px-5 py-3 text-sm font-bold text-text-primary lg:grid">
                    <span>Total</span>
                    <span className="min-w-0 text-right tabular-nums">
                      {money(preview.totalContributionsMinor, workspace.currency)}
                    </span>
                    <span className="min-w-0 text-right tabular-nums">
                      {money(preview.realizedLoanInterestMinor, workspace.currency)}
                    </span>
                    <span className="min-w-0 text-right tabular-nums">
                      {money(preview.totalDistributionMinor, workspace.currency)}
                    </span>
                    <span className="text-right text-xs font-medium text-text-muted">
                      {preview.lines.filter((line) => line.paidAt).length} paid
                    </span>
                  </div>
                  {/* On compact screens, use labels rather than squeezing five amounts together. */}
                  <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 text-xs text-text-primary lg:hidden">
                    <span className="font-semibold">Total contributions</span>
                    <span className="text-right font-semibold tabular-nums">
                      {money(preview.totalContributionsMinor, workspace.currency)}
                    </span>
                    <span>Share of earnings</span>
                    <span className="text-right tabular-nums">
                      {money(preview.realizedLoanInterestMinor, workspace.currency)}
                    </span>
                    <span className="font-bold">Total payout</span>
                    <span className="text-right font-bold tabular-nums">
                      {money(preview.totalDistributionMinor, workspace.currency)}
                    </span>
                    <span className="text-text-muted">Payment status</span>
                    <span className="text-right text-text-muted">
                      {preview.lines.filter((line) => line.paidAt).length} paid
                    </span>
                  </div>
                </>
              }
            />
          </section>
          <section className="flex flex-col gap-2 rounded-xl border border-border bg-background p-4">
            <p className="text-sm font-bold text-text-primary">Payout Status</p>
            <p className="text-sm leading-5 text-text-muted">
              {preview.alreadyDistributed
                ? "All member payouts have been recorded."
                : preview.eligibleToDistribute
                  ? "The group is ready for payouts. Record each member's payment after the money has been given."
                  : preview.unavailableReason}
            </p>
            {preview.outstandingLoans > 0 && (
              <p className="text-xs text-warning-text">
                {preview.outstandingLoans} unpaid loan(s) remain.
              </p>
            )}
            <p className="text-xs leading-5 text-text-muted">
              {preview.lines.filter((line) => line.paidAt).length} of{" "}
              {preview.lines.length} member payouts recorded.
            </p>
          </section>
          <p className="text-xs leading-5 text-text-muted">
            Calculation note: only loan interest already collected through
            repayments is included. Interest still owed is excluded. The current
            ledger has no expense entries, so operating expenses are not
            deducted from this earnings figure. Payouts are saved under the
            selected group and added to its activity history.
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
    emerald: "bg-success-soft text-success-text",
    blue: "bg-primary-soft text-primary",
    amber: "bg-warning-soft text-warning-text",
    violet: "bg-primary-soft text-primary",
  };

  return (
    <section className="min-w-0 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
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
      <p className="mt-3 text-xl font-bold tabular-nums text-text-primary sm:text-2xl">
        {value}
      </p>
      <p className="mt-1.5 text-xs leading-5 text-text-muted">{note}</p>
    </section>
  );
}
