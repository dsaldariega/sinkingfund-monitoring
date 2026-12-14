export const SUPPORTED_LOAN_TERMS = [1, 2, 3, 4, 5, 6, 9, 12, 18, 24] as const;
export interface LoanQuote {
  principalMinor: number;
  interestMinor: number;
  totalDueMinor: number;
  monthlyDueMinor: number;
  termMonths: number;
  monthlyInterestRatePercent: number;
}
export function calculateLoanQuote(
  principalMinor: number,
  termMonths: number,
  monthlyInterestRatePercent = 5,
): LoanQuote {
  if (!Number.isSafeInteger(principalMinor) || principalMinor <= 0)
    throw new Error(
      "Loan principal must be a positive whole number of minor currency units.",
    );
  if (principalMinor < 50000 || principalMinor % 50000 !== 0)
    throw new Error(
      "Loan amount must be at least 500 currency units and in increments of 500.",
    );
  if (
    !SUPPORTED_LOAN_TERMS.includes(
      termMonths as (typeof SUPPORTED_LOAN_TERMS)[number],
    )
  )
    throw new Error(
      "Choose a supported repayment duration (1, 2, 3, 4, 5, 6, 9, 12, 18, or 24 months).",
    );
  if (
    !Number.isFinite(monthlyInterestRatePercent) ||
    monthlyInterestRatePercent < 0 ||
    monthlyInterestRatePercent > 100
  )
    throw new Error("Monthly interest rate must be between 0 and 100 percent.");
  const interestMinor = Math.round(
      principalMinor * (monthlyInterestRatePercent / 100) * termMonths,
    ),
    totalDueMinor = principalMinor + interestMinor;
  return {
    principalMinor,
    interestMinor,
    totalDueMinor,
    monthlyDueMinor: Math.round(totalDueMinor / termMonths),
    termMonths,
    monthlyInterestRatePercent,
  };
}
