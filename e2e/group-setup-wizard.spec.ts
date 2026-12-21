import { expect, test } from "@playwright/test";

test("creates a sinking fund group through the five-step setup wizard", async ({
  page,
}) => {
  await page.goto("/dashboard");

  await page.getByRole("button", { name: "New Sinking Fund Group" }).click();
  await expect(
    page.getByRole("heading", { name: "Set up your group" }),
  ).toBeVisible();
  await expect(page.getByText("Currency:").locator("..")).toContainText(
    "PHP (₱)",
  );
  await expect(page.getByLabel("Currency code")).toHaveCount(0);

  await page.getByRole("textbox", { name: "Group Name" }).fill("Community Test Group");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(
    page.getByRole("heading", { name: "Contribution Rules" }),
  ).toBeVisible();
  await page.getByLabel("Contribution per Share").fill("75");
  await page.getByRole("button", { name: "Open calendar" }).click();
  await expect(
    page.getByRole("dialog", { name: "Choose a date" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "15", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Loan Rules" })).toBeVisible();
  await page.getByRole("button", { name: "How interest is calculated" }).click();
  const calculationMenu = page.getByRole("listbox", {
    name: "How interest is calculated",
  });
  await expect(calculationMenu).toHaveCSS("position", "fixed");
  expect(
    await calculationMenu.evaluate((menu) => menu.parentElement === document.body),
  ).toBe(true);
  await calculationMenu.getByRole("option", { name: "Interest decreases as the balance is paid" }).click();

  const latePenalty = page.getByLabel("Late Payment Charge");
  await latePenalty.fill("0");
  await latePenalty.press("7");
  await expect(latePenalty).toHaveValue("7");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(
    page.getByRole("heading", { name: "Member Tiers" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Review & Create" })).toBeVisible();
  await expect(page.getByText("₱75.00 per head")).toBeVisible();
  await page.getByRole("button", { name: "Create group" }).click();

  const confirmation = page.getByRole("dialog", {
    name: "Create this Sinking Fund Group?",
  });
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText("Community Test Group");
  await confirmation.getByRole("button", { name: "Create group" }).click();

  await expect(page.locator('[data-toast="true"]')).toContainText(
    "Your Sinking Fund Group has been created successfully.",
  );
  await expect(
    page.getByRole("button", { name: "Sinking Fund Group" }),
  ).toContainText("Community Test Group");

  await page.getByRole("button", { name: "Members", exact: true }).click();
  const addMemberButton = page.getByRole("button", { name: "Add member" });
  await expect(addMemberButton).toBeDisabled();
  await expect(page.getByText(/Fiscal year required\./)).toBeVisible();

  await page.getByRole("button", { name: "Create fiscal year" }).last().click();
  const fiscalYearDialog = page.getByRole("dialog", {
    name: "Create fiscal year",
  });
  await expect(fiscalYearDialog).toBeVisible();
  const currentYear = new Date().getFullYear();
  const selectedFiscalYear = currentYear + 1;
  await expect(
    fiscalYearDialog.locator("label").filter({ hasText: /^Fiscal Year/ }),
  ).toBeVisible();
  await fiscalYearDialog.getByRole("button", { name: "Fiscal year number" }).click();
  await page.getByRole("listbox", { name: "Fiscal year number" }).getByRole("option", {
    name: String(selectedFiscalYear),
    exact: true,
  }).click();
  await expect(fiscalYearDialog.getByText("From")).toBeVisible();
  await expect(
    fiscalYearDialog.locator("label").filter({ hasText: /^To/ }),
  ).toBeVisible();
  await expect(fiscalYearDialog).toContainText("one calendar year later, minus one day");
  await fiscalYearDialog.getByRole("button", { name: "Open calendar" }).first().click();
  await page.getByRole("button", { name: "This week" }).click();
  const endDateField = fiscalYearDialog.locator("label").filter({ hasText: /^To/ });
  const distributionDateField = fiscalYearDialog.locator("label").filter({
    hasText: "Sinking Fund Distribution Date",
  });
  const endDateText = await endDateField.locator('button[aria-label="Open calendar"]').innerText();
  const expectedDistributionDate = await endDateField.evaluate((element) => {
    const text = element.querySelector('button[aria-label="Open calendar"]')?.textContent ?? "";
    const end = new Date(text);
    end.setDate(end.getDate() + (7 - end.getDay()));
    return end.toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" });
  });
  await expect(
    distributionDateField.locator('button[aria-label="Open calendar"]'),
  ).toHaveText(expectedDistributionDate);
  expect(endDateText).not.toBe("");
  await fiscalYearDialog.getByRole("button", { name: "Create fiscal year" }).click();

  const fiscalYearConfirmation = page.getByRole("dialog", {
    name: "Create fiscal year FY " + String(selectedFiscalYear) + "?",
  });
  await expect(fiscalYearConfirmation).toBeVisible();
  await fiscalYearConfirmation
    .getByRole("button", { name: "Create fiscal year" })
    .click();
  await expect(page.locator('[data-toast="true"]')).toContainText(
    "Fiscal year created and activated.",
  );
  await expect(page.locator("header").first()).toContainText("FY " + selectedFiscalYear);
  await expect(addMemberButton).toBeEnabled();

  await addMemberButton.click();
  const memberDialog = page.getByRole("dialog", { name: "Add a Member" });
  await memberDialog.getByLabel("Full name").fill("First FY Member");
  await memberDialog.getByLabel("Initial heads").fill("3");
  await memberDialog.getByRole("button", { name: "Add member" }).click();
  const rejectedMemberConfirmation = page.getByRole("dialog", {
    name: "Register this member?",
  });
  await rejectedMemberConfirmation.getByRole("button", { name: "Add a Member" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Assigned Shares exceed" }),
  ).toContainText(/limit of 2 per member/);
  await expect(page.getByText("First FY Member", { exact: true })).toHaveCount(0);

  await memberDialog.getByLabel("Initial heads").fill("1");
  await memberDialog.getByRole("button", { name: "Add member" }).click();
  const memberConfirmation = page.getByRole("dialog", {
    name: "Register this member?",
  });
  await memberConfirmation.getByRole("button", { name: "Add a Member" }).click();
  await expect(page.locator('[data-toast="true"]')).toContainText(
    "Member added to the group.",
  );
});
