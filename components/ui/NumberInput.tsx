"use client";

import type { KeyboardEvent } from "react";

export default function NumberInput({
  value,
  onChange,
  className,
  min,
  max,
  step = "1",
  required = false,
  disabled = false,
  autoFocus = false,
  placeholder,
  ariaLabel,
}: {
  value: string | number;
  onChange: (value: string) => void;
  className: string;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  required?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const current = event.currentTarget.value;
    const isNumericEntry = /^[0-9]$/.test(event.key) || event.key === ".";
    if (
      current === "0" &&
      isNumericEntry &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault();
      onChange(event.key === "." ? "0." : event.key);
    }
  };

  return (
    <input
      className={className}
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      required={required}
      disabled={disabled}
      autoFocus={autoFocus}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={value}
      onKeyDown={handleKeyDown}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}
