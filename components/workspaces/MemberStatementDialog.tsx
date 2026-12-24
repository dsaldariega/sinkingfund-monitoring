"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { memberStatementPeriods, type MemberStatementScope } from "@/lib/member-statement-periods";
import { createPortal } from "react-dom";
import TailwindDropdown from "@/components/ui/TailwindDropdown";
import { UserRound, X } from "lucide-react";
import { contributionPaymentTiming } from "@/lib/member-payment-timeliness";
import { loanIssueDate, memberStatementActivity } from "@/lib/member-statement-activity";
import { getMemberStatementSnapshot, type MemberStatementSnapshot } from "@/lib/db/member-statements";
import type { FiscalYearRecord } from "@/lib/db/indexed-db";
import { getAllocatedHeadsAt } from "@/lib/db/head-allocations";
import { localDateKey, sumMinor } from "@/lib/db/financial-rules";
import { collectionScheduleLabel, resolveCollectionSchedule } from "@/lib/db/collection-schedule";

type Props = {
  workspaceId: string;
  memberId: string;
  memberName: string;
  fiscalYear: FiscalYearRecord;
  onClose: () => void;
};

function dateAt(value: string) {
  return new Date(value + "T00:00:00.000Z");
}
function money(minor: number) {
  return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(minor / 100);
}
function labelDate(value: string) {
  return dateAt(value.slice(0, 10)).toLocaleDateString("en-PH", {
    year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
  });
}
function tierLabel(tier?: string) {
  return tier ? tier.charAt(0).toUpperCase() + tier.slice(1).toLowerCase() : "Not assigned";
}
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

