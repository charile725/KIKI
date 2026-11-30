import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { handler } from "../server/index";
import { createSupabaseFixture } from "./fixtures/supabase";
import { saveAvatar } from "../src/lib/data";
import type { Avatar } from "../shared/types";

const listen = (server: Server) => new Promise<string>(resolve => server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
const close = (server: Server) => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));

test("個人分身試穿：沿用既有分身與整套商品、保存與快取、隔離帳號、不自動重送 AI 請求", async t => {
  const previous = { ...process.env };
  const fixture = createSupabaseFixture();
  const supabase = await listen(fixture.server);
  const app = createServer(handler);
  const origin = await listen(app);
  Object.assign(process.env, { SUPABASE_URL: supabase, SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_only", SUPABASE_SECRET_KEY: "sb_secret_studio_test", MODEL_MODE: "ai", MODEL_PROVIDER: "openai", OPENAI_API_KEY: "test-only" });
  const image = await sharp({ create: { width: 600, height: 1000, channels: 3, background: "#899d82" } }).png().toBuffer();
  const realFetch = globalThis.fetch;
  let providerCalls = 0;
  const providerRequests: FormData[] = [];
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).startsWith("https://api.openai.com/")) {
      providerCalls++;
      assert.equal(String(url), "https://api.openai.com/v1/images/edits");
      providerRequests.push(init!.body as FormData);
      return Response.json({ data: [{ b64_json: image.toString("base64") }] });
    }
    return realFetch(url, init);
  });
  try {
    const db = createClient(supabase, "sb_publishable_test_only", { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await db.auth.signUp({ email: "studio@example.com", password: "StyleDemo2026!" });
    assert.equal(error, null);
    const userId = data.user!.id;
    const source = `${userId}/photos/original.png`;
    fixture.files.set(source, image);
    const avatar = { id: randomUUID(), user_id: userId, height: 165, weight: 58, front_path: `${userId}/results/model.webp`, side_path: `${userId}/results/model.webp`, source_path: source as string | null };
    const modelImage = await sharp(image).tint("#ea9673").png().toBuffer();
    fixture.files.set(avatar.front_path, modelImage);
    fixture.tables.kiki_avatars.push(avatar);
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${data.session!.access_token}` };
    const look = { top: "T01", skirt: "S01", bag: "00" };
    const post = (body: unknown) => fetch(origin + "/api/studio/identity", { method: "POST", headers, body: JSON.stringify(body) });
    const get = () => fetch(`${origin}/api/studio/identity?${new URLSearchParams(look)}`, { headers });
    assert.equal((await fetch(origin + "/api/studio/identity")).status, 401);
    assert.equal((await post({ ...look, top: "../private", consent: true, confirmed: true })).status, 400);
    assert.equal((await post({ ...look, consent: false, confirmed: true })).status, 400);
    assert.equal((await post({ ...look, consent: true, confirmed: false })).status, 400);
    assert.equal((await get()).status, 200);
    assert.equal(providerCalls, 0);
    const response = await post({ ...look, consent: true, confirmed: true, request_id: randomUUID() });
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.type, "studio-identity");
    assert.equal(result.source_path, avatar.front_path);
    assert.equal(result.outfit, "T01_S01_00.jpg");
    assert.ok(result.result_path.startsWith(`${userId}/results/`));
    assert.equal((await sharp(fixture.files.get(result.result_path)!).metadata()).format, "webp");
    assert.equal(providerCalls, 1);
    assert.equal(providerRequests[0].getAll("image[]").length, 2);
    assert.deepEqual(Buffer.from(await (providerRequests[0].getAll("image[]")[0] as Blob).arrayBuffer()), modelImage);
    assert.match(String(providerRequests[0].get("prompt")), /user's already established full-body avatar/);
    assert.match(String(providerRequests[0].get("prompt")), /Copy IMAGE 2's exact clothing/);
    assert.match(String(providerRequests[0].get("prompt")), /body proportions/);
    assert.deepEqual((await (await get()).json()).result.result_path, result.result_path);
    const repeated = await post({ ...look, consent: true, confirmed: true, request_id: randomUUID() });
    assert.equal(repeated.status, 200);
    assert.equal((await repeated.json()).reused, true);
    assert.equal(providerCalls, 1);
    const changedLook = await fetch(`${origin}/api/studio/identity?top=T02&skirt=S01&bag=00`, { headers });
    assert.equal((await changedLook.json()).result, null);
    assert.equal(providerCalls, 1);
    // Updating the original photo alone must not change the already established avatar.
    avatar.source_path = null;
    assert.equal((await (await get()).json()).result.result_path, result.result_path);
    avatar.front_path = `${userId}/results/replacement.webp`;
    fixture.files.set(avatar.front_path, image);
    assert.equal((await (await get()).json()).result, null);
    avatar.front_path = `other-user/results/private.webp`;
    assert.equal((await post({ ...look, consent: true, confirmed: true })).status, 409);
    assert.equal(providerCalls, 1);
    const other = await db.auth.signUp({ email: "studio-other@example.com", password: "StyleDemo2026!" });
    const isolated = await fetch(`${origin}/api/studio/identity?${new URLSearchParams(look)}`, { headers: { Authorization: `Bearer ${other.data.session!.access_token}` } });
    assert.equal((await isolated.json()).result, null);
    await db.auth.signInWithPassword({ email: "studio@example.com", password: "StyleDemo2026!" });
    const updated = await saveAvatar(db, userId, { height: 165, weight: 58 }, "合身", false,
      { front: new Blob([Uint8Array.from(image)], { type: "image/png" }), side: null }, avatar as Avatar);
    assert.notEqual(updated.front_path, source);
    assert.equal(updated.source_path, updated.front_path);
    assert.equal((await (await get()).json()).result, null);
    assert.equal(providerCalls, 1);
  } finally {
    for (const key of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "MODEL_MODE", "MODEL_PROVIDER", "OPENAI_API_KEY"]) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
    await close(app); await close(fixture.server);
  }
});
