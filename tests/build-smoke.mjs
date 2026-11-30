// 以建置產物測試本機 Node 靜態服務；刻意不連接任何 Supabase 專案。
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const origin = "http://127.0.0.1:3219";
const server = spawn(process.execPath, ["--import", "tsx", "server/index.ts"], {
  env: {
    ...process.env,
    PORT: "3219",
    APP_ORIGIN: origin,
    SUPABASE_URL: "",
    SUPABASE_PUBLISHABLE_KEY: "",
    TRYON_MODE: "demo",
    RECOMMENDATION_MODE: "demo",
  },
  stdio: "pipe",
});
let logs = "";
server.stdout.on("data", (b) => (logs += b));
server.stderr.on("data", (b) => (logs += b));
let browser;
try {
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try {
      ready = (await fetch(origin + "/api/health")).ok;
      if (ready) break;
    } catch {
      /* wait for owned server */
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.ok(ready, logs);
  const config = await (await fetch(origin + "/api/config")).json();
  assert.equal(config.configured, false);
  assert.equal(config.supabaseKey, "");
  assert.equal((await fetch(origin + "/.env")).status, 404);
  assert.equal((await fetch(origin + "/server/index.ts")).status, 404);
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await page.waitForURL(/\/auth\?redirect=%2Fmodel/);
  assert.equal(await page.getByRole("button", { name: "登入 衣拍即合" }).isDisabled(), true);
  await page.goto(origin + "/explore");
  await page.getByRole("heading", { name: /先試穿/ }).waitFor();
  await page
    .getByText("本機預覽 · 尚未連接 Supabase", { exact: false })
    .waitFor();
  await page.goto(origin + "/products/cloud-blazer");
  await page
    .getByRole("heading", { name: "雲感落肩西裝外套", exact: true })
    .waitFor();
  assert.equal(await page.locator("table tbody tr").count(), 3);
  await page.goto(origin + "/try-on?top=T02&skirt=S02&bag=B01");
  await page.getByRole("heading", { name: "你的風格，現在試穿。" }).waitFor();
  await page.getByRole("button", { name: "試穿奶油白羅紋上衣", exact: true }).waitFor({ state: "visible" });
  await page.waitForFunction(() => !document.querySelector('.studio-product')?.hasAttribute('disabled'));
  assert.equal(await page.locator(".studio-outfit").count(), 18);
  assert.equal(await page.locator(".studio-model-frame").getAttribute("data-outfit"), "T02_S02_B01.jpg");
  await page.getByRole("button", { name: "換上慢一點的日常", exact: true }).click();
  await page.getByRole("button", { name: "換上慢一點的日常", exact: true }).click();
  assert.equal(await page.locator(".studio-scan").count(), 0);
  const studioAsset = await fetch(origin + "/try-on/T02_S02_B01.jpg");
  assert.equal(studioAsset.status, 200);
  assert.match(studioAsset.headers.get("content-type"), /image\/jpeg/);
  await page.goto(origin + "/experience?capture=1");
  await page.waitForFunction(() => window.KIKI_EXPERIENCE?.renderAt && window.KIKI_EXPERIENCE_READY);
  await page.evaluate(async () => { await window.KIKI_EXPERIENCE_READY; await window.KIKI_EXPERIENCE.renderAt(46500); });
  assert.equal(await page.locator(".studio-model-frame").getAttribute("data-outfit"), "T03_S03_B01.jpg");
  assert.equal(await page.getByRole("meter", { name: "造型完整度", exact: true }).getAttribute("aria-valuenow"), "95");
  assert.equal(await page.getByRole("dialog", { name: "衣拍即合 穿搭助理", exact: true }).isVisible(), true);
  assert.equal((await fetch(origin + "/demo-model/side.jpg")).status, 200);
  await page.goto(origin + "/wardrobe");
  await page.waitForURL(/\/auth/);
  await page
    .getByText("先連接你的 Supabase 測試專案", { exact: true })
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "登入 衣拍即合" }).isDisabled(),
    true,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/explore");
  const nav = page.getByRole("navigation", { name: "手機底部導覽" });
  await nav.waitFor();
  assert.equal(await nav.getByRole("link").count(), 5);
  await nav.getByRole("link", { name: "AI 穿搭", exact: true }).click();
  await page.getByLabel("向穿搭助理描述需求").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS: 建置產物、桌機／手機動態頁面與底部導覽、未設定提示、私人頁面保護與秘密檔案拒絕存取。",
  );
} finally {
  await browser?.close();
  server.kill();
}
