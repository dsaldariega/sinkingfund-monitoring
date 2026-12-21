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
import DataTable, { type DataTableColumn } from "@/components/ui/DataTable";
import {
  calculateLoanQuote,
  type LoanEligibility,
  type LoanQuote,
  type LoanPortfolioItem,
} from "@/lib/db/loans";
import type { MemberRecord } from "@/lib/db/indexed-db";

type Assignment = {
  memberId: string;
  tier: "bronze" | "silver" | "gold";
  allocatedHeads: number;
};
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
  minimumLoanMinor: number;
  allowedTerms: readonly number[];
  fiscalYearActive: boolean;
  busy: boolean;
  onIssueLoan: (
    memberId: string,
    principalMinor: number,
    termMonths: number,
  ) => void;
  onRecordRepayment: (loan: LoanPortfolioItem) => void;
  onViewHistory: (loan: LoanPortfolioItem) => void;
};

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency }).format(
    (Number.isFinite(minor) ? minor : 0) / 100,
  );

export default function LoansAndRepayments({
  currency,
  members,
  assignments,
  loans,
  eligibility,
  eligibilityLoading,
  selectedMemberId,
  onSelectMember,
  interestRatePercent,
  minimumLoanMinor,
  allowedTerms,
  fiscalYearActive,
  busy,
  onIssueLoan,
  onRecordRepayment,
  onViewHistory,
}: Props) {
  const [principal, setPrincipal] = useState("1000");
  const [selectedTerm, setTerm] = useState("3");
  const term = allowedTerms.includes(Number(selectedTerm)) ? selectedTerm : String(allowedTerms[0] ?? "");
  const selectedMember = members.find(
    (member) => member.id === selectedMemberId,
  );
  const assignment = assignments.find(
    (item) => item.memberId === selectedMemberId,
  );
  const principalMinor = Math.round(Number(principal) * 100);
  const quote = useMemo<LoanQuote | null>(() => {
    if (!Number.isSafeInteger(principalMinor) || principalMinor <= 0)
      return null;
    try {
      return calculateLoanQuote(
        principalMinor,
        Number(term),
        interestRatePercent,
      );
    } catch {
      return null;
    }
  }, [principalMinor, term, interestRatePercent]);
  const validationMessage = !selectedMember
    ? "Select an active member to evaluate eligibility."
    : !quote || principalMinor < minimumLoanMinor || !allowedTerms.includes(Number(term))
      ? "Enter at least " + money(minimumLoanMinor, currency) + " and choose a group-approved term."
      : !eligibility?.eligible
        ? (eligibility?.reason ?? "Eligibility is being checked.")
        : principalMinor > eligibility.loanLimitMinor
          ? "The requested amount exceeds this member's calculated tier loan limit."
          : principalMinor > eligibility.availableFundMinor
            ? "The requested amount exceeds the available treasury balance."
            : null;
  const hasOutstandingLoan = Boolean(eligibility?.outstandingLoanId);
  const activeLoans = loans.filter((item) => item.loan.status === "active");
  const totalPrincipal = loans.reduce(
    (sum, item) => sum + item.loan.principalMinor,
    0,
  );
  const totalRepaid = loans.reduce((sum, item) => sum + item.paidMinor, 0);
  const totalOutstanding = activeLoans.reduce(
    (sum, item) => sum + item.remainingMinor,
    0,
  );

  return (
    <div className="space-y-5 animate-content-enter">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Loans Given"
          value={String(loans.length)}
          note="Selected fiscal year"
          icon={<HandCoins size={16} />}
          tone="emerald"
        />
        <Metric
          label="Total Amount Loaned"
          value={money(totalPrincipal, currency)}
          note="Total amount issued"
          icon={<Wallet size={16} />}
          tone="sky"
        />
        <Metric
          label="Total Loan Repayments"
          value={money(totalRepaid, currency)}
          note="Payments received"
          icon={<Receipt size={16} />}
          tone="emerald"
        />
        <Metric
          label="Total Loan Balance Due"
          value={money(totalOutstanding, currency)}
          note={activeLoans.length + " active loan(s)"}
          icon={<ShieldCheck size={16} />}
          tone="violet"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="flex h-auto min-h-0 flex-col xl:h-155 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm xl:col-span-5">
          <div className="flex shrink-0 items-center gap-3 border-b border-border px-5 pb-4 pt-5">
            <span className="flex size-10 items-center justify-center rounded-xl bg-warning-soft text-warning-text">
              <Calculator size={19} />
            </span>
            <div>
              <h3 className="font-bold text-text-primary">
                Loan Amount & Member Eligibility
              </h3>
              <p className="mt-0.5 text-xs leading-5 text-text-muted">
                Check whether a member qualifies for a loan and how much they
                can borrow.
              </p>
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 pb-5">
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-text-muted">
                Select Member
              </label>
              <TailwindDropdown
                ariaLabel="Select Member"
                value={selectedMemberId}
                onChange={onSelectMember}
                options={members.map((member) => ({
                  value: member.id,
                  label: member.name,
                }))}
                placeholder="Select an active member"
                className="w-full"
              />
            </div>
            {selectedMember && (
              <div className="space-y-2 rounded-xl border border-border bg-background p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-muted">Member Tier</span>
                  <strong className="capitalize text-text-primary">
                    {assignment?.tier ?? "Not assigned"}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-muted">Member Shares</span>
                  <strong className="text-text-primary">
                    {assignment?.allocatedHeads ?? "—"}
                  </strong>
                </div>
                {eligibility && (
                  <>
                    <div className="flex items-center justify-between border-t border-border pt-2 text-xs">
                      <span className="text-text-muted">
                        Member Contributions
                      </span>
                      <strong>
                        {money(eligibility.memberContributionMinor, currency)}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-text-muted">
                        Available Loan Limit
                      </span>
                      <strong className="text-primary">
                        {money(eligibility.loanLimitMinor, currency)}
                      </strong>
                    </div>
                  </>
                )}
              </div>
            )}
            {hasOutstandingLoan ? (
              <div
                className="flex items-start gap-3 rounded-xl border border-danger/25 bg-danger-soft p-4 text-sm text-danger-text"
                role="alert"
              >
                <AlertCircle
                  size={19}
                  className="mt-0.5 shrink-0 text-danger-text"
                />
                <div className="min-w-0">
                  <p className="font-semibold">
                    {selectedMember?.name} already has an active loan.
                  </p>
                  <p className="mt-1 text-xs leading-5 text-danger-text">
                    Outstanding loan reference:{" "}
                    <span className="font-mono font-semibold">
                      {eligibility?.outstandingLoanId}
                    </span>
                    . A new loan cannot be issued until this loan is settled.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted">
                    Loan Amount (₱)
                    <NumberInput
                      className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm font-medium text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary focus:ring-2 focus:ring-primary disabled:cursor-not-allowed disabled:bg-background"
                      min={String(minimumLoanMinor / 100)}
                      step="0.01"
                      value={principal}
                      onChange={setPrincipal}
                      ariaLabel="Loan amount in pesos"
                    />
                  </label>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted">
                    Repayment Term
                    <TailwindDropdown
                      ariaLabel="Repayment Term"
                      value={term}
                      onChange={setTerm}
                      options={allowedTerms.map((value) => ({
                        value: String(value),
                        label: value + " months",
                      }))}
                      className="mt-1.5 w-full"
                    />
                  </label>
                </div>
                {eligibilityLoading ? (
                  <p className="text-xs text-text-muted">
                    Checking member eligibility…
                  </p>
                ) : null}
                {validationMessage ? (
                  <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft p-3 text-xs leading-5 text-warning-text">
                    <AlertCircle
                      size={16}
                      className="mt-0.5 shrink-0 text-warning-text"
                    />
                    {validationMessage}
                  </div>
                ) : null}
                {quote && (
                  <div className="space-y-2 rounded-xl border border-primary/25 bg-primary-soft p-4 text-sm">
                    <div className="flex justify-between text-xs text-text-muted">
                      <span>
                        Total interest for term ({interestRatePercent}% per month)
                      </span>
                      <strong className="text-text-primary">
                        {money(quote.interestMinor, currency)}
                      </strong>
                    </div>
                    <div className="flex justify-between text-xs text-text-muted">
                      <span>Estimated Monthly Repayment</span>
                      <strong className="text-text-primary">
                        {money(quote.monthlyDueMinor, currency)}
                      </strong>
                    </div>
                    <div className="flex justify-between border-t border-primary/25 pt-2 font-bold text-primary">
                      <span>Total Amount to Repay</span>
                      <span>{money(quote.totalDueMinor, currency)}</span>
                    </div>
                  </div>
                )}
                <div className="flex items-start gap-2 rounded-lg border border-border bg-background p-3 text-[11px] leading-5 text-text-muted">
                  <LockKeyhole size={14} className="mt-0.5 shrink-0" />
                  <span>
                    Interest and repayment amounts are calculated using the
                    current group loan policy. Existing loan records retain
                    their saved principal, interest, and total due.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={
                    busy ||
                    !fiscalYearActive ||
                    eligibilityLoading ||
                    Boolean(validationMessage) ||
                    !quote ||
                    !selectedMember
                  }
                  title={
                    !fiscalYearActive
                      ? "Start or activate a fiscal year before issuing loans."
                      : eligibilityLoading
                        ? "Please wait while member eligibility is checked."
                        : (validationMessage ??
                          (busy
                            ? "Another financial action is in progress."
                            : "Issue the calculated loan."))
                  }
                  aria-describedby="loan-issue-disabled-reason"
                  onClick={() =>
                    selectedMember &&
                    quote &&
                    onIssueLoan(selectedMember.id, principalMinor, Number(term))
                  }
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Issue loan ·{" "}
                  {quote
                    ? money(quote.principalMinor, currency)
                    : money(0, currency)}
                </button>
                <p
                  id="loan-issue-disabled-reason"
                  className="text-xs text-text-muted"
                >
                  {!fiscalYearActive
                    ? "Start this fiscal year before issuing loans or recording payments."
                    : (validationMessage ??
                      (eligibilityLoading
                        ? "Checking eligibility before this loan can be issued."
                        : busy
                          ? "Please wait for the current action to finish."
                          : "The loan is ready to issue."))}
                </p>
              </>
            )}
          </div>
        </section>

        <section className="flex h-auto min-h-0 flex-col xl:h-155 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm xl:col-span-7">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h3 className="font-bold text-text-primary">
                Loan Records & Repayments
              </h3>
              <p className="mt-1 text-xs leading-5 text-text-muted">
                Track loans given, remaining balances, and repayment schedules.
              </p>
            </div>
            <span className="rounded-lg bg-background px-3 py-1.5 text-xs font-semibold text-text-muted">
              {loans.length} record(s)
            </span>
          </div>
          <DataTable
            data={loans}
            getSearchValues={(item) => {
              const created = new Date(item.loan.createdAt);
              return [
                item.loan.referenceId ?? item.loan.id.slice(0, 8),
                item.memberName,
                item.loan.termMonths + "-month term",
                created.toLocaleDateString("en-PH"),
                created.toLocaleDateString("en-PH", {
                  month: "long",
                  year: "numeric",
                }),
                money(item.loan.principalMinor, currency),
                money(item.loan.totalDueMinor, currency),
                money(item.paidMinor, currency),
                money(item.remainingMinor, currency),
                item.loan.status,
              ];
            }}
            columns={
              [
                {
                  key: "loan",
                  header: "Loan",
                  minWidth: 180,
                  weight: 1.5,
                  render: (item) => (
                    <div className="w-full min-w-0">
                      <p className="font-mono text-[10px] font-semibold text-text-muted">
                        {item.loan.referenceId ?? item.loan.id.slice(0, 8)}
                      </p>
                      <p className="mt-1 min-w-0 wrap-break-word font-semibold text-text-primary">
                        {item.memberName}
                      </p>
                      <p className="mt-0.5 text-xs leading-5 text-text-muted">
                        {item.loan.termMonths}-month term ·{" "}
                        {new Date(item.loan.createdAt).toLocaleDateString(
                          "en-PH",
                        )}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "loanAmount",
                  header: "Loan Amount",
                  minWidth: 135,
                  weight: 1.0,
                  headerClassName: "text-right",
                  cellClassName: "text-right",
                  render: (item) => (
                    <div className="w-full min-w-0">
                      <p className="font-semibold tabular-nums text-text-primary">
                        {money(item.loan.principalMinor, currency)}
                      </p>
                      <p className="mt-0.5 text-xs leading-5 text-text-muted">
                        Total: {money(item.loan.totalDueMinor, currency)}
                      </p>
                    </div>
                  ),
                },
                {
                  key: "paid",
                  header: "Paid",
                  minWidth: 140,
                  weight: 1.05,
                  render: (item) => {
                    const progress =
                      item.loan.totalDueMinor > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (item.paidMinor / item.loan.totalDueMinor) * 100,
                            ),
                          )
                        : 100;
                    return (
                      <div className="w-full min-w-0">
                        <p className="font-semibold tabular-nums text-text-primary">
                          {money(item.paidMinor, currency)}
                        </p>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-background">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: progress + "%" }}
                          />
                        </div>
                        <p className="mt-1 text-[10px] text-text-muted">
                          {progress}% paid
                        </p>
                      </div>
                    );
                  },
                },
                {
                  key: "balance",
                  header: "Balance Due",
                  minWidth: 130,
                  weight: 0.95,
                  headerClassName: "text-right",
                  cellClassName: "text-right",
                  render: (item) => (
                    <span
                      className={
                        "min-w-0 wrap-break-word font-semibold tabular-nums " +
                        (item.remainingMinor < 0
                          ? "text-primary"
                          : item.remainingMinor === 0
                            ? "text-primary"
                            : "text-text-primary")
                      }
                    >
                      {money(item.remainingMinor, currency)}
                    </span>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  minWidth: 105,
                  weight: 0.7,
                  headerClassName: "text-center",
                  cellClassName: "text-center",
                  render: (item) => <Status status={item.loan.status} />,
                },
                {
                  key: "actions",
                  header: "Actions",
                  minWidth: 270,
                  weight: 1.5,
                  headerClassName: "text-right",
                  cellClassName: "text-right",
                  render: (item) => (
                    <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onViewHistory(item)}
                        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-border px-3 py-2 text-xs font-semibold text-text-muted transition hover:bg-background sm:min-h-0 sm:px-2.5"
                      >
                        <History size={14} />
                        History
                      </button>
                      {item.loan.status === "active" && (
                        <button
                          type="button"
                          disabled={busy || !fiscalYearActive}
                          title={
                            !fiscalYearActive
                              ? "Start or activate a fiscal year before recording repayments."
                              : busy
                                ? "Another financial action is in progress."
                                : "Record a repayment for this loan."
                          }
                          aria-label={"Record payment for " + item.memberName}
                          onClick={() => onRecordRepayment(item)}
                          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0 sm:px-2.5"
                        >
                          <Receipt size={14} />
                          Record Payment
                        </button>
                      )}
                    </div>
                  ),
                },
              ] satisfies DataTableColumn<LoanPortfolioItem>[]
            }
            getRowKey={(item) => item.loan.id}
            emptyContent={
              <div className="flex flex-col items-center justify-center px-5 text-center">
                <HandCoins className="size-9 text-border" />
                <p className="mt-3 text-sm font-semibold text-text-primary">
                  No loans given yet
                </p>
                <p className="mx-auto mt-1 max-w-sm text-xs leading-5 text-text-muted">
                  {members.length === 0
                    ? "There are no active members available. Add a member and assign their tier and shares in Members before checking loan eligibility."
                    : !fiscalYearActive
                      ? "No loan records can be created until a fiscal year is active. Create or activate one in Settings, then review member eligibility."
                      : "No loans have been issued in this fiscal year. Select an eligible active member, confirm their loan limit and available group funds, then submit the first loan application."}
                </p>
              </div>
            }
            emptyMessage="No loans given yet."
            tableClassName="w-full min-w-[960px] table-fixed border-collapse text-left text-sm"
            mobileColumns={[
              "loan",
              "loanAmount",
              "paid",
              "balance",
              "status",
              "actions",
            ]}
            thClassName="border-b border-border px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-muted"
            tdClassName="border-b border-border px-3 py-3 text-sm text-text-primary align-middle"
            fillHeight
          />
        </section>
      </div>
      <section className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-5">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
        <div>
          <h3 className="text-sm font-bold text-text-primary">
            Loan Rules & Repayment Checks
          </h3>
          <p className="mt-1 text-xs leading-5 text-text-muted">
            Loan approval depends on the member&apos;s tier, loan limit, current
            loans, and available group funds. Each repayment is checked against
            the balance due and required monthly amount. All transactions are
            recorded.
          </p>
        </div>
      </section>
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
  icon: React.ReactNode;
  tone: "emerald" | "sky" | "amber" | "violet";
}) {
  const tones = {
    emerald: "bg-success-soft text-success-text",
    sky: "bg-primary-soft text-primary",
    amber: "bg-warning-soft text-warning-text",
    violet: "bg-primary-soft text-primary",
  };

  return (
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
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

function Status({ status }: { status: string }) {
  const styles: Record<string, string> = {
    active: "border-warning/30 bg-warning-soft text-warning-text",
    paid: "border-success/20 bg-success-soft text-success-text",
    pending: "border-warning/30 bg-warning-soft text-warning-text",
    rejected: "border-danger/25 bg-danger-soft text-danger-text",
    cancelled: "border-border bg-background text-text-muted",
  };
  return (
    <span
      className={
        "rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase " +
        (styles[status] ?? styles.cancelled)
      }
    >
      {status}
    </span>
  );
}
