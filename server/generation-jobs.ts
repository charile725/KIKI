import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { ServiceError } from "./service-error.js";

interface GenerationJob {
  id: string;
  user_id: string;
  kind: "model" | "tryon";
  fingerprint: string;
  request_id: string;
  status: "processing" | "completed" | "failed" | "uncertain";
  result: Record<string, unknown> | null;
  error: string | null;
  safe_to_retry: boolean;
  updated_at: string;
}

export const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const imageHash = (image: Buffer) => createHash("sha256").update(image).digest("hex");

function jobs() {
  if (!process.env.SUPABASE_SECRET_KEY || !process.env.SUPABASE_URL)
    throw new ServiceError(503, "生成紀錄尚未設定，暫不啟動付費生成。", true);
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).from("kiki_generation_jobs");
}

export async function readGeneration(userId: string, id: string): Promise<GenerationJob> {
  const { data, error } = await jobs().select("*").eq("user_id", userId).eq("id", id).maybeSingle();
  if (error) throw new ServiceError(503, "暫時無法讀取生成紀錄，請稍後再查看。", true);
  if (!data) throw new ServiceError(404, "找不到這筆生成紀錄。", true);
  const job = data as GenerationJob;
  if (job.status === "processing" && Date.now() - Date.parse(job.updated_at) > 10 * 60_000) {
    const changed = await jobs().update({ status: "uncertain", error: "生成狀態尚待確認，請聯絡管理員；為避免重複計費，這筆請求不會自動重送。", updated_at: new Date().toISOString() })
      .eq("id", job.id).eq("status", "processing").select("id").maybeSingle();
    if (changed.error) throw new ServiceError(503, "暫時無法同步生成狀態，請稍後查看。");
    if (!changed.data) return readGeneration(userId, id);
    job.status = "uncertain";
    job.error = "生成狀態尚待確認，請聯絡管理員；為避免重複計費，這筆請求不會自動重送。";
  }
  return job;
}

export async function findGeneration(userId: string, kind: "model" | "tryon", requestId: string) {
  const { data, error } = await jobs().select("id").eq("user_id", userId).eq("kind", kind).eq("request_id", requestId).maybeSingle();
  if (error) throw new ServiceError(503, "暫時無法讀取生成紀錄，請稍後查看。", true);
  return data ? readGeneration(userId, data.id) : null;
}

export async function findGenerationByFingerprint(userId: string, kind: "model" | "tryon", hash: string) {
  const { data, error } = await jobs().select("id").eq("user_id", userId).eq("kind", kind).eq("fingerprint", hash).maybeSingle();
  if (error) throw new ServiceError(503, "暫時無法讀取已保存的穿搭，請稍後再試。", true);
  return data ? readGeneration(userId, data.id) : null;
}

export async function clearGenerationHistory(userId: string, tryonId?: string) {
  const active = await jobs().select("id").eq("user_id", userId).eq("status", "processing").limit(1);
  if (active.error) throw new ServiceError(503, "暫時無法確認生成紀錄，請稍後重試。", true);
  if (active.data?.length) throw new ServiceError(409, "圖片仍在處理中，請等生成完成後再刪除資料。", true);
  let query = jobs().delete().eq("user_id", userId).neq("status", "processing");
  if (tryonId) query = query.eq("kind", "tryon").eq("result->>id", tryonId);
  const removed = await query;
  if (removed.error) throw new ServiceError(503, "圖片已刪除，但生成紀錄尚未清理，請稍後重試。", true);
}

export async function runGeneration(
  userId: string,
  kind: "model" | "tryon",
  hash: string,
  requestId: string,
  produce: (id: string) => Promise<Record<string, unknown>>,
): Promise<{ status: 200 | 201 | 202; value: Record<string, unknown> }> {
  const id = randomUUID();
  const inserted = await jobs().insert({ id, user_id: userId, kind, fingerprint: hash, request_id: requestId }).select("*").single();
  let job = inserted.data as GenerationJob | null;
  if (inserted.error) {
    if (inserted.error.code !== "23505")
      throw new ServiceError(503, "生成紀錄尚未就緒，已停止這次操作以避免重複計費。", true);
    const existing = await jobs().select("*").eq("user_id", userId).eq("kind", kind).eq("fingerprint", hash).maybeSingle();
    if (existing.error) throw new ServiceError(503, "暫時無法確認生成紀錄，請稍後查看。", true);
    job = existing.data as GenerationJob | null;
    if (!job) throw new ServiceError(409, "你已有一張圖片正在生成，請等它完成後再送出。", true);
    if (job.status === "completed" && job.result) return { status: 200, value: { ...job.result, reused: true, generation_id: job.id } };
    if (job.status === "processing") {
      const current = await readGeneration(userId, job.id);
      if (current.status === "processing") return { status: 202, value: { pending: true, generation_id: job.id } };
      throw new ServiceError(409, current.error || "生成狀態尚待確認，請聯絡管理員。");
    }
    if (job.status !== "failed" || !job.safe_to_retry || job.request_id === requestId)
      throw new ServiceError(409, job.error || "這筆生成已送出，請先查看紀錄，避免重複計費。");
    // A new, explicit user action may retry a definitive rejection. Network ambiguity never retries.
    const claimed = await jobs().update({ status: "processing", request_id: requestId, error: null, safe_to_retry: false, updated_at: new Date().toISOString() })
      .eq("id", job.id).eq("status", "failed").eq("request_id", job.request_id).select("*").maybeSingle();
    if (claimed.error || !claimed.data) return { status: 202, value: { pending: true, generation_id: job.id } };
    job = claimed.data as GenerationJob;
  }
  if (!job) throw new ServiceError(503, "無法建立生成紀錄，這次沒有送出圖片請求。", true);
  let produced: Record<string, unknown> | null = null;
  try {
    const result = await produce(job.id);
    produced = result;
    const saved = await jobs().update({ status: "completed", result, error: null, updated_at: new Date().toISOString() }).eq("id", job.id);
    if (saved.error) throw new ServiceError(503, "圖片已處理，但生成紀錄暫未同步。請稍後查看，勿重複送出。");
    return { status: 201, value: { ...result, reused: false, generation_id: job.id } };
  } catch (error) {
    const known = error instanceof ServiceError ? error : new ServiceError(503, "這次生成未完成，請先查看紀錄，避免重複出圖。");
    // Retrying this metadata write never calls the image provider. Keep an already produced result recoverable.
    await jobs().update({ status: produced ? "completed" : known.safeToRetry ? "failed" : "uncertain", ...(produced ? { result: produced } : {}), error: produced ? null : known.message, safe_to_retry: produced ? false : known.safeToRetry, updated_at: new Date().toISOString() }).eq("id", job.id);
    throw known;
  }
}
