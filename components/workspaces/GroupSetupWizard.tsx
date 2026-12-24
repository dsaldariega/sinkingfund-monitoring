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
import { collectionScheduleLabel } from "@/lib/db/collection-schedule";
import {
  createDefaultGroupConfiguration,
  resolveGroupCollectionSchedule,
  validateGroupConfiguration,
  type GroupConfiguration,
  type GroupTierPolicy,
} from "@/lib/db/group-configuration";

const inputClass =
  "mt-1 min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-text-primary outline-none transition placeholder:text-text-muted focus:border-primary focus:ring-2 focus:ring-primary/10";
const buttonPrimary =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50";
const buttonSecondary =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:border-border hover:bg-background disabled:cursor-not-allowed disabled:opacity-50";
const frequencyLabels = {
  daily: "Daily",
  kinsenas: "Kinsenas",
  weekly: "Weekly",
  biweekly: "Every two weeks",
  monthly: "Monthly",
};
const terms = [1, 2, 3, 4, 5, 6, 9];
const steps = [
  "Group Details",
  "Contribution Rules",
  "Loan Rules",
  "Member Tiers",
  "Review & Create",
];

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
  return valueMinor === null || !Number.isFinite(valueMinor)
    ? ""
    : (valueMinor / 100).toFixed(2);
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
function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block text-sm font-semibold text-text-primary">
      {label}
      {children}
      {hint && (
        <span className="mt-1 block text-xs font-normal text-text-muted">
          {hint}
        </span>
      )}
    </label>
  );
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
  return (
    <Field label={label} hint={hint}>
      <div className="relative">
        <NumberInput
          className={inputClass + (suffix ? " pr-12" : "")}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={onChange}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-3 top-3 text-xs text-text-muted">
            {suffix}
          </span>
        )}
      </div>
    </Field>
  );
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
    <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border p-2.5">
      <input
        className="mt-1 size-4 accent-emerald-700"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="block text-sm font-medium text-text-primary">
          {label}
        </span>
        {hint && (
          <span className="mt-0.5 block text-xs text-text-muted">{hint}</span>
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
  return (
    <Field label={label} hint={hint}>
      <TailwindDropdown
        ariaLabel={label}
        value={value}
        onChange={onChange}
        options={options.map(([v, name]) => ({ value: v, label: name }))}
        className="mt-1.5 w-full"
      />
    </Field>
  );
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
    <section className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold capitalize text-text-primary">
            {tierKey} tier
          </h3>
          <p className="text-xs text-text-muted">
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
        <Field label="Tier Name">
          <input
            className={inputClass}
            maxLength={30}
            value={tier.displayName}
            onChange={(e) => onChange({ ...tier, displayName: e.target.value })}
          />
        </Field>
        <NumberField
          label="Maximum shares per member"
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
          label="How is the loan limit determined?"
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
          label="Members in this tier can apply for loans"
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
  const [errors, setErrors] = useState<string[]>([]);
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

  const validateStep = (): string[] => {
    const issues: string[] = [];
    const whole = (value: number) => Number.isSafeInteger(value);
    if (step === 0) {
      if (!name.trim()) issues.push("Enter a Group Name.");
      if (name.trim().length > 80)
        issues.push("Group name must be 80 characters or fewer.");
      if (!whole(info.maxMembers) || info.maxMembers < 1)
        issues.push(
          "Maximum Number of Members must be a positive whole number.",
        );
      if (!whole(info.totalAvailableHeads) || info.totalAvailableHeads < 1)
        issues.push("Total Available Shares must be a positive whole number.");
      if (!whole(info.defaultHeadsPerMember) || info.defaultHeadsPerMember < 1)
        issues.push(
          "Starting Shares per Member must be a positive whole number.",
        );
      if (info.defaultHeadsPerMember > info.totalAvailableHeads)
        issues.push(
          "Starting Shares per Member cannot exceed the total available shares.",
        );
      if (!whole(info.minimumHeadsPerMember) || info.minimumHeadsPerMember < 1)
        issues.push("Minimum heads per member must be at least 1.");
      if (
        info.maximumHeadsPerMember !== null &&
        (!whole(info.maximumHeadsPerMember) || info.maximumHeadsPerMember < 1)
      )
        issues.push(
          "Maximum shares per member must be a positive whole number.",
        );
      if (
        info.maximumHeadsPerMember !== null &&
        info.defaultHeadsPerMember > info.maximumHeadsPerMember
      )
        issues.push(
          "Starting Shares per Member cannot exceed the maximum heads per member.",
        );
      if (
        info.minimumHeadsPerMember * info.maxMembers >
        info.totalAvailableHeads
      )
        issues.push(
          "Total Available Shares must cover the minimum allocation for every member slot.",
        );
    }
    if (step === 1) {
      if (
        !whole(contribution.amountPerHeadMinor) ||
        contribution.amountPerHeadMinor < 1
      )
        issues.push("Contribution per head must be greater than ₱0.00.");
      if (!contribution.effectiveFrom) {
        issues.push("Choose a policy effective date.");
      } else {
        const date = new Date(contribution.effectiveFrom + "T00:00:00.000Z");
        if (
          Number.isNaN(date.getTime()) ||
          date.toISOString().slice(0, 10) !== contribution.effectiveFrom
        ) {
          issues.push("Enter a valid policy effective date.");
        }
      }
      const maxDay = contribution.frequency === "monthly" ? 31 : 6;
      const minDay = contribution.frequency === "monthly" ? 1 : 0;
      if (
        !whole(contribution.collectionDay) ||
        contribution.collectionDay < minDay ||
        contribution.collectionDay > maxDay
      )
        issues.push(
          "Choose a valid collection day for the selected frequency.",
        );
    }
    if (step === 2) {
      if (
        !Number.isFinite(loan.monthlyInterestRatePercent) ||
        loan.monthlyInterestRatePercent < 0 ||
        loan.monthlyInterestRatePercent > 100
      )
        issues.push("Monthly interest must be between 0% and 100%.");
      if (!whole(loan.minimumLoanMinor) || loan.minimumLoanMinor < 1)
        issues.push("Minimum loan amount must be greater than ₱0.00.");
      if (
        loan.maximumLoanMinor !== null &&
        (!whole(loan.maximumLoanMinor) ||
          loan.maximumLoanMinor < loan.minimumLoanMinor)
      )
        issues.push(
          "Maximum loan amount cannot be below the minimum loan amount.",
        );
      if (!whole(loan.loanIncrementMinor) || loan.loanIncrementMinor < 1)
        issues.push("Loan increment must be greater than zero.");
      if (!loan.repaymentTermsMonths.length)
        issues.push("Select at least one repayment term.");
      if (
        new Set(loan.repaymentTermsMonths).size !==
          loan.repaymentTermsMonths.length ||
        loan.repaymentTermsMonths.some(
          (term) => !whole(term) || term < 1 || term > 9,
        )
      )
        issues.push(
          "Repayment terms must be unique values from 1 to 9 months.",
        );
      if (
        !Number.isFinite(loan.latePenaltyPercent) ||
        loan.latePenaltyPercent < 0 ||
        loan.latePenaltyPercent > 100
      )
        issues.push("Late payment charge must be between 0% and 100%.");
    }
    if (step === 3) {
      if (
        !whole(eligibility.minimumMembershipDays) ||
        eligibility.minimumMembershipDays < 0
      )
        issues.push(
          "Minimum membership days must be zero or a positive whole number.",
        );
      if (
        !whole(eligibility.minimumPaidPeriods) ||
        eligibility.minimumPaidPeriods < 0
      )
        issues.push(
          "Minimum paid contributions must be zero or a positive whole number.",
        );
      if (
        !whole(eligibility.maximumOutstandingLoansPerMember) ||
        eligibility.maximumOutstandingLoansPerMember < 1
      )
        issues.push("Maximum outstanding loans per member must be at least 1.");
      const enabled = (["bronze", "silver", "gold"] as const).some(
        (key) => configuration.tiers[key].enabled,
      );
      if (!enabled) issues.push("Enable at least one membership tier.");
      for (const key of ["bronze", "silver", "gold"] as const) {
        const tier = configuration.tiers[key];
        const tierName = key[0].toUpperCase() + key.slice(1);
        if (!tier.displayName.trim() || tier.displayName.trim().length > 30)
          issues.push(
            `${tierName} tier needs a name between 1 and 30 characters.`,
          );
        if (
          tier.maxHeadsPerMember !== null &&
          (!whole(tier.maxHeadsPerMember) || tier.maxHeadsPerMember < 1)
        )
          issues.push(
            `${tierName} maximum heads must be a positive whole number.`,
          );
        if (
          tier.maxHeadsPerMember !== null &&
          info.maximumHeadsPerMember !== null &&
          tier.maxHeadsPerMember > info.maximumHeadsPerMember
        )
          issues.push(
            `${tierName} maximum heads cannot exceed the group maximum.`,
          );
        if (
          tier.maximumLoanMinor !== null &&
          (!whole(tier.maximumLoanMinor) || tier.maximumLoanMinor < 1)
        )
          issues.push(`${tierName} loan limit must be greater than zero.`);
        if (
          tier.loanLimitMode === "custom_amount" &&
          tier.maximumLoanMinor === null
        )
          issues.push(`${tierName} needs a custom maximum loan amount.`);
      }
    }
    return issues;
  };

  const goNext = () => {
    const issues = validateStep();
    setErrors(issues);
    if (issues.length) return;
    setStep((current) => Math.min(current + 1, steps.length - 1));
  };

  const submit = async () => {
    setErrors([]);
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
        contributions: { ...configuration.contributions, scheduleVersion: 1 },
        tiers,
      });
      await onCreate(name.trim(), description.trim(), validated);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Unable to create the group.";
      setErrors([message]);
    }
  };

  return (
    <section className="relative mx-auto flex h-[min(760px,calc(100dvh-2rem))] max-h-[calc(100dvh-2rem)] min-h-0 w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl">
      <div className="relative shrink-0 bg-primary px-3 py-3 pr-14 text-primary-foreground sm:px-7 sm:py-5">
        <button
          type="button"
          aria-label="Close group setup"
          onClick={onClose}
          disabled={busy}
          className="absolute right-3 top-3 flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-primary-foreground transition hover:bg-surface/10 hover:text-primary-foreground disabled:opacity-40"
        >
          <X size={18} />
        </button>
        <p className="text-xs font-bold uppercase tracking-[.2em] text-primary-foreground">
          New sinking fund group
        </p>
        <h2 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
          Set up your group
        </h2>
        <p className="mt-1 max-w-2xl text-xs leading-5 text-primary-foreground/90">
          Add your group details and choose how contributions and loans will
          work. You can review everything before saving.
        </p>
        <div
          className="mt-3 grid grid-cols-5 gap-1 sm:mt-4 sm:gap-2"
          aria-label="Setup Steps"
        >
          {steps.map((label, index) => (
            <button
              key={label}
              type="button"
              disabled={busy || index > step}
              onClick={() => {
                setErrors([]);
                setStep(index);
              }}
              aria-current={index === step ? "step" : undefined}
              className="min-w-0 border-0 bg-transparent p-0 text-left disabled:cursor-not-allowed disabled:!border-0 disabled:bg-transparent"
            >
              <div
                className={
                  "h-1.5 rounded-full transition " +
                  (index <= step ? "bg-surface" : "bg-surface/25")
                }
              />
              <p
                className={
                  "mt-1 hidden truncate text-[11px] sm:mt-2 sm:block " +
                  (index === step
                    ? "font-semibold text-primary-foreground"
                    : index < step
                      ? "text-primary-foreground"
                      : "text-primary-foreground/70")
                }
              >
                {index + 1}. {label}
              </p>
              <p
                className={
                  "mt-1 text-center text-[9px] leading-tight sm:hidden " +
                  (index === step
                    ? "font-semibold text-primary-foreground"
                    : "text-primary-foreground/70")
                }
              >
                {["Group", "Contrib.", "Loans", "Tiers", "Review"][index]}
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
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 sm:px-7 sm:py-5"
        >
          <div key={step} className="animate-content-enter">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                  Step {step + 1} of {steps.length}
                </p>
                <h3 className="mt-1 text-lg font-bold text-text-primary">
                  {steps[step]}
                </h3>
              </div>
              <p className="text-xs text-text-muted">
                Currency: <strong>PHP (₱)</strong>
              </p>
            </div>

            {step === 0 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Group Name">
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
                  <Field label="Group Notes (Optional)">
                    <input
                      className={inputClass}
                      maxLength={160}
                      placeholder="Short note to identify this group"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </Field>
                  <NumberField
                    label="Maximum Number of Members"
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
                    label="Total Available Shares"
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
                        : "Starting Shares per Member"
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
                      label="Maximum shares per member"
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
                    label="How Are Shares Assigned?"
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
                    hint="Saved allocation preference. The app enforces maximum head limits; administrators apply equal-share or minimum-share arrangements manually."
                    options={[
                      ["flexible", "Set heads for each member"],
                      ["fixed", "Give everyone the same number"],
                    ]}
                  />
                </div>
                <Toggle
                  label="Allow share changes during an active fiscal year"
                  checked={info.allowHeadChangesDuringActiveFiscalYear ?? false}
                  onChange={(value) =>
                    update("information", {
                      ...info,
                      allowHeadChangesDuringActiveFiscalYear: value,
                    })
                  }
                  hint="Off by default: existing shares cannot increase or decrease while a fiscal year is active. Initial shares can still be assigned when registering a member. When enabled, changes begin on the next scheduled collection date within the fiscal year and earlier dues stay unchanged."
                />
                <p className="rounded-lg bg-background p-3 text-xs leading-5 text-text-muted">
                  Maximum Number of Members and head capacity are separate
                  limits. For example, 30 members may share a pool of 50 heads.
                </p>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <NumberField
                    label="Contribution per Share"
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
                    hint="The amount above applies per head, per collection. It is not converted when frequency changes. Each fiscal year locks its schedule on activation."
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
                      ["daily", "Daily"],
                      ["weekly", "Weekly"],
                      ["kinsenas", "Kinsenas (15th and 30th)"],
                      ["monthly", "Monthly"],
                    ]}
                  />
                  {(contribution.frequency === "weekly" || contribution.frequency === "monthly") && <SelectField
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
                  />}
                  {contribution.frequency === "kinsenas" && <p className="text-xs text-text-muted">Collections fall on the 15th and 30th; February uses its last day.</p>}
                  <Field label="Policy Start Date" hint="Saved for reference. The ledger uses the active fiscal-year date range; this date does not delay collections.">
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
                    label="Allow Partial Payments"
                    checked={contribution.allowPartialPayments}
                    onChange={(v) =>
                      update("contributions", {
                        ...contribution,
                        allowPartialPayments: v,
                      })
                    }
                    hint="Enforced when saving payments. When off, each payment must cover the full remaining collection balance."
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
                    hint="Saved preference only. Dues use actual allocated heads; this toggle does not force single-head allocations."
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <NumberField
                    label="Monthly Interest Rate"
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
                    label="How Interest Is Calculated"
                    hint="Quotes use flat monthly interest on the original loan amount, even if you select declining balance."
                    value={loan.calculationMethod}
                    onChange={(v) =>
                      update("loans", {
                        ...loan,
                        calculationMethod: v as typeof loan.calculationMethod,
                      })
                    }
                    options={[
                      ["flat", "Same interest amount each month"],
                      [
                        "declining_balance",
                        "Interest decreases as the balance is paid",
                      ],
                    ]}
                  />
                  <NumberField
                    label="Minimum Amount to Borrow"
                    hint="The enforced minimum is the higher of this setting and ₱500."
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
                    label="Maximum Amount to Borrow"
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
                    label="Payment Frequency"
                    hint="PondoTa saves this preference. It does not schedule or track installment due dates."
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
                    label="Late Payment Charge"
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
                    hint="PondoTa saves this rate but does not add late charges automatically."
                  />
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold text-text-primary">
                    Choose repayment lengths
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {terms.map((term) => (
                      <label
                        key={term}
                        className={
                          "flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm " +
                          (selectedTerms.has(term)
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-text-muted")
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
                    label="Allow Early Repayment"
                    hint="PondoTa accepts early payments even when this is off."
                    checked={loan.allowEarlyRepayment}
                    onChange={(v) =>
                      update("loans", { ...loan, allowEarlyRepayment: v })
                    }
                  />
                  <Toggle
                    label="Require Loan Approval"
                    hint="Arrange approval before recording a loan. Recorded loans become active immediately."
                    checked={loan.approvalRequired}
                    onChange={(v) =>
                      update("loans", { ...loan, approvalRequired: v })
                    }
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-5">
                <p className="rounded-lg bg-background p-3 text-xs leading-5 text-text-muted">
                  Check membership duration, payment history and overdue
                  contributions manually. PondoTa saves these preferences and
                  checks tier eligibility and loan limits automatically.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <NumberField
                    label="How long must a member belong to the group before applying for a loan?"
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
                    label="How many contributions must a member have paid before applying for a loan?"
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
                  hint="Check for missed contributions before accepting an application."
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
                    <h4 className="font-semibold text-text-primary">
                      Member levels
                    </h4>
                    <p className="text-xs text-text-muted">
                      Choose which member levels can apply for loans and set a
                      loan limit for each level.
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
                <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
                  <h4 className="font-semibold text-text-primary">
                    Group Information
                  </h4>
                  <p className="mt-2 text-sm text-text-primary">
                    {name || "Untitled group"}
                  </p>
                  {description && (
                    <p className="text-xs text-text-muted">{description}</p>
                  )}
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <Summary
                      label="Maximum Number of Members"
                      value={String(info.maxMembers)}
                    />
                    <Summary
                      label="Total Available Shares"
                      value={String(info.totalAvailableHeads)}
                    />
                    <Summary
                      label="Starting Shares per Member"
                      value={String(info.defaultHeadsPerMember)}
                    />
                    <Summary label="Currency" value="PHP (₱)" />
                  </div>
                  <p className="mt-3 text-xs text-text-muted">
                    Active-year share changes ·{" "}
                    {info.allowHeadChangesDuringActiveFiscalYear === true
                      ? "Allowed from the next scheduled collection date"
                      : "Locked"}
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
                    <h4 className="font-semibold">Contribution Rules</h4>
                    <p className="mt-2 text-sm text-text-primary">
                      Ledger · ₱{pesoInput(contribution.amountPerHeadMinor)} per
                      head per collection
                    </p>
                    <p className="text-xs text-text-muted">
                      {collectionScheduleLabel(resolveGroupCollectionSchedule({ ...configuration, contributions: { ...contribution, scheduleVersion: 1 } }))}
                    </p>
                    <p className="text-xs text-text-muted">
                      {contribution.allowPartialPayments
                        ? "Partial payments allowed"
                        : "Full payments only"}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
                    <h4 className="font-semibold">Loans</h4>
                    <p className="mt-2 text-sm text-text-primary">
                      Quotes · {loan.monthlyInterestRatePercent}% flat monthly
                      interest
                    </p>
                    <p className="text-xs text-text-muted">
                      Saved interest method ·{" "}
                      {loan.calculationMethod === "flat"
                        ? "Flat interest"
                        : "Declining balance"}
                    </p>
                    <p className="text-xs text-text-muted">
                      Saved repayment frequency ·{" "}
                      {frequencyLabels[loan.repaymentFrequency]}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-text-muted">
                      PondoTa does not schedule installments or add late
                      charges. Loans activate immediately and allow early
                      repayment.
                    </p>
                    <p className="text-xs text-text-muted">
                      ₱{pesoInput(loan.minimumLoanMinor)} minimum ·{" "}
                      {loan.repaymentTermsMonths.length} available terms
                    </p>
                  </div>
                </div>
                <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
                  <h4 className="font-semibold">
                    Member Tiers & Loan Eligibility
                  </h4>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {(["bronze", "silver", "gold"] as const).map((key) => (
                      <div key={key} className="rounded-lg bg-background p-3">
                        <p className="text-sm font-semibold">
                          {configuration.tiers[key].displayName}
                        </p>
                        <p className="mt-1 text-xs text-text-muted">
                          {configuration.tiers[key].enabled
                            ? "Enabled"
                            : "Disabled"}{" "}
                          ·{" "}
                          {configuration.tiers[key].loanEligible
                            ? "Loan eligible"
                            : "Not loan eligible"}
                        </p>
                        <p className="text-xs text-text-muted">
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
                  <p className="mt-3 text-xs text-text-muted">
                    Check manually · {eligibility.minimumMembershipDays} days of
                    membership · {eligibility.minimumPaidPeriods} paid periods
                    {eligibility.requireCurrentContributions
                      ? " · No overdue contributions"
                      : ""}
                  </p>
                  <p className="mt-1 text-xs text-text-muted">
                    Saved limit for outstanding loans ·{" "}
                    {eligibility.maximumOutstandingLoansPerMember} per member.
                    PondoTa blocks a new loan until the existing loan is
                    settled.
                  </p>
                </div>
                <p className="rounded-lg bg-primary/10 p-3 text-xs leading-5 text-primary">
                  Creating this group saves its initial configuration together
                  with the group record. No members or fiscal years are created
                  automatically.
                </p>

                <div className="rounded-2xl border border-primary/25 bg-primary/10 p-5">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" />
                    <div>
                      <h4 className="font-semibold text-primary">
                        Your group is ready to be created
                      </h4>
                      <p className="mt-1 text-sm leading-6 text-primary/80">
                        Your group details, contribution policy, loan rules,
                        eligibility requirements, and tier settings will be
                        saved together in this browser&apos;s IndexedDB.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
                  <h4 className="font-semibold text-text-primary">
                    Before you continue
                  </h4>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-text-muted">
                    <li>Review the group details and financial rules above.</li>
                    <li>
                      After creating the group, set up its first fiscal year in
                      Settings.
                    </li>
                    <li>
                      Add the group administrator or first member to this fiscal
                      year.
                    </li>
                  </ul>
                </div>
                <p className="text-xs leading-5 text-text-muted">
                  Group creation does not automatically create a fiscal year or
                  member. This keeps the existing fiscal-year activation and
                  member-assignment workflow intact.
                </p>
              </div>
            )}

            {errors.length > 0 && (
              <div
                role="alert"
                aria-live="polite"
                className="mt-4 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2.5 text-sm text-danger"
              >
                <p className="font-semibold">Please review the following:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {errors.map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:gap-3 sm:px-7 sm:py-3">
          <button
            type="button"
            className={buttonSecondary}
            disabled={busy}
            onClick={() => {
              setErrors([]);
              if (step === 0) onClose();
              else setStep((v) => Math.max(0, v - 1));
            }}
          >
            <ArrowLeft size={16} />
            {step === 0 ? "Cancel" : "Back"}
          </button>
          <div className="flex items-center gap-2">
            <span className="mr-2 text-xs text-text-muted">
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
                    Create group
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
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
        {label}
      </p>
      <p className="mt-1 min-w-0 break-words font-semibold text-text-primary [overflow-wrap:anywhere]">
        {value}
      </p>
    </div>
  );
}
