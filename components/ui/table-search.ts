// Use the displayed peso strings so search never converts or rounds stored money.
const normalize = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/(\d),(?=\d)/g, "$1");

export function indexTableValues(values: readonly string[]) {
  return values.map(normalize).filter(Boolean);
}

export function tableMatcher(input: string) {
  const query = normalize(input);
  const amount = /^(?:(₱|php)\s*)?(\d+)(?:\.(\d{1,2}))?$/.exec(query);
  if (amount) {
    const [, prefix, pesos, cents = ""] = amount;
    const currency = "₱" + pesos + "." + cents.padEnd(2, "0");
    return (values: string[]) =>
      values.some((value) => {
        if (value.includes(currency)) return true;
        // Keep numeric references and dates searchable without matching
        // a fragment of a different amount, such as 50 inside ₱150.00.
        return !prefix && value.replace(/₱\d+\.\d{2}/g, "").includes(query);
      });
  }

  // Avoid matching "paid" inside "unpaid" or "active" inside "inactive".
  if (query === "paid" || query === "active") {
    const word = query === "paid" ? /\bpaid\b/ : /\bactive\b/;
    return (values: string[]) => values.some((value) => word.test(value));
  }
  return (values: string[]) => values.some((value) => value.includes(query));
}
