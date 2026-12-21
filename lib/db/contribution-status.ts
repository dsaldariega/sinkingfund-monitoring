export type ContributionPaymentStatus = "PAID" | "PARTIAL" | "UNPAID" | "OVERPAID";

type ContributionAmounts = { dueMinor: number; paidMinor: number };

/** Remaining balances are clamped for collection; actual due/paid amounts retain historical excess. */
export function getContributionPaymentStatus({ dueMinor, paidMinor }: ContributionAmounts): ContributionPaymentStatus {
  if (paidMinor > dueMinor) return "OVERPAID";
  if (paidMinor === dueMinor) return "PAID";
  return paidMinor > 0 ? "PARTIAL" : "UNPAID";
}

/** Display excess separately, without offsetting another member's amount still due. */
export function getContributionOverpaidMinor({ dueMinor, paidMinor }: ContributionAmounts): number {
  return Math.max(paidMinor - dueMinor, 0);
}
