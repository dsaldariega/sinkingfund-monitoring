# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: group-setup-wizard.spec.ts >> creates a sinking fund group through the five-step setup wizard
- Location: e2e\group-setup-wizard.spec.ts:3:1

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: locator.fill: Test timeout of 30000ms exceeded.
Call log:
  - waiting for getByLabel('Contribution for each head')

```

# Page snapshot

```yaml
- generic [ref=e1]:
  - generic [ref=e3]:
    - banner [ref=e4]:
      - generic [ref=e5]:
        - generic [ref=e7]:
          - img "Sinking Fund Monitoring" [ref=e9]
          - generic [ref=e10]:
            - generic [ref=e11]:
              - heading "Sinking Fund Monitoring" [level=1] [ref=e12]
              - generic [ref=e13]: GROUP FUND MANAGER
            - paragraph [ref=e14]: Group Fund Management · Philippine Peso (₱ PHP) Only
        - navigation "Main navigation"
    - main [ref=e15]:
      - generic [ref=e16]:
        - paragraph [ref=e20]: Start Managing Your Group Fund
        - heading "Create your first Sinking Fund Group" [level=2] [ref=e21]
        - paragraph [ref=e22]: Set your group size, contribution rules, loan terms, and member tiers. Your group's financial records are saved in this browser.
        - generic [ref=e23]:
          - button "New Sinking Fund Group" [ref=e24] [cursor=pointer]
          - button "Explore Demo Space" [ref=e26] [cursor=pointer]
    - dialog "Create Sinking Fund Group" [ref=e30]:
      - generic [ref=e31]:
        - generic [ref=e32]:
          - button "Close group setup" [ref=e33] [cursor=pointer]
          - paragraph [ref=e37]: New sinking fund group
          - heading "Set up your group" [level=2] [ref=e38]
          - paragraph [ref=e39]: Add your group details and choose how contributions and loans will work. You can review everything before saving.
          - generic "Setup Steps" [ref=e40]:
            - button [ref=e41] [cursor=pointer]:
              - paragraph [ref=e43]: 1. Group Details
            - button [ref=e44] [cursor=pointer]:
              - paragraph [ref=e46]: 2. Contribution Rules
            - button [disabled] [ref=e47] [cursor=pointer]:
              - paragraph [ref=e49]: 3. Loan Rules
            - button [disabled] [ref=e50] [cursor=pointer]:
              - paragraph [ref=e52]: 4. Member Tiers
            - button [disabled] [ref=e53] [cursor=pointer]:
              - paragraph [ref=e55]: 5. Review Details
            - button [disabled] [ref=e56] [cursor=pointer]:
              - paragraph [ref=e58]: 6. Create Group
        - generic [ref=e59]:
          - generic [ref=e61]:
            - generic [ref=e62]:
              - generic [ref=e63]:
                - paragraph [ref=e64]: Step 2 of 6
                - heading "Contribution Rules" [level=3] [ref=e65]
              - paragraph [ref=e66]:
                - text: "Currency:"
                - strong [ref=e67]: PHP (₱)
            - generic [ref=e68]:
              - generic [ref=e69]:
                - generic [ref=e70]:
                  - text: Contribution per Share
                  - generic [ref=e71]:
                    - spinbutton "Contribution per Share PHP" [ref=e72]: "50.00"
                    - generic: PHP
                - generic [ref=e73]:
                  - text: Collection frequency
                  - button "Collection frequency" [ref=e75] [cursor=pointer]:
                    - generic [ref=e76]: Weekly
                - generic [ref=e79]:
                  - text: Collection day
                  - button "Collection day" [ref=e81] [cursor=pointer]:
                    - generic [ref=e82]: Sunday
                - generic [ref=e85]:
                  - text: Policy Start Date
                  - button "Open calendar" [ref=e87] [cursor=pointer]:
                    - generic [ref=e88]: Dec 15, 2026
              - generic [ref=e91]:
                - generic [ref=e92] [cursor=pointer]:
                  - checkbox "Allow Partial Payments Members may pay less than the full amount due." [checked] [ref=e93]
                  - generic [ref=e94]:
                    - generic [ref=e95]: Allow Partial Payments
                    - generic [ref=e96]: Members may pay less than the full amount due.
                - generic [ref=e97] [cursor=pointer]:
                  - checkbox "Allow multiple heads per member Contribution due is based on the member's allocated heads." [checked] [ref=e98]
                  - generic [ref=e99]:
                    - generic [ref=e100]: Allow multiple heads per member
                    - generic [ref=e101]: Contribution due is based on the member's allocated heads.
              - paragraph [ref=e102]: This schedule applies to future contributions. Payments already recorded will stay as they are.
          - generic [ref=e103]:
            - button "Back" [ref=e104] [cursor=pointer]
            - generic [ref=e107]:
              - generic [ref=e108]: Step 2 / 6
              - button "Continue" [active] [ref=e109] [cursor=pointer]
    - contentinfo [ref=e112]:
      - generic [ref=e113]:
        - paragraph [ref=e114]: © 2026 Sinking Fund Monitoring
        - navigation "Legal information" [ref=e115]:
          - link "Privacy Policy" [ref=e116] [cursor=pointer]:
            - /url: /privacy-policy
          - link "Terms of Service" [ref=e117] [cursor=pointer]:
            - /url: /terms-of-service
  - generic [ref=e120]:
    - generic [ref=e121]: Drag to move the badge to another corner. To move it with a keyboard, open Preferences and choose Position.
    - button "Open Next.js Dev Tools" [ref=e124]
  - alert [ref=e128]