export default function MemberStatementDialog({
  workspaceId, memberId, memberName, fiscalYear, onClose,
}: Props) {
  const fiscalYearId = fiscalYear.id;
  const [scope, setScope] = useState<MemberStatementScope>("year");
  const [periodIndex, setPeriodIndex] = useState(0);
  const [rawSnapshot, setSnapshot] = useState<MemberStatementSnapshot | null>(null);
  // Never display or print an older fiscal year while the new one is loading.
  const snapshot = rawSnapshot?.fiscalYear.id === fiscalYearId ? rawSnapshot : null;
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => () => { if (closeTimer.current !== null) window.clearTimeout(closeTimer.current); }, []);
  const requestClose = useCallback(() => {
    if (closeTimer.current !== null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { closeRef.current(); return; }
    setClosing(true);
    closeTimer.current = window.setTimeout(() => closeRef.current(), 180);
  }, []);
  const dialogRef = useRef<HTMLElement>(null);
  const today = localDateKey();
  const fyAsOf = fiscalYear.endsOn < today ? fiscalYear.endsOn : today;
  const periods = useMemo(() => memberStatementPeriods(fiscalYear, scope, today), [fiscalYear, scope, today]);
  const period = periods[Math.min(periodIndex, periods.length - 1)];
  const asOfDate = period ? (period.end <= today ? period.end : today) : "";
  const headsAtEnd = snapshot?.assignment && period
    ? getAllocatedHeadsAt(snapshot.assignment, asOfDate)
    : null;

  useEffect(() => {
    let active = true;
    // This dialog is keyed by workspace, fiscal year and member in its parent.
    void getMemberStatementSnapshot(workspaceId, fiscalYearId, memberId)
      .then((result) => { if (active) setSnapshot(result); })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load member statement.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [workspaceId, fiscalYearId, memberId]);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const focusables = () => Array.from(dialog?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? []);
    focusables()[0]?.focus({ preventScroll: true });
    const onKeyboard = (event: KeyboardEvent) => {
      // The shared dropdown renders its listbox in a body portal. Let its own
      // keyboard handler close the menu and restore focus before the modal acts.
      const expandedDropdown = dialog?.querySelector('button[aria-haspopup="listbox"][aria-expanded="true"]');
      if (expandedDropdown && (event.key === "Escape" || event.key === "Tab")) return;
      if (event.defaultPrevented) return;
      if (event.key === "Escape") { event.preventDefault(); requestClose(); return; }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (document.activeElement === (event.shiftKey ? first : last) ||
          !dialog?.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKeyboard);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyboard);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus({ preventScroll: true });
    };
  }, [requestClose]);

  const entireYear = scope === "year";
  const activity = memberStatementActivity(snapshot ?? { contributions: [], loans: [], repayments: [] }, period ?? { start: fiscalYear.startsOn, end: fiscalYear.endsOn, label: "" }, asOfDate, entireYear);
  const { contributions, repayments, loansIssued, loanBalance, fyOutstanding, outstandingAsOfEnd, outsideFyDates } = activity;
  const balanceLabel = entireYear ? "Outstanding loan balance (all recorded repayments)" : "Outstanding loans as of " + labelDate(asOfDate);
  const loanBalanceLabel = entireYear ? "Recorded balance" : "Balance as of " + labelDate(asOfDate);
  const contributionSum = sumMinor(contributions.map((item) => item.amountMinor));
  const timingStyle = {
    "on-time": "border-primary/20 bg-primary-soft text-primary",
    late: "border-warning/30 bg-warning-soft text-warning-text",
    "very-late": "border-danger/25 bg-danger-soft text-danger-text",
  } as const;
  const repaymentSum = sumMinor(repayments.map((item) => item.amountMinor));

  function openPrintView(action: "print" | "save" | "email") {
    if (closing || !snapshot || !period) return;
    const popup = window.open("", "_blank");
    if (!popup) {
      setError("Your browser blocked the print tab. Allow pop-ups for PondoTa and try again.");
      return;
    }
    popup.opener = null;
    const td = (value: string) => "<td>" + escapeHtml(value) + "</td>";
    const rows = (items: string[][]) => items.length
      ? items.map((cells) => "<tr>" + cells.map(td).join("") + "</tr>").join("")
      : "<tr><td colspan='3'>No transactions in this period.</td></tr>";
    const contributionRows = contributions.length
      ? contributions.map((item) => {
          const timing = contributionPaymentTiming(item.weekStart, item.paidAt);
          return "<tr class='payment-" + timing.timing + "'>" +
            td(labelDate(item.weekStart)) + td(labelDate(item.paidAt)) +
            "<td><span class='timing timing-" + timing.timing + "'>" +
            escapeHtml(timing.label) + "</span></td>" + td(money(item.amountMinor)) +
            "</tr>";
        }).join("")
      : "<tr><td colspan='4'>No contribution payments in this period.</td></tr>";
    const repaymentRows = rows(repayments.map((item) => [
      labelDate(item.paidAt), snapshot.loans.find((loan) => loan.id === item.loanId)
        ? "Loan issued " + labelDate(loanIssueDate(snapshot.loans.find((loan) => loan.id === item.loanId)!))
        : "Loan repayment", money(item.amountMinor),
    ]));
    const loanRows = rows(loansIssued.map((item) => [
      labelDate(loanIssueDate(item)), money(item.principalMinor),
      money(loanBalance(item)),
    ]));
    const documentHtml = "<!doctype html><html lang='en'><head><meta charset='utf-8'/>" +
      "<title>PondoTa Member Statement - " + escapeHtml(snapshot.memberName) + "</title>" +
      "<style>@page{size:A4;margin:16mm}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#20352e;max-width:900px;margin:auto;padding:16px;line-height:1.5}" +
      "h1{font-size:22px;margin:4px 0}h2{font-size:14px;margin:24px 0 9px;color:#0A3D2F;border-bottom:1px solid #dbe6df;padding-bottom:7px}" +
      ".brand{color:#0A3D2F;font-weight:800;letter-spacing:.05em}.muted{color:#58675f}" +
      ".meta{display:grid;grid-template-columns:1fr 1fr;gap:9px 24px;margin:22px 0}.meta div{min-width:0}" +
      ".numbers{display:grid;grid-template-columns:1fr 1fr;gap:12px}.number{border:1px solid #ccd9d1;border-radius:10px;padding:14px;break-inside:avoid}" +
      ".number b{display:block;font-size:17px;margin-top:5px}table{border-collapse:collapse;width:100%;margin-top:8px;table-layout:auto}" +
      "th,td{border-bottom:1px solid #dbe6df;padding:9px 8px;text-align:left;overflow-wrap:anywhere;vertical-align:middle}" +
      "th{background:#f4f8f6}.timing{display:inline-block;padding:3px 8px;border-radius:6px;font-size:10px;font-weight:bold;white-space:nowrap}" +
      ".timing-on-time{color:#0A3D2F;background:#e3f8ee}.timing-late{color:#854d0e;background:#fff6dc}" +
      ".timing-very-late{color:#991b1b;background:#ffeded}.payment-very-late td:first-child{border-left:3px solid #dc4b4b}" +
      ".payment-late td:first-child{border-left:3px solid #e9b44c}.payment-on-time td:first-child{border-left:3px solid #22C58B}" +
      ".note{margin-top:18px;padding:14px;border:1px solid #ccd9d1;border-radius:8px;line-height:1.6;background:#f4f8f6}" +
      ".footer{margin-top:45px;border-top:1px solid #ccd9d1;padding-top:10px;font-size:10px}" +
      ".tools{margin:0 0 22px;display:flex;gap:10px}.tools button{border:0;border-radius:7px;background:#0A3D2F;color:white;padding:10px 16px;cursor:pointer}" +
      "@media print{.tools{display:none}body{padding:0}tr{break-inside:avoid}h2{break-after:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}" +
      "</style></head><body><div class='tools'><button onclick='window.print()'>Print / Save as PDF</button>" +
      "<button onclick='window.close()'>Close</button></div>" +
      (action === "email" ? "<div class='tools' style='display:block'><p>Save the statement as a PDF first, then attach it to an email. PondoTa does not upload or send your financial records.</p><a href='mailto:?subject=PondoTa%20Member%20Financial%20Statement&amp;body=Please%20find%20the%20member%20financial%20statement%20attached.'>Open email draft</a></div>" : "") +
      "<div class='brand'>PondoTa · MEMBER STATEMENT</div><h1>Member Financial Statement</h1>" +
      "<p class='muted'>Statement generated " + escapeHtml(new Date().toLocaleString("en-PH")) + "</p>" +
      "<div class='meta'><div><b>Group:</b> " + escapeHtml(snapshot.groupName) + "</div>" +
      "<div><b>Member:</b> " + escapeHtml(snapshot.memberName) + "</div>" +
      "<div><b>Fiscal year:</b> " + escapeHtml(snapshot.fiscalYear.name) + "</div>" +
      "<div><b>Collection schedule:</b> " + escapeHtml(collectionScheduleLabel(resolveCollectionSchedule(snapshot.fiscalYear))) + "</div>" +
      "<div><b>Fiscal-year member status:</b> " + escapeHtml(snapshot.memberStatus) + "</div>" +
      "<div><b>Tier:</b> " + escapeHtml(tierLabel(snapshot.assignment?.tier)) + "</div>" +
      "<div><b>Allocated heads (shares):</b> <strong>" + (headsAtEnd === null ? "Not assigned" : String(headsAtEnd)) + "</strong>" +
      " <span class='muted'>(as of " + escapeHtml(labelDate(asOfDate)) + ")</span></div>" +
      "<div><b>Statement period:</b> " + escapeHtml(labelDate(period.start) + " – " + labelDate(period.end)) + "</div></div>" +
      (outsideFyDates ? "<p class='muted'>Entire FY includes all records assigned to this fiscal year, including recorded payments or loans outside its calendar dates.</p>" : "") +
      "<div class='numbers'><div class='number'>Contributions paid in period<b>" + money(contributionSum) + "</b></div>" +
      "<div class='number'>Loan repayments in period<b>" + money(repaymentSum) + "</b></div>" +
      "<div class='number'>Loans issued in period (principal)<b>" + money(sumMinor(loansIssued.map((item) => item.principalMinor))) + "</b></div>" +
      "<div class='number'>" + escapeHtml(balanceLabel) + "<b>" + money(outstandingAsOfEnd) + "</b></div></div>" +
      "<h2>Contribution payments</h2><table><thead><tr><th>Collection date</th><th>Paid on</th><th>Payment timing</th><th>Amount</th></tr></thead><tbody>" +
      contributionRows + "</tbody></table>" +
      "<h2>Loans issued in selected range</h2><table><thead><tr><th>Issued</th><th>Principal</th><th>" + escapeHtml(loanBalanceLabel) + "</th></tr></thead><tbody>" +
      loanRows + "</tbody></table>" +
      "<h2>Loan repayments</h2><table><thead><tr><th>Paid on</th><th>Loan</th><th>Amount</th></tr></thead><tbody>" +
      repaymentRows + "</tbody></table>" +
      "<h2>Whole fiscal-year summary</h2>" +
      "<p>Outstanding loans after all recorded repayments: <b>" + money(fyOutstanding) + "</b></p>" +
      "<p>Contributions: <b>" + money(snapshot.totalFiscalYearContributionsMinor) +
      "</b> · Allocated realized-interest share: <b>" + money(snapshot.estimatedFiscalYearEarningsMinor) +
      "</b> · Estimated total payout: <b>" + money(snapshot.estimatedFiscalYearPayoutMinor) + "</b></p>" +
      "<div class='note'>The interest share uses the same contribution-weighted allocation as PondoTa's year-end distribution. " +
      "It is calculated over the <b>whole fiscal year</b>, not the selected statement period, and may change until the fiscal year is finalized. " +
      (snapshot.payoutRecordedAt
        ? "A distribution payout is recorded on " + escapeHtml(labelDate(snapshot.payoutRecordedAt)) + ". "
        : "A distribution payout has not been recorded for this member. ") +
      "This is a statement of recorded transactions, not an independently verified cash receipt.</div>" +
      "<div class='footer'>PondoTa · Member Financial Statement <span style='float:right'>Administrator signature: ______________________</span></div>" +
      "</body></html>";
    popup.document.open();
    popup.document.write(documentHtml);
    popup.document.close();
    popup.focus();
    // Browser print dialog; the new tab retains a Print button if automatic printing is suppressed.
    if (action !== "email") popup.print();
  }

  return createPortal(
    <div className={`${closing ? "animate-modal-backdrop-exit" : "animate-modal-backdrop"} fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto overscroll-contain bg-text-muted/55 p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-6`}
      role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}>
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="member-statement-heading"
        className={`sfm-modal-panel ${closing ? "animate-modal-panel-exit pointer-events-none" : "animate-modal-panel"} my-auto flex max-h-[calc(100dvh-1rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full max-w-3xl min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface text-text-primary shadow-2xl sm:max-h-[calc(100dvh-3rem)]`}>
        <div className="flex min-w-0 shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-4 sm:gap-4 sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 id="member-statement-heading" className="flex items-center gap-2 text-lg font-bold tracking-tight text-text-primary">
              <UserRound size={18} /> Member Details
            </h2>
            <p className="mt-1 text-xs leading-5 text-text-muted">
              Review financial records and export a statement.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className={"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold " + (fiscalYear.status === "active" ? "border-primary/25 bg-primary-soft text-primary" : "border-border bg-background text-text-muted")}>
                {fiscalYear.name}<span aria-hidden="true">·</span><span className="capitalize">{fiscalYear.status}</span>
              </span>
              <span className="text-text-muted">{labelDate(fiscalYear.startsOn)} – {labelDate(fiscalYear.endsOn)}</span>
              <span className="text-text-muted">· {collectionScheduleLabel(resolveCollectionSchedule(fiscalYear))}</span>
            </div>
          </div>
          <button type="button" onClick={requestClose} aria-label="Close member details"
            className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-border text-text-muted hover:bg-background">
            <X size={18} />
          </button>
        </div>
        <div className="animate-content-enter min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-background p-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <UserRound size={22} aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-words text-base font-bold text-text-primary">{memberName}</p>
              <p className="mt-1 text-xs text-text-muted">{snapshot?.groupName ?? "Savings group"}</p>
              {snapshot && <p className="mt-1 text-sm font-semibold text-text-primary">{tierLabel(snapshot.assignment?.tier)} · {snapshot.assignment ? getAllocatedHeadsAt(snapshot.assignment, fyAsOf) : "—"} heads · <span className="capitalize">{snapshot.memberStatus}</span></p>}
            </div>
          </div>
          {!loading && snapshot && (
            <section className="space-y-3" aria-label="Fiscal-year summary">
              <div><h3 className="text-sm font-bold text-text-primary">Fiscal-year summary</h3><p className="mt-1 text-xs text-text-muted">Full selected FY · all recorded transactions</p></div>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ["FY contributions", snapshot.totalFiscalYearContributionsMinor],
                  ["Outstanding loans", fyOutstanding],
                  ["FY allocated interest", snapshot.estimatedFiscalYearEarningsMinor],
                  ["FY estimated payout", snapshot.estimatedFiscalYearPayoutMinor],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-border bg-background p-4">
                    <p className="text-xs text-text-muted">{label}</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">{money(value as number)}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
          <div className="border-t border-border pt-4"><h3 className="text-sm font-bold text-text-primary">Transaction history</h3><p className="mt-1 text-xs text-text-muted">Filter records and exports without changing the fiscal-year summary.</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <p className="mb-1.5 text-sm font-semibold text-text-primary">Date range</p>
              <TailwindDropdown
                ariaLabel="Date range"
                value={scope}
                onChange={(value) => { setScope(value as MemberStatementScope); setPeriodIndex(0); }}
                options={[
                  { value: "year", label: "Entire fiscal year" },
                  { value: "last-3-months", label: "Last 3 months" },
                  { value: "last-6-months", label: "Last 6 months" },
                  { value: "month", label: "Specific month" },
                ]}
                disabled={closing}
                className="w-full"
              />
            </div>
            {scope === "month" && (
              <div className="min-w-0">
                <p className="mb-1.5 text-sm font-semibold text-text-primary">Select month</p>
                <TailwindDropdown
                  ariaLabel="Select month"
                  value={String(Math.min(periodIndex, periods.length - 1))}
                  onChange={(value) => setPeriodIndex(Number(value))}
                  options={periods.map((item, index) => ({ value: String(index), label: item.label }))}
                  disabled={closing || periods.length <= 1}
                  className="w-full"
                />
              </div>
            )}
            {scope !== "month" && period && (
              <div className="min-w-0 rounded-xl border border-border bg-background px-3.5 py-2.5">
                <p className="text-xs text-text-muted">Covered dates</p>
                <p className="mt-1 text-sm font-semibold text-text-primary">{labelDate(period.start)} – {labelDate(period.end)}</p>
              </div>
            )}
          </div>
          {scope === "month" && period && <p className="text-xs text-text-muted">Covered dates: {labelDate(period.start)} – {labelDate(period.end)}</p>}
          {outsideFyDates && <p className="rounded-lg border border-border bg-background p-3 text-xs text-text-muted">Entire FY includes all records assigned to this year, including transactions recorded outside its calendar dates.</p>}
          {loading && <p role="status" className="rounded-xl bg-background p-4 text-sm">Loading recorded financial transactions…</p>}
          {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger-text">{error}</p>}
          {!loading && snapshot && period && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Contributions in range", contributionSum],
                  ["Repayments in range", repaymentSum],
                  ["Loans issued in range", sumMinor(loansIssued.map((item) => item.principalMinor))],
                  [balanceLabel, outstandingAsOfEnd],
                ].map(([label, amount]) => (
                  <div key={label} className="rounded-xl border border-border bg-background p-4">
                    <p className="text-xs text-text-muted">{label}</p>
                    <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">{money(amount as number)}</p>
                  </div>
                ))}
              </div>
              <section className="overflow-hidden rounded-xl border border-border bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/50 px-4 py-3.5">
                  <div>
                    <h3 className="text-sm font-bold text-text-primary">Contribution payment history</h3>
                    <p className="mt-1 text-xs text-text-muted">Collection date first, followed by the actual payment date.</p>
                  </div>
                  <span className="text-xs font-semibold text-text-muted">{contributions.length} payments</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-3 text-[11px] text-text-muted">
                  <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" /> Early / on time</span>
                  <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-warning" /> 1–3 days late</span>
                  <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-danger" /> 4+ days late</span>
                </div>
                {contributions.length === 0 ? (
                  <p className="p-5 text-center text-xs text-text-muted">No contribution payments recorded in this period.</p>
                ) : (
                  <>
                    <div className="max-h-72 space-y-2 overflow-y-auto p-3 sm:hidden">
                      {contributions.map((item) => {
                        const timing = contributionPaymentTiming(item.weekStart, item.paidAt);
                        return (
                          <div key={item.id} className="rounded-lg border border-border bg-background p-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1 text-xs">
                                <p className="font-semibold text-text-primary">Collection: {labelDate(item.weekStart)}</p>
                                <p className="text-text-muted">Paid on: {labelDate(item.paidAt)}</p>
                              </div>
                              <p className="shrink-0 font-bold tabular-nums text-text-primary">{money(item.amountMinor)}</p>
                            </div>
                            <span className={`mt-2 inline-flex rounded-md border px-2 py-1 text-[11px] font-semibold ${timingStyle[timing.timing]}`}>
                              {timing.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="hidden max-h-72 overflow-auto sm:block">
                      <table className="w-full min-w-120 border-collapse text-left text-xs">
                        <thead className="sticky top-0 bg-background text-text-muted">
                          <tr>
                            <th className="px-4 py-3 font-semibold">Collection date</th>
                            <th className="px-4 py-3 font-semibold">Paid on</th>
                            <th className="px-4 py-3 font-semibold">Timing</th>
                            <th className="px-4 py-3 text-right font-semibold">Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {contributions.map((item) => {
                            const timing = contributionPaymentTiming(item.weekStart, item.paidAt);
                            return (
                              <tr key={item.id} className="border-t border-border">
                                <td className="whitespace-nowrap px-4 py-3 text-text-primary">{labelDate(item.weekStart)}</td>
                                <td className="whitespace-nowrap px-4 py-3 text-text-muted">{labelDate(item.paidAt)}</td>
                                <td className="px-4 py-3">
                                  <span className={`inline-flex rounded-md border px-2 py-1 text-[11px] font-semibold ${timingStyle[timing.timing]}`}>
                                    {timing.label}
                                  </span>
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-text-primary">{money(item.amountMinor)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
              <section className="overflow-hidden rounded-xl border border-border bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/50 px-4 py-3.5">
                  <div><h3 className="text-sm font-bold text-text-primary">Loan history</h3><p className="mt-1 text-xs text-text-muted">Loans issued in the selected range.</p></div>
                  <span className="text-xs font-semibold text-text-muted">{loansIssued.length} loans</span>
                </div>
                {loansIssued.length === 0 ? <p className="p-5 text-center text-xs text-text-muted">No loans issued in this date range.</p> : (
                  <div className="max-h-72 divide-y divide-border overflow-y-auto">
                    {loansIssued.map(loan => (
                      <div key={loan.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                        <div><p className="font-semibold text-text-primary">{labelDate(loanIssueDate(loan))}</p><p className="mt-1 text-text-muted">{loan.termMonths} month(s)</p></div>
                        <div className="text-right"><p className="font-bold tabular-nums text-text-primary">{money(loan.principalMinor)}</p><p className="mt-1 text-text-muted">{loanBalanceLabel}: {money(loanBalance(loan))}</p></div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <section className="overflow-hidden rounded-xl border border-border bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/50 px-4 py-3.5">
                  <h3 className="text-sm font-bold text-text-primary">Loan repayment history</h3>
                  <span className="text-xs font-semibold text-text-muted">{repayments.length} payments</span>
                </div>
                {repayments.length === 0 ? <p className="p-5 text-center text-xs text-text-muted">No repayments recorded in this date range.</p> : (
                  <div className="max-h-72 divide-y divide-border overflow-y-auto">
                    {repayments.map(payment => {
                      const loan = snapshot.loans.find(row => row.id === payment.loanId);
                      return <div key={payment.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                        <div><p className="font-semibold text-text-primary">{labelDate(payment.paidAt)}</p><p className="mt-1 text-text-muted">{loan ? "Loan issued " + labelDate(loanIssueDate(loan)) : "Loan repayment"}</p></div>
                        <p className="shrink-0 font-bold tabular-nums text-text-primary">{money(payment.amountMinor)}</p>
                      </div>;
                    })}
                  </div>
                )}
              </section>
              <div className="rounded-xl border border-border bg-background p-4">
                <h3 className="text-sm font-bold text-text-primary">Fiscal-year interest and payout</h3>
                <p className="mt-2 text-xs leading-6 text-text-muted">
                  Tier: <b className="text-text-primary">{tierLabel(snapshot.assignment?.tier)}</b>
                  {" · "}Allocated heads (shares) as of {labelDate(asOfDate)}: <b className="text-text-primary">{headsAtEnd ?? "Not assigned"}</b>
                  <br />
                  Whole-FY contributions: <b className="text-text-primary">{money(snapshot.totalFiscalYearContributionsMinor)}</b>
                  {" · "}Allocated realized-interest share: <b className="text-text-primary">{money(snapshot.estimatedFiscalYearEarningsMinor)}</b>
                  {" · "}Estimated total payout: <b className="text-text-primary">{money(snapshot.estimatedFiscalYearPayoutMinor)}</b>
                </p>
                <p className="mt-2 text-xs leading-5 text-text-muted">
                  The earnings estimate uses PondoTa&apos;s existing contribution-weighted distribution formula for the entire fiscal year,
                  not just the selected month or six-month period. Values can change until the year is finalized.
                  {snapshot.payoutRecordedAt ? " Payout recorded: " + labelDate(snapshot.payoutRecordedAt) + "." : " No payout recorded yet."}
                </p>
              </div>

            </>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border bg-background/50 p-4 sm:px-6">
          <button type="button" onClick={requestClose}
            className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold text-text-muted hover:bg-background">Close</button>
          <TailwindDropdown
            ariaLabel="Export member statement"
            value=""
            placeholder="Export"
            options={[
              { value: "print", label: "Print statement" },
              { value: "save", label: "Save as PDF" },
              { value: "email", label: "Share via email" },
            ]}
            disabled={closing || loading || !snapshot || !period}
            onChange={value => {
              if (value === "print" || value === "save" || value === "email") openPrintView(value);
            }}
            className="w-44 max-w-full"
          />
        </div>
      </section>
    </div>,
    document.body,
  );
}
