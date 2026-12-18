import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const readProjectFile = (path: string) =>
  readFile(resolve(process.cwd(), path), "utf8");

test.describe("analytics configuration and privacy", () => {
  test("loads Vercel analytics only for production deployments", async () => {
    const [integration, layout] = await Promise.all([
      readProjectFile("components/analytics/VercelAnalytics.tsx"),
      readProjectFile("app/layout.tsx"),
    ]);

    expect(integration).toContain('process.env.NODE_ENV !== "production"');
    expect(integration).toContain('process.env.VERCEL_ENV !== "production"');
    expect(integration).toContain('src="/_vercel/insights/script.js"');
    expect(integration).toContain('src="/_vercel/speed-insights/script.js"');
    expect(layout).toContain('import VercelAnalytics from "@/components/analytics/VercelAnalytics"');
    expect(layout).toContain("<VercelAnalytics />");
  });

  test("does not retain PostHog or custom product-event tracking", async () => {
    const paths = [
      "app/layout.tsx",
      "components/analytics/VercelAnalytics.tsx",
      "components/workspaces/AdminWorkspaceConsole.tsx",
      "README.md",
      ".env.example",
      "app/privacy-policy/page.tsx",
    ];
    const files = await Promise.all(paths.map(readProjectFile));

    for (const source of files) {
      expect(source).not.toMatch(/posthog|post-hog|NEXT_PUBLIC_POSTHOG/i);
      expect(source).not.toContain("trackAnalyticsEvent");
    }
  });

  test("documents Vercel analytics without implying custom event support", async () => {
    const [readme, privacyPolicy] = await Promise.all([
      readProjectFile("README.md"),
      readProjectFile("app/privacy-policy/page.tsx"),
    ]);

    expect(readme).toContain("Vercel Web Analytics");
    expect(readme).toContain("Vercel Speed Insights");
    expect(readme).toContain("does not send custom product-usage events");
    expect(privacyPolicy).toContain("Vercel Web Analytics");
    expect(privacyPolicy).toContain("Vercel Speed Insights");
    expect(privacyPolicy).not.toMatch(/PostHog/i);
  });

  test("does not inject analytics scripts into the local development app", async ({ page }) => {
    await page.goto("/dashboard");

    await expect(page.locator('script[src="/_vercel/insights/script.js"]')).toHaveCount(0);
    await expect(page.locator('script[src="/_vercel/speed-insights/script.js"]')).toHaveCount(0);
    await expect(page.locator('script[id="sfm-posthog"]')).toHaveCount(0);
  });
});
