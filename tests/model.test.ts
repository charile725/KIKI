import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { handler } from "../server/index";
import { createSupabaseFixture } from "./fixtures/supabase";
import { generateModel } from "../server/model";

const listen = (server: Server) => new Promise<string>((resolve) => server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
const close = (server: Server) => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));

test("模特 API：登入保護、照片歸屬、輸入驗證、真實圖片保存與生成失敗保留既有模特", async () => {
  const fixture = createSupabaseFixture();
  const supabase = await listen(fixture.server);
  const app = createServer(handler);
  const origin = await listen(app);
  const previous = { ...process.env };
  process.env.SUPABASE_URL = supabase;
  process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_only";
  process.env.MODEL_MODE = "demo";
  try {
    assert.equal((await fetch(origin + "/api/models", { method: "POST" })).status, 401);
    const db = createClient(supabase, "sb_publishable_test_only", { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.auth.signUp({ email: "model@example.com", password: "KikiDemo2026!" });
    assert.equal(error, null);
    const post = (body: unknown) => fetch(origin + "/api/models", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session!.access_token}` }, body: JSON.stringify(body) });
    const body = { height: 168, weight: 60 };
    assert.equal((await post({ body: { height: 0, weight: 60 } })).status, 400);
    assert.equal((await post({ body, source_path: "other-user/photos/front.jpg" })).status, 400);
    assert.equal((await post({ body, source_path: `${data.user!.id}/photos/../private.jpg` })).status, 400);
    const manual = await post({ body });
    assert.equal(manual.status, 201);
    const result = await manual.json();
    assert.equal(result.mode, "demo");
    assert.equal(result.avatar.height, 168);
    assert.ok(result.avatar.front_path.startsWith(data.user!.id + "/results/"));
    const generated = fixture.files.get(result.avatar.front_path)!;
    const meta = await sharp(generated).metadata();
    assert.equal(meta.format, "webp");
    assert.equal(meta.width, 720);
    assert.equal(meta.height, 1280);
    const photoPath = `${data.user!.id}/photos/front.jpg`;
    fixture.files.set(photoPath, await sharp({ create: { width: 600, height: 900, channels: 3, background: "#899d82" } }).jpeg().toBuffer());
    const photographed = await post({ body, source_path: photoPath });
    assert.equal(photographed.status, 201);
    const saved = (await photographed.json()).avatar;
    assert.notEqual(saved.front_path, result.avatar.front_path);
    assert.equal(fixture.tables.kiki_avatars.length, 1);
    process.env.MODEL_MODE = "ai";
    delete process.env.GEMINI_API_KEY;
    assert.equal((await post({ body, consent: false })).status, 400);
    assert.equal((await post({ body, consent: true, confirmed: true })).status, 503);
    assert.equal(fixture.tables.kiki_avatars[0].front_path, saved.front_path);
  } finally {
    for (const key of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "MODEL_MODE", "GEMINI_API_KEY"]) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
    await close(app);
    await close(fixture.server);
  }
});

test("AI 模特生成：照片參考與純身形輸入都使用真實生成契約，失敗不降級預覽", async (t) => {
  const oldMode = process.env.MODEL_MODE;
  const oldKey = process.env.GEMINI_API_KEY;
  process.env.MODEL_MODE = "ai";
  process.env.GEMINI_API_KEY = "test-only";
  t.after(() => {
    if (oldMode === undefined) delete process.env.MODEL_MODE; else process.env.MODEL_MODE = oldMode;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey;
  });
  const photo = await sharp({ create: { width: 576, height: 1024, channels: 3, background: "#899d82" } }).png().toBuffer();
  const inputs: Array<Array<{ type: string; text?: string }>> = [];
  const mock = t.mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
    const request = JSON.parse(String(init?.body));
    assert.equal(request.store, false);
    inputs.push(request.input);
    return Response.json({ status: "completed", steps: [{ type: "model_output", content: [{ type: "image", mime_type: "image/png", data: photo.toString("base64") }] }] });
  });
  await assert.rejects(generateModel({ height: 165, weight: 58 }, null, false), /同意/);
  assert.equal(inputs.length, 0);
  assert.equal((await sharp(await generateModel({ height: 165, weight: 58 }, null, true)).metadata()).format, "webp");
  await generateModel({ height: 165, weight: 58 }, photo, true);
  assert.equal(inputs[0].length, 1);
  assert.match(inputs[0][0].text!, /anonymous photorealistic adult/);
  assert.equal(inputs[1].length, 2);
  assert.match(inputs[1][0].text!, /Preserve the same face/);
  mock.mock.mockImplementation(async () => Response.json({}, { status: 429 }));
  await assert.rejects(generateModel({ height: 165, weight: 58 }, photo, true), /額度不足|繁忙/);
});
