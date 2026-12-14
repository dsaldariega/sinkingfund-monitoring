import { expect, test } from "@playwright/test";
import { calculateLoanQuote } from "../lib/db/loan-calculations";

test("calculates flat simple interest in integer minor units", () => {
  expect(calculateLoanQuote(100000, 3, 5)).toEqual({
    principalMinor: 100000,
    interestMinor: 15000,
    totalDueMinor: 115000,
    monthlyDueMinor: 38333,
    termMonths: 3,
    monthlyInterestRatePercent: 5,
  });
});
test("accepts the minimum loan amount and supported term", () => {
  expect(calculateLoanQuote(50000, 1).totalDueMinor).toBe(52500);
});
test("allows any loan amount at or above the minimum", () => {
  expect(calculateLoanQuote(75000, 1).principalMinor).toBe(75000);
  expect(() => calculateLoanQuote(49999, 1)).toThrow(/at least 500/);
});
test("rejects unsupported terms and invalid interest rates", () => {
  expect(() => calculateLoanQuote(50000, 12)).toThrow(
    /supported repayment duration/,
  );
  expect(() => calculateLoanQuote(50000, 7)).toThrow(
    /supported repayment duration/,
  );
  expect(() => calculateLoanQuote(50000, 1, -1)).toThrow(/between 0 and 100/);
});
