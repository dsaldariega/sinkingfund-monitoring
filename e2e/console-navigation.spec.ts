import { openNavigationGroup } from "./navigation-fixture";
import { expect, test } from "@playwright/test";

test("switches treasury sections without a full document reload", async ({
  page,
}) => {
  await openNavigationGroup(page);
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  let documentLoads = 0;
  page.on("load", () => {
    documentLoads += 1;
  });
  await nav.getByRole("button", { name: "Loans", exact: true }).click();
  await expect(page).toHaveURL(/\/loans$/);
  await expect(page.getByRole("heading", { name: "Loan Records & Repayments" })).toBeVisible();
  await expect(page.getByText("No loans given yet").filter({ visible: true })).toBeVisible();
  await nav.getByRole("button", { name: "Members", exact: true }).click();
  await expect(page).toHaveURL(/\/members$/);
  await expect(
    page.getByRole("heading", { name: "Members & Shares Assigned" }),
  ).toBeVisible();
  await nav.getByRole("button", { name: "Distribution", exact: true }).click();
  await expect(page).toHaveURL(/\/distribution$/);
  await expect(page.getByText("Select a fiscal year to review its sinking fund distribution.")).toBeVisible();
  await nav.getByRole("button", { name: "Contributions", exact: true }).click();
  await expect(page).toHaveURL(/\/payments$/);
  await expect(
    page.getByRole("heading", { name: "Weekly Contribution Records" }),
  ).toBeVisible();
  expect(documentLoads).toBe(0);
});
