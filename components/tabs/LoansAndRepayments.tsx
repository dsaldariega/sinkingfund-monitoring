"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Calculator,
  HandCoins,
  History,
  LockKeyhole,
  Receipt,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import TailwindDropdown from "@/components/ui/TailwindDropdown";
import NumberInput from "@/components/ui/NumberInput";
import { calculateLoanQuote, SUPPORTED_LOAN_TERMS, type LoanEligibility, type LoanQuote, type LoanPortfolioItem } from "@/lib/db/loans";
import type { MemberRecord } from "@/lib/db/indexed-db";

type Assignment = { memberId: string; tier: "bronze" | "silver" | "gold"; allocatedHeads: number };
type Props = {
  currency: string;
  members: MemberRecord[];
  assignments: Assignment[];
  loans: LoanPortfolioItem[];
  eligibility: LoanEligibility | null;
  eligibilityLoading: boolean;
  selectedMemberId: string;
  onSelectMember: (memberId: string) => void;
  interestRatePercent: number;
  fiscalYearActive: boolean;
  busy: boolean;
  onIssueLoan: (memberId: string, principalMinor: number, termMonths: number) => void;
  onRecordRepayment: (loan: LoanPortfolioItem) => void;
  onViewHistory: (loan: LoanPortfolioItem) => void;
};

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency }).format(minor / 100);

