import { createServer } from "node:http";
import { readFile, readdir, mkdir } from "node:fs/promises";
import { resolve, join, sep, extname } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const root = resolve("vestia");
const portraits = (await readdir(join(root, "img"))).filter((name) => /^T\d+_S\d+_(?:B\d+|00)\.jpg$/.test(name));
assert.equal(portraits.length, 18);
for (const file of portraits) {
  const meta = await sharp(join(root, "img", file)).metadata();
  assert.equal(meta.width, 576); assert.equal(meta.height, 1024); assert.equal(meta.format, "jpeg");
}
const app = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    const file = resolve(root, "." + (path === "/" ? "/index.html" : path));
    if (!file.startsWith(root + sep)) throw new Error("Outside root");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": { ".html": "text/html", ".jpg": "image/jpeg", ".png": "image/png" }[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((done) => app.listen(0, "127.0.0.1", done));
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${app.address().port}/`);
  await page.evaluate(() => window.VESTIA_READY);
  assert.equal(await page.locator(".outfit").count(), 18);
  assert.equal(await page.locator(".product.worn").count(), 2);
  assert.equal(await page.locator("#total").textContent(), "$216");
  await page.locator('[data-id="S02"]').click();
  await page.locator('[data-id="B01"]').click();
  assert.equal((await page.evaluate(() => window.VESTIA.getState())).file, "T01_S02_00.jpg");
  assert.match(await page.locator("#toast").textContent(), /Complete looks/);
  await page.locator('[data-id="T02"]').click();
  await page.locator('[data-id="B02"]').click();
  assert.equal((await page.evaluate(() => window.VESTIA.getState())).file, "T02_S02_B02.jpg");
  await page.locator('[data-id="T03"]').click();
  assert.equal((await page.evaluate(() => window.VESTIA.getState())).file, "T03_S02_00.jpg");
  await page.locator("#search").fill("linen");
  assert.equal(await page.locator(".product:visible").count(), 1);
  await page.locator("#search").fill("not-a-real-item");
  assert.equal(await page.locator("#empty-search").isVisible(), true);
  await page.locator("#reset").click();
  await page.locator('[data-category="bag"]').click();
  assert.equal(await page.locator(".product:visible").count(), 3);
  await page.locator('[data-look="2"]').click();
  assert.equal((await page.evaluate(() => window.VESTIA.getState())).file, "T03_S03_B03.jpg");
  assert.equal(await page.locator("#total").textContent(), "$452");
  await page.locator("#shop").click();
  assert.equal(await page.locator("#checkout").isVisible(), true);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#checkout").isVisible(), false);
  const expected = ["T01_S01_00.jpg", "T01_S02_00.jpg", "T02_S02_00.jpg", "T02_S02_B01.jpg", "T02_S02_B02.jpg", "T03_S03_B03.jpg", "T03_S03_B01.jpg", "T03_S03_B01.jpg"];
  for (let index = 0; index < expected.length; index++) {
    const state = await page.evaluate((time) => window.VESTIA.renderAt(time), index * 2000 + 1000);
    assert.equal(state.file, expected[index]);
    assert.equal(state.checkout, index === 7);
    assert.equal((await page.evaluate(() => window.VESTIA.getState())).available.includes(state.file), true);
  }
  await page.evaluate(() => window.VESTIA.renderAt(2400));
  assert.equal(await page.locator("#scan-line").isVisible(), true);
  assert.match(await page.locator('[data-outfit="T01_S02_00.jpg"]').evaluate((image) => image.style.clipPath), /^polygon/);
  assert.equal(await page.locator(".outfit").first().evaluate((image) => getComputedStyle(image).mixBlendMode), "normal");
  await page.evaluate(() => window.VESTIA.renderAt(0));
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  await mkdir(join(root, "qa"), { recursive: true });
  await page.screenshot({ path: join(root, "qa/showroom-initial.png") });
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(() => {
      const bounds = document.getElementById("canvas").getBoundingClientRect();
      return bounds.x >= -1 && bounds.y >= -1 && bounds.right <= innerWidth + 1 && bounds.bottom <= innerHeight + 1;
    });
    const bounds = await page.locator("#canvas").boundingBox();
    assert.ok(bounds.x >= -1 && bounds.y >= -1 && bounds.x + bounds.width <= viewport.width + 1 && bounds.y + bounds.height <= viewport.height + 1);
    assert.ok(Math.abs(bounds.width / bounds.height - 16 / 9) < 0.001);
  }
  assert.deepEqual(errors, []);
  console.log("PASS: 18 9:16 JPEGs, product search/categories, wearing state, valid/invalid combinations, automatic bag removal, totals, checkout, seven timeline actions, part reveal, normal blending and proportional viewport scaling.");
} finally {
  await browser.close();
  await new Promise((done) => app.close(done));
}
