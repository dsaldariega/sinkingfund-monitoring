import type { DashboardShellProps } from "@/lib/types";

/**
 * The administrator console owns its full-width header and tab navigation.
 * This route shell intentionally adds no second sidebar or navbar.
 */
export default function DashboardShell({ children }: DashboardShellProps) {
  return <>{children}</>;
}
