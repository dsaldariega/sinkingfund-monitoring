"use client";

import { useMemo, useState } from "react";
import { CalendarDays, Sparkles } from "lucide-react";
import TailwindDatePicker from "@/components/ui/TailwindDatePicker";
import DataTable from "@/components/ui/DataTable";
import { collectionScheduleLabel, isCollectionDate, resolveCollectionSchedule, selectCollectionDate } from "@/lib/db/collection-schedule";
import type { FiscalYearRecord, WorkspaceRecord } from "@/lib/db/indexed-db";
import {
  getContributionPaymentStatus as statusFor,
  getContributionOverpaidMinor,
  type ContributionPaymentStatus,
} from "@/lib/db/contribution-status";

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

type StatusFilter = "ALL" | ContributionPaymentStatus;

type Props = {
  workspace: WorkspaceRecord;
  fiscalYear: FiscalYearRecord | undefined;
  currentWeekLabel: string;
  weekStart: string;
  paymentDate: string;
  allowPartialPayments: boolean;
  perHeadMinor: number;
  members: LedgerMember[];
  loading: boolean;
  loadFailed: boolean;
  busy: boolean;
  onWeekChange: (week: string) => void;
  onPaymentDateChange: (date: string) => void;
  onBulkGenerate: () => void;
  onOpenPaymentModal: (memberId: string, remainingMinor: number) => void;
};

const localCalendarDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
};

const money = (minor: number, currency: string) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format((Number.isFinite(minor) ? minor : 0) / 100);

const statusStyles: Record<ContributionPaymentStatus, string> = {
  PAID: "border-success/20 bg-success-soft text-success-text",
  PARTIAL: "border-warning/30 bg-warning-soft text-warning-text",
  UNPAID: "border-danger/25 bg-danger-soft text-danger-text",
  OVERPAID: "border-danger/25 bg-danger-soft text-danger-text",
};

