import { expect, test } from "@playwright/test";
import { indexTableValues, tableMatcher } from "../components/ui/table-search";

test("matches displayed pesos without interpreting raw centavos or partial amounts", () => {
  const values = indexTableValues(["Paid ₱1,000.00", "₱150.25"]);
  for (const query of ["₱1,000.00", "1000", "1,000", "PHP 1000.00", "150.25"]) {
    expect(tableMatcher(query)(values), query).toBe(true);
  }
  for (const query of ["100000", "50", "150", "₱0.00", "1000.01"]) {
    expect(tableMatcher(query)(values), query).toBe(false);
  }
});

test("distinguishes overlapping statuses and preserves reference and date searches", () => {
  const values = indexTableValues([
    "Unpaid", "Inactive", "LN-20261218-00042", "Dec 18, 2026", "Gold",
  ]);
  for (const query of ["paid", "ACTIVE"]) {
    expect(tableMatcher(query)(values)).toBe(false);
  }
  for (const query of ["unpaid", " ln-20261218 ", "00042", "Dec 18, 2026", "gold"]) {
    expect(tableMatcher(query)(values)).toBe(true);
  }
});

test("searches the populated ledger across pages and clears within the current filter", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/demo-space");
  await page.getByRole("button", { name: /create & open sample group/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
  await page.goto("/payments");
  const table = page.locator("main .sfm-table");
  const search = table.getByRole("searchbox");
  const next = table.getByRole("button", { name: "Next page" });
  await expect(next).toBeEnabled({ timeout: 30_000 });
  await next.click();
  await expect(table.locator('[aria-current="page"]')).toHaveText("2");
  await search.fill("partial");
  await expect(table.locator('[aria-current="page"]')).toHaveText("1");
  const statuses = table.locator(
    "tbody tr:visible td:nth-child(8), article:visible [data-field=status] dd",
  );
  await expect(statuses.first()).toHaveText("Partial");
  expect(await statuses.allTextContents()).toEqual(
    Array(await statuses.count()).fill("Partial"),
  );
  await search.fill("remainingMinor");
  const noMatches = table
    .getByText("No matching records found.", { exact: true })
    .filter({ visible: true });
  await expect(noMatches).toBeVisible();
  await table.getByRole("button", { name: "Clear search" }).click();
  await expect(next).toBeEnabled();
  await page.getByRole("button", { name: /^partial\s+\d+/i }).click();
  await expect(statuses.first()).toHaveText("Partial");
  const count = await statuses.count();
  await search.fill("unpaid");
  await expect(statuses).toHaveCount(0);
  await table.getByRole("button", { name: "Clear search" }).click();
  await expect(statuses).toHaveCount(count);
});

test("searches the visible loan reference and handles empty results on cards", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/demo-space");
  await page.getByRole("button", { name: /create & open sample group/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
  await page.goto("/loans");
  const table = page.locator("main .sfm-table");
  const first = table.locator("article").first();
  await expect(first).toBeVisible({ timeout: 30_000 });
  const reference = await first.locator("p").first().innerText();
  const search = table.getByRole("searchbox");
  await search.fill(reference);
  await expect(first).toContainText(reference);
  await search.fill("totalDueMinor");
  await expect(table.getByText("No matching records found.").filter({ visible: true })).toBeVisible();
  await table.getByRole("button", { name: "Clear search" }).click();
  await expect(first).toBeVisible();
});
