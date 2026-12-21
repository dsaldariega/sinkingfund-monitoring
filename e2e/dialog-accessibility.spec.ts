import { expect, test } from "@playwright/test";

for (const viewport of [{ width: 375, height: 812 }, { width: 1280, height: 800 }]) {
  test(`setup and confirmation keep focus on the top dialog at ${viewport.width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await page.goto("/dashboard");
    const open = page.getByRole("button", { name: "New Sinking Fund Group" });
    const overflow = () => page.evaluate(() => document.body.style.overflow);
    const before = await overflow();
    await open.press("Enter");
    const wizard = page.getByRole("dialog", { name: "Create Sinking Fund Group" });
    const name = wizard.getByRole("textbox", { name: "Group Name" });
    await expect(name).toBeFocused();
    expect(await overflow()).toBe("hidden");
    await expect(page.locator("main")).toHaveAttribute("inert", "");
    const next = wizard.getByRole("button", { name: "Continue" });
    const close = wizard.getByRole("button", { name: "Close group setup" });
    await next.focus();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(next).toBeFocused();

    await name.fill("Focus test");
    for (let step = 0; step < 4; step++) await next.click();
    const create = wizard.getByRole("button", { name: "Create group" });
    await create.press("Enter");
    const confirmation = page.getByRole("dialog", { name: "Create this Sinking Fund Group?" });
    const dismiss = confirmation.getByRole("button", { name: "Close dialog" });
    await expect(dismiss).toBeFocused();
    await expect(wizard.locator("..")).toHaveAttribute("inert", "");
    await create.evaluate((button) => button.focus());
    await expect(dismiss).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(confirmation.getByRole("button", { name: "Create group" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(confirmation).toHaveCount(0);
    await expect(create).toBeFocused();
    expect(await overflow()).toBe("hidden");
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
    await expect(page.locator("main")).not.toHaveAttribute("inert", "");
    expect(await overflow()).toBe(before);
  });
}
