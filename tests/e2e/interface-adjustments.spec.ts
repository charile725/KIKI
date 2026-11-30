import { test, expect, type Page, type APIRequestContext } from "@playwright/test";

const password = "StyleDemo2026!";
async function account(request: APIRequestContext, suffix: string, model = true) {
  const email = `interface-${suffix}-${Date.now()}@example.com`;
  const response = await request.post("http://127.0.0.1:54329/auth/v1/signup", { data: { email, password } });
  expect(response.ok()).toBe(true);
  const session = await response.json();
  const headers = { Authorization: `Bearer ${session.access_token}`, apikey: "sb_publishable_e2e_only" };
  if (model) expect((await request.post("/api/models", { headers, data: { body: { height: 168, weight: 60, chest: 92 } } })).status()).toBe(201);
  return { email, session, headers };
}
async function login(page: Page, email: string, destination: string) {
  await page.goto(`/auth?redirect=${encodeURIComponent(destination)}`);
  await page.getByLabel("電子郵件").fill(email);
  await page.getByLabel("密碼", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登入 衣拍即合" }).click();
  await expect(page).toHaveURL(destination);
}

test("共用導覽：衣櫃 → 我的模特 → 選品、左上功能選單與頁尾", async ({ page, request }, info) => {
  const { email } = await account(request, `navigation-${info.project.name}`);
  await login(page, email, "/wardrobe");
  const mobile = info.project.name === "mobile";
  const nav = page.locator(mobile ? ".mobile-bottom-nav" : ".desktop-primary-nav");
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link")).toHaveText(["首頁", "選品", "AI 穿搭", "我的模特", "衣櫃"]);
  for (const label of ["衣櫃", "我的模特", "選品"]) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
    if (label === "我的模特") {
      await expect(page.getByRole("heading", { name: "你的模特，準備好了。" })).toBeVisible();
      await page.screenshot({ path: `artifacts/interface-model-${info.project.name}.png` });
    }
  }
  if (!mobile) await expect(page.locator(".mobile-bottom-nav")).toBeHidden();
  const bounds = await nav.boundingBox();
  if (mobile) expect(bounds!.y + bounds!.height).toBeCloseTo((await page.viewportSize())!.height, 0);
  else expect(bounds!.y).toBeLessThan(150);
  const menu = page.getByRole("navigation", { name: "功能選單" });
  await expect(menu).toHaveCount(0);
  const links = ["探索商品", "示範試穿間", "AI 分身工作室 NEW", "我的衣櫃"];
  const destinations = [/\/products$/, /\/try-on$/, /\/model$/, /\/wardrobe$/];
  for (let index = 0; index < links.length; index++) {
    await page.getByRole("button", { name: "開啟選單", exact: true }).click();
    await expect(menu.getByRole("link")).toHaveText(links);
    const toggle = await page.getByRole("button", { name: "關閉選單" }).boundingBox();
    const brand = await page.getByRole("link", { name: "衣拍即合 首頁" }).boundingBox();
    expect(toggle!.x + toggle!.width).toBeLessThanOrEqual(brand!.x);
    await menu.getByRole("link").nth(index).click();
    await expect(page).toHaveURL(destinations[index]);
    await expect(menu).toHaveCount(0);
  }
  await page.getByRole("button", { name: "開啟選單" }).click();
  await page.getByRole("button", { name: "關閉選單" }).click();
  await expect(menu).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator("footer .footer-links")).toHaveCount(0);
  await expect(page.locator("footer a")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo({ top: 0, behavior: "instant" }); });
  await page.getByRole("button", { name: "開啟選單" }).click();
  await page.screenshot({ path: `artifacts/interface-navigation-${info.project.name}.png` });
});

