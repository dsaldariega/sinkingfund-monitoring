# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: responsive-layout.spec.ts >> responsive layout at 390px >> keeps the setup wizard usable without horizontal page overflow
- Location: e2e\responsive-layout.spec.ts:102:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('dialog', { name: 'Create Sinking Fund Group' }).getByRole('heading', { name: 'Group information' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('dialog', { name: 'Create Sinking Fund Group' }).getByRole('heading', { name: 'Group information' }) with timeout 5000ms
  - waiting for getByRole('dialog', { name: 'Create Sinking Fund Group' }).getByRole('heading', { name: 'Group information' })

```

```yaml
- banner:
  - img "Sinking Fund Monitoring"
  - heading "Sinking Fund Monitoring" [level=1]
  - paragraph: Group Fund Management · Philippine Peso (₱ PHP) Only
  - navigation "Main navigation"
- main:
  - paragraph: Start Managing Your Group Fund
  - heading "Create your first Sinking Fund Group" [level=2]
  - paragraph: Set your group size, contribution rules, loan terms, and member tiers. Your group's financial records are saved in this browser.
  - button "New Sinking Fund Group"
  - button "Explore Demo Space"
- dialog "Create Sinking Fund Group":
  - button "Close group setup"
  - paragraph: New sinking fund group
  - heading "Set up your group" [level=2]
  - paragraph: Add your group details and choose how contributions and loans will work. You can review everything before saving.
  - button "1":
    - paragraph: "1"
  - button "2" [disabled]:
    - paragraph: "2"
  - button "3" [disabled]:
    - paragraph: "3"
  - button "4" [disabled]:
    - paragraph: "4"
  - button "5" [disabled]:
    - paragraph: "5"
  - button "6" [disabled]:
    - paragraph: "6"
  - paragraph: Step 1 of 6
  - heading "Group Details" [level=3]
  - paragraph:
    - text: "Currency:"
    - strong: PHP (₱)
  - text: Group Name
  - textbox "Group Name" [required]:
    - /placeholder: e.g. Community Sinking Fund
    - text: Responsive Test Group
  - text: Group Notes (Optional)
  - textbox "Group Notes (Optional)":
    - /placeholder: Short note to identify this group
  - text: Maximum Number of Members
  - spinbutton "Maximum Number of Members The most people who can join this group.": "25"
  - text: The most people who can join this group. Total Available Shares
  - spinbutton "Total Available Shares The total number of heads available to share among members.": "40"
  - text: The total number of heads available to share among members. Starting Shares per Member
  - spinbutton "Starting Shares per Member": "1"
  - text: Maximum shares per member
  - spinbutton "Maximum shares per member Leave blank if there is no separate limit."
  - text: Leave blank if there is no separate limit. How Are Shares Assigned?
  - button "How Are Shares Assigned?": Set heads for each member
  - text: Choose whether you set each member’s heads separately or give everyone the same number.
  - paragraph: Maximum Number of Members and head capacity are separate limits. For example, 30 members may share a pool of 50 heads.
  - button "Cancel"
  - text: Step 1 / 6
  - button "Continue"
- contentinfo:
  - paragraph: © 2026 Sinking Fund Monitoring
  - navigation "Legal information":
    - link "Privacy Policy":
      - /url: /privacy-policy
    - link "Terms of Service":
      - /url: /terms-of-service
- alert
```

# Test source

```ts
  42  |       ).toBe(true);
  43  |     });
  44  | 
  45  |     test("keeps every main route within the viewport", async ({ page }) => {
  46  |       for (const route of routes) {
  47  |         await page.goto(route);
  48  |         await expect(page.locator("main")).toBeVisible();
  49  |         await expect.poll(() =>
  50  |           page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  51  |         ).toBe(true);
  52  | 
  53  |         const legalNav = page.getByRole("navigation", { name: "Legal information" });
  54  |         await expect(legalNav).toBeVisible();
  55  |         for (const label of ["Privacy Policy", "Terms of Service"]) {
  56  |           const link = legalNav.getByRole("link", { name: label });
  57  |           await expect(link).toBeVisible();
  58  |           const bounds = await link.boundingBox();
  59  |           expect(bounds).not.toBeNull();
  60  |           expect(bounds!.x).toBeGreaterThanOrEqual(0);
  61  |           expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
  62  |         }
  63  |       }
  64  |     });
  65  | 
  66  |     test("centers the first-group empty state within the available main area", async ({ page }) => {
  67  |       await page.goto("/dashboard");
  68  |       const heading = page.getByRole("heading", { name: "Create your first Sinking Fund Group" });
  69  |       await expect(heading).toBeVisible();
  70  |       const card = heading.locator("xpath=ancestor::section[1]");
  71  |       const main = page.locator("main");
  72  |       const [cardBounds, mainBounds] = await Promise.all([card.boundingBox(), main.boundingBox()]);
  73  |       expect(cardBounds).not.toBeNull();
  74  |       expect(mainBounds).not.toBeNull();
  75  |       expect(Math.abs((cardBounds!.x + cardBounds!.width / 2) - (mainBounds!.x + mainBounds!.width / 2))).toBeLessThanOrEqual(1);
  76  |       expect(Math.abs((cardBounds!.y + cardBounds!.height / 2) - (mainBounds!.y + mainBounds!.height / 2))).toBeLessThanOrEqual(2);
  77  |     });
  78  | 
  79  |     test("centers the shared content column on wide viewports", async ({ page }) => {
  80  |       await page.goto("/dashboard");
  81  |       const main = page.locator("main");
  82  |       await expect(main).toBeVisible();
  83  |       const bounds = await main.boundingBox();
  84  |       const availableCenter = await page.evaluate(() => {
  85  |         const bounds = document.body.getBoundingClientRect();
  86  |         return bounds.left + bounds.width / 2;
  87  |       });
  88  |       expect(bounds).not.toBeNull();
  89  |       expect(Math.abs((bounds!.x + bounds!.width / 2) - availableCenter)).toBeLessThanOrEqual(1);
  90  |       expect(bounds!.width).toBeLessThanOrEqual(1440);
  91  | 
  92  |       const headerContent = page.locator("header > div").first();
  93  |       const footerContent = page.locator('footer nav[aria-label="Legal information"]').locator("..");
  94  |       const headerBounds = await headerContent.boundingBox();
  95  |       const footerBounds = await footerContent.boundingBox();
  96  |       expect(headerBounds).not.toBeNull();
  97  |       expect(footerBounds).not.toBeNull();
  98  |       expect(Math.abs((headerBounds!.x + headerBounds!.width / 2) - availableCenter)).toBeLessThanOrEqual(1);
  99  |       expect(Math.abs((footerBounds!.x + footerBounds!.width / 2) - availableCenter)).toBeLessThanOrEqual(1);
  100 |     });
  101 | 
  102 |     test("keeps the setup wizard usable without horizontal page overflow", async ({ page }) => {
  103 |       await page.goto("/dashboard");
  104 |       const openWizard = page.getByRole("button", { name: "New Sinking Fund Group" });
  105 |       await expect(openWizard).toBeVisible();
  106 |       await openWizard.click();
  107 | 
  108 |       const dialog = page.getByRole("dialog", { name: "Create Sinking Fund Group" });
  109 |       await expect(dialog).toBeVisible();
  110 |       await dialog.getByRole("textbox", { name: "Group Name" }).fill("Responsive Test Group");
  111 |       await expect.poll(() =>
  112 |         page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  113 |       ).toBe(true);
  114 | 
  115 |       const continueButton = dialog.getByRole("button", { name: "Continue" });
  116 |       const cancelButton = dialog.getByRole("button", { name: "Cancel" });
  117 |       await expect(continueButton).toBeVisible();
  118 |       await expect(cancelButton).toBeVisible();
  119 | 
  120 |       // Measure final interactive dimensions, not the modal's entrance scale animation.
  121 |       await dialog.evaluate(async (element) => {
  122 |         await Promise.all(
  123 |           element.getAnimations({ subtree: true }).map((animation) => animation.finished),
  124 |         );
  125 |       });
  126 | 
  127 |       for (const control of [continueButton, cancelButton]) {
  128 |         const bounds = await control.boundingBox();
  129 |         expect(bounds).not.toBeNull();
  130 |         expect(bounds!.x).toBeGreaterThanOrEqual(0);
  131 |         expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
  132 |         expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height);
  133 |         expect(bounds!.height).toBeGreaterThanOrEqual(44);
  134 |       }
  135 | 
  136 |       await continueButton.click();
  137 |       await expect(dialog.getByRole("heading", { name: "Contribution rules" })).toBeVisible();
  138 |       await expect.poll(() =>
  139 |         page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  140 |       ).toBe(true);
  141 |       await dialog.getByRole("button", { name: "Back" }).click();
> 142 |       await expect(dialog.getByRole("heading", { name: "Group information" })).toBeVisible();
      |                                                                                ^ Error: expect(locator).toBeVisible() failed
  143 |     });
  144 |   });
  145 | }
  146 | 
```