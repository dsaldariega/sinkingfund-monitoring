import type { ReactNode } from "react";

/** Button content only; the caller controls disabled and aria-busy. */
export default function BusyLabel({ busy, label, children }: {
  busy: boolean;
  label: string;
  children: ReactNode;
}) {
  if (!busy) return <>{children}</>;
  return (
    <>
      <span aria-hidden="true" className="inline-block size-4 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" />
      <span role="status" aria-live="polite">{label}</span>
    </>
  );
}
