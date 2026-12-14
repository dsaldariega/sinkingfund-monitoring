import { expect, test } from "@playwright/test";
import {
  createDefaultGroupConfiguration,
  validateGroupConfiguration,
} from "../lib/db/group-configuration";

test("provides Philippine group defaults including Bronze, Silver, and Gold rules", () => {
  const config = createDefaultGroupConfiguration();
  expect(config.contributions.amountPerHeadMinor).toBe(5000);
  expect(config.loans.monthlyInterestRatePercent).toBe(5);
  expect(config.tiers.bronze.loanLimitMode).toBe("member_contribution");
  expect(config.tiers.silver.loanLimitMode).toBe("member_contribution");
  expect(config.tiers.gold.loanLimitMode).toBe("total_contribution");
  expect(config.loans.repaymentTermsMonths).not.toContain(12);
  expect(validateGroupConfiguration(config)).toEqual(config);
});

test("rejects invalid group capacity and head allocations", () => {
  const config = createDefaultGroupConfiguration();
  config.information.defaultHeadsPerMember =
    config.information.totalAvailableHeads + 1;
  expect(() => validateGroupConfiguration(config)).toThrow(
    /total available heads/,
  );

  const capacity = createDefaultGroupConfiguration();
  capacity.information.maxMembers = 101;
  expect(() => validateGroupConfiguration(capacity)).toThrow(
    /minimum for every member slot/,
  );
});

test("rejects invalid contribution schedule and amount", () => {
  const amount = createDefaultGroupConfiguration();
  amount.contributions.amountPerHeadMinor = 0;
  expect(() => validateGroupConfiguration(amount)).toThrow(
    /Contribution per head/,
  );

  const schedule = createDefaultGroupConfiguration();
  schedule.contributions.frequency = "monthly";
  schedule.contributions.collectionDay = 0;
  expect(() => validateGroupConfiguration(schedule)).toThrow(
    /Monthly collection day/,
  );
});

test("rejects invalid loan settings", () => {
  const loan = createDefaultGroupConfiguration();
  loan.loans.maximumLoanMinor = 10000;
  expect(() => validateGroupConfiguration(loan)).toThrow(
    /cannot be lower than the minimum/,
  );

  const noTerms = createDefaultGroupConfiguration();
  noTerms.loans.repaymentTermsMonths = [];
  expect(() => validateGroupConfiguration(noTerms)).toThrow(
    /Choose one or more/,
  );
});

test("requires a custom loan amount when a tier uses a fixed amount", () => {
  const config = createDefaultGroupConfiguration();
  config.tiers.bronze.loanLimitMode = "custom_amount";
  expect(() => validateGroupConfiguration(config)).toThrow(/needs a custom loan amount/);
  config.tiers.bronze.maximumLoanMinor = 250000;
  expect(validateGroupConfiguration(config).tiers.bronze.maximumLoanMinor).toBe(250000);
});

test("requires at least one enabled tier and valid tier labels", () => {
  const config = createDefaultGroupConfiguration();
  config.tiers.silver.displayName = " ";
  expect(() => validateGroupConfiguration(config)).toThrow(
    /silver tier needs a display name/,
  );

  const disabled = createDefaultGroupConfiguration();
  disabled.tiers.bronze.enabled = false;
  disabled.tiers.silver.enabled = false;
  disabled.tiers.gold.enabled = false;
  expect(() => validateGroupConfiguration(disabled)).toThrow(
    /At least one membership tier/,
  );
});
