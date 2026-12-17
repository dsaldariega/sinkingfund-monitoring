# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: responsive-layout.spec.ts >> responsive layout at 1024px >> keeps the setup wizard usable without horizontal page overflow
- Location: e2e\responsive-layout.spec.ts:102:5

# Error details

```
Error: expect(received).toBeGreaterThanOrEqual(expected)

Expected: >= 44
Received:    40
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
            - button [disabled] [ref=e44] [cursor=pointer]:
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
                - paragraph [ref=e64]: Step 1 of 6
                - heading "Group Details" [level=3] [ref=e65]
              - paragraph [ref=e66]:
                - text: "Currency:"
                - strong [ref=e67]: PHP (₱)
            - generic [ref=e68]:
              - generic [ref=e69]:
                - generic [ref=e70]:
                  - text: Group Name
                  - textbox "Group Name" [active] [required] [ref=e71]:
                    - /placeholder: e.g. Community Sinking Fund
                    - text: Responsive Test Group
                - generic [ref=e72]:
                  - text: Group Notes (Optional)
                  - textbox "Group Notes (Optional)" [ref=e73]:
                    - /placeholder: Short note to identify this group
                - generic [ref=e74]:
                  - text: Maximum Number of Members
                  - spinbutton "Maximum Number of Members The most people who can join this group." [ref=e76]: "25"
                  - generic [ref=e77]: The most people who can join this group.
                - generic [ref=e78]:
                  - text: Total Available Shares
                  - spinbutton "Total Available Shares The total number of heads available to share among members." [ref=e80]: "40"
                  - generic [ref=e81]: The total number of heads available to share among members.
                - generic [ref=e82]:
                  - text: Starting Shares per Member
                  - spinbutton "Starting Shares per Member" [ref=e84]: "1"
                - generic [ref=e85]:
                  - text: Maximum shares per member
                  - spinbutton "Maximum shares per member Leave blank if there is no separate limit." [ref=e87]
                  - generic [ref=e88]: Leave blank if there is no separate limit.
                - generic [ref=e89]:
                  - text: How Are Shares Assigned?
                  - button "How Are Shares Assigned?" [ref=e91] [cursor=pointer]:
                    - generic [ref=e92]: Set heads for each member
                  - generic [ref=e95]: Choose whether you set each member’s heads separately or give everyone the same number.
              - paragraph [ref=e96]: Maximum Number of Members and head capacity are separate limits. For example, 30 members may share a pool of 50 heads.
          - generic [ref=e97]:
            - button "Cancel" [ref=e98] [cursor=pointer]
            - generic [ref=e101]:
              - generic [ref=e102]: Step 1 / 6
              - button "Continue" [ref=e103] [cursor=pointer]
    - contentinfo [ref=e106]:
      - generic [ref=e107]:
        - paragraph [ref=e108]: © 2026 Sinking Fund Monitoring
        - navigation "Legal information" [ref=e109]:
          - link "Privacy Policy" [ref=e110] [cursor=pointer]:
            - /url: /privacy-policy
          - link "Terms of Service" [ref=e111] [cursor=pointer]:
            - /url: /terms-of-service
  - generic [ref=e114]:
    - generic [ref=e115]: Drag to move the badge to another corner. To move it with a keyboard, open Preferences and choose Position.
    - button "Open Next.js Dev Tools" [ref=e118]
  - alert [ref=e122]
```

# Test source

```ts
  33  | 
  34  |     test("uses the expected viewport orientation without forcing rotation", async ({ page }) => {
  35  |       const isLandscape = viewport.width > viewport.height;
  36  |       await page.goto("/dashboard");
  37  |       await expect.poll(() =>
  38  |         page.evaluate(() => window.matchMedia("(orientation: landscape)").matches),
  39  |       ).toBe(isLandscape);
  40  |       await expect.poll(() =>
  41  |         page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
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
> 133 |         expect(bounds!.height).toBeGreaterThanOrEqual(44);
      |                                ^ Error: expect(received).toBeGreaterThanOrEqual(expected)
  134 |       }
  135 | 
  136 |       await continueButton.click();
  137 |       await expect(dialog.getByRole("heading", { name: "Contribution rules" })).toBeVisible();
  138 |       await expect.poll(() =>
  139 |         page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  140 |       ).toBe(true);
  141 |       await dialog.getByRole("button", { name: "Back" }).click();
  142 |       await expect(dialog.getByRole("heading", { name: "Group information" })).toBeVisible();
  143 |     });
  144 |   });
  145 | }
  146 | 
```