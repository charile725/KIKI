import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { catalog } from "../shared/catalog.js";
import type { Avatar, Product, Profile, Tryon } from "../shared/types.js";
import { recommendationSchema, registrationSchema, tryonSchema } from "../shared/validation.js";
import { recommend } from "./recommend.js";
import { getTryonAdapter } from "./tryon.js";
import { generateModel, modelMode, modelSchema, modelSettings, requireModelService } from "./model.js";
import { randomUUID } from "node:crypto";
import { ServiceError } from "./service-error.js";
import { fingerprint, imageHash, runGeneration, readGeneration, findGeneration, findGenerationByFingerprint, clearGenerationHistory } from "./generation-jobs.js";
import { garmentImage, openAIImageSettings } from "./openai-image.js";
import { generateStudioIdentity, studioIdentityInput, studioIdentitySchema, studioIdentitySource } from "./studio-identity.js";
import { studioFile } from "../shared/studio.js";

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function configured() {
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || "";
  if (!process.env.SUPABASE_URL || !key || key.startsWith("sb_secret_"))
    return false;
  if (key.startsWith("sb_publishable_")) return true;
  try {
    return (
      JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString())
        .role === "anon"
    );
  } catch {
    return false;
  }
}
function instantSignup() {
  return configured() && !!process.env.SUPABASE_SECRET_KEY?.startsWith("sb_secret_");
}
function client(token?: string): SupabaseClient {
  if (!configured())
    throw new HttpError(
      503,
      "尚未連接 Supabase，請依 README 設定測試專案與 .env。",
    );
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      global: token
        ? { headers: { Authorization: `Bearer ${token}` } }
        : undefined,
    },
  );
}
function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(data));
}
async function json(req: IncomingMessage) {
  if (!req.headers["content-type"]?.startsWith("application/json"))
    throw new HttpError(415, "需要 JSON 格式的請求。");
  // Vercel may have consumed the stream and exposed JSON through req.body.
  if ("body" in req) {
    let body: unknown;
    try {
      body = req.body;
    } catch {
      throw new HttpError(400, "無效的 JSON。");
    }
    if (body !== undefined) {
      if (Buffer.byteLength(JSON.stringify(body)) > 16_384)
        throw new HttpError(413, "請求內容過大。");
      return body;
    }
  }
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16_384) throw new HttpError(413, "請求內容過大。");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new HttpError(400, "無效的 JSON。");
  }
}
async function authenticated(req: IncomingMessage) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new HttpError(401, "請先登入帳號。");
  const db = client(token);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "登入已過期，請重新登入。");
  return { db, user: data.user };
}
function check(error: { message: string } | null) {
  if (error)
    throw new HttpError(
      503,
      "Supabase 資料存取失敗，請確認 Migration、Storage 與 RLS 已完成設定。",
    );
}
const active = new Set<string>();
const rates = new Map<string, { count: number; expires: number }>();
function rate(user: string) {
  const now = Date.now();
  if (rates.size > 1000)
    for (const [id, value] of rates) if (value.expires < now) rates.delete(id);
  const value = rates.get(user);
  if (!value || value.expires < now)
    rates.set(user, { count: 1, expires: now + 60_000 });
  else if (++value.count > 20)
    throw new HttpError(429, "操作太頻繁，請一分鐘後再試。");
}

