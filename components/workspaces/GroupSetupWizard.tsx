"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  LoaderCircle,
  X,
} from "lucide-react";
import TailwindDatePicker from "@/components/ui/TailwindDatePicker";
import TailwindDropdown from "@/components/ui/TailwindDropdown";
import NumberInput from "@/components/ui/NumberInput";
import {
  createDefaultGroupConfiguration,
  validateGroupConfiguration,
  type GroupConfiguration,
  type GroupTierPolicy,
} from "@/lib/db/group-configuration";

const inputClass = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10";
const buttonPrimary = "inline-flex min-h-[56px] shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 hover:shadow disabled:cursor-not-allowed disabled:opacity-50";
const buttonSecondary = "inline-flex min-h-[56px] shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const terms = [1, 2, 3, 4, 5, 6, 9, 12, 18, 24];
const steps = ["Group info", "Contributions", "Loan rules", "Tiers", "Review", "Activate"];

type Props = {
  busy: boolean;
  onClose: () => void;
  onCreate: (
    name: string,
    description: string,
    configuration: GroupConfiguration,
  ) => Promise<void>;
};

function pesoInput(valueMinor: number | null): string {
  return valueMinor === null ? "" : (valueMinor / 100).toFixed(2);
}

function parseIntOrFallback(value: string, fallback = 0): number {
  if (!value.trim()) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function parseFloatOrFallback(value: string, fallback = 0): number {
  if (!value.trim()) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parsePeso(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : null;
}
function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block text-sm font-semibold text-slate-700">{label}{children}{hint && <span className="mt-1 block text-xs font-normal text-slate-400">{hint}</span>}</label>;
}

function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max,
  step = "1",
  hint,
  suffix,
}: {
  label: string;
  value: number | string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  step?: string;
  hint?: string;
  suffix?: string;
}) {
  return <Field label={label} hint={hint}><div className="relative"><NumberInput className={inputClass + (suffix ? " pr-12" : "")} min={min} max={max} step={step} value={value} onChange={onChange} />{suffix && <span className="pointer-events-none absolute right-3 top-3 text-xs text-slate-400">{suffix}</span>}</div></Field>;
}

function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3">
      <input
        className="mt-1 size-4 accent-emerald-700"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="block text-sm font-medium text-slate-800">
          {label}
        </span>
        {hint && (
          <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
        )}
      </span>
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<[string, string]>;
  hint?: string;
}) {
  return <Field label={label} hint={hint}><TailwindDropdown ariaLabel={label} value={value} onChange={onChange} options={options.map(([v, name]) => ({ value: v, label: name }))} className="mt-1.5 w-full"/></Field>;
}

function TierEditor({
  tierKey,
  tier,
  defaultMaxHeads,
  onChange,
}: {
  tierKey: "bronze" | "silver" | "gold";
  tier: GroupTierPolicy;
  defaultMaxHeads: number;
  onChange: (value: GroupTierPolicy) => void;
}) {
  return (
    <section className="rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold capitalize text-slate-900">
            {tierKey} tier
          </h3>
          <p className="text-xs text-slate-500">
            Set the rules for members at this level.
          </p>
        </div>
        <Toggle
          label="Enabled"
          checked={tier.enabled}
          onChange={(enabled) => onChange({ ...tier, enabled })}
        />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Member level name">
          <input
            className={inputClass}
            maxLength={30}
            value={tier.displayName}
            onChange={(e) => onChange({ ...tier, displayName: e.target.value })}
          />
        </Field>
        <NumberField
          label="Maximum heads per member"
          value={tier.maxHeadsPerMember ?? defaultMaxHeads}
          min={1}
          onChange={(v) =>
            onChange({
              ...tier,
              maxHeadsPerMember: v.trim()
                ? Math.max(1, parseIntOrFallback(v, 1))
                : null,
            })
          }
          hint="Starts with the group limit. Change it if this level needs a different limit."
        />
        <SelectField
          label="How is the loan limit set?"
          value={tier.loanLimitMode}
          onChange={(v) =>
            onChange({
              ...tier,
              loanLimitMode: v as GroupTierPolicy["loanLimitMode"],
            })
          }
          options={[
            ["member_contribution", "Based on the member's contributions"],
            ["total_contribution", "Based on total group contributions"],
            ["custom_amount", "Set a custom loan amount"],
          ]}
        />
        <NumberField
          label={
            tier.loanLimitMode === "custom_amount"
              ? "Maximum loan amount for this level"
              : "Maximum loan amount (optional)"
          }
          value={pesoInput(tier.maximumLoanMinor)}
          min={0.01}
          step="0.01"
          onChange={(v) =>
            onChange({ ...tier, maximumLoanMinor: parsePeso(v) })
          }
          hint={
            tier.loanLimitMode === "custom_amount"
              ? "Members at this level may borrow up to this amount."
              : "Set an extra limit for this level, or leave blank."
          }
        />
      </div>
      <div className="mt-3">
        <Toggle
          label="Members in this tier may apply for loans"
          checked={tier.loanEligible}
          onChange={(loanEligible) => onChange({ ...tier, loanEligible })}
        />
      </div>
    </section>
  );
}

