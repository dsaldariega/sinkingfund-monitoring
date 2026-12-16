/**
 * Generates stable, human-readable transaction references.
 *
 * Call inside the same IndexedDB readwrite transaction that stores the
 * record, using that transaction's current records, to avoid duplicate
 * daily sequences across tabs.
 */
type ExistingReference = { referenceId?: string };

export function nextDailyReferenceId(
  prefix: "LN" | "CP",
  transactionDate: string,
  records: ExistingReference[],
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(transactionDate)) {
    throw new Error("Transaction date must use YYYY-MM-DD.");
  }

  const datePart = transactionDate.replace(/-/g, "");
  const expectedPrefix = prefix + "-" + datePart + "-";
  let highestSequence = 0;

  for (const record of records) {
    const value = record.referenceId;
    if (!value?.startsWith(expectedPrefix)) continue;
    const sequencePart = value.slice(expectedPrefix.length);
    if (!/^\d{5}$/.test(sequencePart)) continue;
    highestSequence = Math.max(highestSequence, Number(sequencePart));
  }

  const nextSequence = highestSequence + 1;
  if (nextSequence > 99999) {
    throw new Error("The daily transaction reference limit has been reached.");
  }

  return expectedPrefix + String(nextSequence).padStart(5, "0");
}
