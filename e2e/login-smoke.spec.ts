import {expect,test} from "@playwright/test";
test("sign-in screen renders while administrator authentication migration is pending",async({page})=>{
 await page.goto("/login");
 await expect(page.locator("form")).toBeVisible();
 await expect(page.locator('input[type="email"]')).toBeVisible();
 await expect(page.locator('input[type="password"]')).toBeVisible();
});
