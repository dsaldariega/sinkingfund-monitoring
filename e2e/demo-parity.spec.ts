import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1440, height: 1000 } });
test.setTimeout(60_000);

async function createScenario(page: Page, scenario: "Active Treasury" | "Year-End Ready") {
  await page.goto("/demo-space");
  await page.getByRole("button", { name: "Sample scenario", exact: true }).click();
  await page.getByRole("option", { name: scenario, exact: true }).click();
  await page.getByRole("button", { name: "Create & open sample group", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("Group Fund Overview", { exact: true })).toBeVisible();
  await expect(page.getByText("SAMPLE GROUP", { exact: true })).toBeVisible();
}

async function navigate(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name, exact: true }).click();
}

function treasuryCard(page: Page) {
  return page.locator("section").filter({
    has: page.getByText("Available Group Funds", { exact: true }),
  });
}

function amount(text: string): number {
  return Number(text.replace(/[^\d.-]/g, ""));
}

test("Active Treasury opens funded contributions and an eligible loan workflow", async ({ page }) => {
  await createScenario(page, "Active Treasury");
  await expect(page.getByRole("button", { name: "Record Contribution", exact: true })).toBeEnabled();
  await navigate(page, "Contributions");
  await expect(page.getByRole("heading", { name: "Weekly Contribution Records" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^PAID\s+[1-9]\d*$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^PARTIAL\s+[1-9]\d*$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^UNPAID\s+[1-9]\d*$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Remaining Weekly Contributions", exact: true })).toBeEnabled();

  const borrowerName = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sinking-fund-monitoring", 3);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const workspaceId = localStorage.getItem("sfm-workspace-id")!;
    const tx = db.transaction(["members", "loans"]);
    const read = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const [members, loans] = await Promise.all([
      read<Array<{ id: string; name: string }>>(tx.objectStore("members").index("by-workspace").getAll(workspaceId)),
      read<Array<{ memberId: string }>>(tx.objectStore("loans").index("by-workspace").getAll(workspaceId)),
    ]);
    db.close();
    return members.find((member) => !loans.some((loan) => loan.memberId === member.id))!.name;
  });
  await navigate(page, "Loans");
  await page.getByRole("button", { name: "Select Member", exact: true }).click();
  await page.getByRole("option", { name: borrowerName, exact: true }).click();
  await page.getByRole("spinbutton", { name: "Loan amount in pesos" }).fill("500");
  await expect(page.getByRole("button", { name: /^Issue loan/ })).toBeEnabled();
  await page.getByRole("button", { name: /^Issue loan/ }).click();
  await expect(page.getByText("Eligible to apply", { exact: true })).toBeVisible();
});

test("Year-End Ready shows historical contributions and refreshes treasury after a payout", async ({ page }) => {
  await createScenario(page, "Year-End Ready");
  await expect(page.getByRole("button", { name: "Record Contribution", exact: true })).toBeDisabled();
  const before = amount(await treasuryCard(page).locator("p").first().innerText());
  expect(before).toBeGreaterThan(0);
  await navigate(page, "Contributions");
  await expect(page.getByRole("button", { name: /^PAID\s+[1-9]\d*$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^PARTIAL\s+[1-9]\d*$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Remaining Weekly Contributions", exact: true })).toBeDisabled();
  await navigate(page, "Distribution");
  await expect(page.getByText("The group is ready for payouts. Record each member's payment after the money has been given.")).toBeVisible();
  await page.getByRole("button", { name: "Record Payout", exact: true }).first().click();
  await page.getByRole("button", { name: "Confirm Payment", exact: true }).click();
  await expect(page.getByText("Member payout recorded successfully.", { exact: true })).toBeVisible();
  await expect(page.getByText("1 of 120 member payouts recorded.", { exact: true })).toBeVisible();
  await navigate(page, "Overview");
  await expect.poll(async () => amount(await treasuryCard(page).locator("p").first().innerText())).toBeLessThan(before);
});
