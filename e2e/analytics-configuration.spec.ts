import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const readProjectFile = (path: string) =>
  readFile(resolve(process.cwd(), path), "utf8");

test.describe("analytics configuration and privacy", () => {
  test("uses the official Vercel SDK components in the root layout", async () => {
    const [layout, packageJson] = await Promise.all([
      readProjectFile("app/layout.tsx"),
      readProjectFile("package.json"),
    ]);
    const pkg = JSON.parse(packageJson);

    expect(pkg.dependencies["@vercel/analytics"]).toBeTruthy();
    expect(pkg.dependencies["@vercel/speed-insights"]).toBeTruthy();
    expect(layout).toContain('import { Analytics } from "@vercel/analytics/next"');
    expect(layout).toContain('import { SpeedInsights } from "@vercel/speed-insights/next"');
    expect(layout).toContain("<Analytics />");
    expect(layout).toContain("<SpeedInsights />");
    expect(layout).not.toContain("VercelAnalytics");
  });

  test("does not retain the manual script loader, PostHog, or custom product-event tracking", async () => {
    const paths = [
      "app/layout.tsx",
      "components/workspaces/AdminWorkspaceConsole.tsx",
      "README.md",
      ".env.example",
      "app/privacy-policy/page.tsx",
    ];
    const files = await Promise.all(paths.map(readProjectFile));

    for (const source of files) {
      expect(source).not.toMatch(/posthog|post-hog|NEXT_PUBLIC_POSTHOG/i);
      expect(source).not.toContain("trackAnalyticsEvent");
      expect(source).not.toContain("/_vercel/insights/script.js");
      expect(source).not.toContain("/_vercel/speed-insights/script.js");
    }
  });

  test("documents the official Vercel integrations and privacy limits", async () => {
    const [readme, privacyPolicy] = await Promise.all([
      readProjectFile("README.md"),
      readProjectFile("app/privacy-policy/page.tsx"),
    ]);

    expect(readme).toContain("Vercel Web Analytics");
    expect(readme).toContain("Vercel Speed Insights");
    expect(readme).toContain("@vercel/analytics");
    expect(readme).toContain("@vercel/speed-insights");
    expect(readme).toContain("does not send custom product-usage events");
    expect(privacyPolicy).toContain("@vercel/analytics");
    expect(privacyPolicy).toContain("@vercel/speed-insights");
    expect(privacyPolicy).toContain("does not configure custom product-usage events");
    expect(privacyPolicy).not.toMatch(/PostHog/i);
  });

  test("does not inject Vercel analytics scripts into the local development app", async ({ page }) => {
    await page.goto("/dashboard");

    await expect(page.locator('script[src*="/_vercel/insights/"]')).toHaveCount(0);
    await expect(page.locator('script[src*="/_vercel/speed-insights/"]')).toHaveCount(0);
  });
});