export default function GroupSetupWizard({ busy, onClose, onCreate }: Props) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [configuration, setConfiguration] = useState<GroupConfiguration>(() =>
    createDefaultGroupConfiguration(),
  );
  const [error, setError] = useState("");
  const [description, setDescription] = useState("");
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [step]);

  const update = <K extends keyof GroupConfiguration>(
    key: K,
    value: GroupConfiguration[K],
  ) => {
    setConfiguration((current) => ({ ...current, [key]: value }));
  };

  const info = configuration.information;
  const contribution = configuration.contributions;
  const loan = configuration.loans;
  const eligibility = configuration.eligibility;
  const selectedTerms = useMemo(
    () => new Set(loan.repaymentTermsMonths),
    [loan.repaymentTermsMonths],
  );

  const goNext = () => {
    setError("");
    try {
      if (step === 0) {
        if (!name.trim()) throw new Error("Enter a Sinking Fund Group Name.");
        if (
          info.maxMembers < 1 ||
          info.totalAvailableHeads < 1 ||
          info.defaultHeadsPerMember < 1
        ) {
          throw new Error(
            "Member capacity and head allocations must be at least 1.",
          );
        }
        if (info.defaultHeadsPerMember > info.totalAvailableHeads) {
          throw new Error(
            "Default heads per member cannot exceed the total available heads.",
          );
        }
        if (info.maximumHeadsPerMember !== null && info.maximumHeadsPerMember < 1) {
          throw new Error("Maximum heads per member must be at least 1.");
        }
      }
      if (
        step === 1 &&
        (contribution.amountPerHeadMinor < 1 || !contribution.effectiveFrom)
      ) {
        throw new Error(
          "Enter a valid contribution amount and effective date.",
        );
      }
      if (step === 2) {
        if (loan.minimumLoanMinor < 1) {
          throw new Error("The smallest loan amount must be greater than zero.");
        }
        if (
          loan.maximumLoanMinor !== null &&
          loan.maximumLoanMinor < loan.minimumLoanMinor
        ) {
          throw new Error(
            "Maximum loan amount cannot be less than the minimum loan amount.",
          );
        }
        if (!loan.repaymentTermsMonths.length) {
          throw new Error("Select at least one repayment term.");
        }
      }
      setStep((current) => Math.min(current + 1, steps.length - 1));
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Please review this step.";
      setError(message);
    }
  };

  const submit = async () => {
    setError("");
    try {
      const defaultTierHeads =
        configuration.information.maximumHeadsPerMember ??
        configuration.information.defaultHeadsPerMember;
      const tiers = {
        bronze: {
          ...configuration.tiers.bronze,
          maxHeadsPerMember:
            configuration.tiers.bronze.maxHeadsPerMember ?? defaultTierHeads,
        },
        silver: {
          ...configuration.tiers.silver,
          maxHeadsPerMember:
            configuration.tiers.silver.maxHeadsPerMember ?? defaultTierHeads,
        },
        gold: {
          ...configuration.tiers.gold,
          maxHeadsPerMember:
            configuration.tiers.gold.maxHeadsPerMember ?? defaultTierHeads,
        },
      };
      const validated = validateGroupConfiguration({
        ...configuration,
        tiers,
      });
      await onCreate(name.trim(), description.trim(), validated);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Unable to create the group.";
      setError(message);
    }
  };

  return (
    <section className="relative flex h-[min(860px,calc(100dvh-1.5rem))] max-h-[calc(100dvh-1.5rem)] min-h-0 w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
      <div className="relative shrink-0 bg-linear-to-br from-emerald-950 to-emerald-800 px-6 py-6 text-white sm:px-9 sm:py-7">
        <button
          type="button"
          aria-label="Close group setup"
          onClick={onClose}
          disabled={busy}
          className="absolute right-4 top-4 rounded-lg p-2 text-emerald-100 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
        >
          <X size={18} />
        </button>
        <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-200">
          New sinking fund group
        </p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
          Set up your group
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/90">
          Add your group details and choose how contributions and loans will work. You can review everything before saving.
        </p>
        <div
          className="mt-6 grid grid-cols-6 gap-2"
          aria-label="Setup progress"
        >
          {steps.map((label, index) => (
            <button
              key={label}
              type="button"
              disabled={busy}
              onClick={() => { setError(""); setStep(index); }}
              aria-current={index === step ? "step" : undefined}
              className="min-w-0 text-left disabled:cursor-not-allowed"
            >
              <div className={"h-1.5 rounded-full transition " + (index <= step ? "bg-white" : "bg-white/25")} />
              <p className={"mt-2 hidden truncate text-[11px] sm:block " + (index === step ? "font-semibold text-white" : index < step ? "text-emerald-100" : "text-emerald-100/70")}>
                {index + 1}. {label}
              </p>
              <p className={"mt-2 text-[10px] sm:hidden " + (index === step ? "font-semibold text-white" : "text-emerald-100/70")}>
                {index + 1}
              </p>
            </button>
          ))}
        </div>
      </div>

      <form
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
        aria-busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          if (step < steps.length - 1) goNext();
          else void submit();
        }}
      >
        <div
          ref={contentRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-8 sm:py-7"
        >
          <div key={step} className="animate-content-enter">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  Step {step + 1} of {steps.length}
                </p>
                <h3 className="mt-1 text-xl font-bold text-slate-900">
                  {steps[step]}
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Currency: <strong>PHP (₱)</strong>
              </p>
            </div>

            {step === 0 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Sinking Fund Group Name">
                    <input
                      className={inputClass}
                      autoFocus
                      required
                      maxLength={80}
                      placeholder="e.g. Community Sinking Fund"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </Field>
                  <Field label="Group description (optional)">
                    <input
                      className={inputClass}
                      maxLength={160}
                      placeholder="Short note to identify this group"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </Field>
                  <NumberField
                    label="Maximum members"
                    value={info.maxMembers}
                    min={1}
                    onChange={(v) =>
                      update("information", {
                        ...info,
                        maxMembers: parseIntOrFallback(v, 1),
                      })
                    }
                    hint="The most people who can join this group."
                  />
                  <NumberField
                    label="Total available heads"
                    value={info.totalAvailableHeads}
                    min={1}
                    onChange={(v) =>
                      update("information", {
                        ...info,
                        totalAvailableHeads: parseIntOrFallback(v, 1),
                      })
                    }
                    hint="The total number of heads available to share among members."
                  />
                  <NumberField
                    label={
                      info.headAllocationPolicy === "fixed"
                        ? "Heads per member"
                        : "Default heads per member"
                    }
                    value={info.defaultHeadsPerMember}
                    min={1}
                    onChange={(v) => {
                      const nextDefault = parseIntOrFallback(v, 1);
                      update("information", {
                        ...info,
                        defaultHeadsPerMember: nextDefault,
                        minimumHeadsPerMember: 1,
                        ...(info.headAllocationPolicy === "fixed"
                          ? { maximumHeadsPerMember: nextDefault }
                          : {}),
                      });
                    }}
                  />
                  {info.headAllocationPolicy !== "fixed" && (
                    <NumberField
                      label="Maximum heads per member"
                      value={info.maximumHeadsPerMember ?? ""}
                      min={1}
                      onChange={(v) =>
                        update("information", {
                          ...info,
                          maximumHeadsPerMember: v.trim()
                            ? Math.max(1, parseIntOrFallback(v, 1))
                            : null,
                        })
                      }
                      hint="Leave blank if there is no separate limit."
                    />
                  )}
                  <SelectField
                    label="How are heads assigned?"
                    value={info.headAllocationPolicy}
                    onChange={(v) => {
                      const nextPolicy = v as typeof info.headAllocationPolicy;
                      update("information", {
                        ...info,
                        headAllocationPolicy: nextPolicy,
                        ...(nextPolicy === "fixed"
                          ? {
                              minimumHeadsPerMember: info.defaultHeadsPerMember,
                              maximumHeadsPerMember: info.defaultHeadsPerMember,
                            }
                          : {
                              minimumHeadsPerMember: 1,
                              maximumHeadsPerMember: null,
                            }),
                      });
                    }}
                    hint="Choose whether you set each member’s heads separately or give everyone the same number."
                    options={[
                      ["flexible", "Set heads for each member"],
                      ["fixed", "Give everyone the same number"],
                    ]}
                  />
                </div>
                <p className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                  Member capacity and head capacity are separate limits. For
                  example, 30 members may share a pool of 50 heads.
                </p>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <NumberField
                    label="Contribution for each head"
                    value={pesoInput(contribution.amountPerHeadMinor)}
                    min={0.01}
                    step="0.01"
                    suffix="PHP"
                    onChange={(v) =>
                      update("contributions", {
                        ...contribution,
                        amountPerHeadMinor: parsePeso(v) ?? 0,
                      })
                    }
                  />
                  <SelectField
                    label="Collection frequency"
                    value={contribution.frequency}
                    onChange={(v) => {
                      const nextFreq = v as typeof contribution.frequency;
                      update("contributions", {
                        ...contribution,
                        frequency: nextFreq,
                        collectionDay: nextFreq === "monthly" ? 1 : 0,
                      });
                    }}
                    options={[
                      ["weekly", "Weekly"],
                      ["biweekly", "Every two weeks"],
                      ["monthly", "Monthly"],
                    ]}
                  />
                  <SelectField
                    label={
                      contribution.frequency === "monthly"
                        ? "Collection day of month"
                        : "Collection day"
                    }
                    value={String(contribution.collectionDay)}
                    onChange={(v) =>
                      update("contributions", {
                        ...contribution,
                        collectionDay: Number(v),
                      })
                    }
                    options={
                      contribution.frequency === "monthly"
                        ? Array.from(
                            { length: 31 },
                            (_, i): [string, string] => [
                              String(i + 1),
                              String(i + 1),
                            ],
                          )
                        : ([
                            ["0", "Sunday"],
                            ["1", "Monday"],
                            ["2", "Tuesday"],
                            ["3", "Wednesday"],
                            ["4", "Thursday"],
                            ["5", "Friday"],
                            ["6", "Saturday"],
                          ] as Array<[string, string]>)
                    }
                  />
                  <Field label="Policy effective date">
                    <TailwindDatePicker
                      value={contribution.effectiveFrom}
                      onChange={(value) =>
                        update("contributions", {
                          ...contribution,
                          effectiveFrom: value,
                        })
                      }
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Toggle
                    label="Allow partial contributions"
                    checked={contribution.allowPartialPayments}
                    onChange={(v) =>
                      update("contributions", {
                        ...contribution,
                        allowPartialPayments: v,
                      })
                    }
                    hint="Members may pay less than the full amount due."
                  />
                  <Toggle
                    label="Allow multiple heads per member"
                    checked={contribution.allowMultipleHeads}
                    onChange={(v) =>
                      update("contributions", {
                        ...contribution,
                        allowMultipleHeads: v,
                      })
                    }
                    hint="Contribution due is based on the member's allocated heads."
                  />
                </div>
                <p className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                  This schedule applies to future contributions. Payments already recorded will stay as they are.
                </p>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <NumberField
                    label="Interest charged each month"
                    value={loan.monthlyInterestRatePercent}
                    min={0}
                    max={100}
                    step="0.1"
                    suffix="%"
                    onChange={(v) =>
                      update("loans", {
                        ...loan,
                        monthlyInterestRatePercent: parseFloatOrFallback(v, 0),
                      })
                    }
                  />
                  <SelectField
                    label="How interest is calculated"
                    value={loan.calculationMethod}
                    onChange={(v) =>
                      update("loans", {
                        ...loan,
                        calculationMethod: v as typeof loan.calculationMethod,
                      })
                    }
                    options={[
                      ["flat", "Same interest amount each month"],
                      ["declining_balance", "Interest decreases as the balance is paid"],
                    ]}
                  />
                  <NumberField
                    label="Smallest loan amount"
                    value={pesoInput(loan.minimumLoanMinor)}
                    min={0.01}
                    step="0.01"
                    suffix="PHP"
                    onChange={(v) =>
                      update("loans", {
                        ...loan,
                        minimumLoanMinor: parsePeso(v) ?? 0,
                      })
                    }
                  />
                  <NumberField
                    label="Largest loan amount"
                    value={pesoInput(loan.maximumLoanMinor)}
                    min={0.01}
                    step="0.01"
                    suffix="PHP"
                    onChange={(v) =>
                      update("loans", {
                        ...loan,
                        maximumLoanMinor: parsePeso(v),
                      })
                    }
                    hint="Leave blank if there is no limit for the whole group."
                  />
                  <SelectField
                    label="Repayment frequency"
                    value={loan.repaymentFrequency}
                    onChange={(v) =>
                      update("loans", {
                        ...loan,
                        repaymentFrequency: v as typeof loan.repaymentFrequency,
                      })
                    }
                    options={[
                      ["weekly", "Weekly"],
                      ["biweekly", "Every two weeks"],
                      ["monthly", "Monthly"],
                    ]}
                  />
                  <NumberField
                    label="Extra charge for late payment"
                    value={loan.latePenaltyPercent}
                    min={0}
                    max={100}
                    step="0.1"
                    suffix="%"
                    onChange={(v) =>
                      update("loans", {
                        ...loan,
                        latePenaltyPercent: parseFloatOrFallback(v, 0),
                      })
                    }
                    hint="Enter 0 if there is no extra charge for late payments."
                  />
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold text-slate-800">
                    Choose repayment lengths
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {terms.map((term) => (
                      <label
                        key={term}
                        className={
                          "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm " +
                          (selectedTerms.has(term)
                            ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                            : "border-slate-200 text-slate-600")
                        }
                      >
                        <input
                          type="checkbox"
                          className="accent-emerald-700"
                          checked={selectedTerms.has(term)}
                          onChange={(e) =>
                            update("loans", {
                              ...loan,
                              repaymentTermsMonths: e.target.checked
                                ? [...loan.repaymentTermsMonths, term].sort(
                                    (a, b) => a - b,
                                  )
                                : loan.repaymentTermsMonths.filter(
                                    (x) => x !== term,
                                  ),
                            })
                          }
                        />
                        {term} {term === 1 ? "month" : "months"}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Toggle
                    label="Allow early repayment"
                    checked={loan.allowEarlyRepayment}
                    onChange={(v) =>
                      update("loans", { ...loan, allowEarlyRepayment: v })
                    }
                  />
                  <Toggle
                    label="Require loan approval"
                    checked={loan.approvalRequired}
                    onChange={(v) =>
                      update("loans", { ...loan, approvalRequired: v })
                    }
                  />
                </div>
                <p className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                  Changes to these rules apply to new loans only. Existing loans keep their original terms.
                </p>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <NumberField
                    label="How long must someone be a member before applying for a loan?"
                    value={eligibility.minimumMembershipDays}
                    min={0}
                    hint="Enter the number of days. Use 0 if new members can apply right away."
                    onChange={(v) =>
                      update("eligibility", {
                        ...eligibility,
                        minimumMembershipDays: parseIntOrFallback(v, 0),
                      })
                    }
                    suffix="days"
                  />
                  <NumberField
                    label="How many contributions must a member have paid before applying?"
                    value={eligibility.minimumPaidPeriods}
                    min={0}
                    onChange={(v) =>
                      update("eligibility", {
                        ...eligibility,
                        minimumPaidPeriods: parseIntOrFallback(v, 0),
                      })
                    }
                    hint="Count each scheduled payment the member has paid. Use 0 for no minimum."
                  />
                </div>
                <Toggle
                  label="Only allow members with no overdue contributions to apply for a loan"
                  hint="When turned on, members must pay missed contributions before applying."
                  checked={eligibility.requireCurrentContributions}
                  onChange={(v) =>
                    update("eligibility", {
                      ...eligibility,
                      requireCurrentContributions: v,
                    })
                  }
                />
                <div className="space-y-3">
                  <div>
                    <h4 className="font-semibold text-slate-900">
                      Member levels
                    </h4>
                    <p className="text-xs text-slate-500">
                      Choose which member levels can apply for loans and set a loan limit for each level.
                    </p>
                  </div>
                  {(["bronze", "silver", "gold"] as const).map((key) => (
                    <TierEditor
                      key={key}
                      tierKey={key}
                      tier={configuration.tiers[key]}
                      defaultMaxHeads={
                        info.maximumHeadsPerMember ?? info.defaultHeadsPerMember
                      }
                      onChange={(value) =>
                        update("tiers", {
                          ...configuration.tiers,
                          [key]: value,
                        })
                      }
                    />
                  ))}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-5">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h4 className="font-semibold text-slate-900">
                    Group information
                  </h4>
                  <p className="mt-2 text-sm text-slate-700">
                    {name || "Untitled group"}
                  </p>
                  {description && (
                    <p className="text-xs text-slate-500">{description}</p>
                  )}
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <Summary
                      label="Member capacity"
                      value={String(info.maxMembers)}
                    />
                    <Summary
                      label="Available heads"
                      value={String(info.totalAvailableHeads)}
                    />
                    <Summary
                      label="Default heads"
                      value={String(info.defaultHeadsPerMember)}
                    />
                    <Summary label="Currency" value="PHP (₱)" />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-4">
                    <h4 className="font-semibold">Contributions</h4>
                    <p className="mt-2 text-sm text-slate-700">
                      ₱{pesoInput(contribution.amountPerHeadMinor)} per head ·{" "}
                      {contribution.frequency}
                    </p>
                    <p className="text-xs text-slate-500">
                      Effective {contribution.effectiveFrom} ·{" "}
                      {contribution.allowPartialPayments
                        ? "Partial payments allowed"
                        : "Full payments only"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-4">
                    <h4 className="font-semibold">Loans</h4>
                    <p className="mt-2 text-sm text-slate-700">
                      {loan.monthlyInterestRatePercent}% monthly ·{" "}
                      {loan.calculationMethod === "flat"
                        ? "Flat/simple"
                        : "Declining balance"}
                    </p>
                    <p className="text-xs text-slate-500">
                      ₱{pesoInput(loan.minimumLoanMinor)} minimum ·{" "}
                      {loan.repaymentTermsMonths.length} available terms
                    </p>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <h4 className="font-semibold">Member levels and loan access</h4>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {(["bronze", "silver", "gold"] as const).map((key) => (
                      <div key={key} className="rounded-lg bg-slate-50 p-3">
                        <p className="text-sm font-semibold">
                          {configuration.tiers[key].displayName}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {configuration.tiers[key].enabled
                            ? "Enabled"
                            : "Disabled"}{" "}
                          ·{" "}
                          {configuration.tiers[key].loanEligible
                            ? "Loan eligible"
                            : "Not loan eligible"}
                        </p>
                        <p className="text-xs text-slate-500">
                          {configuration.tiers[key].loanLimitMode ===
                          "member_contribution"
                            ? "Member contributions"
                            : configuration.tiers[key].loanLimitMode ===
                                "total_contribution"
                              ? "Group contributions"
                              : "Custom loan amount"}
                        </p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-slate-500">
                    Waiting period: {eligibility.minimumMembershipDays} days
                    · Paid periods: {eligibility.minimumPaidPeriods} · Max
                    outstanding loans:{" "}
                    {eligibility.maximumOutstandingLoansPerMember}
                  </p>
                </div>
                <p className="rounded-lg bg-emerald-50 p-3 text-xs leading-5 text-emerald-900">
                  Creating this group saves its initial configuration together
                  with the group record. No members or fiscal years are created
                  automatically.
                </p>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-700" />
                    <div>
                      <h4 className="font-semibold text-emerald-950">Ready to create your sinking fund group</h4>
                      <p className="mt-1 text-sm leading-6 text-emerald-900/80">
                        Your group details, contribution policy, loan rules, eligibility requirements, and tier settings will be saved together in this browser&apos;s IndexedDB.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <h4 className="font-semibold text-slate-900">Before you continue</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">
                    <li>Review the configuration summary in the previous step.</li>
                    <li>Create and activate the first fiscal year from the Fiscal Year settings after the group is created.</li>
                    <li>Register the custodian or founding member under the active fiscal year.</li>
                  </ul>
                </div>
                <p className="text-xs leading-5 text-slate-500">
                  Group creation does not automatically create a fiscal year or member. This keeps the existing fiscal-year activation and member-assignment workflow intact.
                </p>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
              >
                {error}
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white px-5 py-4 sm:px-8">
          <button
            type="button"
            className={buttonSecondary}
            disabled={busy}
            onClick={() => {
              setError("");
              if (step === 0) onClose();
              else setStep((v) => Math.max(0, v - 1));
            }}
          >
            <ArrowLeft size={16} />
            {step === 0 ? "Cancel" : "Back"}
          </button>
          <div className="flex items-center gap-2">
            <span className="mr-2 text-xs text-slate-400">
              Step {step + 1} / {steps.length}
            </span>
            {step < steps.length - 1 ? (
              <button type="submit" className={buttonPrimary} disabled={busy}>
                Continue
                <ArrowRight size={16} />
              </button>
            ) : (
              <button type="submit" className={buttonPrimary} disabled={busy}>
                {busy ? (
                  <>
                    <LoaderCircle size={16} className="animate-spin" />
                    Creating group…
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} />
                    Create & activate group
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </form>
    </section>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <p className="mt-1 font-semibold text-slate-900">{value}</p>
    </div>
  );
}