export default function LoansAndRepayments({
  currency, members, assignments, loans, eligibility, eligibilityLoading,
  selectedMemberId, onSelectMember, interestRatePercent, fiscalYearActive,
  busy, onIssueLoan, onRecordRepayment, onViewHistory,
}: Props) {
  const [principal, setPrincipal] = useState("1000");
  const [term, setTerm] = useState("3");
  const selectedMember = members.find((member) => member.id === selectedMemberId);
  const assignment = assignments.find((item) => item.memberId === selectedMemberId);
  const principalMinor = Math.round(Number(principal) * 100);
  const quote = useMemo<LoanQuote | null>(() => {
    if (!Number.isSafeInteger(principalMinor) || principalMinor <= 0) return null;
    try { return calculateLoanQuote(principalMinor, Number(term), interestRatePercent); }
    catch { return null; }
  }, [principalMinor, term, interestRatePercent]);
  const validationMessage = !selectedMember
    ? "Select an active member to evaluate eligibility."
    : !quote
      ? "Enter a valid principal of at least ₱500 and choose an allowed term."
      : !eligibility?.eligible
        ? eligibility?.reason ?? "Eligibility is being checked."
        : principalMinor > eligibility.loanLimitMinor
          ? "The requested amount exceeds this member's calculated tier loan limit."
          : principalMinor > eligibility.availableFundMinor
            ? "The requested amount exceeds the available treasury balance."
            : null;
  const activeLoans = loans.filter((item) => item.loan.status === "active");
  const totalPrincipal = loans.reduce((sum, item) => sum + item.loan.principalMinor, 0);
  const totalRepaid = loans.reduce((sum, item) => sum + item.paidMinor, 0);
  const totalOutstanding = activeLoans.reduce((sum, item) => sum + item.remainingMinor, 0);

  return (
    <div className="space-y-5 animate-content-enter">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Loans issued" value={String(loans.length)} note="Selected fiscal year" icon={<HandCoins size={16} />} tone="emerald" />
        <Metric label="Principal released" value={money(totalPrincipal, currency)} note="Total disbursed" icon={<Wallet size={16} />} tone="sky" />
        <Metric label="Total repayments" value={money(totalRepaid, currency)} note="Payments received" icon={<Receipt size={16} />} tone="amber" />
        <Metric label="Outstanding balance" value={money(totalOutstanding, currency)} note={activeLoans.length + " active loan(s)"} icon={<ShieldCheck size={16} />} tone="violet" />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:col-span-5">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
            <span className="flex size-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600"><Calculator size={19} /></span>
            <div><h3 className="font-bold text-slate-900">Loan Quote & Eligibility</h3><p className="mt-0.5 text-xs text-slate-500">Check member eligibility before issuing a loan.</p></div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-600">Select applicant member</label>
            <TailwindDropdown ariaLabel="Select applicant member" value={selectedMemberId} onChange={onSelectMember} options={members.map((member) => ({ value: member.id, label: member.name }))} placeholder="Select an active member" className="w-full" />
          </div>
          {selectedMember && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between text-xs"><span className="text-slate-500">Assigned FY tier</span><strong className="capitalize text-slate-800">{assignment?.tier ?? "Not assigned"}</strong></div>
              <div className="flex items-center justify-between text-xs"><span className="text-slate-500">Allocated heads</span><strong className="text-slate-800">{assignment?.allocatedHeads ?? "—"}</strong></div>
              {eligibility && <><div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs"><span className="text-slate-500">Member contribution basis</span><strong>{money(eligibility.memberContributionMinor, currency)}</strong></div><div className="flex items-center justify-between text-xs"><span className="text-slate-500">Calculated loan limit</span><strong className="text-emerald-700">{money(eligibility.loanLimitMinor, currency)}</strong></div></>}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">Loan principal (₱)
              <NumberInput className="mt-1.5 w-full" min="500" step="500" value={principal} onChange={setPrincipal} />
            </label>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">Repayment term
              <TailwindDropdown ariaLabel="Repayment term" value={term} onChange={setTerm} options={SUPPORTED_LOAN_TERMS.map((value) => ({ value: String(value), label: value + " months" }))} className="mt-1.5 w-full" />
            </label>
          </div>
          {eligibilityLoading ? <p className="text-xs text-slate-500">Checking member eligibility…</p> : null}
          {validationMessage ? <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900"><AlertCircle size={16} className="mt-0.5 shrink-0 text-amber-600" />{validationMessage}</div> : null}
          {quote && <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm">
            <div className="flex justify-between text-xs text-slate-600"><span>Interest ({interestRatePercent}% / month · Flat/Simple)</span><strong className="text-slate-800">{money(quote.interestMinor, currency)}</strong></div>
            <div className="flex justify-between text-xs text-slate-600"><span>Estimated monthly installment</span><strong className="text-slate-800">{money(quote.monthlyDueMinor, currency)}</strong></div>
            <div className="flex justify-between border-t border-emerald-200 pt-2 font-bold text-emerald-950"><span>Total payable</span><span>{money(quote.totalDueMinor, currency)}</span></div>
          </div>}
          <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] leading-5 text-slate-500"><LockKeyhole size={14} className="mt-0.5 shrink-0" /><span>Interest and repayment amounts are calculated using the current group loan policy. Existing loan records retain their saved principal, interest, and total due.</span></div>
          <button type="button" disabled={busy || !fiscalYearActive || eligibilityLoading || Boolean(validationMessage) || !quote || !selectedMember} onClick={() => selectedMember && quote && onIssueLoan(selectedMember.id, principalMinor, Number(term))} className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">Issue loan · {quote ? money(quote.principalMinor, currency) : money(0, currency)}</button>
          {!fiscalYearActive && <p className="text-xs text-amber-700">Activate this fiscal year before issuing loans or recording repayments.</p>}
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><div><h3 className="font-bold text-slate-900">Group Loans & Repayments</h3><p className="mt-1 text-xs text-slate-500">Track disbursements, balances, and policy terms saved with each loan.</p></div><span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">{loans.length} record(s)</span></div>
          {loans.length ? <div className="divide-y divide-slate-100">{loans.map((item) => {
            const progress = item.loan.totalDueMinor > 0 ? Math.min(100, Math.round(item.paidMinor / item.loan.totalDueMinor * 100)) : 100;
            return <article key={item.loan.id} className="space-y-3 p-4 transition hover:bg-slate-50/70 sm:p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[10px] font-semibold text-slate-600">{item.loan.id.slice(0, 8)}</span><strong className="text-sm text-slate-900">{item.memberName}</strong><Status status={item.loan.status} /></div><p className="mt-1.5 text-xs text-slate-500">{item.loan.termMonths}-month term · Issued {new Date(item.loan.createdAt).toLocaleDateString("en-PH")}</p></div>
                <div className="sm:text-right"><p className="text-[11px] text-slate-500">Remaining balance</p><p className="text-lg font-bold tabular-nums text-slate-900">{money(item.remainingMinor, currency)}</p></div>
              </div>
              <div><div className="mb-1.5 flex flex-wrap justify-between gap-2 text-[11px] text-slate-500"><span>Principal {money(item.loan.principalMinor, currency)} · Total due {money(item.loan.totalDueMinor, currency)}</span><span>Paid {money(item.paidMinor, currency)} ({progress}%)</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: progress + "%" }} /></div></div>
              <div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={() => onViewHistory(item)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-white"><History size={14} />Repayment history</button>{item.loan.status === "active" && <button type="button" disabled={busy || !fiscalYearActive} onClick={() => onRecordRepayment(item)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"><Receipt size={14} />Record repayment</button>}</div>
            </article>;
          })}</div> : <div className="p-6"><div className="rounded-xl border border-dashed border-slate-200 px-5 py-12 text-center"><HandCoins className="mx-auto size-9 text-slate-300" /><p className="mt-3 text-sm font-semibold text-slate-700">No loans recorded yet</p><p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-slate-500">Use the eligibility simulator to review an applicant and issue the first loan for this fiscal year.</p></div></div>}
        </section>
      </div>
      <section className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5"><ShieldCheck className="mt-0.5 size-5 shrink-0 text-emerald-700" /><div><h3 className="text-sm font-bold text-slate-900">Loan controls & repayment safeguards</h3><p className="mt-1 text-xs leading-5 text-slate-500">Eligibility is checked against the member’s fiscal-year tier, loan limit, existing debt, and available treasury. Repayments are validated against the remaining balance and required monthly due. Every financial action is recorded in the audit trail.</p></div></section>
    </div>
  );
}

function Metric({ label, value, note, icon, tone }: { label: string; value: string; note: string; icon: React.ReactNode; tone: "emerald" | "sky" | "amber" | "violet" }) {
  const tones = {
    emerald: "bg-emerald-50 text-emerald-600",
    sky: "bg-sky-50 text-sky-600",
    amber: "bg-amber-50 text-amber-600",
    violet: "bg-violet-50 text-violet-600",
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</span>
        <span className={"flex size-8 shrink-0 items-center justify-center rounded-lg " + tones[tone]}>
          {icon}
        </span>
      </div>
      <p className="mt-3 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
      <p className="mt-1.5 text-xs text-slate-500">{note}</p>
    </section>
  );
}

function Status({ status }: { status: string }) {
  const styles: Record<string, string> = { active: "border-amber-200 bg-amber-50 text-amber-800", paid: "border-emerald-200 bg-emerald-50 text-emerald-700", pending: "border-sky-200 bg-sky-50 text-sky-700", rejected: "border-rose-200 bg-rose-50 text-rose-700", cancelled: "border-slate-200 bg-slate-100 text-slate-600" };
  return <span className={"rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase " + (styles[status] ?? styles.cancelled)}>{status}</span>;
}
