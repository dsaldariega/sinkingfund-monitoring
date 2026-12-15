"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Search, Sparkles } from "lucide-react";
import TailwindDatePicker from "@/components/ui/TailwindDatePicker";
import DataTable from "@/components/ui/DataTable";
import type { FiscalYearRecord, WorkspaceRecord } from "@/lib/db/indexed-db";

type LedgerMember = {
  id: string;
  name: string;
  tier: string;
  tierLabel: string;
  allocatedHeads: number;
  dueMinor: number;
  paidMinor: number;
  remainingMinor: number;
  fiscalYearPaidMinor: number;
};

type PaymentStatus = "PAID" | "PARTIAL" | "UNPAID";
type StatusFilter = "ALL" | PaymentStatus;

type Props = {
  workspace: WorkspaceRecord;
  fiscalYear: FiscalYearRecord | undefined;
  currentWeekLabel: string;
  weekStart: string;
  paymentDate: string;
  perHeadMinor: number;
  members: LedgerMember[];
  loading: boolean;
  busy: boolean;
  onWeekChange: (week: string) => void;
  onPaymentDateChange: (date: string) => void;
  onBulkGenerate: () => void;
  onOpenPaymentModal: (memberId: string, remainingMinor: number) => void;
};

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format((Number.isFinite(minor) ? minor : 0) / 100);

const statusFor = (member: LedgerMember): PaymentStatus => {
  if (member.remainingMinor <= 0) return "PAID";
  return member.paidMinor > 0 ? "PARTIAL" : "UNPAID";
};

const statusStyles: Record<PaymentStatus, string> = {
  PAID: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PARTIAL: "border-amber-200 bg-amber-50 text-amber-800",
  UNPAID: "border-rose-200 bg-rose-50 text-rose-700",
};