test("無照片帳號可用預設模特完成整套換裝，建立分身為選用入口", async ({ page, request }, info) => {
  const { email } = await account(request, `no-photo-${info.project.name}`, false);
  await login(page, email, "/model");
  const entry = page.getByRole("region", { name: "免照片試穿" });
  await expect(entry).toContainText("建立我的分身是選用功能");
  await entry.screenshot({ path: `artifacts/interface-model-no-photo-${info.project.name}.png` });
  await entry.getByRole("link", { name: "使用預設虛擬模特試穿" }).click();
  await expect(page).toHaveURL(/\/try-on$/);
  await expect(page.locator("#studio-identity")).toContainText("先用預設模特，自由試搭。");
  await expect(page.getByRole("button", { name: "用我的分身試穿", exact: true })).toHaveCount(0);
  await expect(page.locator("#studio-identity").getByRole("link", { name: "建立我的分身", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "換上午後的柔光", exact: true }).click();
  await page.getByRole("button", { name: "試穿墨黑半月包", exact: true }).click();
  await expect(page.locator(".studio-model-frame")).toHaveAttribute("data-outfit", "T03_S03_B02.jpg");
  await expect(page.locator(".studio-model-frame")).toHaveAttribute("data-identity", "demo");
  await page.getByRole("button", { name: "查看這套穿搭", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("墨黑半月包");
  await expect(page.getByRole("dialog").getByAltText("目前的整套穿搭")).toHaveAttribute("src", "/try-on/T03_S03_B02.jpg");
  await expect(page.locator("body")).not.toContainText(/臉孔|同步照片/);
  await page.screenshot({ path: `artifacts/interface-no-photo-${info.project.name}.png`, fullPage: true });
});

test("舊貼身偏好自動顯示緊身，編輯、尺寸分析與推薦沿用同一設定", async ({ page, request }, info) => {
  const { email, session, headers } = await account(request, `legacy-fit-${info.project.name}`);
  const old = await request.patch(`http://127.0.0.1:54329/rest/v1/kiki_profiles?user_id=eq.${session.user.id}`, { headers, data: { fit_preference: "貼身", personalize: true } });
  expect(old.ok()).toBe(true);
  await login(page, email, "/wardrobe");
  await expect(page.locator(".avatar-stats")).toContainText("緊身");
  await expect(page.locator(".avatar-stats")).not.toContainText("貼身");
  if (info.project.name === "mobile") await page.locator(".wardrobe-settings summary").click();
  const choices = page.locator(".preference-buttons");
  await expect(choices.getByRole("button")).toHaveText(["緊身", "合身", "微寬鬆", "Oversized"]);
  await expect(choices.getByRole("button", { name: "緊身", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("緊身｜衣服貼著身體，能看出身形線條。", { exact: true })).toBeVisible();
  await expect(page.getByText("合身｜衣服順著身形，還留有一點活動空間。", { exact: true })).toBeVisible();
  for (const fit of ["合身", "緊身"]) {
    await choices.getByRole("button", { name: fit, exact: true }).click();
    await page.getByRole("button", { name: "儲存偏好與授權" }).click();
    await expect(page.locator(".avatar-stats")).toContainText(fit);
  }
  await page.reload();
  await expect(page.locator(".avatar-stats")).toContainText("緊身");
  await page.goto("/products/sculpt-top");
  await expect(page.locator(".fit-analysis")).toHaveAttribute("data-preference", "緊身");
  await expect(page.locator(".fit-analysis-context")).toContainText("緊身");
  // The product's original 貼身 label must be preserved.
  await expect(page.locator(".fit-analysis-details")).toContainText("商品標示貼身，比較偏好為緊身");
  await page.goto("/products?agent=1");
  await expect(page.locator(".agent-context")).toContainText("已授權參考：緊身");
  await page.getByLabel("向穿搭助理描述需求").fill("請推薦上衣");
  await page.getByRole("button", { name: "送出穿搭需求" }).click();
  await expect(page.locator(".style-agent")).toContainText("你偏好的緊身");
  await page.screenshot({ path: `artifacts/interface-fit-${info.project.name}.png`, fullPage: true });
});
