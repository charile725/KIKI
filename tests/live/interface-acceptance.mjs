// Explicit opt-in: this production acceptance run creates temporary accounts and one paid try-on.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { chromium, expect, devices } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

if (process.env.RUN_LIVE_UI_ACCEPTANCE !== "1") throw new Error("Set RUN_LIVE_UI_ACCEPTANCE=1 to run the live acceptance check.");
const origin = "https://ai-sale-alpha.vercel.app";
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const accounts = [];
const report = { origin, checks: [], generated: false };
const browser = await chromium.launch({ channel: "chrome" });
const checked = (result) => { if (result.error) throw result.error; return result.data; };
async function account(label) {
  const email = `kiki-acceptance-${randomUUID()}@example.com`;
  const password = `Kiki-${randomUUID()}!`;
  const { user } = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: label } }));
  const value = { id: user.id, email, password, paths: [] };
  accounts.push(value);
  return value;
}
async function login(page, user, path) {
  await page.goto(`${origin}/auth?redirect=${encodeURIComponent(path)}`);
  await page.getByLabel("電子郵件").fill(user.email);
  await page.getByLabel("密碼", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "登入 衣拍即合" }).click();
  await expect(page).toHaveURL(new RegExp(path.replace("?", "\\?") + "$"), { timeout: 30000 });
}
try {
  await mkdir("artifacts", { recursive: true });
  const empty = await account("免照片驗收");
  const personal = await account("分身驗收");
  const avatarPath = `${personal.id}/results/acceptance-model.webp`;
  const image = await sharp(await readFile("public/try-on/model.jpg")).webp().toBuffer();
  checked(await admin.storage.from("kiki-private").upload(avatarPath, image, { contentType: "image/webp" }));
  personal.paths.push(avatarPath);
  // Established avatar uses the project's existing synthetic adult model; no real person's photo is sent.
  checked(await admin.from("kiki_avatars").insert({ user_id: personal.id, front_path: avatarPath, side_path: avatarPath, source_path: null, height: 168, weight: 60, chest: 92 }));
  checked(await admin.from("kiki_profiles").update({ fit_preference: "貼身", personalize: true }).eq("user_id", personal.id));
  assert.equal(checked(await admin.from("kiki_profiles").select("fit_preference").eq("user_id", personal.id).single()).fit_preference, "緊身");
  const targetDevices = process.env.LIVE_UI_DEVICES === "mobile" ? [true] : [false, true];
  for (const mobile of targetDevices) {
    const label = mobile ? "mobile" : "desktop";
    const context = await browser.newContext(mobile ? { ...devices["iPhone 13"] } : { viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    await login(page, empty, "/try-on");
    await page.getByRole("button", { name: "換上午後的柔光", exact: true }).click();
    await page.getByRole("button", { name: "試穿墨黑半月包", exact: true }).click();
    await expect(page.locator(".studio-model-frame")).toHaveAttribute("data-outfit", "T03_S03_B02.jpg");
    await page.getByRole("button", { name: "查看這套穿搭", exact: true }).click();
    await expect(page.getByRole("dialog").getByAltText("目前的整套穿搭")).toHaveAttribute("src", "/try-on/T03_S03_B02.jpg");
    await page.keyboard.press("Escape");
    await page.screenshot({ path: `artifacts/live-default-${label}.png` });
    await page.getByRole("button", { name: "登出", exact: true }).click();
    await login(page, personal, "/wardrobe");
    await expect(page.locator(".avatar-stats")).toContainText("緊身");
    const nav = page.locator(mobile ? ".mobile-bottom-nav" : ".desktop-primary-nav");
    for (const item of ["衣櫃", "我的模特", "選品"]) {
      await nav.getByRole("link", { name: item, exact: true }).click();
      await expect(nav.getByRole("link", { name: item, exact: true })).toHaveAttribute("aria-current", "page");
      if (item === "我的模特") await expect(page.getByRole("heading", { name: "你的模特，準備好了。" })).toBeVisible();
    }
    for (const [name, target] of [["探索商品", "/products"], ["示範試穿間", "/try-on"], ["AI 分身工作室", "/model"], ["我的衣櫃", "/wardrobe"]]) {
      await page.getByRole("button", { name: "開啟選單" }).click();
      const menu = page.getByRole("navigation", { name: "功能選單" });
      await expect(menu.getByRole("link")).toHaveText(["探索商品", "示範試穿間", "AI 分身工作室 NEW", "我的衣櫃"]);
      await menu.getByRole("link", { name: new RegExp(name) }).click();
      await expect(page).toHaveURL(new RegExp(target + "$"));
      await expect(menu).toHaveCount(0);
      await expect(page.locator("#main h1").first()).toBeVisible({ timeout: 30000 });
    }
    await page.locator("footer").scrollIntoViewIfNeeded();
    assert.equal(await page.locator("footer .footer-links").count(), 0);
    await page.goto(`${origin}/try-on?top=T03&skirt=S03&bag=B02`);
    if (!report.generated) {
      await page.getByRole("button", { name: "用我的分身試穿", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "用我的分身試穿", exact: true });
      await expect(dialog.getByRole("button", { name: "確認並試穿這套搭配" })).toBeDisabled();
      await dialog.getByRole("checkbox").check();
      const submitted = page.waitForRequest(request => request.url().endsWith("/api/studio/identity") && request.method() === "POST", { timeout: 30000 });
      await dialog.getByRole("button", { name: "確認並試穿這套搭配" }).click();
      const data = (await submitted).postDataJSON();
      assert.deepEqual({ top: data.top, skirt: data.skirt, bag: data.bag }, { top: "T03", skirt: "S03", bag: "B02" });
      console.log("Live try-on submitted for the synthetic test avatar; waiting for preview.");
    }
    await expect(page.getByAltText(/^我的分身試穿預覽/)).toBeVisible({ timeout: 300000 });
    report.generated = true;
    await expect(page.getByAltText(/^我的分身試穿預覽/)).toHaveAttribute("alt", /陶土方領針織衫.*香檳緞面長裙.*墨黑半月包/);
    await expect(page.locator("body")).not.toContainText(/臉孔|同步照片|已連結你上傳的照片/);
    await page.getByAltText(/^我的分身試穿預覽/).screenshot({ path: `artifacts/live-personal-result-${label}.png` });
    await page.screenshot({ path: `artifacts/live-personal-${label}.png` });
    report.checks.push({ device: label, navigation: true, menu: true, noPhotoTryon: true, personalTryon: true, preference: true });
    await context.close();
    console.log(`${label}: all live acceptance checks passed.`);
  }
} finally {
  await browser.close();
  for (const user of accounts) {
    const listing = checked(await admin.storage.from("kiki-private").list(`${user.id}/results`, { limit: 100 }));
    const paths = [...new Set([...user.paths, ...listing.map(item => `${user.id}/results/${item.name}`)])];
    if (paths.length) checked(await admin.storage.from("kiki-private").remove(paths));
    checked(await admin.auth.admin.deleteUser(user.id));
  }
  report.temporaryAccountsRemoved = true;
  await writeFile("artifacts/live-interface-report.json", JSON.stringify(report, null, 2));
}