export default function ContributionsLedger({
  workspace,
  fiscalYear,
  currentWeekLabel,
  weekStart,
  paymentDate,
  allowPartialPayments,
  perHeadMinor,
  members,
  loading,
  loadFailed,
  busy,
  onWeekChange,
  onPaymentDateChange,
  onBulkGenerate,
  onOpenPaymentModal,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");

  const filteredMembers = useMemo(
    () =>
      members.filter((member) => {
        return statusFilter === "ALL" || statusFor(member) === statusFilter;
      }),
    [members, statusFilter],
  );

  const counts = useMemo(
    () =>
      members.reduce(
        (result, member) => {
          result[statusFor(member)] += 1;
          return result;
        },
        { PAID: 0, PARTIAL: 0, UNPAID: 0, OVERPAID: 0 },
      ),
    [members],
  );

  const totalDue = members.reduce(
    (total, member) => total + member.dueMinor,
    0,
  );
  const totalPaid = members.reduce(
    (total, member) => total + member.paidMinor,
    0,
  );
  const totalRemaining = members.reduce(
    (total, member) => total + member.remainingMinor,
    0,
  );
  const totalOverpaid = members.reduce(
    (total, member) => total + getContributionOverpaidMinor(member),
    0,
  );
  const schedule = resolveCollectionSchedule(fiscalYear ?? {});
  const currentCollectionDate = fiscalYear ? selectCollectionDate(fiscalYear, schedule, localCalendarDate()) : undefined;
  const datesWithinYear = Boolean(fiscalYear && weekStart && isCollectionDate(schedule, weekStart) && weekStart >= fiscalYear.startsOn && weekStart <= fiscalYear.endsOn &&
    paymentDate >= fiscalYear.startsOn && paymentDate <= fiscalYear.endsOn && paymentDate <= localCalendarDate());
  const canRecord = fiscalYear?.status === "active" && datesWithinYear;

  return (
    <div className="space-y-5 animate-content-enter">
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-primary-soft text-text-primary p-4 shadow-sm sm:flex-row sm:items-center sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-primary">
            <CalendarDays size={19} />
          </span>
          <div className="min-w-0">
            <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Current Contribution Rules
            </span>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-2">
              <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold leading-6 text-text-primary sm:text-base">
                {loading ? "—" : money(perHeadMinor, workspace.currency)} / head
                <span className="text-text-muted">•</span>
                {collectionScheduleLabel(schedule)}
                <span className="text-text-muted">•</span>
                {allowPartialPayments ? "Partial payments allowed" : "Full remaining balance required"}
              </p>
              {fiscalYear && (
                <span className="inline-flex min-h-7 items-center rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-semibold leading-none text-primary">
                  {fiscalYear.name} · {fiscalYear.status}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-5 text-text-muted">
              {currentWeekLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onBulkGenerate}
          disabled={busy || !canRecord || !members.length}
          className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          <Sparkles size={16} />
          Add Remaining Contributions
        </button>
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="sfm-contribution-filters flex flex-wrap items-center gap-2">
          {(
            ["ALL", "PAID", "PARTIAL", "UNPAID", "OVERPAID"] as StatusFilter[]
          ).map((status) => {
            const count = status === "ALL" ? members.length : counts[status];
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                aria-pressed={statusFilter === status}
                className={
                  "min-h-11 rounded-lg px-3 py-2 text-xs font-semibold transition sm:min-h-0 sm:py-1.5 " +
                  (statusFilter === status
                    ? "border border-primary/20 bg-primary-soft text-primary"
                    : "rounded-lg bg-background text-text-muted hover:bg-border")
                }
              >
                {status} <span className="ml-1 opacity-70">{loading ? "—" : count}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        <div className="flex min-w-0 flex-col gap-3.5 border-b border-border px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h3 className="font-bold text-text-primary">
              Contribution Records
            </h3>
            <p className="mt-1 text-xs leading-5 text-text-muted">
              Track each member&apos;s amount due per collection, payments received,
              remaining balance, and total contributions for the year.
            </p>
          </div>
          <div className="grid w-full min-w-0 grid-cols-2 gap-2.5 sm:gap-3 lg:w-auto lg:shrink-0">
            <label className="min-w-0 text-xs font-semibold text-text-muted">
              <span className="block truncate">Collection Date</span>
              <TailwindDatePicker
                ledgerLayout
                value={weekStart}
                onChange={onWeekChange}
                className="z-50 mt-1.5 w-full min-w-0"
                min={fiscalYear?.startsOn}
                max={fiscalYear?.endsOn}
                disabled={!fiscalYear}
                isDateAllowed={date => isCollectionDate(schedule, date)}
                currentCollectionDate={currentCollectionDate ?? ""}
              />
            </label>
            <label className="min-w-0 text-xs font-semibold text-text-muted">
              <span className="block truncate">Payment Date</span>
              <TailwindDatePicker
                ledgerLayout
                value={paymentDate}
                onChange={onPaymentDateChange}
                className="mt-1.5 w-full min-w-0"
                min={fiscalYear?.startsOn}
                max={fiscalYear && fiscalYear.endsOn < localCalendarDate() ? fiscalYear.endsOn : localCalendarDate()}
              />
            </label>
          </div>
        </div>

        {fiscalYear && !datesWithinYear && (
          <p className="px-5 py-3 text-xs text-warning-text">
            Historical records remain visible. New payments require a scheduled collection date and a payment date
            within {fiscalYear.startsOn} to {fiscalYear.endsOn}; the payment date cannot be in the future.
          </p>
        )}
        <DataTable
          data={filteredMembers}
          getSearchValues={(member) => [
            member.name,
            member.tierLabel,
            String(member.allocatedHeads),
            money(member.dueMinor, workspace.currency),
            money(member.paidMinor, workspace.currency),
            money(member.remainingMinor, workspace.currency),
            money(member.fiscalYearPaidMinor, workspace.currency),
            statusFor(member),
            statusFor(member) === "PAID" ? "Settled" : "",
            getContributionOverpaidMinor(member) > 0
              ? money(getContributionOverpaidMinor(member), workspace.currency) : "",
          ]}
          getRowKey={(member) => member.id}
          loading={loading}
          loadingMessage="Loading contribution records..."
          loadingContent={
            !weekStart ? (
              <p>Select a collection week to view records.</p>
            ) : loadFailed ? (
              <p>Records unavailable.</p>
            ) : undefined
          }
          emptyMessage={
            members.length
              ? "No members match the selected status"
              : fiscalYear
                ? "No members are assigned to this fiscal year yet."
                : "No fiscal year selected"
          }
          emptyContent={
            members.length ? undefined : (
              <div className="mx-auto flex max-w-sm flex-col items-center gap-2 px-4 py-8 text-center">
                <p className="text-sm font-semibold text-text-primary">
                  {fiscalYear
                    ? "No collection records yet"
                    : "Set up a fiscal year first"}
                </p>
                <p className="text-xs leading-5 text-text-muted">
                  {fiscalYear
                    ? "Add members and assign their shares in Members. Then generate collection dues or record the first contribution to begin this fiscal year's collection history."
                    : "Create and activate a fiscal year in Settings, then add members and assign their shares before recording contributions."}
                </p>
              </div>
            )
          }
          tableClassName="w-full min-w-[1060px] table-fixed border-collapse text-left text-sm"
          mobileColumns={[
            "member",
            "tier",
            "heads",
            "due",
            "paid",
            "balance",
            "yearPaid",
            "status",
            "action",
          ]}
          thClassName="border-b border-border bg-background px-4 py-3.5 text-[11px] font-bold uppercase tracking-wider text-text-muted"
          tdClassName="border-b border-border px-4 py-3.5 align-middle"
          columns={[
            {
              key: "member",
              header: "Member",
              minWidth: 160,
              weight: 1.5,
              render: (member) => (
                <span className="wrap-break-word font-semibold text-text-primary">
                  {member.name}
                </span>
              ),
            },
            {
              key: "tier",
              header: "Tier",
              minWidth: 100,
              weight: 0.7,
              headerClassName: "text-center",
              cellClassName: "text-center",
              render: (member) => (
                <span className="inline-flex max-w-full items-center wrap-anywhere rounded-full border border-border bg-background px-2.5 py-1 text-xs font-semibold capitalize text-text-primary">
                  {member.tierLabel}
                </span>
              ),
            },
            {
              key: "heads",
              header: "Heads",
              minWidth: 85,
              weight: 0.6,
              headerClassName: "text-center",
              cellClassName:
                "text-center font-medium text-text-primary tabular-nums",
              render: (member) => member.allocatedHeads,
            },
            {
              key: "due",
              header: "Amount Due",
              minWidth: 120,
              weight: 0.9,
              headerClassName: "text-right",
              cellClassName:
                "text-right font-medium text-text-primary tabular-nums",
              render: (member) => money(member.dueMinor, workspace.currency),
            },
            {
              key: "paid",
              header: "Paid This Week",
              minWidth: 125,
              weight: 0.95,
              headerClassName: "text-right",
              cellClassName:
                "text-right font-semibold text-primary tabular-nums",
              render: (member) => money(member.paidMinor, workspace.currency),
            },
            {
              key: "balance",
              header: "Balance Due",
              minWidth: 135,
              weight: 1.0,
              headerClassName: "text-right",
              cellClassName:
                "break-words text-right font-semibold tabular-nums [overflow-wrap:anywhere]",
              render: (member) => {
                const overpaidMinor = getContributionOverpaidMinor(member);
                return (
                  <span className={statusFor(member) === "PAID" ? "text-primary" : "text-danger-text"}>
                    {overpaidMinor > 0
                      ? "Overpaid " + money(overpaidMinor, workspace.currency)
                      : money(member.remainingMinor, workspace.currency)}
                  </span>
                );
              },
            },
            {
              key: "yearPaid",
              header: "Total Paid This Year",
              minWidth: 145,
              weight: 1.05,
              headerClassName: "text-right",
              cellClassName:
                "text-right font-medium text-text-muted tabular-nums",
              render: (member) =>
                money(member.fiscalYearPaidMinor, workspace.currency),
            },
            {
              key: "status",
              header: "Status",
              minWidth: 105,
              weight: 0.75,
              headerClassName: "text-center",
              cellClassName: "text-center",
              render: (member) => {
                const status = statusFor(member);
                return (
                  <span
                    className={
                      "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold " +
                      statusStyles[status]
                    }
                  >
                    {status === "PAID"
                      ? "Paid"
                      : status === "PARTIAL"
                        ? "Partial"
                        : status === "OVERPAID"
                          ? "Overpaid"
                          : "Unpaid"}
                  </span>
                );
              },
            },
            {
              key: "action",
              header: "Action",
              minWidth: 145,
              weight: 1.0,
              headerClassName: "text-right",
              cellClassName: "text-right",
              render: (member) => (
                <button
                  type="button"
                  disabled={member.remainingMinor <= 0 || !canRecord || busy}
                  onClick={() =>
                    onOpenPaymentModal(member.id, member.remainingMinor)
                  }
                  className="min-h-11 whitespace-nowrap rounded-lg border border-transparent bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:border-border disabled:bg-surface-hover disabled:text-text-muted max-lg:disabled:text-text-muted! disabled:!opacity-100"
                >
                  {statusFor(member) === "OVERPAID"
                    ? "Overpaid"
                    : statusFor(member) === "PAID"
                      ? "Settled"
                      : "Record Payment"}
                </button>
              ),
            },
          ]}
          footerContent={
            !loading && <div className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-text-muted">
                Showing {filteredMembers.length} of {members.length} assigned
                member(s)
              </p>
              <div className="flex flex-wrap gap-4 text-xs font-semibold tabular-nums">
                <span className="text-text-muted">
                  Due: {money(totalDue, workspace.currency)}
                </span>
                <span className="text-primary">
                  Paid: {money(totalPaid, workspace.currency)}
                </span>
                <span
                  className={
                    totalRemaining === 0 ? "text-primary" : "text-danger-text"
                  }
                >
                  Balance Due:{" "}
                  {money(totalRemaining, workspace.currency)}
                </span>
                {totalOverpaid > 0 && (
                  <span className="text-danger-text">
                    Overpaid: {money(totalOverpaid, workspace.currency)}
                  </span>
                )}
              </div>
            </div>
          }
        />
      </section>
    </div>
  );
}
