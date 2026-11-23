import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { GeminiTryonAdapter } from "../server/gemini-tryon";
import { catalog } from "../shared/catalog";
import type { TryonInput } from "../server/tryon";

const profile = {
  user_id: "private-user-id",
  display_name: "PRIVATE-PROFILE-NAME",
  fit_preference: "微寬鬆" as const,
  personalize: true,
  external_ai_consent: true,
};
const configured = (t: TestContext) => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousModel = process.env.GEMINI_IMAGE_MODEL;
  process.env.GEMINI_API_KEY = "test-key-not-real";
  delete process.env.GEMINI_IMAGE_MODEL;
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    if (previousModel === undefined) delete process.env.GEMINI_IMAGE_MODEL;
    else process.env.GEMINI_IMAGE_MODEL = previousModel;
  });
};
const photo = () => sharp({
  create: { width: 576, height: 1024, channels: 3, background: "#c8b8a5" },
}).jpeg().toBuffer();
const output = () => sharp({
  create: { width: 576, height: 1024, channels: 3, background: "#e4e1d9" },
}).png().toBuffer();
async function input(): Promise<TryonInput> {
  return { photo: await photo(), product: catalog[0], size: "M", color: catalog[0].color, profile };
}
const payload = (data: string, mime_type = "image/png") => ({
  status: "completed",
  steps: [
    { type: "user_input", content: [{ type: "image", data: "not-output", mime_type: "image/png" }] },
    { type: "model_output", content: [{ type: "text", text: "Preview" }, { type: "image", data, mime_type }] },
  ],
});

test("Gemini 多圖改圖契約：兩張 raster 參考、人物保留提示、無私人文字或伺服器留存，解析 REST steps", async (t) => {
  configured(t);
  const generated = await output();
  let captured: Record<string, unknown> | undefined;
  const mock = t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(url), "https://generativelanguage.googleapis.com/v1beta/interactions");
    assert.equal(init?.method, "POST");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("x-goog-api-key"), "test-key-not-real");
    assert.equal(headers.get("Api-Revision"), "2026-05-20");
    assert.ok(init?.signal);
    captured = JSON.parse(String(init?.body));
    return Response.json(payload(generated.toString("base64")));
  });
  const result = await new GeminiTryonAdapter().generate(await input());
  assert.equal(mock.mock.calls.length, 1);
  assert.equal(captured?.model, "gemini-nano-banana-2.1");
  assert.equal(captured?.store, false);
  assert.deepEqual(captured?.response_format, {
    type: "image", mime_type: "image/png", aspect_ratio: "9:16", image_size: "1K",
  });
  const parts = captured?.input as Array<{ type: string; text?: string; mime_type?: string; data?: string }>;
  assert.equal(parts.length, 3);
  assert.match(parts[0].text!, /Preserve the person's exact face/);
  assert.match(parts[0].text!, /not a calibrated size simulation/);
  assert.equal(parts[1].mime_type, "image/jpeg");
  assert.equal(parts[2].mime_type, "image/png");
  assert.equal((await sharp(Buffer.from(parts[2].data!, "base64")).metadata()).format, "png");
  assert.doesNotMatch(JSON.stringify(captured), /PRIVATE-PROFILE-NAME|private-user-id/);
  const meta = await sharp(result).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, 576);
  assert.equal(meta.height, 1024);
});

test("Gemini 在未授權、未設金鑰、錯誤照片或非專案圖片時不會送出照片", async (t) => {
  configured(t);
  const call = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected network"); });
  const valid = await input();
  await assert.rejects(new GeminiTryonAdapter().generate({ ...valid, profile: { ...profile, external_ai_consent: false } }), /授權/);
  delete process.env.GEMINI_API_KEY;
  await assert.rejects(new GeminiTryonAdapter().generate(valid), /GEMINI_API_KEY/);
  process.env.GEMINI_API_KEY = "test-key-not-real";
  await assert.rejects(new GeminiTryonAdapter().generate({ ...valid, photo: Buffer.from("not an image") }), /無法讀取/);
  await assert.rejects(new GeminiTryonAdapter().generate({ ...valid, product: { ...valid.product, image: "/products/../../.env" } }), /專案內/);
  await assert.rejects(new GeminiTryonAdapter().generate({ ...valid, product: { ...valid.product, image: "https://example.com/garment.png" } }), /專案內/);
  await assert.rejects(new GeminiTryonAdapter().generate({ ...valid, color: "沒有參考圖的顏色" }), /對應商品實拍圖/);
  assert.equal(call.mock.calls.length, 0);
});

test("Gemini 錯誤、逾時及非圖片結果會報錯，不會降為 Demo 或抓取回傳網址", async (t) => {
  configured(t);
  const valid = await input();
  let response = Response.json({ error: { message: "test-key-not-real" } }, { status: 401 });
  const call = t.mock.method(globalThis, "fetch", async () => response);
  await assert.rejects(new GeminiTryonAdapter().generate(valid), (error: Error) => {
    assert.match(error.message, /授權失敗/);
    assert.doesNotMatch(error.message, /test-key-not-real/);
    return true;
  });
  response = Response.json({}, { status: 429 });
  await assert.rejects(new GeminiTryonAdapter().generate(valid), /額度不足|繁忙/);
  response = Response.json({ status: "in_progress", steps: [] });
  await assert.rejects(new GeminiTryonAdapter().generate(valid), /尚未完成/);
  response = Response.json({ status: "completed", steps: [{ type: "model_output", content: [{ type: "image", uri: "http://169.254.169.254/private" }] }] });
  const countBefore = call.mock.calls.length;
  await assert.rejects(new GeminiTryonAdapter().generate(valid), /沒有回傳可用/);
  assert.equal(call.mock.calls.length, countBefore + 1);
  call.mock.mockImplementation(async () => { throw new DOMException("Timeout", "TimeoutError"); });
  await assert.rejects(new GeminiTryonAdapter().generate(valid), /連線失敗或逾時/);
});

test("Gemini 拒絕損壞編碼、MIME 偽裝、過小或比例錯誤的生成圖片", async (t) => {
  configured(t);
  const valid = await input();
  let response = Response.json(payload("%%notbase64%%"));
  t.mock.method(globalThis, "fetch", async () => response);
  await assert.rejects(new GeminiTryonAdapter().generate(valid), /編碼不正確/);
  response = Response.json(payload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="576" height="1024"/>').toString("base64")));
  await assert.rejects(new GeminiTryonAdapter().generate(valid), /無法讀取或比例不正確/);
  const square = await sharp({ create: { width: 512, height: 512, channels: 3, background: "white" } }).png().toBuffer();
  response = Response.json(payload(square.toString("base64")));
  await assert.rejects(new GeminiTryonAdapter().generate(valid), /比例不正確/);
});

test("Gemini 逐段限制上游回應大小並取消過大的串流", async (t) => {
  configured(t);
  const valid = await input();
  let cancelled = false;
  let chunks = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (++chunks <= 28) controller.enqueue(new Uint8Array(1024 * 1024));
      else controller.close();
    },
    cancel() { cancelled = true; },
  });
  t.mock.method(globalThis, "fetch", async () => new Response(stream));
  await assert.rejects(new GeminiTryonAdapter().generate(valid), /圖片過大/);
  assert.equal(cancelled, true);
});
