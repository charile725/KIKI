import { test, expect } from "@playwright/test";

test("KIKI 原生試穿間：換裝、無圖提示、深連結和穿搭清單", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/explore");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "立即體驗虛擬換裝", exact: true }).click();
  await expect(page).toHaveURL(/\/try-on$/);
  await page.goto("/products");
  await page
    .getByRole("link", { name: "試穿慢一點的日常", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "你的風格，現在試穿。" }),
  ).toBeVisible();
  const stage = page.locator(".studio-model-frame");
  await expect(
    page.getByRole("button", { name: "試穿奶油白羅紋上衣", exact: true }),
  ).toBeEnabled();
  await expect(stage).toHaveAttribute("data-outfit", "T02_S02_B02.jpg");
  await page
    .getByRole("button", { name: "試穿奶油白羅紋上衣", exact: true })
    .click();
  await expect(stage).toHaveAttribute("data-outfit", "T01_S02_00.jpg");
  await page
    .getByRole("button", { name: "試穿焦糖日常手提包", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("先選一套");
  await expect(stage).toHaveAttribute("data-outfit", "T01_S02_00.jpg");
  await page
    .getByRole("button", { name: "換上午後的柔光", exact: true })
    .click();
  await page
    .getByRole("button", { name: "試穿焦糖日常手提包", exact: true })
    .click();
  await expect(stage).toHaveAttribute("data-outfit", "T03_S03_B01.jpg");
  await expect(page.getByTestId("studio-total")).toHaveText("NT$ 5,940");
  await expect(
    page.getByRole("button", { name: "試穿焦糖日常手提包", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(stage).toHaveAttribute("data-outfit", "T03_S03_B01.jpg");
  await expect(
    page.getByRole("button", { name: "重設穿搭", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "查看這套穿搭", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("尚未提供結帳");
  await expect(dialog).toContainText("NT$ 5,940");
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await page.getByLabel("搜尋試穿單品").fill("亞麻");
  await expect(page.locator(".studio-product")).toHaveCount(1);
  await page.getByLabel("搜尋試穿單品").fill("");
  await expect(page.locator(".studio-product")).toHaveCount(9);
  await page.getByRole("button", { name: "移除包包", exact: true }).click();
  await expect(stage).toHaveAttribute("data-outfit", "T03_S03_00.jpg");
  await page.getByRole("button", { name: "重設穿搭", exact: true }).click();
  await expect(stage).toHaveAttribute("data-outfit", "T01_S01_00.jpg");
  await expect(page.locator(".studio-scan")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    await page
      .locator(".studio-outfit")
      .first()
      .evaluate((el) => getComputedStyle(el).mixBlendMode),
  ).toBe("normal");
  await page.evaluate(() => {
    (document.activeElement as HTMLElement)?.blur();
    window.scrollTo(0, 0);
  });
  await page.screenshot({
    path: `test-results/kiki-studio-${testInfo.project.name}.png`,
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("試穿間載入失敗可重試，無效組合有預設圖", async ({ page }) => {
  await page.route("**/try-on/T01_S01_00.jpg", (route) => route.abort());
  await page.goto("/try-on?top=unknown&skirt=S02&bag=B03");
  await expect(page.getByRole("alert")).toContainText("穿搭圖載入失敗");
  await expect(
    page.getByRole("button", { name: "試穿奶油白羅紋上衣", exact: true }),
  ).toBeDisabled();
  await page.unroute("**/try-on/T01_S01_00.jpg");
  await page.getByRole("button", { name: "重新載入", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "試穿奶油白羅紋上衣", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".studio-model-frame")).toHaveAttribute(
    "data-outfit",
    "T01_S01_00.jpg",
  );
});

test("換裝示範依序使用有效組合，結束可繼續手動試穿", async ({ page }) => {
  await page.goto("/try-on");
  await expect(
    page.getByRole("button", { name: "看 16 秒換裝示範", exact: true }),
  ).toBeEnabled();
  await page.clock.install();
  await page
    .getByRole("button", { name: "看 16 秒換裝示範", exact: true })
    .click();
  const stage = page.locator(".studio-model-frame");
  await page.clock.fastForward(2100);
  await expect(stage).toHaveAttribute("data-outfit", "T01_S02_00.jpg");
  await page.clock.fastForward(4000);
  await expect(stage).toHaveAttribute("data-outfit", "T02_S02_B01.jpg");
  await page.clock.fastForward(8000);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(stage).toHaveAttribute("data-outfit", "T03_S03_B01.jpg");
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "試穿墨黑半月包", exact: true })
    .click();
  await page.clock.fastForward(4000);
  await expect(stage).toHaveAttribute("data-outfit", "T03_S03_B02.jpg");
  await expect(page.getByRole("dialog")).not.toBeVisible();
});
