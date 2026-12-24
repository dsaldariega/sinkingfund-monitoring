import type { TierSettingRecord } from "@/lib/db/indexed-db";
import { SUPPORTED_LOAN_TERMS } from "@/lib/db/loan-calculations";
import { LEGACY_COLLECTION_SCHEDULE, validateCollectionSchedule, type CollectionSchedule } from "@/lib/db/collection-schedule";

export type ContributionFrequency = "daily" | "weekly" | "kinsenas" | "monthly" | "biweekly";
export type LoanCalculationMethod = "flat" | "declining_balance";
export type RepaymentFrequency = "weekly" | "biweekly" | "monthly";
export type LoanLimitMode = "member_contribution" | "total_contribution" | "custom_amount";

export interface GroupInformation {
  maxMembers: number;
  totalAvailableHeads: number;
  defaultHeadsPerMember: number;
  minimumHeadsPerMember: number;
  maximumHeadsPerMember: number | null;
  headAllocationPolicy: "fixed" | "flexible" | "minimum";
  /** Missing in older groups/backups; existing active-year allocations stay locked. */
  allowHeadChangesDuringActiveFiscalYear?: boolean;
}

export interface GroupContributionPolicy {
  amountPerHeadMinor: number;
  frequency: ContributionFrequency;
  /** Explicit operational schedule preference; absent on pre-v1.3.0 groups. */
  scheduleVersion?: 1;
  collectionDay: number;
  allowPartialPayments: boolean;
  allowMultipleHeads: boolean;
  effectiveFrom: string;
}

export interface GroupLoanPolicy {
  monthlyInterestRatePercent: number;
  calculationMethod: LoanCalculationMethod;
  minimumLoanMinor: number;
  maximumLoanMinor: number | null;
  loanIncrementMinor: number;
  repaymentTermsMonths: number[];
  repaymentFrequency: RepaymentFrequency;
  allowEarlyRepayment: boolean;
  latePenaltyPercent: number;
  allowMultipleOutstandingLoans: boolean;
  approvalRequired: boolean;
}

export interface GroupEligibilityPolicy {
  minimumMembershipDays: number;
  minimumPaidPeriods: number;
  requireCurrentContributions: boolean;
  maximumOutstandingLoansPerMember: number;
}

export interface GroupTierPolicy {
  displayName: string;
  enabled: boolean;
  loanEligible: boolean;
  maxHeadsPerMember: number | null;
  loanLimitMode: LoanLimitMode;
  maximumLoanMinor: number | null;
}

export type GroupTierPolicies = Record<
  TierSettingRecord["tier"],
  GroupTierPolicy
>;

export interface GroupConfiguration {
  version: 1;
  information: GroupInformation;
  contributions: GroupContributionPolicy;
  loans: GroupLoanPolicy;
  eligibility: GroupEligibilityPolicy;
  tiers: GroupTierPolicies;
}

export const DEFAULT_GROUP_CONFIGURATION: GroupConfiguration = {
  version: 1,
  information: {
    maxMembers: 25,
    totalAvailableHeads: 40,
    defaultHeadsPerMember: 1,
    minimumHeadsPerMember: 1,
    maximumHeadsPerMember: null,
    headAllocationPolicy: "flexible",
    allowHeadChangesDuringActiveFiscalYear: false,
  },
  contributions: {
    amountPerHeadMinor: 5000,
    frequency: "weekly",
    collectionDay: 0,
    allowPartialPayments: true,
    allowMultipleHeads: true,
    effectiveFrom: new Date().toISOString().slice(0, 10),
  },
  loans: {
    monthlyInterestRatePercent: 5,
    calculationMethod: "flat",
    minimumLoanMinor: 50000,
    maximumLoanMinor: 5000000,
    loanIncrementMinor: 50000,
    repaymentTermsMonths: [1, 2, 3, 4, 5, 6, 9],
    repaymentFrequency: "monthly",
    allowEarlyRepayment: true,
    latePenaltyPercent: 2,
    allowMultipleOutstandingLoans: false,
    approvalRequired: true,
  },
  eligibility: {
    minimumMembershipDays: 0,
    minimumPaidPeriods: 0,
    requireCurrentContributions: false,
    maximumOutstandingLoansPerMember: 1,
  },
  tiers: {
    bronze: {
      displayName: "Bronze",
      enabled: true,
      loanEligible: true,
      maxHeadsPerMember: 2,
      loanLimitMode: "member_contribution",
      maximumLoanMinor: null,
    },
    silver: {
      displayName: "Silver",
      enabled: true,
      loanEligible: true,
      maxHeadsPerMember: 5,
      loanLimitMode: "member_contribution",
      maximumLoanMinor: null,
    },
    gold: {
      displayName: "Gold",
      enabled: true,
      loanEligible: true,
      maxHeadsPerMember: 10,
      loanLimitMode: "total_contribution",
      maximumLoanMinor: null,
    },
  },
};

function positiveInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(label + " must be a positive whole number.");
  }
}

function nonNegativeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(label + " must be a whole number of zero or greater.");
  }
}

function validOptionalLimit(value: number | null, label: string): void {
  if (value !== null) positiveInteger(value, label);
}

function validDate(value: string, label: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error(label + " must use YYYY-MM-DD.");
  const date = new Date(value + "T00:00:00.000Z");
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new Error(label + " must be a valid calendar date.");
  }
}

export interface GroupConfigurationValidationOptions {
  /** Backup compatibility only: retain the previously accepted 7/8-month preferences verbatim. */
  allowLegacyLoanTerms?: boolean;
}

/** New setup uses executable loan terms; backup validation may explicitly preserve older preferences. */
export function validateGroupConfiguration(
  input: GroupConfiguration,
  options: GroupConfigurationValidationOptions = {},
): GroupConfiguration {
  if (input.version !== 1)
    throw new Error("Unsupported group configuration version.");

  const information = input.information;
  if (information.allowHeadChangesDuringActiveFiscalYear !== undefined &&
      typeof information.allowHeadChangesDuringActiveFiscalYear !== "boolean") {
    throw new Error("Active fiscal-year head changes must be enabled or disabled.");
  }
  positiveInteger(information.maxMembers, "Maximum members");
  positiveInteger(information.totalAvailableHeads, "Total available heads");
  positiveInteger(
    information.defaultHeadsPerMember,
    "Default heads per member",
  );
  positiveInteger(
    information.minimumHeadsPerMember,
    "Minimum heads per member",
  );
  validOptionalLimit(
    information.maximumHeadsPerMember,
    "Maximum heads per member",
  );

  if (information.minimumHeadsPerMember > information.defaultHeadsPerMember) {
    throw new Error(
      "Default heads cannot be below the minimum heads per member.",
    );
  }
  if (
    information.maximumHeadsPerMember !== null &&
    (information.defaultHeadsPerMember > information.maximumHeadsPerMember ||
      information.minimumHeadsPerMember > information.maximumHeadsPerMember)
  ) {
    throw new Error(
      "Head allocation values must fit within the configured maximum.",
    );
  }
  if (
    information.minimumHeadsPerMember * information.maxMembers >
    information.totalAvailableHeads
  ) {
    throw new Error(
      "The total available heads cannot cover the configured minimum for every member slot.",
    );
  }
  if (
    !["fixed", "flexible", "minimum"].includes(information.headAllocationPolicy)
  ) {
    throw new Error("Choose a supported head allocation policy.");
  }
  if (information.defaultHeadsPerMember > information.totalAvailableHeads) {
    throw new Error(
      "Default heads per member cannot exceed the group's total available heads.",
    );
  }
  if (
    information.headAllocationPolicy === "fixed" &&
    (information.minimumHeadsPerMember !== information.defaultHeadsPerMember ||
      (information.maximumHeadsPerMember !== null &&
        information.maximumHeadsPerMember !==
          information.defaultHeadsPerMember))
  ) {
    throw new Error(
      "Fixed head allocation requires the maximum to equal the default allocation.",
    );
  }

  const contributions = input.contributions;
  positiveInteger(contributions.amountPerHeadMinor, "Contribution per head");
  if (!["daily", "weekly", "kinsenas", "biweekly", "monthly"].includes(contributions.frequency)) {
    throw new Error("Choose a supported contribution frequency.");
  }
  if (contributions.scheduleVersion !== undefined && contributions.scheduleVersion !== 1) throw new Error("Unsupported contribution schedule version.");
  if (contributions.scheduleVersion === 1) validateCollectionSchedule(contributions);
  const maximumCollectionDay = contributions.frequency === "monthly" ? 31 : contributions.frequency === "daily" || contributions.frequency === "kinsenas" ? 0 : 6;
  const minimumCollectionDay = contributions.frequency === "monthly" ? 1 : 0;
  if (
    !Number.isInteger(contributions.collectionDay) ||
    contributions.collectionDay < minimumCollectionDay ||
    contributions.collectionDay > maximumCollectionDay
  ) {
    throw new Error(
      contributions.frequency === "monthly"
        ? "Monthly collection day must be between 1 and 31."
        : "Choose a valid collection day (0 for daily or Kinsenas; 0–6 for weekly).",
    );
  }
  validDate(contributions.effectiveFrom, "Contribution effective date");

  const loans = input.loans;
  if (
    !Number.isFinite(loans.monthlyInterestRatePercent) ||
    loans.monthlyInterestRatePercent < 0 ||
    loans.monthlyInterestRatePercent > 100
  ) {
    throw new Error(
      "Monthly loan interest rate must be between 0 and 100 percent.",
    );
  }
  if (!["flat", "declining_balance"].includes(loans.calculationMethod)) {
    throw new Error("Choose a supported loan calculation method.");
  }
  positiveInteger(loans.minimumLoanMinor, "Minimum loan amount");
  validOptionalLimit(loans.maximumLoanMinor, "Maximum loan amount");
  positiveInteger(loans.loanIncrementMinor, "Loan increment");
  if (
    loans.maximumLoanMinor !== null &&
    loans.maximumLoanMinor < loans.minimumLoanMinor
  ) {
    throw new Error(
      "Maximum loan amount cannot be lower than the minimum loan amount.",
    );
  }
  if (
    !loans.repaymentTermsMonths.length ||
    loans.repaymentTermsMonths.some(
      (term) => !Number.isSafeInteger(term) ||
        (options.allowLegacyLoanTerms
          ? term <= 0 || term > 9
          : !SUPPORTED_LOAN_TERMS.includes(term as (typeof SUPPORTED_LOAN_TERMS)[number])),
    ) ||
    new Set(loans.repaymentTermsMonths).size !==
      loans.repaymentTermsMonths.length
  ) {
    throw new Error(
      options.allowLegacyLoanTerms
        ? "Choose one or more repayment terms from 1 to 9 months."
        : "Choose one or more supported repayment terms (" + SUPPORTED_LOAN_TERMS.join(", ") + " months).",
    );
  }
  if (!["weekly", "biweekly", "monthly"].includes(loans.repaymentFrequency)) {
    throw new Error("Choose a supported repayment frequency.");
  }
  if (
    !Number.isFinite(loans.latePenaltyPercent) ||
    loans.latePenaltyPercent < 0 ||
    loans.latePenaltyPercent > 100
  ) {
    throw new Error("Late payment penalty must be between 0 and 100 percent.");
  }

  const eligibility = input.eligibility;
  nonNegativeInteger(
    eligibility.minimumMembershipDays,
    "Minimum membership duration",
  );
  nonNegativeInteger(eligibility.minimumPaidPeriods, "Minimum paid periods");
  positiveInteger(
    eligibility.maximumOutstandingLoansPerMember,
    "Maximum outstanding loans per member",
  );

  let enabledTierCount = 0;
  for (const tierName of ["bronze", "silver", "gold"] as const) {
    const tier = input.tiers[tierName];
    if (!tier.displayName.trim() || tier.displayName.length > 30) {
      throw new Error(
        tierName + " tier needs a display name of 1 to 30 characters.",
      );
    }
    if (tier.enabled) enabledTierCount += 1;
    validOptionalLimit(
      tier.maxHeadsPerMember,
      tierName + " maximum heads per member",
    );
    if (
      tier.maxHeadsPerMember !== null &&
      information.maximumHeadsPerMember !== null &&
      tier.maxHeadsPerMember > information.maximumHeadsPerMember
    ) {
      throw new Error(
        tierName + " maximum heads cannot exceed the group-wide maximum.",
      );
    }
    validOptionalLimit(
      tier.maximumLoanMinor,
      tierName + " maximum loan amount",
    );
    if (tier.loanLimitMode === "custom_amount" && tier.maximumLoanMinor === null) {
      throw new Error(tierName + " needs a custom loan amount.");
    }
    if (
      !["member_contribution", "total_contribution", "custom_amount"].includes(
        tier.loanLimitMode,
      )
    ) {
      throw new Error(
        "Choose a supported loan-limit basis for " + tierName + ".",
      );
    }
  }

  if (enabledTierCount === 0)
    throw new Error("At least one membership tier must be enabled.");
  return structuredClone(input);
}

/** Legacy preferences were informational only; never activate them implicitly. */
export function resolveGroupCollectionSchedule(configuration?: GroupConfiguration): CollectionSchedule {
  const policy = configuration?.contributions;
  return validateCollectionSchedule(policy?.scheduleVersion === 1 ? policy : LEGACY_COLLECTION_SCHEDULE);
}

/** Creates fresh defaults so edits never mutate the shared default object. */
export function createDefaultGroupConfiguration(): GroupConfiguration {
  return structuredClone(DEFAULT_GROUP_CONFIGURATION);
}
