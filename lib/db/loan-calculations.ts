export const SUPPORTED_LOAN_TERMS = [1, 2, 3, 4, 5, 6, 9] as const;
export interface LoanQuote {
  principalMinor: number;
  interestMinor: number;
  totalDueMinor: number;
  monthlyDueMinor: number;
  termMonths: number;
  monthlyInterestRatePercent: number;
}
/** Positive integer rounding, without a floating-point division at safe-range edges. */
export function monthlyLoanDueMinor(totalDueMinor: number, termMonths: number): number {
  if (!Number.isSafeInteger(totalDueMinor) || totalDueMinor < 0 || !Number.isSafeInteger(termMonths) || termMonths <= 0) {
    throw new Error("A monthly repayment requires safe integer centavos and a positive term.");
  }
  const denominator = BigInt(termMonths);
  return Number((BigInt(totalDueMinor) * BigInt(2) + denominator) / (denominator * BigInt(2)));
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
  if (principalMinor < 50000)
    throw new Error("Loan amount must be at least 500 currency units.");
  if (
    !SUPPORTED_LOAN_TERMS.includes(
      termMonths as (typeof SUPPORTED_LOAN_TERMS)[number],
    )
  )
    throw new Error(
      "Choose a supported repayment duration (1, 2, 3, 4, 5, 6, or 9 months).",
    );
  if (
    !Number.isFinite(monthlyInterestRatePercent) ||
    monthlyInterestRatePercent < 0 ||
    monthlyInterestRatePercent > 100
  )
    throw new Error("Monthly interest rate must be between 0 and 100 percent.");
  // Convert the configured decimal rate into a rational number before rounding
  // to centavos, so large safe principals do not lose cents in float products.
  const [coefficient, exponentText = "0"] = String(monthlyInterestRatePercent).split("e");
  const decimals = coefficient.split(".")[1]?.length ?? 0;
  const scale = decimals - Number(exponentText);
  const numerator = BigInt(coefficient.replace(".", "")) *
    (scale < 0 ? BigInt(10) ** BigInt(-scale) : BigInt(1));
  const denominator = BigInt(100) * (scale > 0 ? BigInt(10) ** BigInt(scale) : BigInt(1));
  const product = BigInt(principalMinor) * numerator * BigInt(termMonths);
  const interest = (product * BigInt(2) + denominator) / (denominator * BigInt(2));
  const total = BigInt(principalMinor) + interest;
  const interestMinor = Number(interest);
  const totalDueMinor = Number(total);
  if (!Number.isSafeInteger(interestMinor) || !Number.isSafeInteger(totalDueMinor)) {
    throw new Error("Loan calculation exceeds the supported centavo range.");
  }
  return {
    principalMinor,
    interestMinor,
    totalDueMinor,
    monthlyDueMinor: monthlyLoanDueMinor(totalDueMinor, termMonths),
    termMonths,
    monthlyInterestRatePercent,
  };
}
