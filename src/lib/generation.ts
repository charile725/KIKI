import { useEffect, useRef, useState } from "react";
import { useApp } from "../context";
import { api } from "./api";
import { errorText } from "../../shared/validation";
import type { GenerationStatus } from "../../shared/types";

interface Pending { requestId: string; generationId?: string; submittedAt?: number }
function readPending(key: string): Pending | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || "null");
    return typeof value?.requestId === "string" ? value : null;
  } catch { return null; }
}

// Restoring a page only reads status. It never submits or retries a paid request.
export function useGeneration<T>(kind: "model" | "tryon", onComplete: (value: T) => void, scope?: string) {
  const { db, session } = useApp();
  const storageKey = `kiki-generation:${session?.user.id}:${kind}${scope ? `:${scope}` : ""}`;
  const [pending, setPending] = useState<Pending | null>(() => readPending(storageKey));
  const [error, setError] = useState("");
  const active = useRef(pending?.requestId || "");
  const currentStorageKey = useRef(storageKey);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const complete = useRef(onComplete);
  complete.current = onComplete;
  useEffect(() => {
    currentStorageKey.current = storageKey;
    const restored = readPending(storageKey);
    active.current = restored?.requestId || "";
    setPending(restored);
    setError("");
  }, [storageKey]);
  function remember(value: Pending | null) {
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
      else sessionStorage.removeItem(storageKey);
    } catch { /* The server record still prevents duplicate charges. */ }
    active.current = value?.requestId || "";
    setPending(value);
  }
  function finish(requestId: string, value: T) {
    if (active.current !== requestId) return;
    remember(null);
    setError("");
    complete.current(value);
  }
  useEffect(() => {
    if (!pending || !db) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    let missing = 0;
    async function check() {
      try {
        const token = (await db!.auth.getSession()).data.session?.access_token;
        const query = pending!.generationId ? `id=${encodeURIComponent(pending!.generationId)}` : `kind=${kind}&request_id=${encodeURIComponent(pending!.requestId)}`;
        const response = await fetch(`/api/generations?${query}`, { headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
        if (!response.ok) throw new Error("暫時無法查詢生成紀錄，恢復連線後會繼續讀取；不會自動重新出圖。");
        const job = await response.json() as GenerationStatus;
        if (!live || active.current !== pending!.requestId) return;
        if (job.status === "completed" && job.result) { finish(pending!.requestId, job.result as T); return; }
        if (job.status === "failed" || job.status === "uncertain") {
          remember(null);
          setError(job.error || "生成未完成，請確認紀錄後再操作。");
          return;
        }
        if (job.status === "not_found" && Date.now() - (pending!.submittedAt || 0) > 30_000 && ++missing >= 3) {
          remember(null);
          setError("尚未找到這次生成紀錄，請確認連線後再手動送出。");
          return;
        }
      } catch (cause) { if (live) setError(errorText(cause)); }
      if (live) timer = setTimeout(() => void check(), 4000);
    }
    timer = setTimeout(() => void check(), 4000);
    return () => { live = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending?.requestId, pending?.generationId, db, storageKey, kind]);
  async function submit(path: string, payload: Record<string, unknown>) {
    if (!db || active.current) return;
    const requestId = crypto.randomUUID();
    const submittedKey = storageKey;
    const submittedAt = Date.now();
    remember({ requestId, submittedAt });
    setError("");
    try {
      const value = await api<T & { pending?: boolean; generation_id?: string }>(path, { db, body: { ...payload, request_id: requestId, confirmed: true } });
      if (!mounted.current || currentStorageKey.current !== submittedKey || active.current !== requestId) return;
      if (value.pending) remember({ requestId, generationId: value.generation_id, submittedAt });
      else finish(requestId, value);
    } catch (cause) {
      // A lost response can follow success. Check its durable record before allowing a new action.
      if (mounted.current && active.current === requestId) setError(errorText(cause));
    }
  }
  return { busy: !!pending, error, setError, submit };
}
