import Script from "next/script";

export default function VercelAnalytics() {
  if (
    process.env.NODE_ENV !== "production" ||
    process.env.VERCEL_ENV !== "production"
  ) {
    return null;
  }

  return (
    <>
      <Script id="vercel-analytics-queue" strategy="afterInteractive">
        {`window.va = window.va || function () {
          (window.vaq = window.vaq || []).push(arguments);
        };`}
      </Script>
      <Script
        src="/_vercel/insights/script.js"
        strategy="afterInteractive"
      />
      <Script id="vercel-speed-insights-queue" strategy="afterInteractive">
        {`window.si = window.si || function () {
          (window.siq = window.siq || []).push(arguments);
        };`}
      </Script>
      <Script
        src="/_vercel/speed-insights/script.js"
        strategy="afterInteractive"
      />
    </>
  );
}
