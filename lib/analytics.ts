export type SinkingFundAnalyticsEvent =
  | "app_opened"
  | "demo_space_opened"
  | "workspace_created"
  | "member_added"
  | "contribution_recorded"
  | "loan_created"
  | "loan_repayment_recorded"
  | "monthly_report_exported";

type PostHogClient = {
  capture: (event: SinkingFundAnalyticsEvent) => void;
};

declare global {
  interface Window {
    posthog?: PostHogClient;
  }
}

/**
 * Send only a fixed, non-identifying event name.
 * Never pass financial values, member details, or record identifiers here.
 */
export function trackAnalyticsEvent(
  event: SinkingFundAnalyticsEvent,
): void {
  if (
    typeof window === "undefined" ||
    process.env.NODE_ENV !== "production" ||
    process.env.VERCEL_ENV === "preview"
  ) {
    return;
  }

  window.posthog?.capture(event);
}