```

# Test source

```ts
  1   | import { expect, test } from "@playwright/test";
  2   | 
  3   | test("creates a sinking fund group through the five-step setup wizard", async ({
  4   |   page,
  5   | }) => {
  6   |   await page.goto("/dashboard");
  7   | 
  8   |   await page.getByRole("button", { name: "New Sinking Fund Group" }).click();
  9   |   await expect(
  10  |     page.getByRole("heading", { name: "Set up your group" }),
  11  |   ).toBeVisible();
  12  |   await expect(page.getByText("Currency:").locator("..")).toContainText(
  13  |     "PHP (₱)",
  14  |   );
  15  |   await expect(page.getByLabel("Currency code")).toHaveCount(0);
  16  | 
  17  |   await page.getByRole("textbox", { name: "Group Name" }).fill("Community Test Group");
  18  |   await page.getByRole("button", { name: "Continue" }).click();
  19  | 
  20  |   await expect(
  21  |     page.getByRole("heading", { name: "Contribution rules" }),
  22  |   ).toBeVisible();
> 23  |   await page.getByLabel("Contribution for each head").fill("75");
      |                                                       ^ Error: locator.fill: Test timeout of 30000ms exceeded.
  24  |   await page.getByRole("button", { name: "Open calendar" }).click();
  25  |   await expect(
  26  |     page.getByRole("dialog", { name: "Choose a date" }),
  27  |   ).toBeVisible();
  28  |   await page.getByRole("button", { name: "15", exact: true }).click();
  29  |   await page.getByRole("button", { name: "Continue" }).click();
  30  | 
  31  |   await expect(page.getByRole("heading", { name: "Loan rules" })).toBeVisible();
  32  |   await page.getByRole("button", { name: "How interest is calculated" }).click();
  33  |   const calculationMenu = page.getByRole("listbox", {
  34  |     name: "How interest is calculated",
  35  |   });
  36  |   await expect(calculationMenu).toHaveCSS("position", "fixed");
  37  |   expect(
  38  |     await calculationMenu.evaluate((menu) => menu.parentElement === document.body),
  39  |   ).toBe(true);
  40  |   await calculationMenu.getByRole("option", { name: "Interest decreases as the balance is paid" }).click();
  41  | 
  42  |   const latePenalty = page.getByLabel("Extra charge for late payment");
  43  |   await latePenalty.focus();
  44  |   await latePenalty.press("7");
  45  |   await expect(latePenalty).toHaveValue("7");
  46  |   await page.getByRole("button", { name: "Continue" }).click();
  47  | 
  48  |   await expect(
  49  |     page.getByRole("heading", { name: "Tiers & eligibility" }),
  50  |   ).toBeVisible();
  51  |   await page.getByRole("button", { name: "Continue" }).click();
  52  | 
  53  |   await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  54  |   await expect(page.getByText("₱75.00 per head")).toBeVisible();
  55  |   await page.getByRole("button", { name: "Create sinking fund group" }).click();
  56  | 
  57  |   const confirmation = page.getByRole("dialog", {
  58  |     name: "Create this Sinking Fund Group?",
  59  |   });
  60  |   await expect(confirmation).toBeVisible();
  61  |   await expect(confirmation).toContainText("Community Test Group");
  62  |   await confirmation.getByRole("button", { name: "Create group" }).click();
  63  | 
  64  |   await expect(page.locator('[data-toast="true"]')).toContainText(
  65  |     "Your Sinking Fund Group has been created successfully.",
  66  |   );
  67  |   await expect(
  68  |     page.getByRole("button", { name: "Sinking Fund Group" }),
  69  |   ).toContainText("Community Test Group");
  70  | 
  71  |   const addMemberButton = page.getByRole("button", { name: "Add member" });
  72  |   await expect(addMemberButton).toBeDisabled();
  73  |   await expect(page.getByText(/Fiscal year required\./)).toBeVisible();
  74  | 
  75  |   await page.getByRole("button", { name: "Create fiscal year" }).last().click();
  76  |   const fiscalYearDialog = page.getByRole("dialog", {
  77  |     name: "Create fiscal year",
  78  |   });
  79  |   await expect(fiscalYearDialog).toBeVisible();
  80  |   const currentYear = new Date().getFullYear();
  81  |   const selectedFiscalYear = currentYear + 1;
  82  |   await expect(
  83  |     fiscalYearDialog.locator("label").filter({ hasText: /^Fiscal Year/ }),
  84  |   ).toBeVisible();
  85  |   await fiscalYearDialog.getByRole("button", { name: "Fiscal year number" }).click();
  86  |   await page.getByRole("listbox", { name: "Fiscal year number" }).getByRole("option", {
  87  |     name: String(selectedFiscalYear),
  88  |     exact: true,
  89  |   }).click();
  90  |   await expect(fiscalYearDialog.getByText("From")).toBeVisible();
  91  |   await expect(
  92  |     fiscalYearDialog.locator("label").filter({ hasText: /^To/ }),
  93  |   ).toBeVisible();
  94  |   await expect(fiscalYearDialog).toContainText("one calendar year later, minus one day");
  95  |   const endDateField = fiscalYearDialog.locator("label").filter({ hasText: /^To/ });
  96  |   const distributionDateField = fiscalYearDialog.locator("label").filter({
  97  |     hasText: "Sinking Fund Distribution Date",
  98  |   });
  99  |   const endDateText = await endDateField.locator('button[aria-label="Open calendar"]').innerText();
  100 |   const expectedDistributionDate = await endDateField.evaluate((element) => {
  101 |     const text = element.querySelector('button[aria-label="Open calendar"]')?.textContent ?? "";
  102 |     const end = new Date(text);
  103 |     end.setDate(end.getDate() + (7 - end.getDay()));
  104 |     return end.toLocaleDateString("en-PH", { day: "numeric", month: "short", year: "numeric" });
  105 |   });
  106 |   await expect(
  107 |     distributionDateField.locator('button[aria-label="Open calendar"]'),
  108 |   ).toHaveText(expectedDistributionDate);
  109 |   expect(endDateText).not.toBe("");
  110 |   await fiscalYearDialog.getByRole("button", { name: "Create fiscal year" }).click();
  111 | 
  112 |   const fiscalYearConfirmation = page.getByRole("dialog", {
  113 |     name: "Create fiscal year FY " + String(selectedFiscalYear).slice(-2) + "?",
  114 |   });
  115 |   await expect(fiscalYearConfirmation).toBeVisible();
  116 |   await fiscalYearConfirmation
  117 |     .getByRole("button", { name: "Create fiscal year" })
  118 |     .click();
  119 |   await expect(page.locator('[data-toast="true"]')).toContainText(
  120 |     "Draft fiscal year created. Activate it before starting group activity.",
  121 |   );
  122 |   await expect(addMemberButton).toBeDisabled();
  123 | 
```