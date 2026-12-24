"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, Printer, X } from "lucide-react";
import { getMemberStatementSnapshot, type MemberStatementSnapshot } from "@/lib/db/member-statements";
import type { FiscalYearRecord } from "@/lib/db/indexed-db";
import { getAllocatedHeadsAt } from "@/lib/db/head-allocations";
import { localDateKey } from "@/lib/db/financial-rules";

type Scope = "month" | "six-months" | "year";
type Props = {
  workspaceId: string;
  memberId: string;
  memberName: string;
  fiscalYears: FiscalYearRecord[];
  initialFiscalYearId?: string;
  onClose: () => void;
};

function dateAt(value: string) {
  return new Date(value + "T00:00:00.000Z");
}
function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}
function addMonths(value: string, months: number) {
  const date = dateAt(value);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return dateKey(date);
}
function dayBefore(value: string) {
  const date = dateAt(value);
  date.setUTCDate(date.getUTCDate() - 1);
  return dateKey(date);
}
function money(minor: number) {
  return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(minor / 100);
}
function labelDate(value: string) {
  return dateAt(value.slice(0, 10)).toLocaleDateString("en-PH", {
    year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
  });
}
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}
function sum(values: number[]) {
  return values.reduce((total, amount) => total + amount, 0);
}

export default function MemberStatementDialog({
  workspaceId, memberId, memberName, fiscalYears, initialFiscalYearId, onClose,
}: Props) {
  const [fiscalYearId, setFiscalYearId] = useState(initialFiscalYearId || fiscalYears[0]?.id || "");
  const [scope, setScope] = useState<Scope>("month");
  const [periodIndex, setPeriodIndex] = useState(0);
  const [rawSnapshot, setSnapshot] = useState<MemberStatementSnapshot | null>(null);
  // Never display or print an older fiscal year while the new one is loading.
  const snapshot = rawSnapshot?.fiscalYear.id === fiscalYearId ? rawSnapshot : null;
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);
  const fiscalYear = fiscalYears.find((item) => item.id === fiscalYearId);
  const periods = useMemo(() => {
    if (!fiscalYear) return [];
    if (scope === "year") {
      return [{ start: fiscalYear.startsOn, end: fiscalYear.endsOn, label: "Whole fiscal year" }];
    }
    if (scope === "six-months") {
      const mid = addMonths(fiscalYear.startsOn, 6);
      if (mid > fiscalYear.endsOn) {
        return [{ start: fiscalYear.startsOn, end: fiscalYear.endsOn, label: "Fiscal-year period" }];
      }
      return [
        { start: fiscalYear.startsOn, end: dayBefore(mid), label: "First 6 months" },
        { start: mid, end: fiscalYear.endsOn, label: "Remaining 6 months" },
      ];
    }
    const months: { start: string; end: string; label: string }[] = [];
    const start = dateAt(fiscalYear.startsOn);
    let year = start.getUTCFullYear();
    let month = start.getUTCMonth();
    while (true) {
      const monthFirst = dateKey(new Date(Date.UTC(year, month, 1)));
      if (monthFirst > fiscalYear.endsOn) break;
      const monthLast = dateKey(new Date(Date.UTC(year, month + 1, 0)));
      const from = monthFirst < fiscalYear.startsOn ? fiscalYear.startsOn : monthFirst;
      const to = monthLast > fiscalYear.endsOn ? fiscalYear.endsOn : monthLast;
      if (from <= to) {
        months.push({ start: from, end: to, label: dateAt(monthFirst).toLocaleDateString("en-PH", {
          month: "long", year: "numeric", timeZone: "UTC",
        }) });
      }
      month += 1;
      if (month > 11) { year += 1; month = 0; }
    }
    return months;
  }, [fiscalYear, scope]);
  const period = periods[Math.min(periodIndex, periods.length - 1)];
  const asOfDate = period ? (period.end <= localDateKey() ? period.end : localDateKey()) : "";
  const headsAtEnd = snapshot?.assignment && period
    ? getAllocatedHeadsAt(snapshot.assignment, asOfDate)
    : null;

  useEffect(() => {
    let active = true;
    setSnapshot(null);
    setError("");
    if (!fiscalYearId) return;
    setLoading(true);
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
    const focusables = () => Array.from(dialog?.querySelectorAll<HTMLElement>("button:not(:disabled), select:not(:disabled)") ?? []);
    focusables()[0]?.focus({ preventScroll: true });
    const onKeyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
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
  }, [onClose]);

  const contributions = snapshot && period
    ? snapshot.contributions.filter((item) => item.paidAt >= period.start && item.paidAt.slice(0, 10) <= period.end)
        .sort((a, b) => a.paidAt.localeCompare(b.paidAt))
    : [];
  const repayments = snapshot && period
    ? snapshot.repayments.filter((item) => item.paidAt >= period.start && item.paidAt.slice(0, 10) <= period.end)
        .sort((a, b) => a.paidAt.localeCompare(b.paidAt))
    : [];
  const loansAsOfEnd = snapshot && period
    ? snapshot.loans.filter((item) =>
        !["cancelled", "rejected"].includes(item.status) && item.createdAt.slice(0, 10) <= asOfDate,
      )
    : [];
  const loansIssued = loansAsOfEnd.filter((item) => period && item.createdAt.slice(0, 10) >= period.start);
  const outstandingAsOfEnd = snapshot && period
    ? sum(loansAsOfEnd.map((loan) => Math.max(0, loan.totalDueMinor -
        sum(snapshot.repayments.filter((row) =>
          row.loanId === loan.id && row.paidAt.slice(0, 10) <= asOfDate,
        ).map((row) => row.amountMinor)))))
    : 0;
  const contributionSum = sum(contributions.map((item) => item.amountMinor));
  const repaymentSum = sum(repayments.map((item) => item.amountMinor));

  function openPrintView() {
    if (!snapshot || !period) return;
    const popup = window.open("", "_blank");
    if (!popup) {
      setError("Your browser blocked the print tab. Allow pop-ups for PondoTa and try again.");
      return;
    }
    const td = (value: string) => "<td>" + escapeHtml(value) + "</td>";
    const rows = (items: string[][]) => items.length
      ? items.map((cells) => "<tr>" + cells.map(td).join("") + "</tr>").join("")
      : "<tr><td colspan='4'>No transactions in this period.</td></tr>";
    const contributionRows = rows(contributions.map((item) => [
      labelDate(item.paidAt), labelDate(item.weekStart), item.referenceId || item.reference || "—", money(item.amountMinor),
    ]));
    const repaymentRows = rows(repayments.map((item) => [
      labelDate(item.paidAt), snapshot.loans.find((loan) => loan.id === item.loanId)?.referenceId || "Loan repayment",
      item.reference || "—", money(item.amountMinor),
    ]));
    const loanRows = rows(loansAsOfEnd.map((item) => [
      labelDate(item.createdAt), item.referenceId || "Loan", money(item.principalMinor),
      money(Math.max(0, item.totalDueMinor - sum(snapshot.repayments.filter((row) =>
        row.loanId === item.id && row.paidAt.slice(0, 10) <= asOfDate,
      ).map((row) => row.amountMinor)))),
    ]));
    const documentHtml = "<!doctype html><html lang='en'><head><meta charset='utf-8'/>" +
      "<title>PondoTa Member Statement - " + escapeHtml(snapshot.memberName) + "</title>" +
      "<style>@page{size:A4;margin:16mm}body{font:12px Arial,sans-serif;color:#20352e;max-width:900px;margin:auto;padding:16px}" +
      "h1{font-size:22px;margin:0}h2{font-size:14px;margin:22px 0 7px;color:#0A3D2F}" +
      ".brand{color:#0A3D2F;font-weight:800;letter-spacing:.05em}.muted{color:#58675f}" +
      ".meta{display:grid;grid-template-columns:1fr 1fr;gap:5px 20px;margin:20px 0}" +
      ".numbers{display:grid;grid-template-columns:1fr 1fr;gap:12px}.number{border:1px solid #ccd9d1;border-radius:8px;padding:10px}" +
      ".number b{display:block;font-size:17px;margin-top:5px}table{border-collapse:collapse;width:100%;margin-top:8px}" +
      "th,td{border-bottom:1px solid #dbe6df;padding:7px 5px;text-align:left;overflow-wrap:anywhere}" +
      "th{background:#f4f8f6}.note{margin-top:18px;padding:10px;border:1px solid #ccd9d1;line-height:1.5}" +
      ".footer{margin-top:45px;border-top:1px solid #ccd9d1;padding-top:10px;font-size:10px}" +
      ".tools{margin:0 0 22px;display:flex;gap:10px}.tools button{border:0;border-radius:7px;background:#0A3D2F;color:white;padding:10px 16px;cursor:pointer}" +
      "@media print{.tools{display:none}body{padding:0}tr{break-inside:avoid}h2{break-after:avoid}}" +
      "</style></head><body><div class='tools'><button onclick='window.print()'>Print / Save as PDF</button>" +
      "<button onclick='window.close()'>Close</button></div>" +
      "<div class='brand'>PondoTa · MEMBER STATEMENT</div><h1>Member Financial Statement</h1>" +
      "<p class='muted'>Generated " + escapeHtml(new Date().toLocaleString("en-PH")) + " · From recorded local data</p>" +
      "<div class='meta'><div><b>Group:</b> " + escapeHtml(snapshot.groupName) + "</div>" +
      "<div><b>Member:</b> " + escapeHtml(snapshot.memberName) + "</div>" +
      "<div><b>Fiscal year:</b> " + escapeHtml(snapshot.fiscalYear.name) + "</div>" +
      "<div><b>Member status:</b> " + escapeHtml(snapshot.memberStatus) + "</div>" +
      "<div><b>Tier:</b> " + escapeHtml(snapshot.assignment?.tier ?? "Not assigned") + "</div>" +
      "<div><b>Shares at as-of date:</b> " + (headsAtEnd === null ? "Not assigned" : String(headsAtEnd)) + "</div>" +
      "<div><b>Statement period:</b> " + escapeHtml(labelDate(period.start) + " – " + labelDate(period.end)) + "</div></div>" +
      "<div class='numbers'><div class='number'>Contributions paid in period<b>" + money(contributionSum) + "</b></div>" +
      "<div class='number'>Loan repayments in period<b>" + money(repaymentSum) + "</b></div>" +
      "<div class='number'>Loans issued in period (principal)<b>" + money(sum(loansIssued.map((item) => item.principalMinor))) + "</b></div>" +
      "<div class='number'>Outstanding loan balance as of " + escapeHtml(labelDate(asOfDate)) + "<b>" + money(outstandingAsOfEnd) + "</b></div></div>" +
      "<h2>Contribution payments</h2><table><thead><tr><th>Paid on</th><th>Collection week</th><th>Reference</th><th>Amount</th></tr></thead><tbody>" +
      contributionRows + "</tbody></table>" +
      "<h2>Loans through " + escapeHtml(labelDate(asOfDate)) + "</h2><table><thead><tr><th>Issued</th><th>Loan</th><th>Principal</th><th>Balance as of " + escapeHtml(labelDate(asOfDate)) + "</th></tr></thead><tbody>" +
      loanRows + "</tbody></table>" +
      "<h2>Loan repayments</h2><table><thead><tr><th>Paid on</th><th>Loan</th><th>Reference</th><th>Amount</th></tr></thead><tbody>" +
      repaymentRows + "</tbody></table>" +
      "<h2>Whole fiscal-year distribution preview</h2>" +
      "<p>Contributions: <b>" + money(snapshot.totalFiscalYearContributionsMinor) +
      "</b> · Allocated realized-interest share: <b>" + money(snapshot.estimatedFiscalYearEarningsMinor) +
      "</b> · Estimated total payout: <b>" + money(snapshot.estimatedFiscalYearPayoutMinor) + "</b></p>" +
      "<div class='note'>The interest share uses the same contribution-weighted allocation as PondoTa's year-end distribution. " +
      "It is calculated over the <b>whole fiscal year</b>, not the selected statement period, and may change until the fiscal year is finalized. " +
      (snapshot.payoutRecordedAt
        ? "A distribution payout is recorded on " + escapeHtml(labelDate(snapshot.payoutRecordedAt)) + ". "
        : "A distribution payout has not been recorded for this member. ") +
      "This is a statement of recorded transactions, not an independently verified cash receipt.</div>" +
      "<div class='footer'>PondoTa · Generated from browser-local records · Administrator signature: ______________________</div>" +
      "</body></html>";
    popup.document.open();
    popup.document.write(documentHtml);
    popup.document.close();
    popup.focus();
    // Browser print dialog; the new tab retains a Print button if automatic printing is suppressed.
    popup.print();
  }

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-black/60 p-3 sm:p-6"
      role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="member-statement-heading"
        className="my-auto flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface text-text-primary shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-4 sm:px-6">
          <div>
            <h2 id="member-statement-heading" className="flex items-center gap-2 text-base font-bold">
              <FileText size={18} /> Member Financial Statement
            </h2>
            <p className="mt-1 text-xs text-text-muted">{memberName} · Choose a fiscal year and statement period.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close member statement"
            className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-border text-text-muted hover:bg-background">
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs font-semibold">Fiscal year
              <select className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-text-primary"
                value={fiscalYearId} onChange={(event) => { setFiscalYearId(event.target.value); setPeriodIndex(0); }}>
                {fiscalYears.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold">View
              <select className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-text-primary"
                value={scope} onChange={(event) => { setScope(event.target.value as Scope); setPeriodIndex(0); }}>
                <option value="month">One month</option>
                <option value="six-months">Six months</option>
                <option value="year">Whole fiscal year</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold">Period
              <select className="min-h-11 w-full rounded-lg border border-border bg-background px-3 text-text-primary"
                value={Math.min(periodIndex, periods.length - 1)}
                onChange={(event) => setPeriodIndex(Number(event.target.value))}>
                {periods.map((item, index) => <option key={item.start} value={index}>
                  {item.label}
                </option>)}
              </select>
            </label>
          </div>
          {period && <p className="text-xs text-text-muted">Statement coverage: {labelDate(period.start)} – {labelDate(period.end)}</p>}
          {loading && <p role="status" className="rounded-xl bg-background p-4 text-sm">Loading recorded financial transactions…</p>}
          {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger-text">{error}</p>}
          {!loading && snapshot && period && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Contributions paid", contributionSum],
                  ["Loan repayments", repaymentSum],
                  ["Loans issued (principal)", sum(loansIssued.map((item) => item.principalMinor))],
                  ["Outstanding loans as of " + labelDate(asOfDate), outstandingAsOfEnd],
                ].map(([label, amount]) => (
                  <div key={label} className="rounded-xl border border-border bg-background p-3">
                    <p className="text-xs text-text-muted">{label}</p>
                    <p className="mt-1 text-lg font-bold tabular-nums">{money(amount as number)}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-border p-4">
                <h3 className="text-sm font-bold">Fiscal-year interest and payout</h3>
                <p className="mt-2 text-xs leading-6 text-text-muted">
                  Tier: <b className="text-text-primary">{snapshot.assignment?.tier ?? "Not assigned"}</b>
                  {" · "}Shares at {labelDate(asOfDate)}: <b className="text-text-primary">{headsAtEnd ?? "Not assigned"}</b>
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
              <p className="text-xs text-text-muted">
                {contributions.length} contribution payment(s), {loansAsOfEnd.length} loan(s) and {repayments.length} repayment(s) in the statement context.
                The printable view contains the full transaction tables.
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-border p-4 sm:px-6">
          <button type="button" onClick={onClose}
            className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold text-text-muted hover:bg-background">Close</button>
          <button type="button" onClick={openPrintView} disabled={loading || !snapshot || !period}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            <Printer size={16} /> Print / Save as PDF
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
