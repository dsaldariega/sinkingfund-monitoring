/**
 * Presentation-only classification. A contribution's saved collection week is
 * the due-date baseline; this never changes the financial payment status.
 */
export type PaymentTiming = "on-time" | "late" | "very-late";

export function contributionPaymentTiming(
  collectionDate: string,
  paidAt: string,
): { timing: PaymentTiming; daysLate: number; label: string } {
  const day = (value: string) => {
    const date = value.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid payment date.");
    const timestamp = Date.parse(date + "T00:00:00.000Z");
    if (!Number.isFinite(timestamp) ||
        new Date(timestamp).toISOString().slice(0, 10) !== date) {
      throw new Error("Invalid payment date.");
    }
    return timestamp;
  };
  const daysLate = Math.round((day(paidAt) - day(collectionDate)) / 86400000);
  if (daysLate <= 0) {
    return { timing: "on-time", daysLate, label: daysLate < 0 ? "Early" : "On time" };
  }
  if (daysLate <= 3) {
    return { timing: "late", daysLate, label: daysLate === 1 ? "1 day late" : daysLate + " days late" };
  }
  return { timing: "very-late", daysLate, label: daysLate + " days late" };
}
