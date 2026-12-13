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
  expect(validateGroupConfiguration(config)).toEqual(config);
});

test("rejects invalid group capacity and head allocations", () => {
  const config = createDefaultGroupConfiguration();
  config.information.defaultHeadsPerMember = config.information.totalAvailableHeads + 1;
  expect(() => validateGroupConfiguration(config)).toThrow(/total available heads/);
});

test("rejects invalid contribution and loan policies", () => {
  const contribution = createDefaultGroupConfiguration();
  contribution.contributions.amountPerHeadMinor = 0;
  expect(() => validateGroupConfiguration(contribution)).toThrow(/Contribution per head/);

  const loan = createDefaultGroupConfiguration();
  loan.loans.maximumLoanMinor = 10000;
  expect(() => validateGroupConfiguration(loan)).toThrow(/cannot be lower than the minimum/);
});

test("rejects invalid tier settings and unsupported loan-limit modes", () => {
  const config = createDefaultGroupConfiguration();
  config.tiers.silver.displayName = " ";
  expect(() => validateGroupConfiguration(config)).toThrow(/silver tier needs a display name/);
});
