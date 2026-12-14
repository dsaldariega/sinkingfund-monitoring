"use client";

import { useEffect, useState, type KeyboardEvent } from "react";

export default function NumberInput({ value, onChange, className, min, max, step = "1", required = false, disabled = false, autoFocus = false, placeholder, ariaLabel, formatDecimals }: {
  value: string | number; onChange: (value: string) => void; className: string;
  min?: number | string; max?: number | string; step?: number | string;
  required?: boolean; disabled?: boolean; autoFocus?: boolean; placeholder?: string;
  ariaLabel?: string; formatDecimals?: number;
}) {
  const [draft, setDraft] = useState(String(value ?? ""));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(String(value ?? "")); }, [value, focused]);
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const current = event.currentTarget.value;
    if (current === "0" && (/^[0-9]$/.test(event.key) || event.key === ".") && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault(); const next = event.key === "." ? "0." : event.key; setDraft(next); onChange(next);
    }
  };
  return <input className={className} type="text" inputMode="decimal" pattern="[0-9]*[.]?[0-9]*" required={required} disabled={disabled} autoFocus={autoFocus} aria-label={ariaLabel} placeholder={placeholder} value={draft} onFocus={() => setFocused(true)} onKeyDown={handleKeyDown} onChange={(event) => { const next = event.target.value; if (/^\\d*\\.?\\d*$/.test(next)) { setDraft(next); onChange(next); } }} onBlur={() => { setFocused(false); const numeric = Number(draft); if (formatDecimals !== undefined && draft.trim() && Number.isFinite(numeric)) { const formatted = numeric.toFixed(formatDecimals); setDraft(formatted); onChange(formatted); } }} data-min={min} data-max={max} data-step={step} />;
}