export default function ContributionsLedger({
  workspace,
  fiscalYear,
  currentWeekLabel,
  weekStart,
  paymentDate,
  perHeadMinor,
  members,
  loading,
  busy,
  onWeekChange,
  onPaymentDateChange,
  onBulkGenerate,
  onOpenPaymentModal,
}: Props) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  const filteredMembers = useMemo(
    () =>
      members.filter((member) => {
        const matchesName = member.name
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase());
        const matchesStatus =
          statusFilter === "ALL" || statusFor(member) === statusFilter;
        return matchesName && matchesStatus;
      }),
    [members, search, statusFilter],
  );

  const counts = useMemo(
    () =>
      members.reduce(
        (result, member) => {
          result[statusFor(member)] += 1;
          return result;
        },
        { PAID: 0, PARTIAL: 0, UNPAID: 0 },
      ),
    [members],
  );

  const totalDue = members.reduce((total, member) => total + member.dueMinor, 0);
  const totalPaid = members.reduce((total, member) => total + member.paidMinor, 0);
  const totalRemaining = members.reduce(
    (total, member) => total + member.remainingMinor,
    0,
  );
  const canRecord = fiscalYear?.status === "active";

  return (
    <div className="space-y-5 animate-content-enter">
      <section className="flex flex-col justify-between gap-4 rounded-2xl bg-emerald-950 p-4 text-emerald-50 sm:flex-row sm:items-center sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-emerald-700 bg-emerald-900">
            <CalendarDays size={19} className="text-emerald-300" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Current Contribution Rules
              </span>
              {fiscalYear && (
                <span className="rounded-md border border-emerald-700 bg-emerald-900 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                  {fiscalYear.name} · {fiscalYear.status}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm font-semibold sm:text-base">
              {money(perHeadMinor, workspace.currency)} / head
              <span className="mx-2 text-emerald-700">•</span>
              Weekly (Sunday-start)
              <span className="mx-2 text-emerald-700">•</span>
              Partial payments enabled
            </p>
            <p className="mt-1 text-xs text-emerald-300/80">
              {currentWeekLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onBulkGenerate}
          disabled={busy || !canRecord || !members.length}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles size={16} />
          Add Remaining Weekly Contributions
        </button>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full max-w-md">
          <Search
            size={16}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search members by name..."
            aria-label="Search members"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold text-slate-500">
            Period: <strong className="text-slate-800">{currentWeekLabel}</strong>
          </span>
          {(["ALL", "PAID", "PARTIAL", "UNPAID"] as StatusFilter[]).map((status) => {
            const count =
              status === "ALL" ? members.length : counts[status];
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                aria-pressed={statusFilter === status}
                className={
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition " +
                  (statusFilter === status
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200")
                }
              >
                {status} <span className="ml-1 opacity-70">{count}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-bold text-slate-900">Weekly Contribution Records</h3>
            <p className="mt-1 text-xs text-slate-500">
              Track each member's weekly amount due, payments received, remaining balance, and total contributions for the year.
            </p>
          </div>
          <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              Collection Week
              <TailwindDatePicker
                value={weekStart}
                onChange={onWeekChange}
                className="mt-1.5"
                sundayOnly
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Payment Date
              <TailwindDatePicker
                value={paymentDate}
                onChange={onPaymentDateChange}
                className="mt-1.5"
                max={new Date().toISOString().slice(0, 10)}
              />
            </label>
          </div>
        </div>

        <DataTable
          data={filteredMembers}
          getRowKey={(member) => member.id}
          loading={loading}
          loadingMessage="Loading contribution records..."
          emptyMessage={members.length ? "No members match your search" : fiscalYear ? "No contribution records for this period" : "No fiscal year selected"}
          tableClassName="w-full min-w-[1120px] border-collapse text-left text-sm"
          thClassName="border-b border-slate-200 bg-slate-50 px-4 py-3.5 text-[11px] font-bold uppercase tracking-wider text-slate-500"
          tdClassName="border-b border-slate-100 px-4 py-3.5"
          columns={[
            { key: "member", header: "Member", render: (member) => <span className="font-semibold text-slate-900">{member.name}</span> },
            { key: "tier", header: "Tier", render: (member) => <span className="inline-flex rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">{member.tierLabel}</span> },
            { key: "heads", header: "Heads", headerClassName: "text-center", cellClassName: "text-center font-medium text-slate-700 tabular-nums", render: (member) => member.allocatedHeads },
            { key: "due", header: "Amount Due", headerClassName: "text-right", cellClassName: "text-right font-medium text-slate-800 tabular-nums", render: (member) => money(member.dueMinor, workspace.currency) },
            { key: "paid", header: "Paid This Week", headerClassName: "text-right", cellClassName: "text-right font-semibold text-emerald-700 tabular-nums", render: (member) => money(member.paidMinor, workspace.currency) },
            { key: "balance", header: "Balance Due", headerClassName: "text-right", cellClassName: "text-right font-semibold text-rose-600 tabular-nums", render: (member) => money(member.remainingMinor, workspace.currency) },
            { key: "yearPaid", header: "Total Paid This Year", headerClassName: "text-right", cellClassName: "text-right font-medium text-slate-600 tabular-nums", render: (member) => money(member.fiscalYearPaidMinor, workspace.currency) },
            { key: "status", header: "Status", headerClassName: "text-center", cellClassName: "text-center", render: (member) => { const status = statusFor(member); return <span className={"inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold " + statusStyles[status]}>{status === "PAID" ? "Paid" : status === "PARTIAL" ? "Partial" : "Unpaid"}</span>; } },
            { key: "action", header: "Action", headerClassName: "text-right", cellClassName: "text-right", render: (member) => <button type="button" disabled={member.remainingMinor <= 0 || !canRecord || busy} onClick={() => onOpenPaymentModal(member.id, member.remainingMinor)} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400">{member.remainingMinor <= 0 ? "Settled" : "Record Payment"}</button> },
          ]}
          footerContent={
            <div className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">Showing {filteredMembers.length} of {members.length} assigned member(s)</p>
              <div className="flex flex-wrap gap-4 text-xs font-semibold tabular-nums">
                <span className="text-slate-600">Due: {money(totalDue, workspace.currency)}</span>
                <span className="text-emerald-700">Paid: {money(totalPaid, workspace.currency)}</span>
                <span className="text-rose-600">Balance Due: {money(totalRemaining, workspace.currency)}</span>
              </div>
            </div>
          }
        />
        <div className="flex flex-col gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            Showing {filteredMembers.length} of {members.length} assigned member(s)
          </p>
          <div className="flex flex-wrap gap-4 text-xs font-semibold tabular-nums">
            <span className="text-slate-600">Due: {money(totalDue, workspace.currency)}</span>
            <span className="text-emerald-700">Paid: {money(totalPaid, workspace.currency)}</span>
            <span className="text-rose-600">Balance Due: {money(totalRemaining, workspace.currency)}</span>
          </div>
        </div>
      </section>
    </div>
  );
}
