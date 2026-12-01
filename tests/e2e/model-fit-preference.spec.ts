import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { fits } from "../../shared/types";

const password = "StyleDemo2026!";
const supabase = "http://127.0.0.1:54329";

async function account(request: APIRequestContext, existingFit?: string | null) {
  const email = `model-fit-${crypto.randomUUID()}@example.com`;
  const signup = await request.post(`${supabase}/auth/v1/signup`, { data: { email, password } });
  expect(signup.ok()).toBe(true);
  const session = await signup.json();
  const headers = { Authorization: `Bearer ${session.access_token}`, apikey: "sb_publishable_e2e_only" };
  const profileUrl = `${supabase}/rest/v1/kiki_profiles?user_id=eq.${session.user.id}`;
  if (existingFit !== undefined) {
    expect((await request.post("/api/models", { headers, data: { body: { height: 168, weight: 60 } } })).status()).toBe(201);
    expect((await request.patch(profileUrl, { headers, data: { fit_preference: existingFit } })).ok()).toBe(true);
  }
  return { email, headers, profileUrl };
}

async function login(page: Page, email: string) {
  await page.goto("/auth?redirect=%2Fmodel");
  await page.getByLabel("電子郵件").fill(email);
  await page.getByLabel("密碼", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登入 衣拍即合" }).click();
  await expect(page).toHaveURL(/\/model$/);
}

test("建立時偏好不預選，補選後繼續；四種偏好皆能儲存、重入並帶入編輯", async ({ page, request }, info) => {
  const { email, headers, profileUrl } = await account(request);
  let generations = 0;
  page.on("request", req => { if (new URL(req.url()).pathname === "/api/models" && req.method() === "POST") generations++; });
  await login(page, email);
  await page.getByRole("button", { name: /手動輸入/ }).click();
  await page.getByLabel("身高", { exact: true }).fill("172");
  await page.getByLabel("體重", { exact: true }).fill("63");
  const group = page.getByRole("radiogroup", { name: "穿著偏好（必填）" });
  await expect(group.getByRole("radio")).toHaveCount(4);
  await expect(group.locator("input:checked")).toHaveCount(0);
  await page.getByRole("button", { name: "確認模特設定", exact: true }).click();
  await expect(group.getByRole("alert")).toHaveText("請選擇你的穿著偏好");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("身高", { exact: true })).toHaveValue("172");
  await expect(page.getByLabel("體重", { exact: true })).toHaveValue("63");
  expect(generations).toBe(0);
  await page.screenshot({ path: `artifacts/model-fit-required-${info.project.name}.png`, fullPage: true });

  for (const [index, fit] of fits.entries()) {
    if (index > 0) await page.getByRole("button", { name: "修改照片或資料" }).click();
    await group.getByRole("radio", { name: fit, exact: true }).check();
    await expect(group.locator("input:checked")).toHaveCount(1);
    await expect(group.getByRole("alert")).toHaveCount(0);
    await page.getByRole("button", { name: /手動輸入/ }).click();
    await page.getByRole("button", { name: "確認模特設定", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText(fit);
    if (index === 0) {
      await page.getByRole("button", { name: "確認並生成一張模特" }).click();
    } else {
      await page.getByRole("button", { name: "返回修改", exact: true }).click();
      await page.getByRole("button", { name: "只更新身形資料，不重新出圖" }).click();
    }
    await expect(page.locator(".model-saved-fit")).toHaveText(`穿著偏好：${fit}`);
    const profiles = await (await request.get(profileUrl, { headers })).json();
    expect(profiles[0].fit_preference).toBe(fit);
    await page.goto("/products");
    await page.goto("/model");
    await expect(page.locator(".model-saved-fit")).toHaveText(`穿著偏好：${fit}`);
    await page.getByRole("button", { name: "修改照片或資料" }).click();
    await expect(group.getByRole("radio", { name: fit, exact: true })).toBeChecked();
    await expect(page.getByLabel("身高", { exact: true })).toHaveValue("172");
    await expect(page.getByLabel("體重", { exact: true })).toHaveValue("63");
    await page.getByRole("button", { name: "返回已保存模特" }).click();
  }
  expect(generations).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test("編輯舊貼身偏好時帶入緊身並儲存為緊身", async ({ page, request }) => {
  const { email, headers, profileUrl } = await account(request, "貼身");
  await login(page, email);
  await expect(page.locator(".model-saved-fit")).toHaveText("穿著偏好：緊身");
  await page.getByRole("button", { name: "修改照片或資料" }).click();
  await expect(page.getByRole("radio", { name: "緊身", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "只更新身形資料，不重新出圖" }).click();
  await expect(page.getByRole("region", { name: "我的模特", exact: true })).toBeVisible();
  const profiles = await (await request.get(profileUrl, { headers })).json();
  expect(profiles[0].fit_preference).toBe("緊身");
});

for (const missing of [null, ""]) {
  test(`編輯未填偏好的舊分身（${missing === null ? "null" : "空值"}）必須補選後才能儲存或繼續`, async ({ page, request }) => {
    const { email } = await account(request, missing);
    await login(page, email);
    await page.getByRole("button", { name: "修改照片或資料" }).click();
    await page.getByLabel("身高", { exact: true }).fill("175");
    await page.getByLabel("體重", { exact: true }).fill("65");
    await page.getByRole("button", { name: "只更新身形資料，不重新出圖" }).click();
    await expect(page.locator("#model-fit-error")).toHaveText("請選擇你的穿著偏好");
    await page.getByRole("button", { name: "確認模特設定", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("身高", { exact: true })).toHaveValue("175");
    await expect(page.getByLabel("體重", { exact: true })).toHaveValue("65");
    await page.getByRole("radio", { name: "微寬鬆", exact: true }).check();
    await page.getByRole("button", { name: "只更新身形資料，不重新出圖" }).click();
    await expect(page.locator(".model-saved-fit")).toHaveText("穿著偏好：微寬鬆");
    await page.reload();
    await page.getByRole("button", { name: "修改照片或資料" }).click();
    await expect(page.getByRole("radio", { name: "微寬鬆", exact: true })).toBeChecked();
    await expect(page.getByLabel("身高", { exact: true })).toHaveValue("175");
  });
}
