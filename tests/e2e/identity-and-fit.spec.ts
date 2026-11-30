import { test, expect } from "@playwright/test";
import sharp from "sharp";

test("衣拍即合名稱與各尺寸圓點皆對齊分數刻度", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/products/cloud-blazer");
  await expect(page).toHaveTitle(/衣拍即合/);
  await expect(page.getByRole("link", { name: "衣拍即合 首頁" })).toBeVisible();
  if (info.project.name === "mobile") {
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      const header = await page.locator(".header-inner").boundingBox();
      expect(header!.x + header!.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
  }
  const analysis = page.locator(".fit-analysis");
  for (const size of ["S", "M", "L"]) {
    await page.locator(".size-options").getByRole("button", { name: size, exact: true }).click();
    await expect(analysis).toHaveAttribute("data-size", size);
    const points = await analysis.locator(".fit-analysis-row").evaluateAll(rows => {
      const axis = [...document.querySelectorAll(".fit-analysis-axis > span")];
      return rows.map(row => {
        const score = Number(row.getAttribute("data-score"));
        const marker = row.querySelector(".fit-analysis-marker")!;
        const point = marker.getBoundingClientRect();
        const tick = axis[score + 2].getBoundingClientRect();
        return { difference: Math.abs(point.x + point.width / 2 - (tick.x + tick.width / 2)), position: (marker as HTMLElement).style.getPropertyValue("--fit-position"), score };
      });
    });
    expect(points).toHaveLength(5);
    for (const point of points) {
      expect(point.difference).toBeLessThan(1);
      expect(point.position).toBe(`${(point.score + 2) * 25}%`);
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await analysis.locator(".fit-analysis-chart").screenshot({ path: `artifacts/fit-alignment-${info.project.name}.png`, style: ".header, .mobile-bottom-nav, .mobile-fitting-action, .skip-link { visibility: hidden !important; }" });
});

test("已上傳照片連動試穿間，同步後可重整、換裝與返回已保存穿搭", async ({ page, request }, info) => {
  const email = `identity-${info.project.name}-${Date.now()}@example.com`;
  const password = "StyleDemo2026!";
  const signup = await request.post("http://127.0.0.1:54329/auth/v1/signup", { data: { email, password } });
  expect(signup.ok()).toBe(true);
  const session = await signup.json();
  const source = `${session.user.id}/photos/identity.png`;
  const resultPath = `${session.user.id}/results/identity-test.webp`;
  const photo = await sharp({ create: { width: 600, height: 1000, channels: 3, background: "#a8b49b" } }).png().toBuffer();
  const auth = { Authorization: `Bearer ${session.access_token}`, "Content-Type": "image/png" };
  for (const path of [source, resultPath]) {
    const upload = await request.post(`http://127.0.0.1:54329/storage/v1/object/kiki-private/${path}`, { headers: auth, data: photo });
    expect(upload.ok()).toBe(true);
  }
  const model = await request.post("/api/models", { headers: { Authorization: auth.Authorization }, data: { body: { height: 165, weight: 58 }, source_path: source } });
  expect(model.status()).toBe(201);
  await page.route("**/api/config", async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), studioIdentityAvailable: true } });
  });
  const saved = new Map<string, Record<string, string>>();
  let submissions = 0;
  await page.route("**/api/studio/identity**", async route => {
    const req = route.request();
    const query = new URL(req.url()).searchParams;
    if (req.method() === "GET") {
      const file = `${query.get("top")}_${query.get("skirt")}_${query.get("bag")}.jpg`;
      await route.fulfill({ json: { result: saved.get(file) || null } });
    } else {
      const body = req.postDataJSON();
      expect(body.confirmed).toBe(true);
      expect(body.consent).toBe(true);
      const file = `${body.top}_${body.skirt}_${body.bag}.jpg`;
      const result = { type: "studio-identity", result_path: resultPath, source_path: source, outfit: file };
      saved.set(file, result); submissions++;
      await route.fulfill({ status: 201, json: result });
    }
  });
  await page.goto("/auth?redirect=%2Ftry-on");
  await page.getByLabel("電子郵件").fill(email);
  await page.getByLabel("密碼", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登入 衣拍即合" }).click();
  await expect(page).toHaveURL(/\/try-on$/);
  await expect(page.getByAltText("已連結的原始照片")).toBeVisible();
  await page.getByRole("button", { name: "同步照片臉孔到這套穿搭" }).click();
  const dialog = page.getByRole("dialog", { name: "同步你的照片臉孔" });
  const confirm = dialog.getByRole("button", { name: "確認並同步這套穿搭" });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("checkbox").check();
  await confirm.click();
  await expect(page.getByAltText(/^你的照片臉孔穿搭預覽/)).toBeVisible();
  await expect(page.locator(".studio-model-frame")).toHaveAttribute("data-identity", "personal");
  await page.reload();
  await expect(page.getByAltText(/^你的照片臉孔穿搭預覽/)).toBeVisible();
  expect(submissions).toBe(1);
  await page.getByRole("button", { name: "試穿鼠尾草亞麻襯衫", exact: true }).click();
  await expect(page.locator(".studio-model-frame")).toHaveAttribute("data-identity", "demo");
  await expect(page.getByRole("button", { name: "同步照片臉孔到這套穿搭" })).toBeEnabled();
  expect(submissions).toBe(1);
  await page.getByRole("button", { name: "重設穿搭", exact: true }).click();
  await expect(page.getByAltText(/^你的照片臉孔穿搭預覽/)).toBeVisible();
  await page.getByRole("button", { name: "查看這套穿搭", exact: true }).click();
  await expect(page.getByAltText("目前已同步臉孔的整套穿搭")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect(submissions).toBe(1);
  await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo({ top: 0, behavior: "instant" }); });
  await page.screenshot({ path: `artifacts/identity-layout-${info.project.name}.png`, fullPage: true });
});