export async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const pathname = new URL(req.url || "/", "http://localhost").pathname;
    if (pathname.startsWith("/api/")) {
      const allowedOrigins = new Set([process.env.APP_ORIGIN || "http://127.0.0.1:5173"]);
      if (process.env.VERCEL === "1") {
        for (const host of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL])
          if (host) allowedOrigins.add(`https://${host}`);
      }
      if (req.method === "POST" && req.headers.origin && !allowedOrigins.has(req.headers.origin))
        throw new HttpError(403, "請從網站內發起操作。");
      if (req.method === "GET" && pathname === "/api/config")
        return send(res, 200, {
          configured: configured(),
          instantSignup: instantSignup(),
          modelMode: modelMode(),
          studioIdentityAvailable: modelMode() === "ai",
          supabaseUrl: process.env.SUPABASE_URL || "",
          supabaseKey: configured() ? process.env.SUPABASE_PUBLISHABLE_KEY : "",
          recommendationMode:
            process.env.RECOMMENDATION_MODE === "ai" ? "ai" : "demo",
          tryonMode: process.env.TRYON_MODE === "ai" ? "ai" : "demo",
        });
      if (req.method === "GET" && pathname === "/api/health")
        return send(res, 200, {
          ok: true,
          database: "supabase",
          configured: configured(),
        });
      if (req.method === "GET" && pathname === "/api/generations") {
        const { user } = await authenticated(req);
        const params = new URL(req.url || "/", "http://localhost").searchParams;
        const id = params.get("id");
        const requestId = params.get("request_id");
        const kind = params.get("kind");
        if (!(id || requestId)?.match(/^[a-f0-9-]{36}$/i) || (!id && kind !== "model" && kind !== "tryon"))
          throw new HttpError(400, "無效的生成紀錄。");
        const job = id ? await readGeneration(user.id, id) : await findGeneration(user.id, kind as "model" | "tryon", requestId!);
        return send(res, 200, job ? { id: job.id, status: job.status, result: job.result, error: job.error, safe_to_retry: job.safe_to_retry } : { status: "not_found" });
      }
      if (req.method === "POST" && pathname === "/api/generations/cleanup") {
        const { db, user } = await authenticated(req);
        const payload = await json(req) as { tryon_id?: unknown };
        const tryonId = payload?.tryon_id;
        if (tryonId !== undefined && (typeof tryonId !== "string" || !/^[a-f0-9-]{36}$/i.test(tryonId))) throw new HttpError(400, "無效的試穿紀錄。");
        const current = tryonId
          ? await db.from("kiki_tryons").select("id").eq("user_id", user.id).eq("id", tryonId).maybeSingle()
          : await db.from("kiki_avatars").select("id").eq("user_id", user.id).maybeSingle();
        check(current.error);
        if (current.data) throw new HttpError(409, "請先刪除對應的私人圖片與資料。");
        await clearGenerationHistory(user.id, tryonId as string | undefined);
        return send(res, 200, { deleted: true });
      }
      if (req.method === "POST" && pathname === "/api/auth/register") {
        if (!instantSignup())
          throw new HttpError(503, "快速註冊尚未設定，請稍後重試。");
        rate(`signup:${req.socket.remoteAddress || "unknown"}`);
        const parsed = registrationSchema.safeParse(await json(req));
        if (!parsed.success)
          throw new HttpError(400, parsed.error.issues[0].message);
        const { email, password, display_name } = parsed.data;
        // Only registration uses an admin client. Personal data still uses JWT + RLS.
        const admin = createClient(
          process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!,
          { auth: { autoRefreshToken: false, persistSession: false } },
        );
        const { error } = await admin.auth.admin.createUser({
          email, password, email_confirm: true,
          user_metadata: { display_name: display_name || email.split("@")[0].slice(0, 40) },
        });
        if (error) {
          if (error.code === "email_exists" || /already.*registered|already.*exists/i.test(error.message))
            throw new HttpError(409, "這個信箱已註冊，請直接登入。");
          if (error.code === "weak_password")
            throw new HttpError(400, "密碼不符合此專案要求，請使用更長的密碼。");
          if (error.status === 429)
            throw new HttpError(429, "註冊太頻繁，請稍後再試。");
          throw new HttpError(503, "註冊暫時無法完成，請稍後重試。");
        }
        return send(res, 201, { created: true });
      }
      if (req.method === "GET" && pathname === "/api/products") {
        if (!configured())
          return send(res, 200, {
            products: catalog,
            source: "preview-fixtures",
          });
        const { data, error } = await client()
          .from("kiki_products")
          .select("*")
          .order("price");
        check(error);
        return send(res, 200, { products: data, source: "supabase" });
      }
      if ((req.method === "GET" || req.method === "POST") && pathname === "/api/studio/identity") {
        const { db, user } = await authenticated(req);
        const writing = req.method === "POST";
        if (writing) rate(user.id);
        const payload = writing ? await json(req) : Object.fromEntries(new URL(req.url!, "http://localhost").searchParams);
        const parsed = studioIdentitySchema.safeParse(payload);
        if (!parsed.success) throw new HttpError(400, "請選擇有效的示範穿搭。");
        if (modelMode() !== "ai") {
          if (!writing) return send(res, 200, { result: null });
          throw new HttpError(503, "個人分身試穿暫時無法使用，請稍後再試。");
        }
        if (writing && (!parsed.data.confirmed || !parsed.data.consent))
          throw new HttpError(400, "請先同意使用本次分身圖片，並確認製作一張試穿預覽。");
        const { data: avatar, error } = await db.from("kiki_avatars").select("*").eq("user_id", user.id).maybeSingle();
        check(error);
        const source = avatar ? studioIdentitySource(avatar as Avatar) : null;
        if (!source) {
          if (!writing) return send(res, 200, { result: null });
          throw new HttpError(409, "請先建立我的分身，或繼續使用預設虛擬模特換搭配。");
        }
        const downloaded = await db.storage.from("kiki-private").download(source);
        check(downloaded.error);
        if (!downloaded.data) throw new HttpError(400, "找不到分身圖片，請至我的模特確認。");
        const input = await studioIdentityInput(Buffer.from(await downloaded.data.arrayBuffer()), parsed.data, source);
        if (!writing) {
          const job = await findGenerationByFingerprint(user.id, "tryon", input.hash);
          return send(res, 200, { result: job?.status === "completed" ? job.result : null });
        }
        requireModelService();
        const outcome = await runGeneration(user.id, "tryon", input.hash, parsed.data.request_id || randomUUID(), async id => {
          const image = await generateStudioIdentity(input);
          const path = `${user.id}/results/${id}-studio-identity.webp`;
          const uploaded = await db.storage.from("kiki-private").upload(path, image, { contentType: "image/webp", upsert: false });
          check(uploaded.error);
          return { type: "studio-identity", result_path: path, source_path: source, outfit: studioFile(parsed.data) };
        });
        return send(res, outcome.status, outcome.value);
      }
      if (req.method === "POST" && pathname === "/api/models") {
        const { db, user } = await authenticated(req);
        rate(user.id);
        const parsed = modelSchema.safeParse(await json(req));
        if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
        const { body, source_path, consent, confirmed, description } = parsed.data;
        if (source_path && (!source_path.startsWith(`${user.id}/photos/`) ||
          !/^[a-zA-Z0-9-]+\/photos\/[a-zA-Z0-9-]+\.(?:jpg|jpeg|png|webp)$/.test(source_path)))
          throw new HttpError(400, "請使用自己上傳的照片。");
        if (modelMode() === "ai" && !consent) throw new HttpError(400, "請先同意將照片或身形資料傳送至 AI 服務。");
        if (modelMode() === "ai" && !confirmed) throw new HttpError(400, "請先確認本次生成內容，再送出一張圖片。");
        requireModelService();
        const lock = `model:${user.id}`;
        active.add(lock);
        let resultPath: string | null = null;
        try {
          let photo: Buffer | null = null;
          if (source_path) {
            const { data, error } = await db.storage.from("kiki-private").download(source_path);
            check(error);
            if (!data) throw new HttpError(400, "照片不存在，請重新上傳。");
            photo = Buffer.from(await data.arrayBuffer());
          }
          const saveModel = async (path: string) => {
            const { data, error } = await db.from("kiki_avatars").upsert({
              user_id: user.id, ...body,
              shoulder: body.shoulder ?? null, chest: body.chest ?? null,
              waist: body.waist ?? null, hip: body.hip ?? null,
              arm: body.arm ?? null, torso: body.torso ?? null,
              front_path: path, side_path: path, source_path: source_path || null,
            }, { onConflict: "user_id" }).select().single();
            check(error);
            return data as Avatar;
          };
          const create = async (id: string) => {
            const image = await generateModel(body, photo, consent, description);
            resultPath = `${user.id}/results/${id}-model-${modelMode()}.webp`;
            const { error } = await db.storage.from("kiki-private").upload(resultPath, image, { contentType: "image/webp", upsert: false });
            check(error);
            return { avatar: await saveModel(resultPath), mode: modelMode() };
          };
          if (modelMode() !== "ai") return send(res, 201, await create(randomUUID()));
          const hash = fingerprint({ version: 3, body, description, photo: photo ? imageHash(photo) : null, settings: modelSettings() });
          const outcome = await runGeneration(user.id, "model", hash, parsed.data.request_id || randomUUID(), create);
          if (outcome.value.reused && outcome.value.avatar) {
            const cached = outcome.value.avatar as Avatar;
            const { data: image, error } = await db.storage.from("kiki-private").download(cached.front_path);
            if (error || !image) throw new ServiceError(409, "原生成圖片已被刪除，請聯絡管理員清理這筆紀錄。");
            outcome.value.avatar = await saveModel(cached.front_path);
          }
          return send(res, outcome.status, outcome.value);
        } finally {
          active.delete(lock);
        }
      }
      if (
        req.method !== "POST" ||
        !["/api/recommend", "/api/tryons"].includes(pathname)
      )
        throw new HttpError(404, "找不到此 API。");
      const { db, user } = await authenticated(req);
      rate(user.id);
      const payload = await json(req);
      const [{ data: profile, error: pe }, { data: avatar, error: ae }] =
        await Promise.all([
          db
            .from("kiki_profiles")
            .select("*")
            .eq("user_id", user.id)
            .maybeSingle(),
          db
            .from("kiki_avatars")
            .select("*")
            .eq("user_id", user.id)
            .maybeSingle(),
        ]);
      check(pe);
      check(ae);
      if (pathname === "/api/recommend") {
        const parsed = recommendationSchema.safeParse(payload);
        if (!parsed.success)
          throw new HttpError(400, parsed.error.issues[0].message);
        const { data, error } = await db.from("kiki_products").select("*");
        check(error);
        return send(
          res,
          200,
          await recommend(
            parsed.data.prompt,
            data as Product[],
            profile?.personalize ? (profile as Profile) : null,
            profile?.personalize ? (avatar as Avatar) : null,
            !!profile?.external_ai_consent,
          ),
        );
      }
      const parsed = tryonSchema.safeParse(payload);
      if (!parsed.success)
        throw new HttpError(400, "請選擇有效的商品、尺寸與顏色。");
      if (!avatar) throw new HttpError(409, "請先完成你的個人分身。");
      if (!profile) throw new HttpError(409, "請先完成個人設定。");
      const { product_id, size, color, request_id } = parsed.data;
      const { data: product, error } = await db
        .from("kiki_products")
        .select("*")
        .eq("id", product_id)
        .maybeSingle();
      check(error);
      if (!product) throw new HttpError(404, "商品不存在。");
      if (
        !(product as Product).sizes.some(
          (s) => s.label === size && s.stock > 0,
        ) ||
        !(product as Product).colors.some((c) => c.name === color)
      )
        throw new HttpError(400, "選擇的尺寸缺貨或顏色不存在。");
      if (process.env.TRYON_MODE === "ai") {
        if (!parsed.data.confirmed) throw new HttpError(400, "請先確認尺寸、顏色，再生成一張試穿圖。");
        if (!parsed.data.consent && !profile.external_ai_consent) throw new HttpError(400, "請先同意將本次照片傳送至 AI 服務。");
        const { data: photo, error } = await db.storage.from("kiki-private").download(avatar.front_path);
        check(error);
        if (!photo) throw new HttpError(400, "找不到分身照片，請重新建立模特。");
        const person = Buffer.from(await photo.arrayBuffer());
        const garment = await garmentImage(product.image);
        const provider = process.env.AI_TRYON_PROVIDER || "http";
        const settings = provider === "openai" ? openAIImageSettings() : { model: process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1" };
        const hash = fingerprint({ version: 2, avatar_id: avatar.id, photo: imageHash(person), garment: imageHash(garment), product_id, size, color, provider, settings });
        const outcome = await runGeneration(user.id, "tryon", hash, request_id, async (generationId) => {
          const path = `${user.id}/results/${generationId}-tryon.webp`;
          const image = await getTryonAdapter().generate({ photo: person, product, size, color, profile: { ...profile, external_ai_consent: true } });
          const uploaded = await db.storage.from("kiki-private").upload(path, image, { contentType: "image/webp", upsert: false });
          check(uploaded.error);
          const saved = await db.from("kiki_tryons").insert({ id: generationId, user_id: user.id, avatar_id: avatar.id, product_id, size, color, mode: "ai", status: "completed", result_path: path }).select().single();
          check(saved.error);
          return saved.data as Record<string, unknown>;
        });
        return send(res, outcome.status, outcome.value);
      }
      const { data: existing, error: ee } = await db
        .from("kiki_tryons")
        .select("*")
        .eq("id", request_id)
        .maybeSingle();
      check(ee);
      if (existing) return send(res, 200, existing);
      if (active.has(user.id))
        throw new HttpError(429, "上一張試穿還在處理中，請稍候。");
      active.add(user.id);
      try {
        const mode = process.env.TRYON_MODE === "ai" ? "ai" : "demo";
        const { data: job, error: je } = await db
          .from("kiki_tryons")
          .insert({
            id: request_id,
            user_id: user.id,
            avatar_id: avatar.id,
            product_id,
            size,
            color,
            mode,
            status: "processing",
          })
          .select()
          .single();
        check(je);
        const path = `${user.id}/results/${request_id}.webp`;
        try {
          const { data: photo, error: de } = await db.storage
            .from("kiki-private")
            .download(avatar.front_path);
          check(de);
          if (!photo) throw new Error("找不到分身照片，請重新上傳。");
          const image = await getTryonAdapter().generate({
            photo: Buffer.from(await photo.arrayBuffer()),
            product,
            size,
            color,
            profile,
          });
          const { error: ue } = await db.storage
            .from("kiki-private")
            .upload(path, image, { contentType: "image/webp", upsert: false });
          check(ue);
          const { data: result, error: re } = await db
            .from("kiki_tryons")
            .update({ status: "completed", result_path: path, error: null })
            .eq("id", (job as Tryon).id)
            .select()
            .single();
          if (re) {
            await db.storage.from("kiki-private").remove([path]);
            check(re);
          }
          return send(res, 201, result);
        } catch (error) {
          const message =
            error instanceof Error &&
            !/fetch failed|Unexpected token|ZodError/.test(error.message)
              ? error.message.slice(0, 180)
              : "試穿服務未完成，請重新嘗試。";
          const { error: fe } = await db
            .from("kiki_tryons")
            .update({ status: "failed", error: message })
            .eq("id", request_id);
          check(fe);
          return send(res, 502, { error: message, tryon_id: request_id });
        }
      } finally {
        active.delete(user.id);
      }
    }
    if (req.method !== "GET" && req.method !== "HEAD")
      throw new HttpError(405, "不支援的操作。");
    const root = resolve("dist");
    const decoded = decodeURIComponent(pathname);
    if (decoded.split('/').some(segment => segment.startsWith('.'))) throw new HttpError(404, '檔案不存在。');
    let path = resolve(root, "." + decoded);
    if (path !== root && !path.startsWith(root + sep))
      throw new HttpError(403, "拒絕存取。");
    let body: Buffer;
    try {
      body = await readFile(path);
    } catch {
      if (extname(path)) throw new HttpError(404, "檔案不存在。");
      path = resolve(root, "index.html");
      try {
        body = await readFile(path);
      } catch {
        throw new HttpError(
          503,
          "請先執行 npm run build，或使用 npm run dev。",
        );
      }
    }
    const mime: Record<string, string> = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript",
      ".css": "text/css",
      ".svg": "image/svg+xml",
      ".jpg": "image/jpeg",
      ".webp": "image/webp",
      ".png": "image/png",
      ".woff2": "font/woff2",
    };
    res.writeHead(200, {
      "Content-Type": mime[extname(path)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control":
        extname(path) === ".html" ? "no-cache" : "public, max-age=3600",
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch (error) {
    if (res.headersSent) {
      res.end();
      return;
    }
    send(res, error instanceof HttpError || error instanceof ServiceError ? error.status : 500, {
      error:
        error instanceof HttpError || error instanceof ServiceError
          ? error.message
          : "服務暫時無法完成操作，請稍後重試或確認 AI 設定。",
    });
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  createServer(handler).listen(
    Number(process.env.PORT || 3001),
    "127.0.0.1",
    () =>
      console.log(
        `KIKI API http://127.0.0.1:${process.env.PORT || 3001} · Supabase ${configured() ? "configured" : "not configured (public preview only)"}`,
      ),
  );
}
